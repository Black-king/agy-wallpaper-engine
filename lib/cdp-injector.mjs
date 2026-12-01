import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const HUB_TITLE_RE = /(?:(?:^| - |\(\d+\) )Antigravity(?:\s*(?:\([^)]+\)|\[[^\]]+\]))?|(?:\s|^)(?:\((?:SSH|WSL):\s*[^)]+\)|\[(?:SSH|WSL):\s*[^\]]+\]))$/;
const HUB_PATH_RE = /^\/(?:c\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}|powertools|customizations|automations)(?:\/|$)/;

function devToolsPortFile(env = process.env) {
  if (env.ANTIGRAVITY_CDP_PORT_FILE) return env.ANTIGRAVITY_CDP_PORT_FILE;
  if (env.AGY_BROWSER_ACTIVE_PORT_FILE) return env.AGY_BROWSER_ACTIVE_PORT_FILE;
  const userData = env.ANTIGRAVITY_USER_DATA_DIR
    || (process.platform === 'win32'
      ? join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity')
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support', 'Antigravity')
        : join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Antigravity'));
  return join(userData, 'DevToolsActivePort');
}

function readDebugPort(env = process.env) {
  const file = devToolsPortFile(env);
  if (!existsSync(file)) return null;
  try {
    const [portLine = '', wsPath = ''] = readFileSync(file, 'utf8').trim().split(/\r?\n/);
    const port = Number(portLine.trim());
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { port, wsPath: wsPath.trim(), file };
  } catch {
    return null;
  }
}

function isHubTarget(target) {
  if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) return false;
  try {
    const u = new URL(target.url || '');
    const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    if (!isLoopback || (u.protocol !== 'https:' && u.protocol !== 'http:')) return false;
    return HUB_TITLE_RE.test(target.title || '') || HUB_PATH_RE.test(u.pathname);
  } catch {
    return false;
  }
}

function openCdpSocket(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let seq = 0;
    const openTimer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error('CDP 连接超时'));
    }, 4500);

    const failAll = (reason) => {
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error(reason));
      }
      pending.clear();
    };

    ws.addEventListener('error', () => {
      clearTimeout(openTimer);
      reject(new Error('CDP 连接错误'));
    });
    ws.addEventListener('close', () => failAll('CDP 已断开'));
    ws.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(String(event.data)); } catch { return; }
      const p = pending.get(msg.id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || 'CDP error'));
      else p.resolve(msg.result);
    });
    ws.addEventListener('open', () => {
      clearTimeout(openTimer);
      resolve({
        ws,
        isOpen: () => ws.readyState === WebSocket.OPEN,
        close: () => { try { ws.close(); } catch {} },
        send(method, params = {}) {
          if (ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('CDP 未连接'));
          return new Promise((res, rej) => {
            const id = ++seq;
            const timer = setTimeout(() => {
              pending.delete(id);
              rej(new Error(`${method} 超时`));
            }, 8000);
            pending.set(id, { resolve: res, reject: rej, timer });
            ws.send(JSON.stringify({ id, method, params }));
          });
        }
      });
    });
  });
}

