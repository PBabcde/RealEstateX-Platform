import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { usePostAssistantCoachMessage } from "@workspace/api-client-react";
import { MessageCircle, Send, Sparkles, X } from "lucide-react";
import { trackEvent } from "@/lib/measurement";

type Message = { role: "user" | "assistant"; content: string; sources?: Array<{ filename: string; citationId: string }> };

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = error.data;
    if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
      return data.error;
    }
  }
  return "De modelcoach is tijdelijk niet beschikbaar. Gebruik intussen de rekentools voor controleerbare berekeningen.";
}

export function ModelCoach() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const mutation = usePostAssistantCoachMessage({
    mutation: {
      onSuccess: (reply) => {
        setMessages((current) => [...current, {
          role: "assistant",
          content: reply.answer,
          sources: reply.sources,
        }]);
      },
    },
  });

  function openCoach() {
    setOpen(true);
    trackEvent("coach_opened");
  }

  useEffect(() => {
    const openFromNavigation = () => {
      setOpen(true);
      trackEvent("coach_opened");
    };
    window.addEventListener("realestatex:open-coach", openFromNavigation);
    return () => window.removeEventListener("realestatex:open-coach", openFromNavigation);
  }, []);

  function closeCoach() {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCoach();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    closeRef.current?.focus();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || mutation.isPending) return;
    setMessages((current) => [...current, { role: "user", content: message }]);
    setDraft("");
    mutation.reset();
    trackEvent("coach_message");
    mutation.mutate({ data: { message } });
  }

  return <>
    <button
      ref={triggerRef}
      type="button"
      onClick={openCoach}
      className="inline-flex min-h-10 min-w-0 max-w-[196px] items-center gap-2 rounded-xl border border-[#d7e2dc] bg-[#edf4ef] px-2.5 py-1.5 text-left text-[#315c4c] hover:bg-[#e2eee7] sm:px-3"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls="model-coach-dialog"
      data-testid="button-open-model-coach"
    >
      <Sparkles size={15} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block truncate text-[11px] font-bold leading-4 sm:text-xs">X Innovation Coach</span>
        <span className="block truncate text-[9px] font-medium leading-3 text-[#577568] sm:text-[10px]">Kansen die passen bij uw wensen</span>
      </span>
    </button>
    {open && createPortal(<div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-[#152b35]/35 p-0 pt-[env(safe-area-inset-top)] backdrop-blur-[2px] sm:items-center sm:p-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) closeCoach(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-coach-title"
        id="model-coach-dialog"
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-xl min-w-0 flex-col overflow-hidden border border-border bg-card shadow-2xl sm:h-auto sm:max-h-[min(92dvh,800px)] sm:rounded-3xl"
        data-testid="dialog-model-coach"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e7f1ec] text-[#287b6a]"><MessageCircle size={19} /></div>
            <div className="min-w-0"><p className="mono text-[9px] uppercase tracking-[0.16em] text-[#287b6a]">RealEstateX</p><h2 id="model-coach-title" className="display text-lg font-bold">X Innovation Coach</h2><p className="text-[10px] leading-4 text-[#577568]">Kansen die passen bij uw wensen</p></div>
          </div>
          <button ref={closeRef} type="button" onClick={closeCoach} className="shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" aria-label="X Innovation Coach sluiten" data-testid="button-close-model-coach"><X size={18} /></button>
        </header>
        <p className="border-b border-border bg-secondary/30 px-5 py-3 text-[11px] leading-5 text-muted-foreground sm:px-6">
          Wij doen het voor u: de coach ordent beschikbare informatie. U houdt zelf de regie over besluiten en acties. Antwoorden zijn indicatief en geen taxatie, geverifieerde deal, vergunningsoordeel of garantie op resultaat.
        </p>
        <div className="min-h-0 min-w-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-6" aria-live="polite" data-testid="model-coach-messages">
          {!messages.length && <div className="rounded-2xl bg-[#f2f5f2] p-4 text-sm leading-6 text-muted-foreground">
            Stel een vastgoedvraag. Als de coach niet is ingericht of tijdelijk niet bereikbaar is, toont hij een duidelijke melding.
          </div>}
          {messages.map((message, index) => <article key={`${message.role}-${index}`} className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "bg-secondary/60 text-foreground"}`}>
            <p className="whitespace-pre-wrap">{message.content}</p>
            {!!message.sources?.length && <ul className="mt-3 space-y-1 border-t border-border/60 pt-2 text-[10px] leading-4 text-muted-foreground">
              {message.sources.map((source) => <li key={`${source.citationId}-${source.filename}`}>{source.citationId} · {source.filename}</li>)}
            </ul>}
          </article>)}
          {mutation.isError && <p role="alert" className="rounded-xl border border-[#e7c4bc] bg-[#fff1ed] px-3 py-2.5 text-xs leading-5 text-[#99473b]" data-testid="model-coach-error">{errorText(mutation.error)}</p>}
          {mutation.isPending && <p role="status" className="text-xs text-muted-foreground">De coach formuleert een antwoord…</p>}
        </div>
        <form onSubmit={submit} className="shrink-0 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          <label htmlFor="model-coach-input" className="sr-only">Je vastgoedvraag</label>
          <textarea
            id="model-coach-input"
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="Stel je vastgoedvraag…"
            className="block w-full min-w-0 resize-none rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="input-model-coach"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="min-w-0 text-[10px] leading-4 text-muted-foreground">Maximaal 2.000 tekens · gesprekken worden niet opgeslagen.</p>
            <button type="submit" disabled={mutation.isPending || !draft.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50" data-testid="button-model-coach-send">
              <Send size={14} /> Verzenden
            </button>
          </div>
        </form>
      </section>
    </div>, document.body)}
  </>;
}
