from __future__ import annotations

import base64
import binascii
import json
import os
import sys
from pathlib import Path
from typing import Any, Literal

import cv2
import numpy as np


PAD_MODEL_VERSION = "anti-spoof-mn3-openvino-2022.1"
PAD_MEAN = np.asarray([151.2405, 119.5950, 107.8395], dtype=np.float32)
PAD_SCALE = np.asarray([63.0105, 56.4570, 55.0035], dtype=np.float32)
PAD_TURN_MIN_DELTA = 0.12
PAD_TURN_RETURN_TOLERANCE = 0.1


def read_request() -> dict[str, Any]:
    raw = sys.stdin.buffer.read(10_000_001)
    if len(raw) > 10_000_000:
        raise ValueError("Request is too large.")
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise ValueError("Invalid request.")
    return value


def decode_image(encoded: Any) -> np.ndarray | None:
    if not isinstance(encoded, str):
        return None
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        return None
    if not image_bytes or len(image_bytes) > 7_000_000:
        return None

    image = cv2.imdecode(np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        return None
    height, width = image.shape[:2]
    if width < 64 or height < 64 or width > 8192 or height > 8192:
        return None
    if width * height > 20_000_000:
        return None
    return image


def extract_feature(
    image: np.ndarray,
    detector: cv2.FaceDetectorYN,
    recognizer: cv2.FaceRecognizerSF,
) -> tuple[str | None, np.ndarray | None, np.ndarray | None]:
    height, width = image.shape[:2]
    detector.setInputSize((width, height))
    _, faces = detector.detect(image)
    if faces is None or len(faces) == 0:
        return "NO_FACE", None, None
    if len(faces) != 1:
        return "MULTIPLE_FACES", None, None

    aligned = recognizer.alignCrop(image, faces[0])
    feature = np.asarray(recognizer.feature(aligned), dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(feature))
    if feature.size != 128 or not np.isfinite(norm) or norm == 0:
        return "FEATURE_EXTRACTION_FAILED", None, None
    return None, feature / norm, faces[0]


def crop_detected_face(image: np.ndarray, face: np.ndarray) -> np.ndarray:
    x, y, width, height = (float(value) for value in face[:4])
    if (
        not np.isfinite([x, y, width, height]).all()
        or width <= 0
        or height <= 0
    ):
        raise ValueError("Invalid face bounds.")

    center_x = x + width / 2
    center_y = y + height / 2
    expanded_width = width * 1.1
    expanded_height = height * 1.05
    left = max(0, int(np.floor(center_x - expanded_width / 2)))
    right = min(image.shape[1], int(np.ceil(center_x + expanded_width / 2)))
    top = max(0, int(np.floor(center_y - expanded_height / 2)))
    bottom = min(image.shape[0], int(np.ceil(center_y + expanded_height / 2)))
    crop = image[top:bottom, left:right]
    if crop.size == 0:
        raise ValueError("Detected face is outside the image.")
    return crop


def predict_presentation_attack(
    face_crop: np.ndarray,
    network: Any,
) -> Literal["real", "spoof", "uncertain"]:
    if face_crop.size == 0:
        raise ValueError("Face crop is empty.")

    resized = cv2.resize(face_crop, (128, 128))
    rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32)
    normalized = (rgb - PAD_MEAN) / PAD_SCALE
    network.setInput(np.transpose(normalized, (2, 0, 1))[None, ...])
    scores = np.asarray(network.forward(), dtype=np.float32).reshape(-1)
    if scores.size != 2 or not np.isfinite(scores).all():
        raise RuntimeError("Presentation-attack model returned invalid output.")
    if scores[1] > scores[0]:
        return "spoof"
    if scores[0] > scores[1]:
        return "real"
    return "uncertain"


def analyze_turn_sequence(
    faces: list[np.ndarray | None],
    prompt: str,
) -> Literal[
    "movement_observed",
    "movement_not_observed",
    "uncertain",
    "not_run",
]:
    if len(faces) != 3 or prompt != "turn_head":
        return "not_run"

    pose_offsets: list[float] = []
    for face in faces:
        if face is None:
            return "uncertain"
        landmarks = np.asarray(face[4:14], dtype=np.float32).reshape(5, 2)
        eye_distance = float(np.linalg.norm(landmarks[0] - landmarks[1]))
        if not np.isfinite(eye_distance) or eye_distance < 1:
            return "uncertain"
        eye_center_x = float((landmarks[0, 0] + landmarks[1, 0]) / 2)
        nose_x = float(landmarks[2, 0])
        pose_offsets.append((nose_x - eye_center_x) / eye_distance)

    turn_delta = abs(pose_offsets[1] - pose_offsets[0])
    return_delta = abs(pose_offsets[2] - pose_offsets[0])
    # This heuristic is advisory until calibrated on consented local data.
    if turn_delta < PAD_TURN_MIN_DELTA:
        return "movement_not_observed"
    if return_delta <= PAD_TURN_RETURN_TOLERANCE:
        return "movement_observed"
    return "uncertain"


