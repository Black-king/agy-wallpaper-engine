import { readFileSync } from 'node:fs';
import { renderUiMarkup } from './ui/markup.mjs';

const CSS_PATH = new URL('./ui/panel.css', import.meta.url);
const JS_PATH = new URL('./ui/panel.js', import.meta.url);

export function renderAuxPaneHtml({ version = '1.0.0' } = {}) {
  const styles = readFileSync(CSS_PATH, 'utf8');
  const script = readFileSync(JS_PATH, 'utf8');
  const markup = renderUiMarkup({ version });

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>agy-wallpaper-engine</title>
  <script src="/preload.js"></script>
  <style>
${styles}
  </style>
</head>
<body>
${markup}
  <script>
${script}
  </script>
</body>
</html>`;
}
