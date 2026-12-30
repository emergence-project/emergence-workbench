export const questionMarker = '<!--rw-questions:'
export const marker = '<!--rw-next:'

// Only consume a standalone trailer, never an inline example in the answer.
export function questionStart(raw: string) {
  const at = raw.lastIndexOf(questionMarker)
  if (at < 0 || raw.slice(raw.lastIndexOf('\n', at) + 1, at).trim()) return -1
  return at
}

// Hide even a partially streamed trailer. Keep the raw draft until the stream completes.
export function visibleDraft(raw: string) {
  const last = raw.trimEnd()
  const at = questionStart(last)
  if (at >= 0 && (!last.slice(at).includes('-->') || last.endsWith('-->'))) return raw.slice(0, at).trimEnd()
  const start = last.lastIndexOf('\n') + 1
  const tail = last.slice(start).trimStart()
  return tail && [marker, questionMarker].some(m => m.startsWith(tail) || tail.startsWith(m)) ? raw.slice(0, start).trimEnd() : raw
}
