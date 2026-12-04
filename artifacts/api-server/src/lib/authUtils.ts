import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { Request, RequestHandler, Response } from "express";
import { db, studentAccountsTable, studentSessionsTable } from "@workspace/db";
import {
  hasDatabaseConnection,
  memoryStore,
  type StoredAuthSession,
} from "./attendanceStore";
import {
  deleteAuthSessionRecord,
  deleteUserAuthSessionRecords,
  persistAuthSessionRecord,
} from "./authSessions";

export interface AuthenticatedStudent {
  id: string;
  indexNumber: string;
  fullName: string;
  email: string;
  department: string | null;
}

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      authSession?: StoredAuthSession;
      student?: AuthenticatedStudent;
    }
  }
}

const EPHEMERAL_SESSION_SECRET = randomBytes(32).toString("hex");
const CONFIGURED_SESSION_SECRET = process.env.AUTH_SESSION_SECRET?.trim();
export const AUTH_SESSION_COOKIE_NAME = "rollcallgo_session";
const AUTH_SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api",
};

if (
  (process.env.NODE_ENV === "production" || process.env.DATABASE_URL) &&
  (!CONFIGURED_SESSION_SECRET || Buffer.byteLength(CONFIGURED_SESSION_SECRET) < 32)
) {
  throw new Error(
    "AUTH_SESSION_SECRET must be configured with at least 32 bytes when using persistent sessions.",
  );
}

function getSessionSecret(): string {
  return CONFIGURED_SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
}

export function setAuthSessionCookie(
  res: Response,
  token: string,
  maxAge: number,
): void {
  res.cookie(AUTH_SESSION_COOKIE_NAME, token, {
    ...AUTH_SESSION_COOKIE_OPTIONS,
    maxAge,
  });
}

