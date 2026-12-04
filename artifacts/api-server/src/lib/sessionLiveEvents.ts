import type { Response } from "express";

const listeners = new Map<string, Set<Response>>();

function writeRefreshEvent(response: Response, sessionId: string): void {
  if (response.destroyed || response.writableEnded) return;
  response.write(
    `event: refresh\ndata: ${JSON.stringify({ sessionId, occurredAt: Date.now() })}\n\n`,
  );
}

export function subscribeToSessionLiveEvents(
  sessionId: string,
  response: Response,
): () => void {
  const sessionListeners = listeners.get(sessionId) ?? new Set<Response>();
  sessionListeners.add(response);
  listeners.set(sessionId, sessionListeners);

  writeRefreshEvent(response, sessionId);
  const heartbeat = setInterval(() => {
    if (!response.destroyed && !response.writableEnded) {
      response.write(": heartbeat\n\n");
    }
  }, 20_000);
  heartbeat.unref();

  const unsubscribe = () => {
    clearInterval(heartbeat);
    sessionListeners.delete(response);
    if (sessionListeners.size === 0) listeners.delete(sessionId);
  };
  response.once("close", unsubscribe);
  return unsubscribe;
}

export function publishSessionLiveUpdate(sessionId: string): void {
  const sessionListeners = listeners.get(sessionId);
  if (!sessionListeners) return;
  for (const response of sessionListeners) {
    writeRefreshEvent(response, sessionId);
  }
}
