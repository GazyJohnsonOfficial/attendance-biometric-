import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type ServiceAccount,
} from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";

export type PushDeliveryStatus =
  | "sent"
  | "partial"
  | "failed"
  | "not_configured"
  | "no_recipients";

export interface PushDeliveryResult {
  status: PushDeliveryStatus;
  sent: number;
  failed: number;
  invalidTokens: string[];
  error?: string;
}

interface PushMessage {
  tokens: string[];
  title: string;
  body: string;
  data: Record<string, string>;
}

const INVALID_TOKEN_CODES = new Set([
  "messaging/invalid-registration-token",
  "messaging/registration-token-not-registered",
]);

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }

  if (!value || typeof value !== "object") {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must be a service account object.");
  }

  const account = value as Record<string, unknown>;
  const projectId = account.project_id;
  const clientEmail = account.client_email;
  const privateKey = account.private_key;
  if (
    typeof projectId !== "string" ||
    typeof clientEmail !== "string" ||
    typeof privateKey !== "string"
  ) {
    throw new Error("Firebase service account is missing required fields.");
  }

  return {
    projectId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, "\n"),
  };
}

function getFirebaseApp() {
  const existing = getApps().find((app) => app.name === "rollcallgo-fcm");
  if (existing) return existing;

  const serviceAccount = readServiceAccount();
  if (serviceAccount) {
    return initializeApp(
      { credential: cert(serviceAccount), projectId: serviceAccount.projectId },
      "rollcallgo-fcm",
    );
  }

  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!credentialsPath) return null;

  return initializeApp(
    {
      credential: applicationDefault(),
      projectId: process.env.FIREBASE_PROJECT_ID?.trim() || undefined,
    },
    "rollcallgo-fcm",
  );
}

export function isFirebasePushConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim(),
  );
}

export async function sendFirebasePush(
  message: PushMessage,
): Promise<PushDeliveryResult> {
  const tokens = [...new Set(message.tokens.filter(Boolean))];
  if (tokens.length === 0) {
    return { status: "no_recipients", sent: 0, failed: 0, invalidTokens: [] };
  }

  try {
    const app = getFirebaseApp();
    if (!app) {
      return {
        status: "not_configured",
        sent: 0,
        failed: tokens.length,
        invalidTokens: [],
        error: "Firebase credentials are not configured.",
      };
    }

    const messaging = getMessaging(app);
    let sent = 0;
    let failed = 0;
    const invalidTokens: string[] = [];

    for (let offset = 0; offset < tokens.length; offset += 500) {
      const batch = tokens.slice(offset, offset + 500);
      const result = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: { title: message.title, body: message.body },
        data: message.data,
        android: { priority: "high" },
      });

      sent += result.successCount;
      failed += result.failureCount;
      result.responses.forEach((response, index) => {
        if (
          !response.success &&
          response.error &&
          INVALID_TOKEN_CODES.has(response.error.code)
        ) {
          invalidTokens.push(batch[index]!);
        }
      });
    }

    return {
      status: failed === 0 ? "sent" : sent === 0 ? "failed" : "partial",
      sent,
      failed,
      invalidTokens,
    };
  } catch (error) {
    return {
      status: "failed",
      sent: 0,
      failed: tokens.length,
      invalidTokens: [],
      error: error instanceof Error ? error.message : "Firebase push delivery failed.",
    };
  }
}
