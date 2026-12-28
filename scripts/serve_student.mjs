import express from "express";
import net from "node:net";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 8080;
const API_TARGET = process.env.API_TARGET || "http://localhost:4000";
const apiUrl = new URL(API_TARGET);
const staticPath = path.resolve(__dirname, "../mobile/build/web");

app.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

// Proxy /api requests to the backend server so same-origin web calls never fall back to index.html
app.use("/api", async (req, res) => {
  try {
    const targetUrl = `${API_TARGET}${req.originalUrl}`;
    const headers = { ...req.headers };
    delete headers.host;
    const hasBody = !["GET", "HEAD"].includes(req.method);
    const chunks = [];
    if (hasBody) {
      for await (const chunk of req) chunks.push(chunk);
    }
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: hasBody ? Buffer.concat(chunks) : undefined,
    });
    res.status(upstream.status);
    upstream.headers.forEach((v, k) => {
      if (k.toLowerCase() !== "transfer-encoding") res.setHeader(k, v);
    });
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch (err) {
    res.status(502).json({ error: "API server unavailable", detail: String(err) });
  }
});

app.use(express.static(staticPath));

app.get("/*splat", (_req, res) => {
  res.sendFile(path.resolve(staticPath, "index.html"));
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`Student App server running on http://0.0.0.0:${PORT} (API -> ${API_TARGET})`);
});

// Forward WebSocket upgrades (/api/v1/ws) seamlessly to API_TARGET
server.on("upgrade", (req, clientSocket, head) => {
  if (!req.url?.startsWith("/api")) {
    clientSocket.destroy();
    return;
  }

  const upstreamPort = Number(apiUrl.port || (apiUrl.protocol === "https:" ? 443 : 80));
  const upstreamSocket = net.connect(upstreamPort, apiUrl.hostname, () => {
    const headerLines = [`${req.method || "GET"} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i];
      const val = req.rawHeaders[i + 1];
      if (name.toLowerCase() === "host") {
        headerLines.push(`Host: ${apiUrl.host}`);
      } else {
        headerLines.push(`${name}: ${val}`);
      }
    }
    headerLines.push("\r\n");
    upstreamSocket.write(headerLines.join("\r\n"));
    if (head.length > 0) upstreamSocket.write(head);
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });

  upstreamSocket.on("error", () => {
    if (!clientSocket.destroyed) clientSocket.destroy();
  });
  clientSocket.on("error", () => {
    if (!upstreamSocket.destroyed) upstreamSocket.destroy();
  });
});
