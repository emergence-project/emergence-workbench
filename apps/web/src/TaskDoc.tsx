import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LIBRARY_RID, sourceRecord } from '@rw/core'
import type { Claim, TaskV2, Verdict } from '@rw/core/contract/tasks'
import { openChatInSidebar } from './agentPanelOpen'
import { isLive, useChatList } from './AgentChatParts'
import { agentChatsApi, ConflictError, tasksApi, type Task, type TaskNext, type Topic } from './api'
import { askConfirm } from './askText'
import type { FlashAction } from './flash'
import { josa, t as tr } from './i18n'
import { useNoteSections } from './MarkdownNote'
import { useNoteFiles } from './noteLinks'
import { followLink, followPath } from './noteReading'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { openRecord } from './openRecord'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { Empty } from './parts/Empty'
import { EvidenceList, EvidenceRow, Facts } from './parts/Facts'
import { AgentTag } from './parts/NameTag'
import { SecHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { useAgentEdits, useRecords } from './projectQueries'
import { qk } from './queries'
import { go, parseRoute, ROUTE_AGAIN } from './router'
import { useClaimToNote } from './ClaimToNote'
import { ClaimCard, ClaimStateTag } from './TaskClaim'
import { ReviewDialog } from './ProofReview'
import { OngoingChecks, RunCheckButton, RunCheckDialog, RunCheckMenu } from './RunCheck'
import { openRight } from './noteScreen'
import { openOutputTab, useOutputs } from './outputsView'
import { holderGone, taskMain, taskStarter } from './taskHolder'
import { NextStart } from './TaskStart'
import { useApplyTask, useTaskAttempts, useTaskMarks, useTaskRuns, useZone, type Zone } from './taskDocData'
import { CLOSED_FACE, claimMine, claimState } from './taskFacts'
import { approvedNotice, endConfirmed, TaskHead, type TaskMoves } from './TaskHead'
import { usePlanSeen } from './taskPlanSeen'
import { hasEndCondition, splitPlan, withEndHeading } from './taskPlan'
import { AttemptRef, openAttempt, TaskFlow } from './TaskFlow'
import { isCanonReport, TaskReading, useTaskNotes } from './TaskNotes'
import { TaskTop } from './TaskTop'
import { TaskTitle } from './TaskTitle'
import { TaskRunTable } from './TaskRunTable'
import { shortStamp } from './taskView'
import { ZoneEdit, ZoneEditor, ZoneSuggestions } from './TaskZone'
import { useVerdict } from './useVerdict'

/** 주장 · 실행 줄로 내려간다. 보이는 칸보다 긴 것은 가운데가 아니라 머리부터 보이게 한다: 폰에서는 주장 카드가 화면보다 길어, 가운데에 맞추면 머리와 판단 단추가 위로 잘린다 */
function reveal(box: HTMLElement | null, selector: string) {
  const el = box?.querySelector(selector)
  if (box && el) el.scrollIntoView({ block: el.getBoundingClientRect().height > box.clientHeight ? 'start' : 'center' })
}

/**
 * 형식 2 작업의 문서 (명세 107, 설계는 명세 102 절 2): 파일 하나가 보고서다.
 * 다섯 절과 주장의 문장을 사용자가 여기서 고친다 (TaskZone.tsx, 명세 156 PR 5). 사용자가 쓴 문단은 에이전트의 보고가 바꾸지 못하고 그 절 아래의 제안으로 남는다. 2절의 주장마다 사용자가 판정한다.
 * 상태와 내 차례는 서버가 계산한 것(지문까지 본 marks.status)을 보인다. 담당 대화가 도는지는 작은 표시로만 보이고 차례에 넣지 않는다 (C11).
 * 쓰기는 저장소가 형식 2를 켰을 때만(canWrite) 보인다: 켜지 않은 저장소의 서버는 쓰기를 모두 거절한다.
 */
export function TaskDoc({ rid, task: t, v2, canWrite, topics, onSaved, tocOwner }: {
  rid: string; task: Task; v2: TaskV2; canWrite: boolean; topics: Topic[]; onSaved(m: string, action?: FlashAction): void; tocOwner: string | null
}) {
  const scroller = useRef<HTMLDivElement>(null)
  useNoteSections(scroller, tocOwner, t.hash, '.td-sec > .sec-head h2')
  const { marks, checking, error: marksError, refetch } = useTaskMarks(rid, t)
  const runs = useTaskRuns(rid, t.id)
  const tries = useTaskAttempts(rid, t.id), attempts = tries.data?.attempts ?? []
  const [pickedTry, setTry] = useState<{ task: string; id: string } | null>(null)
  // 고른 시도: 그림 · 흐름 · 작업물이 함께 본다. 고르기 전에는 지금 하는 시도, 없으면 마지막
  const sel = (pickedTry?.task === t.id && attempts.find((a) => a.id === pickedTry.id) || openAttempt(attempts) || attempts.at(-1))?.id ?? ''
  const pickTry = (id: string) => setTry({ task: t.id, id })
  const allOutputs = useOutputs(rid).data?.outputs
  // 작업물의 폴더 경로로 적힌 것도 같은 작업물이다
  const outputs = [...new Set([...t.outputs, ...attempts.flatMap((a) => a.end?.outputs ?? [])].map((x) => /^(?:\.\/)?workbench\/outputs\/([^/]+)/.exec(x)?.[1] ?? x))].map((id) => ({ id, row: allOutputs?.find((o) => o.id === id) }))
  const canon = useTaskNotes(rid, t.id).reports.some(isCanonReport)
  // 글 속 링크를 누르면 갈 곳을 풀 때 쓴다 (followPath)
  const noteFiles = useNoteFiles(rid)
  const apply = useApplyTask(rid)
  const [run, setRun] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checkId, setCheckId] = useState<string | null>(null), [reviewing, setReviewing] = useState(false)
  const client = useQueryClient()
  const api = tasksApi(rid)
  const status = marks?.status ?? v2.status
  const delivery = marks?.delivery
  const planSeen = usePlanSeen(`${rid}/${t.id}`, v2.sections?.plan ?? '')
  const closed = v2.closed
  const closedFacts = closed && [CLOSED_FACE[closed.kind].name, shortStamp(closed.at), closed.note].filter(Boolean).join(' · ')
  const s = v2.sections
  const topic = t.topic ? topics.find((x) => x.id === t.topic)?.title ?? t.topic : null

  // 노트의 출처 링크로 왔으면(주소 끝의 #C-05) 그 주장으로. 같은 주소를 다시 눌러도 간다 (명세 109)
  useEffect(() => {
    const toClaim = () => {
      const r = parseRoute(location.hash)
      const id = r.page === 'task' && r.task === t.id ? r.claim : undefined
      if (id) requestAnimationFrame(() => reveal(scroller.current, `[data-claim="${CSS.escape(id)}"]`))
    }
    toClaim()
    window.addEventListener('hashchange', toClaim)
    window.addEventListener(ROUTE_AGAIN, toClaim)
    return () => { window.removeEventListener('hashchange', toClaim); window.removeEventListener(ROUTE_AGAIN, toClaim) }
  }, [t.id])
  const toNote = useClaimToNote({ rid, task: t, v2, marks, canWrite: canWrite && !v2.closed })
  const { failed, verdict } = useVerdict(rid, t.id, onSaved)
  /** 못 보낸 의견을 다시 보낸다. 서버가 보내지 못했으면 보냈다고 하지 않는다 */
  const resend = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await api.sendOpinions(t.id)
      void apply(r.task)
      onSaved(r.delivery === 'none' ? tr('의견을 보냈습니다', 'Comments sent to the conversation') : r.delivery === 'waiting' ? tr('대화의 차례가 끝나면 보냅니다', 'They go out when the conversation finishes its turn') : tr('의견을 보내지 못했습니다', 'The comments were not sent'))
    } catch (e) { await failed(e) } finally { setBusy(false) }
  }
  /** 요청 하나: 되면 고친 작업을 바로 보이고 한 줄로 알린다 */
  const act = async (call: () => Promise<Task>, done: string, more?: FlashAction) => {
    if (busy) return
    setBusy(true)
    try { void apply(await call()); onSaved(done, more) } catch (e) { await failed(e) } finally { setBusy(false) }
  }
  const to = (selector: string) => reveal(scroller.current, selector)
  const showRun = (id: string) => { setRun(id); to(`[data-ui="실행 줄"][data-ui-item="${CSS.escape(id)}"]`) }
  const showClaim = (id: string) => to(`[data-claim="${CSS.escape(id)}"]`)

  const planZone = useZone(`${rid}/${t.id}/plan`, s?.plan ?? '', v2.reportHash, async (text, baseHash, approve) => { void apply((await api.plan(t.id, { text, baseHash, ...(approve && { approve }) })).task) }, apply)
  const opinionZone = useZone(`${rid}/${t.id}/opinion`, s?.opinion ?? '', v2.reportHash, async (text, baseHash) => { void apply(await api.opinion(t.id, { text, baseHash })) }, apply)

  const useSection = (n: 2 | 3 | 4, now: string) => useZone(`${rid}/${t.id}/section-${n}`, now, now, async (text, was) => { void apply(await api.section(t.id, { n, text, was })) }, apply)
  const zones = { 2: useSection(2, s?.summary ?? ''), 3: useSection(3, s?.process ?? ''), 4: useSection(4, s?.issues ?? '') }
  const canEdit = canWrite && !closed
  // 사용자가 쓴 문단을 바꾸려던 보고의 제안 (C13)
  const held = useAgentEdits(rid).data?.suggestions.filter((x) => x.target.kind === 'task' && x.target.id === t.id) ?? []
  const editStatement = canEdit ? { rid, save: async (claim: string, text: string, was: string) => { void apply(await api.statement(t.id, claim, { text, was })); onSaved(tr(`${claim}의 문장을 고쳤습니다`, `${claim}: statement edited`)) }, reload: apply } : undefined
  /** 2–4절의 글: 읽는 모습이거나 그 자리의 편집기, 아래에 그 절의 제안 */
  const words = (n: 2 | 3 | 4, name: string, text: string) => s && <>
    {canEdit && zones[n].open ? <ZoneEditor rid={rid} zone={zones[n]} now={text} label={name} hint={tr('여기에 적습니다. "/"로 수식과 틀을 넣을 수 있습니다.', 'Write here. Type "/" to insert math and outlines.')} note={OWN_NOTE} onSaved={() => onSaved(tr(`「${name}」의 글을 저장했습니다`, `Saved: ${name}`))} />
      : text && <ObsidianMarkdown text={text} />}
    <ZoneSuggestions rid={rid} held={held} n={n} />
  </>
  const shows = (n: 3 | 4, text: string) => !!text.trim() || zones[n].open || held.some((x) => x.section?.startsWith(`${n}.`))
  // 보고가 있는 작업에서 비어 숨은 절: 사용자가 직접 적기 시작하는 길
  const blank = s ? ([[3, PROCESS, s.process], [4, REMAINING, s.issues]] as const).filter(([n, , text]) => !shows(n, text) && !(n === 4 && t.next.length)) : []
  // 독립 검산 (명세 110): 닫은 작업에서는 열지 않는다
  const onCheck = canWrite && !closed && rid !== LIBRARY_RID ? setCheckId : undefined
  const list = useChatList(rid)
  const canReview = !!s?.process.trim() && v2.claims.length > 0
  const showRuns = !!runs.error || !!runs.data?.runs.length || !!runs.data?.reviews?.length || !!runs.data?.skipped || (!!onCheck && canReview) || !!list.data?.chats.some((c) => c.asked && 'task' in c.asked && c.asked.task === t.id && !c.archived)
  const edit = (n: 2 | 3 | 4, name: string) => canEdit && s && !zones[n].open && <span className="td-acts"><ZoneEdit zone={zones[n]} name={name} /></span>

  const judged = v2.claims.filter((c) => c.verdict && !claimMine(claimState(c, t.resultAt, marks?.claims.find((m) => m.id === c.id), delivery))).length
  const waiting = v2.claims.filter((c) => c.verdict === 'send-back' && !c.sentAt)
  // 맡은 대화를 멈추거나 이어 가거나 보관하면 못 보낸 의견의 전달 상태가 달라진다: 작업 파일은 그대로라 여기서 다시 받는다
  const row = list.data?.chats.find((c) => c.id === v2.chat)
  // 맡은 대화가 없으면 주 대화가 받는다 (12/26): 주 대화의 상태도 함께 본다
  const main = taskMain(list.data?.chats, rid)
  const chatNow = waiting.length ? [row?.state, row?.archived, main?.id, main?.state].join('/') : ''
  const chatSeen = useRef(chatNow)
  useEffect(() => { if (chatSeen.current !== chatNow) { chatSeen.current = chatNow; if (chatNow) void refetch() } }, [chatNow, refetch])
  const sent = v2.claims.filter((c) => c.verdict === 'send-back')
  // 맡은 대화가 없으면 (12/26): 보관한 대화를 복원하거나, 주 대화에 말한다(주 대화가 직접 하거나 하위 대화에 넘긴다). 대화가 지워졌으면 복원은 없다
  const reviveChat = async () => {
    if (busy || !row) return
    setBusy(true)
    try { await agentChatsApi.archive(row.id, false); void client.invalidateQueries({ queryKey: qk.agentChats }) } catch (e) { await failed(e); return } finally { setBusy(false) }
    if (waiting.length) await resend()
    else onSaved(tr('맡은 대화를 복원했습니다', 'Conversation restored'))
  }
  const revive = canWrite && row?.archived && !row.machine && <Button sm disabled={busy} data-ui="대화 복원" onClick={() => void reviveChat()}>{tr('대화 복원', 'Restore conversation')}</Button>
  const gone = !!v2.chat && list.isSuccess && (!!row || !list.data.partial) && holderGone(v2.chat, row)
  // 맡은 대화, 없으면 주 대화. 주 대화를 아직 열지 않았으면 에이전트 칸의 대화 목록이 보인다: 여는 것은 사용자가 한다
  const openAgent = () => { const to = v2.chat && !gone ? v2.chat : main?.id; if (to) openChatInSidebar(rid, to); else openRight('agent') }
  const moves: TaskMoves = {
    approvePlan: (start) => void approvePlan(start),
    endConfirm: () => act(() => api.endConfirm(t.id, v2.reportHash), tr('완료 조건을 확인했습니다', 'Done condition confirmed')),
    endCancel: () => act(() => api.endCancel(t.id), tr('완료 조건 확인을 취소했습니다', 'Confirmation of the done condition cancelled')),
    close: (kind, note) => act(() => api.close(t.id, { kind, ...(note ? { note } : {}) }), tr(`작업의 상태를 「${CLOSED_FACE[kind].name}」${josa(CLOSED_FACE[kind].name, '로')} 바꿨습니다`, `Task set to "${CLOSED_FACE[kind].name}"`)),
    reopen: () => act(() => api.reopen(t.id), tr('다시 열었습니다', 'Reopened')),
  }
  const canStart = !t.resultAt && !!taskStarter(v2.chat, list.data?.chats, rid)
  const approvePlan = async (start: boolean) => {
    const baseHash = v2.reportHash
    // 이 화면을 연 뒤에 에이전트가 계획을 다시 냈으면, 본 적 없는 글일 수 있어 한 번 묻는다
    if (planSeen.moved()) {
      planSeen.look()
      if (!await askConfirm({ title: tr('보는 사이 계획이 바뀌었습니다. 지금 계획을 승인할까요?', 'The plan changed while you were viewing it. Approve the plan as it is now?'), hint: tr('에이전트가 요청을 다시 냈습니다. 바뀐 글을 먼저 읽으려면 취소하세요.', 'The agent proposed the request again. Cancel to read the new text first.'), ok: start ? tr('승인하고 시작', 'Approve and start') : tr('계획 승인', 'Approve the plan') })) return
    }
    if (busy) return
    setBusy(true)
    try {
      const r = await api.plan(t.id, { baseHash, ...(start && { start }) })
      void apply(r.task)
      onSaved(...approvedNotice(t, openAgent, r.started))
    } catch (e) { await failed(e) } finally { setBusy(false) }
  }
  const saveTitle = async (title: string, was: string) => {
    try { void apply(await api.title(t.id, { title, was })); onSaved(tr('제목을 바꿨습니다', 'Title changed')) } catch (e) { if (e instanceof ConflictError) await apply(); throw e }
  }
  const checked = checkId ? runs.data?.runs.find((r) => r.id === checkId) : undefined
  return (
    <div className="ws-doc" data-ui="작업 문서">
      {checked && <RunCheckDialog rid={rid} task={t} claims={v2.claims} r={checked} onClose={() => setCheckId(null)} />}
      {reviewing && s && <ReviewDialog rid={rid} task={t} claims={v2.claims} sections={s} onClose={() => setReviewing(false)} />}
      <section className="pane">
        <TaskHead task={t} v2={v2} status={status} delivery={delivery} canWrite={canWrite} busy={busy} canApprove={!!s?.plan.trim() && !planZone.open && (v2.planBy === 'agent' || (v2.planBy === 'none' && hasEndCondition(s.plan)))} canStart={canStart} moves={moves}>
          <ChatMark rid={rid} id={v2.chat} />
          {checking && !marks && <span className="muted" role="status">{tr('근거를 확인하는 중…', 'Checking the evidence…')}</span>}
        </TaskHead>
        {/* 본문 틀은 노트 화면과 같다 (명세 107 H7) */}
        <div className="scroll" ref={scroller} onClick={(e) => { if (!followPath(rid, t.file, noteFiles, e)) followLink(rid, e) }}>
          <div className="page-body cn-body td-body">
            <header className="td-top" data-ui="작업 머리">
              <TextButton muted type="button" data-ui="작업 목록으로" onClick={() => go({ page: 'tasks', rid })}>← {tr('작업', 'Tasks')}</TextButton>
              <TaskTitle title={t.title} canEdit={canWrite && !closed} save={saveTitle}>
                <div className="td-line muted"><span className="mono">{t.id}</span>{topic && <>· <TextButton type="button" onClick={() => { if (t.topic) go({ page: 'topic', rid, tid: t.topic }) }}>{topic}</TextButton></>}· <AgentTag by={t.agent} /> · <span>{shortStamp(t.resultAt ?? t.created)}</span>{v2.claims.length > 0 && <>· <span data-ui="판정한 수">{tr(`판정 ${judged}/${v2.claims.length}`, `Judged ${judged}/${v2.claims.length}`)}</span></>}{canon && <>· <span>{tr('정본 있음', 'In the canon')}</span></>}</div>
              </TaskTitle>
              {marksError && <Card data-ui="지문 실패"><Line end={<Button sm onClick={() => void refetch()}>{tr('다시 확인', 'Check again')}</Button>}><span className="error-text">{tr(`근거를 판정 때와 견주지 못했습니다: ${marksError}`, `Could not compare the evidence with the verdicts: ${marksError}`)}</span></Line></Card>}
              {!canWrite && <Card><Line>{tr('이 저장소는 작업 형식 2로 쓰기를 켜지 않아 읽기만 합니다.', 'This repository has not turned on writing task format 2, so this is read-only.')}</Line></Card>}
              {closed && <Card data-ui="닫은 작업"><Line>
                {tr(`사용자가 닫은 작업입니다 (${closedFacts}). 판정과 주장은 그대로 남습니다.`, `You closed this task (${closedFacts}). Verdicts and claims stay.`)}</Line></Card>}
              {!closed && waiting.length > 0 && (delivery === 'no-chat' || delivery === 'stopped' || delivery === 'unsent') && <Card data-ui="전달 못 한 의견"><Line end={delivery === 'unsent' ? canWrite && <Button sm disabled={busy} data-ui="의견 다시 보내기" onClick={() => void resend()}>{tr('다시 보내기', 'Send again')}</Button> : delivery === 'no-chat' && revive}>
                <span className="g blocked" aria-hidden />{delivery === 'no-chat'
                  ? tr(`보낼 의견 ${waiting.length}건을 받을 대화가 없습니다. 의견은 저장해 두었습니다. 프로젝트의 주 대화를 한 번 열면 받을 수 있습니다.`, `No conversation can receive your ${waiting.length} comment(s). They are saved. The main conversation of the project can receive them once you have opened it.`)
                  : delivery === 'stopped' ? tr(`대화를 멈춰 두어 의견 ${waiting.length}건을 보내지 않았습니다. 의견은 저장해 두었습니다. 대화를 이어 간 뒤에 보낼 수 있습니다.`, `You stopped the conversation, so ${waiting.length} comment(s) were not sent. They are saved. You can send them after you continue the conversation.`)
                  : tr(`의견 ${waiting.length}건을 아직 대화에 보내지 못했습니다. 의견은 저장해 두었습니다.`, `${waiting.length} comment(s) have not reached the conversation yet. They are saved.`)}</Line></Card>}
              {!closed && gone && !(waiting.length > 0 && delivery === 'no-chat') && <Card data-ui="맡은 대화 없음"><Line end={revive}>{row ? tr('맡은 대화를 보관했습니다.', 'The conversation that held this task is archived.') : tr('맡은 대화가 이 컴퓨터에 없습니다.', 'The conversation that held this task is not on this computer.')}</Line></Card>}            </header>

            {!s && <Card data-ui="절 오류">
              <p className="error-text">{tr(`작업 파일의 절이 맞지 않아 여기서 고칠 수 없습니다: ${v2.sectionsError ?? ''}`, `The task cannot be edited here because the sections of its file do not fit: ${v2.sectionsError ?? ''}`)}</p>
              <ObsidianMarkdown text={t.body} />
            </Card>}

            {s && <TaskTop rid={rid} task={t} v2={v2} status={status} delivery={delivery} outputs={outputs.flatMap((o) => o.row ?? [])} attempts={attempts} sel={sel} onPick={pickTry} onOutput={(id) => openOutputTab(rid, id)}
              onTo={(ui) => scroller.current?.querySelector(`.td-sec[data-ui="${ui}"]`)?.scrollIntoView({ block: 'start' })} onClaim={showClaim} start={(n) => <NextStart rid={rid} task={t} index={t.next.indexOf(n) + 1} next={n} canStart={canWrite} />} />}
            {tries.error && <p className="error-text">{tr(`시도 기록을 읽지 못했습니다: ${tries.error.message}`, `The attempt records could not be read: ${tries.error.message}`)} <TextButton type="button" onClick={() => void tries.refetch()}>{tr('다시 읽기', 'Read again')}</TextButton></p>}
            {tries.data && attempts.length > 0 && <TaskFlow key={t.id} data={tries.data} sel={sel} closed={!!closed} onPick={pickTry} onRun={showRun} onOutput={(id) => openOutputTab(rid, id)} outputName={(id) => allOutputs?.find((o) => o.id === id)?.name ?? id} />}
            <TaskReading rid={rid} task={t.id} outputs={outputs} refs={(id) => attempts.filter((a) => a.end?.outputs.includes(id)).map((a) => <AttemptRef key={a.id} id={a.id} on={a.id === sel} onPick={pickTry} />)} />

            {s && <PlanSection rid={rid} plan={s.plan} v2={v2} zone={planZone} canWrite={canEdit} changed={planSeen.changed} reported={!!t.resultAt} canStart={canStart} held={held} onSaved={(approved) => onSaved(...(approved ? approvedNotice(t, openAgent) : [tr('「요청」을 저장했습니다', 'Saved: Request')] as [string]))} />}

            <section className="td-sec" data-ui="결론">
              <Head title={CONCLUSION}>{edit(2, CONCLUSION)}</Head>
              {words(2, CONCLUSION, s?.summary ?? '')}
              {runs.error && <p className="error-text">{tr(`실행 기록을 읽지 못해 근거의 사실을 보이지 못합니다: ${runs.error.message}`, `The run log could not be read, so run facts are missing: ${runs.error.message}`)}</p>}
              {v2.claims.map((c) => <ClaimCard key={c.id} taskId={t.id} claim={c} marks={marks?.claims.find((m) => m.id === c.id)} marksFailed={!!marksError} runs={runs.data} delivery={delivery} resultAt={t.resultAt} agent={t.agent}
                closed={!!closed} canJudge={canWrite && !closed} onVerdict={verdict}
                onRun={showRun} runAct={onCheck && ((id) => <RunCheckButton r={runs.data?.runs.find((r) => r.id === id)} data={runs.data} onCheck={onCheck} />)} onClaim={showClaim} onProcess={() => to('[data-ui="과정"]')} noteRow={toNote.row(c)} noteFoot={toNote.foot(c)} edit={editStatement} onCopyLink={toNote.copy(c)} />)}
              {toNote.all}
              {!v2.claims.length && (t.resultAt && v2.planBy !== 'none'
                ? <Card data-ui="끝낼 조건 확인"><Line end={endConfirmed(t, v2) && <Tag><span className="g solved" aria-hidden />{tr('확인함', 'Confirmed')}</Tag>}>
                  {tr('판단할 주장이 없는 작업입니다. 완료 조건을 확인하면 끝납니다.', 'This task has no claims to judge. It ends when you confirm the done condition.')}</Line></Card>
                : !s?.summary.trim() && !zones[2].open && <Empty>{t.resultAt ? tr('아직 적은 결론이 없습니다.', 'No conclusion written yet.') : tr('아직 보고가 없습니다. 첫 보고를 기다립니다.', 'No report yet. Waiting for the first one.')}</Empty>)}
            </section>

            {/* 빈 절은 숨긴다 (명세 156 PR 6). 고치는 중이거나 그 절에 온 제안이 있으면 보인다 */}
            {s && shows(3, s.process) && <section className="td-sec" data-ui="과정">
              <Head title={PROCESS} who={tr('계획을 따라 차례대로, 막힌 길 포함', 'In order along the plan, dead ends included')}>{edit(3, PROCESS)}</Head>
              {words(3, PROCESS, s.process)}
            </section>}

            {s && (shows(4, s.issues) || t.next.length > 0) && <section className="td-sec" data-ui="남은 문제 · 다음 일">
              <Head title={REMAINING}>{edit(4, REMAINING)}</Head>
              {words(4, REMAINING, s.issues)}
              <NextList next={t.next} start={(n) => <NextStart rid={rid} task={t} index={t.next.indexOf(n) + 1} next={n} canStart={canWrite} />} onClaim={showClaim} stateTag={(id) => { const c = v2.claims.find((x) => x.id === id); return c && <ClaimTag c={c} resultAt={t.resultAt} mark={marks?.claims.find((m) => m.id === id)} delivery={delivery} /> }} />
            </section>}
            {s && canEdit && !!t.resultAt && blank.length > 0 && <p className="muted td-line td-add" data-ui="절 추가">{blank.map(([n, name]) => <TextButton key={n} muted type="button" onClick={() => zones[n].start()}>＋ {name}</TextButton>)}</p>}

            <section className="td-sec" data-ui="사용자 의견">
              <Head title={tr('사용자 의견', 'Your comments')} who={tr('에이전트가 다음에 작업을 읽을 때 봅니다', 'The agent sees them the next time it reads the task')} />
              {s && (canWrite ? <ZoneEditor always rid={rid} zone={opinionZone} now={s.opinion} label={tr('사용자 의견', 'Your comments')} hint={tr('이 작업에 대한 의견이나 메모를 적습니다', 'Write comments or notes on this task')} onSaved={() => onSaved(tr('의견을 저장했습니다', 'Comments saved'))} />
                : s.opinion && <ObsidianMarkdown text={s.opinion} />)}
              {sent.length > 0 && <EvidenceList data-ui="보낸 의견 목록">{sent.map((c) => <EvidenceRow key={c.id}><Tag line>{tr(`${c.id} 의견 보내기`, `Comment on ${c.id}`)}</Tag><span>{c.reason}</span>
                <span className="muted">{c.sentAt ? tr(`전달 ${shortStamp(c.sentAt)}`, `delivered ${shortStamp(c.sentAt)}`) : delivery === 'waiting' ? tr('보내는 중', 'sending') : delivery === 'no-chat' ? tr('전달 못 함 (받을 대화 없음)', 'not delivered (no conversation)') : tr('전달 못 함', 'not delivered')}</span></EvidenceRow>)}</EvidenceList>}
              <div className="td-line">
                <span className="muted">{tr('에이전트에게 고쳐 달라고 하려면 ', 'To ask the agent for a change, use ')}{v2.chat && !gone
                  ? <TextButton type="button" onClick={() => openChatInSidebar(rid, v2.chat ?? '')}>{tr('맡은 에이전트와 대화 ›', 'the conversation with the agent ›')}</TextButton> : tr('오른쪽 에이전트 칸에 말하세요.', 'the agent panel on the right.')}</span>
              </div>
            </section>

            {showRuns && <section className="td-sec" data-ui="실행 기록">
              <Head title={tr('부록 · 실행 · 검증 기록', 'Appendix · runs and checks')} who={<>{tr('앱이 적음', 'Written by the app')} · <span className="mono">{t.id}.runs.jsonl</span></>}>{onCheck && runs.data && <RunCheckMenu data={runs.data} onCheck={onCheck} onReview={canReview ? () => setReviewing(true) : undefined} />}</Head>
              <OngoingChecks rid={rid} taskId={t.id} chats={list.data?.chats ?? []} />
              {runs.error ? <p className="error-text">{runs.error.message} <TextButton type="button" onClick={() => void runs.refetch()}>{tr('다시 읽기', 'Read again')}</TextButton></p>
                : !runs.data ? <Empty>{tr('읽는 중…', 'Loading…')}</Empty>
                  : runs.data.runs.length || runs.data.reviews?.length || runs.data.skipped ? <TaskRunTable taskId={t.id} data={runs.data} picked={run} onPick={setRun} onCheck={onCheck} /> : <Empty>{tr('실행 기록이 없습니다.', 'No runs recorded.')}</Empty>}
            </section>}
          </div>
        </div>
      </section>
    </div>
  )
}

