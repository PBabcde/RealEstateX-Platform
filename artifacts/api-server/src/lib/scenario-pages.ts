import type { Request, RequestHandler } from "express";

const SITE_URL = "https://realestatex.nl";
const SOURCES_CHECKED = "17 december 2026";

type ScenarioPage = {
  slug: string;
  title: string;
  description: string;
  eyebrow: string;
  intro: string;
  sections: Array<{ title: string; paragraphs: string[]; bullets?: string[] }>;
  sources: Array<{ title: string; href: string; note: string }>;
};

export const SCENARIO_PAGES: readonly ScenarioPage[] = [
  {
    slug: "huis-splitsen-kosten-vergunning",
    title: "Huis splitsen: kosten en vergunningen controleren",
    description:
      "Een praktische checklist voor het verkennen van kosten en vergunningen bij het splitsen van een woning. Regels verschillen per gemeente; controleer bronnen.",
    eyebrow: "Indicatief scenario · woning splitsen",
    intro:
      "Een splitsingsplan begint met lokale regels en een bouwkundige verkenning. RealEstateX geeft hier geen vergunningsoordeel en rekent geen standaardbedrag voor splitsingskosten.",
    sections: [
      {
        title: "Welke kostenposten moet u onderzoeken?",
        paragraphs: [
          "Maak per pand een eigen begroting. Afhankelijk van het plan kunnen onderzoek, tekeningen en advies, vergunningaanvragen, bouwkundige aanpassingen, brand- en geluidsmaatregelen, aansluitingen en eventuele notariële of kadastrale stappen een rol spelen. Niet iedere post geldt voor ieder project.",
          "Vraag offertes en gemeentelijke informatie op voordat u bedragen in een scenario zet. Deze pagina bevat geen marktgemiddelden of gegarandeerde opbrengsten.",
        ],
        bullets: [
          "Leg vast of u bouwkundig, kadastraal of voor verhuur wilt splitsen.",
          "Controleer het omgevingsplan en de vergunningcheck voor de exacte locatie.",
          "Vraag de gemeente welke aanvullende lokale vergunningen of voorwaarden gelden.",
          "Laat de technische en juridische haalbaarheid door bevoegde deskundigen beoordelen.",
        ],
      },
      {
        title: "Vergunningen zijn locatieafhankelijk",
        paragraphs: [
          "De landelijke informatiebron noemt onder meer mogelijke omgevings-, splitsings-, woningvormings- en verhuurvergunningen. Welke daarvan nodig zijn, hangt af van de gemeente, de locatie en wat u precies wilt doen.",
          "Gebruik de Omgevingsloket Vergunningcheck als eerste oriëntatie en bevestig de uitkomst bij de gemeente. De check is geen definitieve toestemming.",
        ],
      },
      {
        title: "Maak daarna een eigen rekenscenario",
        paragraphs: [
          "De bestaande rekentools berekenen waardering, huurreturn en hypotheeklasten op basis van uw invoer. Ze bepalen niet de splitsingskosten, vergunningkans, bouwkundige staat of juridische haalbaarheid.",
        ],
      },
    ],
    sources: [
      {
        title: "Ondernemersplein — Woonruimte splitsen of samenvoegen",
        href: "https://ondernemersplein.overheid.nl/wetten-en-regels/woonruimte-splitsen-of-samenvoegen",
        note: "Landelijke uitleg; voorwaarden kunnen per gemeente verschillen.",
      },
      {
        title: "Omgevingsloket — Vergunningcheck",
        href: "https://omgevingswet.overheid.nl/checken",
        note: "Controleer de werkzaamheden voor de specifieke locatie.",
      },
    ],
  },
  {
    slug: "wws-punten-berekenen",
    title: "WWS-punten berekenen: controleer de onderdelen",
    description:
      "Lees welke woningkenmerken in het WWS een rol spelen en controleer de officiële regels. RealEstateX biedt geen geverifieerde WWS-puntentelling.",
    eyebrow: "Indicatief scenario · WWS",
    intro:
      "Het woningwaarderingsstelsel kent officiële regels en een actuele puntentelling. De WWS-velden in RealEstateX zijn handmatige indicaties; deze app berekent geen officiële puntenscore of maximale huurprijs.",
    sections: [
      {
        title: "Verzamel gegevens per onderdeel",
        paragraphs: [
          "De Huurcommissie beschrijft het waarderingsstelsel per type woonruimte en rubriek. Welke gegevens tellen en hoe ze worden gewaardeerd, moet u controleren in het actuele beleidsboek en de toepasselijke regels.",
        ],
        bullets: [
          "Verzamel woningoppervlaktes en gegevens over vertrekken en overige ruimten.",
          "Controleer energieprestatie, voorzieningen en de relevante WOZ-informatie.",
          "Noteer of de woonruimte zelfstandig of onzelfstandig is.",
          "Volg de officiële regels voor uitzonderingen, afronding en de maximale huurprijs.",
        ],
      },
      {
        title: "Gebruik geen handmatige invoer als officiële uitkomst",
        paragraphs: [
          "Een handmatig ingevoerd puntentotaal in RealEstateX is alleen bedoeld om een eigen scenario te noteren. Het is geen gevalideerde WWS-berekening, juridisch advies of bevestiging van een toegestane huurprijs.",
          "De Huurcommissie vermeldt dat de beleidsboeken op haar beleidsboekenpagina gelden vanaf 1 januari 2027. Controleer welke versie past bij de datum waarop uw waardering betrekking heeft; pas een nieuwe editie niet automatisch toe op een eerdere periode.",
          "Raadpleeg de Huurcommissie voor het toepasselijke waarderingsstelsel en de officiële hulpmiddelen. Controleer wijzigingen vóór u een huurprijs vaststelt.",
        ],
      },
      {
        title: "Vergelijk uw aannames in de rekentools",
        paragraphs: [
          "De rekentools kunnen een eigen huurreturn- of hypotheekscenario doorrekenen. Zij nemen geen officiële WWS-punten of maximale huurprijs over en vervangen de Huurcommissie niet.",
        ],
      },
    ],
    sources: [
      {
        title: "Huurcommissie — Waarderingsstelsel zelfstandige woonruimte",
        href: "https://www.huurcommissie.nl/support/beleidsboeken/waarderingsstelsel-zelfstandige-woonruimte/algemene-toelichting",
        note: "Raadpleeg de actuele regels en toepasselijke bijlagen.",
      },
      {
        title: "Huurcommissie — Beleidsboeken",
        href: "https://www.huurcommissie.nl/huurcommissie-helpt/beleidsboeken",
        note: "Controleer of regels voor zelfstandige of onzelfstandige woonruimte gelden.",
      },
    ],
  },
  {
    slug: "overwaarde-benutten",
    title: "Overwaarde benutten: maak een eigen scenario",
    description:
      "Verken vragen rond overwaarde zonder taxatie of leenadvies. Gebruik eigen, gecontroleerde gegevens en raadpleeg de Belastingdienst en een adviseur.",
    eyebrow: "Indicatief scenario · overwaarde",
    intro:
      "Overwaarde is geen vrij besteedbaar bedrag dat RealEstateX kan vaststellen. Deze pagina helpt u vragen en aannames te ordenen; zij bevat geen taxatie, kredietbeoordeling of persoonlijk financieel advies.",
    sections: [
      {
        title: "Begin met controleerbare gegevens",
        paragraphs: [
          "Zet een actuele, onderbouwde woningwaarde naast de openstaande eigenwoningschuld en mogelijke verkoop- of financieringskosten. De waarde en voorwaarden moeten door passende bronnen en een adviseur worden gecontroleerd.",
          "De bestaande waarderingstool is slechts een indicatie op basis van ingevoerde aannames. Zij is geen taxatie en bepaalt niet hoeveel u kunt lenen.",
        ],
        bullets: [
          "Controleer de actuele schuld en eventuele voorwaarden bij uw geldverstrekker.",
          "Maak onderscheid tussen verkoopopbrengst, schuld, kosten en eventuele fiscale gevolgen.",
          "Bespreek de bijleenregeling en eigenwoningreserve met de Belastingdienst of een adviseur.",
          "Laat financierbaarheid, rente en maandlasten individueel beoordelen.",
        ],
      },
      {
        title: "Let op de fiscale context",
        paragraphs: [
          "De Belastingdienst licht de bijleenregeling toe voor situaties waarin een eigen woning met overwaarde wordt verkocht en daarna een andere eigen woning wordt gekocht. Dit is niet automatisch van toepassing op iedere belegging, verhuurde woning of financieringssituatie.",
          "Controleer uw eigen situatie en de actuele fiscale regels. Deze uitleg is geen belastingadvies.",
        ],
      },
      {
        title: "Reken alleen met uw eigen aannames",
        paragraphs: [
          "U kunt in de rekentools een zelf gekozen hypotheekscenario vergelijken. Het resultaat is rekenkundig op basis van uw invoer en zegt niets over acceptatie door een bank of de werkelijke marktwaarde.",
        ],
      },
    ],
    sources: [
      {
        title: "Belastingdienst — Eigen woning met overwaarde verkocht",
        href: "https://www.belastingdienst.nl/wps/wcm/connect/fisin/fisin2026/eigen_woning_met_overwaarde_verkocht",
        note: "Uitleg over de bijleenregeling en eigenwoningreserve.",
      },
    ],
  },
];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function actionTrackingScript(): string {
  return `<script>
    (() => {
      const consentKey = "realestatex_measurement_consent_v1";
      const sessionKey = "realestatex_visit_session";
      document.querySelectorAll("[data-scenario-action]").forEach((link) => {
        link.addEventListener("click", () => {
          try {
            if (localStorage.getItem(consentKey) !== "granted") return;
            let sessionId = sessionStorage.getItem(sessionKey);
            if (!sessionId) {
              sessionId = crypto.randomUUID();
              sessionStorage.setItem(sessionKey, sessionId);
            }
            void fetch("/api/public/traffic", {
              method: "POST",
              credentials: "same-origin",
              keepalive: true,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                consent: true,
                sessionId,
                eventType: "scenario_action",
                pageUrl: window.location.pathname
              })
            });
          } catch {
            // Measurement is optional; never block navigation.
          }
        });
      });
    })();
  </script>`;
}

