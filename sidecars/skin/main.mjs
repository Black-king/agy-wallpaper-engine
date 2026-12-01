import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createCdpInjector } from '../../lib/cdp-injector.mjs';
import { APPEARANCE_PRESETS, createSettingsStore, getAvatarsDir, getCustomMediaDir } from '../../lib/settings.mjs';
import { renderAuxPaneHtml } from '../../lib/ui.mjs';
import { createUpdateChecker, openExternalGitHubUrl, readPluginManifest } from '../../lib/updater.mjs';
import {
  buildCatalogView,
  createMediaRegistry,
  DEFAULT_ASSISTANT_AVATAR,
  DEFAULT_USER_AVATAR,
  importLocalPath,
  resolveActiveAudioUrl,
  resolveActiveMediaUrl,
  saveAvatarImage,
  saveUploadedWallpaper,
  scanWallpaperEngine
} from '../../lib/wallpapers.mjs';

function findPreloadJs(env = process.env) {
  const candidates = [
    env.ANTIGRAVITY_APP_DATA_DIR && join(env.ANTIGRAVITY_APP_DATA_DIR, 'lib', 'node_modules', 'sidecar_sdk', 'preload.js'),
    join(homedir(), '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'preload.js')
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) {
      try { return readFileSync(p, 'utf8'); } catch {}
    }
  }
  return '';
}

