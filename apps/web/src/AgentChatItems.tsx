/** 에이전트 대화의 항목들: 줄 하나하나 · 할 일 · 바뀐 파일 줄 · 대화 머리 (AgentChats.tsx에서 나눔). 허락 · 계획 · 시안 카드는 AgentAskCards.tsx */
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBarSlot, useScreenBar } from './phone/screen'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, APP_RID, CENTRAL_RID, type Attach, type Chat, type ChatItem, type Todo } from './api'
import { LIBRARY_RID, sameNoteFile } from '@rw/core'
import { josa, t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { Mockups } from './Mockups'
import { qk } from './queries'
import type { RowChat } from './rowChat'
import { go } from './router'
import { StatusDot } from './parts/StatusDot'
import { secondsName } from './WorkLog'
import { ToolName } from './ToolName'
import { asksMe, fixesMe, inBackground, shownState } from './agentSeen'
import { openChangeFile } from './AgentChanges'
import { InlineEdits } from './InlineEdits'
import { useAgentEdits } from './projectQueries'
import { LIBRARY_SCOPE } from './SuggestionReview'
import { ReviewButton, ReviewCard } from './AgentReview'
import { MovedNote } from './AgentMoved'
import { ScreenCard } from './AgentScreenCard'
import { CentralBoardButton } from './CentralChat'
import { HostWho, hostWhoAt, MemberItem, RoomItem, RoomManage, SaidInRoom, useRoom, VerdictLog } from './CentralRoom'
import { useNarrow } from './phoneLayout'
import { Dialog } from './parts/Dialog'
import { useCloudLift } from './CloudChat'
import { DebateBrought, DebateEnd, DebateLine, DebateMember } from './Debate'
import { TRUST_NAME, type Fill } from './ChatComposer'
import { SentAttach, SentImage } from './appFiles'
import { contextName, tokensName } from './agentTokens'
import { UsageCard } from './AgentUsageCard'
import { FreshDialog, freshBlocked, freshTip } from './CentralFresh'
import { CommentSaidHead } from './CommentSaid'
import { commentKey } from './commentSpot'
import { copyChatLink } from './copyChatLink'
import { ARCHIVE_LATER, CommentTag, errorOf, isLive, STATE_NAME, stateName, waitLine, ChatStateMark, Delta, costName, CopyButton, TitleInput, useChatActions, useProjects } from './AgentChatParts'
import { ChatMark } from './PlaceMark'
import { ConfirmCard, ConfirmCardSpot, confirmCardPending } from './AgentConfirmCard'
import { AcceptCard, AcceptCardSpot, acceptCardPending } from './AgentAcceptCard'
import { OutsideCard, OutsideCardSpot, outsideCardPending } from './AgentOutsideCard'
import { ProposeCard, ProposeCardSpot, proposeCardPending } from './AgentProposeCard'
import { AccountCard, AccountCardSpot, accountCardPending } from './AgentAccountCard'
import { EnvCard, EnvCardSpot, envCardPending } from './AgentEnvCard'
import { InfoCard, InfoCardSpot, infoCardPending } from './AgentInfoCard'
import { FeedbackCard,FeedbackCardSpot, feedbackCardPending } from './AgentFeedbackCard'
import { GuideCard, GuideCardSpot, guideCardPending } from './AgentGuideCard'
import { ProjectCard, ProjectCardSpot, projectCardPending } from './AgentProjectCard'
import { SendCard, SendCardSpot, sendCardPending } from './AgentSendCard'
import { SettingCard, SettingCardSpot, settingCardPending } from './AgentSettingCard'
import { TalkHead, TalkNote, TurnsCard, TurnsCardSpot, turnsCardPending } from './AgentTalk'
import { StudyLine } from './StudyTalkLine'
import { TaskCard, TaskCardSpot, taskCardPending } from './AgentTaskCard'
import { CanonCard, CanonCardSpot, canonCardPending } from './AgentCanonCard'
import { TopicCard, TopicCardSpot, topicCardPending } from './AgentTopicCard'
import { Tag } from './parts/Tag'
import { specRoute, WorkLink, workName } from './specLink'
import { isWrongLine } from './studyModel'
import { QuestionCard } from './AgentQuestionCard'
import { Button, IconButton, TextButton } from './parts/Button'
import { type Ask, askPending, ASK_FOCUS } from './AgentAskFrame'
import { DOES_NAME, AskCard, PlanCard, hm, MockupCard } from './AgentAskCards'

/** 자동 허용 칸 이름 (권한 좁힘 줄) */
const AUTO_NAME: Record<'read' | 'run' | 'web', string> = { read: t('읽기', 'Read'), run: t('실행', 'Run'), web: t('웹 보기', 'Web') }

// ---------- 대화 줄들 ----------
// 생각 · 도구 묶음은 대화에 「과정 n」 한 줄로 접어 두고, 누르면 그 자리에서 펼친다 (WorkLog.tsx, 11/20)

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

function TodoMark({ s }: { s: Todo['state'] }) {
  if (s === 'completed') return <span className="ac-todo-mark done" role="img" aria-label={t('완료', 'Done')}>{Icon.check}</span>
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
        <span className="ac-bar-text">{todoCount(todos)}{now && (now.state === 'pending' ? t(` · 남음: ${now.text}`, ` · Left: ${now.text}`) : ` · ${now.text}`)}</span>
        <span className="muted">{open ? '▾' : '›'}</span>
      </button>
      {open && <TodoList todos={todos} />}
    </div>
  )
}

