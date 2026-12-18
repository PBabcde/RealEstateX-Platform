import assert from "node:assert/strict";
import { test } from "node:test";
import { formatControlRoomCount } from "../src/lib/control-room-count.ts";

test("Control Room formats a measured zero as 0, not Niet gemeten", () => {
  assert.equal(formatControlRoomCount(0), "0");
  assert.equal(formatControlRoomCount(null), "Niet gemeten");
  assert.equal(formatControlRoomCount(undefined), "Niet gemeten");
});
