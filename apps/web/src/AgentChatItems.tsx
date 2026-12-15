/** 에이전트 대화의 항목들: 계획 · 허락 카드 · 할 일 · 바뀐 파일 줄 · 대화 머리 (AgentChats.tsx에서 나눔) */
import { MoreMenu } from './parts/MoreMenu'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, APP_RID, CENTRAL_RID, type AskAnswer, type Attach, type Chat, type ChatItem, type ChatMode, type Todo } from './api'
import { useCmdEnter } from './cmdEnter'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { Mockups } from './Mockups'
import { qk } from './queries'
import { go } from './router'
import { StatusDot } from './parts/StatusDot'
import { secondsName } from './WorkLog'
import { asksMe, inBackground, shownState } from './agentSeen'
import { openChangeFile } from './AgentChanges'
import { InlineEdits } from './InlineEdits'
import { RestoredLine, unchanged } from './AgentAskRestored'
import { HeavyType, heavyReady } from './AgentAskHeavy'
import { AutoDefaultLine } from './AgentAskAutoDefault'
import { AskBox, AskHead } from './AgentAskParts'
import { ReviewButton, ReviewCard } from './AgentReview'
import { CentralBoardButton } from './CentralChat'
import { HostWho, hostWhoAt, MemberItem, RoomItem } from './CentralRoom'
import { DebateEnd, DebateLine, DebateMember } from './Debate'
import { ATTACH_NAME, TRUST_NAME, type Fill } from './ChatComposer'
import { contextName, tokensName } from './agentTokens'
import { UsageCard } from './AgentUsageCard'
import { ChatBasic } from './AgentChatInfo'
import { FreshDialog } from './CentralFresh'
import { useFreshMain, useSetMain } from './projectMain'
import { errorOf, isLive, STATE_NAME, stateName, waitLine, ChatStateMark, Delta, costName, CopyButton, TitleInput, useChatActions, useProjects } from './AgentChatParts'
import { ChatMark } from './PlaceMark'
import { ListArea } from './parts/ListArea'
import { CardActions, CardLabel, cardClass } from './parts/Card'
import { FeedbackCard, FeedbackCardSpot, feedbackCardPending } from './AgentFeedbackCard'
import { ProjectCard, ProjectCardSpot, projectCardPending } from './AgentProjectCard'
import { SendCard, SendCardSpot, sendCardPending } from './AgentSendCard'
import { Tag } from './parts/Tag'
import { QuestionCard } from './AgentQuestionCard'
import { Button, IconButton, TextButton } from './parts/Button'

/** 자동 허용 칸 이름 (권한 좁힘 줄) */
const AUTO_NAME: Record<'read' | 'run' | 'web', string> = { read: t('읽기', 'Read'), run: t('실행', 'Run'), web: t('웹 보기', 'Web') }

// ---------- 대화 줄들 ----------
// 생각 · 도구 묶음은 대화에 「과정 n」 한 줄로 접어 두고, 누르면 그 자리에서 펼친다 (WorkLog.tsx, 11/20)

// ---------- 계획 · 허락 · 시안: 카드 틀과 번호 붙은 답 ----------

interface Choice { label: string; ui: string; run(): void; /** 왼쪽 자리: 고치는 쪽(수정 · 이유 쓰기) */ left?: boolean; /** 아직 못 누름 (무거운 허락의 문장이 맞기 전) */ disabled?: boolean }

/**
 * 답 단추 줄 (12/15 사용자 결정 「대화 카드 모음」 새 틀): 카드 맨 아래 한 줄, 앱 기본 단추(28px).
 * 왼쪽은 고치는 쪽(「아니요, …」 할 말 · 수정), 오른쪽은 끝내는 쪽이고 맨 오른쪽 주 행동 하나(첫 답)만 검정.
 * 번호 키는 그대로: 1 · 2 · 3이 choices 순서, 마지막이 할 말(say). 번호는 단추 툴팁에.
 * 할 말을 고르면 단추 줄 위에 할 말 칸이 열린다
 */
export function Choices({ choices, say, busy }: { choices: Choice[]; say?: { label: string; placeholder: string; send(note: string): void }; busy: boolean }) {
  const [saying, setSaying] = useState(false)
  const [note, setNote] = useState('')
  const group = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // 입력 중이 아니면 단추 줄에 초점 (번호 키로 바로 답한다). 단추 하나에 두면 그 툴팁이 늘 떠 있어 줄 자체에 둔다
    const a = document.activeElement
    if (!a || a === document.body) group.current?.focus({ preventScroll: true })
  }, [])
  const all: Choice[] = [...choices, ...(say ? [{ label: say.label, ui: '다르게 말하기', run: () => setSaying(true), left: true }] : [])]
  const sayKey = useCmdEnter(() => say?.send(note.trim()))
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (saying || e.metaKey || e.ctrlKey || e.altKey) return
    const n = Number(e.key)
    if (n >= 1 && n <= all.length && !all[n - 1]!.disabled) { e.preventDefault(); all[n - 1]!.run() }
  }
  const primary = all.findIndex((c) => !c.left)
  const btn = (c: Choice, i: number) => (
    <Button key={`${c.ui}${i}`} primary={i === primary} on={saying && c.ui === '다르게 말하기'} data-ui={c.ui} data-tip={String(i + 1)} disabled={busy || c.disabled} onClick={c.run}>{c.label}</Button>
  )
  return (
    <div ref={group} tabIndex={-1} className="ac-answers" role="group" onKeyDown={onKey}>
      {say && saying && (
        <div className="ac-say-box" onCompositionEnd={sayKey.onCompositionEnd} onKeyDown={(e) => { // 칸 전체에서: 단추로 옮겨 간 뒤에도 (11/19 피드백 09:04). 한글을 친 직후의 ⌘↵는 조합이 끝난 뒤에 보낸다
          if (!sayKey.onKeyDown(e) && !e.nativeEvent.isComposing && e.key === 'Escape') { e.preventDefault(); setSaying(false) }
        }}>
          <ListArea rows={2} autoFocus value={note} placeholder={say.placeholder} aria-label={say.placeholder} onText={setNote} />
          <div className="ac-card-row"><span className="sp" /><Button onClick={() => setSaying(false)}>{t('취소', 'Cancel')}</Button><Button primary data-ui="다르게 말하기 보내기" data-tip="⌘↵" disabled={busy} onClick={() => say.send(note.trim())}>{t('보내기', 'Send')}</Button></div>
        </div>
      )}
      {!saying && (
        <div className="ac-card-row ac-answer-row">
          {all.map((c, i) => c.left ? btn(c, i) : null)}
          <span className="sp" />
          {/* 오른쪽은 끝내는 쪽부터, 주 행동이 맨 오른쪽 */}
          {all.map((c, i) => [c, i] as const).filter(([c]) => !c.left).reverse().map(([c, i]) => btn(c, i))}
        </div>
      )}
    </div>
  )
}

