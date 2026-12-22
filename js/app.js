import { parseLink, parseTextContent, detectPlatform, extractUrl } from "./parsers.js?v=14";
import {
  toText,
  splitTextChunks,
  toCsv,
  toJson,
  safeFilename,
  download,
  spotifySearchUrl,
  appleSearchUrl,
  kugouSearchUrl,
  platformSearchUrl,
} from "./exporters.js?v=14";
import {
  spotifyConfigured,
  handleSpotifyCallback,
  importToSpotify,
  consumePendingPlaylist,
} from "./spotify.js?v=14";
import { appleConfigured, importToAppleMusic } from "./apple.js?v=14";
import {
  neteaseApiConfigured,
  getSavedNeteaseCookie,
  createNeteaseQrLogin,
  checkNeteaseQrStatus,
  importToNeteaseApi,
} from "./netease.js?v=14";
import {
  PLATFORMS,
  SOURCE_IDS,
  TARGET_IDS,
  getPlatformBySourceLabel,
} from "./icons.js?v=14";
import { initThemeSwitcher } from "./theme.js?v=14";

const $ = (id) => document.getElementById(id);
let current = null;
let selectedSource = "netease";
let selectedTarget = "spotify";
let isParsing = false;
let isImporting = false;
let qrPollTimer = null;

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

function stopQrPolling() {
  if (qrPollTimer) {
    clearInterval(qrPollTimer);
    qrPollTimer = null;
  }
  $("neteaseQrBox").hidden = true;
}

function setProgress(done, total, label = "") {
  const wrap = $("importProgress");
  if (!total) {
    wrap.hidden = true;
    return;
  }
  const pct = Math.min(100, Math.round((done / total) * 100));
  wrap.hidden = false;
  $("importProgressText").textContent = label || `正在匹配 ${done}/${total}`;
  $("importProgressPct").textContent = `${pct}%`;
  $("importProgressBar").style.width = `${pct}%`;
}

function clearImportResult() {
  const box = $("spotifyResult");
  if (box) {
    box.hidden = true;
    box.innerHTML = "";
  }
  setProgress(0, 0);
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

function renderBatchCopy() {
  const wrap = $("batchCopyWrap");
  const holder = $("batchCopyButtons");
  const needsBatch =
    current &&
    ["netease", "qq", "kugou", "apple"].includes(selectedTarget) &&
    current.songs.length > 200;

  if (!needsBatch) {
    wrap.hidden = true;
    holder.innerHTML = "";
    return;
  }

  const chunks = splitTextChunks(current, 200);
  holder.innerHTML = chunks
    .map(
      (c) =>
        `<button type="button" class="batchBtn" data-batch-idx="${c.index - 1}">第 ${c.index} 批（${c.start}–${c.end} 首）</button>`,
    )
    .join("");
  holder.querySelectorAll(".batchBtn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.batchIdx);
      const chunk = chunks[idx];
      if (!chunk) return;
      try {
        await copyText(chunk.text);
        btn.classList.add("copied");
        btn.textContent = `✓ 第 ${chunk.index} 批（${chunk.start}–${chunk.end}）已复制`;
        setStatus(
          `已复制第 ${chunk.index}/${chunks.length} 批（共 ${chunk.count} 首），可粘贴到${PLATFORMS[selectedTarget].name}`,
          "ok",
        );
      } catch (err) {
        setStatus(`复制失败：${err.message}`, "error");
      }
    });
  });
  wrap.hidden = false;
}

function updateTargetCapabilityBadge(id) {
  const badge = $("targetCapabilityBadge");
  if (!badge) return;
  badge.className = "capBadge";
  if (id === "spotify") {
    if (spotifyConfigured()) {
      badge.textContent = "官方 PKCE API 已就绪";
      badge.classList.add("ready");
    } else {
      badge.textContent = "需在 js/config.js 填入 Client ID";
    }
  } else if (id === "apple") {
    if (appleConfigured()) {
      badge.textContent = "MusicKit API 已就绪";
      badge.classList.add("ready");
    } else {
      badge.textContent = "零配置复制直达 · 可选 MusicKit API";
    }
  } else if (id === "netease") {
    if (neteaseApiConfigured()) {
      badge.textContent = "一键复制直达 + 自建 API 扫码写入已就绪";
      badge.classList.add("ready");
    } else {
      badge.textContent = "零配置一键复制直达 · 可选扫码 API";
    }
  } else if (id === "qq" || id === "kugou") {
    badge.textContent = "零配置一键复制并跳转";
    badge.classList.add("ready");
  } else {
    badge.textContent = "完全离线本地导出";
    badge.classList.add("ready");
  }
}

