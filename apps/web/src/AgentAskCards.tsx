/** 허락 · 계획 · 시안 카드 (AgentChatItems.tsx에서 나눔: 작업 현황 CentralBoardAsk.tsx도 써서 대화 줄을 거꾸로 부르지 않게) */
import { useEffect, useState } from 'react'
import { CENTRAL_RID } from './api'
import { forgetKept, useKept } from './keptEdit'
import { t } from './i18n'
import { MemoText } from './memo'
import { Mockups } from './Mockups'
import { RestoredLine, unchanged } from './AgentAskRestored'
import { HeavyType, heavyReady } from './AgentAskHeavy'
import { AutoDefaultLine } from './AgentAskAutoDefault'
import { AskBox, AskHead, AskWhy, FolderLine } from './AgentAskParts'
import { prCommentParts, unreadAsk } from '@rw/core'
import { askReason } from './askReason'
import { ToolName } from './ToolName'
import { TRUST_NAME } from './ChatComposer'
import { CopyButton } from './AgentChatParts'
import { CardActions, CardLabel } from './parts/Card'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'
import { Choices, useAnswer, type Ask, type CardProps, AskFrame, askScope } from './AgentAskFrame'

const answeredName = (it: Ask): string => {
  if (it.replaced) return t('새 계획으로 바뀜', 'Replaced by a newer plan')
  if (it.left) return t('묻지 않고 남겨 둠', 'Left without asking')
  if (it.expired) return t('답하기 전에 멈춤', 'Stopped before an answer')
  if (it.plan !== undefined) {
    if (it.answer === 'deny') return t('계획을 고쳐 달라고 함', 'Asked to revise the plan')
    return it.mode ? t(`계획 승인함 · ${TRUST_NAME[it.mode]}`, `Plan approved · ${TRUST_NAME[it.mode]}`) : t('계획 승인함', 'Plan approved')
  }
  return it.answer === 'allow' ? t('허락함', 'Allowed') : it.answer === 'always' ? it.untilMerge ? t('PR을 합칠 때까지 허락함', 'Allowed until the PR is merged') : t('이 대화에서 늘 허락함', 'Always allowed here') : t('거절함', 'Declined')
}

/** 「늘」 버튼 말: 토글이 있는 일은 그 토글을 켠다고, 실행은 그 프로그램을 */
const ALWAYS_NAME: Partial<Record<NonNullable<Ask['does']>, string>> = {
  read: t('네, 읽기는 늘 (자동 허용 켜기)', 'Yes, always for reading (turn on auto)'),
  edit: t('네, 편집은 늘 (편집 자동)', 'Yes, always for edits (Auto edit)'),
  web: t('네, 웹 보기는 늘 (자동 허용 켜기)', 'Yes, always for the web (turn on auto)'),
}
/** 보호 경로 카드는 그 파일만, 이 대화의 PR을 합칠 때까지 (12/27 시안 protected-once) */
const alwaysName = (it: Ask) => it.untilMerge ? t('허락 · PR을 합칠 때까지 이 파일은 묻지 않기', 'Allow, and do not ask for this file until the PR is merged') : (it.does && ALWAYS_NAME[it.does]) || (it.does === 'run' ? t('네, 이 대화에서 이 프로그램은 늘', 'Yes, always for this program here') : t('네, 이 대화에서 이것은 늘', 'Yes, always for this in this conversation'))
export const DOES_NAME: Record<NonNullable<Ask['does']>, string> = { read: t('읽기', 'Read'), edit: t('편집', 'Edit'), delete: t('삭제', 'Delete'), run: t('실행', 'Run'), web: t('웹 보기', 'Web'), outside: t('외부', 'Outside') }

