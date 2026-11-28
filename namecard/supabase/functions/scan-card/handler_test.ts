// deno test --allow-net --allow-env
// The Anthropic API is replaced by a local fake server, so no real key is needed.
import { assertEquals } from "jsr:@std/assert@1.0.13";

let lastRequest: Record<string, unknown> | null = null;
let fakeReply: (body: Record<string, unknown>) => Response;

const fake = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  lastRequest = await req.json();
  return fakeReply(lastRequest!);
});

Deno.env.set("ANTHROPIC_BASE_URL", `http://127.0.0.1:${fake.addr.port}`);
Deno.env.set("ANTHROPIC_API_KEY", "test-key");
Deno.env.set("APP_SHARED_SECRET", "s3cret");
Deno.env.delete("CLAUDE_MODEL");

const { handle } = await import("./handler.ts");

const card = {
  isBusinessCard: true,
  name: "홍길동",
  familyName: "홍",
  givenName: "길동",
  company: " 큐로그 ",
  department: "개발팀",
  jobTitle: "팀장",
  mobile: "010-1234-5678",
  phone: "02-123-4567",
  fax: "",
  email: "gildong @qulog.kr",
  address: "서울특별시 강남구 테헤란로 1",
  website: "qulog.kr",
  otherInfo: " 영문: Gildong Hong \n\n",
};

function message(stopReason: string, text: string): Response {
  return Response.json({
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [{ type: "text", text }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  });
}

function post(body: unknown, key = "s3cret"): Request {
  return new Request("http://localhost/scan-card", {
    method: "POST",
    headers: { "content-type": "application/json", "x-app-key": key },
    body: JSON.stringify(body),
  });
}

Deno.test("extracts and normalizes a card", async () => {
  fakeReply = () => message("end_turn", JSON.stringify(card));
  const res = await handle(post({ image: "aGVsbG8=", mediaType: "image/jpeg" }));
  assertEquals(res.status, 200);
  const { card: out } = await res.json();
  assertEquals(out.company, "큐로그");
  assertEquals(out.email, "gildong@qulog.kr");
  assertEquals(out.otherInfo, "영문: Gildong Hong");

  // Request shape sent to Claude
  const sent = lastRequest!;
  assertEquals(sent.model, "claude-opus-5-5");
  assertEquals(sent.fallbacks, "default");
  const output = sent.output_config as { effort: string; format: { type: string } };
  assertEquals(output.effort, "low");
  assertEquals(output.format.type, "json_schema");
  const content = (sent.messages as { content: { type: string; source?: { data: string } }[] }[])[0].content;
  assertEquals(content[0].type, "image");
  assertEquals(content[0].source?.data, "aGVsbG8=");
});

Deno.test("rejects a wrong app key", async () => {
  const res = await handle(post({ image: "aGVsbG8=" }, "nope"));
  assertEquals(res.status, 401);
});

Deno.test("rejects a missing image", async () => {
  const res = await handle(post({}));
  assertEquals(res.status, 400);
});

Deno.test("maps a refusal to 422", async () => {
  fakeReply = () => message("refusal", "");
  const res = await handle(post({ image: "aGVsbG8=" }));
  assertEquals(res.status, 422);
  assertEquals((await res.json()).error, "extract_refused");
});

Deno.test("maps rate limiting to 429", async () => {
  fakeReply = () =>
    Response.json(
      { type: "error", error: { type: "rate_limit_error", message: "slow down" } },
      { status: 429, headers: { "x-should-retry": "false" } },
    );
  const res = await handle(post({ image: "aGVsbG8=" }));
  assertEquals(res.status, 429);
});

Deno.test("does not send fallbacks for models that lack them", async () => {
  Deno.env.set("CLAUDE_MODEL", "claude-haiku-5-5");
  try {
    fakeReply = () => message("end_turn", JSON.stringify(card));
    const res = await handle(post({ image: "aGVsbG8=" }));
    assertEquals(res.status, 200);
    assertEquals(lastRequest!.model, "claude-haiku-5-5");
    assertEquals("fallbacks" in lastRequest!, false);
  } finally {
    Deno.env.delete("CLAUDE_MODEL");
  }
});

Deno.test({
  name: "stop fake server",
  fn: async () => await fake.shutdown(),
  sanitizeOps: false,
  sanitizeResources: false,
});
