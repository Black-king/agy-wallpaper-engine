import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const PLUGIN_ID = 'agy-wallpaper-engine';

export const APPEARANCE_PRESETS = [
  { id: 'default', name: '通透原色', accent: '', canvasOpacity: 12, surfaceOpacity: 50, glassBlur: 18, backdropDim: 22, wallpaperBlur: 0, saturation: 145 },
  { id: 'glacier', name: '冰川液态', accent: '#38bdf8', canvasOpacity: 14, surfaceOpacity: 46, glassBlur: 22, backdropDim: 20, wallpaperBlur: 0, saturation: 155 },
  { id: 'sakura', name: '绯樱轻透', accent: '#f472b6', canvasOpacity: 10, surfaceOpacity: 48, glassBlur: 20, backdropDim: 18, wallpaperBlur: 0, saturation: 150 },
  { id: 'cyber', name: '赛博霓虹', accent: '#22d3ee', canvasOpacity: 16, surfaceOpacity: 44, glassBlur: 24, backdropDim: 28, wallpaperBlur: 0, saturation: 165 },
  { id: 'cream', name: '暖奶油', accent: '#d97706', canvasOpacity: 18, surfaceOpacity: 60, glassBlur: 16, backdropDim: 12, wallpaperBlur: 1, saturation: 125 },
  { id: 'obsidian', name: '墨玉专注', accent: '#818cf8', canvasOpacity: 32, surfaceOpacity: 68, glassBlur: 18, backdropDim: 42, wallpaperBlur: 3, saturation: 125 }
];

export const DEFAULT_SETTINGS = {
  enabled: true,
  activeId: '',
  glassEnabled: true,
  canvasOpacity: 12,    // 0..85 (%) main chat canvas tint so wallpaper stays vivid
  surfaceOpacity: 50,   // 15..92 (%) sidebar, cards, bubbles, composer glass opacity
  glassBlur: 18,        // 0..36 (px)
  backdropDim: 22,      // 0..85 (%)
  wallpaperBlur: 0,     // 0..24 (px)
  brightness: 100,      // 20..200 (%)
  contrast: 100,        // 20..200 (%)
  wallpaperSaturation: 100, // 0..200 (%)
  posX: 50,             // 0..100 (%)
  posY: 50,             // 0..100 (%)
  scale: 100,           // 50..200 (%)
  wallpaperOpacity: 100,// 0..100 (%)
  flipX: false,
  saturation: 145,      // 100..220 (%) glass backdrop saturation
  accentColor: '',      // '' or '#rrggbb'
  fontFamily: '',       // '' or font stack string
  fitMode: 'cover',     // 'cover' | 'contain' | 'none' | 'fill'
  paused: false,
  pauseOnBlur: true,
  videoPlaybackRate: 1, // 0.25..2
  volume: 50,           // 0..100 (%)
  audioEnabled: false,  // false = muted (preserves volume value)
  autoRotate: false,
  rotateMinutes: 15,    // 1..180
  autoCheckUpdates: false,
  updateRepo: '',       // optional override: 'owner/repo' or GitHub URL
  customWallpapers: [], // [{ id, title, kind, filePath, previewPath, webRoot, addedAt }]
  avatars: {
    enabled: false,
    size: 40,           // 24..64 (px)
    radius: 100,        // 0..100 (%) -> maps to 0..50% border-radius
    interval: 6,        // 1..20 (blocks)
    userPath: '',
    assistantPath: ''
  }
};

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanColor(value) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : '';
}

function cleanFont(value) {
  const s = String(value ?? '').trim().slice(0, 140);
  if (!s) return '';
  return s.replace(/[;{}<>\\]/g, '');
}

