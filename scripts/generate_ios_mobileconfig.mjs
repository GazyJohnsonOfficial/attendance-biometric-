import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

const rawUrl =
  process.argv[2]?.trim() ||
  process.env.STUDENT_APP_URL?.trim() ||
  "https://attendance-biometric-jv0q.onrender.com/student";

const normalizedUrl = rawUrl.replace(/\/+$/, "");
const iconPath = path.resolve(rootDir, "mobile", "web", "icons", "Icon-512.png");
const outDir = path.resolve(rootDir, "mobile", "distribution");
const outPath = path.resolve(outDir, "Rollcallgo.mobileconfig");

if (!fs.existsSync(iconPath)) {
  throw new Error(`Missing iOS Web Clip icon at ${iconPath}`);
}

const iconBase64 = fs.readFileSync(iconPath).toString("base64");
const wrappedIconBase64 = (iconBase64.match(/.{1,76}/g) ?? []).join("\n        ");

function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>Icon</key>
      <data>
        ${wrappedIconBase64}
      </data>
      <key>IgnoreManifestScope</key>
      <false/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>Rollcallgo</string>
      <key>PayloadDescription</key>
      <string>Installs the Rollcallgo Student Attendance Web App on your iPhone Home Screen.</string>
      <key>PayloadDisplayName</key>
      <string>Rollcallgo Student</string>
      <key>PayloadIdentifier</key>
      <string>com.school.attendance.student.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>4E86D6D1-5C9A-4B8F-9E2E-8A77C51F1001</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapeXml(normalizedUrl)}</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Adds Rollcallgo Student Attendance to your Home Screen for biometric class check-in.</string>
  <key>PayloadDisplayName</key>
  <string>Rollcallgo Student App</string>
  <key>PayloadIdentifier</key>
  <string>com.school.attendance.student.profile</string>
  <key>PayloadOrganization</key>
  <string>Rollcallgo</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>4E86D6D1-5C9A-4B8F-9E2E-8A77C51F1000</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, xml, "utf8");
console.log(`Generated ${outPath} -> ${normalizedUrl}`);
