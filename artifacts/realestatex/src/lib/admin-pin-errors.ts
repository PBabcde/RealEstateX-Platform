export type AdminPinErrorPayload = {
  code?: unknown;
  stage?: unknown;
};

const KNOWN_PIN_ERRORS: Record<string, string> = {
  pin_config_missing: "Admin-toegang is niet geconfigureerd.",
  pin_rate_limited: "Te veel mislukte pogingen. Wacht 15 minuten en probeer opnieuw.",
  pin_validation: "De ingevoerde aanvraag is ongeldig. Controleer de invoer.",
  pin_invalid: "De pincode is onjuist.",
  pin_server_error: "De server kon PIN-toegang niet verwerken.",
  pin_origin_rejected: "Aanvraag vanaf deze website geweigerd.",
};

const SAFE_STAGES = new Set([
  "pin.origin",
  "pin.config",
  "pin.validation",
  "pin.rate_limit",
  "pin.compare",
  "pin.session.sign",
  "pin.session.cookie",
  "pin.api_rate_limit",
  "pin.body_parse",
  "pin.cors",
  "pin.middleware",
]);

export function adminPinErrorMessage(
  status: number,
  payload: AdminPinErrorPayload | null | undefined,
): string {
  const code =
    typeof payload?.code === "string" && Object.hasOwn(KNOWN_PIN_ERRORS, payload.code)
      ? payload.code
      : `pin_http_${status}`;
  const message =
    KNOWN_PIN_ERRORS[code] ??
    (status >= 500
      ? "De PIN-server is tijdelijk niet beschikbaar."
      : status === 429
        ? "Te veel verzoeken. Wacht even en probeer opnieuw."
        : "Toegang is niet gelukt. Probeer het opnieuw.");
  const stage =
    typeof payload?.stage === "string" && SAFE_STAGES.has(payload.stage)
      ? `; stage: ${payload.stage}`
      : "";
  return `${message} (code: ${code}${stage})`;
}

export function adminPinSessionUnconfirmedMessage(): string {
  return "De PIN-sessie kon niet worden bevestigd. (code: pin_session_unconfirmed)";
}

export function adminPinNetworkErrorMessage(): string {
  return "De beheerverbinding is niet beschikbaar. Controleer je verbinding. (code: pin_network_error)";
}
