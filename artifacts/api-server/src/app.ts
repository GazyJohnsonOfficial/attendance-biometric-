import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { resolveRequestSession } from "./lib/authUtils";
import {
  captureApiServerErrors,
  handleApiServerError,
} from "./lib/systemLogMiddleware";

const app: Express = express();

app.use(
  cors({
    origin: [
      "http://localhost:8080",
      "http://127.0.0.1:8080",
      "http://localhost:8081",
      "http://127.0.0.1:8081",
    ],
  }),
);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(express.json({ limit: "9mb" }));
app.use(express.urlencoded({ extended: true }));

app.use((req, _res, next) => {
  resolveRequestSession(req);
  next();
});

app.use("/api", captureApiServerErrors);

app.use("/api", router);
app.use("/api", handleApiServerError);

export default app;
