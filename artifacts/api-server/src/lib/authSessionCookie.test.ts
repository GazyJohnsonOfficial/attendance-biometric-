import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import {
  AUTH_SESSION_COOKIE_NAME,
  clearAuthSessionCookie,
  extractBearerToken,
  getSessionCodeSecret,
  setAuthSessionCookie,
  verifySessionQrPayload,
} from "./authUtils";

test("auth session cookie survives requests and is cleared on logout", async () => {
  const app = express();
  app.get("/login", (_req, res) => {
    setAuthSessionCookie(res, "test-session-token", 60_000);
    res.json({ success: true });
  });

  test("student app QR payload accepts current signed tokens and rejects tampering", () => {
    const sessionId = "test-session";
    const rotateSec = 3600;
    const interval = Math.floor(Date.now() / (rotateSec * 1_000));
    const signature = createHmac("sha256", getSessionCodeSecret())
      .update(`${sessionId}|${interval}`)
      .digest();
    const payload = Buffer.from(
      `${sessionId}|${interval}|${signature.toString("hex").slice(0, 32)}`,
    ).toString("base64url");

    assert.equal(
      verifySessionQrPayload(payload, sessionId, "rotating", rotateSec),
      true,
    );
    assert.equal(
      verifySessionQrPayload(payload, "different-session", "rotating", rotateSec),
      false,
    );
    assert.equal(
      verifySessionQrPayload(`${payload}x`, sessionId, "rotating", rotateSec),
      false,
    );

    const expiredInterval = interval - 2;
    const expiredSignature = createHmac("sha256", getSessionCodeSecret())
      .update(`${sessionId}|${expiredInterval}`)
      .digest();
    const expiredPayload = Buffer.from(
      `${sessionId}|${expiredInterval}|${expiredSignature
        .toString("hex")
        .slice(0, 32)}`,
    ).toString("base64url");
    assert.equal(
      verifySessionQrPayload(expiredPayload, sessionId, "rotating", rotateSec),
      false,
    );

    const staticSignature = createHmac("sha256", getSessionCodeSecret())
      .update(`${sessionId}|static`)
      .digest();
    const staticPayload = Buffer.from(
      `${sessionId}|0|${staticSignature.toString("hex").slice(0, 32)}`,
    ).toString("base64url");
    assert.equal(
      verifySessionQrPayload(staticPayload, sessionId, "static", rotateSec),
      true,
    );
  });
  app.get("/me", (req, res) => {
    res.json({ token: extractBearerToken(req) });
  });
  app.post("/logout", (_req, res) => {
    clearAuthSessionCookie(res);
    res.status(204).end();
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const login = await fetch(`${baseUrl}/login`);
    const setCookie = login.headers.get("set-cookie");
    assert.ok(setCookie?.startsWith(`${AUTH_SESSION_COOKIE_NAME}=test-session-token`));
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const cookie = setCookie.split(";")[0];
    const me = await fetch(`${baseUrl}/me`, { headers: { Cookie: cookie } });
    assert.deepEqual(await me.json(), { token: "test-session-token" });

    const logout = await fetch(`${baseUrl}/logout`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0|Expires=/i);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
