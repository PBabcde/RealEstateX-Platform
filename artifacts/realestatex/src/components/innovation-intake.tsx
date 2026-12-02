import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Check, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useSubmitInnovationIntake, type InnovationFocusCircle, type InnovationIntakeRole } from "@workspace/api-client-react";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";

const PROMISE = "U hoeft bijna niets te doen — onze X Innovation Assistent rekent, zoekt en zet alles voor u klaar.";
const roles: Array<{ value: InnovationIntakeRole; label: string; detail: string }> = [
  { value: "particulier", label: "Particulier", detail: "Een vraag over uw eigen woning of vastgoedplan" },
  { value: "belegger_ontwikkelaar", label: "Belegger & Ontwikkelaar", detail: "Een kans beoordelen of een project verder brengen" },
  { value: "zakelijke_partner", label: "Zakelijke Partner (B2B)", detail: "Samenwerken rond vastgoed en expertise" },
];
const circles: Array<{ value: InnovationFocusCircle; label: string }> = [
  { value: "concept_opportunities", label: "Concept Opportunity" },
  { value: "flitsen", label: "Flitsen (Flippen)" },
  { value: "splitsen", label: "Splitsen" },
  { value: "transformeren", label: "Transformeren" },
  { value: "verhuur_verbouwing", label: "Verhuur & Verbouwing" },
];
const schema = z.object({
  role: z.enum(["particulier", "belegger_ontwikkelaar", "zakelijke_partner"]),
  focusCircle: z.enum(["concept_opportunities", "flitsen", "splitsen", "transformeren", "verhuur_verbouwing"]),
  note: z.string().max(240, "Maximaal 240 tekens.").optional(),
  website: z.string().max(1000).optional(),
  consent: z.literal(true, { errorMap: () => ({ message: "Geef eerst toestemming om uw aanvraag contactloos op te slaan." }) }),
});
type IntakeValues = z.infer<typeof schema>;

