// 可选：Cloudflare Workers 轻量代理（免费额度即可支撑日常使用）
// 用途：
//   1. 为 QQ 音乐接口注入必需的 Referer: https://y.qq.com/
//   2. 为酷狗 HTTP 接口提供 HTTPS 转发（避免 GitHub Pages 混合内容拦截）
//   3. 为 Apple Music 页面和各平台短链跳转提供稳定的 CORS 支持
// 部署后将 Worker 地址填入 js/config.js 的 PROXY_BASE_URL 即可。

const ALLOWED_HOSTS = new Set([
  "music.163.com",
  "163cn.tv",
  "y.qq.com",
  "c.y.qq.com",
  "i.y.qq.com",
  "u.y.qq.com",
  "mobilecdnbj.kugou.com",
  "www.kugou.com",
  "m.kugou.com",
  "t.kugou.com",
  "music.apple.com",
]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function isAllowedTarget(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return ALLOWED_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET") {
      return new Response("Method Not Allowed", { status: 405, headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);
    const target = reqUrl.searchParams.get("url");
    const resolveOnly = reqUrl.searchParams.get("resolve") === "1";

    if (!target || !isAllowedTarget(target)) {
      return new Response(JSON.stringify({ error: "URL not allowed" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const targetHost = new URL(target).hostname.toLowerCase();
    const upstreamHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "*/*",
    };
    if (targetHost.endsWith("qq.com")) {
      upstreamHeaders.Referer = "https://y.qq.com/";
    } else if (targetHost.endsWith("163.com")) {
      upstreamHeaders.Referer = "https://music.163.com/";
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const upstream = await fetch(target, {
        headers: upstreamHeaders,
        redirect: "follow",
        signal: controller.signal,
      });

      if (resolveOnly) {
        return new Response(JSON.stringify({ finalUrl: upstream.url }), {
          status: 200,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
        });
      }

      const headers = new Headers(CORS_HEADERS);
      const ct = upstream.headers.get("Content-Type");
      if (ct) headers.set("Content-Type", ct);
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message || "Upstream failed" }), {
        status: 502,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
      });
    } finally {
      clearTimeout(timer);
    }
  },
};