function selectTarget(id) {
  if (!PLATFORMS[id]) return;
  selectedTarget = id;
  stopQrPolling();
  const p = PLATFORMS[id];

  $("targetGrid").querySelectorAll(".platformBtn").forEach((btn) => {
    const active = btn.dataset.platform === id;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  $("targetPanel").style.setProperty("--target-color", p.color);
  $("targetTitle").innerHTML = `${p.icon}<span>${escapeHtml(p.guideTitle)}</span>`;
  updateTargetCapabilityBadge(id);

  const isTextTarget = ["netease", "qq", "kugou"].includes(id);
  $("targetSpotifyActions").hidden = id !== "spotify";
  $("targetTextActions").hidden = !isTextTarget;
  $("targetAppleActions").hidden = id !== "apple";
  $("targetFileActions").hidden = id !== "file";

  if (isTextTarget) {
    $("oneClickLaunchBtn").textContent = p.launchLabel || `一键复制并前往${p.shortName}导入`;
    $("neteaseApiBtn").hidden = id !== "netease";
  }

  $("targetGuideList").innerHTML = p.guideSteps
    .map((step) => `<li>${escapeHtml(step)}</li>`)
    .join("");

  renderBatchCopy();
  updateFlowBadge();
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
  clearImportResult();
  stopQrPolling();

  const srcPlatform = getPlatformBySourceLabel(playlist.source);
  if (SOURCE_IDS.includes(srcPlatform.id)) {
    selectSource(srcPlatform.id);
  }
  if (selectedTarget === srcPlatform.id && srcPlatform.id !== "file") {
    selectTarget("spotify");
  } else {
    renderBatchCopy();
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
    setStatus(`歌单文本已复制（共 ${current.songs.length} 首），可前往${targetName}的「导入歌单」里粘贴`, "ok");
  } catch (err) {
    setStatus(`复制失败：${err.message}`, "error");
  }
}

async function onOneClickLaunch(targetId) {
  if (!current) return;
  const p = PLATFORMS[targetId];
  if (!p) return;
  try {
    const chunks = splitTextChunks(current, 200);
    const copyPayload = chunks.length > 1 ? chunks[0].text : toText(current);
    await copyText(copyPayload);
    if (p.launchUrl) {
      window.open(p.launchUrl, "_blank", "noopener");
    }
    if (chunks.length > 1) {
      setStatus(
        `已自动复制第 1/${chunks.length} 批（1–${chunks[0].end} 首）并打开${p.name}，粘贴完成后可点下方按钮继续复制后续批次`,
        "ok",
      );
    } else {
      setStatus(
        `已复制全部 ${current.songs.length} 首歌并打开${p.name}，在「导入外部歌单 → 文字导入」直接粘贴即可`,
        "ok",
      );
    }
  } catch (err) {
    setStatus(`一键复制失败：${err.message}`, "error");
  }
}

function renderImportResult(platformId, result) {
  const box = $("spotifyResult");
  if (!box) return;
  const p = PLATFORMS[platformId] ?? PLATFORMS.spotify;
  const linkHtml = result.url
    ? `<p>${escapeHtml(p.name)}歌单已生成：<a href="${escapeHtml(result.url)}" target="_blank" rel="noopener">在 ${escapeHtml(p.name)} 中打开 ↗</a></p>`
    : "";
  const missedHtml = result.missed?.length
    ? `<details class="missedBox"><summary>未匹配曲目（${result.missed.length} 首，点击可直达 ${escapeHtml(p.shortName)} 搜索）</summary><ul>${result.missed
        .map((s) => {
          const label = s.artist ? `${s.title} - ${s.artist}` : s.title;
          const url = platformSearchUrl(platformId, s);
          return `<li>${escapeHtml(label)}<a href="${url}" target="_blank" rel="noopener">去搜索 ↗</a></li>`;
        })
        .join("")}</ul></details>`
    : "";
  box.innerHTML = linkHtml + missedHtml;
  box.hidden = !box.innerHTML;
}

async function runApiImport(platformId, btn, runner) {
  if (!current || isImporting) return;
  const p = PLATFORMS[platformId];
  isImporting = true;
  if (btn) btn.disabled = true;
  clearImportResult();
  try {
    const result = await runner(current, (done, total, song) => {
      const msg = `正在匹配 ${done}/${total}：${song.title}`;
      setStatus(msg);
      setProgress(done, total, msg);
    });
    if (result) {
      setProgress(current.songs.length, current.songs.length, `匹配完成（成功 ${result.matched} 首）`);
      setStatus(
        result.matched
          ? `已导入 ${p.name}：成功 ${result.matched} 首，未匹配 ${result.missed.length} 首`
          : `未能匹配到任何歌曲（共 ${result.missed.length} 首未匹配），未创建空歌单`,
        result.matched ? "ok" : "warn",
      );
      renderImportResult(platformId, result);
    }
  } catch (err) {
    setProgress(0, 0);
    setStatus(`${p.name} 导入失败：${err.message}`, "error");
  } finally {
    isImporting = false;
    if (btn) btn.disabled = false;
  }
}

async function startNeteaseQrAndImport() {
  if (!current || isImporting) return;
  if (!neteaseApiConfigured()) {
    return setStatus(
      "扫码一键写入需先在 js/config.js 配置你自建的 NETEASE_API_BASE（为保护账号安全，不会将 Cookie 发往公共接口）；也可直接使用左侧「一键复制并前往网易云导入」",
      "error",
    );
  }
  if (getSavedNeteaseCookie()) {
    try {
      await runApiImport("netease", $("neteaseApiBtn"), importToNeteaseApi);
    } catch {
      /* 错误提示已由 runApiImport 处理 */
    }
    // 登录过期时 Cookie 会被清除，此时继续往下重新拉起扫码
    if (getSavedNeteaseCookie()) return;
    setStatus("网易云登录已过期，请重新扫码", "warn");
  }

  stopQrPolling();
  $("neteaseQrBox").hidden = false;
  $("neteaseQrStatus").textContent = "正在生成网易云登录二维码…";
  try {
    const { unikey, qrimg } = await createNeteaseQrLogin();
    $("neteaseQrImg").src = qrimg;
    $("neteaseQrStatus").textContent = "请打开网易云音乐 App 扫一扫登录（仅保存在当前标签页会话）";
    qrPollTimer = setInterval(async () => {
      try {
        const st = await checkNeteaseQrStatus(unikey);
        if (st.code === 800) {
          $("neteaseQrStatus").textContent = "二维码已过期，请重新点击「扫码一键写入歌单」";
          clearInterval(qrPollTimer);
          qrPollTimer = null;
        } else if (st.code === 802) {
          $("neteaseQrStatus").textContent = "已扫码，请在手机上点击确认登录…";
        } else if (st.code === 803) {
          stopQrPolling();
          setStatus("网易云扫码登录成功，正在自动匹配并创建歌单…", "ok");
          await runApiImport("netease", $("neteaseApiBtn"), importToNeteaseApi);
        }
      } catch (err) {
        $("neteaseQrStatus").textContent = `检查扫码状态失败：${err.message}`;
      }
    }, 2000);
  } catch (err) {
    stopQrPolling();
    setStatus(`生成网易云二维码失败：${err.message}`, "error");
  }
}

// 初始化浅色 / 深色 / 跟随系统主题切换
initThemeSwitcher($("themeSwitch"));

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

const dropzone = $("fileDropzone");
dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  await handleFileObject(e.dataTransfer?.files?.[0]);
});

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

$("oneClickLaunchBtn").addEventListener("click", () => onOneClickLaunch(selectedTarget));
$("appleLaunchBtn").addEventListener("click", () => onOneClickLaunch("apple"));
$("scrollToTableBtn").addEventListener("click", () => {
  $("resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
});

$("spotifyBtn").addEventListener("click", () => {
  if (!current) return;
  if (!spotifyConfigured()) {
    return setStatus("Spotify API 导入需先在 js/config.js 配置 Client ID（见 README）", "error");
  }
  runApiImport("spotify", $("spotifyBtn"), importToSpotify);
});

$("appleApiBtn").addEventListener("click", () => {
  if (!current) return;
  if (!appleConfigured()) {
    return setStatus(
      "Apple Music 官方 MusicKit 一键写入需在 js/config.js 配置 APPLE_DEVELOPER_TOKEN；也可先点「一键复制并打开 Apple Music」或去列表逐首搜索",
      "error",
    );
  }
  runApiImport("apple", $("appleApiBtn"), importToAppleMusic);
});

$("neteaseApiBtn").addEventListener("click", startNeteaseQrAndImport);
$("cancelQrBtn").addEventListener("click", () => {
  stopQrPolling();
  setStatus("已取消网易云扫码登录");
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
