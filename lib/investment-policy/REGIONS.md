# Regiobeleid geo-v1 (17 december 2026)

De bron bepaalt het adres en de gemeente, RealEstateX bepaalt de cirkel. Dit is een operationele afbakening, geen officiële definitie van Het Gooi of een Randstad-transitiezone.

* Cirkel 3: uitsluitend Vlaamse Basisregisters-huisnummers uit [Geolocation v4](https://geo.api.vlaanderen.be/geolocation/v4/Location), niet een Belgische postcode op zich, straatpunt of vrije zoekhit.
* Cirkel 2: volledige BAG-gemeenten Hilversum, Gooise Meren, Huizen, Blaricum, Laren en Wijdemeren (Gooi); Woerden, Bodegraven-Reeuwijk, Alphen aan den Rijn en De Ronde Venen (overgang Randstad/Groene Hart). Deze gesloten lijst van gemeenten langs de overgang van stedelijke corridors naar het Groene Hart heeft voorrang boven cirkel 1, ook bij overlap. Gemeentelijke herindeling vereist herbeoordeling van de lijst.
* Cirkel 1: overige Nederlandse adressen tot en met de ingestelde 50–60 km vanaf Grote Markt 1, 4201 EA Gorinchem (BAG nummeraanduiding 0512200000024649; WGS84 51.82988629, 4.9751045 via [PDOK Locatieserver](https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?q=Grote%20Markt%201%20Gorinchem&fq=type:adres&rows=1)). Haversine, gemiddelde aardstraal 6371,0088 km. Geen afronding voor de toets. Adrespunten en bolmodel zijn benaderingen, geen perceelmeting of reisafstand.

Alleen een unieke volledige overeenkomst (straat, huisnummer en toevoeging, postcode, plaats) telt. De postcode bepaalt welke bron wordt bevraagd. Alleen het adres gaat naar die bron. Een momentopname hoort bij het object en het exacte adres; opnieuw opslaan met aannames vraagt een nieuwe meting. Bij ontbrekend adres, onduidelijkheid of uitval geen goedkeuring. Vrije marktlabels voor matching en sentiment zijn geen geografisch bewijs.
