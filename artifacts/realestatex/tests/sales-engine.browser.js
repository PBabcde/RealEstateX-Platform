import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SalesEngine } from "../src/pages/sales";
import { ContentAutopilot } from "../src/pages/content-autopilot";
import { InnovationIntake } from "../src/components/innovation-intake";
import { Landing } from "../src/pages/landing";
import "../src/index.css";

const result = document.querySelector("#test-result");
const errors = [];
window.addEventListener("error", (event) => errors.push(event.message));
window.addEventListener("unhandledrejection", (event) => errors.push(String(event.reason)));
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const waitFor = async (condition, message) => {
  const deadline = Date.now() + 20000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(message);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
};
const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
const horizontalOverflowNodes = () => [...document.querySelectorAll("body *")]
  .map((node) => {
    const rect = node.getBoundingClientRect();
    const position = getComputedStyle(node).position;
    return { tag: node.tagName, id: node.id, testId: node.getAttribute("data-testid"), className: typeof node.className === "string" ? node.className : "", position, left: Math.round(rect.left), right: Math.round(rect.right) };
  })
  .filter((node) => node.position !== "fixed" && node.right > 391)
  .slice(0, 8);
const setValue = (element, value) => {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
};
const activateTab = (element) => {
  element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }));
  element.click();
};

const root = createRoot(document.querySelector("#root"));
const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
window.__copiedContentDrafts = [];
Object.defineProperty(navigator, "clipboard", {
  configurable: true,
  value: { writeText: async (value) => { window.__copiedContentDrafts.push(value); } },
});
root.render(createElement(QueryClientProvider, { client }, createElement(InnovationIntake)));

