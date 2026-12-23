import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 8080;
const API_TARGET = process.env.API_TARGET || "http://localhost:4000";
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

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Student App server running on http://0.0.0.0:${PORT} (API -> ${API_TARGET})`);
});
