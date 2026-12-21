// Spotify 官方 API 导入（Authorization Code + PKCE，纯前端无需后端）
import { SPOTIFY_CLIENT_ID } from "./config.js";

const SCOPES = "playlist-modify-public playlist-modify-private";
const TOKEN_KEY = "playlistport_spotify_token";

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return base64Url(new Uint8Array(digest));
}

export function spotifyConfigured() {
  return Boolean(SPOTIFY_CLIENT_ID);
}

export async function spotifyLogin() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
  sessionStorage.setItem("playlistport_verifier", verifier);
  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: location.origin + location.pathname,
    scope: SCOPES,
    code_challenge_method: "S256",
    code_challenge: await sha256(verifier),
  });
  location.href = `https://accounts.spotify.com/authorize?${params}`;
}

export async function handleSpotifyCallback() {
  const code = new URLSearchParams(location.search).get("code");
  if (!code) return false;
  const verifier = sessionStorage.getItem("playlistport_verifier");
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
  if (!res.ok) throw new Error("Spotify 授权失败");
  const data = await res.json();
  sessionStorage.setItem(TOKEN_KEY, data.access_token);
  history.replaceState(null, "", location.pathname);
  return true;
}

async function api(path, options = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`Spotify API 错误 ${res.status}`);
  return res.json();
}

// 把歌单逐首搜索匹配并写入新建的 Spotify 歌单，返回 { matched, missed }
export async function importToSpotify(playlist, onProgress) {
  if (!sessionStorage.getItem(TOKEN_KEY)) {
    await spotifyLogin();
    return null;
  }
  const me = await api("/me");
  const created = await api(`/users/${me.id}/playlists`, {
    method: "POST",
    body: JSON.stringify({
      name: playlist.name,
      description: `由 PlaylistPort 从${playlist.source}迁移`,
      public: false,
    }),
  });
  const uris = [];
  const missed = [];
  for (const [i, song] of playlist.songs.entries()) {
    onProgress?.(i + 1, playlist.songs.length, song);
    const q = encodeURIComponent(`track:${song.title} artist:${song.artist}`);
    const found = await api(`/search?q=${q}&type=track&limit=1`);
    const track = found.tracks?.items?.[0];
    if (track) uris.push(track.uri);
    else missed.push(song);
  }
  for (let i = 0; i < uris.length; i += 100) {
    await api(`/playlists/${created.id}/tracks`, {
      method: "POST",
      body: JSON.stringify({ uris: uris.slice(i, i + 100) }),
    });
  }
  return { matched: uris.length, missed, url: created.external_urls?.spotify };
}
