import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;

export function readPluginManifest() {
  const manifestPath = resolve(fileURLToPath(new URL('../plugin.json', import.meta.url)));
  if (!existsSync(manifestPath)) {
    return { name: 'agy-wallpaper-engine', version: '1.0.0', repository: '' };
  }
  try {
    const raw = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const repo = typeof raw.repository === 'string'
      ? raw.repository
      : (raw.repository && typeof raw.repository.url === 'string' ? raw.repository.url : '');
    return {
      name: String(raw.name || 'agy-wallpaper-engine'),
      version: String(raw.version || '1.0.0').replace(/^v/i, ''),
      repository: String(repo || '').trim()
    };
  } catch {
    return { name: 'agy-wallpaper-engine', version: '1.0.0', repository: '' };
  }
}

export function parseGitHubRepo(input) {
  const raw = String(input || '').trim();
  if (!raw || raw.includes('<') || raw.includes('>')) return '';
  const cleaned = raw
    .replace(/^git\+/, '')
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/^github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  const owner = parts[0];
  const repo = parts[1];
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return '';
  return `${owner}/${repo}`;
}

export function compareSemver(a, b) {
  const parse = (v) => {
    const clean = String(v || '').trim().replace(/^v/i, '');
    const [core, pre = ''] = clean.split('-', 2);
    const nums = core.split('.').map((n) => {
      const x = Number.parseInt(n, 10);
      return Number.isFinite(x) ? x : 0;
    });
    while (nums.length < 3) nums.push(0);
    return { nums: nums.slice(0, 3), pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] > pb.nums[i] ? 1 : -1;
  }
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  if (pa.pre !== pb.pre) return pa.pre > pb.pre ? 1 : -1;
  return 0;
}

export function isSafeGitHubUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    return u.protocol === 'https:' && u.hostname.toLowerCase() === 'github.com';
  } catch {
    return false;
  }
}

export function openExternalGitHubUrl(rawUrl) {
  if (!isSafeGitHubUrl(rawUrl)) {
    throw new Error('仅允许打开 https://github.com 链接');
  }
  if (process.platform === 'win32') {
    execFile('cmd.exe', ['/c', 'start', '', rawUrl], { windowsHide: true }, () => {});
  } else if (process.platform === 'darwin') {
    execFile('open', [rawUrl], () => {});
  } else {
    execFile('xdg-open', [rawUrl], () => {});
  }
}

async function fetchJson(url, userAgent) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'User-Agent': userAgent
      },
      signal: ac.signal
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, ok: res.ok, json };
  } finally {
    clearTimeout(timer);
  }
}

export function createUpdateChecker({ getRepoOverride } = {}) {
  const manifest = readPluginManifest();
  let inFlight = null;
  let state = {
    status: 'idle', // 'idle' | 'checking' | 'up-to-date' | 'update-available' | 'unconfigured' | 'error'
    currentVersion: manifest.version,
    latestVersion: '',
    hasUpdate: false,
    repo: '',
    repoUrl: '',
    releaseUrl: '',
    releaseNotes: '',
    publishedAt: '',
    checkedAt: 0,
    error: ''
  };

  function resolveRepo() {
    const override = typeof getRepoOverride === 'function' ? getRepoOverride() : '';
    const fromOverride = parseGitHubRepo(override);
    if (fromOverride) return fromOverride;
    const freshManifest = readPluginManifest();
    state.currentVersion = freshManifest.version;
    return parseGitHubRepo(freshManifest.repository);
  }

  function getState() {
    const repo = resolveRepo();
    const repoUrl = repo ? `https://github.com/${repo}` : '';
    return {
      ...state,
      repo,
      repoUrl,
      releaseUrl: state.releaseUrl || (repoUrl ? `${repoUrl}/releases` : '')
    };
  }

  async function checkNow({ force = true } = {}) {
    const repo = resolveRepo();
    const repoUrl = repo ? `https://github.com/${repo}` : '';
    if (!repo) {
      state = {
        ...state,
        status: 'unconfigured',
        repo: '',
        repoUrl: '',
        releaseUrl: '',
        latestVersion: '',
        hasUpdate: false,
        checkedAt: Date.now(),
        error: '尚未配置 GitHub 仓库（owner/repo）'
      };
      return getState();
    }

    if (!force && state.checkedAt > 0 && Date.now() - state.checkedAt < TWELVE_HOURS_MS && state.repo === repo) {
      return getState();
    }

    if (inFlight) return inFlight;

    state = {
      ...state,
      status: 'checking',
      repo,
      repoUrl,
      error: ''
    };

    const userAgent = `${manifest.name}/${state.currentVersion}`;
    inFlight = (async () => {
      try {
        let latestTag = '';
        let releaseUrl = `${repoUrl}/releases`;
        let publishedAt = '';
        let releaseNotes = '';

        const rel = await fetchJson(`https://api.github.com/repos/${repo}/releases/latest`, userAgent);
        if (rel.ok && rel.json && rel.json.tag_name) {
          latestTag = String(rel.json.tag_name).trim();
          releaseUrl = isSafeGitHubUrl(rel.json.html_url) ? rel.json.html_url : `${repoUrl}/releases/latest`;
          publishedAt = String(rel.json.published_at || '');
          releaseNotes = String(rel.json.name || '').trim();
        } else if (rel.status === 404) {
          // Fallback to GitHub tags if repo exists without a formal Release yet
          const tags = await fetchJson(`https://api.github.com/repos/${repo}/tags?per_page=1`, userAgent);
          if (tags.ok && Array.isArray(tags.json) && tags.json.length > 0 && tags.json[0]?.name) {
            latestTag = String(tags.json[0].name).trim();
            releaseUrl = `${repoUrl}/releases/tag/${encodeURIComponent(latestTag)}`;
          } else if (tags.ok && Array.isArray(tags.json) && tags.json.length === 0) {
            state = {
              ...state,
              status: 'up-to-date',
              repo,
              repoUrl,
              releaseUrl: `${repoUrl}/releases`,
              latestVersion: state.currentVersion,
              hasUpdate: false,
              checkedAt: Date.now(),
              error: ''
            };
            return getState();
          } else {
            throw new Error('未找到对应 GitHub 仓库或尚无权限访问（HTTP 404）');
          }
        } else if (rel.status === 403) {
          throw new Error('GitHub API 请求频率受限，请稍后再试');
        } else {
          throw new Error(`GitHub 接口返回 HTTP ${rel.status}`);
        }

        const latestVersion = latestTag.replace(/^v/i, '');
        const hasUpdate = compareSemver(latestVersion, state.currentVersion) > 0;
        state = {
          ...state,
          status: hasUpdate ? 'update-available' : 'up-to-date',
          repo,
          repoUrl,
          releaseUrl,
          latestVersion,
          hasUpdate,
          publishedAt,
          releaseNotes,
          checkedAt: Date.now(),
          error: ''
        };
      } catch (err) {
        const msg = err?.name === 'AbortError'
          ? '连接 GitHub 超时，请检查网络'
          : (err instanceof Error ? err.message : String(err));
        state = {
          ...state,
          status: 'error',
          repo,
          repoUrl,
          releaseUrl: `${repoUrl}/releases`,
          checkedAt: Date.now(),
          error: msg
        };
      } finally {
        inFlight = null;
      }
      return getState();
    })();

    return inFlight;
  }

  return {
    getState,
    checkNow,
    autoCheck() {
      return checkNow({ force: false });
    }
  };
}
