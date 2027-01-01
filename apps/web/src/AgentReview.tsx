// 한 에이전트가 쓰고 다른 에이전트가 검토 (11/9 사용자 결정, 시안 https://claude.ai/artifact/3rzyEjiuLgnmBvmWLJoER8 1절)
// 사이드바 「검토」 칸 · 입력란 /codex: 읽기만 하는 에이전트가 고친 곳 · 요청 · 마지막 답을 읽고 카드를 붙인다.
// 11/23 사용자 결정 "여러 에이전트에게 동시 검토, 호출한 에이전트 각각이 독립 검토": 고른 검토자(Codex · Gemini) 각각이 같은 글을 따로 읽고 카드를 하나씩 붙인다.
// 카드의 「Claude에게 넘기기」는 검토 글을 입력란에 넣는다(보내기 전에 고칠 수 있다). 에이전트끼리 저절로 주고받지 않는다
// 12/1 사용자 결정 「받을 대화 고르기 ▾」: 넘기기 옆 ▾로 검토 글을 받을 대화를 고른다 (처음 값 이 대화, 없으면 같은 프로젝트의 대화, 없으면 중앙)
// 12/29 명세 168: 어느 에이전트의 대화에서나 검토하고, 일한 에이전트를 뺀 Claude · Codex · Gemini · 더한 에이전트가 검토자다. Claude는 도구 없이 받은 글만 읽는다
// 12/8 사용자 결정 (#924): ▾에서 대화를 고르면 바로 그 대화에 넘긴다 (넘긴 뒤 그 대화를 여는 것은 그대로)
import { reviewCounts, reviewLines } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { agentChatsApi, api, CENTRAL_RID, type Chat, type ChatItem, type ChatRow, type Reviewer } from './api'
import { agentName, AgentChip, useAgentKinds } from './AgentPick'
import { agentOf, isClaude, isCustomAgent } from './agentKind'
import { AgentLogo } from './agentLogos'
import { Icon } from './icons'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { t } from './i18n'
import { qk } from './queries'
import type { RowChat } from './rowChat'
import { store, strings } from './store'
import { CardAct, CardActions, CardLabel, cardClass } from './parts/Card'
import { AgentTag, agentFace } from './parts/NameTag'
import { fillDraft } from './ChatComposer'
import { go } from './router'
import { Button } from './parts/Button'

type Review = Extract<ChatItem, { kind: 'review' }>
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const isReviewer = (a: string): a is Reviewer => a === 'claude-code' || a === 'codex' || a === 'gemini' || isCustomAgent(a)
const PICK_KEY = 'rw-review-by'

/** 대화가 도는 컴퓨터(here = 이 컴퓨터, 아니면 서버)에 깔리고 로그인한 검토자: Claude · Codex · Gemini · 더한 에이전트 (API 키 없는 Gemini CLI는 빼고, 12/30). worker = 그 대화에서 일한 에이전트(빼고 보인다) */
export function useReviewers(worker?: string, here = false): Reviewer[] {
  const kinds = useAgentKinds(here)
  return (kinds ?? []).filter((k) => k.installed && k.login !== false && !k.existingOnly && (!worker || k.id !== agentOf(worker))).map((k) => k.id)
}

/** 오른쪽 레일에 「검토」를 둘 대화인가: 다른 컴퓨터의 대화가 아니고 맡길 검토자가 있다. 대화나 에이전트 목록을 받는 동안에는 둔다 (대화를 옮길 때 단추가 깜박이지 않게) */
export function useCanReview(chat: Pick<Chat, 'agent' | 'local' | 'machine'> | undefined): boolean {
  const loading = !useAgentKinds(!!chat?.local), some = useReviewers(chat?.agent, !!chat?.local).length > 0
  return !chat?.machine && (loading || some)
}

/** 체크된 검토자. 사용자가 모두 풀었으면(saved가 빔) 없음(12/31), 기억한 검토자를 이 대화에서 쓸 수 없으면 쓸 수 있는 첫 검토자 */
export function pickedReviewers(saved: readonly Reviewer[], avail: readonly Reviewer[]): Reviewer[] {
  const on = saved.filter((a) => avail.includes(a))
  return on.length || !saved.length ? on : avail.slice(0, 1)
}