export function useAnswer(chat: Chat, id: string, onError: (m: string) => void) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const answer = async (a: AskAnswer, more?: { note?: string; mode?: ChatMode; choice?: number; typed?: string; answers?: Record<string, string> }) => {
    setBusy(true)
    try { client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.answer(chat.id, id, a, more)) } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  return { busy, answer }
}

export type Ask = Extract<ChatItem, { kind: 'ask' }>

const answeredName = (it: Ask): string => {
  if (it.replaced) return t('새 계획으로 바뀜', 'Replaced by a newer plan')
  if (it.expired) return t('답하기 전에 멈춤', 'Stopped before an answer')
  if (it.plan !== undefined) {
    if (it.answer === 'deny') return t('계획을 고쳐 달라고 함', 'Asked to revise the plan')
    return it.mode ? t(`계획 승인함 · ${TRUST_NAME[it.mode]}`, `Plan approved · ${TRUST_NAME[it.mode]}`) : t('계획 승인함', 'Plan approved')
  }
  return it.answer === 'allow' ? t('허락함', 'Allowed') : it.answer === 'always' ? t('이 대화에서 늘 허락함', 'Always allowed here') : t('거절함', 'Declined')
}

/** 「늘」 버튼 말: 토글이 있는 일은 그 토글을 켠다고, 실행은 그 프로그램을 */
const ALWAYS_NAME: Partial<Record<NonNullable<Ask['does']>, string>> = {
  read: t('네, 읽기는 늘 (자동 허용 켜기)', 'Yes, always for reading (turn on auto)'),
  edit: t('네, 편집은 늘 (편집 자동)', 'Yes, always for edits (Auto edit)'),
  web: t('네, 웹 보기는 늘 (자동 허용 켜기)', 'Yes, always for the web (turn on auto)'),
}
const alwaysName = (it: Ask) => (it.does && ALWAYS_NAME[it.does]) || (it.does === 'run' ? t('네, 이 대화에서 이 프로그램은 늘', 'Yes, always for this program here') : t('네, 이 대화에서 이것은 늘', 'Yes, always for this in this conversation'))
const DOES_NAME: Record<NonNullable<Ask['does']>, string> = { read: t('읽기', 'Read'), edit: t('편집', 'Edit'), delete: t('삭제', 'Delete'), run: t('실행', 'Run'), web: t('웹 보기', 'Web'), outside: t('외부', 'Outside') }

