// 歌单链接识别与各平台公开歌单解析
// 统一歌曲结构: { title, artist, album, sourceId }

const PROXIES = [
  (url) => url,
  (url) => `https://cors.eu.org/${url}`,
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}`,
];

function fetchJsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = `pp_cb_${Date.now()}`;
    const script = document.createElement("script");
    const timer = setTimeout(() => cleanup(new Error("请求超时")), 15000);
    function cleanup(err, data) {
      clearTimeout(timer);
      delete window[cb];
      script.remove();
      err ? reject(err) : resolve(data);
    }
    window[cb] = (data) => cleanup(null, data);
    script.onerror = () => cleanup(new Error("请求失败"));
    script.src = `${url}&jsonpCallback=${cb}`;
    document.head.appendChild(script);
  });
}

async function fetchJson(url) {
  let lastError;
  for (const wrap of PROXIES) {
    try {
      const res = await fetch(wrap(url));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error("请求失败");
}

export function detectPlatform(link) {
  if (/music\.163\.com|163cn\.tv/.test(link)) return "netease";
  if (/y\.qq\.com|i\.y\.qq\.com|c\.y\.qq\.com/.test(link)) return "qq";
  if (/kugou\.com/.test(link)) return "kugou";
  if (/music\.apple\.com/.test(link)) return "apple";
  if (/open\.spotify\.com/.test(link)) return "spotify";
  return null;
}

function extractId(link, patterns) {
  for (const re of patterns) {
    const m = link.match(re);
    if (m) return m[1];
  }
  return null;
}

// 链接里直接找不到 ID 时，抓页面内容再找（短链跳转页、分享落地页等）
async function findIdInPage(link, patterns) {
  for (const wrap of PROXIES.slice(1)) {
    try {
      const res = await fetch(wrap(link));
      if (!res.ok) continue;
      const html = await res.text();
      for (const re of patterns) {
        const m = html.match(re);
        if (m) return m[1];
      }
    } catch { /* 换下一个代理 */ }
  }
  return null;
}

export async function parseNetease(link) {
  let id = extractId(link, [
    /[?&#]id=(\d+)/,
    /playlist\/(\d+)/,
    /playlistId=(\d+)/,
    /songlist\/(\d+)/,
    /\/playlist\/(\d+)\//,
    /[?&#](?:pid|listId)=(\d+)/,
  ]);
  // 兜底：链接里最长的纯数字串通常就是歌单 ID（排除 userid 后面的）
  if (!id) {
    const cleaned = link.replace(/userid=\d+/g, "");
    const nums = cleaned.match(/\d{5,}/g);
    if (nums) id = nums.sort((a, b) => b.length - a.length)[0];
  }
  if (!id) id = await findIdInPage(link, [/playlist[/?#][^"']*?id=(\d+)/, /"playlistId":(\d+)/, /playlist\/(\d+)/]);
  if (!id) throw new Error("没能从链接里找到网易云歌单 ID，请确认分享的是歌单而不是单曲/专辑");
  let data;
  try {
    // 公开的 NeteaseCloudMusicApi 实例，自带跨域头，浏览器可直连
    data = await fetchJson(`https://netease-cloud-music-api.vercel.app/playlist/detail?id=${id}`);
  } catch {
    data = await fetchJson(`https://music.163.com/api/playlist/detail?id=${id}`);
  }
  const result = data.result ?? data.playlist;
  if (!result?.tracks) throw new Error("歌单不存在或不是公开歌单");
  return {
    name: result.name ?? "网易云歌单",
    source: "网易云音乐",
    songs: result.tracks.map((t) => ({
      title: t.name,
      artist: (t.artists ?? t.ar ?? []).map((a) => a.name).join(" / "),
      album: t.album?.name ?? t.al?.name ?? "",
      sourceId: String(t.id),
    })),
  };
}

