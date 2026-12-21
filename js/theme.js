// 主题管理：浅色 (light) / 深色 (dark) / 跟随系统 (system)
// 支持网页 localStorage 持久化、prefers-color-scheme 实时响应，以及 Windows 桌面端原生标题栏联动。

export const THEME_STORAGE_KEY = "listflow_theme";
const VALID_PREFS = new Set(["light", "dark", "system"]);

const THEME_OPTIONS = [
  {
    id: "light",
    label: "浅色",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`,
  },
  {
    id: "dark",
    label: "深色",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  },
  {
    id: "system",
    label: "跟随系统",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`,
  },
];

export function getSystemPrefersDark() {
  return Boolean(globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
}

export function normalizeThemePref(pref) {
  return VALID_PREFS.has(pref) ? pref : "system";
}

export function getThemePref() {
  try {
    return normalizeThemePref(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function resolveTheme(pref, systemPrefersDark = getSystemPrefersDark()) {
  const normalized = normalizeThemePref(pref);
  if (normalized === "system") return systemPrefersDark ? "dark" : "light";
  return normalized;
}

function notifyDesktopTheme(pref, resolved) {
  try {
    const api = globalThis.pywebview?.api;
    if (typeof api?.set_theme === "function") {
      Promise.resolve(api.set_theme(pref, resolved)).catch(() => {});
    }
  } catch {
    /* 非桌面端环境忽略 */
  }
}

export function applyTheme(pref, { persist = true } = {}) {
  const normalized = normalizeThemePref(pref);
  const resolved = resolveTheme(normalized);
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      /* 隐私模式等受限环境忽略 */
    }
  }
  const root = document.documentElement;
  root.dataset.themePref = normalized;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", resolved === "dark" ? "#0c0e13" : "#f4f6fb");
  }

  notifyDesktopTheme(normalized, resolved);
  return { pref: normalized, resolved };
}

export function initThemeSwitcher(container) {
  const syncButtons = (pref) => {
    if (!container) return;
    container.querySelectorAll(".themeBtn").forEach((btn) => {
      const active = btn.dataset.themeOption === pref;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  };

  if (container) {
    container.innerHTML = THEME_OPTIONS.map(
      (opt) => `<button
        type="button"
        class="themeBtn"
        data-theme-option="${opt.id}"
        role="radio"
        aria-checked="false"
        title="切换为${opt.label}主题"
      >${opt.icon}<span>${opt.label}</span></button>`,
    ).join("");

    container.querySelectorAll(".themeBtn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const { pref } = applyTheme(btn.dataset.themeOption);
        syncButtons(pref);
      });
    });
  }

  const initial = applyTheme(getThemePref(), { persist: false });
  syncButtons(initial.pref);

  // 监听操作系统深浅色实时切换（仅在「跟随系统」模式下生效）
  const mq = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
  if (mq) {
    const onSystemChange = () => {
      if (getThemePref() === "system") {
        const state = applyTheme("system", { persist: false });
        syncButtons(state.pref);
      }
    };
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", onSystemChange);
    else if (typeof mq.addListener === "function") mq.addListener(onSystemChange);
  }

  // 桌面端 pywebview API 就绪后补发一次当前主题以同步 Windows 标题栏
  globalThis.addEventListener?.("pywebviewready", () => {
    const pref = getThemePref();
    notifyDesktopTheme(pref, resolveTheme(pref));
  });
}
