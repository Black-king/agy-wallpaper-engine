(() => {
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const headers = (json = false) => {
    const h = {};
    if (token) h['x-sidecar-token'] = token;
    if (json) h['Content-Type'] = 'application/json';
    return h;
  };
  const apiUrl = (p) => (token ? p + (p.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token) : p);

  async function api(path, method = 'GET', body) {
    const res = await fetch(apiUrl(path), {
      method,
      headers: headers(body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || 'HTTP ' + res.status);
    return data;
  }

  const $ = (id) => document.getElementById(id);

  let state = { settings: {}, avatarView: {}, activeMedia: null, update: null, presets: [], catalog: [], cdp: {}, steam: {} };
  let filteredList = [];
  let selectedRatings = new Set(); // empty = all ratings
  let focusIndex = 0;
  let railMode = 'coverflow'; // 'coverflow' | 'grid'
  let drawerOpen = false;
  let currentAmbientHex = '#38bdf8';
  let currentHeroVideoSrc = '';
  let lastExtractedUrl = '';
  let patchTimer = null;
  let pendingPatch = {};
  let toastTimer = null;

  // Persistent DOM cache for 3D Cover Flow cards (smooth CSS transitions)
  const cardNodes = new Map();

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + toHex(r) + toHex(g) + toHex(b);
  }

  function setAmbientRgb(r, g, b) {
    const root = document.documentElement.style;
    root.setProperty('--glow-r', String(Math.round(r)));
    root.setProperty('--glow-g', String(Math.round(g)));
    root.setProperty('--glow-b', String(Math.round(b)));
    currentAmbientHex = rgbToHex(r, g, b);
  }

  function extractAmbientFromImage(imgEl, srcKey) {
    if (!imgEl || !srcKey || srcKey === lastExtractedUrl) return;
    if (!imgEl.naturalWidth || !imgEl.naturalHeight) return;
    lastExtractedUrl = srcKey;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 16;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(imgEl, 0, 0, 24, 16);
      const data = ctx.getImageData(0, 0, 24, 16).data;
      let bestR = 56, bestG = 189, bestB = 248, bestWeight = 0;
      let sumR = 0, sumG = 0, sumB = 0, sumW = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        // Prefer luminous & saturated colors for cinema glow
        if (lum > 0.14 && lum < 0.92) {
          const w = 0.25 + sat * 2.4 + (1 - Math.abs(lum - 0.55));
          sumR += r * w;
          sumG += g * w;
          sumB += b * w;
          sumW += w;
          if (w > bestWeight) {
            bestWeight = w;
            bestR = r;
            bestG = g;
            bestB = b;
          }
        }
      }
      if (sumW > 0) {
        const avgR = sumR / sumW;
        const avgG = sumG / sumW;
        const avgB = sumB / sumW;
        // Blend weighted average with peak vibrant tone
        const r = Math.min(255, avgR * 0.65 + bestR * 0.35 + 14);
        const g = Math.min(255, avgG * 0.65 + bestG * 0.35 + 14);
        const b = Math.min(255, avgB * 0.65 + bestB * 0.35 + 18);
        setAmbientRgb(r, g, b);
      }
    } catch {
      // Fallback gracefully if canvas is tainted
      setAmbientRgb(56, 189, 248);
    }
  }

  function queuePatch(patch, immediate = false) {
    if (patch && patch.avatars && pendingPatch.avatars) {
      pendingPatch.avatars = { ...pendingPatch.avatars, ...patch.avatars };
      const rest = { ...patch };
      delete rest.avatars;
      Object.assign(pendingPatch, rest);
    } else {
      Object.assign(pendingPatch, patch);
    }
    clearTimeout(patchTimer);
    const flush = async () => {
      const payload = pendingPatch;
      pendingPatch = {};
      try {
        const res = await api('/api/settings', 'POST', payload);
        state.settings = res.settings;
        if (res.avatarView) state.avatarView = res.avatarView;
        if (res.activeMedia !== undefined) state.activeMedia = res.activeMedia;
        if (res.update) state.update = res.update;
        if (res.cdp) state.cdp = res.cdp;
        renderHudState();
        renderUpdateCard();
        renderHeroStage();
        updateRailActiveMarkers();
      } catch (err) {
        showToast('保存失败：' + err.message);
      }
    };
    if (immediate) void flush();
    else patchTimer = setTimeout(flush, 45);
  }

  function kindLabel(k) {
    if (k === 'video') return '视频';
    if (k === 'web') return 'Web';
    return '图片';
  }

  function ratingLabel(r) {
    if (r === 'everyone') return '全年龄';
    if (r === 'pg13') return 'PG13';
    if (r === 'mature') return '成人';
    return '未分级';
  }

  function getActiveItem() {
    return (state.catalog || []).find((x) => x.id === state.settings?.activeId) || state.catalog?.[0] || null;
  }

  function getFocusedItem() {
    if (!filteredList.length) return getActiveItem();
    const idx = Math.max(0, Math.min(filteredList.length - 1, focusIndex));
    return filteredList[idx] || null;
  }

  function updateRatingTriggerUi() {
    const btn = $('ratingTrigger');
    const lbl = $('ratingBtnLabel');
    const n = selectedRatings.size;
    if (n === 0 || n === 4) {
      lbl.textContent = '内容分级';
      btn.classList.remove('has-filter');
    } else if (n === 1) {
      lbl.textContent = ratingLabel([...selectedRatings][0]);
      btn.classList.add('has-filter');
    } else {
      lbl.textContent = '内容分级 (' + n + ')';
      btn.classList.add('has-filter');
    }
  }

  function rebuildFilteredList(preferId) {
    const q = $('searchInput').value.trim().toLowerCase();
    const typeVal = $('typeSelect').value;
    const filterByRating = selectedRatings.size > 0 && selectedRatings.size < 4;
    const prevFocusedId = preferId || (filteredList[focusIndex] && filteredList[focusIndex].id) || state.settings?.activeId || '';

    filteredList = (state.catalog || []).filter((item) => {
      if (typeVal !== 'all' && item.kind !== typeVal) return false;
      if (filterByRating) {
        const r = item.contentRating || 'unrated';
        if (!selectedRatings.has(r)) return false;
      }
      if (q && !String(item.title || '').toLowerCase().includes(q)) return false;
      return true;
    });

    if (!filteredList.length) {
      focusIndex = 0;
    } else {
      const found = filteredList.findIndex((x) => x.id === prevFocusedId);
      focusIndex = found >= 0 ? found : Math.min(focusIndex, filteredList.length - 1);
    }

    const scrubber = $('cfScrubber');
    scrubber.max = String(Math.max(0, filteredList.length - 1));
    scrubber.value = String(focusIndex);
    scrubber.disabled = filteredList.length <= 1;

    renderRail();
    renderHeroStage();
  }

  function setFocusIndex(nextIdx) {
    if (!filteredList.length) return;
    const clamped = Math.max(0, Math.min(filteredList.length - 1, nextIdx));
    if (clamped === focusIndex) return;
    focusIndex = clamped;
    $('cfScrubber').value = String(focusIndex);
    if (railMode === 'coverflow') {
      layoutCoverFlowCards();
    } else {
      updateGridFocus();
    }
    updateRailCounter();
    renderHeroStage();
  }

  function applyWallpaper(item) {
    if (!item) return;
    state.settings.enabled = true;
    state.settings.activeId = item.id;
    renderHudState();
    renderHeroStage();
    updateRailActiveMarkers();
    queuePatch({ enabled: true, activeId: item.id }, true);
    showToast('已应用：' + item.title);
  }

  function renderHudState() {
    const s = state.settings || {};
    const cdp = state.cdp || {};
    const active = getActiveItem();

    const dot = $('cdpDot');
    dot.className = 'status-dot ' + (!s.enabled ? 'off' : cdp.connected ? 'ok' : '');

    if (!s.enabled) {
      $('nowStatus').textContent = '已隐藏（原生）';
    } else if (!cdp.connected) {
      $('nowStatus').textContent = cdp.lastError || '连接主窗口…';
    } else {
      const playTxt = active?.kind === 'video' ? (s.paused ? '已暂停' : '播放中') : '已应用';
      $('nowStatus').textContent = kindLabel(active?.kind) + ' · ' + playTxt;
    }

    const setSvgHidden = (id, hide) => {
      const el = $(id);
      if (!el) return;
      const h = Boolean(hide);
      el.toggleAttribute('hidden', h);
      el.style.display = h ? 'none' : 'block';
    };

    // Play / Pause button in top-right HUD
    const paused = Boolean(s.paused);
    setSvgHidden('iconPause', paused);
    setSvgHidden('iconPlay', !paused);
    $('hudPlayBtn').classList.toggle('active', !paused && Boolean(s.enabled));
    $('hudPlayBtn').title = paused ? '继续播放动态壁纸' : '暂停动态壁纸';

    // Audio button in top-right HUD
    const audioOn = Boolean(s.audioEnabled) && Number(s.volume ?? 0) > 0;
    setSvgHidden('iconVolOn', !audioOn);
    setSvgHidden('iconVolOff', audioOn);
    $('hudAudioBtn').classList.toggle('active', audioOn);
    $('hudAudioBtn').classList.toggle('muted-state', !audioOn);
    $('hudAudioBtn').title = audioOn ? '静音壁纸音轨（当前音量 ' + (s.volume ?? 50) + '%）' : '开启壁纸音轨';

    // Visibility button in top-right HUD
    const enabled = Boolean(s.enabled);
    setSvgHidden('iconEyeOn', !enabled);
    setSvgHidden('iconEyeOff', enabled);
    $('hudVisBtn').classList.toggle('muted-state', !enabled);
    $('hudVisBtn').title = enabled ? '临时隐藏主窗口壁纸' : '恢复显示主窗口壁纸';

    // Drawer button highlight
    $('hudDrawerBtn').classList.toggle('active', drawerOpen);

    // Playlist hint & audio hint inside drawer
    $('playlistHint').textContent = '共 ' + (state.catalog?.length || 0) + ' 个壁纸（WE: ' + (state.steam?.count || 0) + '）';
    const hintEl = $('audioTrackHint');
    if (hintEl) {
      if (!active) hintEl.textContent = '未选择壁纸';
      else if (!s.audioEnabled) {
        hintEl.textContent = active.hdAudio
          ? '含独立伴奏（当前静音）'
          : active.kind === 'video'
            ? '视频壁纸（当前静音）'
            : '当前壁纸无音频';
      } else if (active.hdAudio) hintEl.textContent = '独立伴奏已就绪 ♪';
      else if (active.kind === 'video') hintEl.textContent = '使用视频音轨';
      else hintEl.textContent = '无音轨';
    }
  }

  function applyHeroVisualFilters(isFocusedActive) {
    const s = state.settings || {};
    const imgEl = $('heroImg');
    const vidEl = $('heroVideo');
    const dimEl = $('heroDim');

    if (isFocusedActive) {
      const blur = Number(s.wallpaperBlur ?? 0);
      const bright = Number(s.brightness ?? 100);
      const contrast = Number(s.contrast ?? 100);
      const sat = Number(s.wallpaperSaturation ?? 100);
      const posX = Number(s.posX ?? 50);
      const posY = Number(s.posY ?? 50);
      const scale = Number(s.scale ?? 100) / 100;
      const flip = s.flipX ? -1 : 1;
      const fit = s.fitMode || 'cover';
      const dim = Math.max(0, Math.min(85, Number(s.backdropDim ?? 22))) / 100;

      const filterStr = 'blur(' + blur + 'px) brightness(' + bright + '%) contrast(' + contrast + '%) saturate(' + sat + '%)';
      const posStr = posX + '% ' + posY + '%';
      const transformStr = 'scale(' + (scale * flip) + ', ' + scale + ')';

      for (const el of [imgEl, vidEl]) {
        el.style.filter = filterStr;
        el.style.objectFit = fit;
        el.style.objectPosition = posStr;
        el.style.transform = transformStr;
      }
      dimEl.style.background = 'rgba(0, 0, 0, ' + (dim * 0.55).toFixed(3) + ')';
      if (!vidEl.hidden) {
        vidEl.playbackRate = Number(s.videoPlaybackRate ?? 1) || 1;
        if (s.paused) vidEl.pause();
        else vidEl.play().catch(() => {});
      }
    } else {
      for (const el of [imgEl, vidEl]) {
        el.style.filter = '';
        el.style.objectFit = 'cover';
        el.style.objectPosition = '50% 50%';
        el.style.transform = '';
      }
      dimEl.style.background = 'rgba(0, 0, 0, 0)';
      if (!vidEl.hidden) {
        vidEl.playbackRate = 1;
        vidEl.play().catch(() => {});
      }
    }
  }

  function renderHeroStage() {
    const item = getFocusedItem();
    const s = state.settings || {};
    const imgEl = $('heroImg');
    const vidEl = $('heroVideo');
    const bgEl = $('ambientBg');

    if (!item) {
      $('heroTitle').textContent = 'agy-wallpaper-engine';
      $('heroMetaBadge').textContent = '点击右侧导入或扫描 WE 壁纸';
      $('heroLiveBadge').hidden = true;
      $('heroApplyBtn').hidden = true;
      $('heroDeleteBtn').hidden = true;
      imgEl.hidden = true;
      vidEl.hidden = true;
      currentHeroVideoSrc = '';
      bgEl.style.backgroundImage = 'none';
      return;
    }

    const isFocusedActive = item.id === s.activeId && Boolean(s.enabled);
    $('heroTitle').textContent = item.title || '未命名壁纸';

    const parts = [kindLabel(item.kind)];
    if (item.hdAudio) parts.push('♪ BGM');
    parts.push(ratingLabel(item.contentRating));
    $('heroMetaBadge').textContent = parts.join(' · ');
    $('heroLiveBadge').hidden = !isFocusedActive;

    const applyBtn = $('heroApplyBtn');
    applyBtn.hidden = false;
    if (isFocusedActive) {
      applyBtn.textContent = '✓ 当前壁纸';
      applyBtn.className = 'apply-pill applied';
    } else {
      applyBtn.textContent = '应用壁纸';
      applyBtn.className = 'apply-pill';
    }

    const delBtn = $('heroDeleteBtn');
    delBtn.hidden = item.source !== 'custom';

    // Determine best preview image + video URL
    const hasActiveHd = state.activeMedia && state.activeMedia.id === item.id && state.activeMedia.url;
    const bestImgUrl = item.kind === 'image' && hasActiveHd
      ? state.activeMedia.url
      : (item.previewUrl || (item.kind === 'image' ? item.url : ''));
    const bestVideoUrl = item.kind === 'video'
      ? (hasActiveHd ? state.activeMedia.url : item.url)
      : '';

    if (bestImgUrl) {
      if (imgEl.dataset.src !== bestImgUrl) {
        imgEl.dataset.src = bestImgUrl;
        imgEl.onload = () => extractAmbientFromImage(imgEl, bestImgUrl);
        imgEl.src = bestImgUrl;
      } else if (imgEl.complete) {
        extractAmbientFromImage(imgEl, bestImgUrl);
      }
      imgEl.hidden = false;
      bgEl.style.backgroundImage = 'url("' + bestImgUrl.replace(/"/g, '%22') + '")';
      bgEl.style.opacity = s.enabled ? '0.64' : '0.28';
    } else {
      imgEl.hidden = true;
      bgEl.style.backgroundImage = 'none';
    }

    if (bestVideoUrl) {
      vidEl.hidden = false;
      if (currentHeroVideoSrc !== bestVideoUrl) {
        currentHeroVideoSrc = bestVideoUrl;
        vidEl.classList.remove('ready');
        vidEl.src = bestVideoUrl;
        vidEl.oncanplay = () => {
          vidEl.classList.add('ready');
        };
        vidEl.load();
      }
    } else {
      if (currentHeroVideoSrc) {
        vidEl.pause();
        vidEl.removeAttribute('src');
        vidEl.load();
        currentHeroVideoSrc = '';
      }
      vidEl.classList.remove('ready');
      vidEl.hidden = true;
    }

    applyHeroVisualFilters(isFocusedActive);
  }

  function updateRailCounter() {
    const total = filteredList.length;
    $('railCounter').textContent = total ? (focusIndex + 1) + ' / ' + total : '0 / 0';
    $('cfPrevBtn').disabled = focusIndex <= 0;
    $('cfNextBtn').disabled = focusIndex >= total - 1;
  }

  function createCoverCardNode(item) {
    const card = document.createElement('div');
    card.className = 'cf-card';
    card.dataset.id = item.id;

    if (item.previewUrl) {
      const img = document.createElement('img');
      img.className = 'cf-thumb';
      img.src = item.previewUrl;
      img.alt = item.title || '';
      img.draggable = false;
      card.appendChild(img);
    } else if (item.kind === 'video' && item.url) {
      const vid = document.createElement('video');
      vid.className = 'cf-thumb';
      vid.src = item.url;
      vid.muted = true;
      vid.preload = 'metadata';
      card.appendChild(vid);
    } else {
      const fb = document.createElement('div');
      fb.className = 'cf-thumb-fallback';
      fb.textContent = kindLabel(item.kind);
      card.appendChild(fb);
    }

    const badge = document.createElement('span');
    badge.className = 'cf-card-badge';
    badge.textContent = item.hdAudio ? '♪' : kindLabel(item.kind);
    card.appendChild(badge);

    const activeDot = document.createElement('span');
    activeDot.className = 'cf-active-dot';
    activeDot.hidden = true;
    card.appendChild(activeDot);

    const cap = document.createElement('div');
    cap.className = 'cf-card-caption';
    cap.textContent = item.title || '未命名壁纸';
    card.appendChild(cap);

    card.addEventListener('click', () => {
      if (dragMoved) return;
      const idx = filteredList.findIndex((x) => x.id === item.id);
      if (idx < 0) return;
      if (idx === focusIndex) {
        applyWallpaper(item);
      } else {
        setFocusIndex(idx);
      }
    });

    card.addEventListener('dblclick', () => {
      applyWallpaper(item);
    });

    return card;
  }

  function layoutCoverFlowCards() {
    const track = $('cfTrack');
    const vp = $('cfViewport');
    const empty = $('cfEmpty');
    const total = filteredList.length;

    if (!total) {
      for (const el of cardNodes.values()) el.remove();
      cardNodes.clear();
      empty.hidden = false;
      updateRailCounter();
      return;
    }
    empty.hidden = true;

    const vw = vp.clientWidth || 560;
    const vh = vp.clientHeight || 150;

    // Responsive 16:10 center card dimensions
    const cardH = Math.max(76, Math.min(132, Math.round(vh * 0.72)));
    const cardW = Math.min(Math.round(vw * 0.44), Math.round(cardH * 1.62));
    const halfW = cardW / 2;
    const halfH = cardH / 2;

    // Spacing factors tuned so 7 cards frame nicely like PS5 / Cover Flow
    const step1 = Math.max(cardW * 0.68, Math.min(vw * 0.23, cardW * 0.86));
    const step2 = step1 + Math.max(cardW * 0.44, Math.min(vw * 0.16, cardW * 0.60));
    const step3 = step2 + Math.max(cardW * 0.34, Math.min(vw * 0.12, cardW * 0.46));
    const step4 = step3 + cardW * 0.28;

    const activeId = state.settings?.activeId;
    const enabled = Boolean(state.settings?.enabled);

    const visibleIds = new Set();
    const minIdx = Math.max(0, focusIndex - 4);
    const maxIdx = Math.min(total - 1, focusIndex + 4);

    for (let i = minIdx; i <= maxIdx; i++) {
      const item = filteredList[i];
      visibleIds.add(item.id);
      let el = cardNodes.get(item.id);
      if (!el) {
        el = createCoverCardNode(item);
        cardNodes.set(item.id, el);
        track.appendChild(el);
      }

      const offset = i - focusIndex;
      const abs = Math.abs(offset);
      const sign = offset < 0 ? -1 : 1;

      let tx = 0;
      let tz = 48;
      let rotY = 0;
      let sc = 1.05;
      let opacity = 1;
      let zIndex = 20;
      let bright = 1.04;

      if (abs === 1) {
        tx = sign * step1;
        tz = -36;
        rotY = -sign * 26;
        sc = 0.84;
        opacity = 0.94;
        zIndex = 16;
        bright = 0.86;
      } else if (abs === 2) {
        tx = sign * step2;
        tz = -92;
        rotY = -sign * 34;
        sc = 0.72;
        opacity = 0.76;
        zIndex = 12;
        bright = 0.72;
      } else if (abs === 3) {
        tx = sign * step3;
        tz = -148;
        rotY = -sign * 40;
        sc = 0.60;
        opacity = 0.46;
        zIndex = 8;
        bright = 0.56;
      } else if (abs >= 4) {
        tx = sign * step4;
        tz = -200;
        rotY = -sign * 44;
        sc = 0.50;
        opacity = 0;
        zIndex = 4;
        bright = 0.45;
      }

      el.style.width = cardW + 'px';
      el.style.height = cardH + 'px';
      el.style.marginLeft = (-halfW) + 'px';
      el.style.marginTop = (-halfH) + 'px';
      el.style.transform =
        'translate3d(' + tx.toFixed(1) + 'px, 0px, ' + tz + 'px) rotateY(' + rotY + 'deg) scale(' + sc + ')';
      el.style.opacity = String(opacity);
      el.style.zIndex = String(zIndex);
      el.style.filter = 'brightness(' + bright + ')';
      el.style.pointerEvents = abs >= 4 ? 'none' : 'auto';
      el.classList.toggle('is-center', offset === 0);

      const dot = el.querySelector('.cf-active-dot');
      if (dot) dot.hidden = !(enabled && item.id === activeId);
    }

    // Prune cards outside the sliding window
    for (const [id, el] of cardNodes.entries()) {
      if (!visibleIds.has(id)) {
        el.remove();
        cardNodes.delete(id);
      }
    }

    updateRailCounter();
  }

  function renderGridStage() {
    const box = $('gridStage');
    box.innerHTML = '';
    if (!filteredList.length) {
      const msg = document.createElement('div');
      msg.className = 'muted';
      msg.style.gridColumn = '1 / -1';
      msg.style.textAlign = 'center';
      msg.style.padding = '28px 8px';
      msg.textContent = '没有匹配的壁纸，请调整筛选或点击右上「导入」。';
      box.appendChild(msg);
      updateRailCounter();
      return;
    }

    const activeId = state.settings?.activeId;
    const enabled = Boolean(state.settings?.enabled);

    filteredList.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'grid-card' + (idx === focusIndex ? ' focused' : '');
      card.dataset.id = item.id;
      card.dataset.idx = String(idx);
      card.title = item.title || '';

      if (item.previewUrl) {
        const img = document.createElement('img');
        img.className = 'cf-thumb';
        img.src = item.previewUrl;
        img.loading = 'lazy';
        card.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'cf-thumb-fallback';
        fb.textContent = kindLabel(item.kind);
        card.appendChild(fb);
      }

      const badge = document.createElement('span');
      badge.className = 'cf-card-badge';
      badge.textContent = item.hdAudio ? '♪' : kindLabel(item.kind);
      card.appendChild(badge);

      const dot = document.createElement('span');
      dot.className = 'cf-active-dot';
      dot.hidden = !(enabled && item.id === activeId);
      card.appendChild(dot);

      const cap = document.createElement('div');
      cap.className = 'cf-card-caption';
      cap.style.opacity = '1';
      cap.textContent = item.title || '未命名壁纸';
      card.appendChild(cap);

      card.addEventListener('click', () => {
        if (idx === focusIndex) applyWallpaper(item);
        else setFocusIndex(idx);
      });
      card.addEventListener('dblclick', () => applyWallpaper(item));
      box.appendChild(card);
    });
    updateRailCounter();
  }

  function updateGridFocus() {
    document.querySelectorAll('#gridStage .grid-card').forEach((el) => {
      const isF = Number(el.dataset.idx) === focusIndex;
      el.classList.toggle('focused', isF);
      if (isF) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  function updateRailActiveMarkers() {
    const activeId = state.settings?.activeId;
    const enabled = Boolean(state.settings?.enabled);
    for (const [id, el] of cardNodes.entries()) {
      const dot = el.querySelector('.cf-active-dot');
      if (dot) dot.hidden = !(enabled && id === activeId);
    }
    document.querySelectorAll('#gridStage .grid-card').forEach((el) => {
      const dot = el.querySelector('.cf-active-dot');
      if (dot) dot.hidden = !(enabled && el.dataset.id === activeId);
    });
  }

  function renderRail() {
    const isCf = railMode === 'coverflow';
    $('cfShell').hidden = !isCf;
    $('gridStage').hidden = isCf;
    $('modeToggleLabel').textContent = isCf ? '网格' : '3D 胶片';
    $('modeToggleBtn').classList.toggle('active', !isCf);
    if (isCf) layoutCoverFlowCards();
    else renderGridStage();
  }

  function renderControls() {
    const s = state.settings || {};
    $('glassToggle').checked = Boolean(s.glassEnabled);
    $('slCanvasOp').value = s.canvasOpacity ?? 12;
    $('valCanvasOp').textContent = (s.canvasOpacity ?? 12) + '%';
    $('slOpacity').value = s.surfaceOpacity ?? 50;
    $('valOpacity').textContent = (s.surfaceOpacity ?? 50) + '%';
    $('slBlur').value = s.glassBlur ?? 18;
    $('valBlur').textContent = (s.glassBlur ?? 18) + 'px';
    $('slSat').value = s.saturation ?? 145;
    $('valSat').textContent = (s.saturation ?? 145) + '%';
    if (s.accentColor) $('accentPicker').value = s.accentColor;
    $('fontInput').value = s.fontFamily || '';
    $('pauseOnBlurToggle').checked = s.pauseOnBlur !== false;
    $('autoRotateToggle').checked = Boolean(s.autoRotate);
    $('rotateMinutesInput').value = s.rotateMinutes || 15;
    $('autoCheckUpdatesToggle').checked = Boolean(s.autoCheckUpdates);
    const repoInput = $('updateRepoInput');
    if (repoInput && document.activeElement !== repoInput) {
      repoInput.value = s.updateRepo || state.update?.repo || '';
    }

    // Playback sliders
    $('slWpBlur').value = s.wallpaperBlur ?? 0;
    $('valWpBlur').textContent = (s.wallpaperBlur ?? 0) + ' px';
    $('slBright').value = s.brightness ?? 100;
    $('valBright').textContent = (s.brightness ?? 100) + ' %';
    $('slContrast').value = s.contrast ?? 100;
    $('valContrast').textContent = (s.contrast ?? 100) + ' %';
    $('slWpSat').value = s.wallpaperSaturation ?? 100;
    $('valWpSat').textContent = (s.wallpaperSaturation ?? 100) + ' %';
    $('slPosX').value = s.posX ?? 50;
    $('valPosX').textContent = (s.posX ?? 50) + ' %';
    $('slPosY').value = s.posY ?? 50;
    $('valPosY').textContent = (s.posY ?? 50) + ' %';
    $('slScale').value = s.scale ?? 100;
    $('valScale').textContent = (s.scale ?? 100) + ' %';
    $('slWpOpacity').value = s.wallpaperOpacity ?? 100;
    $('valWpOpacity').textContent = (s.wallpaperOpacity ?? 100) + ' %';
    $('slDim').value = s.backdropDim ?? 22;
    $('valDim').textContent = (s.backdropDim ?? 22) + ' %';
    $('flipXToggle').checked = Boolean(s.flipX);
    $('slVolume').value = s.volume ?? 50;
    $('valVolume').textContent = (s.volume ?? 50) + ' %';
    $('audioEnabledToggle').checked = Boolean(s.audioEnabled);

    const curFit = s.fitMode || 'cover';
    document.querySelectorAll('#fitSeg .pb-seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.fit === curFit);
    });
    const curRate = String(s.videoPlaybackRate ?? 1);
    document.querySelectorAll('#rateSeg .pb-seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.rate === curRate);
    });

    if (state.steam?.scannedAt) {
      $('steamInfo').textContent = state.steam.count > 0
        ? '已扫描到 ' + state.steam.count + ' 个 Wallpaper Engine 壁纸'
        : '未检测到 WE 工坊目录，可直接拖拽上传或输入路径';
    }

    // Avatars
    const av = s.avatars || { enabled: false, size: 40, radius: 100, interval: 6 };
    const avView = state.avatarView || {};
    $('avEnabledToggle').checked = Boolean(av.enabled);
    $('slAvSize').value = av.size ?? 40;
    $('valAvSize').textContent = (av.size ?? 40) + ' px';
    $('slAvRadius').value = av.radius ?? 100;
    $('valAvRadius').textContent = (av.radius ?? 100) + ' %';
    $('slAvInterval').value = av.interval ?? 6;
    $('valAvInterval').textContent = (av.interval ?? 6) + ' 条';
    const previewRadius = (av.radius ?? 100) * 0.5 + '%';
    if (avView.userUrl) $('avUserPreview').src = avView.userUrl;
    if (avView.assistantUrl) $('avBotPreview').src = avView.assistantUrl;
    $('avUserPreview').style.borderRadius = previewRadius;
    $('avBotPreview').style.borderRadius = previewRadius;
    $('avUserClearBtn').disabled = !avView.hasCustomUser;
    $('avBotClearBtn').disabled = !avView.hasCustomAssistant;
  }

  function renderUpdateCard() {
    const u = state.update || {};
    const curVer = u.currentVersion || '1.0.0';
    $('aboutVerPill').textContent = 'v' + curVer;

    const repoBtn = $('aboutRepoLink');
    repoBtn.disabled = !u.repoUrl;
    repoBtn.title = u.repoUrl ? '打开 ' + u.repoUrl : '请先在下方填写 GitHub 仓库地址';

    const statusEl = $('updateStatusText');
    statusEl.className = 'muted about-sub';

    const dlBtn = $('updateDownloadBtn');
    const chkBtn = $('checkUpdateBtn');
    const dot = $('hudUpdateDot');

    const hasUpdate = Boolean(u.hasUpdate && u.latestVersion);
    dot.hidden = !hasUpdate;
    dlBtn.hidden = !hasUpdate;

    if (u.status === 'checking') {
      statusEl.textContent = '正在检查 GitHub 最新版本…';
      chkBtn.disabled = true;
      chkBtn.textContent = '检查中…';
    } else if (hasUpdate) {
      statusEl.textContent = '发现新版本 v' + u.latestVersion;
      statusEl.classList.add('has-update');
      chkBtn.disabled = false;
      chkBtn.textContent = '↻';
      chkBtn.title = '重新检查更新';
    } else if (u.status === 'up-to-date') {
      statusEl.textContent = '已是最新版本 v' + (u.latestVersion || curVer);
      chkBtn.disabled = false;
      chkBtn.textContent = '检查更新';
      chkBtn.title = '立即检查 GitHub 新版本';
    } else if (u.status === 'unconfigured') {
      statusEl.textContent = '尚未配置 GitHub 仓库，请在下方填写 owner/repo';
      chkBtn.disabled = false;
      chkBtn.textContent = '检查更新';
    } else if (u.status === 'error') {
      statusEl.textContent = u.error || '检查更新失败';
      statusEl.classList.add('is-error');
      chkBtn.disabled = false;
      chkBtn.textContent = '重试';
    } else {
      statusEl.textContent = u.repo ? '点击右侧手动检查 GitHub 新版本' : '填写 GitHub 仓库后可手动或定时检查更新';
      chkBtn.disabled = false;
      chkBtn.textContent = '检查更新';
    }
  }

  function renderPresets() {
    const grid = $('presetGrid');
    grid.innerHTML = '';
    for (const p of state.presets || []) {
      const btn = document.createElement('button');
      btn.className = 'preset-btn';
      const dot = document.createElement('span');
      dot.className = 'swatch';
      dot.style.background = p.accent || 'linear-gradient(135deg,#94a3b8,#475569)';
      const txt = document.createElement('span');
      txt.textContent = p.name;
      btn.append(dot, txt);
      btn.addEventListener('click', () => {
        const patch = {
          enabled: true,
          glassEnabled: true,
          accentColor: p.accent,
          canvasOpacity: p.canvasOpacity,
          surfaceOpacity: p.surfaceOpacity,
          glassBlur: p.glassBlur,
          backdropDim: p.backdropDim,
          wallpaperBlur: p.wallpaperBlur,
          saturation: p.saturation
        };
        Object.assign(state.settings, patch);
        renderControls();
        renderHudState();
        renderHeroStage();
        queuePatch(patch, true);
        showToast('已切换风格：' + p.name);
      });
      grid.appendChild(btn);
    }
  }

  // ── Drawer Management ──
  function switchDrawerTab(tabName) {
    document.querySelectorAll('.dtab').forEach((b) => {
      b.classList.toggle('active', b.dataset.dtab === tabName);
    });
    $('dpane-appearance').hidden = tabName !== 'appearance';
    $('dpane-playback').hidden = tabName !== 'playback';
    $('dpane-library').hidden = tabName !== 'library';
  }

  function openDrawer(tabName) {
    if (tabName) switchDrawerTab(tabName);
    drawerOpen = true;
    $('hudDrawer').classList.add('open');
    $('drawerScrim').classList.add('open');
    renderHudState();
  }

  function closeDrawer() {
    drawerOpen = false;
    $('hudDrawer').classList.remove('open');
    $('drawerScrim').classList.remove('open');
    renderHudState();
  }

  // ── Cover Flow Gestures (Wheel, Drag, Keyboard, Resize) ──
  let wheelLockUntil = 0;
  $('cfViewport').addEventListener(
    'wheel',
    (e) => {
      if (!filteredList.length) return;
      e.preventDefault();
      const now = performance.now();
      if (now < wheelLockUntil) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 4) return;
      wheelLockUntil = now + 95;
      setFocusIndex(focusIndex + (delta > 0 ? 1 : -1));
    },
    { passive: false }
  );

  let dragActive = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragLastStepX = 0;
  const cfViewport = $('cfViewport');

  cfViewport.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.cf-arrow') || e.target.closest('button')) return;
    dragActive = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragLastStepX = e.clientX;
    cfViewport.classList.add('dragging');
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragActive) return;
    const dx = e.clientX - dragLastStepX;
    if (Math.abs(e.clientX - dragStartX) > 8) dragMoved = true;
    const threshold = 58;
    if (Math.abs(dx) >= threshold) {
      const steps = Math.trunc(dx / threshold);
      dragLastStepX += steps * threshold;
      setFocusIndex(focusIndex - steps);
    }
  });

  const endDrag = () => {
    if (!dragActive) return;
    dragActive = false;
    cfViewport.classList.remove('dragging');
    setTimeout(() => {
      dragMoved = false;
    }, 30);
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (e.key === 'Escape') {
      if (!$('ratingMenu').hidden) {
        closeRatingMenu();
        return;
      }
      if (drawerOpen) {
        closeDrawer();
        return;
      }
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setFocusIndex(focusIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setFocusIndex(focusIndex + 1);
    } else if (e.key === 'Enter') {
      const item = getFocusedItem();
      if (item) applyWallpaper(item);
    }
  });

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (railMode === 'coverflow') layoutCoverFlowCards();
    });
    ro.observe(cfViewport);
  }

  // ── Bindings ──
  $('cfPrevBtn').addEventListener('click', () => setFocusIndex(focusIndex - 1));
  $('cfNextBtn').addEventListener('click', () => setFocusIndex(focusIndex + 1));
  $('cfScrubber').addEventListener('input', (e) => setFocusIndex(Number(e.target.value) || 0));

  $('searchInput').addEventListener('input', () => rebuildFilteredList());
  $('typeSelect').addEventListener('change', () => rebuildFilteredList());

  // Content rating multi-select dropdown
  function closeRatingMenu() {
    $('ratingMenu').hidden = true;
    $('ratingTrigger').classList.remove('open');
    $('ratingTrigger').setAttribute('aria-expanded', 'false');
  }

  function positionRatingMenu() {
    const btn = $('ratingTrigger');
    const menu = $('ratingMenu');
    const rect = btn.getBoundingClientRect();
    const menuH = 148;
    const spaceBelow = window.innerHeight - rect.bottom;
    menu.style.left = Math.max(8, Math.min(window.innerWidth - 144, rect.left)) + 'px';
    if (spaceBelow >= menuH + 8) {
      menu.style.top = (rect.bottom + 6) + 'px';
      menu.style.bottom = 'auto';
    } else {
      menu.style.top = 'auto';
      menu.style.bottom = (window.innerHeight - rect.top + 6) + 'px';
    }
  }

  $('ratingTrigger').addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = $('ratingMenu');
    if (menu.hidden) {
      menu.hidden = false;
      positionRatingMenu();
      $('ratingTrigger').classList.add('open');
      $('ratingTrigger').setAttribute('aria-expanded', 'true');
    } else {
      closeRatingMenu();
    }
  });

  $('ratingMenu').addEventListener('change', (e) => {
    const cb = e.target;
    if (!cb || cb.type !== 'checkbox') return;
    if (cb.checked) selectedRatings.add(cb.value);
    else selectedRatings.delete(cb.value);
    updateRatingTriggerUi();
    rebuildFilteredList();
  });

  document.addEventListener('click', (e) => {
    if (!$('ratingMenu').hidden && !e.target.closest('#ratingDropdown')) {
      closeRatingMenu();
    }
  });
  window.addEventListener('resize', () => {
    if (!$('ratingMenu').hidden) positionRatingMenu();
  });

  $('modeToggleBtn').addEventListener('click', () => {
    railMode = railMode === 'coverflow' ? 'grid' : 'coverflow';
    renderRail();
  });

  $('quickImportBtn').addEventListener('click', () => openDrawer('library'));
  $('emptyImportBtn').addEventListener('click', () => openDrawer('library'));
  $('hudDrawerBtn').addEventListener('click', () => (drawerOpen ? closeDrawer() : openDrawer()));
  $('drawerCloseBtn').addEventListener('click', closeDrawer);
  $('drawerScrim').addEventListener('click', closeDrawer);

  document.querySelectorAll('.dtab').forEach((btn) => {
    btn.addEventListener('click', () => switchDrawerTab(btn.dataset.dtab));
  });

  // Hero actions
  $('heroApplyBtn').addEventListener('click', () => {
    const item = getFocusedItem();
    if (!item) return;
    if (item.id === state.settings?.activeId && state.settings?.enabled) {
      showToast('已是当前生效壁纸');
      return;
    }
    applyWallpaper(item);
  });

  $('heroDeleteBtn').addEventListener('click', async () => {
    const item = getFocusedItem();
    if (!item || item.source !== 'custom') return;
    try {
      const res = await api('/api/delete-custom', 'POST', { id: item.id });
      state.settings = res.settings;
      state.catalog = res.catalog;
      state.activeMedia = res.activeMedia;
      state.cdp = res.cdp;
      renderHudState();
      rebuildFilteredList(res.settings?.activeId);
      showToast('已移除壁纸');
    } catch (err) {
      showToast('移除失败：' + err.message);
    }
  });

  // Top-right HUD quick controls
  $('hudPlayBtn').addEventListener('click', () => {
    const next = !state.settings.paused;
    state.settings.paused = next;
    renderHudState();
    renderHeroStage();
    queuePatch({ paused: next }, true);
    showToast(next ? '已暂停动态壁纸' : '已恢复播放');
  });

  $('hudAudioBtn').addEventListener('click', () => {
    const on = !state.settings.audioEnabled;
    const patch = { audioEnabled: on };
    if (on && Number(state.settings.volume ?? 0) <= 0) {
      patch.volume = 50;
      state.settings.volume = 50;
    }
    state.settings.audioEnabled = on;
    renderControls();
    renderHudState();
    queuePatch(patch, true);
    showToast(on ? '已开启壁纸音轨' : '已静音');
  });

  $('hudVisBtn').addEventListener('click', () => {
    const next = !state.settings.enabled;
    state.settings.enabled = next;
    renderHudState();
    renderHeroStage();
    updateRailActiveMarkers();
    queuePatch({ enabled: next }, true);
    showToast(next ? '已恢复显示壁纸' : '已隐藏壁纸（原生外观）');
  });

  async function triggerNextWallpaper() {
    try {
      const res = await api('/api/next', 'POST', {});
      state.settings = res.settings;
      if (res.activeMedia !== undefined) state.activeMedia = res.activeMedia;
      if (res.cdp) state.cdp = res.cdp;
      renderHudState();
      rebuildFilteredList(res.settings?.activeId);
    } catch (err) {
      showToast(err.message);
    }
  }
  $('hudNextBtn').addEventListener('click', triggerNextWallpaper);
  $('drawerNextBtn').addEventListener('click', triggerNextWallpaper);

  $('restoreBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/restore-default', 'POST', {});
      state.settings = res.settings;
      state.cdp = res.cdp;
      renderHudState();
      renderHeroStage();
      updateRailActiveMarkers();
      showToast('已清除壁纸，恢复原生外观');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Scan Steam WE
  $('scanWeBtn').addEventListener('click', async () => {
    const btn = $('scanWeBtn');
    btn.disabled = true;
    btn.textContent = '扫描中…';
    try {
      const res = await api('/api/scan-we', 'POST', {});
      state.catalog = res.catalog;
      state.steam = res.steam;
      renderControls();
      renderHudState();
      rebuildFilteredList();
      showToast('扫描完成：发现 ' + (res.steam?.count || 0) + ' 个 WE 壁纸');
    } catch (err) {
      showToast('扫描失败：' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '扫描 WE';
    }
  });

  // Upload & Import Path
  async function handleFiles(fileList) {
    const file = fileList?.[0];
    if (!file) return;
    if (file.size > 80 * 1024 * 1024) {
      showToast('文件超过 80MB，请直接用路径导入零拷贝加载');
      return;
    }
    showToast('正在导入 ' + file.name + ' …');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api('/api/upload', 'POST', {
          filename: file.name,
          dataBase64: String(reader.result || '')
        });
        state.settings = res.settings;
        state.catalog = res.catalog;
        state.activeMedia = res.activeMedia;
        state.cdp = res.cdp;
        renderHudState();
        rebuildFilteredList(res.item?.id);
        showToast('已导入并应用：' + res.item.title);
      } catch (err) {
        showToast('上传失败：' + err.message);
      }
    };
    reader.readAsDataURL(file);
  }

  const dz = $('dropzone');
  dz.addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => {
    void handleFiles(e.target.files);
    e.target.value = '';
  });
  dz.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('drag');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('drag');
    void handleFiles(e.dataTransfer?.files);
  });

  $('importPathBtn').addEventListener('click', async () => {
    const raw = $('localPathInput').value.trim();
    if (!raw) return;
    try {
      const res = await api('/api/import-path', 'POST', { path: raw });
      $('localPathInput').value = '';
      state.settings = res.settings;
      state.catalog = res.catalog;
      state.activeMedia = res.activeMedia;
      state.cdp = res.cdp;
      renderHudState();
      rebuildFilteredList(res.item?.id);
      showToast('已导入并应用：' + res.item.title);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Toggles & Sliders
  $('pauseOnBlurToggle').addEventListener('change', (e) => queuePatch({ pauseOnBlur: e.target.checked }, true));
  $('autoRotateToggle').addEventListener('change', (e) => queuePatch({ autoRotate: e.target.checked }, true));
  $('rotateMinutesInput').addEventListener('change', (e) =>
    queuePatch({ rotateMinutes: Number(e.target.value) || 15 }, true)
  );
  $('autoCheckUpdatesToggle').addEventListener('change', (e) => {
    const on = e.target.checked;
    state.settings.autoCheckUpdates = on;
    queuePatch({ autoCheckUpdates: on }, true);
    showToast(on ? '已开启启动及每 12 小时自动检查更新' : '已关闭自动检查更新');
  });

  async function openGitHubLink(url) {
    if (!url) return;
    try {
      await api('/api/open-url', 'POST', { url });
    } catch (err) {
      showToast('打开链接失败：' + err.message);
    }
  }

  $('aboutRepoLink').addEventListener('click', () => {
    if (state.update?.repoUrl) void openGitHubLink(state.update.repoUrl);
  });
  $('updateDownloadBtn').addEventListener('click', () => {
    if (state.update?.releaseUrl) void openGitHubLink(state.update.releaseUrl);
  });
  $('checkUpdateBtn').addEventListener('click', async () => {
    state.update = { ...(state.update || {}), status: 'checking' };
    renderUpdateCard();
    try {
      const res = await api('/api/update/check', 'POST', {});
      state.update = res.update;
      renderUpdateCard();
      if (res.update?.hasUpdate) showToast('发现新版本 v' + res.update.latestVersion);
      else if (res.update?.status === 'up-to-date') showToast('已是最新版本');
      else if (res.update?.error) showToast(res.update.error);
    } catch (err) {
      state.update = { ...(state.update || {}), status: 'error', error: err.message };
      renderUpdateCard();
      showToast('检查更新失败：' + err.message);
    }
  });
  $('saveRepoBtn').addEventListener('click', () => {
    const raw = $('updateRepoInput').value.trim();
    state.settings.updateRepo = raw;
    queuePatch({ updateRepo: raw }, true);
    showToast(raw ? '已保存 GitHub 仓库地址' : '已清空自定义仓库地址');
  });
  $('glassToggle').addEventListener('change', (e) => queuePatch({ glassEnabled: e.target.checked }, true));

  const bindSlider = (sliderId, valId, key, unit, liveHero = false) => {
    $(sliderId).addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $(valId).textContent = v + unit;
      state.settings[key] = v;
      if (liveHero) renderHeroStage();
      queuePatch({ [key]: v });
    });
  };

  bindSlider('slCanvasOp', 'valCanvasOp', 'canvasOpacity', '%');
  bindSlider('slOpacity', 'valOpacity', 'surfaceOpacity', '%');
  bindSlider('slBlur', 'valBlur', 'glassBlur', 'px');
  bindSlider('slSat', 'valSat', 'saturation', '%');

  bindSlider('slWpBlur', 'valWpBlur', 'wallpaperBlur', ' px', true);
  bindSlider('slBright', 'valBright', 'brightness', ' %', true);
  bindSlider('slContrast', 'valContrast', 'contrast', ' %', true);
  bindSlider('slWpSat', 'valWpSat', 'wallpaperSaturation', ' %', true);
  bindSlider('slPosX', 'valPosX', 'posX', ' %', true);
  bindSlider('slPosY', 'valPosY', 'posY', ' %', true);
  bindSlider('slScale', 'valScale', 'scale', ' %', true);
  bindSlider('slWpOpacity', 'valWpOpacity', 'wallpaperOpacity', ' %', true);
  bindSlider('slDim', 'valDim', 'backdropDim', ' %', true);
  $('slVolume').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('valVolume').textContent = v + ' %';
    state.settings.volume = v;
    renderHudState();
    queuePatch({ volume: v });
  });

  $('fitSeg').addEventListener('click', (e) => {
    const btn = e.target.closest('.pb-seg-btn');
    if (!btn) return;
    const fit = btn.dataset.fit;
    state.settings.fitMode = fit;
    document.querySelectorAll('#fitSeg .pb-seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderHeroStage();
    queuePatch({ fitMode: fit }, true);
  });

  $('rateSeg').addEventListener('click', (e) => {
    const btn = e.target.closest('.pb-seg-btn');
    if (!btn) return;
    const rate = Number(btn.dataset.rate) || 1;
    state.settings.videoPlaybackRate = rate;
    document.querySelectorAll('#rateSeg .pb-seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderHeroStage();
    queuePatch({ videoPlaybackRate: rate }, true);
  });

  $('flipXToggle').addEventListener('change', (e) => {
    state.settings.flipX = e.target.checked;
    renderHeroStage();
    queuePatch({ flipX: e.target.checked }, true);
  });

  $('audioEnabledToggle').addEventListener('change', (e) => {
    const on = e.target.checked;
    const patch = { audioEnabled: on };
    if (on && Number(state.settings.volume ?? 0) <= 0) {
      patch.volume = 50;
      state.settings.volume = 50;
      $('slVolume').value = 50;
      $('valVolume').textContent = '50 %';
    }
    state.settings.audioEnabled = on;
    renderHudState();
    queuePatch(patch, true);
    showToast(on ? '已开启壁纸音轨' : '已静音（保留音量数值）');
  });

  $('resetPlaybackBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/reset-playback', 'POST', {});
      state.settings = res.settings;
      state.cdp = res.cdp;
      renderControls();
      renderHudState();
      renderHeroStage();
      showToast('已重置画面与声音参数');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Accent color + dynamic ambient extraction sync
  $('accentPicker').addEventListener('input', (e) => queuePatch({ accentColor: e.target.value }));
  $('pickAmbientAccentBtn').addEventListener('click', () => {
    $('accentPicker').value = currentAmbientHex;
    state.settings.accentColor = currentAmbientHex;
    queuePatch({ accentColor: currentAmbientHex }, true);
    showToast('已将壁纸主色 ' + currentAmbientHex + ' 设为强调色');
  });
  $('clearAccentBtn').addEventListener('click', () => {
    state.settings.accentColor = '';
    queuePatch({ accentColor: '' }, true);
    showToast('强调色已跟随系统');
  });
  $('applyFontBtn').addEventListener('click', () => {
    queuePatch({ fontFamily: $('fontInput').value.trim() }, true);
    showToast('字体已应用');
  });
  $('resetAppBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/reset-appearance', 'POST', {});
      state.settings = res.settings;
      state.cdp = res.cdp;
      renderControls();
      renderHeroStage();
      showToast('外观参数已重置');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Custom Chat Avatars
  async function normalizeAvatarToDataUrl(file) {
    const directTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolveImg, rejectImg) => {
        const el = new Image();
        el.onload = () => resolveImg(el);
        el.onerror = () => rejectImg(new Error('无法解码图片文件'));
        el.src = objUrl;
      });
      const maxDim = 1024;
      const needsScale = img.naturalWidth > maxDim || img.naturalHeight > maxDim;
      const needsConvert = !directTypes.has(file.type) || file.size > 4 * 1024 * 1024;
      if (!needsScale && !needsConvert) {
        return await new Promise((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result || ''));
          r.onerror = () => rej(new Error('读取图片失败'));
          r.readAsDataURL(file);
        });
      }
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      let out = canvas.toDataURL('image/webp', 0.9);
      if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/png');
      return out;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  async function uploadAvatar(role, file) {
    if (!file) return;
    showToast('正在处理头像…');
    try {
      const dataBase64 = await normalizeAvatarToDataUrl(file);
      const res = await api('/api/avatar/upload', 'POST', {
        role,
        filename: file.name,
        dataBase64
      });
      state.settings = res.settings;
      state.avatarView = res.avatarView;
      state.cdp = res.cdp;
      renderControls();
      showToast((role === 'user' ? '「我」' : '「助手」') + '的头像已更新');
    } catch (err) {
      showToast('导入失败：' + err.message);
    }
  }

  $('avEnabledToggle').addEventListener('change', (e) => {
    state.settings.avatars = { ...(state.settings.avatars || {}), enabled: e.target.checked };
    queuePatch({ avatars: { enabled: e.target.checked } }, true);
    showToast(e.target.checked ? '已开启自定义会话头像' : '已关闭自定义会话头像');
  });
  $('avUserPickBtn').addEventListener('click', () => $('avUserFile').click());
  $('avBotPickBtn').addEventListener('click', () => $('avBotFile').click());
  $('avUserFile').addEventListener('change', (e) => {
    void uploadAvatar('user', e.target.files?.[0]);
    e.target.value = '';
  });
  $('avBotFile').addEventListener('change', (e) => {
    void uploadAvatar('assistant', e.target.files?.[0]);
    e.target.value = '';
  });
  $('avUserClearBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/avatar/clear', 'POST', { role: 'user' });
      state.settings = res.settings;
      state.avatarView = res.avatarView;
      state.cdp = res.cdp;
      renderControls();
      showToast('已清除「我」的自定义头像');
    } catch (err) {
      showToast(err.message);
    }
  });
  $('avBotClearBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/avatar/clear', 'POST', { role: 'assistant' });
      state.settings = res.settings;
      state.avatarView = res.avatarView;
      state.cdp = res.cdp;
      renderControls();
      showToast('已清除「助手」的自定义头像');
    } catch (err) {
      showToast(err.message);
    }
  });
  $('avResetBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/avatar/reset', 'POST', {});
      state.settings = res.settings;
      state.avatarView = res.avatarView;
      state.cdp = res.cdp;
      renderControls();
      showToast('已重置头像参数');
    } catch (err) {
      showToast(err.message);
    }
  });

  const bindAvSlider = (sliderId, valId, key, suffix) => {
    $(sliderId).addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $(valId).textContent = v + suffix;
      state.settings.avatars = { ...(state.settings.avatars || {}), [key]: v };
      if (key === 'radius') {
        const rad = v * 0.5 + '%';
        $('avUserPreview').style.borderRadius = rad;
        $('avBotPreview').style.borderRadius = rad;
      }
      queuePatch({ avatars: { [key]: v } });
    });
  };
  bindAvSlider('slAvSize', 'valAvSize', 'size', ' px');
  bindAvSlider('slAvRadius', 'valAvRadius', 'radius', ' %');
  bindAvSlider('slAvInterval', 'valAvInterval', 'interval', ' 条');

  // Initial load + background status polling
  async function loadState() {
    try {
      state = await api('/api/state');
      renderHudState();
      renderControls();
      renderUpdateCard();
      renderPresets();
      rebuildFilteredList(state.settings?.activeId);
    } catch (err) {
      $('nowStatus').textContent = '连接失败：' + err.message;
    }
  }

  void loadState();
  setInterval(() => {
    api('/api/state')
      .then((data) => {
        const prevCount = state.catalog?.length || 0;
        const prevActive = state.settings?.activeId;
        state.cdp = data.cdp;
        state.steam = data.steam;
        if (data.update) {
          state.update = data.update;
          renderUpdateCard();
        }
        if (data.activeMedia !== undefined) state.activeMedia = data.activeMedia;
        if ((data.catalog?.length || 0) !== prevCount || data.settings?.activeId !== prevActive) {
          state.catalog = data.catalog;
          state.settings = data.settings;
          renderControls();
          rebuildFilteredList();
        }
        renderHudState();
      })
      .catch(() => {});
  }, 5000);
})();
