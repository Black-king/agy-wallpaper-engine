import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { getAvatarsDir, getCustomMediaDir } from './settings.mjs';
import { ensureSceneHdExtracted, probeSceneAudioAsset, probeSceneHdAsset } from './pkg-extract.mjs';

export const DEFAULT_USER_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="u" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#60a5fa"/><stop offset="100%" stop-color="#818cf8"/></linearGradient></defs><rect width="128" height="128" fill="url(#u)"/><circle cx="64" cy="48" r="22" fill="#fff" fill-opacity="0.92"/><path d="M26 114c4-22 20-34 38-34s34 12 38 34" fill="#fff" fill-opacity="0.92"/></svg>'
);

export const DEFAULT_ASSISTANT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="55%" stop-color="#6366f1"/><stop offset="100%" stop-color="#ec4899"/></linearGradient></defs><rect width="128" height="128" fill="url(#a)"/><path d="M64 24l10 26 26 10-26 10-10 26-10-26-26-10 26-10z" fill="#fff" fill-opacity="0.95"/></svg>'
);

export function saveAvatarImage({ role, filename, dataBase64 }, env = process.env) {
  if (role !== 'user' && role !== 'assistant') throw new Error('无效的头像角色');
  const raw = String(dataBase64 || '');
  const mimeMatch = /^data:image\/([a-zA-Z0-9+.-]+);base64,/i.exec(raw);
  const cleanB64 = raw.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.length) throw new Error('头像图片为空');
  if (buffer.length > 4 * 1024 * 1024) throw new Error('头像图片超过 4 MB，请压缩后再试');

  let ext = '.png';
  const sub = (mimeMatch?.[1] || extname(String(filename || '')).slice(1) || 'png').toLowerCase();
  if (sub === 'jpeg' || sub === 'jpg') ext = '.jpg';
  else if (sub === 'webp') ext = '.webp';
  else ext = '.png';

  const dir = getAvatarsDir(env);
  const filePath = join(dir, `${role}-${Date.now().toString(36)}${ext}`);
  writeFileSync(filePath, buffer);
  return filePath;
}

const execFileAsync = promisify(execFile);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogg']);
const WEB_EXTS = new Set(['.html', '.htm']);

export const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.ogg': 'video/ogg',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac'
};

export function mimeFor(filePath) {
  return MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
}

export function detectKind(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (WEB_EXTS.has(ext)) return 'web';
  return '';
}

function stableId(prefix, key) {
  const hash = createHash('sha1').update(String(key).toLowerCase()).digest('hex').slice(0, 14);
  return `${prefix}:${hash}`;
}

async function detectSteamRoots() {
  const roots = new Set();
  const candidates = [
    process.env.STEAM_PATH,
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\Steam',
    'D:\\SteamLibrary',
    'E:\\Steam',
    'E:\\SteamLibrary',
    'F:\\Steam',
    'F:\\SteamLibrary'
  ];

  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
        windowsHide: true,
        timeout: 3000
      });
      const m = /SteamPath\s+REG_\w+\s+(.+)/i.exec(stdout);
      if (m?.[1]) candidates.unshift(m[1].trim().replace(/\//g, '\\'));
    } catch {}
  }

  const addRoot = (map, dir) => {
    if (!dir) return;
    const normalized = resolve(dir);
    if (!existsSync(normalized)) return;
    const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized;
    if (!map.has(key)) map.set(key, normalized);
  };

  const rootsMap = new Map();
  for (const dir of candidates) addRoot(rootsMap, dir);

  // Parse libraryfolders.vdf from discovered Steam roots
  const librariesMap = new Map(rootsMap);
  for (const root of rootsMap.values()) {
    for (const vdfRel of [join('steamapps', 'libraryfolders.vdf'), join('config', 'libraryfolders.vdf')]) {
      const vdfPath = join(root, vdfRel);
      if (!existsSync(vdfPath)) continue;
      try {
        const text = readFileSync(vdfPath, 'utf8');
        const re = /"path"\s+"([^"]+)"/gi;
        let match;
        while ((match = re.exec(text)) !== null) {
          const libPath = match[1].replace(/\\\\/g, '\\').replace(/\//g, '\\');
          addRoot(librariesMap, libPath);
        }
      } catch {}
    }
  }
  return [...librariesMap.values()];
}

function findPreviewFile(dir, projectJson) {
  const candidates = [];
  if (typeof projectJson?.preview === 'string' && projectJson.preview.trim()) {
    candidates.push(join(dir, projectJson.preview.trim()));
  }
  for (const name of ['preview.jpg', 'preview.jpeg', 'preview.png', 'preview.webp', 'preview.gif']) {
    candidates.push(join(dir, name));
  }
  for (const p of candidates) {
    if (existsSync(p)) {
      try {
        if (statSync(p).isFile()) return p;
      } catch {}
    }
  }
  return '';
}