export async function parseQQ(link) {
  let id = extractId(link, [/playlist\/(\d+)/, /[?&#]id=(\d+)/, /disstid=(\d+)/, /taoge\/(\d+)/]);
  if (!id) id = await findIdInPage(link, [/playlist\/(\d+)/, /disstid[=:](\d+)/, /"dissid":(\d+)/]);
  if (!id) throw new Error("没能从链接里找到 QQ 音乐歌单 ID，请确认分享的是歌单而不是单曲/专辑");
  const api =
    "https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg" +
    `?type=1&json=1&utf8=1&onlysong=0&disstid=${id}&format=jsonp&g_tk=5381` +
    "&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0";
  let data = typeof document !== "undefined" ? await fetchJsonp(api).catch(() => null) : null;
  if (!data?.cdlist?.[0]?.songlist) {
    data = await fetchJson(api.replace("format=jsonp", "format=json"));
  }
  const cd = data.cdlist?.[0];
  if (!cd?.songlist) throw new Error("歌单不存在或不是公开歌单");
  return {
    name: cd.dissname ?? "QQ音乐歌单",
    source: "QQ音乐",
    songs: cd.songlist.map((s) => ({
      title: s.songname ?? s.name,
      artist: (s.singer ?? []).map((a) => a.name).join(" / "),
      album: s.albumname ?? s.album?.name ?? "",
      sourceId: s.songmid ?? s.mid ?? "",
    })),
  };
}

export async function parseKugou(link) {
  let id = extractId(link, [
    /special\/single\/(\d+)/,
    /plist\/list\/(\d+)/,
    /[?&#](?:specialid|id|global_collection_id)=(\d+)/,
    /\/(\d+)\.html/,
  ]);
  if (!id) id = await findIdInPage(link, [/specialid[=:](\d+)/, /special\/single\/(\d+)/, /"special_id":(\d+)/]);
  if (!id) throw new Error("没能从链接里找到酷狗歌单 ID，请确认分享的是歌单而不是单曲/专辑");
  const songs = [];
  let name = "酷狗歌单";
  for (let page = 1; page <= 20; page++) {
    const api =
      "http://mobilecdnbj.kugou.com/api/v3/special/song" +
      `?version=9108&specialid=${id}&plat=0&pagesize=100&page=${page}`;
    const data = await fetchJson(api);
    const info = data.data?.info ?? [];
    if (!info.length) break;
    for (const s of info) {
      const filename = s.filename ?? "";
      const m = filename.match(/^(.*?)\s*-\s*(.+)$/);
      songs.push({
        title: m ? m[2].trim() : filename,
        artist: m ? m[1].trim() : "",
        album: s.album_name ?? "",
        sourceId: s.hash ?? "",
      });
    }
    if (songs.length >= (data.data?.total ?? 0)) break;
  }
  if (!songs.length) throw new Error("歌单不存在或不是公开歌单");
  return { name, source: "酷狗音乐", songs };
}

// Apple Music 无免费开放 API：尝试抓取歌单页内嵌的 JSON 数据解析曲目
export async function parseApple(link) {
  const id = extractId(link, [/(pl\.[A-Za-z0-9-]+)/]);
  if (!id) throw new Error("没能从链接里找到 Apple Music 歌单 ID");
  let html = "";
  for (const wrap of PROXIES) {
    try {
      const res = await fetch(wrap(link));
      if (res.ok) { html = await res.text(); break; }
    } catch { /* 换下一个代理 */ }
  }
  const songs = extractAppleSongs(html);
  if (!songs.length) {
    throw new Error(
      "Apple Music 页面没能直接解析（官方 API 需付费开发者账号）。" +
      "可先在 Apple Music 里把歌单导出/复制为文本，再用文件导入",
    );
  }
  const titleMatch = html.match(/<title>([^<|]+)/);
  return {
    name: titleMatch ? titleMatch[1].trim() : "Apple Music 歌单",
    source: "Apple Music",
    songs,
  };
}

function extractAppleSongs(html) {
  const songs = [];
  const seen = new Set();
  // 页面内嵌 JSON 里曲目通常带 name + artistName 字段
  const re = /"name":"((?:[^"\\]|\\.){1,120})"[^}]{0,300}?"artistName":"((?:[^"\\]|\\.){1,120})"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const title = JSON.parse(`"${m[1]}"`);
    const artist = JSON.parse(`"${m[2]}"`);
    const key = `${title}|${artist}`;
    if (seen.has(key)) continue;
    seen.add(key);
    songs.push({ title, artist, album: "", sourceId: "" });
  }
  return songs;
}

// 从分享文本里提取链接（App 分享常带一段文案 + 链接）
export function extractUrl(text) {
  const m = String(text).match(/https?:\/\/[^\s"'<>，。；、）】]+/);
  return m ? m[0] : String(text).trim();
}

// 解析短链/分享链的最终跳转地址（163cn.tv、c.y.qq.com/base、t.kugou.com 等）
async function resolveRedirect(url) {
  // Microlink 免费接口：跟随跳转并返回最终地址，自带跨域头
  try {
    const res = await fetch(`https://api.microlink.io?url=${encodeURIComponent(url)}`);
    if (res.ok) {
      const data = await res.json();
      const finalUrl = data.data?.url;
      if (finalUrl && detectPlatform(finalUrl)) return finalUrl;
    }
  } catch { /* 继续下面的代理 */ }
  // allorigins 的 /get 会返回跳转后的最终地址
  try {
    const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`);
    if (res.ok) {
      const data = await res.json();
      const finalUrl = data.status?.url;
      if (finalUrl && detectPlatform(finalUrl)) return finalUrl;
      const m = String(data.contents ?? "").match(
        /https?:\/\/(?:music\.163\.com|y\.qq\.com|www\.kugou\.com|m\.kugou\.com|music\.apple\.com)[^\s"'<>\\]+/,
      );
      if (m) return m[0].replaceAll("\\/", "/");
    }
  } catch { /* 继续下面的代理 */ }
  for (const wrap of PROXIES) {
    try {
      const res = await fetch(wrap(url), { redirect: "follow" });
      // 直接请求时 res.url 是跳转后的最终地址
      if (wrap === PROXIES[0] && res.url && detectPlatform(res.url)) return res.url;
      const html = await res.text();
      const m = html.match(/https?:\/\/(?:music\.163\.com|y\.qq\.com|www\.kugou\.com|m\.kugou\.com|music\.apple\.com)[^\s"'<>\\]+/);
      if (m) return m[0].replaceAll("\\/", "/");
      const idMatch = html.match(/playlist[^\s"'<>]{0,80}?[?&#]id=(\d+)/);
      if (idMatch && /163cn|music\.163/.test(url)) {
        return `https://music.163.com/playlist?id=${idMatch[1]}`;
      }
    } catch { /* 换下一个代理 */ }
  }
  return url;
}

export async function parseLink(input) {
  let link = extractUrl(input);
  let platform = detectPlatform(link);
  // 短链或无法识别时，先跟随跳转拿到真实歌单地址再判断
  const looksShort = /163cn\.tv|c\.y\.qq\.com\/base|t\.kugou\.com|m\.kugou\.com\/share|y\.qq\.com\/.*__=/.test(link);
  if (!platform || looksShort) {
    const resolved = await resolveRedirect(link);
    if (detectPlatform(resolved)) {
      link = resolved;
      platform = detectPlatform(link);
    }
  }
  if (platform === "netease") return parseNetease(link);
  if (platform === "qq") return parseQQ(link);
  if (platform === "kugou") return parseKugou(link);
  if (platform === "apple") return parseApple(link);
  if (platform === "spotify") {
    throw new Error("Spotify 歌单请用下方「导入到 Spotify」授权后迁移，或先导出为文件");
  }
  throw new Error("没认出这个链接，暂时只支持网易云、QQ 音乐、酷狗、Apple Music 的公开歌单分享链接");
}

// 从文本/文件内容解析歌曲列表，支持 "歌名 - 歌手"、CSV、JSON
export function parseTextContent(text, filename = "") {
  const trimmed = text.trim();
  if (filename.endsWith(".json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const data = JSON.parse(trimmed);
    const list = Array.isArray(data) ? data : data.songs;
    if (!Array.isArray(list)) throw new Error("JSON 里没找到歌曲列表");
    return {
      name: data.name ?? "导入的歌单",
      source: "文件",
      songs: list.map((s) => ({
        title: s.title ?? s.name ?? "",
        artist: s.artist ?? "",
        album: s.album ?? "",
        sourceId: s.sourceId ?? "",
      })).filter((s) => s.title),
    };
  }
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const songs = lines
    .filter((l) => !/^(title|歌名)[,，]/i.test(l))
    .map((line) => {
      if (line.includes(",")) {
        const [title, artist = "", album = ""] = line.split(",").map((x) => x.trim());
        return { title, artist, album, sourceId: "" };
      }
      const m = line.match(/^(.*?)\s*[-–—]\s*(.+)$/);
      if (m) return { title: m[1].trim(), artist: m[2].trim(), album: "", sourceId: "" };
      return { title: line, artist: "", album: "", sourceId: "" };
    })
    .filter((s) => s.title);
  if (!songs.length) throw new Error("文件里没解析出歌曲");
  return { name: filename || "导入的歌单", source: "文件", songs };
}
