/**
 * 지침 제안 카드를 같은 글의 새 카드가 대신할 때 (피드백 12/29 17:35, 서버 agentGuideCard.ts openGuideCard):
 * 사용자가 옛 카드에서 고치던 글과 적던 의견을 새 카드로 옮긴다. 제안한 새 글이 그대로인 줄은 입력란에 잇고,
 * 달라졌거나 없어진 줄에서 고치던 글은 의견 칸에 둔다: 입력란에 넣으면 바뀐 제안이 가려진 채 승인될 수 있다.
 */
import type { ChatItem } from './api'
import { t } from './i18n'
import { forgetKept, keep, keptOf } from './keptEdit'

type GuideItem = Extract<ChatItem, { kind: 'guide' }>
type Part = GuideItem['guide']['parts'][number]

/** 이 카드가 대신한 옛 카드들, 오래된 것부터. 사용자가 답한 카드에서 끊는다 */
export function guideCardsBefore(items: readonly ChatItem[], it: GuideItem): GuideItem[] {
  const before: GuideItem[] = []
  for (let i = items.findIndex((x) => x.kind === 'guide' && x.id === it.id) - 1; i >= 0; i--) {
    const x = items[i]!
    if (x.kind !== 'guide' || x.guide.file !== it.guide.file) continue
    if (x.answer !== 'withdrawn') break
    before.unshift(x)
  }
  return before
}

/** 옛 카드에 남은 글을 새 카드로 옮기고 옛 카드의 것은 지운다. 남은 글이 없으면 아무것도 하지 않는다. parts = 새 카드에 보이는 줄 */
export function carryGuideDrafts(before: readonly { scope: string; parts: readonly Part[] }[], scope: string, parts: readonly Part[]): void {
  const made = parts.map((p) => p.new), mine = keptOf<string[] | null>(scope, 'texts') ?? [...made]
  const said: string[] = []
  let edited = false, moved = false
  for (const old of before) {
    const opinion = keptOf<string>(old.scope, 'opinion'), texts = keptOf<string[] | null>(old.scope, 'texts')
    if (opinion === undefined && texts === undefined) continue
    moved = true
    if (opinion?.trim()) said.push(opinion.trim())
    for (const [i, p] of old.parts.entries()) {
      const own = texts?.[i]
      if (own === undefined || own === p.new) continue
      const at = parts.findIndex((x, n) => x.new === p.new && mine[n] === x.new)
      if (at >= 0) { mine[at] = own; edited = true } else said.push(`${t('앞 카드에서 고치던 글:', 'Text I was editing on the earlier card:')}\n${own.trim() ? own : t(`(뺌) ${p.new}`, `(removed) ${p.new}`)}`)
    }
    forgetKept(old.scope)
  }
  if (!moved) return
  if (edited) keep<string[] | null>(scope, 'texts', null, mine)
  const now = keptOf<string>(scope, 'opinion')
  if (said.length) keep(scope, 'opinion', '', [...(now?.trim() ? [now] : []), ...said].join('\n\n'))
}
