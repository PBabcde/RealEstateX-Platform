import type { InnovationFocusCircle, InnovationIntakeRole } from "@workspace/api-zod";

export type InnovationRecommendation = {
  title: string;
  summary: string;
  nextSteps: string[];
  disclaimer: string;
};

const ROLES: Record<InnovationIntakeRole, string> = {
  particulier: "particulier",
  belegger_ontwikkelaar: "belegger of ontwikkelaar",
  zakelijke_partner: "zakelijke partner",
};

const CIRCLES: Record<InnovationFocusCircle, { title: string; approach: string; steps: string[] }> = {
  concept_opportunities: {
    title: "Concept Opportunity",
    approach: "breng de kans terug tot toetsbare uitgangspunten voordat er keuzes worden gemaakt",
    steps: ["Leg doel en locatie vast.", "Controleer beschikbare objectinformatie en lokale randvoorwaarden.", "Vergelijk pas daarna de mogelijke vervolgstappen."],
  },
  flitsen: {
    title: "Flitsen (flippen)",
    approach: "splits aankoop, verbeterwerk, kosten en een mogelijke exit in afzonderlijke aannames",
    steps: ["Verzamel de uitgangssituatie.", "Maak een aparte lijst met noodzakelijke en optionele werkzaamheden.", "Laat kosten, planning en verkoopscenario onafhankelijk toetsen."],
  },
  splitsen: {
    title: "Splitsen",
    approach: "controleer eerst de lokale regels, plattegrond, voorzieningen en technische haalbaarheid",
    steps: ["Verifieer gemeentelijke en juridische randvoorwaarden.", "Breng indeling, toegang en nutsvoorzieningen in kaart.", "Laat een deskundige de haalbaarheid beoordelen."],
  },
  transformeren: {
    title: "Transformeren",
    approach: "koppel de staat van het gebouw aan het beoogde gebruik, vergunningen en een gefaseerd plan",
    steps: ["Verzamel gebouw- en gebruiksgegevens.", "Controleer vergunningen en lokale regels.", "Werk een gefaseerde scope uit met deskundigen."],
  },
  verhuur_verbouwing: {
    title: "Verhuur & Verbouwing",
    approach: "beoordeel huurvraag, onderhoud, verbouwkosten en regels los van elkaar",
    steps: ["Breng de huidige staat en gewenste verhuur in kaart.", "Controleer lokale verhuurregels en een handmatige WWS-indicatie.", "Vraag offertes op voordat je rendement of planning vastlegt."],
  },
};

export function buildInnovationRecommendation(
  role: InnovationIntakeRole,
  focusCircle: InnovationFocusCircle,
): InnovationRecommendation {
  const circle = CIRCLES[focusCircle];
  return {
    title: `Eerste voorstel · ${circle.title}`,
    summary: `Voor een ${ROLES[role]} is een verstandige start om ${circle.approach}.`,
    nextSteps: circle.steps,
    disclaimer: "Dit is een eerste, indicatieve verkenning op basis van je selectie. Het is geen taxatie, juridisch advies, vergunningbeoordeling, offerte of gegarandeerde uitkomst.",
  };
}
