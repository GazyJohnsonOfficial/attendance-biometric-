import { spawn } from "node:child_process";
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

export function runStudentFaceEngine(
  request: FaceEngineRequest,
): Promise<FaceEngineResult> {
  let enginePath: string;
  try {
    enginePath = resolveEnginePath();
  } catch (error) {
    return Promise.reject(error);
  }

  const python = process.env.STUDENT_BIOMETRIC_PYTHON?.trim() || "python";
  return new Promise((resolve, reject) => {
    const child = spawn(python, [enginePath], {
      stdio: ["pipe", "pipe", "pipe"],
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
