import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { extname, join } from 'node:path';
import { getDataDir } from './settings.mjs';

const IGNORE_TEX_RE = /(?:^|\/)(?:particle|particles|effect|effects|mask|masks|noise|glow|light|brush|shadow|cursor|lut|gradient|spark|rain|snow|star|dust|fog|smoke|cloud|bloom|flare|vignette)/i;

function getSceneCacheDir(env = process.env) {
  const dir = join(getDataDir(env), 'scene-cache');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function parseTexHeader(buf) {
  if (buf.length < 64) return null;
  if (!buf.subarray(0, 4).equals(Buffer.from('TEXV'))) return null;
  // Find TEXI and TEXB markers safely (handles TEXV0004/0005 and minor header variations)
  let p = buf.indexOf(Buffer.from('TEXI'));
  if (p < 0 || p + 40 > buf.length) return null;
  p += 9; // "TEXI0001\0"
  const format = buf.readUInt32LE(p); p += 4;
  p += 4; // flags
  const texW = buf.readUInt32LE(p); p += 4;
  const texH = buf.readUInt32LE(p); p += 4;
  const imgW = buf.readUInt32LE(p); p += 4;
  const imgH = buf.readUInt32LE(p); p += 4;
  p += 4; // unk

  const bIdx = buf.indexOf(Buffer.from('TEXB'), p);
  if (bIdx < 0 || bIdx + 36 > buf.length) return null;
  const bVer = buf.subarray(bIdx, bIdx + 8).toString('ascii');
  p = bIdx + 9; // "TEXB000x\0"

  const imgCount = buf.readUInt32LE(p); p += 4;
  if (imgCount < 1) return null;
  if (bVer === 'TEXB0003' || bVer === 'TEXB0004') p += 4; // freeImageFormat
  let isVideo = false;
  if (bVer === 'TEXB0004') {
    isVideo = buf.readUInt32LE(p) === 1;
    p += 4;
  }
  const mipCount = buf.readUInt32LE(p); p += 4;
  if (mipCount < 1 || p + 20 > buf.length) return null;
  const mipW = buf.readUInt32LE(p); p += 4;
  const mipH = buf.readUInt32LE(p); p += 4;
  let lz4 = 0;
  if (bVer !== 'TEXB0001') {
    lz4 = buf.readUInt32LE(p); p += 4;
    p += 4; // decompressed size
  }
  const byteSize = buf.readUInt32LE(p); p += 4;
  if (lz4 !== 0 || byteSize < 1024 || p + 12 > buf.length) return null;

  const sig = buf.subarray(p, p + 12);
  const sigHex = sig.toString('hex');
  let ext = '';
  let kind = '';
  if (isVideo || sig.subarray(4, 8).toString('ascii') === 'ftyp') {
    ext = '.mp4';
    kind = 'video';
  } else if (sigHex.startsWith('89504e470d0a1a0a')) {
    ext = '.png';
    kind = 'image';
  } else if (sigHex.startsWith('ffd8ff')) {
    ext = '.jpg';
    kind = 'image';
  } else if (sig.subarray(0, 4).toString('ascii') === 'RIFF' && sig.subarray(8, 12).toString('ascii') === 'WEBP') {
    ext = '.webp';
    kind = 'image';
  } else {
    return null;
  }

  return {
    kind,
    ext,
    format,
    imgW: imgW || mipW || texW,
    imgH: imgH || mipH || texH,
    dataOff: p,
    byteSize
  };
}

function readPkgIndex(pkgPath) {
  const fd = openSync(pkgPath, 'r');
  try {
    const head = Buffer.alloc(64);
    const n = readSync(fd, head, 0, head.length, 0);
    if (n < 16) return null;
    const magicLen = head.readUInt32LE(0);
    if (magicLen < 4 || magicLen > 32) return null;
    const magic = head.subarray(4, 4 + magicLen).toString('ascii');
    if (!magic.startsWith('PKGV')) return null;
    const count = head.readUInt32LE(4 + magicLen);
    if (count < 1 || count > 20000) return null;

    // Read full index buffer incrementally if needed
    let bufSize = Math.min(8 * 1024 * 1024, Math.max(8192, count * 200));
    const fileSize = statSync(pkgPath).size;
    if (bufSize > fileSize) bufSize = fileSize;
    const idxBuf = Buffer.alloc(bufSize);
    readSync(fd, idxBuf, 0, bufSize, 0);

    let pos = 4 + magicLen + 4;
    const entries = [];
    for (let i = 0; i < count; i++) {
      if (pos + 4 > bufSize) return null;
      const nLen = idxBuf.readUInt32LE(pos); pos += 4;
      if (nLen > 1024 || pos + nLen + 8 > bufSize) return null;
      const name = idxBuf.subarray(pos, pos + nLen).toString('utf8'); pos += nLen;
      const offset = idxBuf.readUInt32LE(pos); pos += 4;
      const length = idxBuf.readUInt32LE(pos); pos += 4;
      entries.push({ name, offset, length });
    }
    return { dataStart: pos, entries };
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/**
 * Fast metadata-only probe for a Wallpaper Engine scene directory.
 * Finds the best high-res embedded MP4 or PNG/JPG/WebP inside scene.pkg or unpacked materials/*.tex.
 */
export function probeSceneHdAsset(sceneDir) {
  const pkgPath = join(sceneDir, 'scene.pkg');
  if (existsSync(pkgPath)) {
    const idx = readPkgIndex(pkgPath);
    if (idx) {
      // 1) Direct .mp4 entry inside pkg
      const directMp4 = idx.entries
        .filter((e) => /\.mp4$/i.test(e.name) && e.length > 50_000)
        .sort((a, b) => b.length - a.length)[0];
      if (directMp4) {
        return {
          mode: 'pkg',
          pkgPath,
          absOffset: idx.dataStart + directMp4.offset,
          byteSize: directMp4.length,
          kind: 'video',
          ext: '.mp4',
          width: 0,
          height: 0
        };
      }

      // 2) Embedded MP4 or PNG/JPG/WebP inside .tex entries (prefer largest background textures)
      const texCandidates = idx.entries
        .filter((e) => e.name.toLowerCase().endsWith('.tex') && e.length > 30_000 && !IGNORE_TEX_RE.test(e.name))
        .sort((a, b) => b.length - a.length)
        .slice(0, 10);

      const fd = openSync(pkgPath, 'r');
      try {
        let best = null;
        for (const entry of texCandidates) {
          const head = Buffer.alloc(Math.min(entry.length, 256));
          readSync(fd, head, 0, head.length, idx.dataStart + entry.offset);
          const meta = parseTexHeader(head);
          if (!meta) continue;
          if (meta.dataOff + meta.byteSize > entry.length + 16) continue;
          if (meta.imgW < 640 && meta.imgH < 480) continue;
          const candidate = {
            mode: 'pkg',
            pkgPath,
            absOffset: idx.dataStart + entry.offset + meta.dataOff,
            byteSize: meta.byteSize,
            kind: meta.kind,
            ext: meta.ext,
            width: meta.imgW,
            height: meta.imgH
          };
          // Prefer embedded MP4 video immediately, otherwise pick highest resolution image
          if (candidate.kind === 'video') return candidate;
          if (!best || (candidate.width * candidate.height > best.width * best.height)) {
            best = candidate;
          }
        }
        if (best) return best;
      } finally {
        closeSync(fd);
      }
    }
  }

  // 3) Unpacked scene directory (e.g. WE defaultprojects with materials/*.tex)
  const matDir = join(sceneDir, 'materials');
  if (existsSync(matDir)) {
    try {
      const texFiles = readdirSync(matDir)
        .filter((f) => extname(f).toLowerCase() === '.tex' && !IGNORE_TEX_RE.test(f))
        .map((f) => {
          const full = join(matDir, f);
          return { full, size: statSync(full).size };
        })
        .filter((x) => x.size > 30_000)
        .sort((a, b) => b.size - a.size)
        .slice(0, 8);

      let best = null;
      for (const tf of texFiles) {
        const fd = openSync(tf.full, 'r');
        try {
          const head = Buffer.alloc(Math.min(tf.size, 256));
          readSync(fd, head, 0, head.length, 0);
          const meta = parseTexHeader(head);
          if (!meta || meta.imgW < 640) continue;
          const candidate = {
            mode: 'tex',
            pkgPath: tf.full,
            absOffset: meta.dataOff,
            byteSize: meta.byteSize,
            kind: meta.kind,
            ext: meta.ext,
            width: meta.imgW,
            height: meta.imgH
          };
          if (candidate.kind === 'video') return candidate;
          if (!best || (candidate.width * candidate.height > best.width * best.height)) {
            best = candidate;
          }
        } finally {
          closeSync(fd);
        }
      }
      if (best) return best;
    } catch {}
  }

  return null;
}

/**
 * Fast metadata-only probe for embedded BGM audio inside a Wallpaper Engine scene directory.
 */
export function probeSceneAudioAsset(sceneDir) {
  const pkgPath = join(sceneDir, 'scene.pkg');
  if (existsSync(pkgPath)) {
    const idx = readPkgIndex(pkgPath);
    if (idx) {
      const audio = idx.entries
        .filter((e) => /\.(mp3|wav|ogg|m4a)$/i.test(e.name) && e.length > 50_000)
        .sort((a, b) => b.length - a.length)[0];
      if (audio) {
        return {
          mode: 'pkg',
          pkgPath,
          absOffset: idx.dataStart + audio.offset,
          byteSize: audio.length,
          ext: extname(audio.name).toLowerCase()
        };
      }
    }
  }
  const soundsDir = join(sceneDir, 'sounds');
  if (existsSync(soundsDir)) {
    try {
      const file = readdirSync(soundsDir)
        .filter((f) => /\.(mp3|wav|ogg|m4a)$/i.test(f))
        .map((f) => ({ full: join(soundsDir, f), size: statSync(join(soundsDir, f)).size, ext: extname(f).toLowerCase() }))
        .filter((x) => x.size > 50_000)
        .sort((a, b) => b.size - a.size)[0];
      if (file) {
        return {
          mode: 'direct',
          pkgPath: file.full,
          absOffset: 0,
          byteSize: file.size,
          ext: file.ext
        };
      }
    } catch {}
  }
  return null;
}

/**
 * Lazily extracts a probed Scene HD asset into local cache (zero re-extraction on future loads).
 */
export function ensureSceneHdExtracted(wallpaperId, hdAsset, suffix = '', env = process.env) {
  if (!hdAsset || !hdAsset.pkgPath || !existsSync(hdAsset.pkgPath)) return '';
  if (hdAsset.mode === 'direct') return hdAsset.pkgPath;
  const safeId = String(wallpaperId || 'scene').replace(/[^a-zA-Z0-9._-]/g, '_');
  const cacheDir = getSceneCacheDir(env);
  const outPath = join(cacheDir, `${safeId}${suffix}${hdAsset.ext}`);

  if (existsSync(outPath)) {
    try {
      if (statSync(outPath).size === hdAsset.byteSize) return outPath;
    } catch {}
  }

  const tmpPath = `${outPath}.${Date.now().toString(36)}.tmp`;
  const srcFd = openSync(hdAsset.pkgPath, 'r');
  const dstFd = openSync(tmpPath, 'w');
  try {
    const chunk = Buffer.alloc(1024 * 1024);
    let remaining = hdAsset.byteSize;
    let offset = hdAsset.absOffset;
    while (remaining > 0) {
      const toRead = Math.min(chunk.length, remaining);
      const bytesRead = readSync(srcFd, chunk, 0, toRead, offset);
      if (bytesRead <= 0) break;
      writeSync(dstFd, chunk, 0, bytesRead);
      offset += bytesRead;
      remaining -= bytesRead;
    }
  } finally {
    closeSync(srcFd);
    closeSync(dstFd);
  }

  try {
    renameSync(tmpPath, outPath);
    return outPath;
  } catch {
    try { unlinkSync(tmpPath); } catch {}
    return existsSync(outPath) ? outPath : '';
  }
}
