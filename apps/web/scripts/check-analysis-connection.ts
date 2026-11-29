import { config } from "dotenv";
import {
  createEngineClient,
  DEFAULT_LUNA_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  EngineError,
} from "../src/server/request-understanding/engine/client";

async function main() {
  config({ path: ".env.local", quiet: true });
  const enabled =
    process.env.TALEPO_LUNA_ENABLED === "true" ||
    process.env.TALEPO_ANALYSIS_ENABLED === "true";
  const apiKey =
    process.env.TALEPO_LUNA_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    "";
  const model = process.env.TALEPO_LUNA_MODEL?.trim() || DEFAULT_LUNA_MODEL;
  const baseUrl = process.env.TALEPO_LUNA_BASE_URL?.trim() || DEFAULT_OPENAI_BASE_URL;

  const settings = { enabled, apiKey, model, baseUrl };
  if (!process.argv.includes("--live") && !process.argv.includes("--health")) {
    console.log(
      JSON.stringify({
        configured: Boolean(apiKey.length >= 10 && !/\s/.test(apiKey)),
        enabled,
        model,
        networkCalled: false,
      }),
    );
    return;
  }

  const client = createEngineClient(settings);
  console.log(
    JSON.stringify(
      process.argv.includes("--live") ? await client.checkConnection() : await client.health(),
    ),
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      ok: false,
      code: error instanceof EngineError ? error.code : "unavailable",
    }),
  );
  process.exitCode = 1;
});
