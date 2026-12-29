// 중앙 대화 새로 시작 (11/30 사용자 결정 「중앙 대화 새로 시작」): 넘길 요약 초안.
// 에이전트에게 묻지 않고 앱이 이미 가진 자료(하위 대화 · 의도 장부 · 내 차례 · 중앙의 마지막 글)로 모은다: 늘 같은 모양으로 바로 나오고, 사용자가 창에서 고친다
import { APP_RID, CENTRAL_RID, type CentralDecision, type CentralKid, type ChatItem } from '@rw/core/contract/agentChats'
import type { Stored } from './agentChats.js'
import { oneLine } from './agentCentralDigest.js'
import { t } from './i18n.js'

/** 초안에 싣는 결정 수 (의도 장부의 최근 것부터) */
const DECISIONS = 8
/** 하위 대화 보고 · 중앙의 마지막 글을 줄이는 길이 */
const LINE = 240

function stateName(k: CentralKid): string {
  if (k.wait) return k.wait === 'plan' ? t('계획 승인 기다림 (사용자)', 'waiting for the user\'s plan approval') : k.wait === 'mockup' ? t('시안 기다림 (사용자)', 'waiting for the user\'s mockup choice') : t('허락 기다림', 'waiting for permission')
  const names: Record<CentralKid['state'], string> = { running: t('작업 중', 'working'), waiting: t('사용자 대기', 'waiting for you'), queued: t('대기', 'queued'), idle: t('차례 끝남', 'turn ended'), stopped: t('멈춤', 'stopped'), error: t('오류', 'error') }
  return names[k.state]
}

const kidLine = (k: CentralKid): string => {
  const where = k.rid === APP_RID ? (k.app ? `app:${k.app}` : t('앱', 'app')) : k.rid
  const pr = k.pr ? ` · PR #${k.pr.number}${k.merged ? t(' 합침', ' merged') : ''}` : ''
  return `- ${k.id} · ${where} · 「${k.title}」 · ${stateName(k)}${pr}${k.report ? ` — ${oneLine(k.report, LINE)}` : ''}`
}

/** 대화에서 앞 내용을 요약한 횟수와 마지막 시각 (자동 · /compact 모두). 대화는 마지막 400줄만 두므로 잘린 앞줄의 것(cutCompacts)을 더한다 (12/28 피드백) */
export function compactions(c: { items: readonly ChatItem[]; cutCompacts?: number }): { count: number; last?: string } {
  const all = c.items.filter((i): i is Extract<ChatItem, { kind: 'compact' }> => i.kind === 'compact')
  return { count: (c.cutCompacts ?? 0) + all.length,...(all.length && { last: all.at(-1)!.at }) }
}

/** Feedback the user has to answer: one line each in the summary handed to a fresh Central */
export interface UserFeedback { key: string; target: string; text: string; at: string }

export interface FreshSource {
  /** 옛 중앙의 하위 대화 (보관한 것은 빼고 싣는다) */
  kids: CentralKid[]
  decisions: CentralDecision[]
  feedback: UserFeedback[]
  /** 메모리 자리를 기다리는 앱 고치기의 제목 */
  held: string[]
  /** 옛 중앙의 마지막 에이전트 글 */
  last?: string
  started: string
  compacted: number
}

/** 목록마다 보일 줄 수: 넘치면 「외 n개」 (요약이 보내기 한도 20000자를 넘지 않게, 11/30 검토) */
const MAX_LIST = 25
const capped = (lines: string[]): string[] => lines.length > MAX_LIST ? [...lines.slice(0, MAX_LIST), t(`- 외 ${lines.length - MAX_LIST}개`, `- and ${lines.length - MAX_LIST} more`)] : lines

/** 새 중앙의 첫 말이 될 요약 초안: 하위 대화 · 결정 · 내 차례 · 하던 일 */
export function freshDraft(s: FreshSource): string {
  const open = s.kids.filter((k) => !k.archived)
  const busy = open.filter((k) => k.state === 'running' || k.state === 'queued')
  const mine = open.filter((k) => k.state === 'waiting' || !!k.wait)
  const decisions = s.decisions.filter((d) => !d.superseded && !d.ended && d.ends === undefined).slice(-DECISIONS)
  const day = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}` }
  const none = t('- 없음', '- none')
  return [
    t(`이전 중앙 대화(${day(s.started)} 시작${s.compacted ? `, 요약 ${s.compacted}번` : ''})에서 이어 갑니다. 아래는 넘겨받을 것입니다. 하위 대화는 그대로 이 대화 아래로 옮겼습니다.`,
      `Continuing from the previous central conversation (started ${day(s.started)}${s.compacted ? `, summarized ${s.compacted} time${s.compacted > 1 ? 's' : ''}` : ''}). Below is what carries over. Its sub-conversations now belong to this conversation.`),
    '', t('## 하위 대화', '## Sub-conversations'), ...(open.length ? capped(open.map(kidLine)) : [none]),
    '', t('## 결정 (의도 장부의 최근 것)', '## Decisions (latest in the intent ledger)'), ...(decisions.length ? decisions.map((d) => `- ${d.date} 「${oneLine(d.words, LINE)}」`) : [none]),
    '', t('## 사용자가 답할 것', '## Waiting for the user'),
    ...(mine.length || s.feedback.length || s.held.length ? capped([
      ...mine.map((k) => `- 「${k.title}」 · ${stateName(k)}`),
      ...s.feedback.map((f) => t(`- 피드백 ${f.key}: ${oneLine(f.text, LINE)}`, `- Feedback ${f.key}: ${oneLine(f.text, LINE)}`)),
      ...s.held.map((h) => t(`- 자리를 기다리는 앱 고치기: 「${h}」`, `- App fix waiting for room: "${h}"`)),
    ]) : [none]),
    '', t('## 하던 일', '## Work in progress'), ...(busy.length ? capped(busy.map((k) => `- 「${k.title}」 · ${stateName(k)}`)) : []),
    ...(s.last ? [t(`- 중앙의 마지막 글: ${oneLine(s.last, LINE)}`, `- Central's last message: ${oneLine(s.last, LINE)}`)] : busy.length ? [] : [none]),
  ].join('\n')
}

/** 보관했지만 물러나지 않은 옛 중앙 (12/1 전에는 중앙을 보관할 수 있었다): 그 하위 대화는 딸린 중앙이 없어 끝나거나 기다려도 중앙을 깨우지 않았다 */
export const orphanCentrals = (chats: Iterable<Stored>): Stored[] => [...chats].filter((o) => o.rid === CENTRAL_RID && o.archived && !o.retired)

/**
 * 옛 중앙의 하위 대화와 자리를 기다리는 앱 고치기를 새 중앙(c)으로 옮기고 옛 중앙을 물러난 것으로 적는다.
 * 새로 시작(11/30)과 12/1 옛 중앙 옮기기가 함께 쓴다. save = 바꾼 대화 저장 (하위 대화 · 새 중앙), 옮긴 하위 대화는 moved에
 */
export function adoptKids(chats: Iterable<Stored>, old: Stored, c: Stored, save: (k: Stored) => void, moved: Stored[] = []): void {
  for (const k of chats) if (k.parent === old.id) { k.parent = c.id; moved.push(k); save(k) }
  if (old.held?.length) { c.held = [...(c.held ?? []), ...old.held]; old.held = undefined; save(c) }
  old.retired = c.id
}
