import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import {
  BiometricEncryptionConfigurationError,
  BiometricEncryptionKeyUnavailableError,
  decryptBiometricPayload,
  encryptBiometricPayload,
} from "./studentBiometricCrypto";

const originalKey = process.env.BIOMETRIC_ENCRYPTION_KEY;
const originalVersion = process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION;
const originalKeyring = process.env.BIOMETRIC_ENCRYPTION_KEYRING;

before(() => {
  process.env.BIOMETRIC_ENCRYPTION_KEY = "a".repeat(64);
  process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION = "test-v1";
  delete process.env.BIOMETRIC_ENCRYPTION_KEYRING;
});

after(() => {
  if (originalKey === undefined) {
    delete process.env.BIOMETRIC_ENCRYPTION_KEY;
  } else {
    process.env.BIOMETRIC_ENCRYPTION_KEY = originalKey;
  }
  if (originalVersion === undefined) {
    delete process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION;
  } else {
    process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION = originalVersion;
  }
  if (originalKeyring === undefined) {
    delete process.env.BIOMETRIC_ENCRYPTION_KEYRING;
  } else {
    process.env.BIOMETRIC_ENCRYPTION_KEYRING = originalKeyring;
  }
});

test("encrypted biometric payload round-trips with its associated context", () => {
  const plaintext = Buffer.from("template-data");
  const encrypted = encryptBiometricPayload(
    plaintext,
    "student-template:student-123",
  );

  assert.notEqual(encrypted.ciphertext, plaintext.toString("utf8"));
  assert.equal(encrypted.keyVersion, "test-v1");
  assert.deepEqual(
    decryptBiometricPayload(
      encrypted.ciphertext,
      encrypted.keyVersion,
      "student-template:student-123",
    ),
    plaintext,
  );
});

test("encrypted biometric payload cannot be moved to another record context", () => {
  const encrypted = encryptBiometricPayload(
    Buffer.from("checkin-image"),
    "checkin-evidence:record-1",
  );

  assert.throws(() =>
    decryptBiometricPayload(
      encrypted.ciphertext,
      encrypted.keyVersion,
      "checkin-evidence:record-2",
    ),
  );
});

test("encrypted registration portraits are bound to their student", () => {
  const portrait = Buffer.from("student-registration-photo");
  const encrypted = encryptBiometricPayload(
    portrait,
    "student-portrait:student-123",
  );

  assert.deepEqual(
    decryptBiometricPayload(
      encrypted.ciphertext,
      encrypted.keyVersion,
      "student-portrait:student-123",
    ),
    portrait,
  );
  assert.throws(() =>
    decryptBiometricPayload(
      encrypted.ciphertext,
      encrypted.keyVersion,
      "student-portrait:student-456",
    ),
  );
});

test("encryption fails closed when the key is not configured", () => {
  delete process.env.BIOMETRIC_ENCRYPTION_KEY;
  assert.throws(
    () => encryptBiometricPayload(Buffer.from("template"), "student-template"),
    BiometricEncryptionConfigurationError,
  );
  process.env.BIOMETRIC_ENCRYPTION_KEY = "a".repeat(64);
});

test("historical template keys can be supplied through the keyring", () => {
  process.env.BIOMETRIC_ENCRYPTION_KEY = "b".repeat(64);
  process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION = "old-v1";
  const encrypted = encryptBiometricPayload(
    Buffer.from("historical-template"),
    "student-template:student-456",
  );

  process.env.BIOMETRIC_ENCRYPTION_KEY = "a".repeat(64);
  process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION = "test-v1";
  process.env.BIOMETRIC_ENCRYPTION_KEYRING = JSON.stringify({
    "old-v1": "b".repeat(64),
  });
  assert.equal(
    decryptBiometricPayload(
      encrypted.ciphertext,
      encrypted.keyVersion,
      "student-template:student-456",
    ).toString("utf8"),
    "historical-template",
  );
});

test("decryption fails explicitly when its historical key is unavailable", () => {
  delete process.env.BIOMETRIC_ENCRYPTION_KEYRING;
  process.env.BIOMETRIC_ENCRYPTION_KEY = "b".repeat(64);
  process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION = "old-v1";
  const encrypted = encryptBiometricPayload(
    Buffer.from("historical-template"),
    "student-template:student-789",
  );

  process.env.BIOMETRIC_ENCRYPTION_KEY = "a".repeat(64);
  process.env.BIOMETRIC_ENCRYPTION_KEY_VERSION = "test-v1";
  assert.throws(
    () =>
      decryptBiometricPayload(
        encrypted.ciphertext,
        encrypted.keyVersion,
        "student-template:student-789",
      ),
    BiometricEncryptionKeyUnavailableError,
  );
});
