<p align="center">
  <img src="assets/logo.svg" width="96" height="96" alt="agy-wallpaper-engine logo" />
</p>

<h1 align="center">agy-wallpaper-engine</h1>

<p align="center">
  <strong>面向 Antigravity 的纯插件动态壁纸与液态玻璃（Liquid Glass）外观引擎</strong>
</p>

<p align="center">
  影院主舞台 · 3D Cover Flow 胶片底轨 · Steam Wallpaper Engine 原生接入 · 自定义会话头像 · 零额外 .exe · 零 Agent Token 开销
</p>

<p align="center">
  <a href="https://github.com/Black-king/agy-wallpaper-engine/releases"><img src="https://img.shields.io/github/v/release/Black-king/agy-wallpaper-engine?label=Release&color=2563eb" height="20" alt="Release" /></a>&nbsp;<a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e" height="20" alt="License MIT" /></a>&nbsp;<img src="https://img.shields.io/badge/Antigravity-Pure%20Plugin-6366f1" height="20" alt="Antigravity Pure Plugin" />&nbsp;<img src="https://img.shields.io/badge/Platform-Windows-0ea5e9" height="20" alt="Platform Windows" />
</p>

<p align="center">
  <strong>简体中文</strong> | <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="#界面预览">界面预览</a> | <a href="#核心特性">核心特性</a> | <a href="#安装与使用">安装与使用</a> | <a href="#参考与致谢references--acknowledgments">参考与致谢</a>
</p>

---

## 界面预览

### 影院主舞台 + 3D Cover Flow 胶片底轨

左侧为 Antigravity 液态玻璃动态壁纸实机效果，右侧为 `agy-wallpaper-engine` 原生侧栏控制面板（实时动态预览、主色氛围光、悬浮 HUD 快捷胶囊、内容分级筛选与 3D 胶片底轨）：

![影院主舞台与 3D 胶片底轨](docs/preview-cinema-stage.jpg)

### 外观调节、液态玻璃与自定义会话头像

支持液态玻璃透明度/模糊/饱和度调节、6 套风格预设、一键「吸取壁纸色」与自定义字体；开启自定义会话头像后，对话消息自动左右分列并展示双方头像：

![外观调节与自定义会话头像](docs/preview-appearance-avatars.jpg)

### 画面精调、独立伴奏音轨与壁纸库管理

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/preview-playback-audio.jpg" alt="画面与声音调节" />
      <br />
      <sub><b>画面与声音</b>：模糊 / 亮度 / 对比度 / 偏移 / 缩放 / 适配 / 倍速 / 独立 BGM 音轨与失焦暂停</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/preview-library-about.jpg" alt="壁纸库与版本检测" />
      <br />
      <sub><b>壁纸库与关于</b>：Steam Wallpaper Engine 扫描、拖拽 / 路径导入、自动轮播与 GitHub 版本更新检测</sub>
    </td>
  </tr>
</table>

---

## 核心特性

- **影院主舞台 + 3D 胶片底轨**
  - 上半区全出血实时动态预览舞台，自动通过离屏 Canvas 提取当前壁纸主色生成环境氛围光，支持一键「吸取壁纸色」同步为界面强调色；
  - 下半区为虚拟化 3D Cover Flow 胶片底轨（带镜面倒影与快捷滑轨），支持鼠标滚轮、拖拽滑动、键盘 `←` / `→` / `Enter` 选图，也可一键切换至网格画廊；
  - 右上角悬浮毛玻璃 HUD 胶囊集成播放/暂停、音轨静音、隐藏/显示壁纸、下一张与悬浮控制台开关。
- **Steam Wallpaper Engine 原生扫描与资源解析**
  - 自动发现 Steam 库及 `431960` 工坊目录，支持视频、图片、Web 壁纸；
  - 内置 `scene.pkg` / `.tex` 解析器，自动提取 Scene 壁纸内嵌高清视频、图片与独立伴奏音轨（`♪ BGM`）；
  - 支持关键词搜索、类型筛选与多选**内容分级**筛选（全年龄 / PG13 / 成人 / 未分级）。
- **液态玻璃（Liquid Glass）与画面 / 声音精调**
  - 提供 6 套内置玻璃风格预设，支持实时调节对话区遮罩透明度、侧栏/气泡玻璃透明度、模糊度、玻璃饱和度、强调色与自定义字体；
  - 支持壁纸模糊、亮度、对比度、饱和度、水平/垂直位置、缩放、壁纸透明度、背景暗化、适配模式、水平翻转、视频倍速与独立音轨音量控制；
  - 支持窗口失焦自动暂停省电与定时自动轮播。