function buildInjectExpression(payload) {
  const serialized = JSON.stringify(payload);
  return `(() => {
    const cfg = ${serialized};
    const STYLE_ID = 'agy-ws-style';
    const LAYER_ID = 'agy-ws-backdrop';
    const AVATAR_STYLE_ID = 'agy-ws-avatar-style';
    const root = document.documentElement;

    function cleanupWallpaper() {
      root.removeAttribute('data-agy-ws');
      root.removeAttribute('data-agy-ws-glass');
      const oldStyle = document.getElementById(STYLE_ID);
      if (oldStyle) oldStyle.remove();
      const oldLayer = document.getElementById(LAYER_ID);
      if (oldLayer) oldLayer.remove();
      if (window.__agyWsCleanup) {
        try { window.__agyWsCleanup(); } catch {}
        window.__agyWsCleanup = null;
      }
      window.__agyWsWpSig = '';
    }

    function cleanupAvatars() {
      root.removeAttribute('data-agy-ws-avatars');
      const oldAv = document.getElementById(AVATAR_STYLE_ID);
      if (oldAv) oldAv.remove();
      if (window.__agyWsAvObserver) {
        try { window.__agyWsAvObserver.disconnect(); } catch {}
        window.__agyWsAvObserver = null;
      }
      document.querySelectorAll('[data-agy-av-show]').forEach((el) => el.removeAttribute('data-agy-av-show'));
      window.__agyWsAvSig = '';
    }

    // ── 1) Independent Custom Chat Avatars ─────────────────────────────────
    function applyAvatars(av) {
      if (!av || !av.enabled) {
        cleanupAvatars();
        return;
      }
      const avSig = JSON.stringify(av);
      const size = Math.max(24, Math.min(64, Number(av.size) || 40));
      const radiusPct = Math.max(0, Math.min(100, Number(av.radius ?? 100))) * 0.5;
      const interval = Math.max(1, Math.min(20, Number(av.interval) || 6));
      const gap = 12;
      const safeUser = String(av.userUrl || '').replace(/"/g, '%22');
      const safeBot = String(av.assistantUrl || '').replace(/"/g, '%22');

      const tagAssistantSteps = () => {
        const responses = document.querySelectorAll('[data-testid="agent-response"]');
        let globalCount = 0;
        responses.forEach((resp) => {
          const stepList = resp.querySelector('[data-step-list="true"]');
          const blocks = stepList
            ? [...stepList.children].filter((el) => el.nodeType === 1 && el.offsetHeight > 12)
            : [];
          if (!blocks.length) {
            if (resp.hasAttribute('data-agy-av-show')) resp.removeAttribute('data-agy-av-show');
            return;
          }
          if (resp.hasAttribute('data-agy-av-show')) resp.removeAttribute('data-agy-av-show');
          // Mark first meaningful block of every turn, plus every Nth block on long multi-step turns
          let turnBlockIdx = 0;
          blocks.forEach((blk) => {
            const shouldShow = turnBlockIdx === 0 || (interval > 0 && turnBlockIdx % interval === 0);
            if (shouldShow) {
              if (blk.getAttribute('data-agy-av-show') !== '1') blk.setAttribute('data-agy-av-show', '1');
            } else if (blk.hasAttribute('data-agy-av-show')) {
              blk.removeAttribute('data-agy-av-show');
            }
            turnBlockIdx += 1;
            globalCount += 1;
          });
        });
        return globalCount;
      };

      if (window.__agyWsAvSig === avSig && document.getElementById(AVATAR_STYLE_ID)) {
        tagAssistantSteps();
        return;
      }

      root.setAttribute('data-agy-ws-avatars', '1');
      const avCss = \`
        html[data-agy-ws-avatars="1"] {
          --agy-av-size: \${size}px;
          --agy-av-radius: \${radiusPct}%;
          --agy-av-gap: \${gap}px;
          --agy-av-user: url("\${safeUser}");
          --agy-av-bot: url("\${safeBot}");
        }
        /* User message row: bubble stays right, avatar sits cleanly on the right edge */
        html[data-agy-ws-avatars="1"] [data-testid="user-message"] > div.flex.w-full.flex-row {
          align-items: flex-start !important;
          gap: var(--agy-av-gap) !important;
        }
        html[data-agy-ws-avatars="1"] [data-testid="user-message"] > div.flex.w-full.flex-row::after {
          content: "";
          display: block;
          width: var(--agy-av-size);
          height: var(--agy-av-size);
          flex: 0 0 var(--agy-av-size);
          margin-top: 22px;
          border-radius: var(--agy-av-radius);
          background-image: var(--agy-av-user);
          background-size: cover;
          background-position: center;
          background-repeat: no-repeat;
          border: 1.5px solid rgba(255, 255, 255, 0.28);
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.30);
        }
        /* Assistant response: clean left gutter for assistant avatar, chat split left/right */
        html[data-agy-ws-avatars="1"] [data-testid="agent-response"] {
          position: relative !important;
          padding-left: calc(var(--agy-av-size) + var(--agy-av-gap)) !important;
        }
        html[data-agy-ws-avatars="1"] [data-testid="agent-response"] [data-step-list="true"] > [data-agy-av-show="1"] {
          position: relative !important;
          min-height: calc(var(--agy-av-size) + 4px) !important;
        }
        html[data-agy-ws-avatars="1"] [data-testid="agent-response"] [data-step-list="true"] > [data-agy-av-show="1"]::before {
          content: "";
          position: absolute;
          left: calc(-1 * (var(--agy-av-size) + var(--agy-av-gap)));
          top: 2px;
          width: var(--agy-av-size);
          height: var(--agy-av-size);
          border-radius: var(--agy-av-radius);
          background-image: var(--agy-av-bot);
          background-size: cover;
          background-position: center;
          background-repeat: no-repeat;
          border: 1.5px solid rgba(255, 255, 255, 0.26);
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.30);
          pointer-events: none;
        }
      \`;

      let avStyleEl = document.getElementById(AVATAR_STYLE_ID);
      if (!avStyleEl) {
        avStyleEl = document.createElement('style');
        avStyleEl.id = AVATAR_STYLE_ID;
        document.head.appendChild(avStyleEl);
      }
      avStyleEl.textContent = avCss;

      tagAssistantSteps();
      if (window.__agyWsAvObserver) {
        try { window.__agyWsAvObserver.disconnect(); } catch {}
      }
      let avTimer = null;
      const host = document.querySelector('[data-main-content-body="true"]') || document.body;
      const obs = new MutationObserver(() => {
        clearTimeout(avTimer);
        avTimer = setTimeout(tagAssistantSteps, 120);
      });
      obs.observe(host, { childList: true, subtree: true });
      window.__agyWsAvObserver = obs;
      window.__agyWsAvSig = avSig;
    }

    applyAvatars(cfg?.avatars);

    // ── 2) Wallpaper & Liquid Glass ────────────────────────────────────────
    if (!cfg || !cfg.enabled || !cfg.wallpaper) {
      cleanupWallpaper();
      return { ok: true, active: false, avatars: Boolean(cfg?.avatars?.enabled) };
    }

    const wpCfg = { ...cfg, avatars: undefined };
    const sig = JSON.stringify(wpCfg);
    if (window.__agyWsWpSig === sig && document.getElementById(STYLE_ID) && document.getElementById(LAYER_ID)) {
      const vid = document.querySelector('#' + LAYER_ID + ' video');
      const aud = document.querySelector('#' + LAYER_ID + ' audio.agy-ws-audio');
      const shouldPause = Boolean(cfg.paused)
        || (Boolean(cfg.pauseOnBlur) && (document.visibilityState !== 'visible' || !document.hasFocus()));
      if (vid) {
        vid.playbackRate = cfg.videoPlaybackRate || 1;
        if (shouldPause && !vid.paused) vid.pause();
        else if (!shouldPause && vid.paused) vid.play().catch(() => {});
      }
      if (aud) {
        if ((shouldPause || !cfg.audioEnabled || Number(cfg.volume) <= 0) && !aud.paused) aud.pause();
        else if (!shouldPause && cfg.audioEnabled && Number(cfg.volume) > 0 && aud.paused) aud.play().catch(() => {});
      }
      return { ok: true, active: true, unchanged: true };
    }

    root.setAttribute('data-agy-ws', '1');
    if (cfg.glassEnabled) root.setAttribute('data-agy-ws-glass', '1');
    else root.removeAttribute('data-agy-ws-glass');

    const canvasOp = Math.max(0, Math.min(85, Number(cfg.canvasOpacity ?? 12)));
    const op = Math.max(15, Math.min(92, Number(cfg.surfaceOpacity ?? 50)));
    const sidebarOp = Math.min(92, op + 4);
    const cardOp = Math.min(94, op + 12);
    const composerOp = Math.min(94, op + 14);
    const popoverOp = Math.min(96, op + 30);
    const blurPx = Math.max(0, Math.min(36, Number(cfg.glassBlur ?? 18)));
    const wpBlur = Math.max(0, Math.min(24, Number(cfg.wallpaperBlur ?? 0)));
    const brightness = Math.max(20, Math.min(200, Number(cfg.brightness ?? 100)));
    const contrast = Math.max(20, Math.min(200, Number(cfg.contrast ?? 100)));
    const wpSat = Math.max(0, Math.min(200, Number(cfg.wallpaperSaturation ?? 100)));
    const posX = Math.max(0, Math.min(100, Number(cfg.posX ?? 50)));
    const posY = Math.max(0, Math.min(100, Number(cfg.posY ?? 50)));
    const scaleVal = Math.max(50, Math.min(200, Number(cfg.scale ?? 100))) / 100;
    const wpOpacity = Math.max(0, Math.min(100, Number(cfg.wallpaperOpacity ?? 100))) / 100;
    const flipX = Boolean(cfg.flipX);
    const dim = Math.max(0, Math.min(85, Number(cfg.backdropDim ?? 22))) / 100;
    const sat = Math.max(100, Math.min(220, Number(cfg.saturation ?? 145)));
    const fit = ['cover', 'contain', 'none', 'fill'].includes(cfg.fitMode) ? cfg.fitMode : 'cover';

    const filters = [];
    if (wpBlur > 0) filters.push('blur(' + wpBlur + 'px)');
    if (brightness !== 100) filters.push('brightness(' + brightness + '%)');
    if (contrast !== 100) filters.push('contrast(' + contrast + '%)');
    if (wpSat !== 100) filters.push('saturate(' + wpSat + '%)');
    const filterCss = filters.length ? filters.join(' ') : 'none';

    const transforms = [];
    if (scaleVal !== 1) transforms.push('scale(' + scaleVal.toFixed(3) + ')');
    if (flipX) transforms.push('scaleX(-1)');
    const transformCss = transforms.length ? transforms.join(' ') : 'none';

    const accentRule = cfg.accentColor
      ? ':root, .dark { --primary: ' + cfg.accentColor + ' !important; --ring: ' + cfg.accentColor + ' !important; }'
      : '';
    const fontRule = cfg.fontFamily
      ? 'html[data-agy-ws="1"] body { font-family: ' + cfg.fontFamily + ', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important; }'
      : '';

    const glassCss = cfg.glassEnabled ? \`
      html[data-agy-ws-glass="1"] {
        --agy-ws-canvas: color-mix(in srgb, var(--background, #070708) \${canvasOp}%, transparent);
        --agy-ws-sidebar: color-mix(in srgb, var(--sidebar, #111114) \${sidebarOp}%, transparent);
        --agy-ws-card: color-mix(in srgb, var(--card, #131317) \${cardOp}%, transparent);
        --agy-ws-composer: color-mix(in srgb, var(--card, #131317) \${composerOp}%, transparent);
        --agy-ws-popover: color-mix(in srgb, var(--card, #131317) \${popoverOp}%, transparent);
        --agy-ws-border: color-mix(in srgb, var(--foreground, #ffffff) 12%, transparent);
      }
      /* Outer Antigravity shells must be transparent so the wallpaper shows through */
      html[data-agy-ws-glass="1"] .agy-shell,
      html[data-agy-ws-glass="1"] .agy-inset-shell {
        --shell: transparent !important;
        --shell-canvas: transparent !important;
        background: transparent !important;
        background-color: transparent !important;
      }
      html[data-agy-ws-glass="1"] .agy-inset-shell {
        position: relative !important;
        z-index: 1 !important;
      }
      /* Main chat content area: very light tint so wallpaper shines vividly */
      html[data-agy-ws-glass="1"] [data-main-content-body="true"],
      html[data-agy-ws-glass="1"] main,
      html[data-agy-ws-glass="1"] .bg-background {
        background: var(--agy-ws-canvas) !important;
        background-color: var(--agy-ws-canvas) !important;
      }
      /* Side panel host container: translucent frosted glass */
      html[data-agy-ws-glass="1"] [data-side-panel-body="true"],
      html[data-agy-ws-glass="1"] [data-testid="sidecar-iframe-slot"] {
        background: color-mix(in srgb, var(--background, #070708) \${Math.min(82, op + 8)}%, transparent) !important;
        background-color: color-mix(in srgb, var(--background, #070708) \${Math.min(82, op + 8)}%, transparent) !important;
        backdrop-filter: blur(\${blurPx}px) saturate(\${sat}%) !important;
        -webkit-backdrop-filter: blur(\${blurPx}px) saturate(\${sat}%) !important;
      }
      /* Left sidebar & top chrome: frosted Liquid Glass */
      html[data-agy-ws-glass="1"] aside,
      html[data-agy-ws-glass="1"] nav,
      html[data-agy-ws-glass="1"] [data-sidebar="sidebar"],
      html[data-agy-ws-glass="1"] .bg-sidebar {
        background: var(--agy-ws-sidebar) !important;
        background-color: var(--agy-ws-sidebar) !important;
        backdrop-filter: blur(\${blurPx}px) saturate(\${sat}%) !important;
        -webkit-backdrop-filter: blur(\${blurPx}px) saturate(\${sat}%) !important;
        border-color: var(--agy-ws-border) !important;
      }
      /* Keep top title/menu bar strictly above workspace shells so dropdown menus are never hidden */
      html[data-agy-ws="1"] .agy-shell > .bg-sidebar,
      html[data-agy-ws="1"] .agy-shell > :has([data-testid="title-menu-bar"]) {
        position: relative !important;
        z-index: 60 !important;
      }
      html[data-agy-ws-glass="1"] .agy-shell [data-testid="title-menu-bar"] {
        background: transparent !important;
        background-color: transparent !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      /* Composer input box */
      html[data-agy-ws-glass="1"] .surface-composer {
        background: var(--agy-ws-composer) !important;
        background-color: var(--agy-ws-composer) !important;
        backdrop-filter: blur(\${blurPx}px) saturate(\${sat}%) !important;
        -webkit-backdrop-filter: blur(\${blurPx}px) saturate(\${sat}%) !important;
        border: 1px solid var(--agy-ws-border) !important;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25), inset 0 1px 0 color-mix(in srgb, #ffffff 14%, transparent) !important;
      }
      /* Cards, code blocks, message bubbles */
      html[data-agy-ws-glass="1"] .bg-card,
      html[data-agy-ws-glass="1"] pre,
      html[data-agy-ws-glass="1"] [data-testid="user-message-bubble"] {
        background-color: var(--agy-ws-card) !important;
        backdrop-filter: blur(\${Math.max(6, Math.round(blurPx * 0.75))}px) saturate(\${sat}%) !important;
        -webkit-backdrop-filter: blur(\${Math.max(6, Math.round(blurPx * 0.75))}px) saturate(\${sat}%) !important;
        border-color: var(--agy-ws-border) !important;
      }
      /* Dialogs, dropdown menus, popovers stay high-contrast & legible */
      html[data-agy-ws-glass="1"] [role="dialog"],
      html[data-agy-ws-glass="1"] [role="menu"],
      html[data-agy-ws-glass="1"] [role="listbox"],
      html[data-agy-ws-glass="1"] [data-radix-popper-content-wrapper] > *,
      html[data-agy-ws-glass="1"] .bg-popover {
        background-color: var(--agy-ws-popover) !important;
        backdrop-filter: blur(\${Math.min(32, blurPx + 6)}px) saturate(\${sat}%) !important;
        -webkit-backdrop-filter: blur(\${Math.min(32, blurPx + 6)}px) saturate(\${sat}%) !important;
        border-color: var(--agy-ws-border) !important;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28), inset 0 1px 0 color-mix(in srgb, #ffffff 16%, transparent) !important;
      }
    \` : \`
      html[data-agy-ws="1"] .agy-shell,
      html[data-agy-ws="1"] .agy-inset-shell {
        --shell: transparent !important;
        --shell-canvas: transparent !important;
        background: transparent !important;
      }
      html[data-agy-ws="1"] [data-main-content-body="true"],
      html[data-agy-ws="1"] main,
      html[data-agy-ws="1"] .bg-background {
        background: color-mix(in srgb, var(--background, #070708) \${canvasOp}%, transparent) !important;
        background-color: color-mix(in srgb, var(--background, #070708) \${canvasOp}%, transparent) !important;
      }
    \`;

    const css = \`
      html[data-agy-ws="1"],
      html[data-agy-ws="1"] body {
        background: transparent !important;
      }
      html[data-agy-ws="1"] #root,
      html[data-agy-ws="1"] #app {
        position: relative;
        z-index: 1;
        background-color: transparent !important;
      }
      #\${LAYER_ID} {
        position: fixed;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        overflow: hidden;
        user-select: none;
        background: #0b1120;
      }
      #\${LAYER_ID} .agy-ws-media {
        position: absolute;
        inset: \${wpBlur > 0 ? '-' + (wpBlur * 2) + 'px' : '0'};
        width: \${wpBlur > 0 ? 'calc(100% + ' + (wpBlur * 4) + 'px)' : '100%'};
        height: \${wpBlur > 0 ? 'calc(100% + ' + (wpBlur * 4) + 'px)' : '100%'};
        object-fit: \${fit};
        object-position: \${posX}% \${posY}%;
        transform-origin: \${posX}% \${posY}%;
        transform: \${transformCss};
        opacity: \${wpOpacity};
        border: 0;
        filter: \${filterCss};
        transition: opacity 220ms ease, filter 120ms ease, transform 120ms ease;
      }
      #\${LAYER_ID} .agy-ws-scrim {
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, \${dim});
        transition: background 180ms ease;
      }
      \${glassCss}
      \${accentRule}
      \${fontRule}
    \`;

    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;

    let layer = document.getElementById(LAYER_ID);
    if (!layer) {
      layer = document.createElement('div');
      layer.id = LAYER_ID;
      layer.setAttribute('aria-hidden', 'true');
      document.body.prepend(layer);
    }

    const wp = cfg.wallpaper;
    const mediaKey = wp.kind + '|' + (wp.url || '');
    if (layer.dataset.mediaKey !== mediaKey) {
      layer.dataset.mediaKey = mediaKey;
      layer.innerHTML = '';
      if (wp.kind === 'image' && wp.url) {
        const img = document.createElement('img');
        img.className = 'agy-ws-media';
        img.src = wp.url;
        img.alt = '';
        img.decoding = 'async';
        layer.appendChild(img);
      } else if (wp.kind === 'video' && wp.url) {
        const video = document.createElement('video');
        video.className = 'agy-ws-media';
        video.src = wp.url;
        video.autoplay = !cfg.paused;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.playbackRate = cfg.videoPlaybackRate || 1;
        layer.appendChild(video);
        if (!cfg.paused) video.play().catch(() => {});
      } else if (wp.kind === 'web' && wp.url) {
        const iframe = document.createElement('iframe');
        iframe.className = 'agy-ws-media';
        iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.src = wp.url;
        layer.appendChild(iframe);
      }
      const scrim = document.createElement('div');
      scrim.className = 'agy-ws-scrim';
      layer.appendChild(scrim);
    }

    // Separate BGM audio element for Scene wallpapers with embedded sounds/*.mp3
    let bgmEl = layer.querySelector('audio.agy-ws-audio');
    const desiredAudio = (cfg.audioEnabled && Number(cfg.volume) > 0 && wp.audioUrl) ? wp.audioUrl : '';
    if (desiredAudio) {
      if (!bgmEl) {
        bgmEl = document.createElement('audio');
        bgmEl.className = 'agy-ws-audio';
        bgmEl.loop = true;
        bgmEl.preload = 'auto';
        layer.appendChild(bgmEl);
      }
      if (bgmEl.dataset.src !== desiredAudio) {
        bgmEl.dataset.src = desiredAudio;
        bgmEl.src = desiredAudio;
      }
    } else if (bgmEl) {
      try { bgmEl.pause(); } catch {}
      bgmEl.remove();
      bgmEl = null;
    }

    if (window.__agyWsCleanup) {
      try { window.__agyWsCleanup(); } catch {}
    }

    const syncMediaState = () => {
      const vid = layer.querySelector('video');
      const aud = layer.querySelector('audio.agy-ws-audio');
      const vol = Math.max(0, Math.min(1, Number(cfg.volume ?? 50) / 100));
      const wantSound = Boolean(cfg.audioEnabled) && vol > 0;
      const shouldPause = Boolean(cfg.paused)
        || (Boolean(cfg.pauseOnBlur) && (document.visibilityState !== 'visible' || !document.hasFocus()));

      if (vid) {
        vid.playbackRate = cfg.videoPlaybackRate || 1;
        // If a separate Scene BGM audio track exists, mute video to avoid double tracks
        vid.volume = vol;
        vid.muted = Boolean(aud) || !wantSound;
        if (shouldPause) {
          if (!vid.paused) vid.pause();
        } else if (vid.paused) {
          vid.play().catch(() => {
            vid.muted = true;
            vid.play().catch(() => {});
          });
        }
      }

      if (aud) {
        aud.volume = vol;
        aud.muted = !wantSound;
        if (shouldPause || !wantSound) {
          if (!aud.paused) aud.pause();
        } else if (aud.paused) {
          aud.play().catch(() => {});
        }
      }
    };

    const onVis = () => syncMediaState();
    const onBlur = () => syncMediaState();
    const onFocus = () => syncMediaState();
    const onUnlock = () => syncMediaState();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pointerdown', onUnlock, { once: true, passive: true });
    window.addEventListener('keydown', onUnlock, { once: true, passive: true });
    window.__agyWsCleanup = () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pointerdown', onUnlock);
      window.removeEventListener('keydown', onUnlock);
    };
    syncMediaState();

    window.__agyWsWpSig = sig;
    return { ok: true, active: true, kind: wp.kind, avatars: Boolean(cfg?.avatars?.enabled) };
  })()`;
}

