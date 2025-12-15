import "dotenv/config";
import { makeOpenAI } from "./openai.js";
import { makeChroma } from "./chroma.js";
import { runAgent } from "./agent.js";

function getArg(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return null;
  return process.argv[idx + 1] ?? null;
}

async function main() {
  const task =
    getArg("--task") ||
    getArg("-t") ||
    "A customer is asking about refunds and support SLAs. Write a helpful response.";

  const openai = makeOpenAI();
  const chroma = makeChroma();

  const chatModel = process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini";
  const embedModel = process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small";

  const out = await runAgent({
    openai,
    chroma,
    chatModel,
    embedModel,
    task
  });

  console.log(
    JSON.stringify(
      {
        task,
        answer: out.answer,
        sourcesUsed: out.sources
      },
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});