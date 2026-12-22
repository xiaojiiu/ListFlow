// 歌单链接识别与各平台公开歌单解析
// 统一歌曲结构: { title, artist, album, sourceId }
import { PROXY_BASE_URL } from "./config.js?v=14";

const REQUEST_TIMEOUT_MS = 10000;
const SHORT_LINK_RE =
  /163cn\.tv|c\.y\.qq\.com\/base|t\.kugou\.com|m\.kugou\.com\/share|y\.qq\.com\/.*__=|u\.y\.qq\.com|(?:^|\/\/)(?:t\.cn|dwz\.cn|bit\.ly|tinyurl\.com|url\.cn|is\.gd)\//i;

function getProxyBase() {
  return String(PROXY_BASE_URL || "").replace(/\/+$/, "");
}

function buildProxyList(url) {
  const list = [];
  const custom = getProxyBase();
  if (custom) {
    list.push({
      direct: false,
      custom: true,
      url: `${custom}/?url=${encodeURIComponent(url)}`,
    });
  }
  const isHttpsPage = typeof location !== "undefined" && location.protocol === "https:";
  const isHttpTarget = /^http:\/\//i.test(url);
  // HTTPS 页面跳过明文 HTTP 直连，避免触发 Mixed Content 拦截
  if (!(isHttpsPage && isHttpTarget)) {
    list.push({ direct: true, custom: false, url });
  }
  list.push(
    { direct: false, custom: false, url: `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}` },
    { direct: false, custom: false, url: `https://cors.eu.org/${url}` },
    { direct: false, custom: false, url: `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}` },
  );
  return list;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// JSONP 请求：仅使用字母+数字回调名（QQ 音乐接口会过滤下划线导致 ReferenceError）
function fetchJsonp(url, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const cb = `ppcb${Date.now()}${Math.floor(Math.random() * 10000)}`;
    const script = document.createElement("script");
    const timer = setTimeout(() => cleanup(new Error("请求超时")), timeoutMs);
    function cleanup(err, data) {
      clearTimeout(timer);
      delete window[cb];
      script.remove();
      err ? reject(err) : resolve(data);
    }
    window[cb] = (data) => cleanup(null, data);
    script.onerror = () => cleanup(new Error("请求失败"));
    const sep = url.includes("?") ? "&" : "?";
    script.src = `${url}${sep}jsonpCallback=${cb}`;
    document.head.appendChild(script);
  });
}

