/**
 * Link name → comparison key (spec 54, tentative 12/11).
 * Folds only differences that are the same spelling: Unicode form, case, accents,
 * and word separators (whitespace, `_`, the dash family). Keeps every other symbol
 * and every letter (Greek, math letters), so `C*-algebra` ≠ `C-algebra` and `σ-algebra` ≠ `algebra`.
 * NFD (not NFKD) keeps math alphanumerics such as `𝔤` apart from `g`.
 * Server and web both use this function, so links resolve the same way everywhere.
 */
export function topicKey(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[\s_\-‐-―−]+/gu, '')
}

/**
 * Loose key for suggestions only (never for resolving a link): drops every symbol too.
 * `C*-algebra` and `C-algebra` share a loose key, so the missing-note screen can offer one for the other.
 */
export function looseTopicKey(name: string): string {
  return topicKey(name).replace(/[^\p{L}\p{N}]+/gu, '')
}