const Head = ({ title, who, children }: { title: string; who?: ReactNode; children?: ReactNode }) =>
  <SecHead ui="절 머리"><h2>{title}</h2>{who && <span className="count">{who}</span>}<span className="sp" />{children}</SecHead>

const CONCLUSION = tr('결론', 'Conclusion'), PROCESS = tr('과정', 'Process'), REMAINING = tr('미확인 · 남은 일', 'Not checked · remaining work')
/** 고치는 동안 단추 옆의 한 줄 (Q5) */
const OWN_NOTE = tr('내가 고친 문단은 에이전트가 바로 바꾸지 않고 제안합니다.', 'The agent suggests changes to text you edited instead of changing it.')

/** 카드 안의 한 줄: 글과 오른쪽 끝의 단추 */
const Line = ({ children, end }: { children: ReactNode; end?: ReactNode }) => <div className="td-line"><span>{children}</span><span className="sp" />{end}</div>

const ClaimTag = ({ c, resultAt, mark, delivery }: { c: Claim; resultAt: string | undefined; mark: Parameters<typeof claimState>[2]; delivery: Parameters<typeof claimState>[3] }) => <ClaimStateTag s={claimState(c, resultAt, mark, delivery)} />

/** 1절의 출처 링크 (C13): 이 작업이 나온 대화와, 기록에서 전환한 작업이면 그 원래 기록 (1절의 출처 줄에서 읽는다) */
function PlanSource({ rid, chat, plan }: { rid: string; chat: string | undefined; plan: string }) {
  const row = useChatList(rid).data?.chats.find((c) => c.id === chat)
  const from = sourceRecord(plan)
  const file = useRecords(rid, !!from).data?.files.find((f) => f.target === from?.target)
  if (!row && !from) return null
  // 읽은 목록에 그 기록이 없으면 보관한 것이다: 기록 칸의 「보관」에서 보인다
  const open = from && (() => openRecord({ rid, target: from.target, id: from.id, ...(file?.source && { source: file.source }), ...(file && !file.comments.some((c) => c.id === from.id) && { archived: true as const }) }))
  return <p className="muted" data-ui="1절 출처">
    {row && <>{tr('맡은 대화', 'Conversation')} · <TextButton muted type="button" onClick={() => openChatInSidebar(rid, row.id)}>{row.title} ›</TextButton></>}
    {row && open && ' · '}
    {open && <TextButton muted type="button" data-ui="원래 기록" onClick={open}>{tr('원래 기록', 'Original record')} ›</TextButton>}
  </p>
}

