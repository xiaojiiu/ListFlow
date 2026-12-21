// 歌单导出：TXT / CSV / JSON / 分批文本 / 各平台搜索链接

export function toText(playlist) {
  return playlist.songs
    .map((s) => (s.artist ? `${s.title} - ${s.artist}` : s.title))
    .join("\n");
}

// 按指定条数切分纯文本（防止网易云 / QQ 音乐 / 酷狗文字导入单次粘贴超限）
export function splitTextChunks(playlist, chunkSize = 200) {
  const songs = playlist?.songs ?? [];
  const chunks = [];
  for (let i = 0; i < songs.length; i += chunkSize) {
    const slice = songs.slice(i, i + chunkSize);
    chunks.push({
      index: chunks.length + 1,
      start: i + 1,
      end: i + slice.length,
      count: slice.length,
      text: slice.map((s) => (s.artist ? `${s.title} - ${s.artist}` : s.title)).join("\n"),
    });
  }
  return chunks;
}

// 导出符合 RFC 4180 的 UTF-8 CSV（默认带 BOM，避免 Windows Excel 打开中文乱码）
export function toCsv(playlist, { bom = true } = {}) {
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = [["title", "artist", "album"].join(",")];
  for (const s of playlist.songs) {
    rows.push([esc(s.title), esc(s.artist), esc(s.album)].join(","));
  }
  return (bom ? "\uFEFF" : "") + rows.join("\r\n");
}

export function toJson(playlist) {
  return JSON.stringify(
    {
      name: playlist.name,
      source: playlist.source,
      exportedBy: "PlaylistPort",
      songs: playlist.songs,
    },
    null,
    2,
  );
}

// 生成安全的下载文件名，自动剥离原有扩展名避免出现 foo.txt.csv
export function safeFilename(name, ext) {
  const base = String(name ?? "")
    .replace(/\.(txt|csv|json)$/i, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim();
  return `${base || "playlist"}.${ext}`;
}

export function download(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function spotifySearchUrl(song) {
  const q = encodeURIComponent(`${song.title} ${song.artist}`.trim());
  return `https://open.spotify.com/search/${q}`;
}

export function appleSearchUrl(song) {
  const q = encodeURIComponent(`${song.title} ${song.artist}`.trim());
  return `https://music.apple.com/cn/search?term=${q}`;
}

export function kugouSearchUrl(song) {
  const q = encodeURIComponent(`${song.title} ${song.artist}`.trim());
  return `https://www.kugou.com/yy/html/search.html#searchType=song&searchKeyWord=${q}`;
}

export function neteaseSearchUrl(song) {
  const q = encodeURIComponent(`${song.title} ${song.artist}`.trim());
  return `https://music.163.com/#/search/m/?s=${q}&type=1`;
}

export function qqSearchUrl(song) {
  const q = encodeURIComponent(`${song.title} ${song.artist}`.trim());
  return `https://y.qq.com/n/ryqq/search?w=${q}&t=song`;
}

export function platformSearchUrl(platformId, song) {
  if (platformId === "spotify") return spotifySearchUrl(song);
  if (platformId === "apple") return appleSearchUrl(song);
  if (platformId === "netease") return neteaseSearchUrl(song);
  if (platformId === "qq") return qqSearchUrl(song);
  if (platformId === "kugou") return kugouSearchUrl(song);
  return spotifySearchUrl(song);
}
