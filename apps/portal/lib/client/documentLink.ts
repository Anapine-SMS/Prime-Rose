// Kept apart from components/DocumentViewer.tsx so pages can ask "is this a
// PDF/Word link?" without importing react-pdf, which only runs in the browser.
export function isDocumentLink(url: string): boolean {
  return /\.(pdf|docx?)(\?|$)/i.test(url);
}
