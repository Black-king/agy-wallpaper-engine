<p align="center">
  <img src="assets/logo.svg" width="96" height="96" alt="agy-wallpaper-engine logo" />
</p>

<h1 align="center">agy-wallpaper-engine</h1>

<p align="center">
  <strong>A pure-plugin live wallpaper and Liquid Glass appearance engine for Antigravity</strong>
</p>

<p align="center">
  Cinema Hero Stage · 3D Cover Flow Rail · Native Steam Wallpaper Engine Support · Custom Chat Avatars · Zero Extra .exe · Zero Agent Token Overhead
</p>

<p align="center">
  <a href="https://github.com/Black-king/agy-wallpaper-engine/releases"><img src="https://img.shields.io/github/v/release/Black-king/agy-wallpaper-engine?label=Release&color=2563eb" height="20" alt="Release" /></a>&nbsp;<a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e" height="20" alt="License MIT" /></a>&nbsp;<img src="https://img.shields.io/badge/Antigravity-Pure%20Plugin-6366f1" height="20" alt="Antigravity Pure Plugin" />&nbsp;<img src="https://img.shields.io/badge/Platform-Windows-0ea5e9" height="20" alt="Platform Windows" />
</p>

<p align="center">
  <a href="README.md">简体中文</a> | <strong>English</strong>
</p>

<p align="center">
  <a href="#screenshots">Screenshots</a> | <a href="#key-features">Key Features</a> | <a href="#installation">Installation</a> | <a href="#references--acknowledgments">References</a>
</p>

---

## Screenshots

### Cinema Hero Stage + 3D Cover Flow Filmstrip Rail

Left: Antigravity running with a live wallpaper and Liquid Glass transparency. Right: the native `agy-wallpaper-engine` auxiliary side pane featuring a live hero stage, dynamic canvas ambient glow, floating frosted HUD controls, content-rating filters, and a 3D Cover Flow rail.

![Cinema Hero Stage and 3D Cover Flow Rail](docs/preview-cinema-stage.jpg)

### Appearance Tuning, Liquid Glass & Custom Chat Avatars

Customize Liquid Glass canvas/surface opacity, blur, saturation, 6 curated style presets, one-click dominant wallpaper accent extraction, and custom fonts. Enabling custom chat avatars arranges user and assistant messages in a left/right chat layout with personal avatars.

![Appearance Tuning and Custom Chat Avatars](docs/preview-appearance-avatars.jpg)

### Visual & Audio Controls, Library & Update Check

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/preview-playback-audio.jpg" alt="Playback and Audio Controls" />
      <br />
      <sub><b>Visuals &amp; Audio</b>: Blur, brightness, contrast, saturation, position, scale, fit mode, playback speed, independent BGM track &amp; pause-on-blur</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/preview-library-about.jpg" alt="Library and Update Check" />
      <br />
      <sub><b>Library &amp; About</b>: Steam Wallpaper Engine scanner, drag-and-drop / zero-copy path import, auto-rotation &amp; optional GitHub release update check</sub>
    </td>
  </tr>
</table>

---

## Key Features

- **Cinema Hero Stage + 3D Cover Flow Rail**
  - Edge-to-edge live video/image preview stage with offscreen Canvas dominant-color extraction that powers a breathing ambient glow and one-click accent color syncing.
  - Virtualized 3D perspective Cover Flow filmstrip with mirror floor reflections and a quick scrubber bar; navigate smoothly via mouse wheel, pointer drag, `←` / `→` / `Enter`, or switch to a responsive Grid view anytime.
  - Top-right floating frosted HUD capsule for instant Play/Pause, Audio Mute, Show/Hide Wallpaper, Next Wallpaper, and the translucent Inspector Drawer.
- **Native Steam Wallpaper Engine Integration**
  - Automatically discovers Steam libraries and Wallpaper Engine Workshop items, supporting Video, Image, Web, and Scene wallpapers.
  - Built-in `scene.pkg` / `.tex` parser extracts embedded HD videos, high-resolution images, and standalone background audio tracks (`♪ BGM`) from Scene packages.
  - Search by title, filter by media type, and multi-select filter by **Content Rating** (Everyone / PG13 / Mature / Unrated).
- **Liquid Glass & Real-Time Playback Tuning**
  - 6 built-in Liquid Glass presets plus granular sliders for canvas tint opacity, surface glass opacity, backdrop blur, glass saturation, accent color, and custom font family.
  - Full visual matrix controls (wallpaper blur, brightness, contrast, saturation, X/Y offset, scale, opacity, dimming, fit mode, horizontal flip, video speed) alongside independent audio volume/mute, pause-on-blur power saving, and timed auto-rotation.