try {
  assert(window.innerWidth === 390, `De browser heeft geen echte 390px-layoutviewport (${window.innerWidth}px gemeten).`);
  assert(document.documentElement.scrollWidth <= window.innerWidth, "De pagina heeft horizontale overflow op 390px.");
  await waitFor(() => byId("button-intake-next"), "De publieke X Innovation intake is niet geladen.");
  byId("button-intake-next").click();
  await waitFor(() => byId("checkbox-intake-consent"), "De tweede intake-stap ontbreekt.");
  byId("checkbox-intake-consent").click();
  byId("button-submit-innovation-intake").click();
  await waitFor(() => byId("innovation-intake-recommendation"), "De contactloze aanbeveling werd niet getoond.");
  assert(document.body.textContent.includes("Aanvraag opgeslagen"), "De succesvolle aanvraag is niet bevestigd.");
  assert(window.__innovationIntakeRequests?.[0]?.consent === true, "De expliciete toestemmingskeuze is niet meegestuurd.");
  assert(!("email" in window.__innovationIntakeRequests?.[0]) && !("phone" in window.__innovationIntakeRequests?.[0]), "Er zijn onnodige contactgegevens gevraagd of meegestuurd.");

  root.render(createElement(QueryClientProvider, { client }, createElement(SalesEngine)));
  await waitFor(() => byId("stat-nieuwe-relaties"), "Het Sales-overzicht is niet geladen.");
  assert(window.innerWidth === 390 && document.documentElement.clientWidth === 390 && document.documentElement.scrollWidth <= 390, `De Sales Engine gebruikt niet de echte 390px-layoutviewport of heeft horizontale overflow (inner=${window.innerWidth}, client=${document.documentElement.clientWidth}, visual=${visualViewport.width}, screen=${screen.width}, document=${document.documentElement.scrollWidth}, body=${document.body.scrollWidth}, overflow=${JSON.stringify(horizontalOverflowNodes())}).`);
  assert(byId("button-open-model-coach"), "De modelcoach is niet zichtbaar in de werkruimteheader.");
  const coachTriggerRect = byId("button-open-model-coach").getBoundingClientRect();
  assert(coachTriggerRect.right >= window.innerWidth - 25, `De coachtrigger staat niet rechts in de mobiele header (${Math.round(coachTriggerRect.right)} van ${window.innerWidth}px).`);
  byId("button-open-model-coach").click();
  await waitFor(() => byId("dialog-model-coach"), "Het modelcoachvenster kon niet worden geopend.");
  assert(byId("button-open-model-coach").textContent.includes("X Innovation Coach"), "De coachtrigger toont de verkeerde merknaam.");
  assert(byId("button-open-model-coach").textContent.includes("Kansen die passen bij uw wensen"), "De coachtrigger toont de gevraagde tagline niet.");
  assert(document.body.textContent.includes("Wij doen het voor u: de coach ordent beschikbare informatie."), "De coach mist de begrensde vastgoedvariant van ‘wij doen het voor u’.");
  assert(document.body.textContent.includes("gesprekken worden niet opgeslagen"), "De coach meldt niet dat gesprekken niet worden opgeslagen.");
  const coachDialog = byId("dialog-model-coach");
  const coachInput = byId("input-model-coach");
  const coachSend = byId("button-model-coach-send");
  const coachClose = byId("button-close-model-coach");
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const withinViewport = (element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.left >= 0 &&
      rect.bottom <= viewport.height && rect.right <= viewport.width;
  };
  assert(!coachDialog.closest("#root"), "De coachmodal is niet naar document.body geportald.");
  assert(withinViewport(coachInput), "Het coachinvoerveld valt buiten de viewport op 390px.");
  assert(withinViewport(coachSend), "De verzendknop valt buiten de viewport op 390px.");
  assert(withinViewport(coachClose), "De sluitknop valt buiten de viewport op 390px.");
  assert(coachDialog.textContent.includes("Kansen die passen bij uw wensen"), "De coachdialoog mist de coachtagline.");
  assert(coachDialog.scrollWidth <= viewport.width, "De coachdialoog veroorzaakt horizontale overflow op 390px.");
  assert([...coachDialog.querySelectorAll("button, textarea")].every(withinViewport), "Een coachbediening valt buiten de viewport op 390px.");
  coachClose.click();
  await waitFor(() => !byId("dialog-model-coach"), "Het modelcoachvenster sluit niet.");
  assert(byId("stat-nieuwe-relaties").textContent.includes("1"), "Nieuw-leadtotalen kloppen niet.");
  assert(byId("stat-conversie").textContent.includes("50%"), "De conversie uit bestaande leadstatussen wordt niet getoond.");
  window.__salesAnalyticsOverride = {
    last24h: { pageViews: 0, sessions: 0 },
    activeSessions: null,
    eventCounts: [],
    contributionClicks: 0,
    topPages: [],
    tools: [],
    recent: [],
    sourceStatus: {
      last24h: "available",
      activeSessions: "unavailable",
      eventCounts: "available",
      contributionClicks: "available",
      topPages: "available",
      tools: "available",
      recent: "available",
    },
  };
  await client.invalidateQueries({ queryKey: ["sales", "analytics"] });
  activateTab(byId("tab-traffic"));
  await waitFor(() => byId("stat-Actieve sessies (5 min)")?.textContent.includes("Niet gemeten"), "Een uitgevallen Sales-bron werd niet als Niet gemeten weergegeven.");
  assert(byId("stat-Bezoeken (24 uur)").textContent.trim() === "0", "een geslaagde lege bron moet 0 tonen");
  assert(byId("stat-Bijdrageklikken (24 uur)").textContent.trim() === "0", "een geslaagde lege bron moet 0 behouden");
  assert(document.body.textContent.includes("Nog geen bezoeken gemeten."), "Een geslaagde lege paginaweergavebron werd niet als leeg getoond.");
  activateTab(byId("tab-pipeline"));
  await waitFor(() => byId("lead-card-00000000-0000-0000-0000-000000000101"), `De bestaande leadpijplijn ontbreekt. Actieve tab: ${byId("tab-pipeline").getAttribute("data-state")}; inhoud: ${document.body.innerText.slice(-1500)}`);
  let leadCard = byId("lead-card-00000000-0000-0000-0000-000000000101");
  assert(leadCard.textContent.includes("Energierapport"), "Interessegebied ontbreekt in de leadkaart.");
  assert(leadCard.textContent.includes("landing"), "Leadbron ontbreekt in de leadkaart.");
  const status = leadCard.querySelector("select");
  setValue(status, "qualified");
  await waitFor(() => window.__salesTestStatuses?.includes("qualified"), "De bestaande statusroute werd niet aangeroepen.");
  await waitFor(() => byId("lead-card-00000000-0000-0000-0000-000000000101")?.querySelector("select")?.value === "qualified", "De bijgewerkte lead werd niet opnieuw weergegeven.");
  leadCard = byId("lead-card-00000000-0000-0000-0000-000000000101");
  leadCard.querySelector("summary").click();
  const followup = byId("input-followup-00000000-0000-0000-0000-000000000101");
  setValue(followup, "Belafspraak plannen");
  byId("button-followup-00000000-0000-0000-0000-000000000101").closest("form").requestSubmit();
  await waitFor(() => leadCard.textContent.includes("Opvolging opgeslagen"), `De CRM-opvolging werd niet bevestigd. invoer=${followup.value}, knopUitgeschakeld=${byId("button-followup-00000000-0000-0000-0000-000000000101").disabled}, fout=${leadCard.querySelector('[role="alert"]')?.textContent ?? "geen"}, requests=${JSON.stringify(window.__salesTestNotes ?? [])}`);
  assert(window.__salesTestNotes?.includes("Belafspraak plannen"), "De bestaande opvolgnotitieroute ontving de notitie niet.");

  activateTab(byId("tab-partners"));
  await waitFor(() => byId("crm-contact-contact-early-adopter"), "Bestaande CRM-contacten ontbreken.");
  setValue(byId("select-partner-role"), "installateur");
  const name = byId("input-partner-name");
  setValue(name, "Nieuwe Installateur");
  byId("button-create-partner").click();
  await waitFor(() => byId("crm-contact-contact-created"), "Een partnercontact werd niet zichtbaar na opslaan.");
  assert(document.body.textContent.includes("Sales Engine rol: Installateur"), "De partnerrol werd niet aan het bestaande CRM-contact gekoppeld.");

  activateTab(byId("tab-growth"));
  await waitFor(() => byId("marketing-format-blogs"), "De voorbereide contentstructuur ontbreekt.");
  assert(byId("marketing-format-seo-pagina-s"), "SEO-voorbereiding ontbreekt.");
  assert(byId("marketing-format-nieuwsbrieven"), "Nieuwsbriefvoorbereiding ontbreekt.");
  assert(byId("marketing-format-campagnes"), "Campagnevoorbereiding ontbreekt.");
  assert(byId("marketing-format-social-media"), "Social-media-voorbereiding ontbreekt.");
  assert(byId("community-early-adopters").textContent.includes("1"), "Bestaande early-adopterinteresse is niet afgeleid uit CRM-inzendingen.");
  assert(byId("community-premium-gebruikers").textContent.includes("Niet geactiveerd"), "Premium wordt ten onrechte als actief getoond.");
  assert(document.body.textContent.includes("geen Stripe-wijzigingen"), "De pagina maakt onvoldoende duidelijk dat betalingen niet zijn gewijzigd.");
  window.__salesTestRole = "member";
  await client.invalidateQueries({ queryKey: ["/api/account"] });
  await waitFor(() => document.body.textContent.includes("Alleen voor beheerders"), "De Sales Engine werd niet voor een gewone gebruiker afgeschermd.");
  assert(!byId("tab-pipeline") && !byId("tab-partners"), "Een gewone gebruiker kon Sales & CRM-tabbladen openen.");
  window.__salesTestRole = "admin";
  await client.invalidateQueries({ queryKey: ["/api/account"] });

  root.render(createElement(QueryClientProvider, { client }, createElement(ContentAutopilot)));
  await waitFor(() => byId("content-lead-00000000-0000-0000-0000-000000000101"), "De contentassistent toont geen recente leads.");
  const leadIds = [...document.querySelectorAll('[data-testid^="content-lead-"]')].map((node) => node.dataset.testid);
  assert(leadIds[0]?.endsWith("000000000101") && leadIds[1]?.endsWith("000000000102"), "De leads zijn niet nieuwste eerst gesorteerd.");
  activateTab(byId("tab-content-partners"));
  await waitFor(() => byId("select-content-partner-category"), "Het partnerregister is niet geopend.");
  const category = byId("select-content-partner-category");
  setValue(category, "warmtepompen");
  assert(byId("content-partner-contact-legacy-partner").textContent.includes("Nog niet ingedeeld"), "Een bestaand, nog niet gecategoriseerd CRM-partnercontact werd niet hergebruikt.");
  setValue(byId("input-content-partner-name"), "Nieuwe Partner");
  setValue(byId("input-content-partner-company"), "Nieuwe Organisatie");
  byId("button-save-content-partner").click();
  await waitFor(() => byId("content-partner-content-contact-created"), "De partner is niet aan het losse partnerregister toegevoegd.");
  assert(byId("content-partner-content-contact-created").textContent.includes("Actief voor aanbevelingen"), "Een actieve partner is niet als selecteerbaar gemarkeerd.");
  byId("button-edit-content-partner-content-contact-created").click();
  await waitFor(() => byId("button-save-content-partner").textContent.includes("Wijzigingen opslaan"), "De partnergegevens worden niet in het formulier geladen.");
  setValue(byId("select-content-partner-status"), "INACTIVE");
  byId("button-save-content-partner").closest("form").requestSubmit();
  await waitFor(() => byId("content-partner-content-contact-created").textContent.includes("Inactief"), `De partnerstatus kon niet worden aangepast. form=${byId("select-content-partner-status")?.value}, rij=${byId("content-partner-content-contact-created")?.textContent ?? "ontbreekt"}, alert=${document.querySelector('[role="alert"]')?.textContent ?? "geen"}, knop=${byId("button-save-content-partner")?.textContent}, disabled=${byId("button-save-content-partner")?.disabled}, valid=${byId("button-save-content-partner")?.closest("form")?.checkValidity()}, requests=${JSON.stringify(window.__crmRequests)}`);

  activateTab(byId("tab-content-drafts"));
  await waitFor(() => byId("button-open-content-draft-00000000-0000-0000-0000-000000000101"), "De berichtlijst is niet geopend.");
  byId("button-open-content-draft-00000000-0000-0000-0000-000000000101").click();
  await waitFor(() => byId("select-content-type"), "Het berichtdialoogvenster is niet geopend.");
  assert([...byId("select-content-type").options].length === 4, "Niet alle vier de berichttypes zijn beschikbaar.");
  setValue(byId("select-content-type"), "homeowner_energy");
  setValue(byId("select-content-partner"), "contact-early-adopter");
  byId("button-generate-content-00000000-0000-0000-0000-000000000101").click();
  await waitFor(() => byId("textarea-content-draft"), "Het conceptbericht is niet getoond.");
  assert(window.__contentDraftRequests?.at(-1).leadId === "00000000-0000-0000-0000-000000000101", "De leadreferentie ontbreekt in de generatie-aanvraag.");
  assert(!JSON.stringify(window.__contentDraftRequests?.at(-1)).includes("lead@example.invalid"), "De e-mail van de lead is meegestuurd vanuit de browser.");
  setValue(byId("textarea-content-draft"), "Bewerkt concept voor de controle.");
  assert(!byId("button-copy-content-draft"), "Een niet-goedgekeurd concept kan niet via de kopieerknop worden verspreid.");
  setValue(byId("input-campaign-draft-title"), "Handmatig te beoordelen verduurzamingsbericht");
  byId("button-save-campaign-draft").click();
  await waitFor(() => document.body.textContent.includes("Concept opgeslagen voor handmatige beoordeling"), "Het campagneconcept is niet in de conceptenlijst opgeslagen.");
  const savedRequest = window.__campaignDraftRequests?.find((request) => request.method === "POST");
  assert(savedRequest?.body?.targetSegment === "huiseigenaren", "Het doelgroepsegment is niet opgeslagen.");
  assert(savedRequest?.body?.channel === "email" && savedRequest.body.title === "Handmatig te beoordelen verduurzamingsbericht", "Kanaal of titel ontbreekt in het opgeslagen concept.");
  assert(savedRequest?.body?.content === "Bewerkt concept voor de controle.", "De bewerkte tekst is niet opgeslagen.");
  assert(!JSON.stringify(savedRequest).includes("lead@example.invalid"), "Het e-mailadres van de lead is in het campagnedraft opgeslagen.");

  const dialogButtons = document.querySelectorAll('[role="dialog"] button');
  dialogButtons[dialogButtons.length - 1]?.click();
  await waitFor(() => !document.querySelector('[role="dialog"]'), "Het berichtvenster sluit niet.");
  activateTab(byId("tab-saved-campaign-drafts"));
  await waitFor(() => byId("button-approve-campaign-draft"), "Opgeslagen concepten zijn niet beschikbaar voor handmatige beoordeling.");
  byId("button-approve-campaign-draft").click();
  await waitFor(() => byId("button-copy-approved-campaign-draft"), "De beheerder kon het concept niet goedkeuren.");
  assert(window.__salesCampaignDrafts?.[0]?.status === "approved", "De goedkeuring is niet aan het opgeslagen concept gekoppeld.");
  byId("button-copy-approved-campaign-draft").click();
  await waitFor(() => document.body.textContent.includes("Goedgekeurd concept gekopieerd"), "Het goedgekeurde concept is niet handmatig te kopiëren.");
  assert(window.__copiedContentDrafts.includes("Bewerkt concept voor de controle."), "Alleen de goedgekeurde tekst wordt gekopieerd.");
  byId("button-archive-campaign-draft").click();
  await waitFor(() => !byId("button-copy-approved-campaign-draft"), "Het goedgekeurde concept is niet naar archief verplaatst.");
  activateTab(byId("tab-content-drafts"));
  await waitFor(() => byId("button-open-content-draft-00000000-0000-0000-0000-000000000101"), "De berichtlijst kon na beoordeling niet opnieuw worden geopend.");
  byId("button-open-content-draft-00000000-0000-0000-0000-000000000101").click();
  await waitFor(() => byId("select-content-type"), "Het berichtvenster opent niet opnieuw.");
  setValue(byId("select-content-type"), "realtor_linkedin");
  setValue(byId("select-content-deal"), "deal-approved");
  setValue(byId("select-content-partner"), "contact-realtor");
  byId("button-generate-content-00000000-0000-0000-0000-000000000101").click();
  await waitFor(() => window.__contentDraftRequests?.some((request) => request.contentType === "realtor_linkedin"), "Het LinkedIn-concept voor een GO-object is niet aangevraagd.");
  assert(window.__contentDraftRequests.at(-1).dealId === "deal-approved", "Het geselecteerde Deal Room-object ontbreekt in de aanvraag.");

  activateTab(byId("tab-saved-campaign-drafts"));
  await waitFor(() => byId("section-promotion-generator"), "De Level 1 promotion generator ontbreekt.");
  setValue(byId("select-promotion-target-type"), "catch_of_the_day");
  setValue(byId("select-promotion-focus"), "splitsen");
  setValue(byId("select-promotion-language"), "en");
  byId("button-generate-promotion").click();
  await waitFor(() => byId("button-select-campaign-draft-promotion-1"), "Het gegenereerde promotieconcept is niet opgeslagen.");
  assert(window.__promotionRequests?.[0]?.targetType === "catch_of_the_day", "Het gekozen promotietype is niet meegestuurd.");
  assert(window.__promotionRequests?.[0]?.focusCircle === "splitsen" && window.__promotionRequests?.[0]?.language === "en", "Focuscirkel of taal ontbreekt.");
  assert(byId("button-approve-campaign-draft").textContent.includes("Goedkeuren & Live zetten"), "Een Catch-draft toont geen handmatige publicatieactie.");
  setValue(byId("input-saved-campaign-title"), "Illustratieve Catch na beoordeling");
  setValue(byId("textarea-saved-campaign-summary"), "Illustratief concept; geen bestaand object.");
  setValue(byId("textarea-saved-campaign-content"), "Handmatig gecontroleerde illustratieve tekst.");
  byId("button-approve-campaign-draft").click();
  await waitFor(() => byId("button-copy-approved-campaign-draft"), "Het gegenereerde concept kon niet handmatig worden goedgekeurd.");
  const promotionUpdate = window.__campaignDraftRequests?.filter((request) => request.method === "PATCH").at(-1)?.body;
  assert(promotionUpdate?.status === "approved", "De expliciete goedkeuring ontbreekt.");
  assert(promotionUpdate?.title === "Illustratieve Catch na beoordeling" && promotionUpdate?.summary === "Illustratief concept; geen bestaand object." && promotionUpdate?.content === "Handmatig gecontroleerde illustratieve tekst.", "De zichtbare wijzigingen zijn niet samen met goedkeuring opgeslagen.");

  root.render(createElement(QueryClientProvider, { client }, createElement(Landing)));
  await waitFor(() => byId("page-public-catch"), "De openbare Catch-homepage is niet geladen.");
  assert(byId("button-hero-catch") && byId("button-hero-golden"), "De openbare homepage mist de prominente Catch- of Golden-actie.");
  assert(byId("section-catch-of-the-day") && byId("section-search-rings") && byId("section-golden-intro"), "De Catch-, ringen- of Golden-sectie ontbreekt.");
  assert(![...document.querySelectorAll("a")].some((link) => link.href.includes("realestate.nl")), "De homepage linkt onverwacht naar realestate.nl.");
  assert(document.documentElement.scrollWidth <= window.innerWidth, "De homepage veroorzaakt horizontaal scrollen op mobiel.");

  assert(document.documentElement.scrollWidth <= window.innerWidth, "De Sales Engine veroorzaakt horizontaal scrollen op mobiel.");
  assert(errors.length === 0, `Browserfouten: ${errors.join(" | ")}`);
  result.dataset.status = "passed";
  result.textContent = "PIN-backed Sales status states, X Innovation intake, promotion workflows, CRM partners, Catch homepage, and 390px layout passed.";
} catch (error) {
  result.dataset.status = "failed";
  result.textContent = error instanceof Error ? error.stack ?? error.message : String(error);
}
