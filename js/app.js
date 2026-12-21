import { parseLink, parseTextContent } from "./parsers.js?v=4";
import { toText, toCsv, toJson, download, spotifySearchUrl, appleSearchUrl } from "./exporters.js?v=4";
import { spotifyConfigured, handleSpotifyCallback, importToSpotify } from "./spotify.js?v=4";

const $ = (id) => document.getElementById(id);
let current = null;

function setStatus(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.className = `status ${kind}`;
}

function render(playlist) {
  current = playlist;
  $("playlistMeta").textContent =
    `· ${playlist.name}（来自${playlist.source}，共 ${playlist.songs.length} 首）`;
  $("songBody").innerHTML = playlist.songs
    .map(
      (s, i) => `<tr>
        <td>${i + 1}</td><td>${escapeHtml(s.title)}</td>
        <td>${escapeHtml(s.artist)}</td><td>${escapeHtml(s.album)}</td>
        <td><a href="${spotifySearchUrl(s)}" target="_blank" rel="noopener">Spotify</a>
            <a href="${appleSearchUrl(s)}" target="_blank" rel="noopener">Apple</a></td>
      </tr>`,
    )
    .join("");
  $("resultCard").hidden = false;
  $("exportCard").hidden = false;
  setStatus(`解析成功，共 ${playlist.songs.length} 首歌`, "ok");
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

async function onParse() {
  const link = $("linkInput").value.trim();
  if (!link) return setStatus("先粘贴一个歌单链接", "error");
  $("parseBtn").disabled = true;
  setStatus("正在解析歌单…");
  try {
    render(await parseLink(link));
  } catch (err) {
    setStatus(`解析失败：${err.message}。请确认是公开歌单链接`, "error");
  } finally {
    $("parseBtn").disabled = false;
  }
}

$("parseBtn").addEventListener("click", onParse);
$("linkInput").addEventListener("keydown", (e) => e.key === "Enter" && onParse());

$("fileInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    render(parseTextContent(await file.text(), file.name));
  } catch (err) {
    setStatus(`文件解析失败：${err.message}`, "error");
  }
});

$("demoBtn").addEventListener("click", () => {
  $("linkInput").value = "https://music.163.com/playlist?id=3778678";
  onParse();
});

document.querySelectorAll("[data-export]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!current) return;
    const kind = btn.dataset.export;
    const name = current.name.replace(/[\\/:*?"<>|]/g, "_");
    if (kind === "txt") download(`${name}.txt`, toText(current));
    if (kind === "csv") download(`${name}.csv`, toCsv(current), "text/csv;charset=utf-8");
    if (kind === "json") download(`${name}.json`, toJson(current), "application/json");
  });
});

$("copyBtn").addEventListener("click", async () => {
  if (!current) return;
  await navigator.clipboard.writeText(toText(current));
  setStatus("歌单文本已复制，可粘贴到网易云 / QQ 音乐的导入歌单里", "ok");
});

$("spotifyBtn").addEventListener("click", async () => {
  if (!current) return;
  if (!spotifyConfigured()) {
    return setStatus("Spotify 导入还没配置 Client ID，见 README 的配置说明", "error");
  }
  try {
    const result = await importToSpotify(current, (done, total, song) =>
      setStatus(`正在匹配 ${done}/${total}：${song.title}`));
    if (result) {
      setStatus(
        `已导入 Spotify：成功 ${result.matched} 首，未匹配 ${result.missed.length} 首`,
        "ok",
      );
    }
  } catch (err) {
    setStatus(`Spotify 导入失败：${err.message}`, "error");
  }
});

handleSpotifyCallback()
  .then((done) => done && setStatus("Spotify 授权成功，重新导入歌单后点「导入到 Spotify」", "ok"))
  .catch((err) => setStatus(err.message, "error"));