/** 검토를 맡길 에이전트 고르기 (이 브라우저에 기억, 모두 푼 것도) */
function usePick(avail: Reviewer[]) {
  const [saved, setSaved] = useState<Reviewer[]>(() => store.get<Reviewer[]>(PICK_KEY, ['codex'], (v) => strings(v)?.filter(isReviewer)))
  const pick = pickedReviewers(saved, avail)
  const toggle = (a: Reviewer) => { const next = pick.includes(a) ? pick.filter((x) => x !== a) : [...pick, a]; setSaved(next); store.set(PICK_KEY, next) }
  return { pick, toggle }
}

/** 고른 검토자가 없어 「검토하기」가 잠긴 까닭 */
const noPickTip = (pick: readonly Reviewer[]) => (pick.length ? undefined : t('검토자를 고르면 누를 수 있습니다', 'Pick a reviewer first'))

const pendingOf = (chat: Pick<Chat, 'items'>) => new Set(chat.items.filter((i): i is Review => i.kind === 'review' && i.text === undefined && !i.error).map((i) => i.by))

/** 입력란의 /codex: 검토를 부른다 (노트 검토 /검토와 다름) */
export const isReviewCommand = (text: string) => /^\/codex\s*$/i.test(text.trim())

export { reviewLines }

/** 「Claude에게 넘기기」로 입력란에 넣는 글 */
export const passText = (text: string, by = 'Codex') => t(`${by}가 검토했습니다. 맞는 것은 고치고, 아니면 왜 아닌지 알려 줘.\n\n${text}`, `${by} reviewed the work. Fix what is right, and tell me why for anything you disagree with.\n\n${text}`)

/** 검토 글을 받을 수 있는 대화 하나. def = 처음 값 */
export interface PassTarget { id: string; rid: string; title: string; agent: string; def: boolean }
type PassRow = Pick<ChatRow, 'id' | 'rid' | 'title' | 'agent' | 'updated'> & Partial<Pick<ChatRow, 'archived' | 'machine' | 'local'>>
/**
 * 받을 대화 목록 (12/1 「받을 대화 고르기」): 이 대화(self, 입력란이 있을 때) → 같은 프로젝트의 열린 대화 → 다른 프로젝트의 열린 대화(최근 것 먼저, 모두 max개까지) → 중앙.
 * 열린 대화 = 보관하지 않았고 이 컴퓨터에서 이어 쓸 수 있는 프로젝트 대화 (앱 고치기 · 토론 · 지식 대화는 넣지 않는다: isProject).
 * 처음 값: 이 대화, 없으면 같은 프로젝트의 가장 최근 대화, 없으면 중앙
 */
export function passTargets(rows: readonly PassRow[], self: Omit<PassRow, 'updated'>, canSelf: boolean, isProject: (rid: string) => boolean, max = 8): PassTarget[] {
  const open = rows.filter((c) => c.id !== self.id && !c.archived && !c.machine).sort((a, b) => b.updated.localeCompare(a.updated))
  const central = open.find((c) => c.rid === CENTRAL_RID && !c.local)
  const chats = open.filter((c) => isProject(c.rid))
  const same = chats.filter((c) => c.rid === self.rid)
  const list = [...(canSelf ? [self] : []), ...same, ...chats.filter((c) => c.rid !== self.rid)].slice(0, max)
  const def = canSelf || same.length ? list[0] : central ?? list[0]
  return [...list, ...(central ? [central] : [])].map((c) => ({ id: c.id, rid: c.rid, title: c.title, agent: c.agent, def: c === def }))
}
const short = (s: string, n = 28) => ([...s].length > n ? `${[...s].slice(0, n).join('')}…` : s)

/** 고른 검토자 각각에게 검토를 맡긴다 (이미 읽는 중인 검토자는 서버가 건너뛴다) */
function useRun(chat: Pick<Chat, 'id'>, onError: (m: string) => void) {
  const client = useQueryClient()
  const [going, setGoing] = useState(false)
  const run = async (by: Reviewer[]) => {
    setGoing(true)
    try { client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.review(chat.id, by)) } catch (e) { onError(msg(e)) } finally { setGoing(false) }
  }
  return { going, run }
}

