// 各音乐平台与本地文件的品牌元数据及内联 SVG 矢量图标（零外部图标依赖）

export const PLATFORMS = {
  netease: {
    id: "netease",
    name: "网易云音乐",
    shortName: "网易云",
    color: "#e60026",
    sourceTag: "歌单链接 / 短链",
    targetTag: "文本导入",
    placeholder: "粘贴网易云音乐歌单链接或分享文案（如 https://music.163.com/playlist?id=... 或 163cn.tv 短链）…",
    demoUrl: "https://music.163.com/playlist?id=3778678",
    demoLabel: "试试网易云热歌榜",
    guideTitle: "如何导入到网易云音乐",
    guideSteps: [
      "点击下方「一键复制歌单文本」（或下载 TXT 文件）",
      "打开网易云音乐 App → 进入「我的」→ 点击「创建歌单」右侧的导入入口（或「导入外部歌单」）",
      "选择「文字导入」，粘贴刚才复制的内容，确认匹配歌曲后保存即可",
    ],
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#e60026"/><path d="M14.8 6.4c.2-.6.8-1 1.4-.9.7.1 1.2.7 1.1 1.4-.1.5-.5.9-1 1-.4.1-.7.4-.8.8l-.6 2.7c1.6.9 2.6 2.6 2.5 4.5-.2 2.7-2.6 4.7-5.4 4.5-2.7-.2-4.8-2.4-4.8-5.1 0-2.5 1.8-4.6 4.2-5l.5-2.2c-3.3.5-5.8 3.3-5.8 6.7 0 3.7 3 6.8 6.8 6.8 3.8 0 6.8-3 6.8-6.8 0-2.6-1.5-4.9-3.7-6l.3-1.4c.1-.4.5-.9.5-1zm-2.4 5.9c-1.5.2-2.7 1.5-2.7 3.1 0 1.7 1.4 3.1 3.1 3.1 1.6 0 3-1.3 3.1-2.9.1-1.2-.6-2.3-1.6-2.9l-.6 2.6c-.2.9-1.1 1.5-2 1.3-.9-.2-1.5-1.1-1.3-2 .2-.8.9-1.3 1.7-1.3l.3-1z" fill="#fff"/></svg>`,
  },
  qq: {
    id: "qq",
    name: "QQ 音乐",
    shortName: "QQ音乐",
    color: "#31c27c",
    sourceTag: "歌单链接 / 文案",
    targetTag: "文本导入",
    placeholder: "粘贴 QQ 音乐公开歌单链接或分享文案（如 https://y.qq.com/n/ryqq/playlist/...）…",
    demoUrl: "https://y.qq.com/n/ryqq/playlist/7382629476",
    demoLabel: "试试 QQ 音乐精选歌单",
    guideTitle: "如何导入到 QQ 音乐",
    guideSteps: [
      "点击下方「一键复制歌单文本」（或下载 TXT 文件）",
      "打开 QQ 音乐 App →「我的」→ 自建歌单区域点击「导入外部歌单」",
      "选择「文字/文本导入」，粘贴歌单内容并点击识别匹配即可生成新歌单",
    ],
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#31c27c"/><path d="M16.5 6.2v8.1a2.8 2.8 0 1 1-1.8-2.6V8.6l-5.4 1.3v6.2a2.8 2.8 0 1 1-1.8-2.6V8.4c0-.6.4-1.1 1-1.3l6.8-1.6c.7-.2 1.2.3 1.2.7z" fill="#ffd83b"/></svg>`,
  },
  kugou: {
    id: "kugou",
    name: "酷狗音乐",
    shortName: "酷狗",
    color: "#2ca2f9",
    sourceTag: "歌单链接 / 短链",
    targetTag: "文本导入",
    placeholder: "粘贴酷狗音乐公开歌单分享链接（如 kugou.com/yy/special/single/... 或 t.kugou.com 短链）…",
    demoUrl: "",
    demoLabel: "",
    guideTitle: "如何导入到酷狗音乐",
    guideSteps: [
      "点击下方「一键复制歌单文本」（或下载 TXT 文件）",
      "打开酷狗音乐 App →「我的」→ 歌单栏点击「导入外部歌单」",
      "选择「文字导入」，粘贴歌单文本，等待识别完成后一键添加到歌单",
    ],
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#2ca2f9"/><path d="M8 6.5h2.4v4.7l4.3-4.7h3l-4.7 5.1 5 5.9h-3.1l-4.5-5.3v5.3H8V6.5z" fill="#fff"/></svg>`,
  },
  apple: {
    id: "apple",
    name: "Apple Music",
    shortName: "Apple",
    color: "#fa243c",
    sourceTag: "公开歌单链接",
    targetTag: "逐首搜索添加",
    placeholder: "粘贴 Apple Music 公开歌单链接（如 https://music.apple.com/.../playlist/.../pl.xxx）…",
    demoUrl: "https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb",
    demoLabel: "试试 Apple Music Today's Hits",
    guideTitle: "如何迁移到 Apple Music",
    guideSteps: [
      "Apple Music 官方暂不支持直接粘贴文本批量导入（API 需付费开发者账号）",
      "你可以先导出 CSV / TXT 备份，然后在上方歌单列表中逐首点击「Apple」直达搜索页添加",
      "如需批量导入，也可先导入 Spotify 或借助第三方迁移工具同步到 Apple Music",
    ],
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6" fill="#fa243c"/><path d="M16.6 6.2v8.2a2.4 2.4 0 1 1-1.6-2.3V8.9l-5.2 1.1v5.9a2.4 2.4 0 1 1-1.6-2.3V8.6c0-.5.4-1 .9-1.1l6.4-1.4c.6-.1 1.1.3 1.1.1z" fill="#fff"/></svg>`,
  },
  spotify: {
    id: "spotify",
    name: "Spotify",
    shortName: "Spotify",
    color: "#1db954",
    sourceTag: "暂支持作为目标",
    targetTag: "API 一键导入",
    placeholder: "",
    demoUrl: "",
    demoLabel: "",
    guideTitle: "一键导入到 Spotify",
    guideSteps: [
      "使用 Spotify 官方 PKCE 安全授权，自动逐首匹配曲目并在你的账号下新建私有歌单",
      "若尚未配置 Client ID，请先按 README 说明在 js/config.js 中填入你的 Spotify App Client ID",
      "导入完成后会直接显示新歌单链接与未匹配曲目清单，方便人工补全",
    ],
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1db954"/><path d="M6.7 9.7c3.4-1 7.6-.8 10.6.9.4.2.5.7.3 1.1-.2.4-.7.5-1.1.3-2.6-1.5-6.3-1.7-9.3-.8-.4.1-.9-.1-1-.5-.1-.4.1-.9.5-1zm.8 3.2c2.8-.8 6.2-.6 8.7.8.3.2.4.6.2 1-.2.3-.6.4-1 .2-2.1-1.2-5.1-1.4-7.5-.7-.4.1-.7-.1-.8-.5-.1-.3.1-.7.4-.8zm.6 2.9c2.2-.6 4.9-.4 6.9.7.3.2.4.5.2.8-.2.3-.5.4-.8.2-1.7-1-4-1.1-5.9-.6-.3.1-.6-.1-.7-.4-.1-.3.1-.6.3-.7z" fill="#0f1115"/></svg>`,
  },
  file: {
    id: "file",
    name: "本地文件",
    shortName: "文件",
    color: "#8b5cf6",
    sourceTag: "TXT / CSV / JSON",
    targetTag: "TXT / CSV / JSON",
    placeholder: "",
    demoUrl: "",
    demoLabel: "",
    guideTitle: "导出为本地文件保存",
    guideSteps: [
      "TXT（歌名 - 歌手）：最适合粘贴导入各大国产音乐 App",
      "CSV（含 UTF-8 BOM）：可用 Excel / Numbers 直接打开编辑，且支持重新无损导入本站",
      "JSON：保留完整歌单名称、来源与曲目元数据，便于备份或二次开发",
    ],
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6" fill="#8b5cf6"/><path d="M8 5.5h5.2L17 9.3V18a1.5 1.5 0 0 1-1.5 1.5h-7.5A1.5 1.5 0 0 1 6.5 18V7A1.5 1.5 0 0 1 8 5.5zm4.8 1.5v2.8h2.8L12.8 7zM9 12.2h6v1.4H9v-1.4zm0 2.8h4.2v1.4H9V15z" fill="#fff"/></svg>`,
  },
};

export const SOURCE_IDS = ["netease", "qq", "kugou", "apple", "file"];
export const TARGET_IDS = ["spotify", "netease", "qq", "kugou", "apple", "file"];

export function getPlatformBySourceLabel(sourceLabel) {
  const s = String(sourceLabel ?? "");
  if (s.includes("网易")) return PLATFORMS.netease;
  if (s.includes("QQ")) return PLATFORMS.qq;
  if (s.includes("酷狗")) return PLATFORMS.kugou;
  if (s.includes("Apple")) return PLATFORMS.apple;
  if (s.includes("Spotify")) return PLATFORMS.spotify;
  return PLATFORMS.file;
}
