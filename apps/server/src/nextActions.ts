import type { AskQuestion } from '@rw/core/contract/agentChats'
import { questionsOf } from './agentQuestions.js'
import { marker, questionMarker, questionStart } from './actionDraft.js'

/** 카드로 그리지 못한 질문의 글. 형식이 틀려도 물은 말은 답에 남긴다: 전에는 말없이 사라져 대화가 답을 기다리는 줄 몰랐다 */
function askedText(raw: string): string {
  const asked = [...raw.slice(0, 12000).matchAll(/"(question|label)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].slice(0, 20).flatMap(([, kind, s]) => {
    try { const text: unknown = JSON.parse(`"${s}"`); return typeof text === 'string' && text.trim() ? [`${kind === 'label' ? '- ' : '\n'}${text.trim().replace(/\s+/g, ' ')}`] : [] } catch { return [] }
  }).join('\n').trim()
  return asked && `\n\n${asked}`
}

export function splitActions(raw: string, enabled: boolean): { text: string; nextActions?: string[]; questions?: AskQuestion[] } {
  const line = raw.trimEnd()
  const at = questionStart(line)
  if (at >= 0 && !line.slice(at).replace(/-->$/, '').includes('-->')) {
    const text = line.slice(0, at).trimEnd(), lost = () => ({ text: (text + askedText(line.slice(at))).trim() })
    try {
      if (!line.endsWith('-->') || line.length - at > 12000) return lost()
      const input = JSON.parse(line.slice(at + questionMarker.length, -3))
      const questions = questionsOf(input)
      if (!questions || questions.length > 3 || new Set(questions.map(q => q.question)).size !== questions.length) return lost()
      return { text, questions }
    } catch { return lost() }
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
