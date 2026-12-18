import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPageViewReporter,
  trackPageView,
} from "../../realestatex/src/lib/measurement.ts";

test("page-view reporter records the first consented route and subsequent route changes once", () => {
  const reported = [];
  const report = createPageViewReporter((path) => reported.push(path));

  report("/", "unset");
  report("/", "denied");
  report("/", "granted");
  report("/", "granted");
  report("/control-room", "granted");
  report("/sign-in", "granted");
  report("/control-room", "granted");
  report("/sales", "granted");
  report("/sales", "denied");
  report("/sales", "granted");

  assert.deepEqual(reported, ["/", "/control-room", "/control-room", "/sales", "/sales"]);
});

test("page views send the consented session and path to the public traffic endpoint", async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const previousFetch = globalThis.fetch;
  const stored = new Map();
  let request;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: { getItem: (key) => key === "realestatex_measurement_consent_v1" ? "granted" : null },
      sessionStorage: {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, value),
      },
      location: { pathname: "/properties" },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { referrer: "" },
  });
  globalThis.fetch = async (input, init) => {
    request = { input, init };
    return new Response(null, { status: 204 });
  };

  try {
    trackPageView("/properties");
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(request.input, "/api/public/traffic");
    const body = JSON.parse(request.init.body);
    assert.equal(body.consent, true);
    assert.equal(body.eventType, "page_view");
    assert.equal(body.pageUrl, "/properties");
    assert.match(body.sessionId, /^[a-f0-9]{32}$/u);
    assert.equal("ipAddress" in body, false);
    assert.equal("userAgent" in body, false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else delete globalThis.window;
    if (previousDocument) Object.defineProperty(globalThis, "document", previousDocument);
    else delete globalThis.document;
  }
});