/** 아직 답할 카드 (답하지 않았고 멈추지도 않음) */
export const askPending = (it: ChatItem): it is Ask => it.kind === 'ask' && !it.answer && !it.expired
/** 흐름 속 그 자리 줄을 누르면 입력란 위 카드를 그 카드로 넘긴다 */
export const ASK_FOCUS = 'rw-ask-focus'

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
function AskSpot({ it }: { it: Ask }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{it.questions ? t('질문', 'Question') : it.mockup ? t('시안', 'Mockup') : it.plan !== undefined ? t('계획', 'Plan') : t('허락이 필요합니다', 'Approval needed')}{it.does && ` · ${DOES_NAME[it.does]}`}{it.plan === undefined && !it.mockup && !it.questions && ` · ${it.tool}`}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 카드 자리: 대화 줄(li) 또는 입력란 위 답할 카드(div, AgentAskDock.tsx). pager는 상단줄 끝 자리의 「‹ 1 / 3 ›」 */
interface CardProps { chat: Chat; it: Ask; onError(m: string): void; dock?: boolean; pager?: ReactNode }

/**
 * 허락 · 계획 · 시안 카드의 틀 (12/1 「카드 통일」 가-2a, Card.tsx의 카드 틀): 상단줄 [차례 점][이름][하는 일 태그][도구] … 끝 자리, 본문줄 회색 상자와 번호 목록.
 * 대화 줄에서는 li, 입력란 위에서는 div라 Card(article) 대신 같은 클래스를 입힌다. 기다릴 때도 테두리는 무채색이고 차례는 점만, 답한 뒤에는 접힌 한 줄(is-line)
 */
export function AskFrame({ dock, kind, done, ui, className, top, children }: { dock?: boolean; kind: 'permit' | 'plan'; done: boolean; ui: string; className: string; top: ReactNode; children?: ReactNode }) {
  const Box = dock ? 'div' : 'li'
  return (
    <Box className={cardClass({ line: done, float: dock, className: `ac-card ${className}${done ? ' done' : ' wait'}` })} data-kind={kind} data-ui={ui}>
      <div className="kcard-top">{top}</div>
      {children && <div className="kcard-body">{children}</div>}
    </Box>
  )
}

export function AskCard({ chat, it, onError, dock, pager }: CardProps) {
  const { busy, answer } = useAnswer(chat, it.id, onError)
  // 앱이 다시 켜진 뒤의 카드: 바뀐 것이 있거나 아직 세는 중이면 「늘」을 숨기고, 허락은 에이전트가 바뀐 것을 보고 다시 판단한다
  const changed = !!it.restored && !unchanged(it.since)
  const done = !!it.answer
  // 무거운 허락: 칠 문장 칸의 글. 맞을 때만 단추 줄의 「허락」이 눌린다
  const [typed, setTyped] = useState('')
  const heavyOk = !!it.heavy && heavyReady(it.heavy, typed, busy)
  return (
    <AskFrame dock={dock} kind="permit" done={done} ui="허락 카드" className="ac-ask"
      top={done ? <>
        <CardLabel>{answeredName(it)}</CardLabel>
        {it.does && <Tag>{DOES_NAME[it.does]}</Tag>}
        <span className="kcard-m kcard-fixed ac-tool mono">{it.tool}</span>
        {/* 답한 뒤 접힌 한 줄: 명령은 덧붙임 자리에 말줄임으로 (전문은 툴팁) */}
        <code className="kcard-m ac-ask-sum one" title={it.summary}>{it.summary}</code>
      </> : <AskHead kind="permit" pager={pager} src={it.tool} mono
        q={it.heavy ? t('되돌릴 수 없는 일을 해도 될까요?', 'Allow something that cannot be undone?') : it.tool === 'Bash' ? t('명령을 실행해도 될까요?', 'Run this command?') : t('이 일을 해도 될까요?', 'Allow this?')} />}>
      {/* 내용 상자: 하는 일(읽기 · 편집 · 삭제 …)과 명령 */}
      {!done && <AskBox label={it.does && DOES_NAME[it.does]}><AskSummary text={it.summary} /></AskBox>}
      {it.note && <div className="muted ac-hint">{t('한 말', 'Said')}: {it.note}</div>}
      {/* 문장을 쳐서 허락한 카드는 그 문장을 명령 아래에 남긴다 (12/9 할 일 31) */}
      {done && it.typed && <div className="muted ac-hint" data-ui="친 허락 문장">{t('친 문장', 'Typed')}: {it.typed}</div>}
      {!done && <RestoredLine it={it} />}
      {!done && it.heavy && <HeavyType target={it.heavy} typed={typed} onTyped={setTyped} ok={heavyOk} onEnter={() => void answer('allow', { typed })} />}
      {!done && (
        <Choices busy={busy}
          choices={it.heavy ? [{ label: t('허락', 'Allow'), ui: '무거운 허락 버튼', disabled: !heavyOk, run: () => void answer('allow', { typed }) }] : [
            { label: changed ? t('허락 · 변경사항을 보고 다시 판단', 'Allow, but re-check what changed first') : t('허락', 'Allow'), ui: '허락 버튼', run: () => void answer('allow') },
            // 삭제 · 외부는 「늘」 없이 한 번씩 (되돌리기 어려워서). 다시 켠 뒤에는 바뀐 것이 없을 때만
            ...(it.once || changed ? [] : [{ label: alwaysName(it), ui: '늘 허락 버튼', run: () => void answer('always') }]),
          ]}
          say={{ label: t('거절 · 이유 쓰기', 'Decline with a reason'), placeholder: t('어떻게 하라고 할까요? (비워 두면 그냥 거절)', 'What should it do instead? (empty = just decline)'), send: (note) => void answer('deny', note ? { note } : undefined) }} />
      )}
      {!done && !it.heavy && !it.once && chat.agent === 'claude-code' && chat.rid !== CENTRAL_RID && <AutoDefaultLine />}
    </AskFrame>
  )
}

/** 답할 카드의 명령: 회색 코드 상자에 세 줄까지, 길면 「전문 보기 · n줄」로 펼침 (11/30 시안 2절: 긴 히어독이 화면을 다 쓰지 않게) */
function AskSummary({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const lines = text.split('\n').length
  const long = lines > 3 || text.length > 240
  return <>
    <code className={`ac-ask-sum${long && !open ? ' clamp' : ''}`}>{text}</code>
    {long && <TextButton sm className="ac-ask-more" data-ui="명령 전문 보기" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('접기', 'Collapse') : t(`전문 보기 · ${lines}줄`, `Show all · ${lines} line${lines > 1 ? 's' : ''}`)}</TextButton>}
  </>
}

/** 계획 글: 회색 상자에 세 줄까지, 넘으면 「계획 전체 보기 · n줄 ›」로 펼침 (12/1 「카드 통일」) */
function PlanText({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const lines = text.split('\n').filter((l) => l.trim()).length
  const long = lines > 3
  return <>
    <div className={`ac-plan-box${long && !open ? ' clamp' : ''}`}><MemoText text={text} /></div>
    {long && <TextButton sm className="ac-ask-more" data-ui="계획 전체 보기" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('접기', 'Collapse') : t(`계획 전체 보기 · ${lines}줄 ›`, `Show the whole plan · ${lines} lines ›`)}</TextButton>}
  </>
}

/** 계획 먼저: 에이전트가 보인 계획. 승인할 때 이어 갈 맡기는 정도(편집 자동 · 묻기)를 함께 고른다 */
export function PlanCard({ chat, it, onError, dock, pager }: CardProps) {
  const { busy, answer } = useAnswer(chat, it.id, onError)
  const done = !!it.answer
  // 답한 뒤에는 한 줄로 접고, 계획은 그 줄의 첫 줄 글을 눌러 펼친다
  const [open, setOpen] = useState(false)
  const plan = it.plan ?? ''
  const head = plan.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return (
    <AskFrame dock={dock} kind="plan" done={done} ui="계획 카드" className="ac-plan"
      top={done ? <>
        <CardLabel>{answeredName(it)}</CardLabel>
        {head && <button className="kcard-m" data-ui="계획 펼치기" aria-expanded={open} title={head} onClick={() => setOpen(!open)}>{head}</button>}
        <CardActions><CopyButton text={plan} /></CardActions>
      </> : <AskHead kind="permit" q={t('이 계획대로 일해도 될까요?', 'Work by this plan?')} pager={<><CopyButton text={plan} />{pager}</>} />}>
      {!done && <AskBox label={t('계획', 'Plan')}><PlanText text={plan} /></AskBox>}
      {done && open && <PlanText text={plan} />}
      {it.note && <div className="muted ac-hint">{t('한 말', 'Said')}: {it.note}</div>}
      {!done && <RestoredLine it={it} />}
      {!done && <>
        <div className="muted ac-hint ac-choices-q">{t('이 카드는 사용자만 답합니다 · 명령은 승인 뒤에도 묻습니다', 'Only you can answer this card · Commands still ask after approval')}</div>
        <Choices busy={busy}
          choices={[
            // 앱 고치기 대화는 노트가 아니라 작업 폴더의 파일을 고친다
            { label: t('허락 · 수정 자동', 'Allow, auto-edit'), ui: '계획 승인 버튼', run: () => void answer('allow', { mode: 'edit' }) },
            { label: t('허락 · 하나씩 확인', 'Allow, confirm one by one'), ui: '계획 승인 묻기 버튼', run: () => void answer('allow', { mode: 'ask' }) },
          ]}
          say={{ label: t('아니요, 바꿀 점 쓰기', 'No, say what to change'), placeholder: t('계획에서 무엇을 바꿀까요?', 'What should change in the plan?'), send: (note) => void answer('deny', note ? { note } : undefined) }} />
      </>}
    </AskFrame>
  )
}

const hm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })

