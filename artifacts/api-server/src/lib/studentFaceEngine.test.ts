import assert from "node:assert/strict";
import test from "node:test";
import {
  BiometricEngineUnavailableError,
  computeEmbeddingCosineSimilarity,
  findDuplicateFaceMatch,
  parseFaceEngineResponse,
} from "./studentFaceEngine";

test("accepts a finite 128-value face embedding", () => {
  const embedding = Array.from({ length: 128 }, (_, index) => index / 128);

  assert.deepEqual(parseFaceEngineResponse({ embedding }), { embedding });
});

test("rejects malformed or non-finite face-engine results", () => {
  assert.throws(
    () => parseFaceEngineResponse({ embedding: [1, 2, 3] }),
    BiometricEngineUnavailableError,
  );
  assert.throws(
    () =>
      parseFaceEngineResponse({
        embedding: [Number.NaN, ...Array(127).fill(0)],
      }),
    BiometricEngineUnavailableError,
  );
  assert.throws(
    () =>
      parseFaceEngineResponse({
        cosine_similarity: Number.NaN,
        pad_prediction: "real",
        pad_model_version: "anti-spoof-mn3-openvino-2022.1",
        motion_sequence: "not_run",
      }),
    BiometricEngineUnavailableError,
  );
});

test("accepts only validated PAD result shapes and the pinned model version", () => {
  assert.deepEqual(
    parseFaceEngineResponse({
      cosine_similarity: 0.8,
      pad_prediction: "spoof",
      pad_model_version: "anti-spoof-mn3-openvino-2022.1",
      motion_sequence: "movement_observed",
    }),
    {
      cosine_similarity: 0.8,
      pad_prediction: "spoof",
      pad_model_version: "anti-spoof-mn3-openvino-2022.1",
      motion_sequence: "movement_observed",
    },
  );
  assert.throws(
    () =>
      parseFaceEngineResponse({
        cosine_similarity: 0.8,
        pad_prediction: "real",
        pad_model_version: "unexpected-model",
        motion_sequence: "not_run",
      }),
    BiometricEngineUnavailableError,
  );
  assert.throws(
    () =>
      parseFaceEngineResponse({
        cosine_similarity: 0.8,
        pad_prediction: "maybe",
        pad_model_version: "anti-spoof-mn3-openvino-2022.1",
        motion_sequence: "not_run",
      }),
    BiometricEngineUnavailableError,
  );
});

test("accepts only known face-engine error codes", () => {
  assert.deepEqual(parseFaceEngineResponse({ error: "NO_FACE" }), {
    error: "NO_FACE",
  });
  assert.throws(
    () => parseFaceEngineResponse({ error: "UNKNOWN_ERROR" }),
    BiometricEngineUnavailableError,
  );
});

test("detects duplicate faces enrolled under another student account", () => {
  const base = Array.from({ length: 128 }, (_, i) => (i === 0 ? 1 : 0));
  const sameFace = Array.from({ length: 128 }, (_, i) =>
    i === 0 ? 0.99 : i === 1 ? 0.14 : 0,
  );
  const differentFace = Array.from({ length: 128 }, (_, i) =>
    i === 2 ? 1 : 0,
  );

  assert.ok(computeEmbeddingCosineSimilarity(base, sameFace) > 0.95);
  assert.equal(
    findDuplicateFaceMatch({
      candidateEmbedding: base,
      excludeStudentId: "student-a",
      existingTemplates: [
        { studentId: "student-a", embedding: base },
        { studentId: "student-c", embedding: differentFace },
      ],
      threshold: 0.5,
    }),
    null,
  );

  const dup = findDuplicateFaceMatch({
    candidateEmbedding: sameFace,
    excludeStudentId: "student-b",
    existingTemplates: [
      { studentId: "student-b", embedding: differentFace },
      { studentId: "student-a", embedding: base },
    ],
    threshold: 0.5,
  });
  assert.ok(dup);
  assert.equal(dup.studentId, "student-a");
  assert.ok(dup.similarity >= 0.5);
});
