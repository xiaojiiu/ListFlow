import { parseLink, parseTextContent } from "./parsers.js?v=9";
import {
  toText,
  toCsv,
  toJson,
  safeFilename,
  download,
  spotifySearchUrl,
  appleSearchUrl,
  kugouSearchUrl,
} from "./exporters.js?v=9";
import {
  spotifyConfigured,
  handleSpotifyCallback,
  importToSpotify,
  consumePendingPlaylist,
} from "./spotify.js?v=9";

const $ = (id) => document.getElementById(id);
let current = null;
let isParsing = false;
let isImporting = false;

function setStatus(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.className = `status ${kind}`.trim();
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

function clearSpotifyResult() {
  const box = $("spotifyResult");
  if (!box) return;
  box.hidden = true;
  box.innerHTML = "";
}

function render(playlist) {
  current = playlist;
  clearSpotifyResult();

  const countText =
    playlist.truncated && playlist.totalCount
      ? `已获取 ${playlist.songs.length} / ${playlist.totalCount} 首`
      : `共 ${playlist.songs.length} 首`;

  $("playlistMeta").textContent = `· ${playlist.name}（来自${playlist.source}，${countText}）`;
  $("songBody").innerHTML = playlist.songs
    .map(
      (s, i) => `<tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(s.title)}</td>
        <td>${escapeHtml(s.artist)}</td>
        <td>${escapeHtml(s.album)}</td>
        <td>
          <div class="actions">
            <a href="${spotifySearchUrl(s)}" target="_blank" rel="noopener">Spotify</a>
            <a href="${appleSearchUrl(s)}" target="_blank" rel="noopener">Apple</a>
            <a href="${kugouSearchUrl(s)}" target="_blank" rel="noopener">酷狗</a>
          </div>
        </td>
      </tr>`,
    )
    .join("");
  $("resultCard").hidden = false;
  $("exportCard").hidden = false;

  if (playlist.truncated) {
    setStatus(
      `解析完成，已获取 ${playlist.songs.length} / ${playlist.totalCount ?? "?"} 首歌（受接口或页数限制，部分曲目未能拉取）`,
      "warn",
    );
  } else {
    setStatus(`解析成功，共 ${playlist.songs.length} 首歌`, "ok");
  }
}

async function onParse() {
  if (isParsing) return;
  const link = $("linkInput").value.trim();
  if (!link) return setStatus("先粘贴一个歌单链接", "error");

  isParsing = true;
  $("parseBtn").disabled = true;
  $("demoBtn").disabled = true;
  setStatus("正在解析歌单…");
  try {
    const playlist = await parseLink(link, (msg) => setStatus(msg));
    render(playlist);
  } catch (err) {
    setStatus(`解析失败：${err.message}`, "error");
  } finally {
    isParsing = false;
    $("parseBtn").disabled = false;
    $("demoBtn").disabled = false;
  }
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* 回退到 textarea 复制 */
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("浏览器拒绝写入剪贴板，请使用「导出 TXT」");
}

function renderSpotifyResult(result) {
  const box = $("spotifyResult");
  if (!box) return;
  const linkHtml = result.url
    ? `<p>新歌单已创建：<a href="${escapeHtml(result.url)}" target="_blank" rel="noopener">在 Spotify 中打开 ↗</a></p>`
    : "";
  const missedHtml = result.missed.length
    ? `<details class="missedBox"><summary>未匹配曲目（${result.missed.length} 首，可手动添加）</summary><ul>${result.missed
        .map((s) => `<li>${escapeHtml(s.artist ? `${s.title} - ${s.artist}` : s.title)}</li>`)
        .join("")}</ul></details>`
    : "";
  box.innerHTML = linkHtml + missedHtml;
  box.hidden = !box.innerHTML;
}

$("parseBtn").addEventListener("click", onParse);
$("linkInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") onParse();
});

$("fileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  // 立即重置 value，确保再次选择同一个文件也能触发 change 事件
  e.target.value = "";
  if (!file) return;
  try {
    render(parseTextContent(await file.text(), file.name));
  } catch (err) {
    setStatus(`文件解析失败：${err.message}`, "error");
  }
});

$("demoBtn").addEventListener("click", () => {
  if (isParsing) return;
  $("linkInput").value = "https://music.163.com/playlist?id=3778678";
  onParse();
});

document.querySelectorAll("[data-export]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!current) return;
    const kind = btn.dataset.export;
    if (kind === "txt") download(safeFilename(current.name, "txt"), toText(current));
    if (kind === "csv") {
      download(safeFilename(current.name, "csv"), toCsv(current), "text/csv;charset=utf-8");
    }
    if (kind === "json") {
      download(safeFilename(current.name, "json"), toJson(current), "application/json;charset=utf-8");
    }
  });
});

$("copyBtn").addEventListener("click", async () => {
  if (!current) return;
  try {
    await copyText(toText(current));
    setStatus("歌单文本已复制，可粘贴到网易云 / QQ 音乐 / 酷狗的导入歌单里", "ok");
  } catch (err) {
    setStatus(`复制失败：${err.message}`, "error");
  }
});

$("spotifyBtn").addEventListener("click", async () => {
  if (!current || isImporting) return;
  if (!spotifyConfigured()) {
    return setStatus("Spotify 导入还没配置 Client ID，见 README 的配置说明", "error");
  }
  isImporting = true;
  $("spotifyBtn").disabled = true;
  clearSpotifyResult();
  try {
    const result = await importToSpotify(current, (done, total, song) =>
      setStatus(`正在匹配 ${done}/${total}：${song.title}`),
    );
    if (result) {
      setStatus(
        result.matched
          ? `已导入 Spotify：成功 ${result.matched} 首，未匹配 ${result.missed.length} 首`
          : `未能匹配到任何歌曲（共 ${result.missed.length} 首未匹配），未创建空歌单`,
        result.matched ? "ok" : "warn",
      );
      renderSpotifyResult(result);
    }
  } catch (err) {
    setStatus(`Spotify 导入失败：${err.message}`, "error");
  } finally {
    isImporting = false;
    $("spotifyBtn").disabled = false;
  }
});

handleSpotifyCallback()
  .then((done) => {
    if (!done) return;
    const pending = consumePendingPlaylist();
    if (pending?.songs?.length) {
      render(pending);
      setStatus("Spotify 授权成功，已恢复之前的歌单，点「导入到 Spotify」即可开始迁移", "ok");
    } else {
      setStatus("Spotify 授权成功，导入歌单后点「导入到 Spotify」即可开始迁移", "ok");
    }
  })
  .catch((err) => setStatus(err.message, "error"));
