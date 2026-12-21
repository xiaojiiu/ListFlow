// 网易云音乐扫码一键写入模块（需在 js/config.js 配置自建 NETEASE_API_BASE）
// 出于账号安全考虑，绝不向公共第三方 Vercel 实例发送用户的登录 Cookie。
import { NETEASE_API_BASE } from "./config.js?v=11";

const COOKIE_KEY = "playlistport_netease_cookie";

export function neteaseApiConfigured() {
  return Boolean(getApiBase());
}

export function getApiBase() {
  return String(NETEASE_API_BASE || "").trim().replace(/\/+$/, "");
}

export function getSavedNeteaseCookie() {
  try {
    return sessionStorage.getItem(COOKIE_KEY) || "";
  } catch {
    return "";
  }
}

export function saveNeteaseCookie(cookie) {
  try {
    if (cookie) sessionStorage.setItem(COOKIE_KEY, cookie);
    else sessionStorage.removeItem(COOKIE_KEY);
  } catch {
    /* 忽略存储受限 */
  }
}

export function buildNeteaseSearchKeyword(song) {
  const title = String(song.title ?? "").trim();
  const primaryArtist = String(song.artist ?? "")
    .trim()
    .split(/\s*[/、,&]\s*/)[0]
    ?.trim();
  return primaryArtist ? `${title} ${primaryArtist}` : title;
}

async function neRequest(path, params = {}, fetchImpl = fetch) {
  const base = getApiBase();
  if (!base) throw new Error("未配置自建 NETEASE_API_BASE");
  const qs = new URLSearchParams({ ...params, timestamp: String(Date.now()) });
  const res = await fetchImpl(`${base}${path}?${qs.toString()}`);
  if (!res.ok) throw new Error(`网易云接口错误 HTTP ${res.status}`);
  return res.json();
}

export async function createNeteaseQrLogin(fetchImpl = fetch) {
  const keyRes = await neRequest("/login/qr/key", {}, fetchImpl);
  const unikey = keyRes?.data?.unikey;
  if (!unikey) throw new Error("无法获取网易云登录二维码 Key");
  const qrRes = await neRequest("/login/qr/create", { key: unikey, qrimg: "true" }, fetchImpl);
  const qrimg = qrRes?.data?.qrimg;
  const qrurl = qrRes?.data?.qrurl;
  if (!qrimg) throw new Error("无法生成网易云登录二维码");
  return { unikey, qrimg, qrurl };
}

export async function checkNeteaseQrStatus(unikey, fetchImpl = fetch) {
  const data = await neRequest("/login/qr/check", { key: unikey }, fetchImpl);
  if (data?.code === 803 && data?.cookie) {
    saveNeteaseCookie(data.cookie);
  }
  return {
    code: data?.code ?? 0,
    message: data?.message ?? "",
    cookie: data?.cookie ?? "",
  };
}

export async function importToNeteaseApi(playlist, onProgress, fetchImpl = fetch) {
  const cookie = getSavedNeteaseCookie();
  if (!cookie) throw new Error("NEED_QR_LOGIN");

  const matchedIds = [];
  const missed = [];

  for (const [i, song] of playlist.songs.entries()) {
    onProgress?.(i + 1, playlist.songs.length, song);
    // 如果来源本身就是网易云且带有效数字 ID，直接复用无需搜索
    if (playlist.source === "网易云音乐" && /^\d+$/.test(String(song.sourceId || ""))) {
      matchedIds.push(String(song.sourceId));
      continue;
    }
    const keywords = buildNeteaseSearchKeyword(song);
    if (!keywords) {
      missed.push(song);
      continue;
    }
    const found = await neRequest("/cloudsearch", { keywords, limit: "1", type: "1" }, fetchImpl);
    const hit = found?.result?.songs?.[0];
    if (hit?.id) matchedIds.push(String(hit.id));
    else missed.push(song);
  }

  if (!matchedIds.length) {
    return { matched: 0, missed, url: "" };
  }

  const created = await neRequest(
    "/playlist/create",
    { name: playlist.name || "PlaylistPort 歌单", privacy: "10", cookie },
    fetchImpl,
  );
  if (created?.code === 301 || created?.code === 302) {
    saveNeteaseCookie("");
    throw new Error("NEED_QR_LOGIN");
  }
  const pid = created?.id ?? created?.playlist?.id;
  if (!pid) throw new Error(created?.message || "创建网易云歌单失败");

  // 分批写入（每次最多 100 首），避免 URL 参数过长
  for (let i = 0; i < matchedIds.length; i += 100) {
    const batch = matchedIds.slice(i, i + 100).join(",");
    const addRes = await neRequest(
      "/playlist/tracks",
      { op: "add", pid: String(pid), tracks: batch, cookie },
      fetchImpl,
    );
    if (addRes?.body?.code === 301 || addRes?.code === 301) {
      saveNeteaseCookie("");
      throw new Error("NEED_QR_LOGIN");
    }
  }

  return {
    matched: matchedIds.length,
    missed,
    url: `https://music.163.com/#/playlist?id=${pid}`,
  };
}