/**
 * 시안 카드 (11/30 사용자 결정 「시안 승인은 사용자만」, 시안 C-B-B 2절): 계획 카드와 같은 자리 · 틀. 시안 그림(Mockups) · 물음 · 안마다 「A로 진행」
 * (안이 하나 이하면 「진행」) · 「아니요, 이렇게 바꿔서…」. 사용자만 답하고(중앙은 못 함), 답하면 「시안 · A로 진행 · 사용자 · 21:42」 한 줄로 접힌다
 */
export function MockupCard({ chat, it, onError, dock, pager }: CardProps) {
  const { busy, answer } = useAnswer(chat, it.id, onError)
  const m = it.mockup ?? { files: [], options: [] }
  if (it.answer) {
    const what = it.expired ? t('답하기 전에 멈춤', 'Stopped before an answer') : it.answer === 'deny' ? (it.note ? t('바꿔서 다시', 'Change it') : t('닫음', 'Closed'))
      : it.choice !== undefined && m.options[it.choice] ? t(`${m.options[it.choice]}로 진행`, `Go with ${m.options[it.choice]}`) : t('진행', 'Go ahead')
    return (
      <AskFrame dock={dock} kind="plan" done ui="시안 카드" className="ac-mockup-card"
        top={<CardLabel>{[t('시안', 'Mockup'), what, ...(it.expired ? [] : [t('사용자', 'You'), ...(it.answeredAt ? [hm(it.answeredAt)] : [])])].join(' · ')}</CardLabel>}>
        {it.note && <div className="muted ac-hint">{t('한 말', 'Said')}: {it.note}</div>}
      </AskFrame>
    )
  }
  return (
    <AskFrame dock={dock} kind="plan" done={false} ui="시안 카드" className="ac-mockup-card"
      top={<AskHead kind="question" q={m.q ?? t('어느 시안으로 만들까요?', 'Which mockup should it build?')} pager={pager} />}>
      {m.files.length > 0 && <AskBox label={t('시안', 'Mockup')}><Mockups text={m.files.map((f) => `mockups/${f}.png`).join(' ')} chat={chat.id} /></AskBox>}
      <div className="muted ac-hint ac-choices-q">{t('이 카드는 사용자만 답합니다', 'Only you can answer this card')}</div>
      <Choices busy={busy}
        choices={m.options.length > 1
          ? m.options.map((o, i) => ({ label: t(`${o}로 진행`, `Go with ${o}`), ui: '시안 진행 버튼', run: () => void answer('allow', { choice: i }) }))
          : [{ label: t('진행', 'Go ahead'), ui: '시안 진행 버튼', run: () => void answer('allow') }]}
        say={{ label: t('아니요, 바꿀 점 쓰기', 'No, say what to change'), placeholder: t('시안에서 무엇을 바꿀까요?', 'What should change in the mockup?'), send: (note) => void answer('deny', note ? { note } : undefined) }} />
    </AskFrame>
  )
}

function TodoMark({ s }: { s: Todo['state'] }) {
  if (s === 'completed') return <span className="ac-todo-mark done" role="img" aria-label={t('끝남', 'Done')}>{Icon.check}</span>
  if (s === 'in_progress') return <span className="ac-todo-mark"><StatusDot s="in-progress" name={t('하는 중', 'Doing')} /></span>
  return <span className="ac-todo-mark box" role="img" aria-label={t('아직', 'Not started')} />
}

export function TodoList({ todos }: { todos: Todo[] }) {
  return (
    <ul className="ac-todos">
      {todos.map((x, i) => <li key={i} className={x.state}><TodoMark s={x.state} /><span>{x.text}</span></li>)}
    </ul>
  )
}

const todoCount = (todos: Todo[]) => t(`할 일 ${todos.filter((x) => x.state === 'completed').length} / ${todos.length}`, `To-do ${todos.filter((x) => x.state === 'completed').length} / ${todos.length}`)

/** 입력란 바로 위 할 일 한 줄 (지금 하는 일), 누르면 목록 */
export function TodoBar({ todos }: { todos: Todo[] }) {
  const [open, setOpen] = useState(false)
  const now = todos.find((x) => x.state === 'in_progress') ?? todos.find((x) => x.state === 'pending')
  return (
    <div className="ac-bar ac-todo-bar" data-ui="할 일 줄">
      <button className="ac-bar-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <TodoMark s={now?.state ?? 'completed'} />
        <span className="ac-bar-text">{todoCount(todos)}{now && ` · ${now.text}`}</span>
        <span className="muted">{open ? '▾' : '›'}</span>
      </button>
      {open && <TodoList todos={todos} />}
    </div>
  )
}

