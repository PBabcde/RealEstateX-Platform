import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowUpRight, Compass, FileCheck2, Search, ShieldCheck } from "lucide-react";
import { HomepageCatchOfTheDay } from "@/components/homepage-modules";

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
  return <div className="min-h-[100dvh] overflow-hidden bg-[#f1f1e9] text-[#293d35]" data-testid="page-public-catch">
    <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
      <Link href="/" className="inline-flex items-center gap-3" data-testid="link-realestatex-home"><img src={`${import.meta.env.BASE_URL}logo.svg`} alt="RealEstateX" className="h-8" /><span className="hidden border-l border-[#d4d7cd] pl-3 text-[10px] font-semibold uppercase tracking-[.14em] text-[#738077] sm:block">Objectonderzoek</span></Link>
      <nav className="flex items-center gap-2" aria-label="Hoofdnavigatie">
        <Link href="/golden-profiel" className="rounded-xl border border-[#cdd5ca] bg-[#f8f8f2] px-3.5 py-2.5 text-xs font-bold text-[#3e654a] transition hover:bg-[#e8eee5]" data-testid="nav-link-golden-profile">Golden-profiel</Link>
        <Link href="/sign-in" className="px-3 py-2 text-xs font-bold text-[#607067] hover:text-[#293d35]" data-testid="link-login">Aanmelden</Link>
      </nav>
    </header>

    <main className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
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

      <div id="catch-of-the-day" className="scroll-mt-5 pt-3">
        <HomepageCatchOfTheDay />
      </div>

      <section className="mt-6 grid gap-4 md:grid-cols-[1fr_1.3fr]" aria-label="Zoekringen en profiel">
        <article className="rounded-2xl border border-[#d9ddd1] bg-[#e8ede3] p-5 sm:p-7" data-testid="section-search-rings">
          <p className="mono text-[9px] font-semibold uppercase tracking-[.16em] text-[#72836f]">Zoekgebied</p><h2 className="display mt-2 text-xl font-bold">Drie ringen, duidelijk afgebakend.</h2>
          <ul className="mt-4 space-y-3 text-xs text-[#566a5b]">
            <li className="flex justify-between gap-4 border-b border-[#d3dbcf] pb-2"><span>01 · Gorinchem e.o.</span><span className="mono text-[9px]">RING 1</span></li>
            <li className="flex justify-between gap-4 border-b border-[#d3dbcf] pb-2"><span>02 · Het Gooi</span><span className="mono text-[9px]">RING 2</span></li>
            <li className="flex justify-between gap-4"><span>03 · Vlaanderen, Portugal, Panama</span><span className="mono text-[9px]">RING 3</span></li>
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
      <footer className="mt-10 flex flex-col gap-2 border-t border-[#d9ddd1] pt-5 text-[10px] leading-5 text-[#7a877c] sm:flex-row sm:items-center sm:justify-between">
        <span>RealEstateX.nl · Vastgoedinformatie kan onvolledig zijn en vraagt om eigen controle.</span>
        <Link href="/golden-profiel" className="font-semibold text-[#55715a] underline underline-offset-4" data-testid="link-footer-golden">Profiel lokaal beheren</Link>
      </footer>
    </main>
  </div>;
}