export function createCdpInjector({ getPayload, env = process.env }) {
  const connections = new Map(); // targetId -> { cdp, url }
  let status = {
    connected: false,
    portFound: false,
    targets: 0,
    lastSyncAt: 0,
    lastError: ''
  };
  let stopped = false;
  let syncInFlight = false;

  async function listHubTargets(port) {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(3000)
    });
    if (!res.ok) throw new Error(`CDP /json/list HTTP ${res.status}`);
    const list = await res.json();
    return Array.isArray(list) ? list.filter(isHubTarget) : [];
  }

  async function syncNow() {
    if (stopped || syncInFlight) return status;
    syncInFlight = true;
    try {
      const portInfo = readDebugPort(env);
      if (!portInfo) {
        for (const item of connections.values()) item.cdp.close();
        connections.clear();
        status = {
          connected: false,
          portFound: false,
          targets: 0,
          lastSyncAt: Date.now(),
          lastError: '未检测到 DevToolsActivePort（请确保 Antigravity 带 --remote-debugging-port=0 启动）'
        };
        return status;
      }

      const targets = await listHubTargets(portInfo.port);
      const validIds = new Set(targets.map((t) => t.id));
      for (const [id, entry] of connections.entries()) {
        if (!validIds.has(id) || !entry.cdp.isOpen()) {
          entry.cdp.close();
          connections.delete(id);
        }
      }

      const payload = getPayload();
      const expr = buildInjectExpression(payload);
      let attached = 0;

      for (const target of targets) {
        let entry = connections.get(target.id);
        if (!entry || !entry.cdp.isOpen()) {
          try {
            const cdp = await openCdpSocket(target.webSocketDebuggerUrl);
            entry = { cdp, url: target.url };
            connections.set(target.id, entry);
          } catch (err) {
            status.lastError = err.message;
            continue;
          }
        }
        try {
          await entry.cdp.send('Runtime.evaluate', {
            expression: expr,
            returnByValue: true
          });
          attached += 1;
        } catch (err) {
          entry.cdp.close();
          connections.delete(target.id);
          status.lastError = err.message;
        }
      }

      status = {
        connected: attached > 0,
        portFound: true,
        targets: attached,
        lastSyncAt: Date.now(),
        lastError: attached > 0 ? '' : (targets.length ? status.lastError : '未发现 Antigravity 主窗口页面')
      };
      return status;
    } catch (err) {
      status = {
        connected: false,
        portFound: Boolean(readDebugPort(env)),
        targets: 0,
        lastSyncAt: Date.now(),
        lastError: err instanceof Error ? err.message : String(err)
      };
      return status;
    } finally {
      syncInFlight = false;
    }
  }

  const timer = setInterval(() => {
    void syncNow();
  }, 2500);
  timer.unref?.();
  void syncNow();

  return {
    getStatus: () => ({ ...status }),
    syncNow,
    async stop() {
      stopped = true;
      clearInterval(timer);
      const cleanupExpr = buildInjectExpression({ enabled: false, avatars: { enabled: false } });
      for (const entry of connections.values()) {
        if (entry.cdp.isOpen()) {
          await entry.cdp.send('Runtime.evaluate', { expression: cleanupExpr, returnByValue: true }).catch(() => {});
        }
        entry.cdp.close();
      }
      connections.clear();
    }
  };
}
