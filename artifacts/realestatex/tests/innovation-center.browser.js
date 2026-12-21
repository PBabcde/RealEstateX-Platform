import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InnovationCenter } from '../src/pages/innovation-center';
import { Landing } from '../src/pages/landing';
import { Calculators } from '../src/pages/pages';
import '../src/index.css';

const result = document.querySelector('#test-result');
const errors = [];
window.__innovationSubmissions = [];
window.__innovationShouldFail = false;
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const waitFor = async (condition, message) => {
  const deadline = Date.now() + 20000;
  while (!condition()) {
    if (Date.now() > deadline) {
      const leadError = document.querySelector('[data-testid="text-lead-error"]')?.textContent?.trim();
      const leadButton = document.querySelector('[data-testid="button-lead-submit"]');
      const diagnostics = `leadError=${leadError ?? "none"}; pending=${leadButton?.disabled ?? "no-button"}; fixtureSubmissions=${window.__innovationSubmissions?.length ?? 0}; browserErrors=${errors.join(" | ") || "none"}`;
      throw new Error(`${message} (${diagnostics})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
};
const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
const setValue = (element, value) => {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
    : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
};

const root = createRoot(document.querySelector('#root'));
const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
root.render(React.createElement(QueryClientProvider, { client }, React.createElement(InnovationCenter)));

try {
  await waitFor(() => byId('input-name')?.value === 'Studio Test', 'Clerk-profielgegevens werden niet vooraf ingevuld.');
  assert(document.body.textContent.includes('RealEstateX ontwikkelen we samen'), 'De introductie ontbreekt.');
  assert(byId('input-email')?.value === 'photo-recovery@example.invalid', 'E-mail uit het profiel werd niet ingevuld.');

  setValue(byId('input-idea-title'), 'Snellere energieanalyse');
  setValue(byId('textarea-idea-details'), 'Ik wil voor meerdere woningen sneller de verwachte energiebesparing kunnen vergelijken.');
  setValue(byId('select-category'), 'Energie');
  byId('button-submit-innovation').click();
  await waitFor(() => document.body.textContent.includes('Geef toestemming voordat je je bijdrage verstuurt.'), 'Versturen zonder toestemming werd niet geblokkeerd.');
  assert(window.__innovationSubmissions.length === 0, 'Een bijdrage is zonder toestemming verstuurd.');

  byId('checkbox-beta-interest').click();
  byId('checkbox-partner-interest').click();
  byId('checkbox-consent').click();
  byId('button-submit-innovation').click();
  await waitFor(() => byId('status-submission-success'), 'Succesbevestiging ontbreekt na opslaan.');
  assert(window.__innovationSubmissions.length === 1, 'De CRM-inzending is niet precies eenmaal verstuurd.');
  const saved = window.__innovationSubmissions[0];
  assert(saved.source === 'innovation_center' && saved.consent === true, 'De publieke aanmelding mist bron of toestemming.');
  assert(saved.name === 'Studio Test' && saved.email === 'photo-recovery@example.invalid', 'Naam of e-mailadres ontbreekt.');
  assert(saved.interest === 'Energie: Snellere energieanalyse', 'Interessegebied ontbreekt.');
  assert(saved.details.includes('Categorie: Energie') && saved.details.includes('Prioriteit: Normaal'), 'Categorie of prioriteit ontbreekt.');
  assert(saved.details.includes('Idee/titel: Snellere energieanalyse') && saved.details.includes('Toelichting: Ik wil voor meerdere woningen'), 'Inhoud ontbreekt.');
  assert(saved.details.includes('Beta-tester / early-adopter interesse: Ja') && saved.details.includes('Partnerinteresse: Ja'), 'Beta- of partnerinteresse ontbreekt.');
  assert(saved.details.includes('Toestemming vastgelegd op:'), 'Toestemmingstijdstip ontbreekt.');

  window.__innovationShouldFail = true;
  setValue(byId('input-name'), 'Studio Test');
  setValue(byId('input-email'), 'photo-recovery@example.invalid');
  setValue(byId('input-idea-title'), 'Probleem bij opslaan');
  setValue(byId('textarea-idea-details'), 'Bij een tijdelijke storing wil ik mijn ingevulde tekst kunnen behouden.');
  byId('checkbox-consent').click();
  byId('button-submit-innovation').click();
  await waitFor(() => byId('status-submission-error'), 'Foutmelding ontbreekt bij een CRM-storing.');
  assert(byId('input-idea-title').value === 'Probleem bij opslaan', 'Ingevulde waarden zijn gewist na een fout.');

  root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Landing)));
  await waitFor(() => byId('section-international-opportunities'), 'De publieke verkenningspagina met internationale try-out ontbreekt.');
  assert(byId('section-homepage-quick-actions')?.compareDocumentPosition(document.querySelector('#hero-title')) & Node.DOCUMENT_POSITION_FOLLOWING, 'Catch-, Golden- en bronnenactietegels staan niet vóór de hero.');
  assert(byId('link-quick-catch') && byId('link-quick-golden') && byId('link-quick-source-scan'), 'Een prominente Catch-, Golden- of bronneningang ontbreekt.');
  assert(byId('section-public-report-preview') && byId('section-catch-of-the-day'), 'De publieke rapportpreview of Catch of the Day ontbreekt.');
  assert(byId('section-homepage-newsfeed') && byId('section-community-board'), 'De homepage-nieuwsfeed of community ontbreekt.');
  assert(byId('section-search-rings') && byId('section-golden-intro'), 'De RAG-zoekringen of Golden-intro ontbreekt.');
  assert(byId('section-scenario-guides') && byId('link-home-calculators'), 'Scenario-previews of de link naar rekentools ontbreekt.');
  assert(byId('link-admin-pin') && byId('link-home-coach') && byId('link-home-innovation-center'), 'PIN-, Coach- of Innovation Center-ingang ontbreekt.');
  assert(byId('link-energyx')?.getAttribute('href')?.startsWith('https://energyxsuite.nl/'), 'De EnergyX-link verwijst niet naar het juiste domein.');
  assert(!document.querySelector('a[href*="realestate.nl"]'), 'Er staat een link naar het andere domein realestate.nl.');
  assert(!document.body.textContent.includes('live woningaanbod'), 'De homepage claimt onverwacht live woningaanbod.');
  assert(byId('card-international-spain') && byId('card-international-portugal') && byId('card-international-panama'), 'De drie illustratieve internationale voorbeelden ontbreken.');
  assert([5, 10, 25, 50].every((amount) => byId(`link-home-contribution-${amount}`)?.textContent.includes(`€${amount} via Tikkie`)), 'Niet alle vier de geconfigureerde Tikkie-bedragen worden getoond.');
  byId('button-open-lead').click();
  await waitFor(() => byId('input-lead-email'), 'Het publieke e-mailformulier opent niet.');
  window.__innovationShouldFail = false;
  setValue(byId('input-lead-email'), 'public-entry@example.invalid');
  setValue(byId('input-lead-phone'), '0612345678');
  setValue(byId('select-lead-role'), 'vastgoedprofessional');
  setValue(byId('textarea-lead-message'), 'Ik wil updates ontvangen.');
  byId('checkbox-lead-consent').click();
  byId('button-lead-submit').click();
  await waitFor(() => byId('status-lead-saved'), 'De publieke e-mailcapture gaf geen bevestiging.');
  assert(byId('status-lead-saved'), `De publieke e-mailcapture faalde: ${byId('text-lead-error')?.textContent ?? 'onbekende fout'}`);
  const publicLead = window.__innovationSubmissions.at(-1);
  assert(publicLead.email === 'public-entry@example.invalid' && publicLead.consent === true, 'De publieke capture heeft het e-mailadres of de toestemming niet opgeslagen.');
  assert(publicLead.source === 'public_report_unlock', 'De publieke leadbron is niet vastgelegd.');
  assert(publicLead.sourceForm === 'public_report_unlock' && publicLead.phone === '0612345678', 'Leadbron of telefoon ontbreekt.');
  assert(publicLead.roleSegment === 'vastgoedprofessional' && publicLead.message === 'Ik wil updates ontvangen.', 'Segment of bericht ontbreekt.');

  let rentalPayload;
  const originalFetch = window.fetch;
  window.fetch = async (input, options) => {
    if (String(input).endsWith('/api/rentals/overview')) {
      rentalPayload = JSON.parse(options.body);
      return new Response(JSON.stringify({ status: 'ok', annualRendement: 18120, grossYield: 5.223529411764706, netYield: 4.263529411764706, barEligible: false }), { headers: { 'Content-Type': 'application/json' } });
    }
    return originalFetch(input, options);
  };
  root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Calculators)));
  await waitFor(() => byId('button-calculator-rental'), 'De publieke rendementsberekening ontbreekt.');
  byId('button-calculator-rental').click();
  await waitFor(() => [...document.querySelectorAll('label')].some((label) => label.textContent.includes('Kosten per maand')), 'Het huurreturnformulier opent niet.');
  [...document.querySelectorAll('button')].find((button) => button.textContent === 'Bereken scenario').click();
  await waitFor(() => rentalPayload, 'Het rendementsformulier verstuurt geen aanvraag.');
  assert(rentalPayload.kosten === 4080, 'Maandkosten van 340 zijn niet naar jaarkosten van 4080 omgerekend.');
  await waitFor(() => document.body.textContent.includes('18.120'), 'Het gecorrigeerde netto jaarinkomen wordt niet getoond.');
  window.fetch = originalFetch;

  await new Promise((resolve) => setTimeout(resolve, 50));
  assert(document.documentElement.scrollWidth <= window.innerWidth, 'De pagina veroorzaakt horizontaal scrollen op mobiel.');
  assert(errors.length === 0, `Browserfouten: ${errors.join(' | ')}`);
  result.dataset.status = 'passed';
  result.textContent = 'Innovation Center formulier, CRM-payload, toestemming, foutafhandeling en mobiele breedte gecontroleerd.';
} catch (error) {
  result.dataset.status = 'failed';
  result.textContent = error instanceof Error ? error.stack ?? error.message : String(error);
}
