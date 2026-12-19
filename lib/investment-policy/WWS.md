# Toets kale aanvangshuur

Peildatum = ingangsdatum van een nieuw regulier contract voor een Nederlandse zelfstandige woning. Geen toets van lopende huren, kamers, woonwagens, afwijkende overeenkomsten, monumenten, nieuwbouwopslagen, WOZ-opslagen of andere uitzonderingen. Vlaanderen houdt alleen de financiële toets. Dit is geen uitspraak van de Huurcommissie.

- [Rijksoverheid: sector bij aanvang](https://www.rijksoverheid.nl/themas/bouwen-en-wonen/woning-verhuren/vraag-en-antwoord/huurwoning-zoeken/wat-is-het-verschil-tussen-een-sociale-huurwoning-een-middenhuurwoning-en-een-huurwoning-in-de-vrije-sector): vrije sector vereist 187+ punten én huur boven het bedrag bij 186. Anders toets de laagste van invoer en maximum, met sociale grens op het bedrag bij 143; toon het regime **na** eventuele verlaging. Een overschrijding blokkeert altijd tot de invoer is gecorrigeerd.
- Bijlage I [2026](https://zoek.officielebekendmakingen.nl/stcrt-2025-38156.pdf) en [2027](https://zoek.officielebekendmakingen.nl/stcrt-2026-35093.pdf): bedragen in centen, rij 40 ook voor minder dan 40 punten. Grenzen 932,93 / 1.228,07 en 959,71 / 1.263,32. Buiten de ondersteunde jaren of boven 250 punten geen extrapolatie.
- [Huurprijscheck](https://www.huurcommissie.nl/support/huurprijscheck/huurprijscheck-zelfstandige-woonruimte) en [WOZ-cap en wijziging per 2027](https://www.rijksoverheid.nl/themas/bouwen-en-wonen/woning-huren/woz-prijsopslag-wijziging-in-puntentelling-huurwoningen). De onafhankelijke beoordelaar controleert het volledige meetrapport voor de situatie bij aanvang, inclusief afronding en WOZ-begrenzing. De app bepaalt niet zelf het puntental uit oppervlak of label. Een ondertekening bewijst herkomst en integriteit, niet de juistheid van een meting.

## Uitgifte door de aangewezen beoordelaar

RealEstateX gebruikt een eigen rapportcode, niet een code van de Huurcommissie. Configureer op de API alleen de **publieke** Ed25519-sleutel van de vertrouwde beoordelaar als `WWS_REVIEW_PUBLIC_KEY` (SPKI PEM met regeleinden). De privésleutel blijft uitsluitend bij die beoordelaar buiten dit project. Zonder vertrouwenssleutel of bij sleutelwisseling krijgen niet-verifieerbare rapporten geen GO.

Trek een rapport in door de exacte `reference` op te nemen in `WWS_REVOKED_REPORT_REFERENCES`, als komma-gescheiden lijst. De API weigert dan die rapportcode bij dealbeoordelingen, promoties en rapporten/PDF's. Andere referenties blijven geldig. Houd deze lijst actueel na een verbouwing, meetfout of intrekking door de beoordelaar.

De beoordelaar bewaart het bewijs onder een unieke rapportreferentie. Maak voor elke woning en peildatum een JSON-document met exact de onderstaande velden. Voorbeeldwaarden zijn fictief. De booleans betekenen *gecontroleerd*, ook bij afwezigheid van voorzieningen. Onderteken nooit bij ontbrekende controles, opslagen, afwijkende contracten of een niet-representatief dossier. Controleer ook gemeenschappelijke ruimten, verwarming en koeling, geldigheid energieprestatie, WOZ-beschikking en bijzondere voorzieningen. `area` en `label` moeten overeenkomen met het woningdossier; `bag` is de 16-cijferige nummeraanduiding, niet het verblijfsobject. Neem geen persoonsgegevens op. De code is leesbaar en wordt bij de aannames bewaard.

```json
{
  "scope":"NL-WWS-new-independent-standard-v1", "reference":"VOORBEELD-01",
  "bag":"0000000000000000", "date":"2026-12-01", "points":160,
  "area":80, "label":"A", "woz":250000,
  "rooms":true, "installations":true, "energy":true, "kitchen":true,
  "sanitary":true, "outdoor":true, "parking":true, "shared":true,
  "wozCap":true, "noExceptionsOrSurcharges":true
}
```

Onderteken de base64url-gecodeerde UTF-8 JSON zonder padding met Ed25519. De code is `body.signature`, beide delen base64url zonder padding. Voorbeeld voor de beoordelaar op de eigen computer, met Node.js en een lokaal beheerde sleutel:

```js
import { readFileSync } from 'node:fs';
import { sign } from 'node:crypto';
const body = readFileSync('gecontroleerd.json').toString('base64url');
const signature = sign(null, Buffer.from(body), readFileSync('reviewer.pem'));
process.stdout.write(`${body}.${signature.toString('base64url')}\n`);
```

Vul in de bestaande investeringstoets de kale huur exclusief servicekosten, ingangsdatum en code in. Controleer na opslaan de rapportreferentie, bron, maximum en herberekende bruto BAR. Vraag bij wijzigingen van de woning een nieuw rapport op en trek de oude rapportreferentie in via de API-configuratie. De app kan niet zelfstandig vaststellen dat de woning feitelijk is gewijzigd zonder een bijgewerkt dossier.
