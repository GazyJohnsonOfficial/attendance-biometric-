import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export class BiometricEncryptionConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BiometricEncryptionConfigurationError";
  }
}

export class BiometricEncryptionKeyUnavailableError extends Error {
  constructor(keyVersion: string) {
    super(`No biometric encryption key is configured for version ${keyVersion}.`);
    this.name = "BiometricEncryptionKeyUnavailableError";
  }
}

export interface EncryptedBiometricPayload {
  ciphertext: string;
  keyVersion: string;
}

function getEncryptionKey(
  requestedVersion?: string,
): { key: Buffer; keyVersion: string } {
  const keyHex = process.env.BIOMETRIC_ENCRYPTION_KEY?.trim();
  if (!keyHex || !/^[0-9a-f]{64}$/i.test(keyHex)) {
    throw new BiometricEncryptionConfigurationError(
      "BIOMETRIC_ENCRYPTION_KEY must be configured as a 64-character hexadecimal key.",
    );
  }

  const keyVersion =
    process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION?.trim() || "v1";
  if (!/^[a-zA-Z0-9._-]{1,32}$/.test(keyVersion)) {
    throw new BiometricEncryptionConfigurationError(
      "BIOMETRIC_ENCRYPTION_KEY_VERSION is invalid.",
    );
  }

  if (!requestedVersion || requestedVersion === keyVersion) {
    return { key: Buffer.from(keyHex, "hex"), keyVersion };
  }

  const keyringText = process.env.BIOMETRIC_ENCRYPTION_KEYRING?.trim();
  if (!keyringText) {
    throw new BiometricEncryptionKeyUnavailableError(requestedVersion);
  }
  let keyring: unknown;
  try {
    keyring = JSON.parse(keyringText);
  } catch {
    throw new BiometricEncryptionConfigurationError(
      "BIOMETRIC_ENCRYPTION_KEYRING must be a JSON object of key versions to hexadecimal keys.",
    );
  }
  if (
    typeof keyring !== "object" ||
    keyring === null ||
    Array.isArray(keyring)
  ) {
    throw new BiometricEncryptionConfigurationError(
      "BIOMETRIC_ENCRYPTION_KEYRING must be a JSON object.",
    );
  }
  const historicalKey = (keyring as Record<string, unknown>)[requestedVersion];
  if (typeof historicalKey !== "string" || !/^[0-9a-f]{64}$/i.test(historicalKey)) {
    throw new BiometricEncryptionKeyUnavailableError(requestedVersion);
  }
  return {
    key: Buffer.from(historicalKey, "hex"),
    keyVersion: requestedVersion,
  };
}

export function assertBiometricEncryptionConfigured(): void {
  getEncryptionKey();
}

export function encryptBiometricPayload(
  plaintext: Buffer,
  context: string,
): EncryptedBiometricPayload {
  const { key, keyVersion } = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: [
      iv.toString("base64url"),
      tag.toString("base64url"),
      encrypted.toString("base64url"),
    ].join("."),
    keyVersion,
  };
}

export function decryptBiometricPayload(
  ciphertext: string,
  keyVersion: string,
  context: string,
): Buffer {
  const configured = getEncryptionKey(keyVersion);

  const parts = ciphertext.split(".");
  if (
    parts.length !== 3 ||
    parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))
  ) {
    throw new Error("Encrypted biometric payload has an invalid format.");
  }

  const [iv, tag, encrypted] = parts.map((part) =>
    Buffer.from(part, "base64url"),
  );
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Encrypted biometric payload has invalid parameters.");
  }

  const decipher = createDecipheriv("aes-256-gcm", configured.key, iv);
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}