def main() -> int:
    request = read_request()
    action = request.get("action")
    requested_frames = request.get("frames")
    frames: list[np.ndarray] | None = None
    if requested_frames is not None:
        if (
            not isinstance(requested_frames, list)
            or len(requested_frames) != 3
            or any(not isinstance(frame, str) or len(frame) > 1_500_000 for frame in requested_frames)
        ):
            print(json.dumps({"error": "INVALID_IMAGE"}))
            return 0
        decoded_frames = [decode_image(frame) for frame in requested_frames]
        if any(frame is None for frame in decoded_frames):
            print(json.dumps({"error": "INVALID_IMAGE"}))
            return 0
        frames = [frame for frame in decoded_frames if frame is not None]

    image = frames[0] if frames else decode_image(request.get("image"))
    if image is None:
        print(json.dumps({"error": "INVALID_IMAGE"}))
        return 0

    configured_model_dir = os.environ.get("STUDENT_BIOMETRIC_MODEL_DIR")
    model_dir = (
        Path(configured_model_dir).resolve()
        if configured_model_dir
        else Path(__file__).resolve().parents[2] / "models"
    )
    detector_path = model_dir / "face_detection_yunet_2023mar.onnx"
    recognizer_path = model_dir / "face_recognition_sface_2021dec.onnx"
    if not detector_path.is_file() or not recognizer_path.is_file():
        raise RuntimeError("Biometric model files are not installed.")
    if action not in ("embed", "match"):
        raise ValueError("Unsupported biometric action.")
    pad_network = None
    if action == "match":
        pad_model_path = model_dir / "anti-spoof-mn3.onnx"
        if not pad_model_path.is_file():
            raise RuntimeError("Presentation-attack model is not installed.")
        pad_network = cv2.dnn.readNetFromONNX(str(pad_model_path))

    detector = cv2.FaceDetectorYN.create(
        str(detector_path),
        "",
        (320, 320),
        0.9,
        0.3,
        5000,
    )
    recognizer = cv2.FaceRecognizerSF.create(str(recognizer_path), "")
    frame_faces: list[np.ndarray | None] = []
    frame_features: list[np.ndarray] = []
    if frames:
        extracted = [extract_feature(frame, detector, recognizer) for frame in frames]
        frame_errors = [result[0] for result in extracted if result[0]]
        if frame_errors:
            print(json.dumps({"error": frame_errors[0]}))
            return 0
        extracted_features = [result[1] for result in extracted]
        frame_faces = [result[2] for result in extracted]
        if any(value is None for value in extracted_features + frame_faces):
            raise RuntimeError("Face sequence analysis returned incomplete detections.")
        frame_features = [value for value in extracted_features if value is not None]
        feature = frame_features[0]
        face = frame_faces[0]
    else:
        error, feature, face = extract_feature(image, detector, recognizer)
        if error:
            print(json.dumps({"error": error}))
            return 0
        if feature is not None:
            frame_features = [feature]
    if feature is None:
        raise RuntimeError("Face feature extraction returned no result.")

    if action == "embed":
        print(json.dumps({"embedding": feature.tolist()}))
        return 0

    template = request.get("template")
    if (
        not isinstance(template, list)
        or len(template) != 128
        or any(not isinstance(value, (int, float)) for value in template)
    ):
        print(json.dumps({"error": "INVALID_TEMPLATE"}))
        return 0

    reference = np.asarray(template, dtype=np.float32)
    reference_norm = float(np.linalg.norm(reference))
    if not np.isfinite(reference_norm) or reference_norm == 0:
        print(json.dumps({"error": "INVALID_TEMPLATE"}))
        return 0
    normalized_reference = reference / reference_norm
    frame_similarities = [float(np.dot(f, normalized_reference)) for f in frame_features]
    if len(frame_similarities) == 3:
        # Strict Face-ID continuity: frontal frames [0] & [2] must both match strongly,
        # and pose frame [1] cannot swap in another person.
        frontal_min = min(frame_similarities[0], frame_similarities[2])
        cosine = min(frontal_min, frame_similarities[1] + 0.06)
    else:
        cosine = frame_similarities[0]
    if not np.isfinite(cosine):
        raise RuntimeError("Face similarity calculation failed.")
    if face is None or pad_network is None:
        raise RuntimeError("Presentation-attack analysis could not run.")
    active_images = frames or [image]
    active_faces = frame_faces if frames else [face]
    pad_predictions = [
        predict_presentation_attack(crop_detected_face(frame, detected_face), pad_network)
        for frame, detected_face in zip(active_images, active_faces)
        if detected_face is not None
    ]
    if len(pad_predictions) != len(active_images):
        raise RuntimeError("Presentation-attack analysis returned incomplete results.")
    if "spoof" in pad_predictions:
        pad_prediction = "spoof"
    elif "uncertain" in pad_predictions:
        pad_prediction = "uncertain"
    else:
        pad_prediction = "real"
    prompt_val = str(request.get("livenessPrompt") or request.get("liveness_prompt") or "")
    motion_sequence = (
        analyze_turn_sequence(frame_faces, prompt_val)
        if frames
        else "not_run"
    )
    print(json.dumps({
        "cosine_similarity": cosine,
        "pad_prediction": pad_prediction,
        "pad_model_version": PAD_MODEL_VERSION,
        "motion_sequence": motion_sequence,
    }))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, json.JSONDecodeError):
        print(json.dumps({"error": "INVALID_REQUEST"}))
        raise SystemExit(2)
