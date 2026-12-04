import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import type { Response } from "express";
import {
  publishSessionLiveUpdate,
  subscribeToSessionLiveEvents,
} from "./sessionLiveEvents";

test("session live listeners receive refresh events and stop after disconnect", () => {
  const response = new EventEmitter() as EventEmitter & {
    destroyed: boolean;
    writableEnded: boolean;
    write: (chunk: string) => void;
  };
  const chunks: string[] = [];
  response.destroyed = false;
  response.writableEnded = false;
  response.write = (chunk) => chunks.push(chunk);

  subscribeToSessionLiveEvents(
    "test-session",
    response as unknown as Response,
  );
  assert.match(chunks[0] ?? "", /event: refresh/);

  publishSessionLiveUpdate("test-session");
  assert.equal(chunks.length, 2);
  assert.match(chunks[1] ?? "", /"sessionId":"test-session"/);

  response.emit("close");
  publishSessionLiveUpdate("test-session");
  assert.equal(chunks.length, 2);
});
