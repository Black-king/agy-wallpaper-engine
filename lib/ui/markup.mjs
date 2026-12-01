export function renderUiMarkup({ version = '1.0.0' } = {}) {
  return `
  <div id="ambientBg"></div>
  <div id="ambientGlow"></div>

  <div class="cinema-app">
    <!-- Upper Cinema Hero Stage -->
    <section id="heroStage" class="hero-stage" aria-label="影院主舞台">
      <div class="hero-media-wrap">
        <img id="heroImg" class="hero-media" alt="" hidden />
        <video id="heroVideo" class="hero-media" muted loop playsinline autoplay hidden></video>
        <div id="heroDim"></div>
      </div>
      <div class="hero-vignette"></div>

      <div class="hero-top-left">
        <span class="brand-title">agy-wallpaper-engine</span>
        <span class="status-chip" id="statusChip">
          <span id="cdpDot" class="status-dot"></span>
          <span id="nowStatus">连接 Antigravity…</span>
        </span>
      </div>

      <!-- Top-Right Frosted HUD Pill -->
      <div class="hud-pill" role="toolbar" aria-label="快捷控制">
        <button id="hudPlayBtn" class="hud-btn active" title="暂停 / 播放动态壁纸">
          <svg id="iconPause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
          <svg id="iconPlay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" hidden><polygon points="7 4 20 12 7 20 7 4"/></svg>
        </button>
        <button id="hudAudioBtn" class="hud-btn muted-state" title="开启 / 静音壁纸音轨">
          <svg id="iconVolOn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" hidden><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
          <svg id="iconVolOff" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
        </button>
        <button id="hudVisBtn" class="hud-btn" title="隐藏 / 显示主窗口壁纸">
          <svg id="iconEyeOn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
          <svg id="iconEyeOff" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" hidden><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>
        </button>
        <button id="hudNextBtn" class="hud-btn" title="随机 / 下一张壁纸">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
        </button>
        <button id="hudDrawerBtn" class="hud-btn" title="调色与控制面板 (外观 / 播放 / 导入 / 更新)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2" fill="currentColor"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2" fill="currentColor"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="10" cy="18" r="2" fill="currentColor"/></svg>
          <span id="hudUpdateDot" class="hud-update-dot" hidden></span>
        </button>
      </div>

      <!-- Bottom-Left Hero Metadata & Apply CTA -->
      <div class="hero-bottom">
        <div class="hero-badges">
          <span id="heroMetaBadge" class="meta-pill">加载中…</span>
          <span id="heroLiveBadge" class="meta-pill live" hidden>● 当前壁纸</span>
        </div>
        <div class="hero-title-row">
          <h1 id="heroTitle" class="hero-title">agy-wallpaper-engine</h1>
          <button id="heroApplyBtn" class="apply-pill">应用壁纸</button>
          <button id="heroDeleteBtn" class="hero-del-btn" hidden title="移除该本地导入壁纸">移除</button>
        </div>
      </div>
    </section>

    <!-- Lower 3D Cover Flow Filmstrip Rail -->
    <section class="rail-section" aria-label="3D 胶片底轨">
      <div class="rail-bar">
        <div class="rail-search-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/></svg>
          <input id="searchInput" class="rail-input" type="text" placeholder="搜索壁纸…" />
        </div>
        <select id="typeSelect" class="rail-select" title="按类型筛选">
          <option value="all">全部类型</option>
          <option value="video">视频</option>
          <option value="image">图片</option>
          <option value="web">Web</option>
        </select>
        <div id="ratingDropdown" class="rating-dropdown">
          <button id="ratingTrigger" class="rail-dropdown-btn" type="button" aria-haspopup="true" aria-expanded="false" title="按内容分级筛选">
            <span id="ratingBtnLabel">内容分级</span>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg>
          </button>
          <div id="ratingMenu" class="rating-menu" hidden role="menu">
            <label class="rating-opt">
              <input type="checkbox" value="everyone" />
              <span class="rating-box"></span>
              <span>全年龄</span>
            </label>
            <label class="rating-opt">
              <input type="checkbox" value="pg13" />
              <span class="rating-box"></span>
              <span>PG13</span>
            </label>
            <label class="rating-opt">
              <input type="checkbox" value="mature" />
              <span class="rating-box"></span>
              <span>成人</span>
            </label>
            <label class="rating-opt">
              <input type="checkbox" value="unrated" />
              <span class="rating-box"></span>
              <span>未分级</span>
            </label>
          </div>
        </div>
        <div class="rail-spacer"></div>
        <span id="railCounter" class="rail-counter">0 / 0</span>
        <button id="modeToggleBtn" class="rail-icon-btn" title="切换 3D 胶片 / 网格画廊">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
          <span id="modeToggleLabel">网格</span>
        </button>
        <button id="quickImportBtn" class="rail-icon-btn" title="导入本地壁纸或扫描 Steam WE">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span>导入</span>
        </button>
      </div>

      <!-- 3D Cover Flow Mode -->
      <div id="cfShell" class="cf-shell">
        <div id="cfViewport" class="cf-viewport">
          <div id="cfTrack" class="cf-track"></div>
          <div id="cfEmpty" class="empty-state" hidden>
            <div>没有匹配的壁纸</div>
            <button id="emptyImportBtn" class="btn primary">扫描 WE 或导入壁纸</button>
          </div>
          <button id="cfPrevBtn" class="cf-arrow prev" title="上一张 (←)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button id="cfNextBtn" class="cf-arrow next" title="下一张 (→)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
        <div class="cf-scrubber-row">
          <input id="cfScrubber" class="cf-scrubber" type="range" min="0" max="0" step="1" value="0" aria-label="快速定位壁纸" />
        </div>
      </div>

      <!-- Compact Grid Mode -->
      <div id="gridStage" class="grid-stage" hidden></div>
    </section>
  </div>

  <!-- Floating Translucent HUD Inspector Drawer -->
  <div id="drawerScrim" class="drawer-scrim"></div>
  <aside id="hudDrawer" class="hud-drawer" aria-label="调色与设置抽屉">
    <div class="drawer-head">
      <span class="drawer-title">影院控制台</span>
      <button id="drawerCloseBtn" class="icon-btn" title="收起控制台 (Esc)">✕</button>
    </div>

    <div class="drawer-tabs">
      <button class="dtab active" data-dtab="appearance">外观与头像</button>
      <button class="dtab" data-dtab="playback">画面与声音</button>
      <button class="dtab" data-dtab="library">壁纸库</button>
    </div>

    <!-- Drawer Tab 1: Appearance & Avatars -->
    <div id="dpane-appearance" class="drawer-body">
      <div class="glass-card">
        <div class="row">
          <div>
            <div class="card-title">液态玻璃 (Liquid Glass)</div>
            <div class="muted">关闭后仅保留背景壁纸，侧栏与卡片恢复原生外观</div>
          </div>
          <label class="switch">
            <input id="glassToggle" type="checkbox" />
            <span class="track"></span>
          </label>
        </div>

        <div class="slider-row wide-label">
          <span>对话区遮罩透明度（越低越通透）</span>
          <span id="valCanvasOp" class="val-pill">12%</span>
          <input id="slCanvasOp" class="glass-range" type="range" min="0" max="85" step="1" />
        </div>
        <div class="slider-row wide-label">
          <span>侧栏 / 气泡 / 输入框玻璃透明度</span>
          <span id="valOpacity" class="val-pill">50%</span>
          <input id="slOpacity" class="glass-range" type="range" min="15" max="92" step="1" />
        </div>
        <div class="slider-row wide-label">
          <span>毛玻璃模糊度</span>
          <span id="valBlur" class="val-pill">18px</span>
          <input id="slBlur" class="glass-range" type="range" min="0" max="36" step="1" />
        </div>
        <div class="slider-row wide-label">
          <span>玻璃色彩饱和度</span>
          <span id="valSat" class="val-pill">145%</span>
          <input id="slSat" class="glass-range" type="range" min="100" max="220" step="5" />
        </div>
      </div>

      <div class="glass-card">
        <div class="card-head">
          <span class="card-title">配色与风格预设</span>
          <button id="resetAppBtn" class="btn">重置外观</button>
        </div>
        <div id="presetGrid" class="preset-grid"></div>
        <div class="row">
          <span class="muted">强调色</span>
          <div class="row" style="gap:6px">
            <input id="accentPicker" type="color" value="#38bdf8" style="width:28px;height:24px;border:0;background:none;padding:0;cursor:pointer" />
            <button id="pickAmbientAccentBtn" class="btn primary" title="将当前壁纸提取的主色调设为界面强调色">吸取壁纸色</button>
            <button id="clearAccentBtn" class="btn">跟随系统</button>
          </div>
        </div>
        <div class="row">
          <input id="fontInput" class="text-input" type="text" placeholder="自定义字体，如 LXGW WenKai" />
          <button id="applyFontBtn" class="btn">应用</button>
        </div>
      </div>

      <div class="glass-card">
        <div class="card-head">
          <span class="card-title">自定义会话头像</span>
          <button id="avResetBtn" class="icon-btn" title="重置头像参数">↺</button>
        </div>
        <div class="row">
          <div>
            <div style="font-weight:500">启用自定义会话头像</div>
            <div class="muted">会话消息左右分列并展示双方头像</div>
          </div>
          <label class="switch">
            <input id="avEnabledToggle" type="checkbox" />
            <span class="track"></span>
          </label>
        </div>
        <div class="av-row">
          <div class="av-preview-box">
            <img id="avUserPreview" class="av-preview-img" alt="我的头像" />
          </div>
          <div class="av-meta">
            <div class="av-title">「我」的头像</div>
            <div class="muted">右侧消息头像</div>
          </div>
          <div class="row" style="gap:4px">
            <button id="avUserPickBtn" class="btn">替换</button>
            <button id="avUserClearBtn" class="btn">清除</button>
            <input id="avUserFile" type="file" accept="image/*" hidden />
          </div>
        </div>
        <div class="av-row">
          <div class="av-preview-box">
            <img id="avBotPreview" class="av-preview-img" alt="助手头像" />
          </div>
          <div class="av-meta">
            <div class="av-title">「助手」的头像</div>
            <div class="muted">左侧消息头像</div>
          </div>
          <div class="row" style="gap:4px">
            <button id="avBotPickBtn" class="btn">替换</button>
            <button id="avBotClearBtn" class="btn">清除</button>
            <input id="avBotFile" type="file" accept="image/*" hidden />
          </div>
        </div>
        <div class="slider-row">
          <span>头像大小</span>
          <input id="slAvSize" class="glass-range" type="range" min="24" max="64" step="1" />
          <span id="valAvSize" class="val-pill">40 px</span>
        </div>
        <div class="slider-row">
          <span>圆角强度</span>
          <input id="slAvRadius" class="glass-range" type="range" min="0" max="100" step="1" />
          <span id="valAvRadius" class="val-pill">100 %</span>
        </div>
        <div class="slider-row">
          <span>助手间隔</span>
          <input id="slAvInterval" class="glass-range" type="range" min="1" max="20" step="1" />
          <span id="valAvInterval" class="val-pill">6 条</span>
        </div>
      </div>

      <div class="glass-card">
        <div class="row">
          <span class="muted">v${version} · Cinema Cover Flow</span>
          <button id="restoreBtn" class="btn danger">清除壁纸恢复原生</button>
        </div>
      </div>
    </div>

    <!-- Drawer Tab 2: Playback (Visuals & Audio) -->
    <div id="dpane-playback" class="drawer-body" hidden>
      <div class="glass-card">
        <div class="card-head">
          <span class="card-title">画面调节</span>
          <button id="resetPlaybackBtn" class="icon-btn" title="重置画面与声音参数">↺</button>
        </div>
        <div class="slider-row">
          <span>壁纸模糊</span>
          <input id="slWpBlur" class="glass-range" type="range" min="0" max="24" step="1" />
          <span id="valWpBlur" class="val-pill">0 px</span>
        </div>
        <div class="slider-row">
          <span>亮度</span>
          <input id="slBright" class="glass-range" type="range" min="20" max="200" step="1" />
          <span id="valBright" class="val-pill">100 %</span>
        </div>
        <div class="slider-row">
          <span>对比度</span>
          <input id="slContrast" class="glass-range" type="range" min="20" max="200" step="1" />
          <span id="valContrast" class="val-pill">100 %</span>
        </div>
        <div class="slider-row">
          <span>饱和度</span>
          <input id="slWpSat" class="glass-range" type="range" min="0" max="200" step="1" />
          <span id="valWpSat" class="val-pill">100 %</span>
        </div>
        <div class="slider-row">
          <span>水平位置</span>
          <input id="slPosX" class="glass-range" type="range" min="0" max="100" step="1" />
          <span id="valPosX" class="val-pill">50 %</span>
        </div>
        <div class="slider-row">
          <span>垂直位置</span>
          <input id="slPosY" class="glass-range" type="range" min="0" max="100" step="1" />
          <span id="valPosY" class="val-pill">50 %</span>
        </div>
        <div class="slider-row">
          <span>缩放</span>
          <input id="slScale" class="glass-range" type="range" min="50" max="200" step="1" />
          <span id="valScale" class="val-pill">100 %</span>
        </div>
        <div class="slider-row">
          <span>壁纸透明</span>
          <input id="slWpOpacity" class="glass-range" type="range" min="0" max="100" step="1" />
          <span id="valWpOpacity" class="val-pill">100 %</span>
        </div>
        <div class="slider-row">
          <span>背景暗化</span>
          <input id="slDim" class="glass-range" type="range" min="0" max="85" step="1" />
          <span id="valDim" class="val-pill">22 %</span>
        </div>

        <div class="seg-row">
          <span>画面适配</span>
          <div id="fitSeg" class="pb-seg">
            <button class="pb-seg-btn" data-fit="cover">覆盖</button>
            <button class="pb-seg-btn" data-fit="contain">填充</button>
            <button class="pb-seg-btn" data-fit="none">居中</button>
            <button class="pb-seg-btn" data-fit="fill">拉伸</button>
          </div>
        </div>

        <div class="row">
          <span>水平翻转</span>
          <label class="switch">
            <input id="flipXToggle" type="checkbox" />
            <span class="track"></span>
          </label>
        </div>

        <div class="seg-row">
          <span>视频倍速</span>
          <div id="rateSeg" class="pb-seg cols-6">
            <button class="pb-seg-btn" data-rate="0.5">0.5x</button>
            <button class="pb-seg-btn" data-rate="0.75">0.75x</button>
            <button class="pb-seg-btn" data-rate="1">1x</button>
            <button class="pb-seg-btn" data-rate="1.25">1.25x</button>
            <button class="pb-seg-btn" data-rate="1.5">1.5x</button>
            <button class="pb-seg-btn" data-rate="2">2x</button>
          </div>
        </div>
      </div>

      <div class="glass-card">
        <div class="card-head">
          <span class="card-title">声音与音轨</span>
          <span id="audioTrackHint" class="muted"></span>
        </div>
        <div class="slider-row">
          <span>音量</span>
          <input id="slVolume" class="glass-range" type="range" min="0" max="100" step="1" />
          <span id="valVolume" class="val-pill">50 %</span>
        </div>
        <div class="row">
          <div>
            <div style="font-weight:500">壁纸音轨</div>
            <div class="muted">关闭=静音（保留音量），开启时若为 0 自动 50%</div>
          </div>
          <label class="switch">
            <input id="audioEnabledToggle" type="checkbox" />
            <span class="track"></span>
          </label>
        </div>
      </div>

      <div class="glass-card">
        <div class="row">
          <div>
            <div style="font-weight:500">失焦暂停</div>
            <div class="muted">窗口失焦或最小化时暂停视频，降低 GPU 占用</div>
          </div>
          <label class="switch">
            <input id="pauseOnBlurToggle" type="checkbox" />
            <span class="track"></span>
          </label>
        </div>
      </div>
    </div>

    <!-- Drawer Tab 3: Library, Import & Auto-Rotate -->
    <div id="dpane-library" class="drawer-body" hidden>
      <div class="glass-card">
        <div class="card-head">
          <span class="card-title">Steam Wallpaper Engine</span>
          <button id="scanWeBtn" class="btn primary">扫描 WE</button>
        </div>
        <div id="steamInfo" class="muted">扫描本机 Steam Wallpaper Engine (431960)</div>
      </div>

      <div class="glass-card">
        <div class="card-title">上传或零拷贝导入</div>
        <div id="dropzone" class="dropzone">
          点击或拖拽图片 / 视频到此上传<br />
          <span class="muted">PNG / JPG / WebP / GIF / MP4 / WebM（≤80MB）</span>
          <input id="fileInput" type="file" accept="image/*,video/mp4,video/webm,video/quicktime" hidden />
        </div>
        <div class="row">
          <input id="localPathInput" class="text-input" type="text" placeholder="或输入本地文件 / WE 目录绝对路径…" />
          <button id="importPathBtn" class="btn primary">导入</button>
        </div>
      </div>

      <div class="glass-card">
        <div class="card-head">
          <span class="card-title">自动轮播</span>
          <button id="drawerNextBtn" class="btn">立即下一张</button>
        </div>
        <div class="row">
          <div id="playlistHint" class="muted">壁纸库加载中…</div>
          <div class="row" style="gap:6px">
            <input id="rotateMinutesInput" class="text-input" type="number" min="1" max="180" value="15" style="width:52px;flex:0 0 52px;text-align:center" title="轮播间隔(分钟)" />
            <span class="muted">分</span>
            <label class="switch">
              <input id="autoRotateToggle" type="checkbox" />
              <span class="track"></span>
            </label>
          </div>
        </div>
      </div>

      <!-- About & Version Update Check Card -->
      <div class="about-section-label">关于</div>
      <div class="glass-card about-card">
        <div class="about-row">
          <div class="about-info">
            <div class="about-title-line">
              <button id="aboutRepoLink" class="about-link-btn" type="button" title="打开 GitHub 仓库">
                <span>agy-wallpaper-engine</span>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </button>
              <span id="aboutVerPill" class="ver-pill">v${version}</span>
            </div>
            <div id="updateStatusText" class="muted about-sub">点击右侧手动检查 GitHub 新版本</div>
          </div>
          <div class="row" style="gap:5px;flex-shrink:0">
            <button id="updateDownloadBtn" class="about-action-btn primary" type="button" hidden>
              <span>打开下载页</span>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            </button>
            <button id="checkUpdateBtn" class="about-action-btn" type="button">检查更新</button>
          </div>
        </div>

        <div class="about-divider"></div>

        <div class="about-row">
          <div class="about-info">
            <div style="font-weight:500;font-size:12px">启动时自动检查更新</div>
            <div class="muted about-sub">默认关闭；开启后在启动及每 12 小时检查一次 GitHub 新版本。</div>
          </div>
          <label class="switch">
            <input id="autoCheckUpdatesToggle" type="checkbox" />
            <span class="track"></span>
          </label>
        </div>

        <div class="about-divider"></div>

        <div class="row" style="gap:6px">
          <input id="updateRepoInput" class="text-input" type="text" placeholder="GitHub 仓库（如 owner/agy-wallpaper-engine）" />
          <button id="saveRepoBtn" class="btn">保存</button>
        </div>
      </div>
    </div>
  </aside>

  <div id="toast" class="toast" hidden></div>
`;
}
