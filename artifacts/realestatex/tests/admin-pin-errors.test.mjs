import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adminPinErrorMessage,
  adminPinNetworkErrorMessage,
  adminPinSessionUnconfirmedMessage,
} from "../src/lib/admin-pin-errors.ts";

test("PIN error messages identify each backend category and safe stage", () => {
  const cases = [
    [503, { code: "pin_config_missing", stage: "pin.config" }, "pin_config_missing"],
    [429, { code: "pin_rate_limited", stage: "pin.rate_limit" }, "pin_rate_limited"],
    [400, { code: "pin_validation", stage: "pin.validation" }, "pin_validation"],
    [401, { code: "pin_invalid", stage: "pin.compare" }, "pin_invalid"],
    [403, { code: "pin_origin_rejected", stage: "pin.cors" }, "pin_origin_rejected"],
    [500, { code: "pin_server_error", stage: "pin.session.sign" }, "pin_server_error"],
  ];
  for (const [status, payload, code] of cases) {
    const message = adminPinErrorMessage(status, payload);
    assert.match(message, new RegExp(`code: ${code}`));
    assert.match(message, /stage: pin\./);
  }
});

test("unknown stages and response content never appear in the user-facing message", () => {
  const message = adminPinErrorMessage(500, {
    code: "pin_server_error",
    stage: "db.password-secret",
    error: "private response body",
  });
  assert.match(message, /code: pin_server_error/);
  assert.doesNotMatch(message, /password-secret|private response body/u);
});

test("network and unconfirmed session failures have distinct safe codes", () => {
  assert.match(adminPinNetworkErrorMessage(), /pin_network_error/u);
  assert.match(adminPinSessionUnconfirmedMessage(), /pin_session_unconfirmed/u);
  assert.match(adminPinErrorMessage(404, {}), /pin_http_404/u);
  assert.match(adminPinErrorMessage(502, {}), /pin_http_502/u);
});
