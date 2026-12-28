import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const reqPath = path.resolve(
  rootDir,
  "artifacts",
  "api-server",
  "src",
  "biometrics",
  "requirements.txt",
);
const pydepsDir = path.resolve(rootDir, ".pydeps");

function runCmd(cmd, args, extraEnv = {}) {
  return spawnSync(cmd, args, {
    cwd: rootDir,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
}

function canImportOpenCv(pythonBin, usePydeps) {
  const env = usePydeps
    ? {
        PYTHONPATH: [pydepsDir, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter),
      }
    : {};
  const check = spawnSync(
    pythonBin,
    [
      "-c",
      "import cv2, numpy; assert hasattr(cv2, 'FaceDetectorYN') and hasattr(cv2, 'FaceRecognizerSF'); print('Biometric Python OK:', cv2.__version__)",
    ],
    { cwd: rootDir, encoding: "utf8", env: { ...process.env, ...env } },
  );
  return { ok: check.status === 0, out: (check.stdout || check.stderr || "").trim() };
}

function main() {
  const pythonCandidates =
    process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];

  let pythonBin = null;
  for (const candidate of pythonCandidates) {
    const probe = spawnSync(candidate, ["--version"], { encoding: "utf8" });
    if (probe.status === 0) {
      pythonBin = candidate;
      break;
    }
  }

  if (!pythonBin) {
    console.error(
      "[biometrics] Python runtime not found on PATH. On Render, switch service runtime to Docker using the repo Dockerfile.",
    );
    process.exit(1);
  }

  // Already available globally or via .pydeps
  if (fs.existsSync(pydepsDir)) {
    const existing = canImportOpenCv(pythonBin, true);
    if (existing.ok) {
      console.log(existing.out);
      return;
    }
  }
  const sysCheck = canImportOpenCv(pythonBin, false);
  if (sysCheck.ok) {
    console.log(sysCheck.out);
    return;
  }

  fs.mkdirSync(pydepsDir, { recursive: true });
  const pipInvocations = [
    [pythonBin, ["-m", "pip", "install", "--no-cache-dir", "--upgrade", "--target", pydepsDir, "-r", reqPath]],
    ["pip3", ["install", "--no-cache-dir", "--upgrade", "--target", pydepsDir, "-r", reqPath]],
    ["pip", ["install", "--no-cache-dir", "--upgrade", "--target", pydepsDir, "-r", reqPath]],
  ];

  let installed = false;
  for (const [bin, args] of pipInvocations) {
    console.log(`[biometrics] Installing Python OpenCV dependencies via ${bin}...`);
    const res = runCmd(bin, args);
    if (res.status === 0) {
      installed = true;
      break;
    }
  }

  if (!installed) {
    console.error(
      "[biometrics] Failed to install Python dependencies with pip. On Render, use Docker runtime with the included Dockerfile.",
    );
    process.exit(1);
  }

  const verified = canImportOpenCv(pythonBin, true);
  if (!verified.ok) {
    console.error("[biometrics] OpenCV verification failed:", verified.out);
    process.exit(1);
  }
  console.log(verified.out);
}

main();
