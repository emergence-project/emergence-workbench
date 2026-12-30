import type { AskQuestion } from '@rw/core/contract/agentChats'
import { questionsOf } from './agentQuestions.js'
import { CC_COMMAND } from './agentPrompts.js'

const questionMarker = '<!--rw-questions:'
const marker = '<!--rw-next:'

export function withActions(prompt: string, enabled: boolean, tour = false) {
  if (!enabled || CC_COMMAND.test(prompt.trim())) return prompt
  const goal = tour
    ? 'Offer short questions about distinct unvisited screens other than the one you are opening. Name the target explicitly. Omit when finished.'
    : 'Only if useful, offer concrete follow-up questions specific to your answer. Skip for exact-format requests or when nothing useful remains.'
  return '[Workbench UI, this turn only. ' + goal +
    ' End with a separate line ' + marker + '["question?"]--> containing 1-3 short plain questions in the user’s language and voice. No commands, links or authorizations. Never include this line on turns without this instruction.]\n\n' + prompt
}

// Only consume a standalone trailer, never an inline example in the answer.
function questionStart(raw: string) {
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

export function splitActions(raw: string, enabled: boolean): { text: string; nextActions?: string[]; questions?: AskQuestion[] } {
  const line = raw.trimEnd()
  const at = questionStart(line)
  if (at >= 0 && !line.slice(at).replace(/-->$/, '').includes('-->')) {
    const text = line.slice(0, at).trimEnd()
    try {
      if (!line.endsWith('-->') || line.length - at > 12000) return { text }
      const input = JSON.parse(line.slice(at + questionMarker.length, -3))
      const questions = questionsOf(input)
      if (!questions || questions.length > 3 || new Set(questions.map(q => q.question)).size !== questions.length) return { text }
      return { text, questions }
    } catch { return { text } }
  }
  const start = line.lastIndexOf('\n') + 1
  const tail = line.slice(start).trimStart()
  if (!tail.startsWith(marker)) return { text: raw }
  const text = line.slice(0, start).trimEnd()
  if (!text || !enabled || tail.length > 1200 || !tail.endsWith('-->')) return { text }
  try {
    const list: unknown = JSON.parse(tail.slice(marker.length, -3))
    if (!Array.isArray(list)) return { text }
    const valid = list.filter((q): q is string => typeof q === 'string' && q.length <= 100 &&
      q === q.trim() && !/^[/@!]|[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|https?:/iu.test(q) && /.[?？]$/u.test(q))
    const nextActions = [...new Set(valid)].slice(0, 3)
    return nextActions.length ? { text, nextActions } : { text }
  } catch { return { text } }
}