- **Custom Chat Avatars**
  - Optional left/right chat layout with custom user and assistant avatars (automatically scaled within 1024px locally), with adjustable size, border radius, and assistant avatar spacing.
- **Optional GitHub Release Update Check**
  - Disabled by default (`autoCheckUpdates: false`) with zero background network calls unless manually triggered or opted in (startup + every 12 hours).
- **Local-First & Zero Token Overhead**
  - Registers no Skills, Rules, or MCP tools—consumes zero agent context tokens.
  - All settings, uploaded wallpapers, avatars, and extracted scene caches stay strictly local under `~/.gemini/antigravity/plugin_data/agy-wallpaper-engine/`.

---

## Project Structure

```text
agy-wallpaper-engine/
├── plugin.json              # Antigravity plugin manifest
├── assets/
│   └── logo.svg             # Vector plugin icon
├── docs/                    # README preview screenshots
├── sidecars/
│   └── skin/
│       ├── sidecar.json     # Auxiliary side pane (AUX_PANE) configuration
│       └── main.mjs         # Local loopback API, media grant server & rotation loop
└── lib/
    ├── cdp-injector.mjs     # Local CDP live injector for wallpaper, Liquid Glass & avatars
    ├── wallpapers.mjs       # Steam WE scanner, content-rating normalization & media registry
    ├── pkg-extract.mjs      # Wallpaper Engine scene.pkg / .tex HD asset & BGM extractor
    ├── settings.mjs         # Atomic settings persistence & validation
    ├── updater.mjs          # Optional GitHub Releases/Tags update checker (auto-check off by default)
    ├── ui.mjs               # Aux-pane HTML assembler
    └── ui/
        ├── markup.mjs       # Cinema stage, 3D rail & inspector drawer markup
        ├── panel.css        # Frosted glass & 3D Cover Flow styles
        └── panel.js         # Ambient color extraction, live preview & client interactions
```

---

## Installation

### Prerequisites

1. **Antigravity** desktop app installed (Windows).
2. Local remote debugging enabled on Antigravity (`--remote-debugging-port=0`):
   - **Option A (Recommended — Shortcut)**: Right-click your Antigravity shortcut → **Properties** → append a space and `--remote-debugging-port=0` **after the closing quote** in **Target** → save and fully restart Antigravity. Example:
     ```text
     "C:\Users\<YourName>\AppData\Local\Programs\antigravity\Antigravity.exe" --remote-debugging-port=0
     ```
   - **Option B**: If you already use a plugin that enables it (such as `agy-powertools`), no extra setup is required.
3. *(Optional)* Steam **Wallpaper Engine** installed for automatic workshop scanning; you can also upload local images/videos or import local absolute paths directly.

### Install Steps

1. Clone this repository into your Antigravity global plugins directory:

- **Windows PowerShell**:

```powershell
git clone https://github.com/Black-king/agy-wallpaper-engine.git "$env:USERPROFILE\.gemini\config\plugins\agy-wallpaper-engine"
```

- **Windows CMD (Command Prompt)**:

```cmd
git clone https://github.com/Black-king/agy-wallpaper-engine.git "%USERPROFILE%\.gemini\config\plugins\agy-wallpaper-engine"
```

- **macOS / Linux / Git Bash**:

```bash
git clone https://github.com/Black-king/agy-wallpaper-engine.git ~/.gemini/config/plugins/agy-wallpaper-engine
```

2. Verify that `agy-wallpaper-engine` is enabled on the **Plugins / Customizations** page in Antigravity.
3. Open the **agy-wallpaper-engine** side pane from the sidebar or plugin entry (reload the Antigravity window if it does not appear immediately).

---

## References & Acknowledgments

The architecture and feature design of this project were inspired by and referenced the following open-source repositories:

- **[elysia395/dsh-wallpaper-engine](https://github.com/elysia395/dsh-wallpaper-engine)** — Referenced for Steam Wallpaper Engine workshop scanning, `scene.pkg` / `.tex` asset extraction concepts, visual/audio playback controls, and custom chat avatar layout ideas.
- **[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)** — Referenced for the pure-plugin Antigravity sidecar auxiliary pane architecture and local CDP live UI injection approach.
- **[huaiyuechusan/Antigravity-Skin](https://github.com/huaiyuechusan/Antigravity-Skin)** — Referenced for Liquid Glass visual layering and Antigravity UI transparency styling patterns.

---

## Disclaimer & License

- This repository does **not** include any third-party wallpaper media, audio tracks, or personal settings. All Steam Wallpaper Engine workshop assets scanned or imported by users remain the copyright of their respective creators.
- Released under the [MIT License](LICENSE).
