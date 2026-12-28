import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { createServer as createViteServer } from "vite";
import path from "path";
import { existsSync } from "fs";
import { fileURLToPath } from "url";
import apiRouter from "./artifacts/api-server/src/routes/index.js";
import { resolveRequestSession } from "./artifacts/api-server/src/lib/authUtils.js";
import { attachStudentRealtimeSocketServer } from "./artifacts/api-server/src/lib/studentRealtimeSocket.js";
import { initializeAdminSettings } from "./artifacts/api-server/src/lib/adminSettings.js";
import { initializeStudentAppRelease } from "./artifacts/api-server/src/lib/studentAppRelease.js";
import { initializeApprovalQueues } from "./artifacts/api-server/src/lib/approvalQueues.js";
import { initializeAuthSessions } from "./artifacts/api-server/src/lib/authSessions.js";
import { initializeLecturerAccounts } from "./artifacts/api-server/src/lib/lecturerAccounts.js";
import { initializeReferenceCatalog } from "./artifacts/api-server/src/lib/referenceCatalog.js";
import {
  captureApiServerErrors,
  handleApiServerError,
} from "./artifacts/api-server/src/lib/systemLogMiddleware.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  app.set("trust proxy", true);
  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl) or any localhost port
      if (!origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  }));
  app.use(cookieParser());
  app.use(express.json({ limit: "9mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Resolve bearer session when provided; attach built-in mock lecturer identity for preview mode only when no Bearer token is present
  app.use((req, _res, next) => {
    resolveRequestSession(req);
    next();
  });

  app.use("/api", captureApiServerErrors);

  // API routes
  app.use("/api", apiRouter);

  app.use("/api", handleApiServerError);

  app.get("/Rollcallgo.mobileconfig", (_req, res) => {
    const profilePath = path.resolve(
      __dirname,
      "mobile",
      "distribution",
      "Rollcallgo.mobileconfig",
    );
    if (!existsSync(profilePath)) {
      res.status(404).json({ error: "iOS configuration profile not generated." });
      return;
    }
    res.setHeader("Content-Type", "application/x-apple-aspen-config; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="Rollcallgo.mobileconfig"',
    );
    res.sendFile(profilePath);
  });

  // Vite development middleware or static production serving
  if (process.env.NODE_ENV !== "production" && process.env.SERVE_STATIC !== "true") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = process.env.STUDENT_MOBILE_STATIC === "true"
      ? path.resolve(__dirname, "mobile", "build", "web")
      : path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/*splat", (_req, res) => {
      res.sendFile(path.resolve(distPath, "index.html"));
    });
  }

  await initializeLecturerAccounts();
  await initializeReferenceCatalog();
  await initializeAdminSettings();
  await initializeStudentAppRelease();
  await initializeApprovalQueues();
  await initializeAuthSessions();

  const httpServer = app.listen(port, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
  attachStudentRealtimeSocketServer(httpServer);
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
