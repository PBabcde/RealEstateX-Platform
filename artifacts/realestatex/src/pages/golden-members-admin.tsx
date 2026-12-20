import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { AppShell } from '@/components/app-shell';
import {
  clearGoldenProfile,
  GOLDEN_PROFILE_STORAGE_KEY,
  parseGoldenProfile,
  saveGoldenProfile,
  type GoldenWishProfile,
} from '@/lib/catch-golden';

const fieldClass = 'mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm';

function emptyProfile(): GoldenWishProfile {
  return {
    preferredLocations: [],
    maxBudget: null,
    strategy: null,
    partialOwnUse: false,
    remainderUse: null,
    energyTransition: false,
    minAreaSqm: null,
    minUnitCount: null,
    ownUseAreaSqm: null,
    transactionPreference: null,
    minimumGrossYieldPercent: null,
    monumentRisk: null,
    vacancyRisk: null,
    renovationRisk: null,
    targetEnergyLabel: null,
    timing: null,
  };
}

function numberValue(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function GoldenMembersAdminPage() {
  const [profile, setProfile] = useState<GoldenWishProfile>(emptyProfile);
  const [saved, setSaved] = useState(false);
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    try {
      const stored = parseGoldenProfile(window.localStorage.getItem(GOLDEN_PROFILE_STORAGE_KEY));
      if (stored) {
        setProfile(stored);
        setSaved(true);
      }
    } catch {
      setMessage('De lokale browseropslag kon niet worden gelezen.');
    }
  }, []);

  function save() {
    if (!consent) return;
    try {
      saveGoldenProfile(profile, consent, window.localStorage);
      setSaved(true);
      setMessage('Het Golden-profiel is alleen in deze browser bijgewerkt.');
      setConsent(false);
    } catch {
      setMessage('Het profiel kon niet lokaal worden opgeslagen.');
    }
  }

  function remove() {
    if (!saved || !window.confirm('Verwijder het lokaal opgeslagen Golden-profiel uit deze browser?')) return;
    try {
      clearGoldenProfile(window.localStorage);
      setProfile(emptyProfile());
      setSaved(false);
      setConsent(false);
      setMessage('Het lokale Golden-profiel is verwijderd.');
    } catch {
      setMessage('Het profiel kon niet uit deze browser worden verwijderd.');
    }
  }

  const update = <K extends keyof GoldenWishProfile>(key: K, value: GoldenWishProfile[K]) => {
    setProfile((current) => ({ ...current, [key]: value }));
  };

  return (
    <AppShell>
      <main className="mx-auto max-w-4xl space-y-6 pb-10" data-testid="page-golden-members-admin">
        <header className="rounded-2xl border border-border bg-card p-6">
          <p className="mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">PIN-beheer · Golden</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Golden-profiel beheren</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Dit scherm toont alleen het wensenprofiel dat op deze browser staat. Er is geen serverlijst van Golden-leden;
            profielgegevens worden niet opgehaald of verstuurd.
          </p>
          <Link href="/control-room" className="mt-4 inline-flex rounded-lg border border-border px-3 py-2 text-xs font-semibold">
            Terug naar Control Room
          </Link>
        </header>

        <section className="rounded-2xl border border-border bg-card p-6" aria-label="Lokaal Golden-profiel">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Profiel op dit apparaat</h2>
              <p className="mt-1 text-xs text-muted-foreground">{saved ? 'Er is een lokaal profiel opgeslagen.' : 'Er is nog geen lokaal profiel opgeslagen.'}</p>
            </div>
            <span className="rounded-full border border-border px-3 py-1 text-[10px] font-semibold">Browserlokaal</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold">Voorkeursplaatsen, gescheiden door komma’s
              <input className={fieldClass} value={profile.preferredLocations.join(', ')} onChange={(event) => update('preferredLocations', event.target.value.split(',').map((item) => item.trim()).filter(Boolean))} data-testid="input-golden-admin-locations" />
            </label>
            <label className="text-xs font-semibold">Maxbudget (€)
              <input className={fieldClass} type="number" min="0" value={profile.maxBudget ?? ''} onChange={(event) => update('maxBudget', numberValue(event.target.value))} data-testid="input-golden-admin-budget" />
            </label>
            <label className="text-xs font-semibold">Minimale oppervlakte (m²)
              <input className={fieldClass} type="number" min="0" value={profile.minAreaSqm ?? ''} onChange={(event) => update('minAreaSqm', numberValue(event.target.value))} />
            </label>
            <label className="text-xs font-semibold">Minimaal aantal eenheden
              <input className={fieldClass} type="number" min="0" value={profile.minUnitCount ?? ''} onChange={(event) => update('minUnitCount', numberValue(event.target.value))} />
            </label>
            <label className="text-xs font-semibold">Eigen gebruik (m²)
              <input className={fieldClass} type="number" min="0" value={profile.ownUseAreaSqm ?? ''} onChange={(event) => update('ownUseAreaSqm', numberValue(event.target.value))} />
            </label>
            <label className="text-xs font-semibold">Minimale bruto BAR (%)
              <input className={fieldClass} type="number" min="0" max="100" step="0.1" value={profile.minimumGrossYieldPercent ?? ''} onChange={(event) => update('minimumGrossYieldPercent', numberValue(event.target.value))} />
            </label>
            <label className="text-xs font-semibold">Voorkeur transactie
              <select className={fieldClass} value={profile.transactionPreference ?? ''} onChange={(event) => update('transactionPreference', event.target.value === 'koop' || event.target.value === 'huur' ? event.target.value : null)}>
                <option value="">Niet ingesteld</option><option value="koop">Koop</option><option value="huur">Huur</option>
              </select>
            </label>
            <label className="text-xs font-semibold">Strategie
              <select className={fieldClass} value={profile.strategy ?? ''} onChange={(event) => update('strategy', event.target.value === 'transform_split' ? 'transform_split' : null)}>
                <option value="">Niet ingesteld</option><option value="transform_split">Transformatie / splitsing</option>
              </select>
            </label>
            <label className="text-xs font-semibold">Gewenst energielabel
              <input className={fieldClass} maxLength={10} value={profile.targetEnergyLabel ?? ''} onChange={(event) => update('targetEnergyLabel', event.target.value || null)} />
            </label>
            <label className="text-xs font-semibold">Timing
              <select className={fieldClass} value={profile.timing ?? ''} onChange={(event) => update('timing', event.target.value || null)}>
                <option value="">Niet ingesteld</option><option value="0-3 maanden">0–3 maanden</option><option value="3-6 maanden">3–6 maanden</option><option value="6-12 maanden">6–12 maanden</option><option value="flexibel">Flexibel</option>
              </select>
            </label>
            {(['monumentRisk', 'vacancyRisk', 'renovationRisk'] as const).map((key) => (
              <label key={key} className="text-xs font-semibold">{key === 'monumentRisk' ? 'Monumentenrisico' : key === 'vacancyRisk' ? 'Leegstandsrisico' : 'Renovatierisico'}
                <select className={fieldClass} value={profile[key] ?? ''} onChange={(event) => update(key, event.target.value === 'accept' || event.target.value === 'avoid' ? event.target.value : null)}>
                  <option value="">Niet ingesteld</option><option value="accept">Aanvaardbaar</option><option value="avoid">Liever vermijden</option>
                </select>
              </label>
            ))}
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={profile.partialOwnUse} onChange={(event) => update('partialOwnUse', event.target.checked)} /> Deels zelf gebruiken</label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={profile.energyTransition} onChange={(event) => update('energyTransition', event.target.checked)} /> Energietransitie meenemen</label>
            <label className="text-xs font-semibold">Gebruik resterende ruimte
              <select className={fieldClass} value={profile.remainderUse ?? ''} onChange={(event) => update('remainderUse', event.target.value === 'rent_or_sell' ? 'rent_or_sell' : null)}>
                <option value="">Niet ingesteld</option><option value="rent_or_sell">Verhuren of verkopen</option>
              </select>
            </label>
          </div>

          <div className="mt-6 rounded-xl border border-border bg-muted/30 p-4">
            <label className="flex items-start gap-2 text-xs leading-5">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1" data-testid="checkbox-golden-admin-consent" />
              Ik geef opnieuw toestemming om dit profiel uitsluitend in deze browser op te slaan.
            </label>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" disabled={!consent} onClick={save} className="rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50" data-testid="button-golden-admin-save">Lokaal opslaan</button>
              <button type="button" disabled={!saved} onClick={remove} className="rounded-lg border border-destructive/40 px-4 py-2.5 text-xs font-bold text-destructive disabled:opacity-50" data-testid="button-golden-admin-delete">Profiel verwijderen</button>
            </div>
            {message && <p className="mt-3 text-xs" role="status" data-testid="status-golden-admin">{message}</p>}
          </div>
        </section>
        <p className="text-xs leading-5 text-muted-foreground">
          Contactgegevens, serveropslag en een gedeelde ledenlijst zijn niet onderdeel van dit lokale profielbeheer.
          Geen contact met verkopers of biedingen worden vanuit dit scherm gestart.
        </p>
      </main>
    </AppShell>
  );
}