export const reviewOf = (rid: string, file: string) => go({ page: 'review', key: `note:${rid}:${file}` })

/** 노트 고침: 대화 안에는 한 줄(무엇을 · +n −n), 바뀐 곳은 오른쪽 칸과 수정 검토에서 */
function EditLine({ chat, it, onChanges }: { chat: Chat; it: Extract<ChatItem, { kind: 'edit' }>; onChanges?(): void }) {
  // 오른쪽 사이드바의 대화에서는 고친 곳을 이 줄 아래에 펼쳐 그 자리에서 검토한다 (10/28 사용자 정정: 페이지를 옮기지 않고)
  const [open, setOpen] = useState(false)
  const inline = !onChanges && chat.rid !== APP_RID
  return (
    <li className="ac-edit-line" data-ui="노트 고침 줄">
      <span className="ac-edit-what">{it.via === 'command' ? t('명령으로 고침', 'Changed by a command') : chat.rid === APP_RID ? t('파일 고침', 'Edited file') : t('노트 고침', 'Edited')}</span>
      <span className="mono ac-file" title={it.file}>{it.file}</span>
      <Delta added={it.added} removed={it.removed} />
      {onChanges && <TextButton sm className="ac-edit-go" data-ui="바뀐 곳 보기" onClick={() => { openChangeFile(chat.id, it.file); onChanges() }}>{t('변경사항 보기', 'View changes')}</TextButton>}
      {inline && <TextButton sm className="ac-edit-go" data-ui="바뀐 곳 보기" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('고친 곳 접기', 'Hide changes') : t('고친 곳 검토 ›', 'Review changes ›')}</TextButton>}
      {it.reason && <span className="muted ac-hint ac-edit-why">{it.reason}</span>}
      {inline && open && <div className="ac-edit-inline"><InlineEdits rid={chat.rid} files={[it.file]} archived={!!chat.archived} /></div>}
    </li>
  )
}

function AttachChips({ attach, images, names }: { attach?: Attach[]; images?: number; names?: string[] }) { // 그림은 파일 이름으로 (11/20: 「그림 1」이 이름처럼 읽혔다), 이름 없던 지시는 장수로
  if (!attach?.length && !images) return null
  return (
    <div className="ac-chips">
      {attach?.map((a, i) => <Tag key={i} title={a.text ?? a.ref}>{ATTACH_NAME[a.kind]} · {a.label}</Tag>)}
      {names?.length ? names.map((n, i) => <Tag key={`i${i}`} title={n}>{t('그림', 'Image')} · {n || i + 1}</Tag>) : !!images && <Tag>{t(`그림 ${images}장`, `${images} image${images > 1 ? 's' : ''}`)}</Tag>}
    </div>
  )
}

type ResultItem = Extract<ChatItem, { kind: 'result' }>
/** 차례 끝 줄의 툴팁: 컨텍스트 · 처리한 토큰 · 비용 */
export const resultTip = (it: ResultItem) => [it.context && t('지금 에이전트가 들고 있는 앞 내용의 크기 / 압축 창 (끝의 버퍼에 닿으면 앞 내용을 압축합니다)', 'Earlier conversation the agent holds / the compaction window (earlier turns are compacted when it reaches the buffer at the end)'), it.tokens && t(`이번 차례에 처리한 토큰 ${tokensName(it.tokens.in + it.tokens.out)} (요청마다 앞 내용을 다시 읽은 몫까지 더한 값)`, `Tokens processed this turn ${tokensName(it.tokens.in + it.tokens.out)} (counts the earlier conversation re-read on every request)`), it.spent !== undefined ? costName(it.spent) : it.cost && costName(it.cost)].filter(Boolean).join('\n') || undefined
/** 차례 끝 줄의 글: ✓ 이번 차례 끝 · 시간 · 컨텍스트. bare = 답 말풍선 아래 줄이라 ✓ 없이 (12/2 시안 E) */
export const resultLine = (it: ResultItem, bare = false) => `${it.ok ? `${bare ? '' : '✓ '}${t('이번 차례 끝', 'Turn done')}` : t('이번 차례 실패', 'Turn failed')}${it.seconds !== undefined ? ` · ${secondsName(it.seconds)}` : ''}${it.context ? ` · ${t('컨텍스트', 'Context')} ${contextName(it.context, it.breakdown)}` : it.tokens ? ` · ${t('토큰', 'Tokens')} ${tokensName(it.tokens.in + it.tokens.out)}` : ''}`

