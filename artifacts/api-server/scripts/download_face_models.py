from __future__ import annotations

import hashlib
import os
import tempfile
import urllib.request
from pathlib import Path


MODELS = (
    {
        "repository": "opencv/face_detection_yunet",
        "revision": "3cc26e7f1014a5ee5d74a42acee58bafc9d0a310",
        "filename": "face_detection_yunet_2023mar.onnx",
        "size": 232589,
        "sha256": "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    },
    {
        "repository": "opencv/face_recognition_sface",
        "revision": "3d7082438a6e4551e840c9b2bb60b71e8da4b524",
        "filename": "face_recognition_sface_2021dec.onnx",
        "size": 38696353,
        "sha256": "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    },
    {
        "url": "https://storage.openvinotoolkit.org/repositories/open_model_zoo/public/2022.1/anti-spoof-mn3/anti-spoof-mn3.onnx",
        "filename": "anti-spoof-mn3.onnx",
        "size": 12270179,
        "sha384": "6de4534964b723397b3e8c995cadcf43bc007cc2f9930b95ae25f76adccece5d1d4d058d0b15117b9e4a9f758424f92a",
    },
)


def download_model(model: dict[str, str | int], destination_dir: Path) -> None:
    filename = str(model["filename"])
    destination = destination_dir / filename
    expected_size = int(model["size"])
    hash_algorithm = "sha384" if "sha384" in model else "sha256"
    expected_hash = str(model[hash_algorithm])

    if destination.exists():
        digest = hashlib.new(hash_algorithm, destination.read_bytes()).hexdigest()
        if destination.stat().st_size == expected_size and digest == expected_hash:
            print(f"Verified existing model: {filename}")
            return

    url = str(model.get("url") or (
        f"https://huggingface.co/{model['repository']}/resolve/"
        f"{model['revision']}/{filename}?download=true"
    ))
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "attendance-biometric-local-model-setup/1.0"},
    )
    file_descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{filename}.",
        suffix=".download",
        dir=destination_dir,
    )
    temporary_path = Path(temporary_name)
    digest = hashlib.new(hash_algorithm)
    received = 0

    try:
        with os.fdopen(file_descriptor, "wb") as target:
            with urllib.request.urlopen(request, timeout=60) as response:
                while chunk := response.read(1024 * 1024):
                    received += len(chunk)
                    if received > expected_size:
                        raise ValueError(f"Unexpected model size for {filename}.")
                    digest.update(chunk)
                    target.write(chunk)

        if received != expected_size or digest.hexdigest() != expected_hash:
            raise ValueError(f"Model integrity check failed for {filename}.")
        temporary_path.replace(destination)
        print(f"Downloaded and verified model: {filename}")
    finally:
        temporary_path.unlink(missing_ok=True)


def main() -> None:
    destination_dir = Path(__file__).resolve().parents[1] / "models"
    destination_dir.mkdir(parents=True, exist_ok=True)
    for model in MODELS:
        download_model(model, destination_dir)


if __name__ == "__main__":
    main()
