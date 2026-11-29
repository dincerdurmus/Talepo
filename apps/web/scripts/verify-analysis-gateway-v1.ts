import assert from "node:assert/strict";
import {
  createEngineClient,
  DEFAULT_LUNA_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  EngineError,
} from "../src/server/request-understanding/engine/client";
import {
  parseModelJson,
  validateOutput,
  type Schema,
} from "../src/server/request-understanding/engine/contracts";
import schemas from "../src/server/request-understanding/engine/contracts.json";
import {
  browserEngineStatus,
  browserConnectionSuccess,
  browserConnectionFailure,
} from "../src/server/request-understanding/engine/browser-contract";

function openAiCompletionResponse(content: unknown, extra?: Record<string, unknown>) {
  return Response.json({
    id: "chatcmpl-test",
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        message: {
          role: "assistant",
          content: typeof content === "string" ? content : JSON.stringify(content),
        },
      },
    ],
    usage: {
      prompt_tokens: 11,
      completion_tokens: 22,
      total_tokens: 33,
    },
    ...extra,
  });
}

async function main() {
  let checks = 0;
  const config = {
    enabled: true,
    apiKey: "sk-test-fixture-key-1234567890",
    model: DEFAULT_LUNA_MODEL,
    baseUrl: DEFAULT_OPENAI_BASE_URL,
  };
  const output = { question: null, reason: "Yararlı eksik konu seçilemedi." };
  const buyer = { buyer_text: "Sandalye arıyorum", history: [], application_context: {} };

  const goodQuestion: typeof fetch = async (url, init) => {
    assert.equal(String(url), `${DEFAULT_OPENAI_BASE_URL}/chat/completions`);
    assert.equal(init?.redirect, "error");
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      `Bearer ${config.apiKey}`,
    );
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, DEFAULT_LUNA_MODEL);
    assert.equal(body.reasoning_effort, "medium");
    assert.equal(body.stream, false);
    assert.equal(body.store, false);
    assert.equal(body.response_format.type, "json_schema");
    assert.equal(body.response_format.json_schema.name, "talepo_question");
    assert.equal(body.response_format.json_schema.strict, true);
    assert.deepEqual(
      body.messages.map((m: { role: string }) => m.role),
      ["system", "developer", "user"],
    );
    assert.deepEqual(JSON.parse(body.messages[1].content), {
      question_stage_control: { remaining: 1 },
    });
    assert.deepEqual(JSON.parse(body.messages[2].content), buyer);
    return openAiCompletionResponse(output, { internal: "must-not-escape" });
  };
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(await createEngineClient(config, goodQuestion).question(buyer, { remaining: 1 })),
    ),
    { output, usage: { inputTokens: 11, outputTokens: 22, totalTokens: 33 } },
  );
  checks++;

  const extractOutput = {
    schema_version: "talepo-extraction-lossless-v3",
    product: "Sandalye",
    category_id: null,
    request_kind: "product",
    attributes: {},
    part_condition: { status: "missing", value: null, source_text: null },
    purchase_quantity: { status: "missing", value_text: null, unit_text: null, source_text: null },
    budget_amount: { status: "missing", value_text: null, unit_text: null, source_text: null },
    location: { status: "missing", scope: null, province: null, district: null, source_text: null },
  };
  const goodExtract: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.response_format, { type: "json_object" });
    assert.deepEqual(
      body.messages.map((m: { role: string }) => m.role),
      ["system", "user"],
    );
    return openAiCompletionResponse(extractOutput);
  };
  const extracted = await createEngineClient(config, goodExtract).extract(buyer);
  assert.deepEqual(JSON.parse(JSON.stringify(extracted.output)), extractOutput);
  checks++;

  for (const status of [301, 401, 403, 429, 500, 503]) {
    let calls = 0;
    const client = createEngineClient(config, async () => {
      calls++;
      return new Response(`private-upstream-secret ${config.apiKey}`, { status });
    });
    await assert.rejects(
      client.question(buyer, {}),
      (e) =>
        e instanceof EngineError &&
        !String(e).includes("private-upstream-secret") &&
        !String(e).includes(config.apiKey),
    );
    assert.equal(calls, 1);
    checks++;
  }

  for (const baseUrl of [
    "http://remote.example/v1",
    "ftp://127.0.0.1/v1",
    "https://user:pass@example.test/v1",
    "https://example.test/v1?token=x",
    "https://example.test/v1#x",
  ]) {
    await assert.rejects(
      createEngineClient({ ...config, baseUrl }, async () => {
        throw new Error("must-not-call");
      }).question(buyer, {}),
      (e) => e instanceof EngineError && e.code === "invalid_configuration",
    );
    checks++;
  }

  for (const badContent of [
    { question: null },
    { ...output, extra: true },
    '{"question":null,"question":null,"reason":"x"}',
  ]) {
    await assert.rejects(
      createEngineClient(config, async () => openAiCompletionResponse(badContent)).question(buyer, {}),
      EngineError,
    );
    checks++;
  }

  await assert.rejects(
    createEngineClient(config, async () => new Response("x".repeat(1_000_001))).question(buyer, {}),
    EngineError,
  );
  checks++;
  await assert.rejects(createEngineClient({ ...config, enabled: false }, goodQuestion).question(buyer, {}), EngineError);
  checks++;
  await assert.rejects(createEngineClient({ ...config, apiKey: "" }, goodQuestion).question(buyer, {}), EngineError);
  checks++;

  const modelCheckFetch: typeof fetch = async (url, init) => {
    assert.equal(String(url), `${DEFAULT_OPENAI_BASE_URL}/models/${DEFAULT_LUNA_MODEL}`);
    assert.equal(init?.method, "GET");
    return Response.json({ id: DEFAULT_LUNA_MODEL, object: "model", secret: "hidden" });
  };
  const connection = await createEngineClient(config, modelCheckFetch).checkConnection();
  assert.deepEqual(connection, { ok: true, available: true });
  checks++;
  const health = await createEngineClient(config, modelCheckFetch).health();
  assert.deepEqual(health, { available: true, requestConfigured: true, imageConfigured: true });
  checks++;

  for (const literal of ['{}{}', '{"x":1,}', '[1,]', '{"x":1,"x":2}', '{"x":1e999}', '{"x":"unterminated}']) {
    assert.throws(() => parseModelJson(literal), EngineError);
    checks++;
  }
  assert.throws(
    () => validateOutput({ product: "x", product_understood: true, topics: [{ id: "x" }] }, schemas.analyze as Schema),
    EngineError,
  );
  checks++;

  const publicStatus = browserEngineStatus({
    configured: true,
    enabled: true,
    requestComposerWired: true,
    reviewPending: false,
  });
  assert.deepEqual(Object.keys(publicStatus), [
    "ok",
    "configured",
    "enabled",
    "requestComposerWired",
    "reviewPending",
  ]);
  checks++;
  for (const data of [
    publicStatus,
    browserConnectionSuccess(),
    browserConnectionFailure(401),
    browserConnectionFailure(500),
  ]) {
    assert(!JSON.stringify(data).includes(config.apiKey));
    assert(!JSON.stringify(data).includes(DEFAULT_OPENAI_BASE_URL));
    checks++;
  }

  console.log(JSON.stringify({ ok: true, checks, paidCalls: 0 }));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Gateway validation failed");
  process.exitCode = 1;
});
