/** Words that are abbreviations stay in capitals: "test crm" -> "Test CRM". */
const ACRONYMS = new Set(['crm', 'aiff', 'afc', 'fc', 'mfc'])

/** Names and headings start with a capital letter: "test player" -> "Test Player".
 *  Only a word written entirely in lower case is changed, so "McDonald" and "U-9" stay as typed; known abbreviations (CRM, AIFF, AFC, FC)
 *  are always shown in capitals, however they were typed. */
export function titleCase(s: unknown): string {
  return String(s ?? '').trim().replace(/\s+/g, ' ').split(' ').map((w) => {
    if (!w) return w
    if (ACRONYMS.has(w.toLowerCase())) return w.toUpperCase()
    return w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w
  }).join(' ')
}
