import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export type FaceEngineResult =
  | { error: "INVALID_IMAGE" | "NO_FACE" | "MULTIPLE_FACES" | "FEATURE_EXTRACTION_FAILED" | "INVALID_TEMPLATE" }
  | { embedding: number[] }
  | {
      cosine_similarity: number;
      pad_prediction: "real" | "spoof" | "uncertain";
      pad_model_version: "anti-spoof-mn3-openvino-2022.1";
      motion_sequence:
        | "movement_observed"
        | "movement_not_observed"
        | "uncertain"
        | "not_run";
    };

export class BiometricEngineUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BiometricEngineUnavailableError";
  }
}

export function parseFaceEngineResponse(value: unknown): FaceEngineResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BiometricEngineUnavailableError(
      "The self-hosted face engine returned an invalid response.",
    );
  }

  const response = value as Record<string, unknown>;
  if ("error" in response) {
    switch (response.error) {
      case "INVALID_IMAGE":
      case "NO_FACE":
      case "MULTIPLE_FACES":
      case "FEATURE_EXTRACTION_FAILED":
      case "INVALID_TEMPLATE":
        return { error: response.error };
      default:
        throw new BiometricEngineUnavailableError(
          "The self-hosted face engine returned an invalid response.",
        );
    }
  }

  if ("embedding" in response) {
    if (
      "cosine_similarity" in response ||
      !Array.isArray(response.embedding) ||
      response.embedding.length !== 128
    ) {
      throw new BiometricEngineUnavailableError(
        "The self-hosted face engine returned an invalid response.",
      );
    }
    const embedding: number[] = [];
    for (const component of response.embedding) {
      if (typeof component !== "number" || !Number.isFinite(component)) {
        throw new BiometricEngineUnavailableError(
          "The self-hosted face engine returned an invalid response.",
        );
      }
      embedding.push(component);
    }
    return { embedding };
  }

  if (
    "cosine_similarity" in response &&
    !("embedding" in response) &&
    typeof response.cosine_similarity === "number" &&
    Number.isFinite(response.cosine_similarity) &&
    response.cosine_similarity >= -1.0001 &&
    response.cosine_similarity <= 1.0001 &&
    (response.pad_prediction === "real" ||
      response.pad_prediction === "spoof" ||
      response.pad_prediction === "uncertain") &&
    response.pad_model_version === "anti-spoof-mn3-openvino-2022.1" &&
    (response.motion_sequence === "movement_observed" ||
      response.motion_sequence === "movement_not_observed" ||
      response.motion_sequence === "uncertain" ||
      response.motion_sequence === "not_run")
  ) {
    return {
      cosine_similarity: response.cosine_similarity,
      pad_prediction: response.pad_prediction,
      pad_model_version: response.pad_model_version,
      motion_sequence: response.motion_sequence,
    };
  }

  throw new BiometricEngineUnavailableError(
    "The self-hosted face engine returned an invalid response.",
  );
}

interface FaceEngineRequest {
  action: "embed" | "match";
  image: string;
  frames?: string[];
  livenessPrompt?: string;
  template?: number[];
}

function resolveEnginePath(): string {
  const configured = process.env.STUDENT_BIOMETRIC_ENGINE_PATH?.trim();
  const candidates = configured
    ? [path.resolve(configured)]
    : [
        path.resolve(process.cwd(), "src", "biometrics", "face_engine.py"),
        path.resolve(
          process.cwd(),
          "artifacts",
          "api-server",
          "src",
          "biometrics",
          "face_engine.py",
        ),
      ];
  const enginePath = candidates.find((candidate) => existsSync(candidate));
  if (!enginePath) {
    throw new BiometricEngineUnavailableError(
      "The self-hosted face engine is not installed.",
    );
  }
  return enginePath;
}

function resolveModelDir(enginePath: string): string {
  const configured = process.env.STUDENT_BIOMETRIC_MODEL_DIR?.trim();
  return configured
    ? path.resolve(configured)
    : path.resolve(path.dirname(enginePath), "..", "..", "models");
}

let cachedPythonExecutable: string | null = null;

function resolvePythonExecutable(): string {
  const configured = process.env.STUDENT_BIOMETRIC_PYTHON?.trim();
  if (configured) return configured;
  if (cachedPythonExecutable) return cachedPythonExecutable;

  const localVenvs = [
    path.resolve(process.cwd(), ".venv", "bin", "python3"),
    path.resolve(process.cwd(), ".venv", "Scripts", "python.exe"),
  ];
  for (const venvPy of localVenvs) {
    if (existsSync(venvPy)) {
      cachedPythonExecutable = venvPy;
      return venvPy;
    }
  }

  const candidates =
    process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];
  for (const candidate of candidates) {
    const check = spawnSync(candidate, ["--version"], { stdio: "ignore" });
    if (check.status === 0) {
      cachedPythonExecutable = candidate;
      return candidate;
    }
  }
  return candidates[0];
}

function buildPythonEnv(): NodeJS.ProcessEnv {
  const pydepsCandidates = [
    path.resolve(process.cwd(), ".pydeps"),
    path.resolve(process.cwd(), "artifacts", "api-server", ".pydeps"),
  ].filter((dir) => existsSync(dir));

  if (pydepsCandidates.length === 0) {
    return process.env;
  }
  const combinedPythonPath = [
    ...pydepsCandidates,
    process.env.PYTHONPATH,
  ]
    .filter(Boolean)
    .join(path.delimiter);
  return {
    ...process.env,
    PYTHONPATH: combinedPythonPath,
  };
}

