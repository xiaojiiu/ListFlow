// 1. Spotify 一键导入配置（可选）
// 在 https://developer.spotify.com/dashboard 创建应用后，把 Client ID 填到这里，
// 并把本站地址加入应用的 Redirect URIs。留空则 Spotify API 导入不可用。
export const SPOTIFY_CLIENT_ID = "";

// 2. Apple Music 官方 MusicKit 一键导入配置（可选）
// 使用 Apple Developer Program 签发的 MusicKit Developer Token (JWT) 填入此处，
// 配置后可直接在浏览器授权 Apple ID 并将歌单写入 Apple Music 资料库。
export const APPLE_DEVELOPER_TOKEN = "";

// 3. 网易云音乐扫码一键写入配置（可选，强烈建议仅填写自己部署的 NeteaseCloudMusicApi 地址）
// 例如 "https://your-netease-api.example.com"（末尾不加斜杠）。
// 为保护账号安全，不建议将扫码 Cookie 发往不可信的公共接口。
export const NETEASE_API_BASE = "";

// 4. 自建代理地址（见 worker/proxy.js，已部署到 Cloudflare Workers）
// 用于稳定解析 QQ 音乐（自动注入 Referer）、酷狗音乐（HTTPS 转发）和 Apple Music。
export const PROXY_BASE_URL = "https://playlistport-proxy.13069967601.workers.dev";
