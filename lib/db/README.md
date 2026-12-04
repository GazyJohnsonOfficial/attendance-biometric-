# Database schema

The Drizzle schema is in `src/schema`. Copy the root `.env.example` to
`.env.local` and set `DATABASE_URL` before using database commands. `.env.local`
is ignored by Git. `generate` creates a versioned migration from schema
changes; `migrate` applies migrations to a database.

The initial migration creates the existing attendance tables and the student
identity tables. For a new database, use `migrate` to establish the schema.
Databases that were already provisioned with `push` have no migration baseline;
continue using `push` for those databases unless their existing schema has been
baselined first. Do not apply the initial migration directly to an already
provisioned database.

The API allows an in-memory database fallback only outside production. A
production process must have a valid `DATABASE_URL` and must stop rather than
start with non-persistent storage. It also requires a stable
`AUTH_SESSION_SECRET` and `SESSION_SECRET` of at least 32 bytes; keep them
consistent across API instances so admin, lecturer, and student sessions and
lecturer-generated attendance codes remain verifiable. Configure
`AUTH_SESSION_SECRET` locally whenever `DATABASE_URL` is set so persisted
sessions remain valid across restarts.

Student registration sends verification codes through SMTP when configured with
`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, and `SMTP_PASS`. Local
development may use a preview code only when SMTP is not configured. Production
registration fails closed if SMTP is unavailable; do not enable development
mode in production.

Set a stable `SESSION_SECRET` locally and in each server environment so
lecturer-generated rotating attendance codes remain verifiable by the student
API. Do not rely on the process-random development fallback across restarts.

Administrator policy approvals and lecturer course/location requests are stored
in PostgreSQL. If the local attendance snapshot contains these queues, apply the
new migration and run
`pnpm --filter @workspace/api-server import-local-approval-queues` with the
verified `DATABASE_URL` before starting the updated app. Student dispute and
device/photo queues remain outside this migration.

## Self-hosted student face matching

The API uses OpenCV Zoo YuNet for face detection and SFace for feature
extraction. It also runs Open Model Zoo's `anti-spoof-mn3` classifier as an
advisory presentation-attack signal during online check-in. The model files
are downloaded by `artifacts/api-server/scripts/download_face_models.py`, which
checks each file's expected size and cryptographic checksum before making it
available. YuNet's model directory is MIT-licensed, SFace's is Apache-2.0
licensed, and anti-spoof-mn3's
[pinned Open Model Zoo metadata](https://github.com/openvinotoolkit/open_model_zoo/blob/af810de42bcf460a18610481f639dcdc86249e69/models/public/anti-spoof-mn3/model.yml)
points to Apache-2.0.
The model files are ignored by Git and are not included in the repository.

The anti-spoof model is pinned to the Open Model Zoo 2022.1 artifact
[`anti-spoof-mn3.onnx`](https://storage.openvinotoolkit.org/repositories/open_model_zoo/public/2022.1/anti-spoof-mn3/anti-spoof-mn3.onnx)
(12,270,179 bytes; SHA-384
`6de4534964b723397b3e8c995cadcf43bc007cc2f9930b95ae25f76adccece5d1d4d058d0b15117b9e4a9f758424f92a`).
Its model card describes a MobileNetV3 classifier trained on CelebA-Spoof;
the [original project](https://github.com/kprokofi/light-weight-face-anti-spoofing)
reports 3.8% ACER on CelebA-Spoof and 16.33% ACER on LCC_FASD. These results do
not validate performance for this institution, population, cameras, or attack
types. A model prediction is stored only as an advisory class and never
establishes liveness or automatically approves attendance.
The mobile flow submits a nonce-bound sequence of three still images: neutral,
head turned, and returned to neutral. The server checks for a coarse pose change
across the sequence, but its heuristic is uncalibrated and does not prove active
liveness or prevent replay attacks.

From `artifacts/api-server`, install the pinned Python dependency and download
the models:

```powershell
python -m pip install -r biometrics-requirements.txt
python scripts\download_face_models.py
```

Set `BIOMETRIC_ENCRYPTION_KEY` in the ignored `.env.local` file to a private
32-byte key encoded as 64 hexadecimal characters. Generate one locally with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
Set `BIOMETRIC_ENCRYPTION_KEY_VERSION` when rotating keys, and provide previous
version-to-key mappings in `BIOMETRIC_ENCRYPTION_KEYRING` as a JSON object so
existing templates remain decryptable. Never commit or log these keys.

Registration images are processed in memory and discarded after creating an
AES-256-GCM encrypted template. Check-in images that require review are stored
encrypted for 30 days and removed by the API's hourly retention cleanup.
Students can revoke consent through the authenticated API; revocation deletes
their template and retained check-in images. Do not interpret a face match or
the unvalidated anti-spoof prediction as proof of liveness: student check-ins
remain `needs_review` until presentation-attack detection has been independently
validated using representative, consented local evaluation and the review
workflow is ready. This restriction applies to biometric selfie check-ins;
manual check-in workflows have their own review rules.
The current SFace cosine threshold of `0.363` is OpenCV's reported LFW reference
threshold, not a validated institutional threshold or an accuracy guarantee.
See the [OpenCV face-recognition documentation](https://docs.opencv.org/4.13.0/d0/dd4/tutorial_dnn_face.html#autotoc_md380).

The consent notice is versioned as `student-attendance-v4` and discloses the
three-image sequence and self-hosted analysis; older accounts must explicitly
accept the current notice before using biometric check-in. Review the
institution's legal and privacy obligations before collecting or evaluating
biometric data.
