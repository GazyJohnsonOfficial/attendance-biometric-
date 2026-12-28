import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { probeStudentBiometricEngine } from "../lib/studentFaceEngine";

const router: IRouter = Router();

router.get(["/healthz", "/health"], (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

router.get("/health/biometrics", async (_req, res) => {
  const probe = await probeStudentBiometricEngine();
  res.status(probe.ready ? 200 : 503).json({
    status: probe.ready ? "ok" : "unavailable",
    ...probe,
  });
});

export default router;