/** 맡은 대화가 도는 중 · 오류 (C11): 작은 표시일 뿐이고 내 차례 수를 바꾸지 않는다 */
function ChatMark({ rid, id }: { rid: string; id: string | undefined }) {
  const row = useChatList(rid).data?.chats.find((c) => c.id === id)
  if (!row) return null
  if (row.state === 'error') return <span className="error-text" data-ui="대화 오류">{tr('맡은 대화에 오류', 'Error in the conversation')}</span>
  return isLive(row.state) ? <Tag line data-ui="일하는 중"><span className="g in-progress" aria-hidden />{tr('일하는 중', 'Working')}</Tag> : null
}

/** 1절. 「저장」은 글만 쓰고 승인 상태를 그대로 둔다. 「저장하고 승인」이나 머리줄의 「계획 승인」이 plan-by: user로 잠근다 (명세 156 Q6). 그 전에는 에이전트가 다시 낼 수 있다. changed = 지난번에 본 계획과 다르다 */
function PlanSection({ rid, plan, v2, zone, canWrite, changed, reported, canStart, held, onSaved }: { plan: string; v2: TaskV2; zone: Zone; canWrite: boolean; changed: boolean; reported: boolean; canStart: boolean; held: Parameters<typeof ZoneSuggestions>[0]['held']; onSaved(approved: boolean): void; rid: string }) {
  const editing = canWrite && zone.open
  return (
    <section className="td-sec" data-ui="요청">
      <Head title={tr('요청', 'Request')}>
        <span className="td-acts">
          {v2.planBy === 'agent' ? <Tag caution data-ui="1절 미확인">{changed ? tr('계획이 바뀜 · 승인 전', 'Plan changed · not approved') : tr('에이전트 제안 · 승인 전', 'Proposed by the agent · not approved')}</Tag> : v2.planBy === 'none' ? hasEndCondition(plan) && <Tag line>{tr('승인 전', 'Not approved')}</Tag> : <span className="muted">{tr(`사용자 승인 ${shortStamp(v2.planConfirmedAt)}`, `Approved by you ${shortStamp(v2.planConfirmedAt)}`)}</span>}
          {canWrite && !editing && v2.planBy === 'none' && !hasEndCondition(plan) && <TextButton muted type="button" data-ui="완료 조건 정하기" data-tip={tr('정하고 승인하면 에이전트가 그 조건까지 이어서 합니다', 'Once you set and approve it, the agent works until it is met')} onClick={() => zone.start(withEndHeading(plan, tr('완료 조건', 'Done condition')))}>{tr('완료 조건 정하기', 'Set the done condition')}</TextButton>}
          {canWrite && !editing && <ZoneEdit zone={zone} name={tr('요청', 'Request')} />}
        </span>
      </Head>
      {canWrite && !editing && v2.planBy !== 'user' && (v2.planBy === 'agent' || hasEndCondition(plan)) && plan.trim() && <p className="muted td-next" data-ui="승인하면">{tr('승인하면 에이전트가 요청을 더 고치지 못합니다.', 'Once you approve, the agent can no longer change the request.')}{!reported && ` ${canStart ? tr('「승인하고 시작」을 누르면 대화가 바로 일을 시작합니다.', '"Approve and start" also starts the work in the conversation.') : tr('자동으로 시작하지는 않으니, 오른쪽 에이전트 칸에서 시작하라고 말해 주세요.', 'It does not start by itself: ask for the start in the agent panel on the right.')}`}</p>}
      {editing ? <ZoneEditor rid={rid} zone={zone} now={plan} label={tr('요청', 'Request')} hint={tr('목표 · 완료 조건 · 계획을 적습니다', 'Write the goal, done condition and plan')} caret={v2.planBy === 'none' && !hasEndCondition(zone.text) ? 'end' : undefined} approve={v2.planBy !== 'user' && hasEndCondition(zone.text)} onSaved={onSaved}
        note={v2.planBy === 'user' ? tr('승인한 상태로 저장합니다. 에이전트는 다음에 읽을 때 봅니다.', 'It stays approved. The agent sees the change the next time it reads the task.') : hasEndCondition(zone.text) && tr('「저장」만 하면 승인 전으로 남습니다.', '"Save" alone leaves it not approved.')} />
        : plan.trim() ? <PlanText text={plan} pending={v2.planBy === 'agent' || (v2.planBy === 'none' && hasEndCondition(plan))} />
          : <Empty>{tr('목표 · 완료 조건 · 계획이 아직 비어 있습니다. 에이전트가 제안으로 채울 수 있고, 사용자가 바로 적어도 됩니다.', 'Goal, done condition and plan are still empty. The agent may fill them in as a proposal, or you can write them now.')}</Empty>}
      <ZoneSuggestions rid={rid} held={held} n={1} />
      {!editing && <PlanSource rid={rid} chat={v2.chat} plan={plan} />}
    </section>
  )
}