/** 노트 고침: 대화 안에는 한 줄(무엇을 · +n −n), 바뀐 곳은 오른쪽 칸과 수정 검토에서 */
function EditLine({ chat, it, onChanges }: { chat: RowChat; it: Extract<ChatItem, { kind: 'edit' }>; onChanges?(): void }) {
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

/** 작은 실수의 고침은 버전 기록에서 보므로 줄을 두지 않는다 (명세 136 5). 파일에 쓰지 않고 이 대화의 제안으로 남았을 때만 보인다 */
function SmallEditLine(p: Parameters<typeof EditLine>[0]) {
  const held = useAgentEdits(p.chat.rid === LIBRARY_RID ? LIBRARY_SCOPE : p.chat.rid).data?.suggestions
  return held?.some((s) => s.chat === p.chat.id && s.target.kind === 'note' && sameNoteFile(s.target.file, p.it.file)) ? <EditLine {...p} /> : null
}

function AttachChips({ chat, it: { attach, images, imageNames: names, pics } }: { chat: string; it: Extract<ChatItem, { kind: 'user' }> }) { // 남긴 파일이 있는 그림은 그림으로 (명세 186 PR 5). 그림은 파일 이름으로 (11/20: 「그림 1」이 이름처럼 읽혔다), 이름 없던 지시는 장수로
  if (!attach?.length && !images) return null
  return (
    <div className="ac-chips">
      {attach?.map((a, i) => <SentAttach key={i} a={a} chat={chat} />)}
      {pics?.length || names?.length ? (pics ?? names ?? []).map((_, i) => <SentImage key={`i${i}`} chat={chat} pic={pics?.[i]} name={names?.[i]} n={i + 1} />) : !!images && <Tag>{t(`그림 ${images}장`, `${images} image${images > 1 ? 's' : ''}`)}</Tag>}
    </div>
  )
}

type ResultItem = Extract<ChatItem, { kind: 'result' }>
/** 차례 끝 줄의 툴팁: 컨텍스트 · 처리한 토큰 · 비용 */
export const resultTip = (it: ResultItem) => [it.context && t('지금 에이전트가 들고 있는 앞 내용의 크기 / 압축 창 (끝의 버퍼에 닿으면 앞 내용을 압축합니다)', 'Earlier conversation the agent holds / the compaction window (earlier turns are compacted when it reaches the buffer at the end)'), it.tokens && t(`이번 차례에 처리한 토큰 ${tokensName(it.tokens.in + it.tokens.out)} (요청마다 앞 내용을 다시 읽은 몫까지 더한 값)`, `Tokens processed this turn ${tokensName(it.tokens.in + it.tokens.out)} (counts the earlier conversation re-read on every request)`), it.spent !== undefined ? costName(it.spent) : it.cost && costName(it.cost)].filter(Boolean).join('\n') || undefined
/** 차례 끝 줄의 글: ✓ 이번 차례 끝 · 시간 · 컨텍스트. bare = 답 말풍선 아래 정보 줄이라 잘 끝난 차례는 시간 · 컨텍스트만 (12/28) */
export const resultLine = (it: ResultItem, bare = false) => {
  const facts = [it.seconds !== undefined && secondsName(it.seconds), it.context ? `${t('컨텍스트', 'Context')} ${contextName(it.context, it.breakdown)}` : it.tokens && `${t('토큰', 'Tokens')} ${tokensName(it.tokens.in + it.tokens.out)}`]
  const end = !it.ok ? t('이번 차례 실패', 'Turn failed') : !bare && `✓ ${t('이번 차례 끝', 'Turn done')}`
  return [end, ...facts].filter(Boolean).join(' · ')
}

/** 끊긴 명령 한 줄의 글: 대화 줄과 끊긴 차례의 안내 말풍선(AgentStopped.tsx)이 함께 쓴다 */
export function CutCommand({ it }: { it: Extract<ChatItem, { kind: 'interrupted' }> }) {
  return <><ToolName tool={it.tool} /><span>{t('앱이 다시 켜지며 이 명령이 끊겼습니다 · 결과 모름', 'This command was cut off when the app restarted · result unknown')} · <code>{it.command}</code></span></>
}

/** 앱이 대화를 깨운 알림 한 줄. 끝난 터미널 명령이면 「결과」로 그 출력의 끝부분을 펼친다 (도구 줄 StepLine과 같은 모양, 1/1 피드백 13:38) */
function AutoLine({ it, when }: { it: Extract<ChatItem, { kind: 'user' }>; when: string }) {
  const [open, setOpen] = useState(false)
  const out = it.attach?.find((a) => a.kind === 'terminal')?.text
  return <>
    <li className="ac-note muted ac-auto" data-ui="자동 알림" title={`${when}\n${it.text}`}>
      <span className="ac-auto-text">{it.text}</span>
      {out && <TextButton sm className="ac-step-more" data-ui="터미널 결과 펼치기" aria-expanded={open} onClick={() => setOpen(!open)}>{t('결과', 'Result')} {open ? '▾' : '›'}</TextButton>}
    </li>
    {out && open && <li><pre className="ac-step-log mono">{out}</pre></li>}
  </>
}

export function ItemView({ chat, it, who, lastReview = false, docked, onError, onChanges, onRewind, onPass }: { chat: RowChat; it: Exclude<ChatItem, { kind: 'step' | 'think' }>; who?: ReturnType<typeof hostWhoAt>; lastReview?: boolean; docked?: boolean; onError(m: string): void; onChanges?(): void; onRewind?(point: string): void; onPass?(text: string): void }) {
  const when = new Date(it.at).toLocaleString()
  switch (it.kind) {
    // 중앙을 저절로 깨운 알림은 옅은 한 줄 (11/19: 진행은 작업 현황에서 보고, 대화에는 짧게)
    case 'user': return isWrongLine(it) ? <li className="ac-solved-line" data-ui="틀린 답" title={when}><span>{it.text}</span></li> : it.auto ? <AutoLine it={it} when={when} /> : it.relayed ? (
      // 중앙이 전한 말 (11/30 사용자 결정 시안 C-B-B 1절): 내 말풍선과 같은 부품을 왼쪽에, 머리 「중앙이 전함 · 시각」. 되돌리기는 없다
      <li className="ac-relayed" data-ui={it.from ? '다른 대화가 전함' : it.outside ? '앱 밖 에이전트가 전함' : '중앙이 전함'} title={when}>
        <div className="ac-relay-head">{it.from ? <TalkHead from={it.from} at={it.at} /> : <>{it.outside ? t(`앱 밖 에이전트가 전함 · ${it.outside}`, `Relayed by an agent outside the app · ${it.outside}`) : t('중앙이 전함', 'Relayed by Central')} · {hm(it.at)}</>}</div>
        <div className="ac-me relayed"><MemoText text={it.text} /><AttachChips chat={chat.id} it={it} /><Mockups text={it.text} chat={chat.id} /><CopyButton text={it.text} /></div>
      </li>
    ) : (() => {
      const said = <>
        {chat.rid === CENTRAL_RID ? <SaidInRoom text={it.text} /> : <MemoText text={it.text} />}
        <AttachChips chat={chat.id} it={it} /><Mockups text={it.text} chat={chat.id} /><CopyButton text={it.text} />
        {it.point && onRewind && !isLive(chat.state) && (
          <IconButton sm muted className="ac-rewind" data-ui="여기로 되돌리기" data-tip={t('여기로 되돌리기', 'Rewind to here')} aria-label={t('여기로 되돌리기', 'Rewind to here')} onClick={() => onRewind(it.point!)}>{Icon.revert}</IconButton>
        )}
      </>
      // 「수정 검토」의 댓글로 온 말 (12/28 시안 comment-receiver-3): 말풍선 위에 어느 노트의 댓글인지와 돌아가는 링크, 안에 그 문단
      return it.comment ? <li className="ac-said" data-ui="댓글로 온 말" data-comment={commentKey(it.comment)} title={when}>
        <CommentSaidHead mark={it.comment} at={it.at} />
        <div className="ac-me">{it.comment.quote && <div className="kcard-quote"><MemoText text={it.comment.quote} /></div>}{said}</div>
      </li> : it.record ? <li className="ac-said" data-ui="기록에서 온 말" title={when}>
        {/* 기록 카드에서 쓴 말 (12/28): 답이 그 기록에도 달린다. 대화에 바로 쓴 말의 답은 달리지 않아 갈라 보인다 */}
        <div className="ac-relay-head"><span className="ico" aria-hidden>{Icon.comment}</span><span>{t('기록에서', 'From a record')} · {hm(it.at)}</span></div>
        <div className="ac-me">{said}</div>
      </li> : <><li className="ac-me" data-ui="내 지시" title={when}>{said}</li><DebateBrought chat={chat} it={it} /></>
    })()
    case 'text': return <li className={`ac-text${it.sub ? ' sub' : ''}`} data-ui="에이전트 글" data-at={it.sub ? undefined : it.at} title={when}>{who && <HostWho votes={who} />}{it.sub && <span className="muted ac-hint">{t('하위 에이전트', 'Subagent')}</span>}<MemoText text={it.text} /><Mockups text={it.text} chat={chat.id} /><CopyButton text={it.text} /></li>
    // 답할 카드는 입력란 위(AgentAskDock.tsx)에서 답하고, 이 자리에는 한 줄만 (11/30 시안 2절 안 A)
    case 'ask': return docked && askPending(it) ? <AskSpot it={it} /> : it.questions ? <QuestionCard chat={chat} it={it} onError={onError} /> : it.mockup ? <MockupCard chat={chat} it={it} onError={onError} /> : it.plan !== undefined ? <PlanCard chat={chat} it={it} onError={onError} /> : <AskCard chat={chat} it={it} onError={onError} />
    // 피드백 카드 (12/1): 답하기 전에는 입력란 위에서 답하고 이 자리에는 한 줄, 답한 뒤에는 접힌 한 줄
    case 'feedback': return docked && feedbackCardPending(it) ? <FeedbackCardSpot it={it} /> : <FeedbackCard chat={chat} it={it} onError={onError} />
    case 'project': return docked && projectCardPending(it) ? <ProjectCardSpot it={it} /> : <ProjectCard chat={chat} it={it} onError={onError} />
    case 'send': return docked && sendCardPending(it) ? <SendCardSpot it={it} /> : <SendCard chat={chat} it={it} onError={onError} />
    case 'talk': return <TalkNote it={it} />
    case 'turns': return docked && turnsCardPending(it) ? <TurnsCardSpot it={it} /> : <TurnsCard chat={chat} it={it} onError={onError} />
    case 'confirm': return docked && confirmCardPending(it) ? <ConfirmCardSpot it={it} /> : <ConfirmCard chat={chat} it={it} onError={onError} />
    case 'env': return docked && envCardPending(it) ? <EnvCardSpot it={it} /> : <EnvCard chat={chat} it={it} />
    case 'outside': return docked && outsideCardPending(it) ? <OutsideCardSpot it={it} /> : <OutsideCard chat={chat} it={it} />
    case 'propose': return docked && proposeCardPending(it) ? <ProposeCardSpot it={it} /> : <ProposeCard chat={chat} it={it} />
    case 'account': return docked && accountCardPending(it) ? <AccountCardSpot it={it} /> : <AccountCard chat={chat} it={it} />
    case 'accept': return docked && acceptCardPending(it) ? <AcceptCardSpot it={it} /> : <AcceptCard chat={chat} it={it} />
    case 'info': return docked && infoCardPending(it) ? <InfoCardSpot it={it} /> : <InfoCard chat={chat} it={it} onError={onError} />
    case 'guide': return docked && guideCardPending(it) ? <GuideCardSpot rid={chat.rid} it={it} /> : <GuideCard chat={chat} it={it} onError={onError} />
    case 'topic': return docked && topicCardPending(it) ? <TopicCardSpot it={it} /> : <TopicCard chat={chat} it={it} onError={onError} />
    case 'canon': return docked && canonCardPending(it) ? <CanonCardSpot it={it} /> : <CanonCard chat={chat.id} it={it} />
    case 'newtask': return docked && taskCardPending(it) ? <TaskCardSpot it={it} /> : <TaskCard chat={chat} it={it} />
    case 'setting': return docked && settingCardPending(it) ? <SettingCardSpot it={it} /> : <SettingCard chat={chat} it={it} onError={onError} />
    case 'study': return <StudyLine chat={chat.id} it={it} />
    case 'screen': return <li className="ac-text" data-ui="조립한 카드 줄" title={when}><ScreenCard chat={chat.id} it={it} /></li>
    case 'moved': return <MovedNote chat={chat} it={it} onError={onError} />
    case 'todos': return null
    case 'edit': return it.small ? <SmallEditLine chat={chat} it={it} onChanges={onChanges} /> : <EditLine chat={chat} it={it} onChanges={onChanges} />
    case 'blocked': return <li className="ac-note" data-ui="막은 일"><ToolName tool={it.tool} /><span>{t('막음', 'Blocked')} · {it.reason}</span></li>
    case 'bypass': return <li className="ac-note" data-ui="우회 실행" title={when}><ToolName tool="Bash" /><span>{it.how === 'once' ? t('허락으로 우회 (한 번)', 'Bypassed with permission (once)') : t('허락으로 우회 (이 대화에서 늘)', 'Bypassed with permission (always in this conversation)')} · <code>{it.command}</code></span></li>
    case 'result': return <li className="ac-note muted" data-ui="차례 끝" title={resultTip(it)}>{resultLine(it)}</li>
    case 'error': return <li className="ac-note error-text" data-ui="대화 오류">! {it.text}</li>
    // 에이전트 프로그램의 알림 (12/28): 답변과 따로 옅은 한 줄
    case 'notice': return <li className="ac-note muted" data-ui="에이전트 프로그램 알림" title={when}><span className="ac-note-lines">{it.warn ? `${t('경고', 'Warning')} · ` : ''}{it.text}</span></li>
    // 앱이 다시 켜지며 결과 없이 끊긴 명령: 오류가 아니라 옅은 앱 줄 (11/30, 서버 agentInterrupted.ts)
    case 'interrupted': return <li className="ac-note muted" data-ui="끊긴 명령" title={when}><CutCommand it={it} /></li>
    case 'side': return (
      <li className="ac-sideq" data-ui="곁 질문" title={when}>
        <div className="muted ac-hint">{t('곁 질문', 'Side question')} · {it.q}</div>
        {it.answer ? <MemoText text={it.answer} /> : it.error ? <span className="error-text">! {it.error}</span> : <span className="muted">{t('답하는 중…', 'Answering…')}</span>}
      </li>
    )
    case 'usage': return <UsageCard it={it} title={when} />
    case 'review': return <ReviewCard chat={chat} it={it} last={lastReview} onPass={onPass} onError={onError} />
    case 'member': return it.stage ? <DebateMember it={it} /> : <MemberItem it={it} />; case 'room': return <RoomItem it={it} />; case 'debate': return <DebateLine it={it} onPass={onPass} />
    // 설정을 좁혀 이 대화의 권한도 좁힘 (12/1, 서버 agentTrustNarrow.ts): 옅은 한 줄
    case 'narrowed': return (
      <li className="ac-note muted" data-ui="권한 좁힘" title={when}>
        {it.trust !== it.from ? t(`설정이 바뀌어 이 대화의 권한을 「${TRUST_NAME[it.trust]}」${josa(TRUST_NAME[it.trust], '로')} 좁혔습니다`, `Settings changed: this conversation's permission narrowed to "${TRUST_NAME[it.trust]}"`) : t('설정이 바뀌어 이 대화의 권한을 좁혔습니다', 'Settings changed: this conversation\'s permission narrowed')}
        {it.off?.length ? ` · ${t('자동 허용 끔', 'Auto-allow off')}: ${it.off.map((k) => AUTO_NAME[k]).join(' · ')}` : ''}
      </li>
    )
    case 'compact': return (
      <li className="ac-note muted" data-ui="앞 내용 요약" title={when}>
        {it.auto ? t('앞 내용을 압축해 이어 갑니다', 'Compacted earlier messages to keep going') : t('앞 내용을 압축했습니다', 'Compacted earlier messages')}
        {it.before > 0 && ` · ${t('컨텍스트', 'Context')} ${tokensName(it.before)}${it.after !== undefined ? ` → ${tokensName(it.after)}` : ''}`}
      </li>
    )
  }
}

// ---------- 대화 하나 ----------

/** 머리줄 맨 왼쪽의 ‹: 대화 목록으로 (12/26 피드백) */
export const BackToList = ({ tip = t('대화 목록', 'Conversations'), onClick }: { tip?: string | undefined; onClick(): void }) => (
  <IconButton sm data-ui="대화 목록으로" data-tip={tip} aria-label={t('대화 목록으로', 'Back to conversations')} onClick={onClick}>{Icon.back}</IconButton>
)

/**
 * 대화의 머리: 한 줄 머리줄(36px, 옆 칸 머리줄과 아래 선이 한 줄) ‹ · 상태 점 · 이름, 오른쪽 +n −n 바뀐 곳 · 검토 · ⋯(보관 · 지우기).
 * 예전 둘째 줄(프로젝트 · 범위 · PR · 컴퓨터 · 계정 · 컨텍스트)은 오른쪽 사이드바 「이 대화」의 기본정보로 옮겼다(11/30 시안 chat-screen 1절 안 C).
 * 오른쪽 사이드바 패널(compact)은 레일이 없어 도구 단추(ChatTools.tsx, tools로 받음)로 같은 칸을 연다 (2027-01-01, 전에는 ⓘ로 기본정보만)
 */
export function ChatHead({ chat, onBack, back, mark: place, onWide, more, pane, onPane, onDeleted, onSaved, onError, compact = false, tools, onRecord }: {
  chat: Chat
  onBack?(): void
  /** ‹의 툴팁 */
  back?: string
  /** 오른쪽 사이드바 (2027-01-01 「머리줄 하나」): 제목 앞에 대화가 열린 곳, 제목을 누르면 넓게 보기, ⋯에 더하는 일 */
  mark?: ReactNode
  onWide?(): void
  more?: MoreItem[]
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
  const [fresh, setFresh] = useState(false)
  const remove = async () => { if (await actions.remove()) onDeleted() }
  const archiveLater = async (on: boolean) => {
    try {
      const got = await agentChatsApi.archiveWhenDone(chat.id, on)
      client.setQueryData(qk.agentChat(chat.id), got)
      void client.invalidateQueries({ queryKey: qk.agentChats })
      onSaved(got.archived ? t('보관함에 넣었습니다', 'Archived') : on ? t('일이 끝나면 보관합니다', 'Archives when the work is done') : t('끝나도 보관하지 않습니다', 'Stays in the list when done'))
    } catch (e) { onError(errorOf(e)) }
  }
  const archive = async (v: boolean) => {
    try {
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.archive(chat.id, v))
      void client.invalidateQueries({ queryKey: qk.agentChats })
      onSaved(v ? t('보관함에 넣었습니다', 'Archived') : t('보관함에서 꺼냈습니다', 'Unarchived'))
    } catch (e) { onError(errorOf(e)) }
  }
  const [added, removed] = chat.items.reduce(([a, r], i) => (i.kind === 'edit' ? [a + i.added, r + i.removed] : [a, r]), [0, 0])
  // 사용자 차례는 서버가 준 wait · asks로 (예전에는 늘 wait를 넘겨, 끝난 대화도 기다리는 이름으로 보였다). 이름은 「사용자 대기」 하나, 툴팁에 기다리는 것
  const sname = stateName(chat)
  const tip = [sname, waitLine(chat.waiting)].filter(Boolean).join(' · ')
  // 상태는 제목 앞 점 하나 (11/30 화면 결정 2a A: 대화 목록 줄과 같은 자리, 이름은 가리키면). 차례가 끝난 대화는 점이 없고 옆의 해결 아이콘이 그 뜻
  const shown = shownState(chat)
  const projects = useProjects(), slot = useBarSlot()
  const mark = asksMe(chat) || fixesMe(chat) ? <span className="turn-dot" role="img" aria-label={tip} title={tip} />
    : shown === 'running' || shown === 'waiting' || shown === 'error' ? <ChatStateMark state={shown} name={!compact && inBackground(chat) ? STATE_NAME.running : tip} /> : null
  const fresher = fresh && <FreshDialog chat={chat} onClose={() => setFresh(false)} />
  // 폰의 대화 화면 (2027-01-02 사용자 승인 시안 phone-v2): 머리줄은 폰 머리줄 한 줄뿐이다. 늘 보일 것만 그 줄에 그리고, 나머지는 ⋯ 시트에 (HeadMore · ChatToolsSheet)
  if (slot && !compact) return (<>
    {createPortal(<>{mark}{chat.rid === CENTRAL_RID && <CentralBoardButton narrowOnly />}{!chat.machine && <DebateEnd chat={chat} onError={onError} />}</>, slot)}
    {renaming && <div className="ac-head" data-ui="대화 헤더"><TitleInput value={chat.title} onDone={(v) => { setRenaming(false); if (v !== null) void actions.rename(v) }} /></div>}
    {tools}
    {!chat.machine && <HeadMore inBar chat={chat} live={live} more={more} onRename={() => setRenaming(true)} onArchive={(v) => void archive(v)} onArchiveLater={(on) => void archiveLater(on)} onFresh={() => setFresh(true)} onRemove={() => void remove()} onRecord={onRecord} onError={onError} />}
    {fresher}
  </>)
  return (<>
    <div className="ac-head" data-ui="대화 헤더">
      {onBack && <BackToList tip={back} onClick={onBack} />}
      <div className="ac-head-what">
        <div className="ac-title-row">
          {mark && <span className="ac-line-dot" data-ui="대화 상태 점">{mark}</span>}
          {/* 이 대화가 어느 영역 것인지 제목 앞에 보인다 (12/8 사용자, #938. 오른쪽 사이드바는 머리줄이 하나가 된 2027-01-01부터 mark로) */}
          {compact ? place : <ChatMark rid={chat.rid} projects={projects} />}
          {renaming ? <TitleInput value={chat.title} onDone={(v) => { setRenaming(false); if (v !== null) void actions.rename(v) }} />
            : <div className="ac-title" title={chat.title}>{onWide ? <TextButton inherit data-ui="패널 제목 넓게 보기" onClick={onWide}>{chat.title}</TextButton> : chat.title}</div>}
          {chat.comment && !renaming && <CommentTag />}
          {/* 맡은 명세, 없으면 PR (명세 133). 좁은 패널에서는 도구 › 이 대화의 기본정보에 */}
          {!compact && !renaming && <WorkLink c={chat} className="ac-title-link" />}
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
      {chat.machine ? more && <MoreMenu small ui="대화 더 보기" items={more} /> : <HeadMore chat={chat} live={live} more={more} onRename={() => setRenaming(true)} onArchive={(v) => void archive(v)} onArchiveLater={(on) => void archiveLater(on)} onFresh={() => setFresh(true)} onRemove={() => void remove()} onRecord={onRecord} onError={onError} />}
    </div>
    {fresher}</>)
}

/**
 * 대화 머리줄 ⋯. 중앙(central)은 보관 대신 「새로 시작」(12/1 사용자 결정 「중앙은 보관을 빼고 새로 시작 하나만」), 보관함의 옛 중앙은 꺼내지 않고 읽기 · 지우기만.
 * 프로젝트의 주 대화와 물러난 옛 주 대화도 같다 (12/15 사용자 「중앙 대화와 동일하게」)
 */
function HeadMore({ inBar = false, chat, live, more = [], onRename, onArchive, onArchiveLater, onFresh, onRemove, onRecord, onError }: { chat: Chat; live: boolean; more?: MoreItem[] | undefined;onRename(): void; onArchive(v: boolean): void; onArchiveLater(on: boolean): void; onFresh(): void; onRemove(): void; onRecord?(): void; onError(m: string): void; /** 폰의 대화 화면: 메뉴 대신 폰 머리줄의 ⋯ 시트에 줄을 준다 */ inBar?: boolean }) {
  const lift = useCloudLift(chat, onError)
  // 좁은 화면과 폰에는 오른쪽 칸이 없다: 방의 사람 · 권한 · 초대를 창으로 연다
  const room = useRoom(), narrow = useNarrow(), [manage, setManage] = useState(false)
  const archived = !!chat.archived, main = !!chat.main, central = chat.rid === CENTRAL_RID || main || !!chat.oldMain, blocked = freshBlocked(chat)
  const items: MoreItem[] = [
    ...(inBar && (chat.spec ?? chat.pr) ? [{ label: workName(chat) ?? '', ui: chat.spec ? '맡은 명세' : '대화 PR', onClick: () => { if (chat.spec) go(specRoute(chat.spec)); else window.open(chat.pr?.url, '_blank', 'noreferrer') } }] : []),
    ...more,
    { label: t('제목 바꾸기', 'Rename'), ui: '대화 제목 바꾸기', onClick: onRename },
    { label: t('링크 복사', 'Copy link'), ui: '대화 링크 복사', onClick: () => void copyChatLink(chat) },
    ...onRecord ? [{ label: t('기록으로 남기기', 'Keep as a record'), ui: '기록으로 남기기', onClick: onRecord }] : [],
    ...lift,
    ...narrow && room && !archived && chat.rid === CENTRAL_RID ? [{ label: t('단체방 · 토론', 'Group room and debate'), ui: '단체방 창 열기', onClick: () => setManage(true) }] : [],
    ...central
      ? archived ? [] : [{ label: t('새로 시작', 'Start fresh'), ui: main ? '주 대화 새로 시작 메뉴' : '중앙 새로 시작 메뉴', disabled: !!blocked, tip: blocked ?? freshTip(chat), onClick: onFresh }]
      // 일하는 중이면 끝난 뒤에 보관하게 표시한다 (할 일 101)
      : !archived && (live || inBackground(chat)) ? [{ label: chat.archiveLater ? t('끝나면 보관 취소', 'Do not archive when done') : ARCHIVE_LATER(), ui: '끝나면 보관', onClick: () => onArchiveLater(!chat.archiveLater) }]
      : [{ label: archived ? t('보관함에서 복원', 'Restore') : t('보관함에 넣기', 'Archive'), onClick: () => onArchive(!archived) }],
    { label: t('삭제', 'Delete'), ui: '대화 지우기', danger: true, disabled: live || !archived, tip: !archived ? t('보관함에 넣은 대화만 지웁니다', 'Only archived conversations can be deleted') : undefined, onClick: onRemove },
  ]
  useScreenBar(inBar ? { title: chat.title, items } : null)
  return <>{!inBar && <MoreMenu small ui="대화 더 보기" menuUi="대화 더 보기 항목" items={items} />}
  {manage && <Dialog ui="단체방" title={t('단체방 · 토론', 'Group room and debate')} onClose={() => setManage(false)} footer={<Button onClick={() => setManage(false)}>{t('닫기', 'Close')}</Button>}><RoomManage chat={chat} /><VerdictLog /></Dialog>}</>
}

/** 입력란 위: 도는 동안 보낸 말 (다음 차례에 읽는다). 연필은 빼서 입력란으로, ×는 빼기 */
export function QueuedBar({ chat, onEdit, onError }: { chat: Chat; onEdit(f: Omit<Fill, 'n'>): void; onError(m: string): void }) {
  const client = useQueryClient()
  const queued = chat.items.filter((i): i is Extract<ChatItem, { kind: 'user' }> => i.kind === 'user' && !!i.queued)
  if (!queued.length) return null
  const unqueue = async (i: number, at: string) => {
    try { const r = await agentChatsApi.unqueue(chat.id, i, at); client.setQueryData(qk.agentChat(chat.id), r.chat); return r } catch (e) { onError(errorOf(e)); return null }
  }
  return (
    <div className="ac-bar" data-ui="다음에 보냄">
      {queued.map((q, i) => (
        <div key={q.at + i} className="ac-bar-line ac-queued">
          <span className="muted ac-queued-h">{t('다음에 보냄', 'Sends next')}</span>
          <span className="ac-bar-text" title={q.text}>{q.text}</span>
          <IconButton sm data-ui="기다리는 지시 고치기" data-tip={t('입력란에서 수정', 'Edit in the input')} aria-label={t('수정', 'Edit')} onClick={async () => { const r = await unqueue(i, q.at); if (r) onEdit({ text: q.text, attach: q.attach, images: r.images }) }}>{Icon.pencil}</IconButton>
          <IconButton sm data-ui="기다리는 지시 빼기" data-tip={t('제거', 'Remove')} aria-label={t('제거', 'Remove')} onClick={() => void unqueue(i, q.at)}>{Icon.x}</IconButton>
        </div>
      ))}
    </div>
  )
}
