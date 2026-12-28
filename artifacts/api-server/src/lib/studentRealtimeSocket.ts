import { createHash } from "node:crypto";
import type { IncomingMessage, Server as HttpServer } from "node:http";
import type { Duplex } from "node:stream";
import { and, eq, isNull, db, studentClassesTable } from "@workspace/db";
import { hasDatabaseConnection } from "./attendanceStore";
import { verifyStudentSessionToken } from "./authUtils";
import { logger } from "./logger";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

interface ConnectedStudentSocket {
  studentId: string;
  socket: Duplex;
  closed: boolean;
  heartbeat: NodeJS.Timeout;
}

const studentSockets = new Map<string, Set<ConnectedStudentSocket>>();

function encodeTextFrame(payload: string): Buffer {
  const data = Buffer.from(payload, "utf8");
  const len = data.length;
  if (len < 126) {
    return Buffer.concat([Buffer.from([0x81, len]), data]);
  }
  if (len < 65536) {
    const header = Buffer.allocUnsafe(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
    return Buffer.concat([header, data]);
  }
  const header = Buffer.allocUnsafe(10);
  header[0] = 0x81;
  header[1] = 127;
  header.writeBigUInt64BE(BigInt(len), 2);
  return Buffer.concat([header, data]);
}

function encodeControlFrame(opcode: number, payload = Buffer.alloc(0)): Buffer {
  const len = Math.min(payload.length, 125);
  return Buffer.concat([Buffer.from([0x80 | opcode, len]), payload.subarray(0, len)]);
}

function safeWrite(client: ConnectedStudentSocket, buf: Buffer): void {
  if (client.closed || client.socket.destroyed || !client.socket.writable) return;
  try {
    client.socket.write(buf);
  } catch {
    cleanupClient(client);
  }
}

function cleanupClient(client: ConnectedStudentSocket): void {
  if (client.closed) return;
  client.closed = true;
  clearInterval(client.heartbeat);
  const bucket = studentSockets.get(client.studentId);
  if (bucket) {
    bucket.delete(client);
    if (bucket.size === 0) {
      studentSockets.delete(client.studentId);
    }
  }
  if (!client.socket.destroyed) {
    client.socket.destroy();
  }
}

function handleIncomingFrames(client: ConnectedStudentSocket, chunk: Buffer): void {
  let offset = 0;
  while (offset + 2 <= chunk.length) {
    const first = chunk[offset];
    const second = chunk[offset + 1];
    const opcode = first & 0x0f;
    const masked = (second & 0x80) !== 0;
    let payloadLen = second & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > chunk.length) break;
      payloadLen = chunk.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > chunk.length) break;
      const bigLen = chunk.readBigUInt64BE(offset + 2);
      if (bigLen > 65536n) {
        cleanupClient(client);
        return;
      }
      payloadLen = Number(bigLen);
      headerLen = 10;
    }

    const maskOffset = offset + headerLen;
    const dataOffset = maskOffset + (masked ? 4 : 0);
    if (dataOffset + payloadLen > chunk.length) break;

    let payload = Buffer.from(chunk.subarray(dataOffset, dataOffset + payloadLen));
    if (masked) {
      const mask = chunk.subarray(maskOffset, maskOffset + 4);
      for (let i = 0; i < payload.length; i++) {
        payload[i] ^= mask[i % 4];
      }
    }

    if (opcode === 0x8) {
      safeWrite(client, encodeControlFrame(0x8));
      cleanupClient(client);
      return;
    }
    if (opcode === 0x9) {
      safeWrite(client, encodeControlFrame(0xa, payload));
    }
    offset = dataOffset + payloadLen;
  }
}

function extractWsToken(req: IncomingMessage): string | null {
  try {
    const parsedUrl = new URL(req.url || "/", "http://localhost");
    const qToken = parsedUrl.searchParams.get("token")?.trim();
    if (qToken) return qToken;
  } catch {
    // ignore malformed URL
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string") {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

export function attachStudentRealtimeSocketServer(httpServer: HttpServer): void {
  httpServer.on("upgrade", async (req: IncomingMessage, socket: Duplex) => {
    let pathname = "/";
    try {
      pathname = new URL(req.url || "/", "http://localhost").pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== "/api/v1/ws") {
      return;
    }

    const key = req.headers["sec-websocket-key"];
    if (typeof key !== "string" || !key.trim()) {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const token = extractWsToken(req);
    const authenticated = token ? await verifyStudentSessionToken(token).catch(() => null) : null;
    if (!authenticated) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const acceptKey = createHash("sha1")
      .update(`${key.trim()}${WS_GUID}`)
      .digest("base64");

    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${acceptKey}`,
        "\r\n",
      ].join("\r\n"),
    );

    if ("setNoDelay" in socket && typeof (socket as { setNoDelay?: (b: boolean) => void }).setNoDelay === "function") {
      (socket as { setNoDelay: (b: boolean) => void }).setNoDelay(true);
    }

    const studentId = authenticated.student.id;
    const heartbeat = setInterval(() => {
      safeWrite(client, encodeControlFrame(0x9));
    }, 25_000);
    heartbeat.unref();

    const client: ConnectedStudentSocket = {
      studentId,
      socket,
      closed: false,
      heartbeat,
    };

    const bucket = studentSockets.get(studentId) ?? new Set<ConnectedStudentSocket>();
    bucket.add(client);
    studentSockets.set(studentId, bucket);

    socket.on("data", (chunk: Buffer) => handleIncomingFrames(client, chunk));
    socket.on("error", () => cleanupClient(client));
    socket.on("close", () => cleanupClient(client));
    socket.on("end", () => cleanupClient(client));

    safeWrite(
      client,
      encodeTextFrame(
        JSON.stringify({
          event: "connected",
          studentId,
          occurredAt: Date.now(),
        }),
      ),
    );
  });
}

export async function publishStudentRealtimeUpdate(params: {
  event: string;
  classId?: string | null;
  sessionId?: string | null;
  studentIds?: string[];
  broadcastAll?: boolean;
}): Promise<void> {
  if (studentSockets.size === 0) return;

  const payload = JSON.stringify({
    event: params.event,
    classId: params.classId ?? null,
    sessionId: params.sessionId ?? null,
    occurredAt: Date.now(),
  });
  const frame = encodeTextFrame(payload);

  if (params.broadcastAll) {
    for (const bucket of studentSockets.values()) {
      for (const client of bucket) {
        safeWrite(client, frame);
      }
    }
    return;
  }

  const targetIds = new Set<string>(params.studentIds ?? []);
  if (params.classId && hasDatabaseConnection()) {
    try {
      const enrolled = await db
        .select({ studentId: studentClassesTable.studentId })
        .from(studentClassesTable)
        .where(
          and(
            eq(studentClassesTable.classId, params.classId),
            isNull(studentClassesTable.removedAt),
          ),
        );
      for (const row of enrolled) {
        if (row.studentId) targetIds.add(row.studentId);
      }
    } catch (error) {
      logger.warn({ err: error }, "Failed to resolve students for WebSocket broadcast");
    }
  }

  for (const studentId of targetIds) {
    const bucket = studentSockets.get(studentId);
    if (!bucket) continue;
    for (const client of bucket) {
      safeWrite(client, frame);
    }
  }
}