/** 목표와 완료 조건은 보이고 계획은 접는다 (명세 156). 승인 전이면 접힌 줄이 그렇다고 말한다 */
function PlanText({ text, pending }: { text: string; pending: boolean }) {
  const { ask, plan } = splitPlan(text)
  return <>
    {ask && <ObsidianMarkdown text={ask} />}
    {!!plan && <details className="td-plan" data-ui="계획"><summary className="muted">{tr('계획', 'Plan')}{pending && ` · ${tr('승인 전', 'not approved')}`}</summary><ObsidianMarkdown text={plan} /></details>}
  </>
}

/** 다음 일. 주제 후보(가까운 연구 · 빈자리 · 기대는 주장 · 첫 걸음)는 카드로, 나머지는 한 줄로 */
function NextList({ next, start, onClaim, stateTag }: { next: TaskNext[]; start(n: TaskNext): ReactNode; onClaim(id: string): void; stateTag(id: string): ReactNode }) {
  const isTopic = (n: TaskNext) => !!(n.near || n.gap || n.rests || n.first)
  const topics = next.filter(isTopic)
  return <>
    {next.filter((n) => !isTopic(n)).map((n, i) => <div key={i} className="td-line"><p className="td-next">→ {n.task}{n.endCondition && <span className="muted"> · {tr('완료 조건', 'Done condition')}: {n.endCondition}</span>}</p>{start(n)}</div>)}
    {topics.length > 0 && <h3>{tr('주제 후보', 'Topic candidates')}</h3>}
    {topics.map((n, i) => <Card key={i} data-ui="주제 후보">
      <div className="td-line"><b>{n.task}</b><span className="sp" />{start(n)}</div>
      <Facts>
        {n.near && <><dt>{tr('가까운 연구', 'Close work')}</dt><dd>{n.near}</dd></>}
        {n.gap && <><dt>{tr('빈자리', 'Gap')}</dt><dd>{n.gap}</dd></>}
        <dt>{tr('기대는 주장', 'Rests on')}</dt><dd>{n.rests?.length ? <EvidenceList>{n.rests.map((id) => <EvidenceRow key={id}><TextButton type="button" onClick={() => onClaim(id)}>{id}</TextButton>{stateTag(id)}</EvidenceRow>)}</EvidenceList> : <span className="muted">{tr('없음 (원문에서 읽은 가정만)', 'None (only assumptions read from the sources)')}</span>}</dd>
        {n.first && <><dt>{tr('첫 걸음', 'First step')}</dt><dd>{n.first}</dd></>}
      </Facts>
    </Card>)}
  </>
}
