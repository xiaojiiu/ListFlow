// 歌单导出：TXT / CSV / JSON / 纯文本复制

export function toText(playlist) {
  return playlist.songs
    .map((s) => (s.artist ? `${s.title} - ${s.artist}` : s.title))
    .join("\n");
}

export function toCsv(playlist) {
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = [["title", "artist", "album"].join(",")];
  for (const s of playlist.songs) rows.push([esc(s.title), esc(s.artist), esc(s.album)].join(","));
  return rows.join("\n");
}

export function toJson(playlist) {
  return JSON.stringify(
    { name: playlist.name, source: playlist.source, exportedBy: "PlaylistPort", songs: playlist.songs },
    null,
    2,
  );
}

export function download(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
