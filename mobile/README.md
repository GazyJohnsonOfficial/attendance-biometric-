# Student Mobile App (Android / Flutter)
**Biometric Class Attendance System · Specification Build v1.1**

This is the standalone student mobile app built strictly according to the architecture specified in Section 4.2 and Section 9.1 of the development document.

---

### Student App Features
1. **S1 Login**: Student sign-in by index number and password with lockout protection.
2. **S2 Register**: Full name, index number, active department selection, and university email, followed by a phone-number step before email OTP verification. The verified registration saves the phone number with the account, then collects password confirmation and biometric consent. Registration does not require an existing lecturer roster; only matching classes in the selected department appear.
3. **Phone Setup**: Collects a phone number for existing accounts that do not yet have one, before face enrollment.
4. **S3 Face Capture**: 4-step guided enrollment poses (center, turn left, turn right, blink) creating the encrypted reference template.
5. **S4 My Classes**: Enrolled courses from lecturer rosters, class details even when attendance is closed, and periodic refresh of session and attendance information.
6. **S5 Photo Request**: Student privacy approval/rejection when a lecturer uploads an index with an unverified email.
7. **S6 Join Session**: Course details, signed student-app QR scanning, or session-code entry with student identity confirmation.
8. **S7 Selfie & Liveness**: Wide-frame camera capture with classroom background, randomized on-device liveness prompts, 60s countdown, and GPS accuracy checking.
9. **S8 Result**: "Present" or "Sent to lecturer for review" with plain-language reasons.
10. **S9 History**: Course attendance percentage vs 75% institutional threshold and session logs.
11. **Offline check-in**: Not recorded while offline. The app does not queue or report attendance until the server confirms the submission.
12. **S11 Profile**: Reference photo status, bound phone status, re-capture photo, and request new phone re-bind flow.
13. **S12 Dispute**: "This index number is mine" claim workflow for in-person administrative resolution.
14. **Notifications & settings**: Class announcements, student photo requests, and app-wide text-size preferences.
15. **Sign-in persistence**: Securely stored student sessions are restored on app restart; explicit logout clears local credentials.

---

### Prerequisites
- **Flutter SDK**: `>= 3.16.0` (Dart `>= 3.2.0`)
- **Android Studio / Android SDK**: API Level 26+ (Android 8.0+)
- **Device**: Android phone with front camera (supports 2 GB RAM budget devices)

---

### How to Run Locally

1. **Install dependencies**:
   ```bash
   cd mobile
   flutter pub get
   ```

2. **Configure API Endpoint**:
   Edit `lib/services/api_service.dart` or pass via environment variable:
   ```dart
   String baseUrl = 'https://your-api-domain.com/api';
   ```

3. **Run on connected Android device or emulator**:
   ```bash
   flutter run
   ```

4. **Build Release APK**:
   ```bash
   flutter build apk --release
   ```
   The generated APK will be at `build/app/outputs/flutter-apk/app-release.apk` (under 30 MB).

### Firebase push notifications

The app registers and refreshes its Firebase Cloud Messaging token after student
login or registration, and removes that token on logout. To enable it:

1. Create Android (application ID `com.school.attendance.student`) and, if
   needed, iOS apps in your Firebase project.
2. Create an ignored `mobile/.firebase-config.json` with the Firebase app
   values below. Use the Android/iOS app IDs for the corresponding Firebase
   app; never put the server service-account key in this file.
   ```json
   {
     "FIREBASE_API_KEY": "your-public-firebase-api-key",
     "FIREBASE_MESSAGING_SENDER_ID": "your-sender-id",
     "FIREBASE_PROJECT_ID": "your-project-id",
     "FIREBASE_ANDROID_APP_ID": "your-android-app-id",
     "FIREBASE_IOS_APP_ID": "your-ios-app-id",
     "FIREBASE_IOS_BUNDLE_ID": "your-ios-bundle-id"
   }
   ```
3. Configure the API server with either `FIREBASE_SERVICE_ACCOUNT_JSON` or
   `GOOGLE_APPLICATION_CREDENTIALS`, and set `FIREBASE_PROJECT_ID` if using
   Application Default Credentials.
4. Restart the API server and build the student app with
   `flutter build apk --dart-define-from-file=.firebase-config.json`. Push
   delivery is reported as unavailable until both app and server credentials
   are set up.
