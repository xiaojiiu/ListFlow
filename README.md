# PlaylistPort · 歌单搬运工

把歌单在各大音乐平台之间搬来搬去的开源小工具。纯前端、零依赖、不用注册账号。

## 功能

- **分享链接解析**：粘贴网易云音乐 / QQ 音乐 / 酷狗音乐 / Apple Music 的歌单分享链接（长链、短链都行），甚至整段分享文案，自动提取链接、跟随跳转、识别平台并解析全部歌曲（Apple Music 无免费开放 API，走页面数据解析，个别歌单可能失败）
- **文件导入**：支持 txt（`歌名 - 歌手` 每行一首）、csv、json 文件
- **多格式导出**：导出 txt / csv / json，或一键复制歌单文本
- **迁移到网易云 / QQ 音乐 / 酷狗**：导出 txt 后，在对应 App 的「导入歌单」里粘贴即可
- **导入到 Spotify**：官方 API 授权（PKCE），逐首搜索匹配并写入新建歌单
- 每首歌附带 Spotify / Apple Music 搜索链接，方便手动核对与添加

## 使用

直接打开 `index.html`，或部署到 GitHub Pages / 任意静态托管。

本地预览：

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

## Spotify 导入配置（可选）

1. 到 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建应用
2. 把本站地址加入应用的 Redirect URIs
3. 把 Client ID 填入 `js/config.js` 的 `SPOTIFY_CLIENT_ID`

不配置也不影响链接解析和文件导出。

## 路线图

- [ ] YouTube Music 导入
- [ ] Apple Music 官方 MusicKit 导入（需付费开发者账号）
- [ ] 歌单匹配结果人工校对界面
- [ ] 浏览器扩展：一键抓取当前歌单

## 说明

- 仅解析**公开**歌单，不收集、不上传任何账号信息，所有处理都在浏览器本地完成
- 网易云 / QQ 音乐无官方开放 API，解析走其公开接口，接口变动时可能需要更新 `js/parsers.js`
- 本项目与网易云音乐、QQ 音乐、Spotify 无任何关联

## License

MIT