/**
 * 대화 머리의 검토 (사이드바가 없는 패널 · 탭 대화. 11/30 화면 결정 2b A): 에이전트 화면 머리줄의 검토 칸과 같은 돋보기 아이콘.
 * 누르면 작은 메뉴: 검토자 체크(검토 칸과 같은 고르기, 모두 풀 수 있고 그러면 「검토하기」가 잠김 12/31) · 「검토하기」 · 「지난 검토 n」(대화의 마지막 검토 카드로)
 */
export function ReviewButton({ chat, onError }: { chat: Chat; onError(m: string): void }) {
  const avail = useReviewers(agentOf(chat.agent), !!chat.local)
  const { pick, toggle } = usePick(avail)
  const { going, run } = useRun(chat, onError)
  const box = useRef<HTMLSpanElement>(null)
  if (!avail.length) return null
  const pending = pendingOf(chat)
  const past = chat.items.filter((i) => i.kind === 'review').length
  // 지난 검토는 대화 줄에 카드로 있다: 이 대화 칸에서 마지막 카드로 내린다
  const toLast = () => { const cards = box.current?.closest('.ac-chat')?.querySelectorAll('[data-ui="검토 카드"]'); cards?.[cards.length - 1]?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
  const items: MoreItem[] = [
    ...avail.map((a): MoreItem => ({ label: agentName(a), lead: <AgentLogo agent={a} />, checked: pick.includes(a), note: pending.has(a) ? t('읽는 중…', 'reading…') : undefined, ui: '검토자 고르기', onClick: () => toggle(a) })),
    { label: t('검토하기', 'Review'), divider: true, disabled: going || !pick.length || pick.every((a) => pending.has(a)), tip: noPickTip(pick), ui: '검토하기', onClick: () => void run(pick) },
    { label: t('지난 검토', 'Past reviews'), note: String(past), disabled: !past, ui: '지난 검토 보기', onClick: toLast },
  ]
  return <span ref={box} className="ac-review-menu"><MoreMenu items={items} icon={Icon.inspect} small ui="검토 버튼" tip={t('검토 (다른 에이전트가 각자 읽기만 하며 검토 · 지난 검토)', 'Review (other agents each review read-only; past reviews)')} /></span>
}

/** 사이드바의 「검토」 칸 (11/23 안 B): 검토자 고르기 · 「검토하기」와 지난 검토(최근 것 먼저). 카드 자체는 대화 줄에 그대로 있다 */
export function ReviewPane({ chat, onError }: { chat: Chat; onError(m: string): void }) {
  const reviews = chat.items.filter((i): i is Review => i.kind === 'review').reverse()
  const avail = useReviewers(agentOf(chat.agent), !!chat.local)
  const { pick, toggle } = usePick(avail)
  const { going, run } = useRun(chat, onError)
  const pending = pendingOf(chat)
  return (
    <section data-ui="검토 칸">
      {/* 「검토」 이름은 오른쪽 칸 머리줄이 적는다 (11/29). 검토하기는 검토자 고르기 줄 끝에 */}
      {avail.length > 0 && <div className="ac-review-pick" data-ui="검토자 고르기" role="group" aria-label={t('검토자', 'Reviewers')}>
        {avail.map((a) => (
          <label key={a} className="ac-review-who"><input type="checkbox" checked={pick.includes(a)} onChange={() => toggle(a)} /><AgentChip agent={a} />{pending.has(a) && <span className="muted">{t('읽는 중…', 'reading…')}</span>}</label>
        ))}
        <Button sm className="ac-review-go tip-end" data-ui="검토하기" data-tip={noPickTip(pick)} disabled={going || !pick.length || pick.every((a) => pending.has(a))} onClick={() => void run(pick)}>{t('검토하기', 'Review')}</Button>
      </div>}
      <span className="muted ac-hint">{t('고른 에이전트 각각이 읽기만 하면서 고친 곳 · 요청 · 마지막 답을 따로 읽습니다. 서로의 검토는 보지 않고, 결과 카드는 대화에도 하나씩 붙습니다. Claude는 파일을 열지 않고 받은 글만 읽습니다', 'Each chosen agent reads the changes, the request and the latest answer on its own, without editing or seeing the others. Claude reads only that text and opens no files. Each result card also goes into the conversation')}</span>
      {!reviews.length && <span className="muted ac-hint">{t('아직 검토가 없습니다', 'No reviews yet')}</span>}
      {reviews.map((it) => {
        const lines = it.text ? reviewLines(it.text) : []
        const { fix, look, odd } = reviewCounts(it.text ?? '')
        return (
          <details key={`${it.at}-${it.by}`} className="ac-review-past" data-ui="지난 검토">
            <summary><AgentChip agent={it.by} /> <span className="muted">{new Date(it.at).toLocaleString()}</span> · {it.text === undefined && !it.error ? t('읽는 중…', 'Reading…') : it.error ? t('오류', 'Error') : fix || look ? t(`고칠 것 ${fix} · 볼 것 ${look}`, `${fix} to fix · ${look} to check`) : odd ? t('수를 세지 못함', 'Findings not counted') : t('고칠 것 없음', 'Nothing to fix')}</summary>
            {it.error ? <div className="error-text">! {it.error}</div> : <ol className="ac-review-list">{lines.map((l, i) => (
              <li key={i} className={l.level}>{l.level === 'fix' && <span className="ac-review-lv fix">{t('고칠 것', 'Fix')}</span>}{l.level === 'look' && <span className="ac-review-lv">{t('볼 것', 'Check')}</span>}{l.text}</li>
            ))}</ol>}
          </details>
        )
      })}
    </section>
  )
}

/**
 * 대화 안의 검토 카드 (12/1 「카드 통일」 가-2a, Card.tsx의 카드 틀): 테두리는 검토한 에이전트 색(data-agent).
 * 상단줄 [로고 + 이름][검토][덧붙임: 고친 n곳 · 요청] … [넘기기 아이콘][⋯(다시 검토)], 본문줄 고칠 것 / 볼 것, 하단줄 걸린 시간 · 안내 글.
 * 넘기기는 검토 글을 받을 대화의 입력란에 넣는다: 아이콘은 처음 값(이 대화, 누르면 지금처럼 이 입력란에)에 넘기고, 옆 ▾ 「받을 대화 고르기」에서 대화를 고르면 고르자마자 그 대화에 넘긴다 (12/8).
 * 다른 대화면 그 대화의 보내지 않은 글 뒤에 붙이고 그 대화를 연다 (보내지는 않는다. 고른 것은 저장하지 않음)
 */
/** last = 그 검토자의 마지막 카드 */
export function ReviewCard({ chat, it, last, onPass, onError }: { chat: RowChat; it: Review; last: boolean; onPass?(text: string): void; onError(m: string): void }) {
  const { run } = useRun(chat, onError)
  const pending = it.text === undefined && !it.error
  const name = agentName(it.by)
  // 검토자마다 마지막 카드에만 넘기기 · 다시 검토 (여럿이 동시에 검토하면 카드가 검토자마다 하나씩)
  const lines = it.text ? reviewLines(it.text) : []
  const text = it.text
  const passable = !pending && last && !!text && !lines.every((l) => l.level === 'none')
  // 받을 대화 (12/1): 대화 목록 · 프로젝트 이름은 넘길 수 있는 카드에서만 받는다 (다른 화면이 받아 둔 것을 함께 쓴다)
  const rows = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: passable }).data?.chats
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches(), enabled: passable }).data?.researches
  const targets = passable ? passTargets(rows ?? [], chat, !!onPass, (rid) => !!projects?.some((p) => p.id === rid)) : []
  const to = targets.find((x) => x.def)
  const pass = passable && !!to
  const here = to?.id === chat.id
  const place = (x: PassTarget) => (x.rid === CENTRAL_RID ? t('중앙', 'Central') : short(projects?.find((p) => p.id === x.rid)?.title ?? x.rid, 20))
  // 이름은 다른 곳의 에이전트 이름과 같게 (Claude · Codex · Gemini)
  const who = (agent: string) => { const f = agentFace(agent); return f.kind ? agentName(f.kind) : f.name }
  const toName = to ? who(to.agent) : ''
  const hand = (x = to) => {
    if (!x || !text) return
    if (x.id === chat.id && onPass) return onPass(passText(text, name))
    fillDraft(x.id, passText(text, name))
    go({ page: 'agent', id: x.id })
  }
  const by = it.by, textOnly = isClaude(by) || it.textOnly
  const again = !pending && last && isReviewer(by) && by !== agentOf(chat.agent)
  const read = [it.edits && t(`고친 ${it.edits}곳`, `${it.edits} change${it.edits > 1 ? 's' : ''}`), it.reports && t(`하위 대화의 보고 ${it.reports}`, `${it.reports} sub-conversation report${it.reports > 1 ? 's' : ''}`), t('요청', 'request')].filter(Boolean).join(' · ')
  const saw = t(`${read} · 마지막 답을 봄`, `${read} · latest answer`)
  return (
    <li className={cardClass({ className: `ac-review ${it.by}` })} data-agent={it.by} data-ui="검토 카드" title={new Date(it.at).toLocaleString()}>
      <div className="kcard-top">
        <AgentTag by={it.by} />
        <CardLabel>{t('검토', 'Review')}</CardLabel>
        <span className="kcard-m" title={saw}>{read}{it.auto && t(' · 자동', ' · automatic')}</span>
        {(pass || again) && <CardActions>
          {pass && to && <CardAct icon={Icon.send} label={t(`${toName}에게 넘기기`, `Pass to ${toName}`)} data-ui="Claude에게 넘기기" onClick={() => hand()}
            tip={here ? t(`${toName}에게 넘기기: 검토 글을 입력란에 넣습니다`, `Pass to ${toName}: puts the review into the input`) : t(`${toName}에게 넘기기: 검토 글을 「${short(to.title)}」의 입력란에 넣고 그 대화를 엽니다`, `Pass to ${toName}: puts the review into the input of "${short(to.title)}" and opens it`)} />}
          {pass && targets.length > 1 && <MoreMenu small icon={Icon.caret} ui="받을 대화 고르기" tip={t('받을 대화 고르기: 고르면 바로 그 대화에 넘깁니다', 'Choose the conversation: passes the review to it right away')} items={targets.map((x): MoreItem => ({
            id: x.id, label: short(x.title), lead: <AgentTag by={who(x.agent)} />, note: [x.title !== place(x) && place(x), x.id === chat.id && t('이 대화', 'this one'), x.def && t('기본', 'default')].filter(Boolean).join(' · ') || undefined,
            ui: '받을 대화', onClick: () => hand(x),
          }))} />}
          {again && isReviewer(by) && <MoreMenu small items={[{ label: t('다시 검토', 'Review again'), ui: '다시 검토', onClick: () => void run([by]) }]} />}
        </CardActions>}
      </div>
      <div className="kcard-body">
        {pending ? <div className="muted">{t(`${name}가 읽는 중…`, `${name} is reading…`)}</div>
          : it.error ? <div className="error-text">! {it.error}</div>
          : <ol className="ac-review-list">{lines.map((l, i) => (
            <li key={i} className={l.level}>{l.level === 'fix' && <span className="ac-review-lv fix">{t('고칠 것', 'Fix')}</span>}{l.level === 'look' && <span className="ac-review-lv">{t('볼 것', 'Check')}</span>}{l.text}</li>
          ))}</ol>}
      </div>
      {(it.seconds !== undefined || pass || textOnly) && <div className="kcard-bot">
        {it.seconds !== undefined && <span className="kcard-when">{t(`${it.seconds}초`, `${it.seconds}s`)}</span>}
        {textOnly && <span>{t('파일은 열지 않음', 'Opened no files')}</span>}
        {pass && to && <span>{here ? t(`넘기기 전에는 ${toName}가 보지 않음`, `${toName} does not see it until you pass it`) : t(`받을 대화: 「${short(to.title)}」 (${place(to)}) · 넘기기 전에는 보지 않음`, `To: "${short(to.title)}" (${place(to)}) · not seen until you pass it`)}</span>}
      </div>}
    </li>
  )
}
