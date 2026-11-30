export type ChatTurn = { role: "user" | "assistant"; content: string };
export class AIUnavailableError extends Error {
  status = 503;
  constructor() { super("The AI assistant is temporarily unavailable. Your work is safe. Please try again shortly."); }
}

const cooldowns = new Map<string, number>();
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];
const GOOGLE_DEFAULT = "gemini-3.5-flash-lite";
const FREE_ROUTER = "openrouter/free";
type ProviderResponse = {
  error?: { code?: string | number };
  candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  choices?: Array<{ finish_reason?: string; message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
};

async function attempt(provider: string, model: string, deadline: number, request: (signal: AbortSignal) => Promise<Response>, read: (data: ProviderResponse | null) => string): Promise<string | null> {
  const key = `${provider}:${model}`;
  if ((cooldowns.get(key) ?? 0) > Date.now() || Date.now() >= deadline) return null;
  let status = 0;
  try {
    const response = await request(AbortSignal.timeout(Math.max(1, Math.min(20_000, deadline - Date.now()))));
    status = response.status;
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.error) {
      status = Number(data?.error?.code) || status;
      throw new Error("upstream unavailable");
    }
    const text = read(data).trim();
    if (!text) throw new Error("empty or incomplete response");
    cooldowns.delete(key);
    return text;
  } catch {
    // Do not retain/log provider bodies, account IDs, prompts or API keys.
    cooldowns.set(key, Date.now() + ([400, 404, 410].includes(status) ? 300_000 : 15_000));
    console.warn("AI request failed", { provider, model, status });
    return null;
  }
}

async function openRouter(messages: unknown[], temperature: number, maxTokens: number, deadline: number, vision: boolean, extra?: Record<string, unknown>): Promise<string | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  const configured = vision ? process.env.OPENROUTER_VISION_MODEL : process.env.OPENROUTER_MODEL;
  // A disappeared free model must never silently switch to its paid edition.
  const models = unique([configured ?? "", FREE_ROUTER]);
  for (const model of models) {
    const result = await attempt("openrouter", model, deadline, signal => fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ ...extra, model, messages, temperature, max_tokens: maxTokens }),
    }), data => {
      const choice = data?.choices?.[0];
      if (choice?.finish_reason === "length") return "";
      // Reasoning is not a final answer and must never be shown to students.
      const content = choice?.message?.content;
      return typeof content === "string" ? content : Array.isArray(content) ? content.map(part => part.type === "text" ? part.text ?? "" : "").join("") : "";
    });
    if (result) return result;
  }
  return null;
}

export async function generateText(system: string, prompt: string | ChatTurn[], temperature = 0.7, maxTokens = 1024, extra?: Record<string, unknown>): Promise<string> {
  const turns: ChatTurn[] = typeof prompt === "string" ? [{ role: "user", content: prompt }] : prompt;
  const deadline = Date.now() + (maxTokens > 4000 ? 75_000 : 45_000);
  const key = process.env.GOOGLE_API_KEY;
  if (key) for (const model of unique([process.env.GEMINI_TEXT_MODEL ?? GOOGLE_DEFAULT, GOOGLE_DEFAULT])) {
    const result = await attempt("google", model, deadline, signal => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST", signal, headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: turns.map(turn => ({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.content }] })), generationConfig: { maxOutputTokens: maxTokens, ...(model === GOOGLE_DEFAULT ? { thinkingConfig: { thinkingLevel: "minimal" } } : {}) } }),
    }), data => data?.candidates?.[0]?.finishReason === "MAX_TOKENS" ? "" : (data?.candidates?.[0]?.content?.parts ?? []).filter((part: { thought?: boolean }) => !part.thought).map((part: { text?: string }) => part.text ?? "").join(""));
    if (result) return result;
  }
  const fallback = await openRouter([{ role: "system", content: system }, ...turns], temperature, maxTokens, deadline, false, extra);
  if (fallback) return fallback;
  throw new AIUnavailableError();
}

export async function generateImageText(system: string, prompt: string, imageUrls: string[], maxTokens = 2000): Promise<string> {
  const result = await openRouter([{ role: "system", content: system }, { role: "user", content: [{ type: "text", text: prompt }, ...imageUrls.map(url => ({ type: "image_url", image_url: { url } }))] }], 0.2, maxTokens, Date.now() + 45_000, true);
  if (result) return result;
  throw new AIUnavailableError();
}
