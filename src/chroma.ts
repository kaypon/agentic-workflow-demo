import { ChromaClient } from "chromadb";

export function makeChroma() {
  const url = process.env.CHROMA_URL || "http://localhost:8000";
  return new ChromaClient({ path: url });
}

export async function getCollection(client: ChromaClient) {
  const name = process.env.CHROMA_COLLECTION || "rag_lab_chunks";
  return client.getOrCreateCollection({ name });
}