export async function probeStudentBiometricEngine(): Promise<{
  ready: boolean;
  python: string;
  modelsPresent: boolean;
  cv2Version?: string;
  error?: string;
}> {
  const python = resolvePythonExecutable();
  let enginePath: string;
  try {
    enginePath = resolveEnginePath();
  } catch (err) {
    return {
      ready: false,
      python,
      modelsPresent: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  const modelDir = resolveModelDir(enginePath);
  const modelsPresent = [
    "face_detection_yunet_2023mar.onnx",
    "face_recognition_sface_2021dec.onnx",
    "anti-spoof-mn3.onnx",
  ].every((f) => existsSync(path.resolve(modelDir, f)));

  return new Promise((resolve) => {
    const child = spawn(
      python,
      [
        "-c",
        "import cv2, numpy; assert hasattr(cv2, 'FaceDetectorYN') and hasattr(cv2, 'FaceRecognizerSF'); print(cv2.__version__)",
      ],
      { stdio: ["ignore", "pipe", "pipe"], env: buildPythonEnv(), windowsHide: true },
    );
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill();
      resolve({
        ready: false,
        python,
        modelsPresent,
        error: "Biometric Python probe timed out.",
      });
    }, 5000);
    child.stdout.on("data", (d) => {
      out += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      err += d.toString("utf8");
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({
        ready: false,
        python,
        modelsPresent,
        error: e.message,
      });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && modelsPresent) {
        resolve({
          ready: true,
          python,
          modelsPresent,
          cv2Version: out.trim(),
        });
      } else {
        resolve({
          ready: false,
          python,
          modelsPresent,
          error: !modelsPresent
            ? `Missing ONNX models in ${modelDir}`
            : err.trim() || `Python exited with code ${code}`,
        });
      }
    });
  });
}

export function runStudentFaceEngine(
  request: FaceEngineRequest,
): Promise<FaceEngineResult> {
  let enginePath: string;
  try {
    enginePath = resolveEnginePath();
  } catch (error) {
    return Promise.reject(error);
  }

  const python = resolvePythonExecutable();
  return new Promise((resolve, reject) => {
    const child = spawn(python, [enginePath], {
      stdio: ["pipe", "pipe", "pipe"],
      env: buildPythonEnv(),
      windowsHide: true,
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;
    const timeout = setTimeout(() => {
      child.kill();
      rejectOnce(
        new BiometricEngineUnavailableError(
          "The self-hosted face engine timed out.",
        ),
      );
    }, 30_000);

    function rejectOnce(error: Error): void {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    }

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > 1_000_000) {
        child.kill();
        rejectOnce(
          new BiometricEngineUnavailableError(
            "The self-hosted face engine returned an oversized response.",
          ),
        );
        return;
      }
      stdout.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= 16_000) stderr.push(chunk);
    });
    child.on("error", (error) => {
      rejectOnce(
        new BiometricEngineUnavailableError(
          `Could not start the self-hosted face engine: ${error.message}`,
        ),
      );
    });
    child.on("close", (code) => {
      if (settled) return;
      clearTimeout(timeout);
      if (code !== 0) {
        rejectOnce(
          new BiometricEngineUnavailableError(
            `The self-hosted face engine exited with code ${code}: ${Buffer.concat(stderr).toString("utf8").slice(0, 1000)}`,
          ),
        );
        return;
      }

      try {
        const output = parseFaceEngineResponse(
          JSON.parse(Buffer.concat(stdout).toString("utf8")) as unknown,
        );
        settled = true;
        resolve(output);
      } catch {
        rejectOnce(
          new BiometricEngineUnavailableError(
            "The self-hosted face engine returned an invalid response.",
          ),
        );
      }
    });
    child.stdin.on("error", (error) => {
      rejectOnce(
        new BiometricEngineUnavailableError(
          `Could not send input to the self-hosted face engine: ${error.message}`,
        ),
      );
    });
    child.stdin.end(JSON.stringify(request));
  });
}

export function computeEmbeddingCosineSimilarity(
  a: number[],
  b: number[],
): number {
  if (a.length !== b.length || a.length === 0) return -1;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i];
    const bv = b[i];
    if (!Number.isFinite(av) || !Number.isFinite(bv)) return -1;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : -1;
}

export function findDuplicateFaceMatch(params: {
  candidateEmbedding: number[];
  excludeStudentId: string;
  existingTemplates: Array<{ studentId: string; embedding: number[] }>;
  threshold?: number;
}): { studentId: string; similarity: number } | null {
  const threshold = params.threshold ?? 0.5;
  let bestMatch: { studentId: string; similarity: number } | null = null;
  for (const existing of params.existingTemplates) {
    if (existing.studentId === params.excludeStudentId) continue;
    const similarity = computeEmbeddingCosineSimilarity(
      params.candidateEmbedding,
      existing.embedding,
    );
    if (
      similarity >= threshold &&
      (!bestMatch || similarity > bestMatch.similarity)
    ) {
      bestMatch = { studentId: existing.studentId, similarity };
    }
  }
  return bestMatch;
}
