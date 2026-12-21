// Apple Music 官方 MusicKit JS v3 一键导入模块
// 需在 js/config.js 中配置 APPLE_DEVELOPER_TOKEN（由 Apple Developer Program 签发）
import { APPLE_DEVELOPER_TOKEN } from "./config.js?v=11";

const MUSICKIT_CDN = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";
let sdkPromise = null;

export function appleConfigured() {
  return Boolean(String(APPLE_DEVELOPER_TOKEN || "").trim());
}

export function buildAppleSearchTerms(song) {
  const title = String(song.title ?? "").trim();
  const rawArtist = String(song.artist ?? "").trim();
  const primaryArtist = rawArtist.split(/\s*[/、,&]\s*/)[0]?.trim() ?? "";
  const terms = [];
  if (title && primaryArtist) terms.push(`${title} ${primaryArtist}`);
  if (title && (!primaryArtist || terms[0] !== title)) terms.push(title);
  return terms;
}

export function buildApplePlaylistPayload(playlist, trackIds) {
  return {
    attributes: {
      name: playlist.name || "PlaylistPort 歌单",
      description: `由 PlaylistPort 从${playlist.source || "外部平台"}迁移`,
    },
    relationships: {
      tracks: {
        data: trackIds.map((id) => ({ id: String(id), type: "songs" })),
      },
    },
  };
}

function loadMusicKitSdk() {
  if (globalThis.MusicKit) return Promise.resolve(globalThis.MusicKit);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = MUSICKIT_CDN;
    script.async = true;
    script.onload = () => {
      if (globalThis.MusicKit) resolve(globalThis.MusicKit);
      else reject(new Error("MusicKit SDK 加载异常"));
    };
    script.onerror = () => reject(new Error("无法加载 Apple MusicKit JS SDK，请检查网络连接"));
    document.head.appendChild(script);
  });
  return sdkPromise;
}

async function getMusicInstance() {
  const MusicKit = await loadMusicKitSdk();
  const existing = MusicKit.getInstance?.();
  if (existing) return existing;
  return MusicKit.configure({
    developerToken: APPLE_DEVELOPER_TOKEN.trim(),
    app: { name: "PlaylistPort", build: "1.0.0" },
  });
}

async function appleApi(path, userToken, options = {}, retries = 2) {
  const headers = {
    Authorization: `Bearer ${APPLE_DEVELOPER_TOKEN.trim()}`,
    "Music-User-Token": userToken,
  };
  if (options.body) headers["Content-Type"] = "application/json";

  const res = await fetch(`https://api.music.apple.com/v1${path}`, { ...options, headers });
  if (res.status === 429 && retries > 0) {
    const wait = Math.min(Number(res.headers.get("Retry-After")) || 2, 10);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return appleApi(path, userToken, options, retries - 1);
  }
  if (!res.ok) throw new Error(`Apple Music API 错误 ${res.status}`);
  return res.json();
}

export async function importToAppleMusic(playlist, onProgress) {
  if (!appleConfigured()) {
    throw new Error("未配置 APPLE_DEVELOPER_TOKEN，请先在 js/config.js 中填入 MusicKit Developer Token");
  }

  const music = await getMusicInstance();
  const userToken = music.isAuthorized ? music.musicUserToken : await music.authorize();
  if (!userToken) throw new Error("Apple Music 授权被取消或未获取到用户令牌");

  const storefront = music.storefrontId || "cn";
  const matchedIds = [];
  const missed = [];

  for (const [i, song] of playlist.songs.entries()) {
    onProgress?.(i + 1, playlist.songs.length, song);
    let foundId = null;
    for (const term of buildAppleSearchTerms(song)) {
      const data = await appleApi(
        `/catalog/${encodeURIComponent(storefront)}/search?types=songs&limit=1&term=${encodeURIComponent(term)}`,
        userToken,
      );
      const hit = data?.results?.songs?.data?.[0];
      if (hit?.id) {
        foundId = hit.id;
        break;
      }
    }
    if (foundId) matchedIds.push(foundId);
    else missed.push(song);
  }

  if (!matchedIds.length) {
    return { matched: 0, missed, url: "" };
  }

  // 创建资料库歌单（单次最多带入前 100 首，超出部分再分批追加）
  const firstBatch = matchedIds.slice(0, 100);
  const created = await appleApi("/me/library/playlists", userToken, {
    method: "POST",
    body: JSON.stringify(buildApplePlaylistPayload(playlist, firstBatch)),
  });
  const playlistId = created?.data?.[0]?.id;

  if (playlistId && matchedIds.length > 100) {
    for (let i = 100; i < matchedIds.length; i += 100) {
      const batch = matchedIds.slice(i, i + 100).map((id) => ({ id: String(id), type: "songs" }));
      await appleApi(`/me/library/playlists/${encodeURIComponent(playlistId)}/tracks`, userToken, {
        method: "POST",
        body: JSON.stringify({ data: batch }),
      });
    }
  }

  return {
    matched: matchedIds.length,
    missed,
    url: "https://music.apple.com/library/playlists",
  };
}
