/**
 * 지침 제안 카드 (명세 126 2단계, 12/23): 에이전트는 지침 파일을 고치지 않고 guide_propose로 바꿀 글을 카드(ChatItem kind: guide)에 낸다.
 * 사용자가 「승인」을 눌러야 파일에 들어간다. 카드를 연 뒤 파일이 바뀌었으면 넣지 않는다(stale).
 * 프로젝트 대화는 그 프로젝트의 지침만, 중앙 대화는 공통 규칙만, 이 앱을 고치는 대화는 앱 문서의 글만 제안한다(guideScope).
 * 이 파일은 카드의 글만 다룬다. 파일을 읽고 쓰는 것은 부르는 쪽이 GuideDoor로 준다(routes/agentGuideCard.ts).
 */
import crypto from 'node:crypto'
import { APP_RID, CENTRAL_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { COMMON_GUIDE, type GuideCard, type GuideCardAskBody, type GuideCardText } from '@rw/core/contract/agentGuideCard'
import { now, type Stored } from './agentChatsBase.js'
import { OPEN_CARDS_MAX } from './agentFeedbackCard.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type Edit = GuideCardText['edits'][number]

/** 지침 파일을 읽고 쓰는 길. rid = 그 대화의 프로젝트, 중앙이면 CENTRAL_RID(공통 규칙), 앱 고치기면 APP_RID(앱 문서) */
export interface GuideDoor {
  read(rid: string, file: string): Promise<{ body: string; hash: string; locked: boolean }>
  /** 카드를 열기 전에: 승인해도 넣을 수 없는 글이면 까닭을 던진다 (에이전트가 바로 안다) */
  check?(rid: string, file: string, body: string, baseHash: string): Promise<void>
  /** 그 사이 바뀌었으면 ConflictError. unpushed = 저장했지만 GitHub에는 올리지 못함 */
  write(rid: string, file: string, body: string, baseHash: string): Promise<{ unpushed?: boolean }>
}

const isCard = (it: ChatItem): it is GuideCard => it.kind === 'guide'
/** 답하지 않은 지침 제안 카드 (오래된 것부터) */
export const openGuideCards = (items: readonly ChatItem[]): GuideCard[] => items.filter((it): it is GuideCard => isCard(it) && !it.answer)

/** 이 대화가 그 지침을 제안해도 되는가: 중앙은 공통 규칙만, 프로젝트 대화는 제 프로젝트의 파일만, 앱 고치기는 이 앱의 앱 문서만 (other = 다른 앱을 고치는 대화) */
export function guideScope(rid: string, file: string, other = false): void {
  if (rid === APP_RID && !other) {
    if (file === COMMON_GUIDE) throw new WorkbenchError(403, t('앱 고치기 대화는 앱 문서의 글만 제안합니다. 공통 규칙은 중앙 대화가 제안합니다', 'An app conversation proposes only app documents. The central conversation proposes the common rules'))
    return
  }
  if (rid === CENTRAL_RID) {
    if (file !== COMMON_GUIDE) throw new WorkbenchError(403, t('중앙 대화는 공통 규칙만 제안합니다. 프로젝트의 지침은 그 프로젝트의 대화가 제안합니다', `The central conversation proposes only the common rules (file: "${COMMON_GUIDE}"). Guidance of a project is proposed by a conversation of that project`))
    return
  }
  if (rid.startsWith('_')) throw new WorkbenchError(403, t('이 대화는 지침을 제안하지 않습니다', 'This conversation does not propose guidance'))
  if (file === COMMON_GUIDE) throw new WorkbenchError(403, t('프로젝트 대화는 그 프로젝트의 지침만 제안합니다. 공통 규칙은 중앙 대화가 제안합니다', 'A project conversation proposes only guidance of its own project. The central conversation proposes the common rules'))
}

const lf = (s: string) => s.replace(/\r\n/g, '\n')

/** 고침 하나가 바꾸는 줄 전체 (낱말만 바꿔도 줄로 보인다). 앞뒤로 같은 줄은 뺀다 */
function linesOf(body: string, at: number, e: Edit): Edit {
  const start = body.lastIndexOf('\n', at - 1) + 1
  const next = body.indexOf('\n', at + e.old.length), end = next < 0 ? body.length : next
  const old = body.slice(start, end).split('\n'), made = `${body.slice(start, at)}${e.new}${body.slice(at + e.old.length, end)}`.split('\n')
  while (old.length && made.length && old[0] === made[0]) { old.shift(); made.shift() }
  while (old.length && made.length && old[old.length - 1] === made[made.length - 1]) { old.pop(); made.pop() }
  return { old: old.join('\n'), new: made.join('\n') }
}

/** 고침들을 차례로 넣은 글과, 화면에 보일 바뀐 줄. old가 비면 끝에 더한다. old는 꼭 한 번만 나와야 한다 */
export function applyGuideEdits(raw: string, edits: readonly Edit[]): { body: string; parts: Edit[] } {
  let body = lf(raw)
  const parts: Edit[] = []
  for (const [i, x] of edits.entries()) {
    const e = { old: lf(x.old), new: lf(x.new) }
    if (!e.old) {
      const add = e.new.replace(/^\n+|\s+$/g, '')
      if (!add) throw new WorkbenchError(400, t(`수정 ${i + 1}에 글이 없습니다`, `Edit ${i + 1} is empty`))
      const kept = body.replace(/\s+$/, '')
      body = `${kept}${kept ? '\n' : ''}${/^\n\n/.test(e.new) ? '\n' : ''}${add}\n`
      parts.push({ old: '', new: add })
      continue
    }
    const at = body.indexOf(e.old)
    if (at < 0) throw new WorkbenchError(400, t(`수정 ${i + 1}의 옛 글이 파일에 없습니다. 파일을 다시 읽고 그대로 옮기세요`, `The old text of edit ${i + 1} is not in the file. Read the file again and copy it exactly`))
    if (body.indexOf(e.old, at + 1) >= 0) throw new WorkbenchError(400, t(`수정 ${i + 1}의 옛 글이 여러 번 나옵니다. 앞뒤 글을 더 넣으세요`, `The old text of edit ${i + 1} appears more than once. Include more of the text around it`))
    const part = linesOf(body, at, e)
    if (part.old || part.new) parts.push(part)
    body = `${body.slice(0, at)}${e.new}${body.slice(at + e.old.length)}`
  }
  if (body === lf(raw)) throw new WorkbenchError(400, t('바뀌는 글이 없습니다', 'Nothing would change'))
  if (!body.trim()) throw new WorkbenchError(400, t('지침을 비울 수 없습니다', 'The guidance cannot be emptied'))
  return { body, parts }
}

/** 카드를 연다 (파일은 그대로다). 같은 제안의 답하지 않은 카드가 있으면 그 카드를 돌려준다. 부르는 쪽이 저장한다 */
export function openGuideCard(c: Stored, b: Pick<GuideCardAskBody, 'file' | 'edits' | 'why'>, doc: { body: string; hash: string; locked: boolean }): { card: GuideCard; opened: boolean } {
  const { parts } = applyGuideEdits(doc.body, b.edits)
  const open = openGuideCards(c.items)
  const dup = open.find((x) => x.guide.file === b.file && x.guide.hash === doc.hash && JSON.stringify(x.guide.edits) === JSON.stringify(b.edits))
  if (dup) return { card: dup, opened: false }
  if (open.length >= OPEN_CARDS_MAX) throw new WorkbenchError(409, t(`사용자가 아직 답하지 않은 지침 제안 카드가 ${open.length}개 있습니다. 답을 기다리세요`, `${open.length} guidance cards still wait for the user's answer. Wait for the user; do not open more`))
  const why = b.why?.replace(/\s+/g, ' ').trim()
  const card: GuideCard = {
    kind: 'guide', at: now(), id: crypto.randomBytes(6).toString('hex'),
    guide: { file: b.file, hash: doc.hash, edits: b.edits, parts, ...(doc.locked && { locked: true }), ...(why && { why }) },
  }
  c.items.push(card)
  return { card, opened: true }
}

/** 답할 카드를 찾는다. 이미 답했거나 없으면 409 */
export function guideCardOf(c: Stored, id: string): GuideCard {
  const card = c.items.find((it): it is GuideCard => isCard(it) && it.id === id)
  if (!card || card.answer) throw new WorkbenchError(409, t('이미 답했거나 없는 지침 제안 카드입니다', 'This guidance card was already answered or does not exist'))
  return card
}

const RESULT = {
  applied: 'the user approved it; the app wrote it to the file',
  rejected: 'the user rejected it; the file is unchanged. Do not propose it again unless the user asks',
  stale: 'the user approved it, but the file had changed since the proposal, so nothing was written. Read the file again and propose again if it is still needed',
} as const

/** 앱 문서는 파일에 바로 쓰지 않는다: 앱이 PR을 열거나, 그 글을 고치고 있는 대화에 전한다 (appDocsWrite.ts put) */
const APP_APPLIED = 'the user approved it; the app puts it on main through its own pull request, or sends it to the conversation that is already changing this doc. Do not write it yourself unless the app sends it to you'

/** 에이전트에게 알리는 카드 소식: 답이 난 카드는 한 번(card.told), waiting이면 기다리는 카드도. 알린 카드에는 표시를 남기니 부르는 쪽이 저장한다. app = 앱 고치기 대화 */
export function guideCardNote(items: readonly ChatItem[], { waiting = false, app = false } = {}): string {
  const lines: string[] = []
  for (const it of items) {
    if (!isCard(it)) continue
    if (!it.answer) { if (waiting) lines.push(`- guidance card ${it.id} (${it.guide.file}): the user has not answered yet; the file is unchanged`); continue }
    if (it.told) continue
    it.told = true
    lines.push(`- guidance card ${it.id} (${it.guide.file}): ${app && it.answer === 'applied' ? APP_APPLIED : RESULT[it.answer]}`)
  }
  return lines.length ? `[Guidance cards (only the user answers them)]\n${lines.join('\n')}` : ''
}