function normalizeContentRating(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return 'unrated';
  if (v === 'everyone' || v === 'all' || v === 'g') return 'everyone';
  if (v === 'questionable' || v === 'pg13' || v === 'pg-13' || v === 'teen' || v === 'parental guidance') return 'pg13';
  if (v === 'mature' || v === 'adult' || v === 'r' || v === '18+' || v === 'nsfw') return 'mature';
  return 'unrated';
}

function inspectWallpaperDir(dir) {
  const projPath = join(dir, 'project.json');
  if (!existsSync(projPath)) return null;
  let proj;
  try {
    proj = JSON.parse(readFileSync(projPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  const rawType = String(proj.type || '').trim().toLowerCase();
  const title = String(proj.title || basename(dir)).trim().slice(0, 120);
  const contentRating = normalizeContentRating(proj.contentrating ?? proj.contentRating);
  const previewPath = findPreviewFile(dir, proj);
  const relFile = typeof proj.file === 'string' ? proj.file.trim() : '';
  const targetFile = relFile ? resolve(dir, relFile) : '';
  const insideDir = targetFile && !relative(dir, targetFile).startsWith('..');

  if (rawType === 'video' && insideDir && existsSync(targetFile) && VIDEO_EXTS.has(extname(targetFile).toLowerCase())) {
    return {
      id: stableId('we', dir),
      title,
      kind: 'video',
      weType: 'video',
      contentRating,
      source: 'wallpaper-engine',
      filePath: targetFile,
      previewPath: previewPath || '',
      dir
    };
  }

  if (rawType === 'web' && insideDir && existsSync(targetFile) && WEB_EXTS.has(extname(targetFile).toLowerCase())) {
    return {
      id: stableId('we', dir),
      title,
      kind: 'web',
      weType: 'web',
      contentRating,
      source: 'wallpaper-engine',
      filePath: targetFile,
      webRoot: dir,
      previewPath: previewPath || '',
      dir
    };
  }

  // Image / preset or fallback for scene wallpapers (uses preview cover or embedded video/image)
  if (insideDir && existsSync(targetFile) && IMAGE_EXTS.has(extname(targetFile).toLowerCase())) {
    return {
      id: stableId('we', dir),
      title,
      kind: 'image',
      weType: rawType || 'image',
      contentRating,
      source: 'wallpaper-engine',
      filePath: targetFile,
      previewPath: previewPath || targetFile,
      dir
    };
  }

  // Scene fallback: extract HD embedded MP4 / 2K-4K PNG/JPG from scene.pkg or materials/*.tex
  if (rawType === 'scene' || rawType === 'preset' || !rawType) {
    try {
      const entries = readdirSync(dir);
      const vid = entries.find((f) => VIDEO_EXTS.has(extname(f).toLowerCase()));
      if (vid) {
        return {
          id: stableId('we', dir),
          title,
          kind: 'video',
          weType: rawType || 'scene',
          contentRating,
          source: 'wallpaper-engine',
          filePath: join(dir, vid),
          previewPath: previewPath || '',
          dir
        };
      }
    } catch {}

    const hdAsset = probeSceneHdAsset(dir);
    const hdAudio = probeSceneAudioAsset(dir);
    if (hdAsset) {
      return {
        id: stableId('we', dir),
        title,
        kind: hdAsset.kind,
        weType: rawType || 'scene',
        contentRating,
        source: 'wallpaper-engine',
        filePath: previewPath || hdAsset.pkgPath,
        previewPath: previewPath || '',
        hdAsset,
        hdAudio,
        dir
      };
    }

    if (previewPath) {
      return {
        id: stableId('we', dir),
        title: rawType === 'scene' ? `${title} (低清封面)` : title,
        kind: 'image',
        weType: rawType || 'scene',
        contentRating,
        source: 'wallpaper-engine',
        filePath: previewPath,
        previewPath,
        hdAudio,
        dir,
        note: rawType === 'scene' ? 'Scene 静态封面回退' : ''
      };
    }
  }

  return null;
}

export async function scanWallpaperEngine() {
  const libraries = await detectSteamRoots();
  const scanDirs = [];
  for (const lib of libraries) {
    const workshop = join(lib, 'steamapps', 'workshop', 'content', '431960');
    const myProjects = join(lib, 'steamapps', 'common', 'wallpaper_engine', 'projects', 'myprojects');
    const defaultProjects = join(lib, 'steamapps', 'common', 'wallpaper_engine', 'projects', 'defaultprojects');
    for (const d of [workshop, myProjects, defaultProjects]) {
      if (existsSync(d)) scanDirs.push(d);
    }
  }

  const found = [];
  const seen = new Set();
  for (const parent of scanDirs) {
    let children = [];
    try {
      children = readdirSync(parent, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of children) {
      if (!ent.isDirectory()) continue;
      const full = join(parent, ent.name);
      const item = inspectWallpaperDir(full);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      found.push(item);
      if (found.length >= 300) break;
    }
    if (found.length >= 300) break;
  }

  return {
    libraries,
    scanDirs,
    items: found
  };
}

export function saveUploadedWallpaper({ filename, dataBase64, title }, env = process.env) {
  const safeOrig = basename(String(filename || 'wallpaper.png')).replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_');
  const ext = extname(safeOrig).toLowerCase();
  const kind = detectKind(safeOrig);
  if (kind !== 'image' && kind !== 'video') {
    throw new Error(`不支持的文件格式（${ext || '无后缀'}），请上传 PNG / JPG / WebP / GIF / MP4 / WebM`);
  }
  const cleanB64 = String(dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.length) throw new Error('上传文件为空');
  if (buffer.length > 80 * 1024 * 1024) throw new Error('单个壁纸文件不能超过 80 MB');

  const dir = getCustomMediaDir(env);
  const stamp = Date.now().toString(36);
  const outName = `${stamp}-${safeOrig}`;
  const outPath = join(dir, outName);
  writeFileSync(outPath, buffer);

  return {
    id: stableId('custom', outPath),
    title: String(title || basename(safeOrig, ext)).trim().slice(0, 100) || '自定义壁纸',
    kind,
    source: 'custom',
    filePath: outPath,
    previewPath: kind === 'image' ? outPath : '',
    addedAt: Date.now()
  };
}

export function importLocalPath(rawPath) {
  const cleaned = String(rawPath || '').trim().replace(/^["']|["']$/g, '');
  if (!cleaned || !isAbsolute(cleaned)) throw new Error('请输入完整的绝对路径（例如 E:\\wallpapers\\bg.mp4）');
  const abs = resolve(cleaned);
  if (!existsSync(abs)) throw new Error(`路径不存在：${abs}`);
  const st = statSync(abs);

  if (st.isDirectory()) {
    const we = inspectWallpaperDir(abs);
    if (we) {
      return {
        id: stableId('custom', abs),
        title: we.title,
        kind: we.kind,
        source: 'custom',
        filePath: we.filePath,
        previewPath: we.previewPath || '',
        webRoot: we.webRoot || '',
        addedAt: Date.now()
      };
    }
    throw new Error('该目录中未找到有效的 project.json（Wallpaper Engine 项目）');
  }

  const kind = detectKind(abs);
  if (!kind) throw new Error('不支持该文件类型，请选择图片（PNG/JPG/WebP/GIF）、视频（MP4/WebM）或 HTML 文件');
  return {
    id: stableId('custom', abs),
    title: basename(abs, extname(abs)).slice(0, 100),
    kind,
    source: 'custom',
    filePath: abs,
    previewPath: kind === 'image' ? abs : '',
    webRoot: kind === 'web' ? resolve(abs, '..') : '',
    addedAt: Date.now()
  };
}

/**
 * Grant-based local media registry so only explicitly approved wallpaper files
 * can be served to the Antigravity renderer window over loopback HTTP.
 */
export function createMediaRegistry() {
  const fileGrants = new Map(); // token -> { filePath, mime }
  const pathToToken = new Map(); // normalized filePath -> token
  const webGrants = new Map(); // token -> { rootDir, entryRel }
  const webToToken = new Map();

  function registerFile(filePath) {
    if (!filePath || !existsSync(filePath)) return '';
    const norm = resolve(filePath);
    const key = process.platform === 'win32' ? norm.toLowerCase() : norm;
    let token = pathToToken.get(key);
    if (!token) {
      token = randomBytes(16).toString('hex');
      pathToToken.set(key, token);
      fileGrants.set(token, { filePath: norm, mime: mimeFor(norm) });
    }
    return `/media/${token}${extname(norm).toLowerCase()}`;
  }

  function registerWeb(rootDir, entryFile) {
    if (!rootDir || !entryFile || !existsSync(entryFile)) return '';
    const normRoot = resolve(rootDir);
    const normEntry = resolve(entryFile);
    const rel = relative(normRoot, normEntry).replace(/\\/g, '/');
    if (!rel || rel.startsWith('..')) return '';
    const key = process.platform === 'win32' ? normRoot.toLowerCase() : normRoot;
    let token = webToToken.get(key);
    if (!token) {
      token = randomBytes(16).toString('hex');
      webToToken.set(key, token);
      webGrants.set(token, { rootDir: normRoot });
    }
    return `/web/${token}/${rel.split('/').map(encodeURIComponent).join('/')}`;
  }

  function serveFile(req, res, filePath, mime) {
    let st;
    try {
      st = statSync(filePath);
      if (!st.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
    } catch {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const commonHeaders = {
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=300',
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin'
    };

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (m) {
        const start = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2] || 0));
        const end = m[2] ? Math.min(st.size - 1, Number(m[2])) : st.size - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < st.size) {
          res.writeHead(206, {
            ...commonHeaders,
            'Content-Range': `bytes ${start}-${end}/${st.size}`,
            'Content-Length': String(end - start + 1)
          });
          createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.writeHead(200, {
      ...commonHeaders,
      'Content-Length': String(st.size)
    });
    createReadStream(filePath).pipe(res);
  }

  function handleRequest(req, res, pathname) {
    if (pathname.startsWith('/media/')) {
      const rest = pathname.slice('/media/'.length);
      const token = rest.split('.')[0];
      const grant = fileGrants.get(token);
      if (!grant) {
        res.writeHead(404);
        res.end('Not found');
        return true;
      }
      serveFile(req, res, grant.filePath, grant.mime);
      return true;
    }

    if (pathname.startsWith('/web/')) {
      const parts = pathname.slice('/web/'.length).split('/');
      const token = parts.shift();
      const grant = webGrants.get(token);
      if (!grant || !parts.length) {
        res.writeHead(404);
        res.end('Not found');
        return true;
      }
      const rel = parts.map((p) => {
        try { return decodeURIComponent(p); } catch { return ''; }
      }).join('/');
      const candidate = resolve(grant.rootDir, rel);
      const relCheck = relative(grant.rootDir, candidate);
      if (relCheck.startsWith('..') || isAbsolute(relCheck)) {
        res.writeHead(403);
        res.end('Forbidden');
        return true;
      }
      serveFile(req, res, candidate, mimeFor(candidate));
      return true;
    }
    return false;
  }

  return {
    registerFile,
    registerWeb,
    handleRequest
  };
}

export function resolveActiveMediaUrl(item, mediaRegistry, baseOrigin) {
  if (!item) return '';
  if (item.hdAsset) {
    const extracted = ensureSceneHdExtracted(item.id, item.hdAsset, '');
    if (extracted) {
      const p = mediaRegistry.registerFile(extracted);
      if (p) return `${baseOrigin}${p}`;
    }
  }
  return item.url || '';
}

export function resolveActiveAudioUrl(item, mediaRegistry, baseOrigin, audioEnabled) {
  if (!item || !audioEnabled || !item.hdAudio) return '';
  const extracted = ensureSceneHdExtracted(item.id, item.hdAudio, '-audio');
  if (!extracted) return '';
  const p = mediaRegistry.registerFile(extracted);
  return p ? `${baseOrigin}${p}` : '';
}

export function buildCatalogView(settings, scannedWeItems, mediaRegistry, baseOrigin) {
  const items = [];
  for (const c of settings.customWallpapers || []) {
    if (!existsSync(c.filePath)) continue;
    const urlPath = c.kind === 'web'
      ? mediaRegistry.registerWeb(c.webRoot || resolve(c.filePath, '..'), c.filePath)
      : mediaRegistry.registerFile(c.filePath);
    const prevPath = c.previewPath && existsSync(c.previewPath) ? mediaRegistry.registerFile(c.previewPath) : '';
    items.push({
      ...c,
      contentRating: normalizeContentRating(c.contentRating),
      source: 'custom',
      url: urlPath ? `${baseOrigin}${urlPath}` : '',
      previewUrl: prevPath ? `${baseOrigin}${prevPath}` : (c.kind === 'image' && urlPath ? `${baseOrigin}${urlPath}` : '')
    });
  }
  for (const w of scannedWeItems || []) {
    if (!existsSync(w.filePath)) continue;
    const urlPath = w.kind === 'web'
      ? mediaRegistry.registerWeb(w.webRoot || w.dir, w.filePath)
      : mediaRegistry.registerFile(w.filePath);
    const prevPath = w.previewPath && existsSync(w.previewPath) ? mediaRegistry.registerFile(w.previewPath) : '';
    items.push({
      ...w,
      url: urlPath ? `${baseOrigin}${urlPath}` : '',
      previewUrl: prevPath ? `${baseOrigin}${prevPath}` : (w.kind === 'image' && urlPath ? `${baseOrigin}${urlPath}` : '')
    });
  }
  return items;
}