export function ItemView({ chat, it, who, docked, onError, onChanges, onRewind, onPass }: { chat: Chat; it: Exclude<ChatItem, { kind: 'step' | 'think' }>; who?: ReturnType<typeof hostWhoAt>; docked?: boolean; onError(m: string): void; onChanges?(): void; onRewind?(point: string): void; onPass?(text: string): void }) {
  const when = new Date(it.at).toLocaleString()
  switch (it.kind) {
    // 중앙을 저절로 깨운 알림은 옅은 한 줄 (11/19: 진행은 작업 현황에서 보고, 대화에는 짧게)
    case 'user': return it.auto ? <li className="ac-note muted ac-auto" data-ui="자동 알림" title={`${when}\n${it.text}`}><span className="ac-auto-text">{it.text}</span></li> : it.relayed ? (
      // 중앙이 전한 말 (11/30 사용자 결정 시안 C-B-B 1절): 내 말풍선과 같은 부품을 왼쪽에, 머리 「중앙이 전함 · 시각」. 되돌리기는 없다
      <li className="ac-relayed" data-ui="중앙이 전함" title={when}>
        <div className="ac-relay-head">{t('중앙이 전함', 'Relayed by Central')} · {hm(it.at)}</div>
        <div className="ac-me relayed"><MemoText text={it.text} /><AttachChips attach={it.attach} images={it.images} names={it.imageNames} /><Mockups text={it.text} chat={chat.id} /><CopyButton text={it.text} /></div>
      </li>
    ) : (
      <li className="ac-me" data-ui="내 지시" title={when}>
        <MemoText text={it.text} />
        <AttachChips attach={it.attach} images={it.images} names={it.imageNames} /><Mockups text={it.text} chat={chat.id} /><CopyButton text={it.text} />
        {it.point && onRewind && !isLive(chat.state) && (
          <IconButton sm muted className="ac-rewind" data-ui="여기로 되돌리기" data-tip={t('여기로 되돌리기', 'Rewind to here')} aria-label={t('여기로 되돌리기', 'Rewind to here')} onClick={() => onRewind(it.point!)}>{Icon.revert}</IconButton>
        )}
      </li>
    )
    case 'text': return <li className={`ac-text${it.sub ? ' sub' : ''}`} data-ui="에이전트 글" title={when}>{who && <HostWho votes={who} />}{it.sub && <span className="muted ac-hint">{t('하위 에이전트', 'Subagent')}</span>}<MemoText text={it.text} /><Mockups text={it.text} chat={chat.id} /><CopyButton text={it.text} /></li>
    // 답할 카드는 입력란 위(AgentAskDock.tsx)에서 답하고, 이 자리에는 한 줄만 (11/30 시안 2절 안 A)
    case 'ask': return docked && askPending(it) ? <AskSpot it={it} /> : it.questions ? <QuestionCard chat={chat} it={it} onError={onError} /> : it.mockup ? <MockupCard chat={chat} it={it} onError={onError} /> : it.plan !== undefined ? <PlanCard chat={chat} it={it} onError={onError} /> : <AskCard chat={chat} it={it} onError={onError} />
    // 피드백 카드 (12/1): 답하기 전에는 입력란 위에서 답하고 이 자리에는 한 줄, 답한 뒤에는 접힌 한 줄
    case 'feedback': return docked && feedbackCardPending(it) ? <FeedbackCardSpot it={it} /> : <FeedbackCard chat={chat} it={it} onError={onError} />
    case 'project': return docked && projectCardPending(it) ? <ProjectCardSpot it={it} /> : <ProjectCard chat={chat} it={it} onError={onError} />
    case 'send': return docked && sendCardPending(it) ? <SendCardSpot it={it} /> : <SendCard chat={chat} it={it} onError={onError} />
    case 'todos': return null
    case 'edit': return <EditLine chat={chat} it={it} onChanges={onChanges} />
    case 'blocked': return <li className="ac-note" data-ui="막은 일"><span className="ac-tool mono">{it.tool}</span><span>{t('막음', 'Blocked')} · {it.reason}</span></li>
    case 'bypass': return <li className="ac-note" data-ui="우회 실행" title={when}><span className="ac-tool mono">Bash</span><span>{it.how === 'once' ? t('허락으로 우회 (한 번)', 'Bypassed with permission (once)') : t('허락으로 우회 (이 대화에서 늘)', 'Bypassed with permission (always in this conversation)')} · <code>{it.command}</code></span></li>
    case 'result': return <li className="ac-note muted" data-ui="차례 끝" title={resultTip(it)}>{resultLine(it)}</li>
    case 'error': return <li className="ac-note error-text" data-ui="대화 오류">! {it.text}</li>
    // 앱이 다시 켜지며 결과 없이 끊긴 명령: 오류가 아니라 옅은 앱 줄 (11/30, 서버 agentInterrupted.ts)
    case 'interrupted': return <li className="ac-note muted" data-ui="끊긴 명령" title={when}><span className="ac-tool mono">{it.tool}</span><span>{t('앱이 다시 켜지며 이 명령이 끊겼습니다 · 결과 모름', 'This command was cut off when the app restarted · result unknown')} · <code>{it.command}</code></span></li>
    case 'side': return (
      <li className="ac-sideq" data-ui="곁 질문" title={when}>
        <div className="muted ac-hint">{t('곁 질문', 'Side question')} · {it.q}</div>
        {it.answer ? <MemoText text={it.answer} /> : it.error ? <span className="error-text">! {it.error}</span> : <span className="muted">{t('답하는 중…', 'Answering…')}</span>}
      </li>
    )
    case 'usage': return <UsageCard it={it} title={when} />
    case 'review': return <ReviewCard chat={chat} it={it} onPass={onPass} onError={onError} />
    case 'member': return it.stage ? <DebateMember it={it} /> : <MemberItem it={it} />; case 'room': return <RoomItem it={it} />; case 'debate': return <DebateLine it={it} />
    // 설정을 좁혀 이 대화의 권한도 좁힘 (12/1, 서버 agentTrustNarrow.ts): 옅은 한 줄
    case 'narrowed': return (
      <li className="ac-note muted" data-ui="권한 좁힘" title={when}>
        {it.trust !== it.from ? t(`설정이 바뀌어 이 대화의 권한을 「${TRUST_NAME[it.trust]}」로 좁혔습니다`, `Settings changed: this conversation's permission narrowed to "${TRUST_NAME[it.trust]}"`) : t('설정이 바뀌어 이 대화의 권한을 좁혔습니다', 'Settings changed: this conversation\'s permission narrowed')}
        {it.off?.length ? ` · ${t('자동 허용 끔', 'Auto-allow off')}: ${it.off.map((k) => AUTO_NAME[k]).join(' · ')}` : ''}
      </li>
    )
    case 'compact': return (
      <li className="ac-note muted" data-ui="앞 내용 요약" title={when}>
        {it.auto ? t('앞 내용을 압축해 이어 갑니다', 'Compacted earlier messages to keep going') : t('앞 내용을 압축했습니다', 'Compacted earlier messages')}
        {` · ${t('컨텍스트', 'Context')} ${tokensName(it.before)}${it.after !== undefined ? ` → ${tokensName(it.after)}` : ''}`}
      </li>
    )
  }
}

// ---------- 대화 하나 ----------

