<p align="center">
  <img src="logo.png" alt="ListFlow Logo" width="88" height="88">
</p>

# ListFlow · 乐流

> 开源、免注册的跨平台歌单互导工具，让歌单在 **网易云音乐 / QQ 音乐 / 酷狗音乐 / Apple Music / Spotify / 本地文件** 之间自由流动。

🌐 **在线立即使用**：[**https://wode.xiao7.cyou/**](https://wode.xiao7.cyou/)
💻 **Windows 独立桌面版（免安装 `.exe`）**：[**下载最新版 ListFlow.exe**](https://github.com/xiaojiiu/playlistport/releases/latest)
🧪 **在线自动化测试页**：[https://wode.xiao7.cyou/tests.html](https://wode.xiao7.cyou/tests.html)

---

## 项目简介

**ListFlow（乐流）** 致力于解决不同音乐 App 之间歌单无法互通的痛点。打开网页或双击桌面版即可将公开歌单快速提取为标准曲目列表，并一键导入或导出到你常用的其他音乐平台：

- **可视化平台选择**：内置各平台矢量图标，支持自动识别粘贴的分享链接并切换来源，实时展示「来源 → 目标」迁移流向。
- **完整曲目解析**：支持长链、短链及整段 App 分享文案；自动按 `trackIds` 分批补齐网易云大歌单被接口截断的曲目，并拦截单曲/专辑误判。
- **全平台一键导入**：为国产音乐 App 提供零配置「一键复制并跳转导入」与大歌单 **200 首分批一键复制**，同时支持 Spotify（PKCE）、Apple Music（MusicKit JS v3）与自建网易云 API 扫码直写。
- **无损文件往返**：完整支持 RFC 4180 CSV（含逗号/双引号转义与 Excel 兼容 UTF-8 BOM）、`TXT`（`歌名 - 歌手`）和 `JSON` 的导入与导出。

### 平台支持一览

| 平台 | 作为来源（导入） | 作为目标（导出 / 迁移） |
|---|---|---|
| **网易云音乐** | 公开歌单链接 / 短链 / 分享文案（自动补全全量曲目） | 一键复制并前往导入、200 首分批复制、可选自建 API 扫码直写 |
| **QQ 音乐** | 公开歌单链接 / 分享文案 | 一键复制并前往导入、200 首分批复制、TXT / CSV 导出 |
| **酷狗音乐** | 公开歌单链接 / 短链 / 分享文案 | 一键复制并前往导入、200 首分批复制、TXT / CSV 导出 |
| **Apple Music** | 公开歌单链接 | 官方 MusicKit JS v3 一键写入（可选）、一键复制打开、逐首直达搜索 |
| **Spotify** | 暂通过导出文件导入 | 官方 PKCE 授权一键搜索匹配并新建私有歌单 |
| **本地文件** | 点击或拖拽上传 `.txt` / `.csv` / `.json` | 离线导出 `.txt` / `.csv`（含 UTF-8 BOM）/ `.json` |

---

## 使用方法

### 方式一：直接使用线上网站（推荐）

打开 [**https://wode.xiao7.cyou/**](https://wode.xiao7.cyou/)，只需 3 步完成歌单搬家：

1. **选择来源平台并导入**
   - 点击上方对应的来源平台卡片（也可直接粘贴任意平台的歌单分享链接或整段分享文案，页面会自动识别并切换平台）；或选择「本地文件」拖拽上传 `.txt` / `.csv` / `.json`。
   - 点击 **「解析歌单」**（也可以点「试试示例歌单」快速体验）。
2. **核对与筛选歌单内容**
   - 解析完成后在「2. 歌单内容」查看全部曲目，可通过右上角搜索框按歌名、歌手或专辑实时筛选。
   - 每首歌曲右侧都附带 **Spotify / Apple / 酷狗** 直达搜索徽章，方便单独核对。
3. **选择目标平台并一键导入 / 导出**
   - 在「3. 选择目标平台」点击你要迁入的平台卡片：
     - **网易云 / QQ 音乐 / 酷狗**：点击 **「一键复制并前往导入」**，然后到对应 App 的「导入外部歌单 → 文字导入」直接粘贴即可；歌单超过 200 首时会自动出现 **200 首分批一键复制** 按钮，避免 App 单次粘贴截断。
     - **Spotify / Apple Music**：支持官方 API 一键匹配建单（需在 `js/config.js` 配置对应凭据），也支持零配置复制文本或逐首搜索添加。
     - **本地文件**：一键下载 `TXT`、`CSV`（Windows Excel 打开中文不乱码）或 `JSON`。

### 方式二：使用 Windows 桌面版（单文件 `.exe`）

适合希望离线保存或在本地高速解析的用户，无需安装 Python 或浏览器插件：

1. 前往 [**Releases 页面**](https://github.com/xiaojiiu/playlistport/releases/latest) 下载 `ListFlow.exe`。
2. 直接双击运行，应用会以原生 Edge WebView2 窗口打开，并自动启用内置本地代理（免外部代理依赖）。
3. 如需开启 Spotify / Apple MusicKit / 网易云自建 API，可将 `listflow.config.example.json` 复制并重命名为 `listflow.config.json` 放在 `ListFlow.exe` 同目录中填入对应字段，无需重新打包。

### 方式三：本地源码预览与自行打包

> 网页版使用原生 ES Module（`<script type="module">`），请通过本地静态 HTTP 服务访问，不要直接 `file://` 双击打开 `index.html`。

```bash
# 本地启动预览服务
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
# 运行内置单元测试：http://localhost:8000/tests.html
```

在 Windows 上从源码重新打包单文件 `.exe`：

```powershell
powershell -ExecutionPolicy Bypass -File .\desktop\build_exe.ps1
```

---

## 可选高级配置（`js/config.js`）

如果你自行部署本站，可在 `js/config.js` 中按需填写以下可选配置（不配置也不影响链接解析、一键复制跳转、分批复制与文件导入导出）：

- **`PROXY_BASE_URL`**：自建 Cloudflare Worker 代理地址（仓库内置 [`worker/proxy.js`](worker/proxy.js)，仅放行白名单音乐平台域名，自动为 QQ 音乐注入 `Referer: https://y.qq.com/` 并为酷狗提供 HTTPS 转发）。
- **`SPOTIFY_CLIENT_ID`**：在 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建应用，把你的站点地址（例如 `https://wode.xiao7.cyou/`）加入 Redirect URIs 并填入 Client ID。
- **`APPLE_DEVELOPER_TOKEN`**：填入由 Apple Developer Program 签发的 MusicKit Developer Token (JWT)，即可启用 Apple Music 官方 MusicKit JS v3 一键写入资料库。
- **`NETEASE_API_BASE`**：填写**你自己部署的** `NeteaseCloudMusicApi` 服务地址后，即可在网易云目标面板启用「扫码一键写入歌单」（为保护账号安全，切勿将登录 Cookie 发往不可信的第三方公共接口）。

---

## 隐私与说明

- 本工具仅解析**公开**歌单，不收集、不存储任何平台账号密码。
- **本地文件导入与导出**完全在浏览器离线完成；**在线链接解析**会将你粘贴的公开歌单链接发送至配置的代理或公开 API 接口。
- 网易云音乐、QQ 音乐、酷狗音乐无官方开放 API，若平台接口变动可能需要更新 `js/parsers.js`。
- 本项目与网易云音乐、QQ 音乐、酷狗音乐、Apple Music、Spotify 无任何官方关联。

## License

[MIT](LICENSE)
