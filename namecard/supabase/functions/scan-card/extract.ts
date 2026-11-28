import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

/** 명함 한 장에서 뽑아내는 항목. 없는 항목은 빈 문자열. */
export const CardSchema = z.object({
  isBusinessCard: z.boolean(),
  name: z.string(),
  familyName: z.string(),
  givenName: z.string(),
  company: z.string(),
  department: z.string(),
  jobTitle: z.string(),
  mobile: z.string(),
  phone: z.string(),
  fax: z.string(),
  email: z.string(),
  address: z.string(),
  website: z.string(),
  otherInfo: z.string(),
});

export type ExtractedCard = z.infer<typeof CardSchema>;

export const DEFAULT_MODEL = "claude-opus-5-5";

// Models that accept the server-side refusal fallback (`fallbacks: "default"`).
const FALLBACK_MODELS = /^claude-(opus-5|fable-5|sonnet-5-5|mythos-5)/;

const SYSTEM_PROMPT = `You read photos of business cards (명함) and return the contact details printed on them.

Rules:
- Copy only what is printed on the card. Never guess or fill in details that are not visible. Use "" for any field that is absent or unreadable.
- Most cards are Korean, and many also carry English. When a field appears in both languages, use the Korean version. Put the English form of the person's name, if printed, in otherInfo.
- name: the person's full name as printed (Korean names without spaces, e.g. "홍길동"). familyName / givenName: the name split into surname and given name. Korean surnames are usually the first syllable, but two-syllable surnames exist (남궁, 제갈, 선우, 황보, 독고, 사공, 서문, 동방). For Western names the surname is the last word.
- company: the organization name only, without the department. department: team, division or 부서. jobTitle: position or rank (e.g. 팀장, 대표이사, Senior Engineer). If the card prints both a rank and a role, join them with a space.
- Phone numbers: classify by their label first (M, Mobile, HP, H.P, C.P, 휴대폰 → mobile; T, Tel, Office, 직통, 대표 → phone; F, Fax → fax). Without a label, Korean numbers starting with 010, 011, 016, 017, 018 or 019 are mobile. Write Korean numbers with hyphens (010-1234-5678, 02-123-4567, 1588-1234). Keep a printed country code (+82 10-1234-5678). If there are several numbers of one kind, put the first in its field and the rest in otherInfo.
- email and website: exactly as printed, without label prefixes such as "E." or "W.".
- address: the full postal address on one line, with the postcode if printed. If several addresses are printed (head office, factory), put the first in address and the rest in otherInfo.
- otherInfo: other contact details printed on the card (English name, extra numbers or addresses, messenger or SNS IDs), one item per line, each with a short label. Leave out slogans and logos. "" if none.
- isBusinessCard: false if the image is not a business card; then leave every other field "".`;

export type ExtractErrorCode = "refused" | "truncated" | "unparseable";

export class ExtractError extends Error {
  constructor(
    readonly code: ExtractErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface ImageInput {
  /** base64 without a data: prefix */
  data: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp";
}

export async function extractCard(
  client: Anthropic,
  image: ImageInput,
  model: string = DEFAULT_MODEL,
): Promise<ExtractedCard> {
  // create() rather than parse(): parse() throws on an empty refusal body before
  // stop_reason can be inspected, so validate the JSON ourselves afterwards.
  const response = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    ...(FALLBACK_MODELS.test(model)
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
    system: SYSTEM_PROMPT,
    output_config: {
      // A single card is simple extraction; low effort keeps it fast and cheap.
      effort: "low",
      format: betaZodOutputFormat(CardSchema),
    },
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: image.mediaType, data: image.data },
          },
          { type: "text", text: "이 명함의 정보를 추출해 주세요." },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new ExtractError("refused", "The model declined to read this image.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new ExtractError("truncated", "The response was cut off.");
  }
  const text = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  let parsed: ExtractedCard;
  try {
    parsed = CardSchema.parse(JSON.parse(text));
  } catch {
    throw new ExtractError("unparseable", "The response did not match the card schema.");
  }
  return normalize(parsed);
}

function normalize(card: ExtractedCard): ExtractedCard {
  const out = { ...card };
  for (const key of Object.keys(out) as (keyof ExtractedCard)[]) {
    const value = out[key];
    if (typeof value === "string") {
      // otherInfo is multi-line; every other field is a single line.
      (out[key] as string) = key === "otherInfo"
        ? value.split("\n").map((l) => l.trim()).filter(Boolean).join("\n")
        : value.replace(/\s+/g, " ").trim();
    }
  }
  if (!out.name && (out.familyName || out.givenName)) {
    out.name = `${out.familyName}${out.givenName}`;
  }
  if (out.name && !out.familyName && !out.givenName) {
    out.givenName = out.name;
  }
  out.email = out.email.replace(/\s+/g, "");
  return out;
}