export function getDataDir(env = process.env) {
  const base = env.ANTIGRAVITY_APP_DATA_DIR || join(homedir(), '.gemini', 'antigravity');
  const dir = join(base, 'plugin_data', PLUGIN_ID);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function getCustomMediaDir(env = process.env) {
  const dir = join(getDataDir(env), 'custom');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function getAvatarsDir(env = process.env) {
  const dir = join(getDataDir(env), 'avatars');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeAtomic(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = join(dirname(filePath), `.tmp-${randomUUID()}`);
  try {
    writeFileSync(tmp, content, 'utf8');
    renameSync(tmp, filePath);
  } finally {
    if (existsSync(tmp)) {
      try { unlinkSync(tmp); } catch {}
    }
  }
}

export function sanitizeSettings(raw, base = DEFAULT_SETTINGS) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const customWallpapers = Array.isArray(src.customWallpapers)
    ? src.customWallpapers
        .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.filePath === 'string')
        .slice(0, 200)
        .map((item) => ({
          id: String(item.id).slice(0, 120),
          title: String(item.title || '未命名壁纸').slice(0, 120),
          kind: ['image', 'video', 'web'].includes(item.kind) ? item.kind : 'image',
          filePath: String(item.filePath),
          previewPath: typeof item.previewPath === 'string' ? item.previewPath : '',
          webRoot: typeof item.webRoot === 'string' ? item.webRoot : '',
          addedAt: Number(item.addedAt) || Date.now()
        }))
    : base.customWallpapers;

  const rawAv = src.avatars && typeof src.avatars === 'object' ? src.avatars : {};
  const baseAv = base.avatars || DEFAULT_SETTINGS.avatars;
  const avatars = {
    enabled: typeof rawAv.enabled === 'boolean' ? rawAv.enabled : baseAv.enabled,
    size: Math.round(clampNumber(rawAv.size, 24, 64, baseAv.size)),
    radius: Math.round(clampNumber(rawAv.radius, 0, 100, baseAv.radius)),
    interval: Math.round(clampNumber(rawAv.interval, 1, 20, baseAv.interval)),
    userPath: typeof rawAv.userPath === 'string' ? rawAv.userPath : baseAv.userPath,
    assistantPath: typeof rawAv.assistantPath === 'string' ? rawAv.assistantPath : baseAv.assistantPath
  };

  const validFits = new Set(['cover', 'contain', 'none', 'fill']);
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : base.enabled,
    activeId: typeof src.activeId === 'string' ? src.activeId.slice(0, 180) : base.activeId,
    glassEnabled: typeof src.glassEnabled === 'boolean' ? src.glassEnabled : base.glassEnabled,
    canvasOpacity: Math.round(clampNumber(src.canvasOpacity, 0, 85, base.canvasOpacity)),
    surfaceOpacity: Math.round(clampNumber(src.surfaceOpacity, 15, 92, base.surfaceOpacity)),
    glassBlur: Math.round(clampNumber(src.glassBlur, 0, 36, base.glassBlur)),
    backdropDim: Math.round(clampNumber(src.backdropDim, 0, 85, base.backdropDim)),
    wallpaperBlur: Math.round(clampNumber(src.wallpaperBlur, 0, 24, base.wallpaperBlur)),
    brightness: Math.round(clampNumber(src.brightness, 20, 200, base.brightness)),
    contrast: Math.round(clampNumber(src.contrast, 20, 200, base.contrast)),
    wallpaperSaturation: Math.round(clampNumber(src.wallpaperSaturation, 0, 200, base.wallpaperSaturation)),
    posX: Math.round(clampNumber(src.posX, 0, 100, base.posX)),
    posY: Math.round(clampNumber(src.posY, 0, 100, base.posY)),
    scale: Math.round(clampNumber(src.scale, 50, 200, base.scale)),
    wallpaperOpacity: Math.round(clampNumber(src.wallpaperOpacity, 0, 100, base.wallpaperOpacity)),
    flipX: typeof src.flipX === 'boolean' ? src.flipX : base.flipX,
    saturation: Math.round(clampNumber(src.saturation, 100, 220, base.saturation)),
    accentColor: src.accentColor !== undefined ? cleanColor(src.accentColor) : base.accentColor,
    fontFamily: src.fontFamily !== undefined ? cleanFont(src.fontFamily) : base.fontFamily,
    fitMode: validFits.has(src.fitMode) ? src.fitMode : base.fitMode,
    paused: typeof src.paused === 'boolean' ? src.paused : base.paused,
    pauseOnBlur: typeof src.pauseOnBlur === 'boolean' ? src.pauseOnBlur : base.pauseOnBlur,
    videoPlaybackRate: Number(clampNumber(src.videoPlaybackRate, 0.25, 2, base.videoPlaybackRate).toFixed(2)),
    volume: Math.round(clampNumber(src.volume, 0, 100, base.volume)),
    audioEnabled: typeof src.audioEnabled === 'boolean' ? src.audioEnabled : base.audioEnabled,
    autoRotate: typeof src.autoRotate === 'boolean' ? src.autoRotate : base.autoRotate,
    rotateMinutes: Math.round(clampNumber(src.rotateMinutes, 1, 180, base.rotateMinutes)),
    autoCheckUpdates: typeof src.autoCheckUpdates === 'boolean' ? src.autoCheckUpdates : base.autoCheckUpdates,
    updateRepo: typeof src.updateRepo === 'string' ? src.updateRepo.trim().slice(0, 180) : base.updateRepo,
    customWallpapers,
    avatars
  };
}

