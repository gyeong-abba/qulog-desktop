// 앱 없이 명함 사진 한 장을 바로 인식해 봐요.
//   deno task try <사진 경로>        (.env 의 ANTHROPIC_API_KEY 를 써요)
// 사진은 줄이지 않고 그대로 보내므로 5MB 이하여야 해요.
import Anthropic from "@anthropic-ai/sdk";
import { encodeBase64 } from "jsr:@std/encoding@1.0.10/base64";

import { DEFAULT_MODEL, extractCard, type ImageInput } from "./extract.ts";

const path = Deno.args[0];
if (!path) {
  console.error("사용법: deno task try <명함 사진.jpg>");
  Deno.exit(1);
}

const lower = path.toLowerCase();
const mediaType: ImageInput["mediaType"] = lower.endsWith(".png")
  ? "image/png"
  : lower.endsWith(".webp")
  ? "image/webp"
  : "image/jpeg";

const model = Deno.env.get("CLAUDE_MODEL") || DEFAULT_MODEL;
const started = Date.now();
const card = await extractCard(
  new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") }),
  { data: encodeBase64(await Deno.readFile(path)), mediaType },
  model,
);
console.log(JSON.stringify(card, null, 2));
console.error(`${model} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
