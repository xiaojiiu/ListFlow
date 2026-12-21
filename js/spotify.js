// Spotify 官方 API 导入（Authorization Code + PKCE，纯前端无需后端）
import { SPOTIFY_CLIENT_ID } from "./config.js?v=10";

const SCOPES = "playlist-modify-public playlist-modify-private";
const TOKEN_KEY = "playlistport_spotify_token_v2";
const VERIFIER_KEY = "playlistport_verifier";
const STATE_KEY = "playlistport_oauth_state";
const PENDING_PLAYLIST_KEY = "playlistport_pending_playlist";

function base64Url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function sha256(text) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("当前页面非安全上下文（需 HTTPS 或 localhost），无法执行 Spotify PKCE 加密授权");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return base64Url(new Uint8Array(digest));
}

export function spotifyConfigured() {
  return Boolean(SPOTIFY_CLIENT_ID);
}

export function savePendingPlaylist(playlist) {
  try {
    sessionStorage.setItem(PENDING_PLAYLIST_KEY, JSON.stringify(playlist));
  } catch {
    /* 超出 sessionStorage 容量时忽略 */
  }
}

export function consumePendingPlaylist() {
  try {
    const raw = sessionStorage.getItem(PENDING_PLAYLIST_KEY);
    sessionStorage.removeItem(PENDING_PLAYLIST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function getValidToken() {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { token, expiresAt } = JSON.parse(raw);
    if (!token || (expiresAt && Date.now() >= expiresAt - 30000)) {
      sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }
    return token;
  } catch {
    sessionStorage.removeItem(TOKEN_KEY);
    return null;
  }
}

function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function spotifyLogin(playlist = null) {
  if (playlist) savePendingPlaylist(playlist);
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
  const state = base64Url(crypto.getRandomValues(new Uint8Array(24)));
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: location.origin + location.pathname,
    scope: SCOPES,
    state,
    code_challenge_method: "S256",
    code_challenge: await sha256(verifier),
  });
  location.href = `https://accounts.spotify.com/authorize?${params}`;
}

export async function handleSpotifyCallback() {
  const params = new URLSearchParams(location.search);
  const error = params.get("error");
  if (error) {
    history.replaceState(null, "", location.pathname);
    throw new Error(`Spotify 授权未完成：${error}`);
  }
  const code = params.get("code");
  if (!code) return false;

  const returnedState = params.get("state");
  const expectedState = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  if (!expectedState || returnedState !== expectedState) {
    history.replaceState(null, "", location.pathname);
    throw new Error("Spotify 授权校验失败（state 不匹配），请重试");
  }

  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      grant_type: "authorization_code",
      code,
      redirect_uri: location.origin + location.pathname,
      code_verifier: verifier ?? "",
    }),
  });
  history.replaceState(null, "", location.pathname);
  if (!res.ok) throw new Error(`Spotify 授权失败（HTTP ${res.status}）`);
  const data = await res.json();
  const expiresIn = Number(data.expires_in) || 3600;
  sessionStorage.setItem(
    TOKEN_KEY,
    JSON.stringify({ token: data.access_token, expiresAt: Date.now() + expiresIn * 1000 }),
  );
  return true;
}

async function api(path, options = {}, retries = 3) {
  const token = getValidToken();
  if (!token) throw new Error("AUTH_EXPIRED");
  const headers = { Authorization: `Bearer ${token}` };
  // 仅在带请求体时附带 Content-Type，避免 GET 请求触发不必要的 CORS 预检
  if (options.body) headers["Content-Type"] = "application/json";

  const res = await fetch(`https://api.spotify.com/v1${path}`, { ...options, headers });
  if (res.status === 401) {
    clearToken();
    throw new Error("AUTH_EXPIRED");
  }
  if (res.status === 429 && retries > 0) {
    const retryAfter = Math.min(Number(res.headers.get("Retry-After")) || 2, 10);
    await new Promise((r) => setTimeout(r, retryAfter * 1000));
    return api(path, options, retries - 1);
  }
  if (!res.ok) throw new Error(`Spotify API 错误 ${res.status}`);
  return res.json();
}

export function buildSpotifyQueries(song) {
  const title = String(song.title ?? "").trim();
  const rawArtist = String(song.artist ?? "").trim();
  const primaryArtist = rawArtist.split(/\s*[/、,&]\s*/)[0]?.trim() ?? "";
  const queries = [];
  if (title && primaryArtist) {
    queries.push(`track:${title} artist:${primaryArtist}`);
    queries.push(`${title} ${primaryArtist}`);
  } else if (title) {
    queries.push(title);
  }
  return queries;
}

async function searchTrack(song) {
  for (const q of buildSpotifyQueries(song)) {
    const found = await api(`/search?q=${encodeURIComponent(q)}&type=track&limit=1`);
    const track = found.tracks?.items?.[0];
    if (track?.uri) return track.uri;
  }
  return null;
}

// 先逐首搜索匹配，再创建歌单并分批写入，避免失败时留下空歌单
export async function importToSpotify(playlist, onProgress) {
  if (!getValidToken()) {
    await spotifyLogin(playlist);
    return null;
  }

  try {
    const me = await api("/me");
    const uris = [];
    const missed = [];

    for (const [i, song] of playlist.songs.entries()) {
      onProgress?.(i + 1, playlist.songs.length, song);
      const uri = await searchTrack(song);
      if (uri) uris.push(uri);
      else missed.push(song);
    }

    if (!uris.length) {
      return { matched: 0, missed, url: "" };
    }

    const created = await api(`/users/${encodeURIComponent(me.id)}/playlists`, {
      method: "POST",
      body: JSON.stringify({
        name: playlist.name || "PlaylistPort 歌单",
        description: `由 PlaylistPort 从${playlist.source}迁移`,
        public: false,
      }),
    });

    for (let i = 0; i < uris.length; i += 100) {
      await api(`/playlists/${created.id}/tracks`, {
        method: "POST",
        body: JSON.stringify({ uris: uris.slice(i, i + 100) }),
      });
    }

    return { matched: uris.length, missed, url: created.external_urls?.spotify ?? "" };
  } catch (err) {
    if (err.message === "AUTH_EXPIRED") {
      await spotifyLogin(playlist);
      return null;
    }
    throw err;
  }
}
