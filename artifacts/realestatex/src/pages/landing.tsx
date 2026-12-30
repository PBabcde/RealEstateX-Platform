import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowUpRight, BookOpenCheck, Calculator, Compass, FileCheck2, Globe2, Search, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { HomepageCatchOfTheDay, HomepageContributionLinks, HomepageNewsAndCommunity } from "@/components/homepage-modules";
import { CatchQuickStart } from "@/components/catch-quick-start";
import { InnovationIntake } from "@/components/innovation-intake";
import { LeadCaptureDialog } from "@/components/lead-capture-dialog";

const SITE_URL = "https://realestatex.nl";
const TITLE = "RealEstateX — gepubliceerde Catch-kandidaten";
const DESCRIPTION = "Onderzoek handmatig ingevoerde vastgoedkandidaten. Bekijk zoekringen, ingevoerde feiten en bronnen eerlijk naast je Golden-profiel.";

export function useCanonical() {
  useEffect(() => {
    document.title = TITLE;
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
    }
    link.href = `${SITE_URL}${window.location.pathname.replace(import.meta.env.BASE_URL.replace(/\/$/, ""), "") || "/"}`;
  }, []);
}

export function Landing() {
  useCanonical();
  const leadButton = useRef<HTMLButtonElement>(null);
  const lastLeadOpener = useRef<HTMLElement | null>(null);
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadSource, setLeadSource] = useState("public_report_unlock");
  const [leadTitle, setLeadTitle] = useState("Ontvang informatie over het vastgoedrapport");
  const [leadIntro, setLeadIntro] = useState("Laat je e-mailadres achter als je informatie wilt ontvangen. We versturen je aanvraag alleen na expliciete toestemming.");
  const [leadInterest, setLeadInterest] = useState("Vastgoedrapport");
  const [leadMessage, setLeadMessage] = useState("");
  const openLead = (
    event: MouseEvent<HTMLElement>,
    source = "public_report_unlock",
    title = "Ontvang informatie over het vastgoedrapport",
    intro = "Laat je e-mailadres achter als je informatie wilt ontvangen. We versturen je aanvraag alleen na expliciete toestemming.",
    interest = "Vastgoedrapport",
    message = "",
  ) => {
    lastLeadOpener.current = event.currentTarget;
    setLeadSource(source);
    setLeadTitle(title);
    setLeadIntro(intro);
    setLeadInterest(interest);
    setLeadMessage(message);
    setLeadOpen(true);
  };
  return <div className="min-h-[100dvh] overflow-hidden bg-[#f1f1e9] text-[#293d35]" data-testid="page-public-catch">
    <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
      <Link href="/" className="inline-flex items-center gap-3" data-testid="link-realestatex-home"><img src={`${import.meta.env.BASE_URL}logo.svg`} alt="RealEstateX" className="h-8" /><span className="hidden border-l border-[#d4d7cd] pl-3 text-[10px] font-semibold uppercase tracking-[.14em] text-[#738077] lg:block">Objectonderzoek</span></Link>
      <nav className="flex shrink-0 items-center gap-2" aria-label="Hoofdnavigatie">
        <Link href="/admin-access" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-xl border border-[#9fb8a3] bg-[#e8f0e8] px-3 py-2.5 text-[11px] font-bold text-[#2f5d40] transition hover:bg-[#dce9dc] sm:px-3.5 sm:text-xs" data-testid="link-admin-pin">Publiceren · PIN</Link>
        <Link href="/golden-profiel" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-xl border border-[#cdd5ca] bg-[#f8f8f2] px-3 py-2.5 text-[11px] font-bold text-[#3e654a] transition hover:bg-[#e8eee5] sm:px-3.5 sm:text-xs" data-testid="nav-link-golden-profile">Golden-profiel</Link>
        <Link href="/sign-in" className="px-3 py-2 text-xs font-bold text-[#607067] hover:text-[#293d35]" data-testid="link-login">Aanmelden</Link>
      </nav>
    </header>

    <nav aria-label="Publieke tools" className="mx-auto max-w-7xl px-5 sm:px-8" data-testid="nav-public">
      <ul className="flex gap-2 overflow-x-auto pb-2 text-xs font-semibold text-[#617268]">
        <li><a href="#catch-of-the-day" className="block whitespace-nowrap rounded-lg border border-[#e4d8c2] bg-[#f7f1e6] px-3 py-2 text-[#654f31] hover:bg-[#efe6d6]" data-testid="nav-link-catch-search">Catch zoeken</a></li>
        <li><Link href="/calculators" className="block whitespace-nowrap rounded-lg border border-[#d9ddd1] bg-[#f9f8f1] px-3 py-2" data-testid="nav-link-calculators">Rekentools</Link></li>
        <li><Link href="/dashboard" className="block whitespace-nowrap rounded-lg border border-[#bfd0c1] bg-[#edf4ef] px-3 py-2 text-[#315c45]" data-testid="nav-link-homepage-coach">X Innovation Coach</Link></li>
        <li><Link href="/cirkel-1/preview" className="block whitespace-nowrap rounded-lg border border-[#d9ddd1] bg-[#f9f8f1] px-3 py-2" data-testid="nav-link-circle-one-preview">Cirkel 1 preview</Link></li>
        <li><Link href="/innovation-center" className="block whitespace-nowrap rounded-lg border border-[#d9ddd1] bg-[#f9f8f1] px-3 py-2" data-testid="nav-link-innovation-center">Innovation Center</Link></li>
        <li><Link href="/golden-profiel" className="block whitespace-nowrap rounded-lg border border-[#cbd9c8] bg-[#edf2ea] px-3 py-2 text-[#41624a]" data-testid="nav-link-golden-profile">Golden-profiel</Link></li>
      </ul>
    </nav>

    <main className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
      <section className="mb-4 grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4" aria-label="Catch, Golden, coach en beheer" data-testid="section-homepage-quick-actions">
        <a href="#catch-of-the-day" className="flex min-h-16 items-center gap-2 rounded-xl border border-[#d9c9ac] bg-[#f7f1e6] px-3 py-2 text-[#503e28] transition-colors hover:bg-[#efe6d6]" data-testid="link-quick-catch">
          <Search size={17} className="shrink-0" aria-hidden="true" />
          <span><strong className="block text-xs">Catch zoeken</strong><span className="block text-[10px] leading-4">Alleen gepubliceerde kandidaten</span></span>
        </a>
        <Link href="/golden-profiel" className="flex min-h-16 items-center gap-2 rounded-xl border border-[#bfd0c1] bg-[#edf4ef] px-3 py-2 text-[#315c45] transition-colors hover:bg-[#e2eee7]" data-testid="link-quick-golden">
          <Sparkles size={17} className="shrink-0" aria-hidden="true" />
          <span><strong className="block text-xs">Golden-profiel</strong><span className="block text-[10px] leading-4">Wensen en matching</span></span>
        </Link>
        <Link href="/dashboard" className="flex min-h-16 items-center gap-2 rounded-xl border border-[#bfd0c1] bg-[#edf4ef] px-3 py-2 text-[#315c45] transition-colors hover:bg-[#e2eee7]" data-testid="link-quick-coach">
          <Sparkles size={17} className="shrink-0" aria-hidden="true" />
          <span><strong className="block text-xs">X Innovation Coach</strong><span className="block text-[10px] leading-4">Kansen die passen bij uw wensen</span></span>
        </Link>
        <Link href="/control-room/homepage" className="col-span-2 flex min-h-16 items-center gap-2 rounded-xl border border-[#d9ddd1] bg-[#f9f8f1] px-3 py-2 text-[#3e654a] transition-colors hover:bg-white sm:col-span-1" data-testid="link-quick-source-scan">
          <BookOpenCheck size={17} className="shrink-0 text-[#287b6a]" aria-hidden="true" />
          <span><strong className="block text-xs">Catch beheren &amp; publiceren</strong><span className="block text-[10px] leading-4">Concepten en bronregister · PIN</span></span>
        </Link>
      </section>

      <CatchQuickStart />

      <div id="catch-of-the-day" className="scroll-mt-5 pt-3">
        <HomepageCatchOfTheDay />
      </div>

      <section className="relative grid min-h-[440px] items-center gap-8 py-8 sm:py-12 lg:grid-cols-[1.1fr_.9fr] lg:py-16" aria-labelledby="hero-title">
        <div className="absolute -right-20 top-8 -z-0 hidden h-[390px] w-[390px] rounded-full border border-[#d6d9cc] lg:block" aria-hidden="true"><div className="absolute inset-8 rounded-full border border-[#d6d9cc]" /><div className="absolute inset-[68px] rounded-full border border-dashed border-[#c9d0c2]" /><div className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#b9854b]" /><span className="absolute left-[27%] top-[18%] h-2 w-2 rounded-full bg-[#64836c]" /><span className="absolute bottom-[18%] right-[24%] h-2 w-2 rounded-full bg-[#64836c]" /></div>
        <div className="relative z-[1]">
          <p className="mono flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.2em] text-[#6f816e]"><span className="h-px w-8 bg-[#b17b43]" /> Catch · research, geen feed</p>
          <h1 id="hero-title" className="display mt-5 max-w-3xl text-[2.8rem] font-bold leading-[.98] tracking-[-.065em] text-[#263a32] sm:text-6xl lg:text-[4.5rem]">Eerst de feiten.<br /><span className="text-[#69816d]">Dan pas een kans.</span></h1>
          <p className="mt-6 max-w-xl text-sm leading-7 text-[#69786e] sm:text-base">{DESCRIPTION}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#catch-of-the-day" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#29483a] px-5 text-xs font-bold text-[#f7f4eb] transition hover:bg-[#20392e]" data-testid="button-hero-catch"><Search size={15} /> Bekijk kandidaten <ArrowDown size={14} /></a>
            <Link href="/golden-profiel" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-[#cbd5c8] bg-[#f8f8f2] px-5 text-xs font-bold text-[#41624a] transition hover:bg-[#e8eee5]" data-testid="button-hero-golden">Stel mijn Golden-profiel in <ArrowUpRight size={14} /></Link>
          </div>
          <p className="mt-5 flex items-center gap-2 text-[10px] text-[#7b887d]"><ShieldCheck size={13} /> Gepubliceerd door de eigenaar · onbekend blijft onbekend</p>
        </div>
        <aside className="relative z-[1] rounded-[1.7rem] border border-[#d9d9cd] bg-[#f9f8f1] p-5 shadow-[0_20px_55px_rgba(41,61,53,.08)] sm:p-7" data-testid="card-research-principles">
          <div className="flex items-center justify-between"><span className="mono text-[9px] font-semibold uppercase tracking-[.17em] text-[#788678]">Onderzoeksnotitie · 01</span><Compass size={17} className="text-[#a87946]" /></div>
          <h2 className="display mt-7 text-2xl font-bold tracking-[-.04em]">Een zorgvuldig bijgehouden shortlist.</h2>
          <p className="mt-3 text-sm leading-6 text-[#69786e]">RealEstateX toont kandidaten die handmatig zijn ingevoerd en expliciet gepubliceerd. Geen automatische woningfeed en geen belofte van nieuw aanbod.</p>
          <div className="mt-7 space-y-3">
            <div className="flex gap-3 rounded-xl bg-[#f0f2e9] p-3.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#e2e9dd] text-[#507457]"><FileCheck2 size={15} /></span><span><strong className="block text-xs">Herkomst zichtbaar</strong><span className="mt-1 block text-[10px] leading-4 text-[#78847a]">Bronlink alleen wanneer bronlabel én URL zijn opgegeven.</span></span></div>
            <div className="flex gap-3 rounded-xl bg-[#f5f1e7] p-3.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#eee5d4] text-[#9a7545]"><Compass size={15} /></span><span><strong className="block text-xs">Match is geen oordeel</strong><span className="mt-1 block text-[10px] leading-4 text-[#817a68]">Punten vergelijken alleen wensen met bekende invoer.</span></span></div>
          </div>
        </aside>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-[1fr_1.3fr]" aria-label="Zoekringen en profiel">
        <article className="rounded-2xl border border-[#d9ddd1] bg-[#e8ede3] p-5 sm:p-7" data-testid="section-search-rings">
          <p className="mono text-[9px] font-semibold uppercase tracking-[.16em] text-[#72836f]">Zoekgebied</p><h2 className="display mt-2 text-xl font-bold">Drie ringen, duidelijk afgebakend.</h2>
          <ul className="mt-4 space-y-3 text-xs text-[#566a5b]">
            <li className="flex justify-between gap-4 border-b border-[#d3dbcf] pb-2"><span>01 · Gorinchem e.o.</span><span className="mono text-[9px]">RING 1</span></li>
            <li className="flex justify-between gap-4 border-b border-[#d3dbcf] pb-2"><span>02 · Het Gooi</span><span className="mono text-[9px]">RING 2</span></li>
            <li className="flex justify-between gap-4 border-b border-[#d3dbcf] pb-2"><span>03a · Vlaanderen</span><span className="mono text-[9px]">ACTIEF</span></li>
            <li className="flex justify-between gap-4 border-b border-[#d3dbcf] pb-2"><span>03b · Spanje</span><span className="mono text-[9px]">ACTIEF</span></li>
            <li className="flex justify-between gap-4 border-b border-[#d3dbcf] pb-2"><span>03c · Portugal</span><span className="mono text-[9px]">IN ONTWIKKELING</span></li>
            <li className="flex justify-between gap-4"><span>03d · Panama</span><span className="mono text-[9px]">IN ONTWIKKELING</span></li>
          </ul>
          <p className="mt-4 text-[10px] leading-4 text-[#718072]">Een kandidaat verschijnt alleen in een ring wanneer die ring bij invoer is vastgelegd.</p>
        </article>
        <article className="flex flex-col justify-between gap-5 rounded-2xl border border-[#dcd8ca] bg-[#faf8f0] p-5 sm:flex-row sm:items-end sm:p-7" data-testid="section-golden-intro">
          <div><p className="mono text-[9px] font-semibold uppercase tracking-[.16em] text-[#9b7b4e]">Golden · browserlokaal</p><h2 className="display mt-2 text-2xl font-bold tracking-[-.04em]">Jouw wensen blijven van jou.</h2><p className="mt-2 max-w-xl text-sm leading-6 text-[#69766a]">Maak optioneel een wensenprofiel aan. Alleen na expliciete toestemming wordt het in deze browser opgeslagen; je profiel wordt niet naar de server gestuurd.</p></div>
          <Link href="/golden-profiel" className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-[#c9d5c9] px-4 text-xs font-bold text-[#45654e] hover:bg-[#edf2ea]" data-testid="link-intro-golden">Open Golden-profiel <ArrowUpRight size={14} /></Link>
        </article>
      </section>
      <section className="mt-8 rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 sm:p-7" aria-labelledby="scenario-guides-title" data-testid="section-scenario-guides">
        <p className="mono text-[10px] uppercase tracking-[0.16em] text-[#58745f]">Scenario’s met bronnen</p>
        <h2 id="scenario-guides-title" className="display mt-2 text-xl font-bold">Verken drie vastgoedvragen</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#69786e]">Praktische uitleg met officiële verwijzingen en controledatum. Indicatief; geen vergunningsoordeel, WWS-berekening, taxatie of financieel advies.</p>
        <ul className="mt-4 grid gap-2 sm:grid-cols-3">
          <li><Link className="block rounded-xl border border-[#d9ddd1] bg-white p-3 text-sm font-semibold hover:bg-[#e8eee5]" href="/scenarios/huis-splitsen-kosten-vergunning" data-testid="link-scenario-splitting">Huis splitsen: kosten en vergunning</Link></li>
          <li><Link className="block rounded-xl border border-[#d9ddd1] bg-white p-3 text-sm font-semibold hover:bg-[#e8eee5]" href="/scenarios/wws-punten-berekenen" data-testid="link-scenario-wws">WWS-punten controleren</Link></li>
          <li><Link className="block rounded-xl border border-[#d9ddd1] bg-white p-3 text-sm font-semibold hover:bg-[#e8eee5]" href="/scenarios/overwaarde-benutten" data-testid="link-scenario-equity">Overwaarde verkennen</Link></li>
        </ul>
      </section>

      <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Rekentools, coach en beheer" data-testid="section-homepage-support-actions">
        <Link href="/calculators" className="flex min-h-20 items-center gap-3 rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-4 text-sm font-bold hover:bg-white" data-testid="link-home-calculators"><Calculator size={18} className="shrink-0 text-[#55745e]" /><span><span className="block">Rekentools</span><span className="mt-1 block text-[10px] font-normal text-[#718072]">Waardering, huurreturn, hypotheek en bijdrage via Tikkie na je resultaat</span></span></Link>
        <Link href="/dashboard" className="flex min-h-20 items-center gap-3 rounded-2xl border border-[#bfd0c1] bg-[#edf4ef] p-4 text-sm font-bold text-[#315c45] hover:bg-[#e2eee7]" data-testid="link-home-coach"><Sparkles size={18} className="shrink-0 text-[#55745e]" /><span><span className="block">X Innovation Coach</span><span className="mt-1 block text-[10px] font-normal text-[#52705a]">Kansen die passen bij uw wensen</span></span></Link>
        <Link href="/innovation-center" className="flex min-h-20 items-center gap-3 rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-4 text-sm font-bold hover:bg-white" data-testid="link-home-innovation-center"><Globe2 size={18} className="shrink-0 text-[#55745e]" /><span><span className="block">Internationaal verkennen</span><span className="mt-1 block text-[10px] font-normal text-[#718072]">Naar het Innovation Center</span></span></Link>
        <Link href="/admin-access" className="flex min-h-20 items-center gap-3 rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-4 text-sm font-bold hover:bg-white" data-testid="link-home-pin"><BookOpenCheck size={18} className="shrink-0 text-[#55745e]" /><span><span className="block">Eigenaarstoegang</span><span className="mt-1 block text-[10px] font-normal text-[#718072]">Beheer openen met de bestaande PIN</span></span></Link>
      </section>

      <section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Vastgoedmogelijkheden" data-testid="section-homepage-features">
        <Link href="/calculators" className="rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 transition hover:bg-white" data-testid="feature-rendement-wws">
          <Calculator size={19} className="text-[#55745e]" /><h2 className="display mt-3 text-lg font-bold">Rendement & WWS-indicatie</h2>
          <p className="mt-2 text-xs leading-5 text-[#718072]">Reken scenario’s door en leg handmatig een indicatie vast; geen officiële of geverifieerde WWS-berekening.</p>
        </Link>
        <Link href="/property-transformer" className="rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 transition hover:bg-white" data-testid="feature-property-transformer">
          <Sparkles size={19} className="text-[#55745e]" /><h2 className="display mt-3 text-lg font-bold">Property Transformer</h2>
          <p className="mt-2 text-xs leading-5 text-[#718072]">Werk lokaal in je browser aan een renovatieconcept; je gekozen scenario blijft bij jouw project.</p>
        </Link>
        <a href="https://energyxsuite.nl/?ref=realestatex" target="_blank" rel="noopener noreferrer" className="rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 transition hover:bg-white" data-testid="feature-energy-transition">
          <Globe2 size={19} className="text-[#55745e]" /><h2 className="display mt-3 text-lg font-bold">Energie & verduurzaming</h2>
          <p className="mt-2 text-xs leading-5 text-[#718072]">Verken energiegegevens en scenario’s via EnergyX op energyxsuite.nl.</p>
        </a>
      </section>

      <section className="mt-8 grid gap-5 lg:grid-cols-[1.15fr_.85fr]" aria-label="Rapportvoorbeeld en leadformulier">
        <article className="rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 sm:p-7" data-testid="section-public-report-preview">
          <div className="flex items-start justify-between gap-4"><div><p className="mono text-[10px] uppercase tracking-[0.16em] text-[#58745f]">Rapportvoorbeeld</p><h2 className="display mt-2 text-xl font-bold">Een voorproefje van je vastgoedrapport</h2></div><Zap size={19} className="shrink-0 text-[#58745f]" /></div>
          <div className="mt-5 rounded-xl border border-[#d9ddd1] bg-white p-4">
            <p className="text-sm font-semibold">Je rapport toont uitkomsten op basis van jouw ingevoerde cijfers.</p>
            <p className="mt-2 text-xs leading-5 text-[#718072]">Er staan hier geen voorbeeldobjecten of fictieve rendementen. Bereken eerst een scenario; onbekende waarden blijven onbekend.</p>
          </div>
          <button ref={leadButton} onClick={(event) => openLead(event)} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#29483a] px-4 text-xs font-bold text-[#f7f4eb]" data-testid="button-open-lead">Ontvang informatie over het rapport <ArrowUpRight size={13} /></button>
          <p className="mt-3 text-[10px] leading-5 text-[#718072]">Vrijwillige bijdrage is vrijblijvend. Een aanvraag wordt alleen met je expliciete toestemming verstuurd.</p>
        </article>
        <div className="rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 sm:p-7" data-testid="section-energyx-link">
          <p className="mono text-[10px] uppercase tracking-[0.16em] text-[#58745f]">X Innovation Suite</p>
          <h2 className="display mt-2 text-xl font-bold">EnergyX</h2>
          <p className="mt-2 text-sm leading-6 text-[#69786e]">Verken energiegegevens en verduurzamingsscenario’s. Controleer uitkomsten aan de hand van actuele bronnen.</p>
          <a href="https://energyxsuite.nl/?ref=realestatex" target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#cdd5ca] bg-white px-4 text-xs font-bold text-[#3e654a]" data-testid="link-energyx">Bekijk EnergyX <ArrowUpRight size={13} /></a>
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 sm:p-7" aria-labelledby="international-opportunities-title" data-testid="section-international-opportunities">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="mono text-[10px] uppercase tracking-[0.16em] text-[#58745f]">Internationale verkenning · geen aanbodfeed</p><h2 id="international-opportunities-title" className="display mt-2 text-2xl font-bold tracking-[-0.04em]">Verken regio’s, niet fictieve objecten</h2><p className="mt-2 max-w-2xl text-xs leading-5 text-[#69786e]">Deze regioverwijzingen zijn geen actuele aanbiedingen, objecten of rendementsscores. De scanner toont alleen door de eigenaar ingevoerde en gepubliceerde gegevens met bronvermelding.</p></div>
          <Globe2 size={20} className="text-[#58745f]" />
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {[
            { country: "Spain", area: "Regioverkenning · geen object" },
            { country: "Portugal", area: "Ring 3 · geen object zonder invoer" },
            { country: "Panama", area: "Ring 3 · geen object zonder invoer" },
          ].map((item) => <article key={item.country} className="rounded-xl border border-[#d7e2d8] bg-white/70 p-4" data-testid={`card-international-${item.country.toLowerCase()}`}>
            <p className="text-sm font-bold">{item.country}</p><p className="mt-1 text-[10px] text-[#718072]">{item.area}</p><p className="mt-2 text-[10px] leading-4 text-[#718072]">Geen live aanbod of score weergegeven.</p>
          </article>)}
        </div>
        <button onClick={(event) => openLead(event, "international_opportunities", "Internationale verkenning volgen", "Laat je gegevens alleen achter als je zelf informatie wilt ontvangen. Versturen vraagt om expliciete toestemming.", "Internationale verkenning")} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#cdd5ca] bg-white px-4 text-xs font-bold text-[#3e654a]" data-testid="button-international-interest">Interesse in internationale verkenning <ArrowUpRight size={13} /></button>
        <Link href="/innovation-center" className="ml-3 mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#cdd5ca] bg-white px-4 text-xs font-bold text-[#3e654a]" data-testid="link-community-innovation-center">Open Innovation Center <ArrowUpRight size={13} /></Link>
      </section>

      <HomepageNewsAndCommunity />
      <div className="mt-5" data-testid="section-innovation-intake"><InnovationIntake compact /></div>

      <section className="mt-5 grid gap-4 rounded-2xl border border-[#d9ddd1] bg-[#f9f8f1] p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-7" aria-labelledby="community-title" data-testid="section-community-partner">
        <div>
          <p className="mono text-[10px] uppercase tracking-[0.16em] text-[#58745f]">Innovation Center</p>
          <h2 id="community-title" className="display mt-2 text-xl font-bold">Blijf op de hoogte of werk samen</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#69786e]">Meld je alleen aan als je zelf updates wilt ontvangen of wilt meedenken. De aanvraag wordt pas na jouw expliciete toestemming verstuurd. <Link href="/innovation-center" className="font-semibold text-[#287b6a] underline underline-offset-4" data-testid="link-community-innovation-center-secondary">Bekijk het Innovation Center</Link></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={(event) => openLead(event, "beta_community", "Doe mee aan de bètacommunity", "Test nieuwe onderdelen en geef feedback. De aanvraag wordt alleen na expliciete toestemming verstuurd.", "Bètacommunity")} className="rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground" data-testid="button-beta-community">Bètacommunity</button>
          <button onClick={(event) => openLead(event, "partner_interest", "Interesse in samenwerking", "Laat je gegevens alleen achter als je zelf een samenwerkingsaanvraag wilt versturen; toestemming is verplicht.", "Partnerschap")} className="rounded-xl border border-border px-4 py-3 text-xs font-bold hover:bg-secondary" data-testid="button-partner-interest">Partnerinteresse</button>
          <button onClick={(event) => openLead(event, "newsletter_signup", "RealEstateX-updates", "Meld je alleen aan als je zelf updates wilt ontvangen. Versturen vraagt om expliciete toestemming.", "Nieuwsbrief en updates")} className="rounded-xl border border-border px-4 py-3 text-xs font-bold hover:bg-secondary" data-testid="button-newsletter-signup">Updates</button>
        </div>
      </section>
      <HomepageContributionLinks />

      <footer className="mt-10 flex flex-col gap-2 border-t border-[#d9ddd1] pt-5 text-[10px] leading-5 text-[#7a877c] sm:flex-row sm:items-center sm:justify-between">
        <span>RealEstateX.nl · Vastgoedinformatie kan onvolledig zijn en vraagt om eigen controle.</span>
        <div className="flex flex-wrap gap-4">
          <Link href="/calculators" className="font-semibold text-[#55715a] underline underline-offset-4" data-testid="link-footer-calculators">Rekentools & Tikkie-bijdrage</Link>
          <Link href="/admin-access" className="font-semibold text-[#55715a] underline underline-offset-4" data-testid="link-footer-pin">Beheer · PIN</Link>
          <Link href="/golden-profiel" className="font-semibold text-[#55715a] underline underline-offset-4" data-testid="link-footer-golden">Profiel lokaal beheren</Link>
        </div>
      </footer>
    </main>
    {leadOpen && <LeadCaptureDialog
      source={leadSource}
      title={leadTitle}
      intro={leadIntro}
      defaultInterest={leadInterest}
      defaultMessage={leadMessage}
      returnFocusTarget={lastLeadOpener.current ?? leadButton.current}
      onClose={() => setLeadOpen(false)}
    />}
  </div>;
}
