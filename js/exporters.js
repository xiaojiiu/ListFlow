// 歌单导出：TXT / CSV / JSON / 纯文本复制

export function toText(playlist) {
  return playlist.songs
    .map((s) => (s.artist ? `${s.title} - ${s.artist}` : s.title))
    .join("\n");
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