export function AskCard({ chat, it, onError, dock, pager }: CardProps) {
  const { busy, answer } = useAnswer(chat, it.id, onError)
  // 앱이 다시 켜진 뒤의 카드: 바뀐 것이 있거나 아직 세는 중이면 「늘」을 숨기고, 허락은 에이전트가 바뀐 것을 보고 다시 판단한다
  const changed = !!it.restored && !unchanged(it.since)
  const done = !!it.answer
  const reason = done ? undefined : askReason(it)
  // 무거운 허락: 칠 문장 칸의 글. 맞을 때만 단추 줄의 「허락」이 눌린다
  // 치던 글은 다른 카드 · 대화를 보고 와도 남고, 답했거나 닫힌 카드의 것은 지운다 (12/23)
  const scope = askScope(chat.id, it.id)
  const [typed, setTyped] = useKept(scope, 'typed', '')
  useEffect(() => { if (done) forgetKept(scope) }, [done, scope])
  const heavyOk = !!it.heavy && heavyReady(it.heavy, typed, busy)
  // 앱이 지울 것을 다 읽어 「삭제」 상자로 보인 카드는 문장 대신 「n개 삭제」 버튼 한 번 (12/25 사용자 결정). 서버도 같은 조건(targets)으로 받는다
  const shown = !!it.heavy && !!it.targets?.length
  // 중앙의 우회 카드 (agentPolicy.ts bypassAsk): 요약이 앱이 적은 사실 세 줄(명령 · 까닭 · 폴더)이고 까닭이 곧 에이전트의 설명이라 접지 않는다 (12/25 검토 2).
  // 웹이 받는 것에 우회 표시가 따로 없어, 중앙 대화 · 하는 일 없음 · 끝의 「까닭」 「폴더」 줄 모양으로 가린다
  const appFacts = chat.rid === CENTRAL_RID && !it.does && /\n(까닭|Why): [^\n]*\n(폴더|Folder): [^\n]*$/.test(it.summary)
  // 에이전트의 설명이 있는 카드 (12/23 시안 permit-one-press): 설명 · 묻는 까닭을 먼저, 명령은 접어 둔다
  const told = !!it.told && !appFacts
  // 「늘」을 고를 수 있는 카드: 접어도 명령 첫 줄은 보인다. 무엇을 늘 허락하는지 보지 않고 누르지 않게 (12/25 검토 1)
  const always = !it.heavy && (!it.once || !!it.untilMerge) && !changed
  // PR 댓글 (1/2 사용자 결정, 시안 pr-comment-a-press): 올라갈 글 전문을 접지 않고 보이는 대신 문장 없이 버튼 한 번. 글이 길어도 다 보인 뒤에 단추가 온다
  const post = it.tool === 'pr_comment' ? prCommentParts(it.summary) : undefined
  return (
    <AskFrame dock={dock} kind="permit" done={done} ui="허락 카드" className="ac-ask"
      top={done ? <>
        <CardLabel>{answeredName(it)}</CardLabel>
        {it.does && <Tag>{DOES_NAME[it.does]}</Tag>}
        <ToolName tool={it.tool} className="kcard-m kcard-fixed ac-tool" />
        {/* 답한 뒤 접힌 한 줄: 명령은 덧붙임 자리에 말줄임으로 (전문은 툴팁) */}
        <code className="kcard-m ac-ask-sum one" title={it.summary}>{it.summary}</code>
      </> : <AskHead kind="permit" pager={pager} src={<ToolName tool={it.tool} className="" />}
        q={post ? t('PR에 댓글을 올려도 될까요?', 'Post this comment on the pull request?') : it.heavy ?t('되돌릴 수 없는 일을 해도 될까요?', 'Allow something that cannot be undone?') : unreadAsk(it) ? t('앱이 다 읽지 못한 명령을 실행해도 될까요?', 'Run a command the app could not fully read?') : it.tool === 'Bash' ? t('명령을 실행해도 될까요?', 'Run this command?') : t('이 일을 해도 될까요?', 'Allow this?')} />}>
      {/* 에이전트의 설명 (12/23 시안 permit-one-press): 에이전트가 명령에 적은 한 문장을 맨 위에, 묻는 까닭은 그 아래, 명령은 접어 둔다.
          설명은 에이전트가 적은 말이라 참고로만. 묻는 까닭과 칠 문장은 앱이 정한다. 설명이 없으면 이유 줄 · 명령 상자를 그대로 보인다 */}
      {!done && told && <AskBox label={t('에이전트의 설명', "Agent's description")} ui="에이전트 설명">
        <div className="ac-told">{it.told}</div>
        {reason && <AskWhy>{t('묻는 까닭', 'Why it asks')}: {reason}</AskWhy>}
        {!shown && <AskSummary text={it.summary} folded head={always} {...(it.does && { kind: DOES_NAME[it.does] })} />}
      </AskBox>}
      {/* 이유 줄 (12/23): 명령보다 먼저, 앱이 왜 묻는지 한 문장 */}
      {!told && reason && <AskWhy>{t('묻는 까닭', 'Why it asks')}: {reason}</AskWhy>}
      {/* 내용 상자: 하는 일(읽기 · 편집 · 삭제 …)과 명령 */}
      {/* 지울 것을 사실로, 상자 이름은 하는 일(삭제) (파일 이름 · 경로 · 폴더의 파일 수 · 노트 제목). 접지 않는다. 명령은 그 아래 */}
      {!done && shown && <AskBox label={it.does && DOES_NAME[it.does]} ui="지울 것">{it.targets!.map((x) => <FolderLine key={x.path} path={x.path} file={!x.dir} {...(x.title && { name: x.title })} {...(x.dir && x.files !== undefined && { tag: x.files >= 1000 ? t('파일 1000개 넘음', 'over 1000 files') : t(`파일 ${x.files}개`, `${x.files} files`) })} />)}</AskBox>}
      {/* 지울 것 상자가 있으면 그 상자가 하는 일(삭제)을 이름으로 갖고, 명령 상자는 「명령」 (12/25 사용자 「이름이 겹친다」). 설명이 있으면 명령은 접혀 있다 */}
      {!done && post && <>
        <AskBox label={t('받는 PR', 'Pull request')} ui="댓글 받는 PR">{post.to}</AskBox>
        <AskBox label={t('댓글 전문', 'Whole comment')} ui="올릴 댓글"><div className="ac-post">{post.body}</div></AskBox>
      </>}
      {!done && !post && (!told || shown) && <AskBox label={shown ? t('명령', 'Command') : it.does && DOES_NAME[it.does]}><AskSummary text={it.summary} folded={!!told} /></AskBox>}
      {it.note && <div className="muted ac-hint">{t('한 말', 'Said')}: {it.note}</div>}
      {/* 문장을 쳐서 허락한 카드는 그 문장을 명령 아래에 남긴다 (12/9 할 일 31) */}
      {done && it.typed && <div className="muted ac-hint" data-ui="친 허락 문장">{t('친 문장', 'Typed')}: {it.typed}</div>}
      {!done && <RestoredLine it={it} />}
      {!done && it.heavy && !shown && <HeavyType target={it.heavy} typed={typed} onTyped={setTyped} ok={heavyOk} onEnter={() => void answer('allow', { typed })} />}
      {!done && (
        <Choices busy={busy}
          choices={shown ? [{ label: t(`${it.targets!.length}개 삭제`, `Delete ${it.targets!.length}`), ui: '삭제 허락 버튼', danger: true, run: () => void answer('allow') }]
          : it.heavy ? [{ label: t('허락', 'Allow'), ui: '무거운 허락 버튼', disabled: !heavyOk, run: () => void answer('allow', { typed }) }] : [
            { label: changed ? t('허락 · 변경사항을 보고 다시 판단', 'Allow, but re-check what changed first') : post ? t('댓글 올리기', 'Post comment') : t('허락', 'Allow'), ui: '허락 버튼', noKey: !!post, run: () => void answer('allow', post && { seen: post.body }) },
            // 삭제 · 외부는 「늘」 없이 한 번씩 (되돌리기 어려워서). 다시 켠 뒤에는 바뀐 것이 없을 때만
            ...(!always ? [] : [{ label: alwaysName(it), ui: '늘 허락 버튼', run: () => void answer('always') }]),
          ]}
          say={{ keep: askScope(chat.id, it.id), label: t('거절 · 이유 쓰기', 'Decline with a reason'), placeholder: t('어떻게 하라고 할까요? (비워 두면 그냥 거절)', 'What should it do instead? (empty = just decline)'), send: (note) => void answer('deny', note ? { note } : undefined) }} />
      )}
      {!done && !it.heavy && !it.once && chat.agent === 'claude-code' && chat.rid !== CENTRAL_RID && <AutoDefaultLine chat={chat} />}
    </AskFrame>
  )
}

