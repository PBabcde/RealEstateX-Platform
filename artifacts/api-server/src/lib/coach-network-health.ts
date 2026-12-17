import { lookup } from "node:dns/promises";
import https from "node:https";
import tls from "node:tls";
import {
  COACH_NETWORK_ERROR_CODES,
  type CoachNetworkErrorCode,
} from "./coach-provider";

export const COACH_NETWORK_HEALTH_HOST = "api.openai.com";
export const COACH_NETWORK_HEALTH_TIMEOUT_MS = 5_000;
const COACH_NETWORK_HEALTH_PATH = "/v1/models";
const MAX_CAUSE_DEPTH = 5;
const ALLOWED_CODES: ReadonlySet<string> = new Set(COACH_NETWORK_ERROR_CODES);

export type CoachNetworkStep = {
  status: "ok" | "error" | "skipped";
  durationMs: number;
  code?: CoachNetworkErrorCode;
  httpStatus?: number;
};

export type CoachNetworkHealth = {
  dns: CoachNetworkStep;
  tls: CoachNetworkStep;
  https: CoachNetworkStep;
  totalDurationMs: number;
};

export type CoachNetworkHealthOperations = {
  resolveHost(host: string, timeoutMs: number): Promise<void>;
  checkTls(host: string, timeoutMs: number): Promise<void>;
  checkHttps(
    request: { host: string; path: string; method: "GET"; headers: Record<string, string> },
    timeoutMs: number,
  ): Promise<number>;
};

function findAllowedCode(error: unknown): CoachNetworkErrorCode | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current && typeof current === "object"; depth += 1) {
    const value = current as { cause?: unknown; code?: unknown };
    if (typeof value.code === "string" && ALLOWED_CODES.has(value.code)) {
      return value.code as CoachNetworkErrorCode;
    }
    current = value.cause;
  }
  return undefined;
}

function timeoutError(): Error & { code: string } {
  return Object.assign(new Error("Probe timed out"), { code: "ETIMEDOUT" });
}

async function bounded<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(timeoutError()), Math.max(1, timeoutMs));
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function durationSince(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function skippedStep(): CoachNetworkStep {
  return { status: "skipped", durationMs: 0 };
}

async function runStep<T>(
  operation: (timeoutMs: number) => Promise<T>,
  deadline: number,
  onSuccess: (value: T) => Omit<CoachNetworkStep, "durationMs">,
): Promise<CoachNetworkStep> {
  const startedAt = performance.now();
  const timeoutMs = Math.max(0, deadline - Date.now());
  if (timeoutMs <= 0) {
    return { status: "error", durationMs: 0, code: "ETIMEDOUT" };
  }
  try {
    const value = await bounded(operation(timeoutMs), timeoutMs);
    return { ...onSuccess(value), durationMs: durationSince(startedAt) };
  } catch (error) {
    return {
      status: "error",
      durationMs: durationSince(startedAt),
      ...(findAllowedCode(error) ? { code: findAllowedCode(error) } : {}),
    };
  }
}

const defaultOperations: CoachNetworkHealthOperations = {
  async resolveHost(host, timeoutMs) {
    await bounded(lookup(host, { all: true, verbatim: true }), timeoutMs);
  },
  checkTls(host, timeoutMs) {
    return new Promise<void>((resolve, reject) => {
      const socket = tls.connect({
        host,
        port: 443,
        servername: COACH_NETWORK_HEALTH_HOST,
        timeout: timeoutMs,
      });
      socket.once("secureConnect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("timeout", () => socket.destroy(timeoutError()));
      socket.once("error", reject);
    });
  },
  checkHttps({ host, path, method, headers }, timeoutMs) {
    return new Promise<number>((resolve, reject) => {
      const request = https.request(
        { hostname: host, port: 443, path, method, headers, timeout: timeoutMs },
        (response) => {
          const status = response.statusCode ?? 0;
          response.resume();
          resolve(status);
        },
      );
      request.once("timeout", () => request.destroy(timeoutError()));
      request.once("error", reject);
      request.end();
    });
  },
};

export async function checkCoachNetworkHealth(
  operations: CoachNetworkHealthOperations = defaultOperations,
  timeoutMs = COACH_NETWORK_HEALTH_TIMEOUT_MS,
): Promise<CoachNetworkHealth> {
  const startedAt = performance.now();
  const deadline = Date.now() + Math.max(1, Math.min(timeoutMs, COACH_NETWORK_HEALTH_TIMEOUT_MS));
  const dns = await runStep(
    (remaining) => operations.resolveHost(COACH_NETWORK_HEALTH_HOST, remaining),
    deadline,
    () => ({ status: "ok" }),
  );
  if (dns.status !== "ok") {
    return {
      dns,
      tls: skippedStep(),
      https: skippedStep(),
      totalDurationMs: durationSince(startedAt),
    };
  }

  const tlsResult = await runStep(
    (remaining) => operations.checkTls(COACH_NETWORK_HEALTH_HOST, remaining),
    deadline,
    () => ({ status: "ok" }),
  );
  if (tlsResult.status !== "ok") {
    return {
      dns,
      tls: tlsResult,
      https: skippedStep(),
      totalDurationMs: durationSince(startedAt),
    };
  }

  const httpsResult = await runStep(
    (remaining) => operations.checkHttps({
      host: COACH_NETWORK_HEALTH_HOST,
      path: COACH_NETWORK_HEALTH_PATH,
      method: "GET",
      headers: {},
    }, remaining),
    deadline,
    (httpStatus) => ({ status: "ok", httpStatus }),
  );
  return {
    dns,
    tls: tlsResult,
    https: httpsResult,
    totalDurationMs: durationSince(startedAt),
  };
}