export function clearAuthSessionCookie(res: Response): void {
  res.clearCookie(AUTH_SESSION_COOKIE_NAME, AUTH_SESSION_COOKIE_OPTIONS);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (actualBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function verifyPasscodeConstantTime(input: string, configured: string): boolean {
  const inputDigest = createHash("sha256").update(input, "utf8").digest();
  const expectedDigest = createHash("sha256").update(configured, "utf8").digest();
  return timingSafeEqual(inputDigest, expectedDigest);
}

function signTokenId(tokenId: string): string {
  return createHmac("sha256", getSessionSecret()).update(tokenId).digest("hex");
}

function getVerifiedTokenId(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [tokenId, providedSig] = parts;
  if (
    !tokenId ||
    !providedSig ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tokenId)
  ) {
    return null;
  }

  const expectedSig = signTokenId(tokenId);
  try {
    const providedBuf = Buffer.from(providedSig, "hex");
    const expectedBuf = Buffer.from(expectedSig, "hex");
    if (providedBuf.length !== expectedBuf.length) return null;
    if (!timingSafeEqual(providedBuf, expectedBuf)) return null;
  } catch {
    return null;
  }
  return tokenId;
}

export function hashEmailVerificationCode(
  identity: string,
  email: string,
  code: string,
): string {
  return createHmac("sha256", getSessionSecret())
    .update(`${identity.toUpperCase()}\0${email.toLowerCase()}\0${code}`)
    .digest("hex");
}

export function verifyEmailVerificationCode(
  identity: string,
  email: string,
  code: string,
  storedHash: string,
): boolean {
  const expected = Buffer.from(storedHash, "hex");
  const actual = Buffer.from(
    hashEmailVerificationCode(identity, email, code),
    "hex",
  );
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function hashStudentVerificationCode(
  indexNumber: string,
  email: string,
  code: string,
): string {
  return hashEmailVerificationCode(indexNumber, email, code);
}

export function verifyStudentVerificationCode(
  indexNumber: string,
  email: string,
  code: string,
  storedHash: string,
): boolean {
  return verifyEmailVerificationCode(indexNumber, email, code, storedHash);
}

export function issueSessionToken(
  sessionData: Omit<StoredAuthSession, "tokenId" | "expiresAt">,
  ttlMs = 8 * 60 * 60 * 1000,
): string {
  const tokenId = randomUUID();
  const session: StoredAuthSession = {
    ...sessionData,
    tokenId,
    expiresAt: Date.now() + ttlMs,
  };
  memoryStore.authSessions.set(tokenId, session);
  if (!hasDatabaseConnection()) memoryStore.persistSnapshot();
  const sig = signTokenId(tokenId);
  return `${tokenId}.${sig}`;
}

export async function issuePersistentSessionToken(
  sessionData: Omit<StoredAuthSession, "tokenId" | "expiresAt">,
  ttlMs = 8 * 60 * 60 * 1000,
): Promise<string> {
  const token = issueSessionToken(sessionData, ttlMs);
  const session = memoryStore.authSessions.get(token.split(".")[0] ?? "");
  if (!session) {
    throw new Error("The new authentication session could not be found in memory.");
  }
  try {
    await persistAuthSessionRecord(session);
  } catch (error) {
    memoryStore.authSessions.delete(session.tokenId);
    if (!hasDatabaseConnection()) memoryStore.persistSnapshot();
    throw error;
  }
  return token;
}

export async function issueStudentSessionToken(
  studentId: string,
  ttlMs = 8 * 60 * 60 * 1000,
): Promise<string> {
  const tokenId = randomUUID();
  await db.insert(studentSessionsTable).values({
    tokenId,
    studentId,
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return `${tokenId}.${signTokenId(tokenId)}`;
}

export function verifySessionToken(token: string): StoredAuthSession | null {
  const tokenId = getVerifiedTokenId(token);
  if (!tokenId) return null;

  const session = memoryStore.authSessions.get(tokenId);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    memoryStore.authSessions.delete(tokenId);
    return null;
  }
  return session;
}

export async function verifyStudentSessionToken(
  token: string,
): Promise<{ session: StoredAuthSession; student: AuthenticatedStudent } | null> {
  const tokenId = getVerifiedTokenId(token);
  if (!tokenId) return null;

  const [row] = await db
    .select({
      tokenId: studentSessionsTable.tokenId,
      expiresAt: studentSessionsTable.expiresAt,
      revokedAt: studentSessionsTable.revokedAt,
      studentId: studentAccountsTable.id,
      indexNumber: studentAccountsTable.indexNumber,
      fullName: studentAccountsTable.fullName,
      email: studentAccountsTable.email,
      department: studentAccountsTable.department,
      status: studentAccountsTable.status,
    })
    .from(studentSessionsTable)
    .innerJoin(
      studentAccountsTable,
      eq(studentSessionsTable.studentId, studentAccountsTable.id),
    )
    .where(eq(studentSessionsTable.tokenId, tokenId))
    .limit(1);

  if (
    !row ||
    row.revokedAt ||
    row.expiresAt.getTime() <= Date.now() ||
    row.status !== "active"
  ) {
    return null;
  }

  return {
    session: {
      tokenId: row.tokenId,
      userId: row.studentId,
      email: row.email,
      fullName: row.fullName,
      role: "student",
      expiresAt: row.expiresAt.getTime(),
    },
    student: {
      id: row.studentId,
      indexNumber: row.indexNumber,
      fullName: row.fullName,
      email: row.email,
      department: row.department,
    },
  };
}

export async function revokeStudentSessionToken(token: string): Promise<boolean> {
  const tokenId = getVerifiedTokenId(token);
  if (!tokenId) return false;
  const revoked = await db
    .update(studentSessionsTable)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(studentSessionsTable.tokenId, tokenId),
        isNull(studentSessionsTable.revokedAt),
      ),
    )
    .returning({ tokenId: studentSessionsTable.tokenId });
  return revoked.length > 0;
}

export async function revokeSessionToken(token: string): Promise<boolean> {
  const session = verifySessionToken(token);
  if (!session) return false;
  return deleteAuthSessionRecord(session.tokenId);
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  return deleteUserAuthSessionRecords(userId);
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  const match = authHeader ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
  const bearerToken = match?.[1]?.trim();
  if (bearerToken) return bearerToken;

  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const cookiePrefix = `${AUTH_SESSION_COOKIE_NAME}=`;
  for (const item of cookieHeader.split(";")) {
    const cookie = item.trim();
    if (cookie.startsWith(cookiePrefix)) {
      return cookie.slice(cookiePrefix.length).trim() || null;
    }
  }
  return null;
}

export function resolveRequestSession(req: Request): StoredAuthSession | null {
  if (req.authSession) return req.authSession;
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = verifySessionToken(token);
  if (session) {
    req.authSession = session;
    if (session.role === "lecturer") {
      req.userId = session.userId;
    }
  }
  return session;
}

export const requireStudent: RequestHandler = async (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Student sign-in required." });
    return;
  }

  const authenticated = await verifyStudentSessionToken(token);
  if (!authenticated) {
    res.status(401).json({ error: "Student session is invalid or expired." });
    return;
  }

  req.authSession = authenticated.session;
  req.userId = authenticated.student.id;
  req.student = authenticated.student;
  next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  const session = resolveRequestSession(req);
  if (!session) {
    res.status(401).json({ error: "Administrator sign-in required." });
    return;
  }
  if (
    session.role !== "super_admin" ||
    session.userId !== "admin_super_1" ||
    session.email.trim().toLowerCase() !== "admin@school.edu.gh"
  ) {
    res.status(403).json({ error: "Only the Super Admin account can access administrator routes." });
    return;
  }
  req.userId = session.userId;
  next();
};

