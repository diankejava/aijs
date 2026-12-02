const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const TARGET_HOST = 'api.agnes-ai.cn';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';

  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

function proxy(req, res) {
  let targetPath = req.url.replace(/^\/api/, '');
  if (!targetPath.startsWith('/')) targetPath = '/' + targetPath;

  const headers = { ...req.headers };
  delete headers['host'];
  delete headers['origin'];
  delete headers['referer'];
  delete headers['connection'];

  console.log(`[proxy] ${req.method} ${targetPath}`);

  const options = {
    hostname: TARGET_HOST,
    port: 443,
    path: targetPath,
    method: req.method,
    headers,
  };

  const proxyReq = https.request(options, (proxyRes) => {
    const resHeaders = { ...proxyRes.headers };
    // 同源时其实不需要，保留以防未来分离部署
    resHeaders['access-control-allow-origin'] = '*';
    resHeaders['access-control-allow-headers'] = 'Authorization, Content-Type';
    resHeaders['access-control-allow-methods'] = 'GET, POST, OPTIONS';
    res.writeHead(proxyRes.statusCode, resHeaders);
    proxyRes.pipe(res);
  });

  proxyReq.on('error', (err) => {
    console.error('[proxy error]', err.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({ error: { message: 'Proxy error: ' + err.message } }));
  });

  // 视频任务可能很久，10 分钟超时
  proxyReq.setTimeout(600000, () => {
    proxyReq.destroy(new Error('Proxy timeout'));
  });

  req.pipe(proxyReq);
}

const server = http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'Authorization, Content-Type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    });
    res.end();
    return;
  }

  if (urlPath === '/api' || urlPath.startsWith('/api/')) {
    proxy(req, res);
  } else {
    serveStatic(req, res);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('='.repeat(64));
  console.log('  Agnes AI 视频生成工具');
  console.log(`  页面地址： http://localhost:${PORT}`);
  console.log(`  API 转发： /api/*  →  https://${TARGET_HOST}/*`);
  console.log('  按 Ctrl+C 停止服务');
  console.log('='.repeat(64));
});