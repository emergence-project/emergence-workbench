import { useEffect, useMemo, useState } from 'react'
import { splitNoteFixes } from '@rw/core'
import { agentChatsApi, type ChatRow, type CommentEntry } from './api'
import { AgentLogo } from './agentLogos'
import { withAppNotes } from './appNotes'
import { openChatInSidebar } from './agentPanelOpen'
import { CardThread } from './parts/Card'
import { ComposeBox } from './parts/Conversation'
import { Clamp } from './parts/Clamp'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { agentFace, AgentTag, UserTag } from './parts/NameTag'
import { workedFor } from './recordChat'
import { answerWhen, USER_ANSWER_BY } from './recordsPanelHelpers'
import { str } from './store'
import { keptDrafts } from './unsent'
import { IconButton, TextButton } from './parts/Button'

type Answer = CommentEntry['answers'][number]
/** 앱이 대화 사이에 적은 한 줄(기다림 안내 등): 답으로 세지 않는다 */
const APP_BY = '앱'
/** 답의 차례. 앱이 남긴 줄은 바로 위 에이전트의 답에 붙는다 */
export const threadOf = (answers: Answer[]) => withAppNotes(answers, (a) => a.by === APP_BY, (a) => a.by !== APP_BY && a.by !== USER_ANSWER_BY)
/** 댓글이 이보다 많으면 마지막 몇 개만 보이고 나머지는 「이전 댓글 n개 더 보기」 (12/28 사용자 결정) */
const THREAD_MAX = 3, THREAD_LAST = 2
/** 답의 말풍선 안 맨 아래에 앱이 덧붙인 줄 (12/28). 수정 검토의 댓글도 같이 쓴다 */
export const AppNotes = ({ texts }: { texts: string[] }) => <>{texts.map((text, i) => <div key={i} className="kcard-thread-note" data-ui="앱이 덧붙인 줄">{text}</div>)}</>

/**
 * 기록 카드의 딸린 답 (12/1 사용자 결정 「카드 통일」): 내 글(또는 에이전트 물음) 바로 밑 「ㄴ」자 선.
 * 넘긴 직후 「ㄴ (로고) 답변 중…」 → 답이 오면 「ㄴ 답변 n ›」 한 줄 → 누르면 같은 선 아래로 답이 펼쳐진다(로고 · 이름 · 시각 · 접기 ‹).
 * 좁은 기록 칸과 넓은 기록 화면이 같은 모양이다. 펼친 것은 기록마다 이 브라우저에 기억한다(recordFold.ts)
 */
