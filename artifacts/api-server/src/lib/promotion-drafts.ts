import type {
  CampaignFocusCircle,
  CampaignLanguage,
  CampaignTargetType,
} from "@workspace/db";
import { getOpenAIModel } from "./ai-model";

export type PromotionDraftInput = {
  targetType: CampaignTargetType;
  focusCircle: CampaignFocusCircle;
  language: CampaignLanguage;
};

export type PromotionDraftContent = {
  title: string;
  summary: string;
  content: string;
  generationSource: "openai" | "template";
};

const CIRCLES: Record<CampaignFocusCircle, { nl: string; en: string; angleNl: string; angleEn: string }> = {
  concept_opportunities: {
    nl: "Concept Opportunities",
    en: "Concept Opportunities",
    angleNl: "kansen eerst als toetsbaar concept bekijken",
    angleEn: "treat opportunities as concepts to validate first",
  },
  flitsen: {
    nl: "Flitsen (flippen)",
    en: "Property flipping",
    angleNl: "aankoop, verbeterplan, kosten en mogelijke exit apart toetsen",
    angleEn: "assess acquisition, improvement scope, costs, and possible exit separately",
  },
  splitsen: {
    nl: "Splitsen",
    en: "Property subdivision",
    angleNl: "lokale regels, indeling, voorzieningen en haalbaarheid eerst controleren",
    angleEn: "check local rules, layout, utilities, and feasibility first",
  },
  transformeren: {
    nl: "Transformeren",
    en: "Property transformation",
    angleNl: "gebouw, beoogd gebruik, vergunningen en fasering zorgvuldig verkennen",
    angleEn: "review the building, intended use, permits, and project phases carefully",
  },
  verhuur_verbouwing: {
    nl: "Verhuur & Verbouwing",
    en: "Rental & Renovation",
    angleNl: "huurvraag, onderhoud, verbouwkosten en regelgeving afzonderlijk beoordelen",
    angleEn: "assess rental demand, maintenance, renovation costs, and regulations separately",
  },
};

const TARGET_LABELS: Record<CampaignTargetType, { nl: string; en: string }> = {
  newsfeed: { nl: "Nieuwsfeed bericht", en: "Newsfeed post" },
  catch_of_the_day: { nl: "Catch of the Day", en: "Catch of the Day" },
  network_intro: { nl: "Netwerkintroductie", en: "Network introduction" },
};

export function fallbackPromotionDraft(input: PromotionDraftInput): PromotionDraftContent {
  const circle = CIRCLES[input.focusCircle];
  const circleLabel = circle[input.language];
  const targetLabel = TARGET_LABELS[input.targetType][input.language];

  if (input.language === "en") {
    const summary = input.targetType === "catch_of_the_day"
      ? `Illustrative concept only; this is not an actual listing or available property. Focus: ${circleLabel}.`
      : `A practical ${circleLabel} starting point, with assumptions to verify before action.`;
    const content = input.targetType === "network_intro"
      ? `Hello,\n\nI would like to explore a possible collaboration around ${circleLabel}. A careful first step is to ${circle.angleEn}. No outcome or availability is assumed. Would you be open to a short introductory conversation?\n\nThis is a draft for manual review only; it has not been sent.`
      : input.targetType === "catch_of_the_day"
        ? `Illustrative opportunity concept · ${circleLabel}\n\nThis is an idea for structured exploration, not an existing property offer. Start by checking the available property information, local rules, costs, and relevant professional advice. No price, yield, permit, or result is assumed.\n\nPrepared for manual review.`
        : `${circleLabel}: start with a verifiable first step\n\nA useful first review is to ${circle.angleEn}. Separate known facts from assumptions, then check the relevant documents, costs, local rules, and professional advice before making a decision. This note contains no market figures or guaranteed outcomes.`;
    return {
      title: `${targetLabel} · ${circleLabel}`,
      summary,
      content,
      generationSource: "template",
    };
  }

  const summary = input.targetType === "catch_of_the_day"
    ? `Illustratief concept; dit is geen bestaand object of beschikbaar aanbod. Focus: ${circleLabel}.`
    : `Een eerste, controleerbare stap rond ${circleLabel}; aannames moeten nog worden getoetst.`;
  const content = input.targetType === "network_intro"
    ? `Beste relatie,\n\nIk verken graag een mogelijke samenwerking rond ${circleLabel}. Een zorgvuldige eerste stap is om ${circle.angleNl}. Er wordt geen uitkomst of beschikbaarheid verondersteld. Staat u open voor een korte kennismaking?\n\nDit is uitsluitend een concept voor handmatige beoordeling; het is niet verzonden.`
    : input.targetType === "catch_of_the_day"
      ? `Illustratief kansconcept · ${circleLabel}\n\nDit is een idee voor een gestructureerde verkenning, geen bestaand woningaanbod. Begin met het controleren van beschikbare objectinformatie, lokale regels, kosten en passend professioneel advies. Er wordt geen prijs, rendement, vergunning of resultaat verondersteld.\n\nKlaargezet voor handmatige beoordeling.`
      : `${circleLabel}: begin met een toetsbare eerste stap\n\nEen bruikbare eerste verkenning is om ${circle.angleNl}. Scheid bekende feiten van aannames en controleer daarna relevante documenten, kosten, lokale regels en professioneel advies voordat je beslist. Dit bericht bevat geen marktgetallen of gegarandeerde uitkomsten.`;
  return {
    title: `${targetLabel} · ${circleLabel}`,
    summary,
    content,
    generationSource: "template",
  };
}

