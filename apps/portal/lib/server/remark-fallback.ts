// A score-based draft, used only when AI providers are unavailable. This is
// not an AI response and never invents attendance, effort or personal traits.
export function scoreBasedRemark(average?: string, grade?: string, subject?: string): string {
  const score = average?.trim() ? Number(average) : NaN;
  const valid = Number.isFinite(score) && score >= 0 && score <= 100;
  const band = grade?.trim().toUpperCase() ?? "";
  const area = subject ? ` in ${subject}` : " this term";
  if (valid ? score >= 75 : /^A/.test(band)) return `Excellent academic performance${area}. Keep practising and build on this strong foundation.`;
  if (valid ? score >= 65 : /^B/.test(band)) return `Good academic performance${area}. Regular revision and careful practice can help you improve further.`;
  if (valid ? score >= 50 : /^C/.test(band)) return `Satisfactory academic performance${area}. Focus on difficult topics and ask for help where needed.`;
  if (valid || /^[DEF]/.test(band)) return `Further improvement is needed${area}. Review the basic concepts regularly and seek support from your teacher.`;
  return "Continue practising the topics covered and ask your teacher for help with areas you find difficult.";
}