export function createSettingsStore(env = process.env) {
  const dataDir = getDataDir(env);
  const filePath = join(dataDir, 'settings.json');
  let current = { ...DEFAULT_SETTINGS };

  if (existsSync(filePath)) {
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      current = sanitizeSettings(parsed, DEFAULT_SETTINGS);
    } catch {
      current = { ...DEFAULT_SETTINGS };
    }
  } else {
    writeAtomic(filePath, `${JSON.stringify(current, null, 2)}\n`);
  }

  return {
    filePath,
    dataDir,
    get() {
      return current;
    },
    update(patch) {
      const mergedAvatars = patch?.avatars && typeof patch.avatars === 'object'
        ? { ...(current.avatars || DEFAULT_SETTINGS.avatars), ...patch.avatars }
        : current.avatars;
      current = sanitizeSettings({ ...current, ...(patch || {}), avatars: mergedAvatars }, current);
      writeAtomic(filePath, `${JSON.stringify(current, null, 2)}\n`);
      return current;
    },
    resetPlayback() {
      current = sanitizeSettings({
        ...current,
        wallpaperBlur: DEFAULT_SETTINGS.wallpaperBlur,
        brightness: DEFAULT_SETTINGS.brightness,
        contrast: DEFAULT_SETTINGS.contrast,
        wallpaperSaturation: DEFAULT_SETTINGS.wallpaperSaturation,
        posX: DEFAULT_SETTINGS.posX,
        posY: DEFAULT_SETTINGS.posY,
        scale: DEFAULT_SETTINGS.scale,
        wallpaperOpacity: DEFAULT_SETTINGS.wallpaperOpacity,
        backdropDim: DEFAULT_SETTINGS.backdropDim,
        fitMode: DEFAULT_SETTINGS.fitMode,
        flipX: DEFAULT_SETTINGS.flipX,
        videoPlaybackRate: DEFAULT_SETTINGS.videoPlaybackRate,
        volume: DEFAULT_SETTINGS.volume,
        audioEnabled: DEFAULT_SETTINGS.audioEnabled
      }, current);
      writeAtomic(filePath, `${JSON.stringify(current, null, 2)}\n`);
      return current;
    },
    resetAvatars() {
      current = sanitizeSettings({
        ...current,
        avatars: {
          ...DEFAULT_SETTINGS.avatars,
          userPath: current.avatars?.userPath || '',
          assistantPath: current.avatars?.assistantPath || ''
        }
      }, current);
      writeAtomic(filePath, `${JSON.stringify(current, null, 2)}\n`);
      return current;
    },
    resetAppearance() {
      current = sanitizeSettings({
        ...current,
        glassEnabled: DEFAULT_SETTINGS.glassEnabled,
        canvasOpacity: DEFAULT_SETTINGS.canvasOpacity,
        surfaceOpacity: DEFAULT_SETTINGS.surfaceOpacity,
        glassBlur: DEFAULT_SETTINGS.glassBlur,
        backdropDim: DEFAULT_SETTINGS.backdropDim,
        wallpaperBlur: DEFAULT_SETTINGS.wallpaperBlur,
        saturation: DEFAULT_SETTINGS.saturation,
        accentColor: DEFAULT_SETTINGS.accentColor,
        fontFamily: DEFAULT_SETTINGS.fontFamily,
        fitMode: DEFAULT_SETTINGS.fitMode
      }, current);
      writeAtomic(filePath, `${JSON.stringify(current, null, 2)}\n`);
      return current;
    }
  };
}