export function InnovationIntake({ compact = false }: { compact?: boolean }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [result, setResult] = useState<ReturnType<typeof useSubmitInnovationIntake>["data"]>();
  const submit = useSubmitInnovationIntake();
  const form = useForm<IntakeValues>({
    resolver: zodResolver(schema),
    defaultValues: { role: "particulier", focusCircle: "concept_opportunities", note: "", consent: undefined as unknown as true },
  });

  const send = form.handleSubmit((values) => {
    setResult(undefined);
    submit.mutate({ data: { ...values, note: values.note?.trim() || undefined } }, {
      onSuccess: (response) => setResult(response),
    });
  });
  const errorText = submit.error instanceof Error ? submit.error.message : "Uw aanvraag kon niet worden opgeslagen. Probeer het opnieuw.";

  return <section className={`relative overflow-hidden rounded-[1.6rem] border border-[#cbd9d1] bg-[#edf3ee] ${compact ? "p-4 sm:p-5" : "p-5 sm:p-8"}`} aria-labelledby={compact ? "innovation-intake-compact-title" : "innovation-intake-title"} data-testid={compact ? "innovation-intake-compact" : "innovation-intake"}>
    <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border-[32px] border-white/35" aria-hidden="true" />
    <div className="relative">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="mono text-[9px] uppercase tracking-[0.18em] text-[#527060]">X Innovation · contactloos starten</p>
          <h2 id={compact ? "innovation-intake-compact-title" : "innovation-intake-title"} className={`display mt-2 font-bold tracking-[-0.045em] ${compact ? "text-xl" : "text-2xl sm:text-3xl"}`}>Van vastgoedvraag naar een helder plan</h2>
          <p className="mt-2 text-sm leading-6 text-[#53675b]">{PROMISE}</p>
          <p className="mt-2 text-[10px] leading-5 text-[#65786a]">Deze contactloze intake maakt direct een eerste voorstel op basis van uw keuzes; er wordt nog geen object doorzocht of doorgerekend.</p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/75 text-[#557760]"><Sparkles size={18} /></span>
      </div>

      <Form {...form}>
        <form onSubmit={send} className={`relative mt-5 grid gap-5 ${compact ? "" : "lg:grid-cols-[minmax(0,1fr)_minmax(240px,.72fr)]"}`} noValidate>
          <div className="rounded-2xl border border-[#d6e1d9] bg-[#f8faf7] p-4 sm:p-5">
            {!result && <div className="mb-4 flex items-center gap-2" aria-label={`Stap ${step} van 2`}>
              {[1, 2].map((number) => <span key={number} className={`h-1.5 flex-1 rounded-full ${step >= number ? "bg-[#547660]" : "bg-[#dce5de]"}`} />)}
              <span className="mono ml-1 text-[9px] text-[#647568]">0{step} / 02</span>
            </div>}
            {result ? <div className="animate-rise" data-testid="innovation-intake-recommendation">
              <div className="flex items-center gap-2 text-[#247263]"><Check size={16} /><p className="text-xs font-bold">Aanvraag opgeslagen</p></div>
              <h3 className="display mt-3 text-xl font-bold tracking-[-0.035em]">{result.recommendation.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{result.recommendation.summary}</p>
              <h4 className="mt-4 text-xs font-bold">Uw volgende stappen</h4>
              <ol className="mt-2 space-y-2">{result.recommendation.nextSteps.map((item, index) => <li key={`${index}-${item}`} className="flex gap-2 text-xs leading-5 text-muted-foreground"><span className="mono text-[#527060]">0{index + 1}</span><span>{item}</span></li>)}</ol>
              <p className="mt-4 border-t border-border pt-3 text-[10px] leading-5 text-muted-foreground">{result.recommendation.disclaimer}</p>
              <button type="button" onClick={() => { setResult(undefined); setStep(1); form.reset(); submit.reset(); }} className="mt-4 text-xs font-semibold text-[#315f49] underline underline-offset-4">Nieuwe vraag starten</button>
            </div> : step === 1 ? <div>
              <FormField control={form.control} name="role" render={({ field }) => <FormItem>
                <FormLabel className="text-sm font-bold">Stap 1 · Wat past het best bij u?</FormLabel>
                <FormDescription>Kies uw rol, dan stemmen we de vervolgstap daarop af.</FormDescription>
                <FormControl><div className="mt-3 grid gap-2">
                  {roles.map((role) => <button key={role.value} type="button" onClick={() => field.onChange(role.value)} aria-pressed={field.value === role.value} className={`rounded-xl border p-3 text-left transition-colors ${field.value === role.value ? "border-[#698a72] bg-[#e8f0e9]" : "border-border bg-background hover:bg-secondary/50"}`} data-testid={`button-intake-role-${role.value}`}>
                    <span className="block text-xs font-bold">{role.label}</span><span className="mt-1 block text-[10px] leading-4 text-muted-foreground">{role.detail}</span>
                  </button>)}
                </div></FormControl><FormMessage />
              </FormItem>} />
              <button type="button" onClick={() => setStep(2)} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground" data-testid="button-intake-next">Verder <ArrowRight size={14} /></button>
            </div> : <div>
              <FormField control={form.control} name="focusCircle" render={({ field }) => <FormItem>
                <FormLabel className="text-sm font-bold">Stap 2 · Waar wilt u mee aan de slag?</FormLabel>
                <FormDescription>Kies het vastgoedthema dat het meest aansluit.</FormDescription>
                <FormControl><div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {circles.map((circle) => <button key={circle.value} type="button" onClick={() => field.onChange(circle.value)} aria-pressed={field.value === circle.value} className={`min-h-11 rounded-xl border px-3 text-left text-xs font-semibold ${field.value === circle.value ? "border-[#698a72] bg-[#e8f0e9] text-[#315f49]" : "border-border bg-background hover:bg-secondary/50"}`} data-testid={`button-intake-focus-${circle.value}`}>{circle.label}</button>)}
                </div></FormControl><FormMessage />
              </FormItem>} />
              <FormField control={form.control} name="note" render={({ field }) => <FormItem className="mt-4">
                <FormLabel className="text-xs font-semibold">Plaats of korte toelichting <span className="font-normal text-muted-foreground">(optioneel)</span></FormLabel>
                <FormControl><Textarea {...field} maxLength={240} rows={2} placeholder="Bijvoorbeeld: een woning in Utrecht" className="resize-y bg-background text-xs" data-testid="input-intake-note" /></FormControl>
                <FormDescription>Geen naam, e-mailadres of telefoonnummer nodig.</FormDescription><FormMessage />
              </FormItem>} />
              <FormField control={form.control} name="consent" render={({ field }) => <FormItem className="mt-4 flex items-start gap-2.5 space-y-0 rounded-xl border border-[#d9e3dc] bg-white/70 p-3">
                <FormControl><input type="checkbox" checked={field.value === true} onChange={(event) => field.onChange(event.target.checked ? true : undefined)} className="mt-0.5 h-4 w-4 accent-[#315f49]" data-testid="checkbox-intake-consent" /></FormControl>
                <div><FormLabel className="cursor-pointer text-[10px] font-medium leading-4">Ik geef toestemming om deze contactloze aanvraag en mijn aanbeveling op te slaan.</FormLabel><FormMessage /></div>
              </FormItem>} />
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={() => setStep(1)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold" data-testid="button-intake-back"><ArrowLeft size={14} /> Terug</button>
                <button type="submit" disabled={submit.isPending} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-submit-innovation-intake">{submit.isPending ? <><LoaderCircle size={14} className="animate-spin" /> Aanbeveling voorbereiden…</> : <>Ontvang mijn aanbeveling <ArrowRight size={14} /></>}</button>
              </div>
              {submit.isError && <p className="mt-3 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive" role="alert" data-testid="status-intake-failed">{errorText}</p>}
            </div>}
          </div>
          <aside className={`flex flex-col justify-between gap-4 rounded-2xl bg-[#dfe9e1] p-4 ${compact ? "sm:flex-row sm:items-center" : "sm:p-5"}`}>
            <div><div className="flex items-center gap-2 text-[#527060]"><ShieldCheck size={15} /><p className="mono text-[9px] uppercase tracking-[0.15em]">Privé & zorgvuldig</p></div><p className="mt-2 text-xs leading-5 text-[#52665a]">We vragen geen contactgegevens. Uw keuze en toelichting worden alleen met uw expliciete toestemming verwerkt.</p></div>
            {!compact && <p className="border-t border-[#cbd9ce] pt-3 text-[10px] leading-5 text-[#65786a]">De aanbeveling is een richting voor nader onderzoek, geen taxatie, juridisch advies of gegarandeerd rendement.</p>}
          </aside>
           <input type="text" {...form.register("website")} tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[10000px] h-px w-px opacity-0" />
        </form>
      </Form>
    </div>
  </section>;
}
