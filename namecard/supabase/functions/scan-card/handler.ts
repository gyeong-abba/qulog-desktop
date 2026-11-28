// 명함 사진을 받아 Claude로 항목을 뽑아 돌려주는 함수.
// 앱이 Anthropic API 키를 갖지 않도록 이 서버를 거쳐 호출해요.
//
// POST /scan-card
//   headers: x-app-key: <APP_SHARED_SECRET>
//   body:    { "image": "<base64>", "mediaType": "image/jpeg" }
//   200:     { "card": ExtractedCard }
//   4xx/5xx: { "error": "<code>", "message": "<한국어 설명>" }

import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_MODEL, extractCard, ExtractError, type ImageInput } from "./extract.ts";

// Claude accepts images up to 5 MB; the app sends ~0.3-1 MB JPEGs.
const MAX_BASE64_LENGTH = 5 * 1024 * 1024;
const MEDIA_TYPES = new Set<ImageInput["mediaType"]>(["image/jpeg", "image/png", "image/webp"]);

let client: Anthropic | null = null;
function getClient(): Anthropic {
  client ??= new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
  return client;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function fail(status: number, error: string, message: string): Response {
  return json({ error, message }, status);
}

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method !== "POST") return fail(405, "method_not_allowed", "POST로 보내 주세요.");

  const secret = Deno.env.get("APP_SHARED_SECRET");
  if (!secret || !Deno.env.get("ANTHROPIC_API_KEY")) {
    return fail(
      500,
      "server_misconfigured",
      "서버에 ANTHROPIC_API_KEY와 APP_SHARED_SECRET을 설정해 주세요.",
    );
  }
  if (!safeEqual(req.headers.get("x-app-key") ?? "", secret)) {
    return fail(401, "unauthorized", "앱 키가 맞지 않아요.");
  }

  let body: { image?: unknown; mediaType?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, "bad_request", "JSON 본문이 필요해요.");
  }
  const { image, mediaType = "image/jpeg" } = body;
  if (typeof image !== "string" || image.length === 0) {
    return fail(400, "bad_request", "image(base64)가 필요해요.");
  }
  if (image.length > MAX_BASE64_LENGTH) {
    return fail(413, "image_too_large", "사진이 너무 커요. 5MB 이하로 줄여 주세요.");
  }
  if (typeof mediaType !== "string" || !MEDIA_TYPES.has(mediaType as ImageInput["mediaType"])) {
    return fail(400, "bad_request", "mediaType은 image/jpeg, image/png, image/webp 중 하나여야 해요.");
  }

  const model = Deno.env.get("CLAUDE_MODEL") || DEFAULT_MODEL;
  const started = Date.now();
  try {
    const card = await extractCard(
      getClient(),
      { data: image, mediaType: mediaType as ImageInput["mediaType"] },
      model,
    );
    console.log(`scan-card ok in ${Date.now() - started}ms (${model})`);
    return json({ card });
  } catch (error) {
    console.error("scan-card failed:", error);
    if (error instanceof ExtractError) {
      return fail(422, `extract_${error.code}`, "명함 내용을 읽지 못했어요. 다시 찍어 주세요.");
    }
    if (error instanceof Anthropic.BadRequestError) {
      return fail(400, "bad_image", "사진을 처리하지 못했어요. 다른 사진으로 해 주세요.");
    }
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      return fail(500, "server_misconfigured", "서버의 Anthropic API 키를 확인해 주세요.");
    }
    if (error instanceof Anthropic.RateLimitError) {
      return fail(429, "rate_limited", "요청이 많아요. 잠시 뒤 다시 시도해 주세요.");
    }
    if (error instanceof Anthropic.APIError) {
      return fail(502, "upstream_error", "인식 서버가 잠시 응답하지 않아요. 다시 시도해 주세요.");
    }
    return fail(500, "internal_error", "알 수 없는 오류가 났어요.");
  }
}