async function fetchJson(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastError;
  for (const entry of buildProxyList(url)) {
    try {
      const res = await fetchWithTimeout(entry.url, {}, timeoutMs);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error("请求失败");
}

async function fetchText(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastError;
  for (const entry of buildProxyList(url)) {
    try {
      const res = await fetchWithTimeout(entry.url, {}, timeoutMs);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error("请求失败");
}

export function detectPlatform(link) {
  if (/music\.163\.com|163cn\.tv/i.test(link)) return "netease";
  if (/(?:^|\/\/|[./])y\.qq\.com/i.test(link)) return "qq";
  if (/kugou\.com/i.test(link)) return "kugou";
  if (/music\.apple\.com/i.test(link)) return "apple";
  if (/open\.spotify\.com/i.test(link)) return "spotify";
  return null;
}

export function isShortLink(link) {
  return SHORT_LINK_RE.test(link);
}

function extractId(link, patterns) {
  for (const re of patterns) {
    const m = link.match(re);
    if (m) return m[1];
  }
  return null;
}

async function findIdInPage(link, patterns) {
  for (const entry of buildProxyList(link).filter((e) => !e.direct)) {
    try {
      const res = await fetchWithTimeout(entry.url, {}, 7000);
      if (!res.ok) continue;
      const html = await res.text();
      for (const re of patterns) {
        const m = html.match(re);
        if (m) return m[1];
      }
    } catch {
      /* 换下一个代理 */
    }
  }
  return null;
}

function mapNeteaseTracks(tracks) {
  return (tracks ?? []).map((t) => ({
    title: t.name ?? "",
    artist: (t.artists ?? t.ar ?? []).map((a) => a.name).filter(Boolean).join(" / "),
    album: t.album?.name ?? t.al?.name ?? "",
    sourceId: String(t.id ?? ""),
  }));
}

export async function parseNetease(link, onProgress) {
  // 显式拒绝单曲/专辑/歌手/电台/MV 链接，避免把非歌单 ID 误解析为歌单
  if (/music\.163\.com\/(?:#\/)?(?:m\/)?(?:song|album|artist|mv|dj|program|video|user)(?:[/?#]|$)/i.test(link)) {
    throw new Error("这是网易云单曲、专辑或电台链接，请粘贴「歌单」分享链接");
  }

  let id = extractId(link, [
    /playlist\/(\d+)/i,
    /songlist\/(\d+)/i,
    /playlist[^"'#\s]*?[?&]id=(\d+)/i,
    /[?&#](?:playlistId|pid|listId)=(\d+)/i,
    /[?&#]id=(\d+)/i,
  ]);
  if (!id) {
    id = await findIdInPage(link, [
      /playlist[/?#][^"']*?id=(\d+)/i,
      /"playlistId":\s*(\d+)/,
      /playlist\/(\d+)/i,
    ]);
  }
  if (!id) throw new Error("没能从链接里找到网易云歌单 ID，请确认分享的是歌单而不是单曲/专辑");

  const apiBase = "https://netease-cloud-music-api.vercel.app";
  let data;
  let usedVercelApi = false;
  try {
    data = await fetchWithTimeout(`${apiBase}/playlist/detail?id=${id}`, {}, 14000).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    usedVercelApi = true;
  } catch {
    data = await fetchJson(`https://music.163.com/api/playlist/detail?id=${id}`);
  }

  const result = data.result ?? data.playlist;
  if (!result?.tracks) throw new Error("歌单不存在或不是公开歌单");

  let songs = mapNeteaseTracks(result.tracks);
  const trackIds = (result.trackIds ?? []).map((x) => x.id).filter(Boolean);
  const totalCount = Math.max(result.trackCount ?? 0, trackIds.length, songs.length);
  let truncated = false;

  // 修复网易云 /playlist/detail 对普通歌单与部分榜单仅返回前 6~10 首歌的问题
  if (usedVercelApi && trackIds.length > songs.length) {
    const fetched = [];
    const CHUNK = 200;
    const MAX_IDS = 2000;
    const targetIds = trackIds.slice(0, MAX_IDS);
    if (trackIds.length > MAX_IDS) truncated = true;

    for (let i = 0; i < targetIds.length; i += CHUNK) {
      onProgress?.(`正在补全网易云歌单曲目 (${Math.min(i + CHUNK, targetIds.length)}/${targetIds.length})…`);
      const batch = targetIds.slice(i, i + CHUNK).join(",");
      try {
        const res = await fetchWithTimeout(`${apiBase}/song/detail?ids=${batch}`, {}, 14000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const detail = await res.json();
        if (Array.isArray(detail.songs) && detail.songs.length) {
          fetched.push(...mapNeteaseTracks(detail.songs));
        } else {
          truncated = true;
        }
      } catch {
        truncated = true;
        break;
      }
    }
    if (fetched.length > songs.length) {
      songs = fetched;
    }
  }

  if (totalCount > songs.length) {
    truncated = true;
  }

  return {
    name: result.name ?? "网易云歌单",
    source: "网易云音乐",
    songs,
    totalCount,
    truncated,
  };
}

export async function parseQQ(link) {
  if (/y\.qq\.com\/.*(?:songDetail|albumDetail|singer)\//i.test(link)) {
    throw new Error("这是 QQ 音乐单曲/专辑/歌手链接，请粘贴「歌单」分享链接");
  }

  let id = extractId(link, [
    /playlist\/(\d+)/i,
    /[?&#](?:disstid|id)=(\d+)/i,
    /taoge\/(\d+)/i,
  ]);
  if (!id) {
    id = await findIdInPage(link, [/playlist\/(\d+)/i, /disstid[=:](\d+)/i, /"dissid":\s*"?(\d+)/]);
  }
  if (!id) throw new Error("没能从链接里找到 QQ 音乐歌单 ID，请确认分享的是歌单而不是单曲/专辑");

  const apiBase =
    "https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg" +
    `?type=1&json=1&utf8=1&onlysong=0&disstid=${id}&g_tk=5381` +
    "&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0";

  let data = null;
  let invalidReferer = false;

  // 优先走自建代理（自动注入 Referer: https://y.qq.com/）
  const custom = getProxyBase();
  if (custom) {
    try {
      const res = await fetchWithTimeout(`${custom}/?url=${encodeURIComponent(`${apiBase}&format=json`)}`, {}, 15000);
      if (res.ok) data = await res.json();
    } catch {
      /* 自建代理不可用时继续尝试 JSONP 与公共代理 */
    }
  }

  if (!data?.cdlist?.[0]?.songlist && typeof document !== "undefined") {
    const jsonpData = await fetchJsonp(`${apiBase}&format=jsonp`).catch(() => null);
    if (jsonpData?.msg === "invalid referer") invalidReferer = true;
    if (jsonpData?.cdlist?.[0]?.songlist) data = jsonpData;
  }

  // 未配置自建代理且已明确被 QQ 音乐拒绝 Referer 时直接快速失败，不再空耗公共代理超时
  if (!data?.cdlist?.[0]?.songlist && !(invalidReferer && !custom)) {
    const jsonData = await fetchJson(`${apiBase}&format=json`).catch(() => null);
    if (jsonData?.msg === "invalid referer") invalidReferer = true;
    if (jsonData) data = jsonData;
  }

  const cd = data?.cdlist?.[0];
  if (!cd?.songlist) {
    if (invalidReferer || !custom) {
      throw new Error(
        "QQ 音乐接口强制校验 Referer，纯浏览器直连会被拦截（invalid referer）。" +
          "请在 js/config.js 配置自建代理（见 worker/proxy.js），或先在 QQ 音乐导出文本后使用文件导入",
      );
    }
    if (!data) throw new Error("无法连接 QQ 音乐接口（代理不可用或网络异常），请稍后重试");
    throw new Error("歌单不存在或不是公开歌单");
  }

  return {
    name: cd.dissname ?? "QQ音乐歌单",
    source: "QQ音乐",
    songs: cd.songlist.map((s) => ({
      title: s.songname ?? s.name ?? "",
      artist: (s.singer ?? []).map((a) => a.name).filter(Boolean).join(" / "),
      album: s.albumname ?? s.album?.name ?? "",
      sourceId: s.songmid ?? s.mid ?? "",
    })),
  };
}

export function splitArtistTitleFilename(filename) {
  const text = String(filename ?? "").trim();
  // 优先匹配带空格的 "歌手 - 歌名"，避免误切 "Jay-Z - Empire State of Mind"
  const spaced = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (spaced) return { artist: spaced[1].trim(), title: spaced[2].trim() };
  const bare = text.match(/^(.+?)\s*[-–—]\s*(.+)$/);
  if (bare) return { artist: bare[1].trim(), title: bare[2].trim() };
  return { artist: "", title: text };
}

export async function parseKugou(link, onProgress) {
  let id = extractId(link, [
    /special\/single\/(\d+)/i,
    /plist\/list\/(\d+)/i,
    /[?&#](?:specialid|id|global_collection_id)=(\d+)/i,
    /\/(\d+)\.html/i,
  ]);
  if (!id) {
    id = await findIdInPage(link, [/specialid[=:](\d+)/i, /special\/single\/(\d+)/i, /"special_id":\s*(\d+)/]);
  }
  if (!id) throw new Error("没能从链接里找到酷狗歌单 ID，请确认分享的是歌单而不是单曲/专辑");

  let name = "酷狗歌单";
  // 尝试获取真实歌单名称（失败不影响曲目解析）
  try {
    const infoData = await fetchJson(`http://mobilecdnbj.kugou.com/api/v3/special/info?specialid=${id}`, 6000);
    if (infoData?.data?.specialname) name = infoData.data.specialname;
  } catch {
    /* 保持默认歌单名 */
  }

  const songs = [];
  let totalCount = 0;
  let truncated = false;

  for (let page = 1; page <= 20; page++) {
    onProgress?.(`正在读取酷狗歌单第 ${page} 页…`);
    const api =
      "http://mobilecdnbj.kugou.com/api/v3/special/song" +
      `?version=9108&specialid=${id}&plat=0&pagesize=100&page=${page}`;
    let data;
    try {
      data = await fetchJson(api);
    } catch (err) {
      if (songs.length > 0) {
        truncated = true;
        break;
      }
      throw err;
    }
    const info = data.data?.info ?? [];
    totalCount = data.data?.total ?? totalCount;
    if (!info.length) break;
    for (const s of info) {
      const { artist, title } = splitArtistTitleFilename(s.filename ?? "");
      songs.push({
        title,
        artist,
        album: s.album_name ?? "",
        sourceId: s.hash ?? "",
      });
    }
    if (totalCount && songs.length >= totalCount) break;
  }

  if (!songs.length) {
    throw new Error("歌单不存在、不是公开歌单，或酷狗接口被代理/HTTPS 策略拦截（可配置 worker/proxy.js）");
  }
  if (totalCount > songs.length) truncated = true;
  return { name, source: "酷狗音乐", songs, totalCount: totalCount || songs.length, truncated };
}

function decodeHtmlEntities(str) {
  return String(str ?? "")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'")
    .replaceAll("&nbsp;", " ");
}

// 解析 Apple Music 页面内嵌曲目（优先解析 serialized-server-data 结构化 JSON，再回退正则）
export function extractAppleSongs(html) {
  const songs = [];
  const seen = new Set();
  const pushSong = (title, artist, album = "", sourceId = "") => {
    const cleanTitle = String(title ?? "").trim();
    const cleanArtist = String(artist ?? "").trim();
    if (!cleanTitle || !cleanArtist) return;
    const key = `${cleanTitle}|${cleanArtist}`;
    if (seen.has(key)) return;
    seen.add(key);
    songs.push({ title: cleanTitle, artist: cleanArtist, album: String(album ?? "").trim(), sourceId: String(sourceId ?? "") });
  };

  // 1. 尝试解析 <script id="serialized-server-data"> JSON
  const scriptMatch = String(html).match(
    /<script[^>]+id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (scriptMatch) {
    try {
      const parsed = JSON.parse(scriptMatch[1]);
      const walk = (node) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
          for (const item of node) walk(item);
          return;
        }
        if (typeof node.title === "string") {
          const subtitleArtist = Array.isArray(node.subtitleLinks)
            ? node.subtitleLinks.map((x) => x?.title).filter(Boolean).join(" / ")
            : "";
          const artist = node.artistName || subtitleArtist;
          const album =
            node.albumName ||
            (Array.isArray(node.tertiaryLinks) ? node.tertiaryLinks[0]?.title : "") ||
            "";
          if (
            artist &&
            (node.trackNumber != null ||
              node.duration != null ||
              node.contentDescriptor?.kind === "song" ||
              node.contentDescriptor?.kind === "musicVideo")
          ) {
            pushSong(node.title, artist, album, node.id ?? node.contentDescriptor?.identifiers?.storeAdamID ?? "");
          }
        }
        for (const val of Object.values(node)) walk(val);
      };
      walk(parsed);
    } catch {
      /* JSON 解析失败则回退到正则提取 */
    }
  }

  // 2. 回退正则：同时兼容 name+artistName 与 artistName+name 两种字段顺序
  if (!songs.length) {
    const patterns = [
      /"name":"((?:[^"\\]|\\.){1,120})"[^}]{0,300}?"artistName":"((?:[^"\\]|\\.){1,120})"/g,
      /"artistName":"((?:[^"\\]|\\.){1,120})"[^}]{0,300}?"name":"((?:[^"\\]|\\.){1,120})"/g,
    ];
    patterns.forEach((re, idx) => {
      let m;
      while ((m = re.exec(html)) !== null) {
        try {
          const a = JSON.parse(`"${m[1]}"`);
          const b = JSON.parse(`"${m[2]}"`);
          if (idx === 0) pushSong(a, b);
          else pushSong(b, a);
        } catch {
          /* 跳过非法转义 */
        }
      }
    });
  }

  return songs;
}

export async function parseApple(link) {
  const id = extractId(link, [/(pl\.[A-Za-z0-9._-]+)/]);
  if (!id) throw new Error("没能从链接里找到 Apple Music 歌单 ID");
  let html = "";
  try {
    html = await fetchText(link, 15000);
  } catch {
    html = "";
  }
  const songs = extractAppleSongs(html);
  if (!songs.length) {
    throw new Error(
      "Apple Music 页面未能直接解析（公共代理易限流且官方 API 需付费开发者账号）。" +
        "可配置自建代理 worker/proxy.js，或在 Apple Music 导出/复制文本后用文件导入",
    );
  }
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const titleTag = html.match(/<title>([^<|]+)/i);
  const rawName = ogTitle?.[1] ?? titleTag?.[1] ?? "";
  const cleanedName = decodeHtmlEntities(rawName)
    .replace(/\s*(?:[-–—]|on)\s*Apple\s*Music.*$/i, "")
    .replace(/^\u200E+/, "")
    .trim();
  const name =
    cleanedName && !/^Apple\s*Music/i.test(cleanedName) ? cleanedName : "Apple Music 歌单";

  return { name, source: "Apple Music", songs };
}

// 从分享文本里提取链接，并剥离末尾中英文标点
export function extractUrl(text) {
  const m = String(text ?? "").match(/https?:\/\/[^\s"'<>，。；、（）【】《》「」『』！？：]+/);
  if (!m) return String(text ?? "").trim();
  return m[0].replace(/[!?.,;:)\]｝】）！？。，]+$/, "");
}

function isResolvedTarget(url) {
  return Boolean(url && detectPlatform(url) && !isShortLink(url));
}

// 解析短链/分享链的最终跳转地址（设置短超时避免卡死界面）
async function resolveRedirect(url) {
  const custom = getProxyBase();
  if (custom) {
    try {
      const res = await fetchWithTimeout(
        `${custom}/?resolve=1&url=${encodeURIComponent(url)}`,
        {},
        7000,
      );
      if (res.ok) {
        const data = await res.json();
        if (isResolvedTarget(data.finalUrl)) return data.finalUrl;
      }
    } catch {
      /* 继续尝试其他方式 */
    }
  }

  try {
    const res = await fetchWithTimeout(
      `https://api.microlink.io?url=${encodeURIComponent(url)}`,
      {},
      6000,
    );
    if (res.ok) {
      const data = await res.json();
      const finalUrl = data.data?.url;
      if (isResolvedTarget(finalUrl)) return finalUrl;
    }
  } catch {
    /* 继续尝试其他方式 */
  }

  try {
    const res = await fetchWithTimeout(
      `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`,
      {},
      6000,
    );
    if (res.ok) {
      const data = await res.json();
      const finalUrl = data.status?.url;
      if (isResolvedTarget(finalUrl)) return finalUrl;
      const m = String(data.contents ?? "").match(
        /https?:\/\/(?:music\.163\.com|y\.qq\.com|www\.kugou\.com|m\.kugou\.com|music\.apple\.com)[^\s"'<>\\]+/i,
      );
      if (m) {
        const candidate = m[0].replaceAll("\\/", "/");
        if (isResolvedTarget(candidate)) return candidate;
      }
    }
  } catch {
    /* 继续尝试其他方式 */
  }

  for (const entry of buildProxyList(url)) {
    try {
      const res = await fetchWithTimeout(entry.url, { redirect: "follow" }, 5000);
      if (entry.direct && isResolvedTarget(res.url)) return res.url;
      const html = await res.text();
      const m = html.match(
        /https?:\/\/(?:music\.163\.com|y\.qq\.com|www\.kugou\.com|m\.kugou\.com|music\.apple\.com)[^\s"'<>\\]+/i,
      );
      if (m) {
        const candidate = m[0].replaceAll("\\/", "/");
        if (isResolvedTarget(candidate)) return candidate;
      }
      const idMatch = html.match(/playlist[^\s"'<>]{0,80}?[?&#]id=(\d+)/i);
      if (idMatch && /163cn|music\.163/i.test(url)) {
        return `https://music.163.com/playlist?id=${idMatch[1]}`;
      }
    } catch {
      /* 换下一个代理 */
    }
  }
  return url;
}

export async function parseLink(input, onProgress) {
  let link = extractUrl(input);
  if (!/^https?:\/\//i.test(link)) {
    throw new Error("请输入完整的 http(s) 歌单分享链接或包含链接的分享文案");
  }

  let platform = detectPlatform(link);
  // 仅当匹配已知短链域名/模式时才发起跳转解析，未知域名直接快速失败
  if (isShortLink(link)) {
    onProgress?.("正在展开短链接…");
    const resolved = await resolveRedirect(link);
    if (detectPlatform(resolved)) {
      link = resolved;
      platform = detectPlatform(link);
    }
  }

  if (platform === "netease") return parseNetease(link, onProgress);
  if (platform === "qq") return parseQQ(link);
  if (platform === "kugou") return parseKugou(link, onProgress);
  if (platform === "apple") return parseApple(link);
  if (platform === "spotify") {
    throw new Error("暂不支持直接解析 Spotify 链接；导出歌单后可用下方「导入到 Spotify」写入 Spotify");
  }
  throw new Error("没认出这个链接，暂时只支持网易云、QQ 音乐、酷狗、Apple Music 的公开歌单分享链接");
}

// 标准 RFC 4180 CSV 解析器（支持双引号字段、字段内逗号、"" 转义、CRLF/LF 换行）
export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

function isCsvHeaderRow(cells) {
  const first = String(cells[0] ?? "").trim().toLowerCase();
  const second = String(cells[1] ?? "").trim().toLowerCase();
  return (
    (first === "title" || first === "song" || first === "歌名" || first === "歌曲") &&
    (!second || second === "artist" || second === "singer" || second === "歌手")
  );
}

function looksLikeCsvContent(trimmed, filename) {
  if (/\.csv$/i.test(filename)) return true;
  if (/\.txt$/i.test(filename)) return false;
  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? "";
  const firstCells = parseCsvRows(firstLine)[0] ?? [];
  if (firstCells.length >= 2 && isCsvHeaderRow(firstCells)) return true;
  return /^"[^"]*",\s*"/.test(firstLine);
}

// 解析单行 TXT（格式: "歌名 - 歌手"），避免误切带连字符或逗号的英文歌名/歌手名
function parseTxtLine(line) {
  // 1. 优先匹配两侧有空格的分隔符（如 "Anti-Hero - Taylor Swift"、"Me, Myself & I - G-Eazy"）
  const spaced = line.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (spaced) return { title: spaced[1].trim(), artist: spaced[2].trim(), album: "", sourceId: "" };
  // 2. 无空格的中文破折号/长短横（– / —）
  const unicodeDash = line.match(/^(.+?)[–—](.+)$/);
  if (unicodeDash) {
    return { title: unicodeDash[1].trim(), artist: unicodeDash[2].trim(), album: "", sourceId: "" };
  }
  // 3. 无空格 ASCII 连字符：仅当至少一侧包含非 ASCII 字符（如 "夜曲-周杰伦"），防止误切 "24K-Magic"
  const cjkHyphen = line.match(/^(.+?)-(.+)$/);
  if (cjkHyphen && (/[^\x00-\x7F]/.test(cjkHyphen[1]) || /[^\x00-\x7F]/.test(cjkHyphen[2]))) {
    return { title: cjkHyphen[1].trim(), artist: cjkHyphen[2].trim(), album: "", sourceId: "" };
  }
  return { title: line, artist: "", album: "", sourceId: "" };
}

// 从文本/文件内容解析歌曲列表，支持 JSON、RFC 4180 CSV、"歌名 - 歌手" TXT
export function parseTextContent(text, filename = "") {
  const cleaned = String(text ?? "").replace(/^\uFEFF/, "").trim();
  if (!cleaned) throw new Error("文件为空");

  if (/\.json$/i.test(filename) || cleaned.startsWith("{") || cleaned.startsWith("[")) {
    const data = JSON.parse(cleaned);
    const list = Array.isArray(data) ? data : data?.songs;
    if (!Array.isArray(list)) throw new Error("JSON 里没找到歌曲列表");
    const songs = list
      .filter((s) => s && typeof s === "object")
      .map((s) => ({
        title: String(s.title ?? s.name ?? "").trim(),
        artist: String(s.artist ?? "").trim(),
        album: String(s.album ?? "").trim(),
        sourceId: String(s.sourceId ?? "").trim(),
      }))
      .filter((s) => s.title);
    if (!songs.length) throw new Error("文件里没解析出歌曲");
    return {
      name: (!Array.isArray(data) && data?.name) || filename.replace(/\.json$/i, "") || "导入的歌单",
      source: "文件",
      songs,
    };
  }

  let songs;
  if (looksLikeCsvContent(cleaned, filename)) {
    const rows = parseCsvRows(cleaned);
    const dataRows = rows.length && isCsvHeaderRow(rows[0]) ? rows.slice(1) : rows;
    songs = dataRows
      .map(([title = "", artist = "", album = ""]) => ({
        title: title.trim(),
        artist: artist.trim(),
        album: album.trim(),
        sourceId: "",
      }))
      .filter((s) => s.title);
  } else {
    const lines = cleaned
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    songs = lines.map(parseTxtLine).filter((s) => s.title);
  }

  if (!songs.length) throw new Error("文件里没解析出歌曲");
  return {
    name: filename ? filename.replace(/\.(txt|csv|json)$/i, "") : "导入的歌单",
    source: "文件",
    songs,
  };
}
