import type { AskQuestion } from '@rw/core/contract/agentChats'
import { questionsOf } from './agentQuestions.js'
import { marker, questionMarker, questionStart } from './actionDraft.js'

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