/**
 * 답할 카드의 명령: 회색 코드 상자에 세 줄까지, 길면 「전문 보기 · n줄」로 펼침 (11/30 시안 2절: 긴 히어독이 화면을 다 쓰지 않게).
 * folded = 에이전트의 설명이 있는 카드 (12/23 시안 permit-one-press): 명령을 처음부터 접고 「명령 전문 보기 · n줄」만 보인다.
 * head = 접어도 명령 첫 줄을 한 줄로 보인다 (「늘」을 고를 수 있는 카드, 12/25 검토 1).
 * kind = 하는 일(외부 · 실행 …): 명령 상자 이름이 없어지므로 단추 말에 남긴다 (「외부 명령 전문 보기」)
 */
function AskSummary({ text, folded, head, kind }: { text: string; folded?: boolean; head?: boolean; kind?: string }) {
  const [open, setOpen] = useState(false)
  const lines = text.split('\n').length
  const long = lines > 3 || text.length > 240
  if (folded) return <>
    {open ? <code className="ac-ask-sum">{text}</code> : head && <code className="ac-ask-sum one" data-ui="명령 첫 줄" title={text.split('\n')[0]}>{text.split('\n')[0]}</code>}
    <TextButton sm className="ac-ask-more" data-ui="명령 전문 보기" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('접기', 'Collapse') : t(`${kind ? `${kind} ` : ''}명령 전문 보기 · ${lines}줄`, `Show the ${kind ? `${kind} ` : ''}command · ${lines} line${lines > 1 ? 's' : ''}`)}</TextButton>
  </>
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

