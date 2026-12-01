# Publieke voordeur en beheerderstoegang

## Publieke routes

- `/`: publieke verkenning, rapportvoorbeeld, Catch of the Day-teaser, community-/partnerinteresse en de internationale try-out.
- `/calculators`: bestaande waarderings-, huurreturn- en hypotheekberekeningen zonder account. Deze rekenaanvragen worden niet opgeslagen.
- `/cirkel-1` en `/cirkel-1/preview`: bestaande handmatige investeringstoets.
- `/innovation-center`: ideeën indienen zonder verplichte Clerk-login.

De app bevat geen gevalideerde officiële WWS-puntentelling. WWS-indicaties zijn handmatig; er is geen nieuwe WWS-formule toegevoegd. Internationale voorbeelden zijn demonstraties, geen live vastgoedaanbiedingen of vergunning-/rendementsgoedkeuringen.

## E-mailregistratie

De bestaande `POST /api/public/leads` gebruikt de bestaande `leads`-tabel. Naam is optioneel; een geldig e-mailadres en uitdrukkelijke toestemming zijn verplicht. Bronnen zijn onder andere `public_report_unlock`, `catch_of_the_day`, `beta_community`, `partner_interest` en `international_opportunities`.

Dezelfde genormaliseerde e-mail werkt een bestaand record bij binnen de publieke tenant. Bestaande opvolgstatus blijft behouden; de bronnen worden gecombineerd. Gelijktijdige aanvragen worden in een database-transactie geserialiseerd. Innovation Center-bijdragen worden daarnaast als opvolgnotities in de bestaande `crm_interactions` bewaard.

De bevestiging betekent dat de aanvraag is opgeslagen. Er wordt geen e-mail verzonden of persoonlijk AI-/energierapport automatisch geleverd. De Innovation Button registreert uitsluitend vrijwillige interesse en verwerkt geen betaling.

## Coolify: admin-toegang instellen

1. Stel **server-side** `ADMIN_PIN` in op een geheime pincode van vier tot zes cijfers. Gebruik geen `VITE_`-variabele.
2. Stel `SESSION_SECRET` in op een geheime waarde van minimaal 32 tekens. Deze waarde ondertekent de admin-sessie en wordt ook gebruikt voor de gehashte limieten van publieke formulieren.
3. Gebruik HTTPS en `NODE_ENV=production`, zodat de admin-cookie ook `Secure` is.
4. Neem de gewijzigde code op in de Coolify-release en open `/admin-access`. Voer de pincode uitsluitend daar in, niet in een URL.
5. De login bevestigt de cookie en opent `/control-room`; `/admin-access?next=%2Fsales` opent na verificatie `/sales`.

De sessie is acht uur geldig, `HttpOnly` en `SameSite=Strict`. De pincode wordt niet opgeslagen in browseropslag of queryparameters. Ongeldige inlogpogingen worden begrensd; cross-site login wordt geweigerd. Afmelden verwijdert de browsercookie en wist de clientcache. Het wijzigen van `ADMIN_PIN` maakt bestaande admin-sessies ongeldig.

De sleutel is een beheercredential voor de bestaande **standaard/publieke tenant**, niet een willekeurige door de bezoeker opgegeven tenant. Hij ontsluit alleen accountstatus, Control Room, Sales Engine, bijbehorende CRM-routes en de bezoekersintentiesamenvatting. Hij geeft geen toegang tot privéportefeuilles, eigendomsrapporten, Property Transformer of andere modules. Bestaande Clerk-beheerders behouden hun eigen tenant- en rolcontroles.

De frontend behoudt de bestaande Clerk-configuratie voor de overige accountfuncties. Dit document bevestigt geen uitgevoerde Coolify-deploy of productieconfiguratie.