export function issueReauthToken(userId: string): string {
  const token = randomBytes(24).toString("hex");
  memoryStore.reauthTokens.set(token, {
    token,
    userId,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  return token;
}

export function verifyReauthHeader(req: Request): boolean {
  const headerVal = req.headers["x-admin-reauth"];
  const token = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  if (!token || !req.authSession) return false;
  const entry = memoryStore.reauthTokens.get(token.trim());
  if (!entry) return false;
  if (entry.userId !== req.authSession.userId || Date.now() > entry.expiresAt) {
    memoryStore.reauthTokens.delete(token.trim());
    return false;
  }
  return true;
}

export function getAdminDepartmentScope(req: Request): string[] | null {
  if (req.authSession?.role === "department_admin") {
    return req.authSession.departments ?? [];
  }
  return null;
}

const EPHEMERAL_CODE_SECRET = randomBytes(32).toString("hex");
const CONFIGURED_CODE_SECRET = process.env.SESSION_SECRET?.trim();

if (
  process.env.NODE_ENV === "production" &&
  (!CONFIGURED_CODE_SECRET || Buffer.byteLength(CONFIGURED_CODE_SECRET) < 32)
) {
  throw new Error("SESSION_SECRET must be configured with at least 32 bytes in production.");
}

export function getSessionCodeSecret(): string {
  return CONFIGURED_CODE_SECRET || EPHEMERAL_CODE_SECRET;
}

export function encodeBase32(bytes: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let output = "";
  let buffer = 0;
  let bits = 0;

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += alphabet[(buffer << (5 - bits)) & 31];
  }
  return output;
}

export function getValidSessionCodes(
  sessionId: string,
  codeMode: "rotating" | "static",
  rotateSec = 45,
): string[] {
  const secret = getSessionCodeSecret();
  const rotateMs = (rotateSec || 45) * 1_000;
  const currentInterval = Math.floor(Date.now() / rotateMs);
  const validCodes: string[] = [];

  if (codeMode === "static") {
    const sig = createHmac("sha256", secret).update(`${sessionId}|static`).digest();
    validCodes.push(encodeBase32(sig).slice(0, 6).toUpperCase());
  } else {
    for (const interval of [currentInterval, currentInterval - 1]) {
      const sig = createHmac("sha256", secret).update(`${sessionId}|${interval}`).digest();
      validCodes.push(encodeBase32(sig).slice(0, 6).toUpperCase());
    }
  }
  return validCodes;
}

export function verifySessionCode(
  sessionId: string,
  codeMode: "rotating" | "static",
  rawInput: string,
  rotateSec = 45,
): boolean {
  const cleanInput = rawInput.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (cleanInput.length < 4) return false;
  const validCodes = getValidSessionCodes(sessionId, codeMode, rotateSec);
  return validCodes.some((code) => code === cleanInput);
}

export function verifySessionQrPayload(
  payload: string,
  expectedSessionId: string,
  codeMode: "rotating" | "static",
  rotateSec = 45,
): boolean {
  let decoded: string;
  try {
    decoded = Buffer.from(payload, "base64url").toString("utf8");
  } catch {
    return false;
  }

  const [sessionId, intervalText, providedSignature, ...extra] = decoded.split("|");
  if (
    extra.length > 0 ||
    sessionId !== expectedSessionId ||
    !/^\d+$/.test(intervalText ?? "") ||
    !/^[0-9a-f]{32}$/i.test(providedSignature ?? "")
  ) {
    return false;
  }

  const interval = Number(intervalText);
  const rotateMs = (rotateSec || 45) * 1_000;
  const currentInterval = Math.floor(Date.now() / rotateMs);
  if (
    codeMode === "static"
      ? interval !== 0
      : interval !== currentInterval && interval !== currentInterval - 1
  ) {
    return false;
  }

  const signatureInput =
    codeMode === "static" ? `${sessionId}|static` : `${sessionId}|${interval}`;
  const expectedSignature = createHmac("sha256", getSessionCodeSecret())
    .update(signatureInput)
    .digest("hex")
    .slice(0, 32);
  const provided = Buffer.from(providedSignature, "hex");
  const expected = Buffer.from(expectedSignature, "hex");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

