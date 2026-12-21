// Spotify 导入配置
// 在 https://developer.spotify.com/dashboard 创建应用后，把 Client ID 填到这里，
// 并把本站地址加入应用的 Redirect URIs。留空则 Spotify 导入按钮不可用。
export const SPOTIFY_CLIENT_ID = "";

// 可选：自建代理地址（见 worker/proxy.js，可免费部署到 Cloudflare Workers）
// 例如 "https://playlistport-proxy.your-name.workers.dev"（末尾不加斜杠）。
// 配置后可稳定解析 QQ 音乐（自动注入 Referer）、酷狗音乐（HTTPS 转发）和 Apple Music。
export const PROXY_BASE_URL = "https://playlistport-proxy.13069967601.workers.dev";