function renderSection(section: ScenarioPage["sections"][number]): string {
  const paragraphs = section.paragraphs
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join("");
  const bullets = section.bullets
    ? `<ul>${section.bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "";
  return `<section class="content-section"><h2>${escapeHtml(section.title)}</h2>${paragraphs}${bullets}</section>`;
}

export function renderScenarioPage(slug: string): string | undefined {
  const page = SCENARIO_PAGES.find((candidate) => candidate.slug === slug);
  if (!page) return undefined;

  const canonical = `${SITE_URL}/scenarios/${page.slug}`;
  const sections = page.sections.map(renderSection).join("");
  const sources = page.sources
    .map(
      (source) =>
        `<li><a href="${escapeHtml(source.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title)}</a><span>${escapeHtml(source.note)}</span></li>`,
    )
    .join("");

  return `<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(page.title)} | RealEstateX</title>
  <meta name="description" content="${escapeHtml(page.description)}">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${escapeHtml(page.title)}">
  <meta property="og:description" content="${escapeHtml(page.description)}">
  <meta property="og:url" content="${canonical}">
  <style>
    :root{color-scheme:light;font-family:Inter,Manrope,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#182b40;background:#f7f8f6}
    *{box-sizing:border-box}body{margin:0;line-height:1.65}a{color:#286650}a:focus-visible{outline:3px solid #c17b21;outline-offset:3px}
    .topbar{background:#243b53;color:white}.topbar-inner,.main,.footer-inner{width:min(100% - 32px,900px);margin:auto}
    .topbar-inner{display:flex;align-items:center;justify-content:space-between;min-height:68px;gap:16px}.brand{color:white;text-decoration:none;font-weight:800;letter-spacing:-.04em}
    .topbar nav{display:flex;gap:16px;flex-wrap:wrap}.topbar nav a{color:white;font-size:.9rem}
    .main{padding:42px 0 64px}.breadcrumbs{font-size:.88rem;color:#526579}.breadcrumbs a{color:inherit}
    .hero,.content-section,.sources,.actions{background:white;border:1px solid #dce3e6;border-radius:18px;padding:clamp(20px,4vw,34px);margin-top:20px;box-shadow:0 8px 28px #182b4008}
    .hero{margin-top:24px}.eyebrow{font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#58745f}
    h1,h2{line-height:1.2;letter-spacing:-.035em}h1{font-size:clamp(2rem,6vw,3.2rem);max-width:760px;margin:.6rem 0 1rem}h2{font-size:1.45rem;margin:0 0 14px}
    .intro{font-size:1.1rem;color:#526579;max-width:760px}.notice{border-left:4px solid #c17b21;padding:12px 15px;background:#fbf5e9;border-radius:8px;font-size:.92rem;margin-top:20px}
    .content-section p{margin:.65rem 0;color:#35495d}.content-section ul{padding-left:1.3rem;color:#35495d}.content-section li{padding:.2rem 0}
    .actions{display:flex;gap:12px;flex-wrap:wrap}.button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 16px;border-radius:11px;background:#243b53;color:#fff;text-decoration:none;font-weight:700;font-size:.9rem}.button.secondary{background:#edf4ef;color:#315c4c}
    .sources h2{font-size:1.2rem}.sources ul{list-style:none;padding:0;margin:0}.sources li{display:grid;gap:3px;padding:12px 0;border-top:1px solid #e6eaeb}.sources li span{font-size:.85rem;color:#526579}
    .checked{font-size:.85rem;color:#526579;margin-top:20px}.footer{border-top:1px solid #dce3e6;color:#526579}.footer-inner{padding:22px 0;font-size:.85rem}
    @media(max-width:520px){.topbar-inner{align-items:flex-start;flex-direction:column;padding:14px 0}.topbar nav{gap:12px}.main{padding-top:24px}}
  </style>
</head>
<body>
  <header class="topbar"><div class="topbar-inner"><a class="brand" href="/">RealEstateX</a><nav aria-label="Hoofdnavigatie"><a href="/scenarios/huis-splitsen-kosten-vergunning">Woning splitsen</a><a href="/scenarios/wws-punten-berekenen">WWS</a><a href="/scenarios/overwaarde-benutten">Overwaarde</a><a href="/calculators">Rekentools</a></nav></div></header>
  <main class="main">
    <nav class="breadcrumbs" aria-label="Broodkruimel"><a href="/">Home</a> / Scenario’s / ${escapeHtml(page.eyebrow.replace("Indicatief scenario · ", ""))}</nav>
    <article>
      <header class="hero"><p class="eyebrow">${escapeHtml(page.eyebrow)}</p><h1>${escapeHtml(page.title)}</h1><p class="intro">${escapeHtml(page.intro)}</p><p class="notice"><strong>Indicatie:</strong> dit is algemene informatie, geen taxatie, vergunningbesluit, juridisch, fiscaal of financieel advies en geen garantie. Controleer uw eigen situatie en actuele bronnen.</p></header>
      ${sections}
      <section class="sources" aria-labelledby="sources-title"><h2 id="sources-title">Bronnen en controledatum</h2><p>Bronnen geraadpleegd op ${SOURCES_CHECKED}. Controleer voor besluitvorming of de regels en lokale informatie nog actueel zijn.</p><ul>${sources}</ul></section>
      <nav class="actions" aria-label="Volgende stappen"><a class="button" href="/calculators" data-scenario-action>Open de bestaande rekentools</a><a class="button secondary" href="/calculators" data-scenario-action>Open X Innovation Coach via Rekentools</a></nav>
    </article>
  </main>
  <footer class="footer"><div class="footer-inner">RealEstateX · indicatieve scenario-informatie · <a href="/">Terug naar RealEstateX</a></div></footer>
  ${actionTrackingScript()}
</body>
</html>`;
}

function scenarioSlugFromRequest(req: Request): string {
  return Array.isArray(req.params.slug) ? req.params.slug[0] ?? "" : req.params.slug ?? "";
}

export const scenarioPageHandler: RequestHandler = (req, res): void => {
  const html = renderScenarioPage(scenarioSlugFromRequest(req));
  if (!html) {
    res.status(404).type("text/plain").send("Scenario niet gevonden.");
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.type("html").send(html);
};
