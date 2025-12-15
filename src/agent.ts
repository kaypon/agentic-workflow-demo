import type OpenAI from "openai";
import type { ChromaClient } from "chromadb";
import { z } from "zod";
import { vectorSearch } from "./retrieval.js";

const ToolArgsSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().min(1).max(20).optional(),
  where: z.record(z.any()).optional()
});

export async function runAgent(opts: {
  openai: OpenAI;
  chroma: ChromaClient;
  chatModel: string;
  embedModel: string;
  task: string;
}) {
  const toolName = "vector_search";

  // OpenAI "tools" schema (function calling)
  const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
    {
      type: "function",
      function: {
        name: toolName,
        description:
          "Semantic search over internal documents. Use this to fetch relevant policy/support info before responding.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query." },
            topK: { type: "integer", description: "Number of results to return (1-20)." },
            where: { type: "object", description: "Optional metadata filter." }
          },
          required: ["query"]
        }
      }
    }
  ];

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content:
        "You are a customer-facing AI engineer. You must retrieve relevant context using tools before answering. " +
        "If the user request is about policy/support details, call vector_search first. " +
        "After retrieval, answer clearly and cite which retrieved chunks you used."
    },
    {
      role: "user",
      content: opts.task
    }
  ];

  const usedSources: { id: string; docId?: string; distance?: number | null }[] = [];

  // loop to handle tool calls
  for (let step = 0; step < 6; step++) {
    const res = await opts.openai.chat.completions.create({
      model: opts.chatModel,
      messages,
      tools,
      tool_choice: "auto"
    });

    const msg = res.choices[0]?.message;
    if (!msg) throw new Error("No message returned from model.");

    // If the model wants to call tools:
    const toolCalls = msg.tool_calls ?? [];
    if (toolCalls.length > 0) {
      // Add the assistant message that contains the tool_calls
      messages.push(msg);

      for (const tc of toolCalls) {
        if (tc.type !== "function") continue;
        if (tc.function.name !== toolName) continue;

        const rawArgs = tc.function.arguments || "{}";
        const parsed = ToolArgsSchema.safeParse(JSON.parse(rawArgs));

        if (!parsed.success) {
          // Return an error back to the model via tool response
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify(
              { error: "Invalid tool args", details: parsed.error.flatten() },
              null,
              2
            )
          });
          continue;
        }

        const { query, topK, where } = parsed.data;

        const hits = await vectorSearch({
          openai: opts.openai,
          chroma: opts.chroma,
          embedModel: opts.embedModel,
          query,
          topK: topK ?? 5,
          where
        });

        hits.forEach((h) =>
          usedSources.push({
            id: h.id,
            docId: h.metadata?.docId,
            distance: h.distance
          })
        );

        // Provide tool result back to the model
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(
            {
              query,
              topK: topK ?? 5,
              hits: hits.map((h) => ({
                id: h.id,
                docId: h.metadata?.docId,
                distance: h.distance,
                text: h.document
              }))
            },
            null,
            2
          )
        });
      }

      // continue loop to let model produce final answer
      continue;
    }

    // No tool calls: final answer
    const answer = msg.content ?? "";

    return {
      answer,
      sources: usedSources
    };
  }

  throw new Error("Agent exceeded max steps without producing a final answer.");
}