/** Names and headings start with a capital letter: "test player" -> "Test Player".
 *  Only a word written entirely in lower case is changed, so "McDonald", "AIFF" and "U-9" stay as typed. */
export function titleCase(s: unknown): string {
  return String(s ?? '').trim().replace(/\s+/g, ' ').split(' ').map((w) => (w && w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ')
}
