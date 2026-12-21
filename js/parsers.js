// 歌单链接识别与各平台公开歌单解析
// 统一歌曲结构: { title, artist, album, sourceId }

const PROXIES = [
  (url) => url,
  (url) => `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
];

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

export async function parseNetease(link) {
  const id = extractId(link, [/[?&#]id=(\d+)/, /playlist\/(\d+)/]);
  if (!id) throw new Error("没能从链接里找到网易云歌单 ID");
  const data = await fetchJson(`https://music.163.com/api/playlist/detail?id=${id}`);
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
  const id = extractId(link, [/playlist\/(\d+)/, /[?&#]id=(\d+)/, /disstid=(\d+)/]);
  if (!id) throw new Error("没能从链接里找到 QQ 音乐歌单 ID");
  const api =
    "https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg" +
    `?type=1&json=1&utf8=1&onlysong=0&disstid=${id}&format=json&g_tk=5381` +
    "&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0";
  const data = await fetchJson(api);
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

export async function parseLink(link) {
  const platform = detectPlatform(link);
  if (platform === "netease") return parseNetease(link);
  if (platform === "qq") return parseQQ(link);
  if (platform === "spotify") {
    throw new Error("Spotify 歌单请用下方「导入到 Spotify」授权后迁移，或先导出为文件");
  }
  throw new Error("暂时只支持网易云音乐和 QQ 音乐的公开歌单链接");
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
