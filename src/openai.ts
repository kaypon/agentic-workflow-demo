import OpenAI from "openai";

export function makeOpenAI() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Missing OPENAI_API_KEY");
  return new OpenAI({ apiKey });
}

export async function embedOne(opts: {
  openai: OpenAI;
  model: string;
  input: string;
}): Promise<number[]> {
  const res = await opts.openai.embeddings.create({
    model: opts.model,
    input: [opts.input]
  });
  return res.data[0].embedding as number[];
}