/**
 * 대화의 머리: 한 줄 머리줄(36px, 옆 칸 머리줄과 아래 선이 한 줄) ‹ · 상태 점 · 이름, 오른쪽 +n −n 바뀐 곳 · 검토 · ⋯(보관 · 지우기).
 * 예전 둘째 줄(프로젝트 · 범위 · PR · 컴퓨터 · 계정 · 컨텍스트)은 오른쪽 사이드바 「이 대화」의 기본정보로 옮겼다(11/30 시안 chat-screen 1절 안 C).
 * 오른쪽 사이드바 패널(compact)은 그 칸이 없어 ⓘ 로 같은 기본정보를 머리 아래에 펼친다
 */
export function ChatHead({ chat, onBack, pane, onPane, onDeleted, onSaved, onError, compact = false, tools, onRecord }: {
  chat: Chat
  onBack?(): void
  /** 오른쪽 사이드바 패널 (10/28 안 A): ‹ 목록으로 · 제목 한 줄 · 아래 줄은 묶음 · 상태 · 시각 */
  compact?: boolean
  /** 머리 오른쪽에 더 놓을 버튼 (패널의 자리 · 넓게 보기) */
  tools?: ReactNode
  /** 「기록으로 남기기」 (직접 연 대화, 적기 칸이 있는 패널에서만) */
  onRecord?(): void
  /** 오른쪽 세부 패널(바뀐 곳 · 작업)이 열렸는지와 여닫기. 없으면(패널) 바뀐 곳은 에이전트 화면에서 연다 */
  pane?: boolean
  onPane?(): void
  onDeleted(): void
  onSaved(m: string): void
  onError(m: string): void
}) {
  const client = useQueryClient()
  const live = isLive(chat.state)
  const actions = useChatActions(chat.id)
  const [renaming, setRenaming] = useState(false)
  const [info, setInfo] = useState(false)
  const [fresh, setFresh] = useState(false)
  const remove = async () => { if (await actions.remove()) onDeleted() }
  const archive = async (v: boolean) => {
    try {
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.archive(chat.id, v))
      void client.invalidateQueries({ queryKey: qk.agentChats })
      onSaved(v ? t('보관함에 넣었습니다', 'Archived') : t('보관함에서 꺼냈습니다', 'Unarchived'))
    } catch (e) { onError(errorOf(e)) }
  }
  const setMain = useSetMain(chat, onSaved, onError), freshMain = useFreshMain(chat, onError) // 프로젝트의 주 대화 (projectMain.ts)
  const [added, removed] = chat.items.reduce(([a, r], i) => (i.kind === 'edit' ? [a + i.added, r + i.removed] : [a, r]), [0, 0])
  // 사용자 차례는 서버가 준 wait · asks로 (예전에는 늘 wait를 넘겨, 끝난 대화도 기다리는 이름으로 보였다). 이름은 「사용자 대기」 하나, 툴팁에 기다리는 것
  const sname = stateName(chat)
  const tip = [sname, waitLine(chat.waiting)].filter(Boolean).join(' · ')
  // 상태는 제목 앞 점 하나 (11/30 화면 결정 2a A: 대화 목록 줄과 같은 자리, 이름은 가리키면). 차례가 끝난 대화는 점이 없고 옆의 해결 아이콘이 그 뜻
  const shown = shownState(chat)
  const projects = useProjects()
  const mark = asksMe(chat) ? <span className="turn-dot" role="img" aria-label={tip} title={tip} />
    : shown === 'running' || shown === 'waiting' || shown === 'error' ? <ChatStateMark state={shown} name={!compact && inBackground(chat) ? STATE_NAME.running : tip} /> : null
  return (<>
    <div className="ac-head" data-ui="대화 헤더">
      {onBack && <IconButton sm data-ui="대화 목록으로" data-tip={t('대화 목록', 'Conversations')} aria-label={t('대화 목록으로', 'Back to conversations')} onClick={onBack}>{Icon.back}</IconButton>}
      <div className="ac-head-what">
        <div className="ac-title-row">
          {mark && <span className="ac-line-dot" data-ui="대화 상태 점">{mark}</span>}
          {/* 넓은 에이전트 화면에서도 이 대화가 어느 영역 것인지 제목 앞에 보인다 (12/8 사용자, #938). 좁은 패널은 머리줄이 좁아 넣지 않는다 */}
          {!compact && <ChatMark rid={chat.rid} projects={projects} />}
          {renaming ? <TitleInput value={chat.title} onDone={(v) => { setRenaming(false); if (v !== null) void actions.rename(v) }} />
            : <div className="ac-title" title={chat.title}>{chat.title}</div>}
        </div>
      </div>
      {/* 차례가 끝난 것은 해결이 아니다: 사용자가 해결로 보면 동그라미 체크로 보관함에 넣는다 (11/23 피드백 시안 chat-resolve-circle 1, 토론의 「토론 끝내기」와 같은 자리) */}
      {chat.state === 'idle' && !chat.tasks && !chat.archived && !chat.machine && !chat.debate && !chat.main && chat.rid !== CENTRAL_RID && (
        <IconButton sm className="ac-resolve" data-ui="해결 보관 버튼" data-tip={t('해결 (보관함으로)', 'Resolve (to the archive)')} aria-label={t('해결 (보관함으로)', 'Resolve (to the archive)')} onClick={() => void archive(true)}>{Icon.approve}</IconButton>
      )}
      {/* 사이드바가 있는 에이전트 화면에서는 변경사항 · 검토가 오른쪽 사이드바 머리줄에 있다 (11/23 시안 chat-head-icons 안 B, 11/29 머리줄) */}
      {!!chat.changed.length && !compact && !onPane && (
        <Button sm className="ac-changes-btn" data-ui="바뀐 곳 버튼" data-tip={t('에이전트 화면에서 변경사항 보기', 'View changes in the agent page')} onClick={() => go({ page: 'agent', id: chat.id })}>
          <Delta added={added} removed={removed} />{t('변경사항', 'Changes')}
        </Button>
      )}
      {chat.rid === CENTRAL_RID && !compact && <CentralBoardButton narrowOnly={!!pane} />}{!compact && !chat.machine && <DebateEnd chat={chat} onError={onError} />}
      {!chat.machine && !onPane && <ReviewButton chat={chat} onError={onError} />}{tools}
      {compact && <IconButton sm on={info} data-ui="대화 기본정보 단추" data-tip={t('이 대화의 기본정보', 'Basic info of this conversation')} aria-label={t('기본정보', 'Basic info')} aria-pressed={info} onClick={() => setInfo(!info)}>{Icon.info}</IconButton>}
      {!chat.machine && <HeadMore live={live} archived={!!chat.archived} central={chat.rid === CENTRAL_RID} onRename={() => setRenaming(true)} onArchive={(v) => void archive(v)} onFresh={() => setFresh(true)} onRemove={() => void remove()} onRecord={onRecord} onMain={setMain} main={!!chat.main} onMainFresh={freshMain && (live || chat.unopened ? null : freshMain)} />}
    </div>
    {fresh && <FreshDialog chat={chat} onClose={() => setFresh(false)} />}
    {compact && info && <div className="ac-head-info" data-ui="대화 기본정보 펼침"><ChatBasic chat={chat} /></div>}
  </>)
}

