# Project Architecture & Quickstart Guide
**Biometric Attendance Pilot (Specification v1.1 Implementation)**

This repository contains the complete full-stack implementation of the Biometric Class Attendance Management System, including the Lecturer/Admin Web Console, the Express API Server, and the Student Android Mobile App (Flutter).

---

## 1. Quick Start Commands

### A. Run Web Dashboard & Backend API Server (Port 3000)
```bash
cmd.exe /c "pnpm run dev"
```
- **Web App**: `http://localhost:3000` (Lecturer Dashboard & Admin Console)
- **API Base**: `http://localhost:3000/api`
- **Health Check**: `http://localhost:3000/api/health`
- **Storage Mode**: Runs automatically with the in-memory store for instant zero-dependency testing. To persist to PostgreSQL, provide `DATABASE_URL` in `.env`.

### B. Build Web Client for Production
```bash
cmd.exe /c "pnpm run build"
```
Generates production assets into `dist/`.

### C. Run Student Mobile App (Android / Flutter)
```bash
cd mobile
flutter pub get
flutter analyze
flutter run
```
- Implements all 12 target screens from Section 9.1 of the design document.
- Zero analysis issues detected (`flutter analyze` passes with 0 warnings/errors).

---

## 2. Implemented Features & Verification Pipeline

- **12 Mobile Screens (Dart/Flutter)**:
  - `S1` Login, `S2` Registration with Act 843 biometric consent & institutional email OTP.
  - `S3` 4-pose Face Capture enrollment.
  - `S4` My Classes with enrolled courses and session indicators.
  - `S5` Student Photo Approval / Release requests.
  - `S6` QR scanning & 6-character rotating HMAC-SHA256 session code entry.
  - `S7` Wide-frame selfie liveness prompts with GPS geofence validation.
  - `S8` Real-time attendance decisions (`Present` vs. `Needs Review`).
  - `S9` Attendance history against the institutional 75% exam qualification threshold.
  - `S10` Encrypted offline queue for zero-network lecture halls.
  - `S11` Profile and device re-binding requests.
  - `S12` Index number dispute resolution workflow.

- **Lecturer & Admin Dashboard (React + TypeScript + Vite)**:
  - Roster preview & fuzzy column mapping from Excel / CSV spreadsheets.
  - Rotating dynamic session QR code display (refreshes every 30s).
  - Manual review queue with override capabilities (`Confirm` / `Dispute`).
  - PDF & Excel attendance report export.
  - Institutional administrative console for index disputes and re-binding requests.

---

## 3. Technology Stack Alignment

- **Web Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Radix UI.
- **Backend API**: Express 5, Drizzle ORM, Zod, OpenAPI Orval codegen.
- **Mobile Client**: Flutter 3 (Android API 26+), Google ML Kit Face Detection, Mobile Scanner, Geolocator.
- **Storage**: In-memory demo store (default) & PostgreSQL with Drizzle migrations.
