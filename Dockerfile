# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    STUDENT_BIOMETRIC_PYTHON=python3 \
    STUDENT_BIOMETRIC_MODEL_DIR=/app/artifacts/api-server/models

# Install Python 3 runtime + OpenCV headless runtime library for self-hosted Face-ID / PAD
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 \
      python3-pip \
      libglib2.0-0 \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable

WORKDIR /app

# Install Python biometric dependencies first for Docker layer caching
COPY artifacts/api-server/src/biometrics/requirements.txt ./artifacts/api-server/src/biometrics/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r artifacts/api-server/src/biometrics/requirements.txt

# Copy Node workspace manifests & install JS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY artifacts ./artifacts
COPY lib ./lib
COPY scripts ./scripts

RUN pnpm install --frozen-lockfile --ignore-scripts

# Copy frontend + server sources and build the lecturer/admin portal
COPY index.html server.ts tsconfig.json tsconfig.base.json vite.config.mjs ./
COPY src ./src

RUN pnpm build

# Verify Python biometrics + ONNX models are intact inside the container
RUN python3 -c "import cv2, numpy; from pathlib import Path; d = Path('/app/artifacts/api-server/models'); assert all((d / f).is_file() for f in ('face_detection_yunet_2023mar.onnx', 'face_recognition_sface_2021dec.onnx', 'anti-spoof-mn3.onnx')), 'Missing biometric ONNX models'; assert hasattr(cv2, 'FaceDetectorYN') and hasattr(cv2, 'FaceRecognizerSF'); print('Biometric container check OK:', cv2.__version__)"

EXPOSE 3000

CMD ["node", "--import", "tsx", "server.ts"]