export function RecordThread({ answers, open, onOpen, chat, waiting, waitNote, ended = false, waitingBy = 'claude', fresh = false, full = false }: {
  answers: Answer[]; open: boolean; onOpen(open: boolean): void
  /** 닫기 전까지 점 (12/1): 내 기록의 마지막 글이 에이전트의 답이고 아직 답하지도 닫지도 않았다. 펼쳐도 그대로다 */
  fresh?: boolean
  /** 펼친 카드 안 (12/26): 카드를 눌러 이미 펼쳤으므로 답도 펼쳐 두고, 답이 하나면 끝까지 보인다 */
  full?: boolean
  /** 일하는 중인 대화: 맨 아래 「답변 중…」 줄과 멈추기 */
  chat?: ChatRow
  /** 대화가 아직 없지만 에이전트에게 보내는 중. 또는 이 기록을 쓴 대화가 답하는 중 (12/28): 다른 일도 하는 대화라 여기에 멈추기를 두지 않는다 */
  waiting?: boolean
  /** 아직 읽지 않은 글이 무엇을 기다리는지 한 줄 (12/28, recordOrigin.ts originWaitNote) */
  waitNote?: string
  /** 내 글에 답 없이 끝났다 (12/28): 접은 줄에도 그렇게 적는다. 까닭은 펼치면 앱이 남긴 줄에 있다 */
  ended?: boolean
  /** 답하는 에이전트 */
  waitingBy?: string
}) {
  const [all, setAll] = useState(false)
  const said = answers.filter((a) => a.by !== APP_BY)
  if (!answers.length && !chat && !waiting) return null
  const shown = open || full
  const says = shown ? threadOf(answers) : [], older = all || says.length <= THREAD_MAX ? 0 : says.length - THREAD_LAST
  const mine = said.filter((a) => a.by === USER_ANSWER_BY).length
  const tip = [said.length - mine > 0 && t(`에이전트 ${said.length - mine}`, `Agent ${said.length - mine}`), mine > 0 && t(`나 ${mine}`, `Me ${mine}`)].filter(Boolean).join(' · ')
  const count = t(`답변 ${said.length}`, `${said.length} ${said.length === 1 ? 'answer' : 'answers'}`)
  const dot = <span className="turn-dot" role="img" data-ui="새 답 점" aria-label={t('새 답: 답하거나 닫으면 사라집니다', 'New answer: it clears when you reply or close')} />
  const fold = <TextButton data-ui="대화 접기" aria-expanded onClick={() => onOpen(false)}>{t('접기', 'Fold')} ‹</TextButton>
  return <CardThread data-ui="기록 대화">
    {said.length > 0 && !shown && <button type="button" className="kcard-thread-line" data-ui="대화 접기" aria-expanded={false} data-tip={`${fresh ? `${t('새 답', 'New answer')} · ` : ''}${tip} · ${t('펼치기', 'Expand')}`} onClick={() => onOpen(true)}>
      {fresh && dot}{Icon.comment}{fresh ? <b>{count}</b> : count}{ended && <> · {t('답을 받지 못함', 'No answer came')}</>} ›</button>}
    {older > 0 && <div className="kcard-thread-line"><TextButton sm muted data-ui="이전 댓글 더 보기" onClick={() => setAll(true)}>{t(`이전 댓글 ${older}개 더 보기`, `Show ${older} earlier comments`)}</TextButton>{!full && <><span className="sp" />{fold}</>}</div>}
    {says.slice(older).map(({ item: a, notes }, i) => a.by === APP_BY ? <div key={i} className="kcard-thread-line is-wait">{a.body}</div>
      : <div key={i} className="kcard-thread-say" data-ui={a.by === USER_ANSWER_BY ? '사용자 글' : '에이전트 글'}>
        <div className="kcard-thread-head">{fresh && a === said.at(-1) && dot}{a.by === USER_ANSWER_BY ? <UserTag /> : <AgentTag by={a.by} />}<span className="kcard-when" title={a.at}>{answerWhen(a.at)}</span>{a === said[0] && !full && fold}</div>
        {/* 긴 답은 12줄까지 보이고 「더 보기 ▾」 (12/14 피드백 14:50) */}
        {full && said.length === 1 ? <AnswerBody answer={a} /> : <Clamp lines={12} ui="답 더 보기"><AnswerBody answer={a} /></Clamp>}
        <AppNotes texts={notes.map((x) => x.body)} />
      </div>)}
    {chat ? <RecordWorking chat={chat} /> : waiting && <div className="kcard-thread-line is-wait" role="status"><span className="name-tag"><AgentLogo agent={agentFace(waitingBy).kind ?? 'claude-code'} /></span>{t('답변 중…', 'Answering…')}</div>}
    {waitNote && !waiting && !chat && <div className="kcard-thread-line is-wait" role="status">{waitNote}</div>}
  </CardThread>
}

/**
 * 기록의 대화가 일하는 동안의 한 줄 (10/28 시안 1-3 → 12/1 「ㄴ (로고) 답변 중…」): 에이전트 로고 · 무엇을 하는지 · 걸린 시간, 오른쪽 멈추기(그 차례만 끊고 맥락은 남는다).
 * 허락을 기다리면 내 차례라 주황 점과 대화로 가는 링크
 */
