/**
 * 보고 없이 끝난 하위 대화 (11/30 사용자 피드백: 하위 대화가 보고 없이 끝나면 중앙은 마지막 줄만 본다. agentCentral.ts의 touch가 부른다).
 * 중앙이 연 하위 대화가 쉬며(기다림 · 멈춤 · 오류가 아니라) 차례를 끝냈는데 「## 보고」 절이 없으면, 앱이 그 대화에 보고를 한 번 다시 부탁한다.
 * - 부탁은 사용자 말풍선이 아니라 흐린 앱 줄(사용자 말의 auto, 부탁 표시 nudge)로 보이고, 중앙이 저절로 보내는 횟수(AUTO_SEND_MAX)에 들지 않는다.
 * - 부탁한 차례가 끝날 때 중앙을 깨운다: 한 일에 중앙이 두 번 깨지 않는다 (일하는 동안 깨우기는 그 대화를 건너뛴다, agentCentralWake.ts).
 * - 한 차례에 한 번: 부탁한 차례(마지막 사용자 말이 부탁)는 다시 부탁하지 않는다. 그래도 보고가 없으면 kidOf가 noReport(작업 현황의 「보고 없음」)를 붙인다.
 */
import type { ChatMessageBody } from '@rw/core/contract/agentChats'
import { LIVE, type Stored } from './agentChatsBase.js'
import { kidReport, nudgedLast } from './agentCentralDigest.js'
import { REPORT_NUDGE } from './agentPrompts.js'
import { t } from './i18n.js'

/**
 * 보고를 다시 부탁할 하위 대화: 보관하지 않았고, 이번 차례에 보고 절이 없고, 이번 차례가 이미 부탁한 차례가 아니고,
 * 사용자가 답할 시안 · 계획 카드가 열려 있지 않음 (11/30: 카드를 남기고 끝난 차례는 일이 끝난 것이 아니다)
 */
export const wantsReport = (c: Stored) => !c.archived && !kidReport(c.items) && !nudgedLast(c.items)
  && !c.items.some((it) => it.kind === 'ask' && !it.answer && (!!it.mockup || it.plan !== undefined))

export interface KidTurnEnd {
  /** 중앙을 깨우는 「차례 끝남」을 적는다 */
  note(): void
  /** 이 대화에 보낸다 (보일 글, 에이전트에게 줄 글) */
  send(m: ChatMessageBody, prompt: string): void
  /** 바꾼 대화를 저장하고 화면에 알린다 */
  save(): void
  /** 아직 보낼 수 있는가 (앱이 꺼지는 중이 아니고 같은 대화가 남아 있음) */
  open(): boolean
  /** 에이전트에게 넘겼지만 아직 읽지 않은 지시가 있는가 (그 지시의 차례가 먼저다) */
  unread(): boolean
}

/** 중앙의 하위 대화가 차례를 끝냈다: 쉬며 끝났고 보고가 없으면 끝내는 길 밖에서(차례를 마무리한 뒤) 한 번 부탁하고, 아니면 바로 깨운다 */
export function kidTurnEnded(c: Stored, o: KidTurnEnd): void {
  // 줄 선 지시가 있으면 그 차례가 먼저다 (부탁이 그 지시와 한 글로 섞이지 않게): 그 차례도 보고 없이 끝나면 그때 부탁한다
  if (c.state !== 'idle' || c.pending?.length || o.unread() || !wantsReport(c)) return o.note()
  // 부탁하지 못했을 때 일하는 중이면 그 차례가 끝날 때 다시 온다
  queueMicrotask(() => { if (!askReport(c, o) && !LIVE.has(c.state)) o.note() })
}

/** 보고를 한 번 부탁한다. 그사이 바뀌었거나 보내지 못하면 false */
function askReport(c: Stored, o: KidTurnEnd): boolean {
  if (!o.open() || c.state !== 'idle' || c.pending?.length || o.unread() || !wantsReport(c)) return false
  try { o.send({ text: t('보고가 없어 앱이 한 번 다시 부탁했어요', 'No report, so the app asked once more') }, REPORT_NUDGE) } catch { return false }
  const u = [...c.items].reverse().find((it) => it.kind === 'user')
  if (u?.kind === 'user') { u.auto = true; u.nudge = true; o.save() }
  return true
}
