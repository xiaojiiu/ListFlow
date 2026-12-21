# PlaylistPort · 歌单搬运工

把歌单在各大音乐平台之间搬来搬去的开源小工具。纯前端静态部署、零第三方依赖、不用注册账号。

## 功能

- **分享链接解析**：粘贴网易云音乐 / QQ 音乐 / 酷狗音乐 / Apple Music 的歌单分享链接（长链、短链或整段分享文案），自动提取链接、校验歌单类型并解析曲目
  - 网易云支持自动按 `trackIds` 分批补全完整曲目（解决公开接口仅返回前 6~10 首的截断问题）
  - QQ 音乐、酷狗音乐、Apple Music 受浏览器跨域 / Referer / HTTPS 混合内容限制，建议配合内置的免费 Cloudflare Worker 代理（见下方配置）获得稳定解析
- **文件导入**：完整支持 `txt`（`歌名 - 歌手`）、符合 RFC 4180 的 `csv`（含逗号/双引号转义/UTF-8 BOM）以及 `json`
- **多格式导出**：导出 `txt` / `csv`（带 UTF-8 BOM，Excel 打开中文不乱码）/ `json`，或一键复制歌单文本
- **迁移到网易云 / QQ 音乐 / 酷狗**：导出 TXT 后，在对应 App 的「导入歌单」里粘贴即可
- **导入到 Spotify**：官方 API 授权（Authorization Code + PKCE + `state` 防护），授权跳转后自动恢复歌单，支持 429 限流重试、先匹配再建单，并展示新歌单链接与未匹配曲目清单
- 每首歌附带 Spotify / Apple Music / 酷狗搜索链接，方便手动核对与添加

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

## 可选：Spotify 导入配置

1. 到 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建应用
2. 把本站地址加入应用的 Redirect URIs
3. 把 Client ID 填入 `js/config.js` 的 `SPOTIFY_CLIENT_ID`

不配置也不影响链接解析和文件导出。

## 路线图

- [ ] YouTube Music 导入
- [ ] Apple Music 官方 MusicKit 导入（需付费开发者账号）
- [ ] 歌单匹配结果人工校对界面
- [ ] 浏览器扩展：一键抓取当前歌单

## 隐私与说明

- 仅解析**公开**歌单，不收集、不存储任何平台账号密码
- **本地文件导入与导出**完全在浏览器离线完成；**在线歌单链接解析**需要将你粘贴的公开链接发往公开 API / CORS 代理或你自己配置的 `PROXY_BASE_URL`
- 网易云 / QQ 音乐 / 酷狗无官方开放 API，接口变动时可能需要更新 `js/parsers.js`
- 本项目与网易云音乐、QQ 音乐、酷狗音乐、Apple Music、Spotify 无任何关联

## License

MIT