function readJsonBody(req, maxBytes = 110 * 1024 * 1024) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolveBody({});
      try { resolveBody(JSON.parse(raw)); }
      catch { reject(new Error('无效的 JSON 请求体')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

async function main() {
  const port = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 0);
  const rawToken = String(process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '').trim();
  const preloadJs = findPreloadJs(process.env);
  const store = createSettingsStore(process.env);
  const mediaRegistry = createMediaRegistry();
  const manifest = readPluginManifest();
  const updater = createUpdateChecker({ getRepoOverride: () => store.get().updateRepo });

  let scannedWe = { libraries: [], scanDirs: [], items: [], scannedAt: 0 };
  let baseOrigin = port > 0 ? `http://127.0.0.1:${port}` : '';

  const authorized = (req, url) => {
    if (!rawToken) return true;
    const rawHeader = req.headers['x-sidecar-token'];
    const provided = String((Array.isArray(rawHeader) ? rawHeader[0] : rawHeader) || url.searchParams.get('token') || '');
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(rawToken, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  };

  function getCatalog() {
    return buildCatalogView(store.get(), scannedWe.items, mediaRegistry, baseOrigin);
  }

  function getAvatarView(s = store.get()) {
    const av = s.avatars || {};
    const hasCustomUser = Boolean(av.userPath && existsSync(av.userPath));
    const hasCustomAssistant = Boolean(av.assistantPath && existsSync(av.assistantPath));
    const userPathUrl = hasCustomUser ? mediaRegistry.registerFile(av.userPath) : '';
    const assistantPathUrl = hasCustomAssistant ? mediaRegistry.registerFile(av.assistantPath) : '';
    return {
      enabled: Boolean(av.enabled),
      size: av.size || 40,
      radius: av.radius ?? 100,
      interval: av.interval || 6,
      hasCustomUser,
      hasCustomAssistant,
      userUrl: userPathUrl ? `${baseOrigin}${userPathUrl}` : DEFAULT_USER_AVATAR,
      assistantUrl: assistantPathUrl ? `${baseOrigin}${assistantPathUrl}` : DEFAULT_ASSISTANT_AVATAR
    };
  }

  function getActiveMediaView(s = store.get()) {
    const catalog = getCatalog();
    const active = catalog.find((item) => item.id === s.activeId) || catalog[0] || null;
    if (!active) return null;
    return {
      id: active.id,
      kind: active.kind,
      url: resolveActiveMediaUrl(active, mediaRegistry, baseOrigin)
    };
  }

  function resolveActivePayload() {
    const s = store.get();
    const avatars = getAvatarView(s);
    if (!s.enabled) return { enabled: false, avatars };
    const catalog = getCatalog();
    const active = catalog.find((item) => item.id === s.activeId) || catalog[0] || null;
    return {
      enabled: true,
      glassEnabled: s.glassEnabled,
      canvasOpacity: s.canvasOpacity,
      surfaceOpacity: s.surfaceOpacity,
      glassBlur: s.glassBlur,
      backdropDim: s.backdropDim,
      wallpaperBlur: s.wallpaperBlur,
      brightness: s.brightness,
      contrast: s.contrast,
      wallpaperSaturation: s.wallpaperSaturation,
      posX: s.posX,
      posY: s.posY,
      scale: s.scale,
      wallpaperOpacity: s.wallpaperOpacity,
      flipX: s.flipX,
      saturation: s.saturation,
      accentColor: s.accentColor,
      fontFamily: s.fontFamily,
      fitMode: s.fitMode,
      paused: s.paused,
      pauseOnBlur: s.pauseOnBlur,
      videoPlaybackRate: s.videoPlaybackRate,
      volume: s.volume,
      audioEnabled: s.audioEnabled,
      avatars,
      wallpaper: active
        ? {
            id: active.id,
            title: active.title,
            kind: active.kind,
            url: resolveActiveMediaUrl(active, mediaRegistry, baseOrigin),
            audioUrl: resolveActiveAudioUrl(active, mediaRegistry, baseOrigin, Boolean(s.audioEnabled && s.volume > 0))
          }
        : null
    };
  }

  // Initial background scan of Steam Wallpaper Engine (non-blocking)
  scanWallpaperEngine()
    .then((res) => {
      scannedWe = { ...res, scannedAt: Date.now() };
      void injector.syncNow();
    })
    .catch(() => {});

  const injector = createCdpInjector({ getPayload: resolveActivePayload });

  // Auto-rotation loop
  let lastRotateAt = Date.now();
  const rotateTimer = setInterval(() => {
    const s = store.get();
    if (!s.enabled || !s.autoRotate) return;
    const intervalMs = Math.max(1, s.rotateMinutes) * 60 * 1000;
    if (Date.now() - lastRotateAt < intervalMs) return;
    const catalog = getCatalog();
    if (catalog.length < 2) return;
    const idx = catalog.findIndex((item) => item.id === s.activeId);
    const next = catalog[(idx + 1) % catalog.length];
    if (next) {
      lastRotateAt = Date.now();
      store.update({ activeId: next.id });
      void injector.syncNow();
    }
  }, 15_000);
  rotateTimer.unref?.();

  // Optional auto update check (disabled by default; runs on startup & every 12h only when enabled)
  if (store.get().autoCheckUpdates) {
    void updater.autoCheck().catch(() => {});
  }
  const updateTimer = setInterval(() => {
    if (store.get().autoCheckUpdates) {
      void updater.autoCheck().catch(() => {});
    }
  }, 12 * 60 * 60 * 1000);
  updateTimer.unref?.();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', baseOrigin || 'http://127.0.0.1');

    // Public loopback grant-based media routes (unguessable random tokens)
    if (req.method === 'GET' && mediaRegistry.handleRequest(req, res, url.pathname)) {
      return;
    }

    if (req.method === 'GET' && url.pathname === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(preloadJs);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(renderAuxPaneHtml({ version: manifest.version }));
      return;
    }

    if (url.pathname.startsWith('/api/')) {
      if (!authorized(req, url)) {
        return sendJson(res, 401, { ok: false, error: 'unauthorized' });
      }

      try {
        if (req.method === 'GET' && url.pathname === '/api/state') {
          const cur = store.get();
          return sendJson(res, 200, {
            ok: true,
            settings: cur,
            avatarView: getAvatarView(cur),
            activeMedia: getActiveMediaView(cur),
            presets: APPEARANCE_PRESETS,
            catalog: getCatalog(),
            cdp: injector.getStatus(),
            update: updater.getState(),
            steam: {
              libraries: scannedWe.libraries,
              scanDirs: scannedWe.scanDirs,
              count: scannedWe.items.length,
              scannedAt: scannedWe.scannedAt
            }
          });
        }

        if (req.method === 'POST' && url.pathname === '/api/settings') {
          const prev = store.get();
          const patch = await readJsonBody(req, 64 * 1024);
          const updated = store.update(patch);
          const cdp = await injector.syncNow();
          if (!prev.autoCheckUpdates && updated.autoCheckUpdates) {
            void updater.autoCheck().catch(() => {});
          }
          return sendJson(res, 200, {
            ok: true,
            settings: updated,
            avatarView: getAvatarView(updated),
            activeMedia: getActiveMediaView(updated),
            update: updater.getState(),
            cdp
          });
        }

        if (req.method === 'POST' && url.pathname === '/api/update/check') {
          const update = await updater.checkNow({ force: true });
          return sendJson(res, 200, { ok: true, update });
        }

        if (req.method === 'POST' && url.pathname === '/api/open-url') {
          const body = await readJsonBody(req, 8 * 1024);
          openExternalGitHubUrl(body?.url);
          return sendJson(res, 200, { ok: true });
        }

        if (req.method === 'POST' && url.pathname === '/api/avatar/upload') {
          const body = await readJsonBody(req, 10 * 1024 * 1024);
          const role = body?.role === 'assistant' ? 'assistant' : 'user';
          const prevPath = role === 'user' ? store.get().avatars?.userPath : store.get().avatars?.assistantPath;
          const savedPath = saveAvatarImage({ role, filename: body?.filename, dataBase64: body?.dataBase64 });
          if (prevPath && prevPath !== savedPath) {
            const avRoot = resolve(getAvatarsDir());
            const absPrev = resolve(prevPath);
            if (absPrev.toLowerCase().startsWith(avRoot.toLowerCase())) {
              try { unlinkSync(absPrev); } catch {}
            }
          }
          const patchKey = role === 'user' ? 'userPath' : 'assistantPath';
          const updated = store.update({ avatars: { [patchKey]: savedPath } });
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, settings: updated, avatarView: getAvatarView(updated), cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/avatar/clear') {
          const body = await readJsonBody(req, 16 * 1024);
          const role = body?.role === 'assistant' ? 'assistant' : 'user';
          const prevPath = role === 'user' ? store.get().avatars?.userPath : store.get().avatars?.assistantPath;
          if (prevPath) {
            const avRoot = resolve(getAvatarsDir());
            const absPrev = resolve(prevPath);
            if (absPrev.toLowerCase().startsWith(avRoot.toLowerCase())) {
              try { unlinkSync(absPrev); } catch {}
            }
          }
          const patchKey = role === 'user' ? 'userPath' : 'assistantPath';
          const updated = store.update({ avatars: { [patchKey]: '' } });
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, settings: updated, avatarView: getAvatarView(updated), cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/avatar/reset') {
          const updated = store.resetAvatars();
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, settings: updated, avatarView: getAvatarView(updated), cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/reset-appearance') {
          const updated = store.resetAppearance();
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, settings: updated, cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/reset-playback') {
          const updated = store.resetPlayback();
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, settings: updated, cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/restore-default') {
          const updated = store.update({ enabled: false });
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, settings: updated, cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/next') {
          const catalog = getCatalog();
          if (catalog.length) {
            const s = store.get();
            const idx = catalog.findIndex((item) => item.id === s.activeId);
            const next = catalog[(idx + 1) % catalog.length];
            lastRotateAt = Date.now();
            const updated = store.update({ enabled: true, activeId: next.id });
            const cdp = await injector.syncNow();
            return sendJson(res, 200, { ok: true, settings: updated, activeMedia: getActiveMediaView(updated), cdp });
          }
          return sendJson(res, 200, { ok: true, settings: store.get(), activeMedia: getActiveMediaView(), cdp: injector.getStatus() });
        }

        if (req.method === 'POST' && url.pathname === '/api/scan-we') {
          const resScan = await scanWallpaperEngine();
          scannedWe = { ...resScan, scannedAt: Date.now() };
          return sendJson(res, 200, {
            ok: true,
            catalog: getCatalog(),
            steam: {
              libraries: scannedWe.libraries,
              scanDirs: scannedWe.scanDirs,
              count: scannedWe.items.length,
              scannedAt: scannedWe.scannedAt
            }
          });
        }

        if (req.method === 'POST' && url.pathname === '/api/upload') {
          const body = await readJsonBody(req, 110 * 1024 * 1024);
          const saved = saveUploadedWallpaper(body);
          const cur = store.get();
          const list = [saved, ...(cur.customWallpapers || []).filter((x) => x.id !== saved.id)];
          const updated = store.update({ enabled: true, activeId: saved.id, customWallpapers: list });
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, item: saved, settings: updated, activeMedia: getActiveMediaView(updated), catalog: getCatalog(), cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/import-path') {
          const body = await readJsonBody(req, 32 * 1024);
          const imported = importLocalPath(body?.path);
          const cur = store.get();
          const list = [imported, ...(cur.customWallpapers || []).filter((x) => x.id !== imported.id)];
          const updated = store.update({ enabled: true, activeId: imported.id, customWallpapers: list });
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, item: imported, settings: updated, activeMedia: getActiveMediaView(updated), catalog: getCatalog(), cdp });
        }

        if (req.method === 'POST' && url.pathname === '/api/delete-custom') {
          const body = await readJsonBody(req, 16 * 1024);
          const id = String(body?.id || '');
          const cur = store.get();
          const target = (cur.customWallpapers || []).find((x) => x.id === id);
          const list = (cur.customWallpapers || []).filter((x) => x.id !== id);
          // Only unlink physical file if it lives inside our own custom uploads directory
          if (target?.filePath) {
            const customRoot = resolve(getCustomMediaDir());
            const abs = resolve(target.filePath);
            if (abs.toLowerCase().startsWith(customRoot.toLowerCase())) {
              try { unlinkSync(abs); } catch {}
            }
          }
          const patch = { customWallpapers: list };
          if (cur.activeId === id) {
            const nextCatalog = buildCatalogView({ ...cur, customWallpapers: list }, scannedWe.items, mediaRegistry, baseOrigin);
            patch.activeId = nextCatalog[0]?.id || '';
          }
          const updated = store.update(patch);
          const cdp = await injector.syncNow();
          return sendJson(res, 200, { ok: true, settings: updated, activeMedia: getActiveMediaView(updated), catalog: getCatalog(), cdp });
        }
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  if (port > 0) {
    await new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen);
      server.listen(port, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseOrigin = `http://127.0.0.1:${addr.port}`;
        }
        resolveListen();
      });
    });
  } else {
    // Fallback ephemeral port if launched standalone without ANTIGRAVITY_SIDECAR_WEB_PORT
    await new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseOrigin = `http://127.0.0.1:${addr.port}`;
        }
        resolveListen();
      });
    });
  }

  const shutdown = async () => {
    clearInterval(rotateTimer);
    clearInterval(updateTimer);
    await injector.stop().catch(() => {});
    server.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  process.stderr.write(`[agy-wallpaper-engine] fatal: ${err instanceof Error ? err.stack || err.message : String(err)}\n`);
  process.exit(1);
});
