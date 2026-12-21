import { parseLink, parseTextContent, detectPlatform, extractUrl } from "./parsers.js?v=10";
import {
  toText,
  toCsv,
  toJson,
  safeFilename,
  download,
  spotifySearchUrl,
  appleSearchUrl,
  kugouSearchUrl,
} from "./exporters.js?v=10";
import {
  spotifyConfigured,
  handleSpotifyCallback,
  importToSpotify,
  consumePendingPlaylist,
} from "./spotify.js?v=10";
import {
  PLATFORMS,
  SOURCE_IDS,
  TARGET_IDS,
  getPlatformBySourceLabel,
} from "./icons.js?v=10";

const $ = (id) => document.getElementById(id);
let current = null;
let selectedSource = "netease";
let selectedTarget = "spotify";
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

function renderPlatformButtons(container, ids, role, activeId, onSelect) {
  container.innerHTML = ids
    .map((id) => {
      const p = PLATFORMS[id];
      const tag = role === "source" ? p.sourceTag : p.targetTag;
      const isActive = id === activeId;
      return `<button
        type="button"
        class="platformBtn${isActive ? " active" : ""}"
        data-platform="${id}"
        style="--p-color:${p.color}"
        role="radio"
        aria-checked="${isActive}"
      >
        <span class="pIcon">${p.icon}</span>
        <span class="pText">
          <span class="pName">${escapeHtml(p.name)}</span>
          <span class="pTag">${escapeHtml(tag)}</span>
        </span>
      </button>`;
    })
    .join("");

  container.querySelectorAll(".platformBtn").forEach((btn) => {
    btn.addEventListener("click", () => onSelect(btn.dataset.platform));
  });
}

