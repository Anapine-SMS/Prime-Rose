// Opt-in release check. Uses a synthetic prompt, never school/student data,
// and reports availability without printing generated text or credentials.
import { generateText } from "../lib/server/ai-generation.ts";
try {
  await generateText("You are checking service availability.", "Reply with READY.", 0, 256);
  console.log("AI_PROVIDER_SMOKE_OK: The configured AI routing returned a final answer.");
} catch {
  console.warn("AI_PROVIDER_SMOKE_UNAVAILABLE: Providers did not respond. Safe errors and score-based remark drafts remain enabled.");
}
