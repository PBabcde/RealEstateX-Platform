# Toets kale huur en historische contracten

De WWS-peildatum is de datum waarop de beoordelaar de woning heeft getoetst. Leg daarnaast de datum van contractondertekening, de ingangsdatum en de oorspronkelijke kale aanvangshuur vast. De ondertekeningsdatum bepaalt of de Wet betaalbare huur van toepassing is; de ingangsdatum bepaalt de historische liberalisatiegrens. Contracten waarvan de ondertekening en ingangsdatum aan verschillende kanten van 1 juli 2024 liggen, worden niet automatisch beoordeeld.

De overgangsregels volgen de [Huurcommissie](https://www.huurcommissie.nl/onderwerpen/wet--en-regelgeving/wet-betaalbare-huur) en de [historische liberalisatiegrenzen](https://www.huurcommissie.nl/support/beleidsboeken/waarderingsstelsel-zelfstandige-woonruimte/bijlage-2-overzicht-van-huurliberalisatiegrenzen). Voor een contract van vóór 1 juli 2024 blijft de oude segmentindeling leidend: een oorspronkelijke aanvangshuur boven de toepasselijke historische grens betekende vrije sector. Een lopend vrijesectorcontract met maximaal 143 punten valt vanaf 1 juli 2025 onder de maximale huurprijs; een bestaand vrijesectorcontract boven 143 punten wordt niet middenhuur. Historische grenzen van 1989–1993 hangen af van de eerste bewoning van de woning; contracten van vóór 1 juli 1989 en eerste bewoningsdata buiten de gepubliceerde grenzen worden niet automatisch beoordeeld.

Leg iedere huurwijziging vast met ingangsdatum, nieuwe kale huur, reden en een referentie naar het onderliggende bewijs. De onafhankelijke beoordelaar moet in het ondertekende WWS-rapport bevestigen dat contractdata, oorspronkelijke huur en volledige wijzigingsgeschiedenis met stukken zijn gecontroleerd. Een ontbrekende wijziging, losse handmatige invoer of onvolledige historie blokkeert de toets. De app beoordeelt niet zelfstandig of een individuele verhoging juridisch geldig was.

Geen toets van kamers, woonwagens, afwijkende overeenkomsten, monumenten, nieuwbouwopslagen, WOZ-opslagen of andere uitzonderingen. Vlaanderen houdt alleen de financiële toets. Dit is geen uitspraak van de Huurcommissie of juridisch advies.

- [Rijksoverheid: sector bij aanvang](https://www.rijksoverheid.nl/themas/bouwen-en-wonen/woning-verhuren/vraag-en-antwoord/huurwoning-zoeken/wat-is-het-verschil-tussen-een-sociale-huurwoning-een-middenhuurwoning-en-een-huurwoning-in-de-vrije-sector): vrije sector vereist 187+ punten én huur boven het bedrag bij 186. Anders toets de laagste van invoer en maximum, met sociale grens op het bedrag bij 143; toon het regime **na** eventuele verlaging. Een overschrijding blokkeert altijd tot de invoer is gecorrigeerd.
- Bijlage I [2026](https://zoek.officielebekendmakingen.nl/stcrt-2025-38156.pdf) en [2027](https://zoek.officielebekendmakingen.nl/stcrt-2026-35093.pdf): bedragen in centen, rij 40 ook voor minder dan 40 punten. Grenzen 932,93 / 1.228,07 en 959,71 / 1.263,32. Buiten de ondersteunde jaren of boven 250 punten geen extrapolatie.
- [Huurprijscheck](https://www.huurcommissie.nl/support/huurprijscheck/huurprijscheck-zelfstandige-woonruimte) en [WOZ-cap en wijziging per 2027](https://www.rijksoverheid.nl/themas/bouwen-en-wonen/woning-huren/woz-prijsopslag-wijziging-in-puntentelling-huurwoningen). De onafhankelijke beoordelaar controleert het volledige meetrapport voor de situatie bij aanvang, inclusief afronding en WOZ-begrenzing. De app bepaalt niet zelf het puntental uit oppervlak of label. Een ondertekening bewijst herkomst en integriteit, niet de juistheid van een meting.

## Uitgifte door de aangewezen beoordelaar

RealEstateX gebruikt een eigen rapportcode, niet een code van de Huurcommissie. Configureer op de API alleen de **publieke** Ed25519-sleutel van de vertrouwde beoordelaar als `WWS_REVIEW_PUBLIC_KEY` (SPKI PEM met regeleinden). De privésleutel blijft uitsluitend bij die beoordelaar buiten dit project. Zonder vertrouwenssleutel of bij sleutelwisseling krijgen niet-verifieerbare rapporten geen GO. Het rapport moet de scope `NL-WWS-independent-standard-v2` gebruiken en de ondertekende contracthistorie bevatten.

Trek een rapport in door de exacte `reference` op te nemen in `WWS_REVOKED_REPORT_REFERENCES`, als komma-gescheiden lijst. De API weigert dan die rapportcode bij dealbeoordelingen, promoties en rapporten/PDF's. Andere referenties blijven geldig. Houd deze lijst actueel na een verbouwing, meetfout of intrekking door de beoordelaar.

De beoordelaar bewaart het bewijs onder een unieke rapportreferentie. Maak voor elke woning en peildatum een JSON-document met exact de onderstaande velden. Voorbeeldwaarden zijn fictief. De booleans betekenen *gecontroleerd*, ook bij afwezigheid van voorzieningen. Onderteken nooit bij ontbrekende controles, opslagen, afwijkende contracten of een niet-representatief dossier. Controleer ook gemeenschappelijke ruimten, verwarming en koeling, geldigheid energieprestatie, WOZ-beschikking en bijzondere voorzieningen. `area` en `label` moeten overeenkomen met het woningdossier; `bag` is de 16-cijferige nummeraanduiding, niet het verblijfsobject. Neem geen persoonsgegevens op. De code is leesbaar en wordt bij de aannames bewaard.

```json
{
  "scope":"NL-WWS-independent-standard-v2", "reference":"VOORBEELD-01",
  "bag":"0000000000000000", "date":"2026-12-01", "points":160,
  "area":80, "label":"A", "woz":250000,
  "rooms":true, "installations":true, "energy":true, "kitchen":true,
  "sanitary":true, "outdoor":true, "parking":true, "shared":true,
  "wozCap":true, "noExceptionsOrSurcharges":true,
  "contractHistory":{
    "signedDate":"2026-11-20", "startDate":"2026-12-01", "firstOccupancyDate":"",
    "initialRent":1200,
    "changes":[], "evidenceReviewed":true
  }
}
```

Vul `firstOccupancyDate` in voor historische contracten van vóór 1994; gebruik anders een lege string. Voor iedere wijziging bevat `changes` een object met `effectiveDate`, `monthlyRent`, `reason` en `evidenceReference`. De beoordelaar controleert de stukken achter iedere referentie en bevestigt de volledige geschiedenis met `evidenceReviewed:true`. Onderteken de base64url-gecodeerde UTF-8 JSON zonder padding met Ed25519. De code is `body.signature`, beide delen base64url zonder padding. Voorbeeld voor de beoordelaar op de eigen computer, met Node.js en een lokaal beheerde sleutel:

```js
import { readFileSync } from 'node:fs';
import { sign } from 'node:crypto';
const body = readFileSync('gecontroleerd.json').toString('base64url');
const signature = sign(null, Buffer.from(body), readFileSync('reviewer.pem'));
process.stdout.write(`${body}.${signature.toString('base64url')}\n`);
```

Vul in de bestaande investeringstoets de huidige kale huur exclusief servicekosten, beide contractdatums, oorspronkelijke aanvangshuur, WWS-peildatum, onderbouwde wijzigingen en code in. Controleer na opslaan de rapportreferentie, bron, maximum en herberekende bruto BAR. Vraag bij wijzigingen van de woning een nieuw rapport op en trek de oude rapportreferentie in via de API-configuratie. De app kan niet zelfstandig vaststellen dat de woning feitelijk is gewijzigd zonder een bijgewerkt dossier.
