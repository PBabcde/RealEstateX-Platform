import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { KeyRound, ShieldCheck } from "lucide-react";
import {
  adminPinErrorMessage,
  adminPinNetworkErrorMessage,
  adminPinSessionUnconfirmedMessage,
} from "../lib/admin-pin-errors";

const ADMIN_PIN_LOGIN_URL = "/api/admin/pin-login";
const ADMIN_SESSION_URL = "/api/admin-access/session";

function safeDestination(): string {
  const next = new URLSearchParams(window.location.search).get("next");
  if (next === "/sales" || next === "/control-room/content-autopilot") return next;
  if (next) {
    try {
      const candidate = new URL(next, window.location.origin);
      if (candidate.origin === window.location.origin && candidate.pathname === "/control-room/catch-creatie") {
        const catchId = candidate.searchParams.get("catchId");
        return catchId
          ? `/control-room/catch-creatie?catchId=${encodeURIComponent(catchId)}`
          : "/control-room/catch-creatie";
      }
    } catch {
      // Fall back to the Control Room for malformed destinations.
    }
  }
  return "/control-room";
}

export function AdminAccessPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch(ADMIN_PIN_LOGIN_URL, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const payload = await response.json().catch(() => ({})) as {
        code?: unknown;
        stage?: unknown;
      };
      if (!response.ok) {
        setError(adminPinErrorMessage(response.status, payload));
        return;
      }
      const statusResponse = await fetch(ADMIN_SESSION_URL, { credentials: "same-origin" });
      if (!statusResponse.ok) {
        const statusPayload = await statusResponse.json().catch(() => ({})) as {
          code?: unknown;
          stage?: unknown;
        };
        setError(adminPinErrorMessage(statusResponse.status, statusPayload));
        return;
      }
      const status = await statusResponse.json() as { authenticated?: boolean };
      if (!status.authenticated) {
        setError(adminPinSessionUnconfirmedMessage());
        return;
      }
      queryClient.clear();
      queryClient.setQueryData(["admin-access", "session"], { authenticated: true });
      setPin("");
      setLocation(safeDestination());
    } catch {
      setError(adminPinNetworkErrorMessage());
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-[100dvh] place-items-center bg-[#f4f6f5] px-4 py-10 text-[#182b40]">
      <section className="w-full max-w-md rounded-3xl border border-[#d9e2df] bg-white p-6 shadow-[0_16px_55px_rgba(24,43,64,0.08)] sm:p-8" aria-labelledby="admin-access-title">
        <div className="mb-6 grid h-12 w-12 place-items-center rounded-2xl bg-[#eaf2ef] text-[#287b6a]"><ShieldCheck size={22} /></div>
        <p className="mono text-[10px] uppercase tracking-[0.18em] text-[#287b6a]">Beheerdersomgeving</p>
        <h1 id="admin-access-title" className="display mt-2 text-3xl font-bold tracking-[-0.05em]">Veilige admin-toegang</h1>
        <p className="mt-3 text-sm leading-6 text-[#60717e]">Voer de admin-pincode in die voor deze installatie is ingesteld. De pincode wordt alleen via een beveiligde aanvraag gecontroleerd.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-xs font-semibold" htmlFor="admin-pin">Admin-pincode
            <span className="relative mt-1.5 block"><KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7d8e98]" /><input id="admin-pin" type="password" inputMode="numeric" pattern="[0-9]{4,6}" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="one-time-code" required minLength={4} maxLength={6} className="min-h-12 w-full rounded-xl border border-[#d5dfe1] bg-[#fbfcfc] pl-10 pr-3 text-sm tracking-[0.3em] outline-none focus-visible:ring-2 focus-visible:ring-[#287b6a]" data-testid="input-admin-pin" /></span>
          </label>
          {error && <p className="rounded-xl border border-[#e7c4bc] bg-[#fff1ed] px-3 py-2.5 text-xs font-semibold text-[#99473b]" role="alert" data-testid="text-admin-access-error">{error}</p>}
          <button disabled={pending || !/^\d{4,6}$/u.test(pin)} className="min-h-12 w-full rounded-xl bg-[#243b53] px-4 text-sm font-bold text-white disabled:opacity-55" data-testid="button-admin-access-submit">{pending ? "Controleren…" : "Open beheeromgeving"}</button>
        </form>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e8edeb] pt-4 text-xs">
          <Link href="/sign-in" className="font-semibold text-[#315b70] underline underline-offset-4">Aanmelden met Clerk</Link>
          <Link href="/" className="text-[#687985] hover:underline">Terug naar RealEstateX</Link>
        </div>
      </section>
    </main>
  );
}