function parseGeneratedContent(raw: string, fallback: PromotionDraftContent): PromotionDraftContent {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return fallback;
    const value = parsed as Record<string, unknown>;
    if (
      typeof value.title !== "string" ||
      typeof value.summary !== "string" ||
      typeof value.content !== "string"
    ) {
      return fallback;
    }
    const title = value.title.trim().slice(0, 180);
    const summary = value.summary.trim().slice(0, 1200);
    const content = value.content.trim().slice(0, 6000);
    if (!title || !summary || !content) return fallback;
    return { title, summary, content, generationSource: "openai" };
  } catch {
    return fallback;
  }
}

export async function generatePromotionDraft(
  input: PromotionDraftInput,
): Promise<PromotionDraftContent> {
  const fallback = fallbackPromotionDraft(input);
  const hasProxy = Boolean(
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL &&
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  );
  const directApiKey = process.env.OPENAI_API_KEY;
  if (!hasProxy && !directApiKey) return fallback;

  try {
    const client = hasProxy
      ? (await import("@workspace/integrations-openai-ai-server")).openai
      : (await import("@workspace/integrations-openai-ai-server/direct"))
          .createOpenAIClient(directApiKey!, process.env.OPENAI_BASE_URL);
    const circle = CIRCLES[input.focusCircle];
    const outputLanguage = input.language === "nl" ? "Dutch" : "English";
    const safetyRule = input.targetType === "catch_of_the_day"
      ? "Make explicit that this is an illustrative concept, not a real or available property."
      : "Do not describe any specific property as available.";
    const completion = await client.chat.completions.create({
      model: getOpenAIModel(),
      max_completion_tokens: 8192,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `Write a concise, professional RealEstateX ${TARGET_LABELS[input.targetType][input.language]} in ${outputLanguage}. Return only JSON with string keys title, summary, content. Focus circle: ${circle[input.language]}. Angle: ${input.language === "nl" ? circle.angleNl : circle.angleEn}. Use no invented property facts, market figures, prices, yields, permits, legal advice, or guaranteed results. ${safetyRule} For network introductions, make it a draft only and say it has not been sent. Keep the content practical, clear, and suitable for manual review.`,
        },
      ],
    });
    const raw = completion.choices[0]?.message?.content;
    const generated = typeof raw === "string" ? parseGeneratedContent(raw, fallback) : fallback;
    if (input.targetType !== "catch_of_the_day") return generated;

    const disclosure = input.language === "nl"
      ? "Illustratief concept; geen bestaand of beschikbaar object."
      : "Illustrative concept; not an existing or available property.";
    const hasDisclosure = (value: string) =>
      input.language === "nl"
        ? /illustratief concept[\s\S]*(geen bestaand|geen beschikbaar)/iu.test(value)
        : /illustrative concept[\s\S]*(not an existing|not available)/iu.test(value);
    return {
      ...generated,
      summary: hasDisclosure(generated.summary)
        ? generated.summary
        : `${disclosure} ${generated.summary}`.slice(0, 1200),
      content: hasDisclosure(generated.content)
        ? generated.content
        : `${disclosure}\n\n${generated.content}`.slice(0, 6000),
    };
  } catch {
    return fallback;
  }
}