/** 대화 머리줄 ⋯. 중앙(central)은 보관 대신 「새로 시작」(12/1 사용자 결정 「중앙은 보관을 빼고 새로 시작 하나만」), 보관함의 옛 중앙은 꺼내지 않고 읽기 · 지우기만 */
function HeadMore({ live, archived, central, onRename, onArchive, onFresh, onRemove, onRecord, onMain, main, onMainFresh }: { live: boolean; archived: boolean; central: boolean; onRename(): void; onArchive(v: boolean): void; onFresh(): void; onRemove(): void; onRecord?(): void; onMain?(): void; main?: boolean; onMainFresh?: (() => void) | null }) {
  return <MoreMenu small ui="대화 더 보기" menuUi="대화 더 보기 항목" items={[
    { label: t('제목 바꾸기', 'Rename'), ui: '대화 제목 바꾸기', onClick: onRename },
    ...onMain && !main ? [{ label: t('주 대화로 정하기', 'Set as main'), ui: '주 대화로 정하기', tip: t('이 프로젝트의 주 대화로 목록 맨 위에 고정합니다. 이름은 프로젝트 이름이 됩니다', 'Pin it at the top as this project\'s main conversation, named after the project'), onClick: onMain }] : [],
    ...onRecord ? [{ label: t('기록으로 남기기', 'Keep as a record'), ui: '기록으로 남기기', onClick: onRecord }] : [],
    ...onMainFresh !== undefined ? [{ label: t('새로 시작', 'Start fresh'), ui: '주 대화 새로 시작 메뉴', disabled: !onMainFresh, tip: onMainFresh ? t('이 주 대화는 보관하고 새 주 대화로 기본 점검부터 다시 합니다', 'Archive this main conversation and begin a new one from the basic check') : t('일하는 중 · 답을 기다리는 중이거나 아직 열지 않았습니다', 'Working, waiting for an answer, or not opened yet'), onClick: () => onMainFresh?.() }] : [],
    ...central
      ? archived ? [] : [{ label: t('새로 시작', 'Start fresh'), ui: '중앙 새로 시작 메뉴', disabled: live, tip: live ? t('중앙이 일하는 중이거나 답을 기다립니다. 차례가 끝난 뒤 새로 시작합니다', 'Central is working or waiting for an answer. Start fresh after the turn') : t('넘길 요약을 고친 뒤 새 중앙 대화로 이어 갑니다', 'Edit a summary to carry over, then continue in a new central conversation'), onClick: onFresh }]
      : [{ label: archived ? t('보관함에서 복원', 'Restore') : t('보관함에 넣기', 'Archive'), disabled: live && !archived, tip: live ? t('도는 대화는 멈춘 뒤 보관합니다', 'Stop it before archiving') : undefined, onClick: () => onArchive(!archived) }],
    { label: t('삭제', 'Delete'), ui: '대화 지우기', danger: true, disabled: live || !archived, tip: !archived ? t('보관함에 넣은 대화만 지웁니다', 'Only archived conversations can be deleted') : undefined, onClick: onRemove },
  ]} />
}

/** 입력란 위: 도는 동안 보낸 말 (다음 차례에 읽는다). 연필은 빼서 입력란으로, ×는 빼기 */
export function QueuedBar({ chat, onEdit, onError }: { chat: Chat; onEdit(f: Omit<Fill, 'n'>): void; onError(m: string): void }) {
  const client = useQueryClient()
  const queued = chat.items.filter((i): i is Extract<ChatItem, { kind: 'user' }> => i.kind === 'user' && !!i.queued)
  if (!queued.length) return null
  const unqueue = async (i: number) => {
    try { const r = await agentChatsApi.unqueue(chat.id, i); client.setQueryData(qk.agentChat(chat.id), r.chat); return r } catch (e) { onError(errorOf(e)); return null }
  }
  return (
    <div className="ac-bar" data-ui="다음에 보냄">
      {queued.map((q, i) => (
        <div key={q.at + i} className="ac-bar-line ac-queued">
          <span className="muted ac-queued-h">{t('다음에 보냄', 'Sends next')}</span>
          <span className="ac-bar-text" title={q.text}>{q.text}</span>
          <IconButton sm data-ui="기다리는 지시 고치기" data-tip={t('입력란에서 수정', 'Edit in the input')} aria-label={t('수정', 'Edit')} onClick={async () => { const r = await unqueue(i); if (r) onEdit({ text: q.text, attach: q.attach, images: r.images }) }}>{Icon.pencil}</IconButton>
          <IconButton sm data-ui="기다리는 지시 빼기" data-tip={t('제거', 'Remove')} aria-label={t('제거', 'Remove')} onClick={() => void unqueue(i)}>{Icon.x}</IconButton>
        </div>
      ))}
    </div>
  )
}