function RecordWorking({ chat }: { chat: ChatRow }) {
  const rid = chat.rid
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h) }, [])
  const [stopping, setStopping] = useState(false)
  const wait = chat.state === 'waiting'
  const label = wait ? t('허락을 기다려요', 'Waiting for your permission') : chat.state === 'queued' ? t('차례를 기다리는 중', 'Waiting in line') : t('답변 중…', 'Answering…')
  const took = workedFor(chat.since, now)
  const kind = agentFace(chat.agent).kind
  return <div className={`kcard-thread-line record-working${wait ? ' wait' : ' is-wait'}`} role="status" data-ui="답 쓰는 중">
    {wait ? <span className="turn-dot" aria-hidden /> : kind && <span className="name-tag"><AgentLogo agent={kind} /></span>}
    {wait ? <TextButton onClick={() => openChatInSidebar(rid, chat.id)}>{label}</TextButton> : <span>{label}</span>}
    {took && <span className="kcard-when">· {took}</span>}
    <span className="sp" />
    <IconButton sm className="tip-end" data-ui="답 멈추기" data-tip={t('멈추기', 'Stop')} aria-label={t('멈추기', 'Stop')} disabled={stopping}
      onClick={() => { setStopping(true); void agentChatsApi.stop(chat.id).catch(() => undefined).finally(() => setStopping(false)) }}><span className="record-stop-sq" aria-hidden /></IconButton>
  </div>
}

/** 기록 파일에 적을 때 머리처럼 보이는 줄 앞에 붙인 \를 보일 때만 뗀다 */
const unguard = (s: string) => s.replace(/^\\(?=#{1,6} )/gm, '')

/**
 * 답 글과 고침 제안(바꿀 글 → 바꾼 글). 「노트에 적용」은 10/28 결정으로 없앴다: 에이전트의 노트 고침은 모두 수정 검토로 가서 고친 뒤 승인한다.
 * 그 전에 받은 답의 제안은 읽을 수 있게 그대로 보인다
 */
export function AnswerBody({ answer }: { answer: Answer }) {
  const { text, fixes } = useMemo(() => splitNoteFixes(answer.body), [answer.body])
  return <>
    {text && <MemoText text={text} />}
    {fixes.length > 0 && <div className="record-fixes" data-ui="고침 제안">
      {fixes.map((f, i) => <div className="record-fix" key={i}>
        <pre className="record-fix-before"><span className="record-fix-label">{t('바꿀 글', 'Text to replace')}{'\n'}</span>{unguard(f.before)}</pre>
        <pre className="record-fix-after"><span className="record-fix-label">{t('바꾼 글', 'Replacement')}{'\n'}</span>{unguard(f.after)}</pre>
      </div>)}
    </div>}
  </>
}

/** 적던 답: 다른 화면을 보고 와도 남는다 (보내면 지움, 앱을 다시 열면 없음). 키는 `<프로젝트>:<기록 id>` */
export const unsentReplies = keptDrafts('reply', str)

/** 답하기 입력란의 안내 글 */
const replyLabel = (asked: boolean) => asked ? t('에이전트에게 답하기', 'Answer the agent') : t('이어서 묻거나 덧붙이기', 'Ask more or add to it')

/** 질문 · 지시 아래 답하기 (10/15, 10/21 "이어 쓰기"에서 이름 바꿈). 에이전트가 물은 것이면 답이 되어 답함, 내가 쓴 것이면 다시 에이전트 차례 */
export function RecordReply({ keep, busy, asked, label: named, onReply, onCancel }: { keep: string; busy: boolean; asked: boolean; /** 처음 묻는 자리(할 일)의 이름 */ label?: string; onReply(text: string): Promise<boolean>; /** ↩로 연 입력란(접힌 목록)만: 바로 적고, 닫을 수 있다 */ onCancel?(): void }) {
  const [text, setText] = useState(() => unsentReplies.get(keep) ?? '')
  useEffect(() => { if (text) unsentReplies.set(keep, text); else unsentReplies.delete(keep) }, [keep, text])
  // 보내면 이 칸이 먼저 사라져(답하기 접힘 · 내 차례 풀림) setText가 닿지 않는다: 적던 글을 여기서 지운다
  const send = async () => { if (text.trim() && !busy && await onReply(text.trim())) { unsentReplies.delete(keep); setText('') } }
  return <div className="record-reply"><ComposeBox ui="이어 쓰기" value={text} onChange={setText} disabled={busy} placeholder={named ?? replyLabel(asked)} focus={!!onCancel} onCancel={onCancel}
    send={{ onSend: () => void send(), disabled: busy || !text.trim(), tip: t('답하기 (⌘↵)', 'Reply (⌘↵)') }} /></div>
}
