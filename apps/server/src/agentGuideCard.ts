/**
 * 지침 제안 카드 (명세 126 2단계, 12/23): 에이전트는 지침 파일을 고치지 않고 guide_propose로 바꿀 글을 카드(ChatItem kind: guide)에 낸다.
 * 사용자가 「승인」을 눌러야 파일에 들어간다. 카드를 연 뒤 파일이 바뀌었으면 넣지 않는다(stale).
 * 앱에 든 지침(명세 157)은 그 글을 받는 대화만 제안하고, 승인하면 내 글이 된다. 앱의 원래 글은 그대로다.
 * 프로젝트 대화는 그 프로젝트의 지침만, 중앙 대화는 공통 규칙만, 이 앱을 고치는 대화는 앱 문서의 글만 제안한다(guideScope).
 * 이 파일은 카드의 글만 다룬다. 파일을 읽고 쓰는 것은 부르는 쪽이 GuideDoor로 준다(routes/agentGuideCard.ts).
 */
import crypto from 'node:crypto'
import { formsRulesEnd, LIBRARY_GUIDES, LIBRARY_RID, libraryGuideOf, MY_GUIDE_ASKS, myGuideFile, myGuideOfFile } from '@rw/core'
import { APP_RID, CENTRAL_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { COMMON_GUIDE, type GuideCard, type GuideCardAskBody, type GuideCardText } from '@rw/core/contract/agentGuideCard'
import { now, type Stored } from './agentChatsBase.js'
import { OPEN_CARDS_MAX } from './agentFeedbackCard.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type Edit = GuideCardText['edits'][number]

/** 지침 파일을 읽고 쓰는 길. rid = 그 대화의 프로젝트, 중앙이면 CENTRAL_RID(공통 규칙), 앱 고치기면 APP_RID(앱 문서) */
export interface GuideDoor {
  /** fresh = 아직 없는 결정 · 규칙이라 승인하면 새로 만든다 */
  read(rid: string, file: string): Promise<GuideNow>
  /** 카드를 열기 전에: 승인해도 넣을 수 없는 글이면 까닭을 던진다 (에이전트가 바로 안다) */
  check?(rid: string, file: string, body: string, baseHash: string): Promise<void>
  /** 카드에 담을 꼴로 고친다 (라이브러리의 첫 분류만) */
  shape?(rid: string, file: string, edits: Edit[]): Edit[]
  /** 그 글에 그대로 없는 안전 규칙의 줄 (앱에 든 지침만) */
  safety?(file: string, body: string): string[]
  /** 새 결정이 대신할 옛 결정. 결정이 아니거나 이미 대체됐으면 던진다 */
  replaced?(rid: string, file: string): Promise<NonNullable<GuideCardText['replaces']>>
  /** 그 사이 바뀌었으면 ConflictError. unpushed = 저장했지만 GitHub에는 올리지 못함 */
  write(rid: string, file: string, body: string, baseHash: string, replaces?: GuideCardText['replaces']): Promise<{ unpushed?: boolean }>
}
export interface GuideNow { body: string; hash: string; locked: boolean; fresh?: GuideCardText['fresh']; /** 되돌려 둔 내 글이 있다 */ over?: boolean }

const isCard = (it: ChatItem): it is GuideCard => it.kind === 'guide'
/** 답하지 않은 지침 제안 카드 (오래된 것부터) */
export const openGuideCards = (items: readonly ChatItem[]): GuideCard[] => items.filter((it): it is GuideCard => isCard(it) && !it.answer)

/** 이 대화가 그 지침을 제안해도 되는가: 중앙은 공통 규칙만, 프로젝트 대화는 제 프로젝트의 파일만, 앱 고치기는 이 앱의 앱 문서만 (other = 다른 앱을 고치는 대화) */
export function guideScope(rid: string, file: string, other = false): void {
  if (file.startsWith('app:')) {
    const mine = rid === CENTRAL_RID ? MY_GUIDE_ASKS.central : rid === LIBRARY_RID ? MY_GUIDE_ASKS.library : rid.startsWith('_') ? [] : MY_GUIDE_ASKS.project
    if (mine.some((id) => myGuideFile(id) === file)) return
    const list = mine.map(myGuideFile).join(', ')
    throw new WorkbenchError(403, mine.length ? t(`이 대화는 자기가 받는 앱 지침만 제안합니다: ${list}`, `This conversation proposes only the app guides it receives: ${list}`)
      : t('이 대화는 앱 지침을 제안하지 않습니다', 'This conversation does not propose the app guides'))
  }
  if (rid === LIBRARY_RID) {
    if (libraryGuideOf(file)) return
    const list = [...LIBRARY_GUIDES.map((g) => g.file), ...MY_GUIDE_ASKS.library.map(myGuideFile)].join(', ')
    throw new WorkbenchError(403, t(`라이브러리 대화는 이 글만 제안합니다: ${list}`, `A library conversation proposes only: ${list}`))
  }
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

/** 고침 하나가 바꾸는 줄 전체 (낱말만 바꿔도 줄로 보인다). 앞뒤로 같은 줄은 뺀다. put = 새 줄 자리에 다른 글(사용자가 고친 글)을 넣은 전체 글 */
function linesOf(body: string, at: number, e: Edit): { part: Edit; put: (text: string) => string } {
  const start = body.lastIndexOf('\n', at - 1) + 1
  const next = body.indexOf('\n', at + e.old.length), end = next < 0 ? body.length : next
  const old = body.slice(start, end).split('\n'), made = `${body.slice(start, at)}${e.new}${body.slice(at + e.old.length, end)}`.split('\n')
  const head: string[] = [], tail: string[] = []
  while (old.length && made.length && old[0] === made[0]) { head.push(old.shift()!); made.shift() }
  while (old.length && made.length && old[old.length - 1] === made[made.length - 1]) { tail.unshift(old.pop()!); made.pop() }
  return {
    part: { old: old.join('\n'), new: made.join('\n') },
    put: (text) => `${body.slice(0, start)}${[...head, ...(text ? text.split('\n') : []), ...tail].join('\n')}${body.slice(end)}`,
  }
}

const FORMS = myGuideFile('forms')
/** 더하는 글의 자리: 파일의 끝. 양식만 모든 양식의 규칙 뒤다. 양식의 끝은 대화가 처음부터 받지 않는 글이라, 거기 더하면 승인해도 답이 바뀌지 않는다 */
const addAt = (file: string, body: string): number => (file === FORMS ? formsRulesEnd(body) : body.length)

/**
 * 고침들을 차례로 넣은 글과, 화면에 보일 바뀐 줄. old가 비면 끝에 더한다(양식은 addAt). old는 꼭 한 번만 나와야 한다.
 * texts = 사용자가 카드에서 고친 글 (parts와 같은 차례): 그 줄의 새 글 대신 넣는다. 고치지 않은 줄은 제안 그대로다
 */
export function applyGuideEdits(raw: string, edits: readonly Edit[], texts?: readonly string[], file = ''): { body: string; parts: Edit[] } {
  let body = lf(raw)
  const parts: Edit[] = []
  /** 이번 줄(parts의 다음 자리)에 사용자가 고친 글. 제안과 같으면 undefined */
  const typed = (made: string): string | undefined => {
    const own = texts?.[parts.length]
    return own === undefined || lf(own) === made ? undefined : lf(own)
  }
  for (const [i, x] of edits.entries()) {
    const e = { old: lf(x.old), new: lf(x.new) }
    if (!e.old) {
      const made = e.new.replace(/^\n+|\s+$/g, '')
      if (!made) throw new WorkbenchError(400, t(`수정 ${i + 1}에 글이 없습니다`, `Edit ${i + 1} is empty`))
      const add = (typed(made) ?? made).replace(/^\n+|\s+$/g, '')
      const end = addAt(file, body), kept = body.slice(0, end).replace(/\s+$/, ''), rest = body.slice(end)
      if (add) body = `${kept}${kept ? '\n' : ''}${/^\n\n/.test(e.new) ? '\n' : ''}${add}\n${rest && `\n${rest}`}`
      parts.push({ old: '', new: made })
      continue
    }
    const at = body.indexOf(e.old)
    if (texts && (at < 0 || body.indexOf(e.old, at + 1) >= 0)) throw new WorkbenchError(400, t('고친 글 때문에 뒤의 수정을 넣을 자리를 찾지 못했습니다. 바꿀 점을 의견으로 보내 주세요', 'Your edit removed or repeated the text that a later change needs. Send what to change as a comment instead'))
    if (at < 0) throw new WorkbenchError(400, t(`수정 ${i + 1}의 옛 글이 파일에 없습니다. 파일을 다시 읽고 그대로 옮기세요`, `The old text of edit ${i + 1} is not in the file. Read the file again and copy it exactly`))
    if (body.indexOf(e.old, at + 1) >= 0) throw new WorkbenchError(400, t(`수정 ${i + 1}의 옛 글이 여러 번 나옵니다. 앞뒤 글을 더 넣으세요`, `The old text of edit ${i + 1} appears more than once. Include more of the text around it`))
    const { part, put } = linesOf(body, at, e), shown = !!(part.old || part.new), own = shown ? typed(part.new) : undefined
    if (shown) parts.push(part)
    body = own === undefined ? `${body.slice(0, at)}${e.new}${body.slice(at + e.old.length)}` : put(own)
  }
  if (texts && texts.length !== parts.length) throw new WorkbenchError(400, t('고친 글의 수가 카드와 다릅니다', 'The edited text does not match the card'))
  if (body === lf(raw)) throw new WorkbenchError(400, t('바뀌는 글이 없습니다', 'Nothing would change'))
  if (!body.trim()) throw new WorkbenchError(400, t('지침을 비울 수 없습니다', 'The guidance cannot be emptied'))
  return { body, parts }
}

/**
 * 카드를 연다 (파일은 그대로다). 같은 제안의 답하지 않은 카드가 있으면 그 카드를 돌려준다. 부르는 쪽이 저장한다.
 * 같은 글의 다른 제안이 기다리면 새 카드가 대신한다 (피드백 12/29 17:35). busy = 사용자가 승인해 넣는 중인 카드: 그대로 둔다
 */
export function openGuideCard(c: Stored, b: Pick<GuideCardAskBody, 'file' | 'edits' | 'why'>, doc: GuideNow, replaces?: GuideCardText['replaces'], safety: string[] = [], busy?: ReadonlySet<string>): { card: GuideCard; opened: boolean; replaced: boolean } {
  const { parts } = applyGuideEdits(doc.body, b.edits, undefined, b.file)
  const open = openGuideCards(c.items)
  const dup = open.find((x) => x.guide.file === b.file && x.guide.hash === doc.hash && JSON.stringify([x.guide.edits, x.guide.replaces]) === JSON.stringify([b.edits, replaces]))
  if (dup) return { card: dup, opened: false, replaced: false }
  const old = open.filter((x) => x.guide.file === b.file && !busy?.has(x.id)), left = open.length - old.length
  if (left >= OPEN_CARDS_MAX) throw new WorkbenchError(409, t(`사용자가 아직 답하지 않은 지침 제안 카드가 ${left}개 있습니다. 답을 기다리세요`, `${left} guidance cards still wait for the user's answer. Wait for the user; do not open more`))
  const why = b.why?.replace(/\s+/g, ' ').trim()
  const card: GuideCard = {
    kind: 'guide', at: now(), id: crypto.randomBytes(6).toString('hex'),
    guide: { file: b.file, hash: doc.hash, edits: b.edits, parts, ...(doc.locked && { locked: true }), ...(why && { why }), ...(doc.fresh && { fresh: doc.fresh }), ...(replaces && { replaces }), ...(safety.length > 0 && { safety }), ...(doc.over && { over: true }) },
  }
  // 에이전트는 guide_propose의 답으로 바로 안다 (told)
  for (const x of old) { x.answer = 'withdrawn'; x.answeredAt = now(); x.told = true }
  c.items.push(card)
  return { card, opened: true, replaced: old.length > 0 }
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
  said: 'the user did not decide yet and sent a comment instead; the file is unchanged and the card is closed. Answer the comment, and propose again when the text should change',
  withdrawn: 'your newer card for the same file replaced it; nothing was written',
} as const
const MADE_LIBRARY = 'the user approved it; the app created the file in the library'
const MADE = 'the user approved it; the app created the file with status: accepted'

/** 카드 하나의 답: 결과, 사용자가 고친 글(고친 줄만), 함께 보낸 의견 */
function resultOf(it: GuideCard, app: boolean): string {
  const g = it.guide, head = it.answer === 'applied' ? (myGuideOfFile(g.file) ? MINE_APPLIED : app ? APP_APPLIED : g.fresh === 'library' ? MADE_LIBRARY : g.fresh ? MADE : RESULT.applied) : RESULT[it.answer!]
  const own = it.answer === 'applied' ? it.texts?.flatMap((x, i) => lf(x) === g.parts[i]?.new ? [] : [x.trim() || '(removed)']) ?? [] : []
  return [
    `${head}${it.answer === 'applied' && g.replaces ? `. ${g.replaces.file} is now status: superseded` : ''}`,
    ...(own.length ? [`  The user edited your text on the card. The text that went in:\n${own.map((x) => x.replace(/^/gm, '  > ')).join('\n  ---\n')}`] : []),
    ...(it.note ? [`  The user's comment with this answer:\n${it.note.replace(/^/gm, '  > ')}`] : []),
  ].join('\n')
}

const MINE_APPLIED = 'the user approved it; new conversations receive this text. This conversation keeps the text it was opened with, so follow the approved change from now on'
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
    lines.push(`- guidance card ${it.id} (${it.guide.file}): ${resultOf(it, app)}`)
  }
  return lines.length ? `[Guidance cards (only the user answers them)]\n${lines.join('\n')}` : ''
}