- **自定义会话头像**
  - 开启后可将对话双方消息左右分列并展示自定义头像（导入时自动缩放到 1024px 以内），支持大小、圆角与助手头像显示间隔调节。
- **零侵入、纯本地隐私**
  - 不注册任何 Skill / Rule / MCP 工具，不消耗模型上下文 Token；
  - 所有设置、自定义壁纸、头像与缓存仅保存在本机 `~/.gemini/antigravity/plugin_data/agy-wallpaper-engine/`，绝不上传云端。

---

## 目录结构

```text
agy-wallpaper-engine/
├── plugin.json              # Antigravity 插件清单
├── assets/
│   └── logo.svg             # 插件矢量图标
├── docs/                    # README 界面预览截图
├── sidecars/
│   └── skin/
│       ├── sidecar.json     # 辅助侧栏（AUX_PANE）配置
│       └── main.mjs         # 本地 HTTP API、媒体授权与自动轮播服务
└── lib/
    ├── cdp-injector.mjs     # 本地 CDP 主窗口壁纸、液态玻璃与头像注入器
    ├── wallpapers.mjs       # Steam WE 扫描、内容分级标准化与本地媒体管理
    ├── pkg-extract.mjs      # Wallpaper Engine scene.pkg / .tex 高清资源提取
    ├── settings.mjs         # 配置持久化与参数校验
    ├── updater.mjs          # 可选 GitHub Releases/Tags 版本更新检测（默认关闭自动检查）
    ├── ui.mjs               # 侧栏页面装配入口
    └── ui/
        ├── markup.mjs       # 影院主舞台、3D 胶片与悬浮控制台 DOM
        ├── panel.css        # 毛玻璃与 3D Cover Flow 样式
        └── panel.js         # 主色提取、实时预览与前端交互逻辑
```

---

## 安装与使用

### 前置条件

1. 已安装 **Antigravity** 桌面端（Windows）。
2. Antigravity 已开启本地调试端口（`--remote-debugging-port=0`）：
   - **方式 A（推荐，改快捷方式）**：右键桌面或开始菜单中的 Antigravity 快捷方式 → **属性** → 在「目标（Target）」末尾**双引号外空一格**追加 `--remote-debugging-port=0` → 确定并彻底重启 Antigravity。示例：
     ```text
     "C:\Users\<用户名>\AppData\Local\Programs\antigravity\Antigravity.exe" --remote-debugging-port=0
     ```
   - **方式 B**：如果你已安装 `agy-powertools` 等自带开启调试端口的插件，则无需重复配置。
3. （可选）已安装 Steam **Wallpaper Engine** 以自动扫描工坊壁纸；未安装也可直接上传本地图片/视频或导入本地绝对路径。

### 安装步骤

1. 克隆本仓库到 Antigravity 全局插件目录：

- **Windows PowerShell**：

```powershell
git clone https://github.com/Black-king/agy-wallpaper-engine.git "$env:USERPROFILE\.gemini\config\plugins\agy-wallpaper-engine"
```

- **Windows CMD（命令提示符）**：

```cmd
git clone https://github.com/Black-king/agy-wallpaper-engine.git "%USERPROFILE%\.gemini\config\plugins\agy-wallpaper-engine"
```

- **macOS / Linux / Git Bash**：

```bash
git clone https://github.com/Black-king/agy-wallpaper-engine.git ~/.gemini/config/plugins/agy-wallpaper-engine
```

2. 在 Antigravity 的 **Plugins / Customizations** 页面确认启用 `agy-wallpaper-engine`。
3. 点击侧栏或插件入口打开 **agy-wallpaper-engine** 面板即可使用；若界面未刷新，重载一次 Antigravity 窗口即可。

---

## 参考与致谢（References & Acknowledgments）

本项目的架构设计与部分功能实现参考并受益于以下优秀开源项目，特此致谢：

- **[elysia395/dsh-wallpaper-engine](https://github.com/elysia395/dsh-wallpaper-engine)** — 参考了 Steam Wallpaper Engine 工坊扫描、`scene.pkg` / `.tex` 资源提取、画面与音轨调节项以及自定义会话头像的交互设计。
---

## 免责声明与许可

- 本仓库**不包含**任何第三方壁纸素材、音频文件或个人配置文件；用户自行扫描或导入的 Steam Wallpaper Engine 工坊资源版权归原作者所有。
- 本项目基于 [MIT License](LICENSE) 开源。
