import type { ErrorRequestHandler, RequestHandler } from "express";
import { memoryStore } from "./attendanceStore";

export const captureApiServerErrors: RequestHandler = (req, res, next) => {
  res.once("finish", () => {
    if (res.statusCode < 500 || res.locals.systemErrorLogged) return;
    memoryStore.addSystemLog({
      level: "error",
      category: "api",
      message: "API request returned a server error.",
      details: {
        method: req.method,
        path: `${req.baseUrl}${req.path}`,
        statusCode: res.statusCode,
      },
    });
  });
  next();
};

export const handleApiServerError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  res.locals.systemErrorLogged = true;
  memoryStore.addSystemLog({
    level: "error",
    category: "api",
    message: "Unhandled API request error.",
    details: {
      method: req.method,
      path: `${req.baseUrl}${req.path}`,
      errorName: error instanceof Error ? error.name : "UnknownError",
      statusCode: 500,
    },
  });
  console.error("API error:", error);
  const message =
    error instanceof Error ? error.message : "An unexpected server error occurred.";
  res.status(500).json({ error: message });
};
