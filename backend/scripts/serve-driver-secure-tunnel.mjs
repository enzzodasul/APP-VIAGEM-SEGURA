import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";

const PORT = Number(process.env.SECURE_TUNNEL_PORT ?? 5184);
const BACKEND_HOST = "127.0.0.1";
const BACKEND_PORT = 4000;
const DIST_DIR = path.resolve(process.cwd(), "frontend/apps/driver/dist");
const TUNNEL_USER = process.env.TUNNEL_USER ?? "homolog";
const TUNNEL_PASS = process.env.TUNNEL_PASS ?? "ViagemTunnel#2026";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const API_PREFIXES = [
  "/auth",
  "/me",
  "/delivery",
  "/deliveries",
  "/tracking",
  "/driver-invites",
  "/driver-network",
  "/commercial-network",
  "/service-requests",
  "/driver-profile",
  "/socket.io",
];

function checkBasicAuth(req) {
  const auth = req.headers["authorization"];
  if (!auth || !auth.startsWith("Basic ")) return false;
  const decoded = Buffer.from(auth.slice(6), "base64").toString("utf8");
  const idx = decoded.indexOf(":");
  if (idx === -1) return false;
  const u = decoded.slice(0, idx);
  const p = decoded.slice(idx + 1);
  return u === TUNNEL_USER && p === TUNNEL_PASS;
}

const server = http.createServer((req, res) => {
  if (!checkBasicAuth(req)) {
    res.writeHead(401, {
      "WWW-Authenticate": 'Basic realm="Viagem Rastreada Homologacao"',
      "Content-Type": "text/plain",
    });
    res.end("Unauthorized");
    return;
  }

  const reqUrl = req.url ?? "/";
  if (API_PREFIXES.some((p) => reqUrl.startsWith(p))) {
    const proxyReq = http.request(
      {
        hostname: BACKEND_HOST,
        port: BACKEND_PORT,
        path: reqUrl,
        method: req.method,
        headers: { ...req.headers, host: `${BACKEND_HOST}:${BACKEND_PORT}` },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
        proxyRes.pipe(res);
      },
    );
    proxyReq.on("error", () => {
      res.writeHead(502);
      res.end("Bad Gateway");
    });
    req.pipe(proxyReq);
    return;
  }

  const cleanPath = reqUrl.split("?")[0];
  if (cleanPath.includes("..") || cleanPath.includes(".env") || cleanPath.endsWith(".map")) {
    res.writeHead(404);
    res.end("Not Found");
    return;
  }

  let filePath = path.join(DIST_DIR, cleanPath === "/" ? "index.html" : cleanPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME[ext] ?? "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.on("upgrade", (req, socket, head) => {
  if (!checkBasicAuth(req)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  const upstream = net.connect(BACKEND_PORT, BACKEND_HOST, () => {
    const headers = Object.entries(req.headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join("\r\n");
    upstream.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${headers}\r\n\r\n`);
    if (head.length > 0) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Secure DRIVER production tunnel server listening on http://127.0.0.1:${PORT}`);
});
