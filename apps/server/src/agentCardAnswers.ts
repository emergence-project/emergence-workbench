/**
 * 멈춘 차례에서 사용자가 카드에 한 답 (12/28 피드백): 시안 · 질문 · 계획 카드의 답은 도구의 답으로 가서 사용자 말(user 줄)로 남지 않는다.
 * 그래서 이어 가는 말이 마지막 지시만 붙이면 그 뒤의 승인이 빠지고, 이미 끝난 옛 지시가 가장 새 말로 읽힌다 (agentChatsResume.ts againPrompt)
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import { t } from './i18n.js'

type Ask = Extract<ChatItem, { kind: 'ask' }>

/** 이어 가는 말에 싣는 답의 수 */
const MAX = 5

function line(it: Ask): string {
  const said = it.note ? t(` · 한 말: ${it.note}`, ` · said: ${it.note}`) : ''
  if (it.mockup) {
    const option = it.choice === undefined ? undefined : it.mockup.options[it.choice]
    const what = it.answer === 'deny' ? t('바꿔서 다시', 'change it') : option ? t(`${option}로 진행`, `go with ${option}`) : t('진행', 'go ahead')
    return t(`시안 카드(${it.mockup.files.join(', ')}): ${what}`, `Mockup card (${it.mockup.files.join(', ')}): ${what}`) + said
  }
  if (it.questions) {
    const picked = Object.entries(it.picked ?? {}).map(([q, a]) => `${q} → ${a}`).join(' / ')
    return t(`질문 카드: ${picked || '답하지 않음'}`, `Question card: ${picked || 'no answer'}`) + said
  }
  return t(`계획 카드: ${it.answer === 'deny' ? '승인하지 않음' : '승인'}`, `Plan card: ${it.answer === 'deny' ? 'not approved' : 'approved'}`) + said
}

/**
 * 마지막 지시(after) 뒤에 사용자가 답한 시안 · 질문 · 계획 카드, 답한 차례대로. 시안 카드는 가장 나중 답만 (앞의 답은 새 카드가 대신했다).
 * 뺀 것: 답 없이 닫힌 카드, 허락 카드(명령 하나의 허락이라 지시가 아니다), 아직 가지 않은 시안의 답(새 차례가 따로 붙인다, takeMockupAnswers)
 */
export function cardAnswersAfter(items: readonly ChatItem[], after: ChatItem | undefined): string[] {
  const from = after ? items.indexOf(after) : -1
  const when = (it: Ask) => it.answeredAt ?? it.at
  const got = items.filter((it, i): it is Ask => it.kind === 'ask' && !!it.answer && !it.expired && it.by !== 'central'
    && (it.mockup ? !!it.delivered : !!it.questions || it.plan !== undefined)
    && (i > from || (!!after && when(it) > after.at)))
    .sort((a, b) => when(a).localeCompare(when(b)))
  const mockup = got.filter((it) => it.mockup).at(-1)
  return got.filter((it) => !it.mockup || it === mockup).slice(-MAX).map(line)
}