function selectSource(id) {
  if (!PLATFORMS[id]) return;
  selectedSource = id;
  const p = PLATFORMS[id];
  document.documentElement.style.setProperty("--active-color", p.color);

  $("sourceGrid").querySelectorAll(".platformBtn").forEach((btn) => {
    const active = btn.dataset.platform === id;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  const isFile = id === "file";
  $("linkModePanel").hidden = isFile;
  $("fileModePanel").hidden = !isFile;

  if (!isFile) {
    $("linkInput").placeholder = p.placeholder || "粘贴歌单分享链接或整段分享文案…";
    if (p.demoUrl) {
      $("demoBtn").hidden = false;
      $("demoBtn").textContent = p.demoLabel || "试试示例歌单";
    } else {
      $("demoBtn").hidden = true;
    }
    $("sourceHelper").textContent = `当前来源：${p.name}（粘贴其他平台链接会自动识别切换）`;
  }
}

function updateFlowBadge() {
  if (!current) return;
  const src = getPlatformBySourceLabel(current.source);
  const dst = PLATFORMS[selectedTarget] ?? PLATFORMS.spotify;
  $("flowBadge").innerHTML = `
    <span class="flowItem">${src.icon}<span>${escapeHtml(src.shortName)}</span></span>
    <span class="flowArrow" aria-hidden="true">→</span>
    <span class="flowItem">${dst.icon}<span>${escapeHtml(dst.shortName)}</span></span>
  `;
}

function selectTarget(id) {
  if (!PLATFORMS[id]) return;
  selectedTarget = id;
  const p = PLATFORMS[id];

  $("targetGrid").querySelectorAll(".platformBtn").forEach((btn) => {
    const active = btn.dataset.platform === id;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  $("targetPanel").style.setProperty("--target-color", p.color);
  $("targetTitle").innerHTML = `${p.icon}<span>${escapeHtml(p.guideTitle)}</span>`;

  $("targetSpotifyActions").hidden = id !== "spotify";
  $("targetTextActions").hidden = !["netease", "qq", "kugou"].includes(id);
  $("targetAppleActions").hidden = id !== "apple";
  $("targetFileActions").hidden = id !== "file";

  if (["netease", "qq", "kugou"].includes(id)) {
    $("copyBtn").textContent = `复制歌单文本（粘贴导入${p.shortName}）`;
  }

  $("targetGuideList").innerHTML = p.guideSteps
    .map((step) => `<li>${escapeHtml(step)}</li>`)
    .join("");

  updateFlowBadge();
}

function clearSpotifyResult() {
  const box = $("spotifyResult");
  if (!box) return;
  box.hidden = true;
  box.innerHTML = "";
}

function renderSongRows(songs) {
  $("songBody").innerHTML = songs
    .map(
      (s, i) => `<tr>
        <td>${s._index ?? i + 1}</td>
        <td>${escapeHtml(s.title)}</td>
        <td>${escapeHtml(s.artist)}</td>
        <td>${escapeHtml(s.album)}</td>
        <td>
          <div class="actions">
            <a class="miniLink" href="${spotifySearchUrl(s)}" target="_blank" rel="noopener">${PLATFORMS.spotify.icon}<span>Spotify</span></a>
            <a class="miniLink" href="${appleSearchUrl(s)}" target="_blank" rel="noopener">${PLATFORMS.apple.icon}<span>Apple</span></a>
            <a class="miniLink" href="${kugouSearchUrl(s)}" target="_blank" rel="noopener">${PLATFORMS.kugou.icon}<span>酷狗</span></a>
          </div>
        </td>
      </tr>`,
    )
    .join("");
}

function render(playlist) {
  current = playlist;
  clearSpotifyResult();

  const srcPlatform = getPlatformBySourceLabel(playlist.source);
  if (SOURCE_IDS.includes(srcPlatform.id)) {
    selectSource(srcPlatform.id);
  }
  // 如果当前目标与来源相同，自动切换到一个更合理的目标平台
  if (selectedTarget === srcPlatform.id && srcPlatform.id !== "file") {
    selectTarget("spotify");
  } else {
    updateFlowBadge();
  }

  const countText =
    playlist.truncated && playlist.totalCount
      ? `已获取 ${playlist.songs.length} / ${playlist.totalCount} 首`
      : `共 ${playlist.songs.length} 首`;

  const pill = $("sourcePill");
  pill.innerHTML = `${srcPlatform.icon}<span>${escapeHtml(playlist.source)}</span>`;
  pill.hidden = false;

  $("playlistMeta").textContent = `${playlist.name}（${countText}）`;
  $("filterInput").value = "";
  renderSongRows(playlist.songs.map((s, idx) => ({ ...s, _index: idx + 1 })));

  $("resultCard").hidden = false;
  $("exportCard").hidden = false;

  if (playlist.truncated) {
    setStatus(
      `解析完成，已获取 ${playlist.songs.length} / ${playlist.totalCount ?? "?"} 首歌（受接口或页数限制，部分曲目未能拉取）`,
      "warn",
    );
  } else {
    setStatus(`解析成功，共 ${playlist.songs.length} 首歌，请在下方选择要导入的目标平台`, "ok");
  }
}

async function onParse() {
  if (isParsing) return;
  const link = $("linkInput").value.trim();
  if (!link) return setStatus("先粘贴一个歌单链接", "error");

  // 自动识别用户粘贴的平台并高亮对应来源卡片
  const detected = detectPlatform(extractUrl(link));
  if (detected && SOURCE_IDS.includes(detected)) {
    selectSource(detected);
  }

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

async function handleFileObject(file) {
  if (!file) return;
  try {
    render(parseTextContent(await file.text(), file.name));
  } catch (err) {
    setStatus(`文件解析失败：${err.message}`, "error");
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
  if (!ok) throw new Error("浏览器拒绝写入剪贴板，请使用「下载 TXT」");
}

async function onCopyClick() {
  if (!current) return;
  try {
    await copyText(toText(current));
    const targetName = PLATFORMS[selectedTarget]?.name ?? "目标音乐 App";
    setStatus(`歌单文本已复制，可前往${targetName}的「导入歌单」里粘贴`, "ok");
  } catch (err) {
    setStatus(`复制失败：${err.message}`, "error");
  }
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

// 初始化来源/目标平台选择器
renderPlatformButtons($("sourceGrid"), SOURCE_IDS, "source", selectedSource, selectSource);
renderPlatformButtons($("targetGrid"), TARGET_IDS, "target", selectedTarget, selectTarget);
selectSource(selectedSource);
selectTarget(selectedTarget);

// 输入链接时实时自动识别来源平台
$("linkInput").addEventListener("input", () => {
  const detected = detectPlatform(extractUrl($("linkInput").value));
  if (detected && SOURCE_IDS.includes(detected) && detected !== selectedSource) {
    selectSource(detected);
  }
});

$("parseBtn").addEventListener("click", onParse);
$("linkInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") onParse();
});

$("demoBtn").addEventListener("click", () => {
  if (isParsing) return;
  const demoUrl = PLATFORMS[selectedSource]?.demoUrl || PLATFORMS.netease.demoUrl;
  $("linkInput").value = demoUrl;
  onParse();
});

$("fileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  await handleFileObject(file);
});

// 支持拖拽文件上传
const dropzone = $("fileDropzone");
dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  const file = e.dataTransfer?.files?.[0];
  await handleFileObject(file);
});

// 歌单内即时搜索过滤
$("filterInput").addEventListener("input", (e) => {
  if (!current) return;
  const kw = e.target.value.trim().toLowerCase();
  const indexed = current.songs.map((s, idx) => ({ ...s, _index: idx + 1 }));
  const filtered = kw
    ? indexed.filter(
        (s) =>
          s.title.toLowerCase().includes(kw) ||
          s.artist.toLowerCase().includes(kw) ||
          s.album.toLowerCase().includes(kw),
      )
    : indexed;
  renderSongRows(filtered);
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

$("copyBtn").addEventListener("click", onCopyClick);
document.querySelectorAll(".copyActionBtn").forEach((btn) => {
  btn.addEventListener("click", onCopyClick);
});

$("scrollToTableBtn").addEventListener("click", () => {
  $("resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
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
      selectTarget("spotify");
      setStatus("Spotify 授权成功，已恢复之前的歌单，点「一键导入到 Spotify」即可开始迁移", "ok");
    } else {
      setStatus("Spotify 授权成功，导入歌单后选择 Spotify 即可开始迁移", "ok");
    }
  })
  .catch((err) => setStatus(err.message, "error"));