/** 계획 먼저: 에이전트가 보인 계획. 승인할 때 이어 갈 권한을 함께 고르고, 첫 답은 자동이다 (12/26 사용자 결정) */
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
        <div className="muted ac-hint ac-choices-q">{t('이 카드는 사용자만 답합니다 · 자동이어도 삭제 · 외부 전송은 묻습니다', 'Only you can answer this card · Auto still asks before deleting or sending outside')}</div>
        <Choices busy={busy}
          choices={[
            // 앱 고치기 대화는 노트가 아니라 작업 폴더의 파일을 고친다
            { label: t('허락 · 자동', 'Allow, auto'), ui: '계획 승인 자동 버튼', run: () => void answer('allow', { mode: 'auto' }) },
            { label: t('허락 · 수정 자동', 'Allow, auto-edit'), ui: '계획 승인 버튼', run: () => void answer('allow', { mode: 'edit' }) },
            { label: t('허락 · 하나씩 확인', 'Allow, confirm one by one'), ui: '계획 승인 묻기 버튼', run: () => void answer('allow', { mode: 'ask' }) },
          ]}
          say={{ keep: askScope(chat.id, it.id), label: t('아니요, 바꿀 점 쓰기', 'No, say what to change'), placeholder: t('계획에서 무엇을 바꿀까요?', 'What should change in the plan?'), send: (note) => void answer('deny', note ? { note } : undefined) }} />
      </>}
    </AskFrame>
  )
}

export const hm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })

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
      {m.files.length > 0 && <AskBox label={m.files.length > 1 ? t(`시안 ${m.files.length}개`, `${m.files.length} mockups`) : t('시안', 'Mockup')}><Mockups text={m.files.map((f) => `mockups/${f}.png`).join(' ')} chat={chat.id} /></AskBox>}
      <div className="muted ac-hint ac-choices-q">{t('이 카드는 사용자만 답합니다', 'Only you can answer this card')}</div>
      <Choices busy={busy}
        choices={m.options.length > 1
          ? m.options.map((o, i) => ({ label: t(`${o}로 진행`, `Go with ${o}`), ui: '시안 진행 버튼', run: () => void answer('allow', { choice: i }) }))
          : [{ label: t('진행', 'Go ahead'), ui: '시안 진행 버튼', run: () => void answer('allow') }]}
        say={{ keep: askScope(chat.id, it.id), label: t('아니요, 바꿀 점 쓰기', 'No, say what to change'), placeholder: t('시안에서 무엇을 바꿀까요?', 'What should change in the mockup?'), send: (note) => void answer('deny', note ? { note } : undefined) }} />
    </AskFrame>
  )
}
