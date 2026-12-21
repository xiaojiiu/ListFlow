# PlaylistPort · 歌单搬运工

把歌单在各大音乐平台之间搬来搬去的开源小工具。纯前端静态部署、零第三方依赖、不用注册账号。

## 功能

- **分享链接解析**：粘贴网易云音乐 / QQ 音乐 / 酷狗音乐 / Apple Music 的歌单分享链接（长链、短链或整段分享文案），自动提取链接、校验歌单类型并解析曲目
  - 网易云支持自动按 `trackIds` 分批补全完整曲目（解决公开接口仅返回前 6~10 首的截断问题）
  - QQ 音乐、酷狗音乐、Apple Music 受浏览器跨域 / Referer / HTTPS 混合内容限制，建议配合内置的免费 Cloudflare Worker 代理（见下方配置）获得稳定解析
- **文件导入**：完整支持 `txt`（`歌名 - 歌手`）、符合 RFC 4180 的 `csv`（含逗号/双引号转义/UTF-8 BOM）以及 `json`
- **多格式导出**：导出 `txt` / `csv`（带 UTF-8 BOM，Excel 打开中文不乱码）/ `json`，或一键复制歌单文本
- **迁移到网易云 / QQ 音乐 / 酷狗**：支持**一键复制并跳转对应平台导入**；超过 200 首的大歌单自动提供 200 首分批一键复制；网易云还支持在配置自建 `NETEASE_API_BASE` 后**扫码一键写入歌单**
- **导入到 Spotify**：官方 API 授权（Authorization Code + PKCE + `state` 防护），授权跳转后自动恢复歌单，支持 429 限流重试、先匹配再建单，并展示新歌单链接与未匹配曲目清单
- **导入到 Apple Music**：支持官方 **MusicKit JS v3** 一键授权写入资料库（需在 `js/config.js` 配置 `APPLE_DEVELOPER_TOKEN`），未配置时也支持一键复制直达与逐首搜索添加
- 每首歌附带 Spotify / Apple Music / 酷狗搜索链接，方便手动核对与添加

## Windows 桌面版（独立 `.exe`）

不想部署网页或配置代理？可直接到本仓库 [Releases](https://github.com/xiaojiiu/playlistport/releases) 页面下载最新的 **`PlaylistPort.exe`**（单文件免安装，内置原生 Edge WebView2 窗口与本地高速代理，开箱支持网易云 / QQ 音乐 / 酷狗 / Apple Music 解析）。

- 如需为桌面版配置 Spotify / Apple MusicKit / 网易云自建 API，可将同目录的 `playlistport.config.example.json` 复制为 `playlistport.config.json` 并填入对应字段，无需重新打包。
- 本地从源码自行构建 `.exe`：

```powershell
powershell -ExecutionPolicy Bypass -File .\desktop\build_exe.ps1
```

## 本地预览与部署

> 页面使用原生 ES Module（`<script type="module">`），**不能**直接通过 `file://` 双击打开 `index.html`，请通过本地静态服务器或 GitHub Pages 访问。

本地预览：

```bash
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

运行内置单元测试：

```text
启动本地服务后访问 http://localhost:8000/tests.html
```

## 可选：部署自建代理（推荐，用于稳定解析 QQ / 酷狗 / Apple Music）

公共 CORS 代理容易限流且无法注入 QQ 音乐所需的 `Referer: https://y.qq.com/`。仓库已内置零依赖 Cloudflare Worker 脚本 [`worker/proxy.js`](worker/proxy.js)（仅允许转发白名单音乐平台域名）：

1. 在 Cloudflare Workers 创建一个 Worker，粘贴 `worker/proxy.js` 并部署
2. 将获得的 Worker 地址填入 `js/config.js` 的 `PROXY_BASE_URL`（末尾不加 `/`）

不配置时，网易云公开歌单解析与本地文件导入/导出仍可正常使用。

## 可选：各平台 API 直写配置（`js/config.js`）

- **Spotify**（`SPOTIFY_CLIENT_ID`）：在 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建应用，把本站地址加入 Redirect URIs，填入 Client ID
- **Apple Music**（`APPLE_DEVELOPER_TOKEN`）：在 Apple Developer Program 签发 MusicKit Developer Token (JWT) 并填入即可启用官方 MusicKit JS v3 一键写入
- **网易云扫码写入**（`NETEASE_API_BASE`）：部署一份**你自己控制的** `NeteaseCloudMusicApi` 服务地址并填入（为保护账号安全，不建议将登录 Cookie 发往第三方公共服务）

不配置以上 API 密钥也不影响歌单解析、一键复制跳转导入、200 首分批复制以及文件导出。

## 路线图

- [ ] YouTube Music 导入
- [x] Apple Music 官方 MusicKit 导入（配置 `APPLE_DEVELOPER_TOKEN` 启用）
- [x] 网易云自建 API 扫码写入与大歌单分批一键复制
- [ ] 歌单匹配结果人工校对界面
- [ ] 浏览器扩展：一键抓取当前歌单

## 隐私与说明

- 仅解析**公开**歌单，不收集、不存储任何平台账号密码
- **本地文件导入与导出**完全在浏览器离线完成；**在线歌单链接解析**需要将你粘贴的公开链接发往公开 API / CORS 代理或你自己配置的 `PROXY_BASE_URL`
- 网易云 / QQ 音乐 / 酷狗无官方开放 API，接口变动时可能需要更新 `js/parsers.js`
- 本项目与网易云音乐、QQ 音乐、酷狗音乐、Apple Music、Spotify 无任何关联

## License

MIT
