import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 8080;
const staticPath = path.resolve(__dirname, "../mobile/build/web");

app.use(express.static(staticPath));

app.get("/*splat", (_req, res) => {
  res.sendFile(path.resolve(staticPath, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Student App server running on http://0.0.0.0:${PORT}`);
});
