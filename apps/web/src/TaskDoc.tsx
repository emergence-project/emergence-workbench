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
import { followLink, followPath } from './noteReading'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { openRecord } from './openRecord'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { Empty } from './parts/Empty'
import { EvidenceList, EvidenceRow, Facts } from './parts/Facts'
import { ListArea } from './parts/ListArea'
import { AgentTag } from './parts/NameTag'
import { SecHead } from './parts/PageHead'
import { Tag } from './parts/Tag'
import { useRecords } from './projectQueries'
import { qk } from './queries'
import { go, parseRoute, ROUTE_AGAIN } from './router'
import { useClaimToNote } from './ClaimToNote'
import { ClaimCard, ClaimStateTag } from './TaskClaim'
import { ReviewDialog } from './ProofReview'
import { OngoingChecks, RunCheckButton, RunCheckDialog, RunCheckMenu } from './RunCheck'
import { openRight } from './noteScreen'
import { holderGone, taskMain, taskStarter } from './taskHolder'
import { NextStart } from './TaskStart'
import { useApplyTask, useTaskMarks, useTaskRuns, useZone, type Zone } from './taskDocData'
import { CLOSED_FACE, claimState } from './taskFacts'
import { approvedNotice, endConfirmed, TaskHead, type TaskMoves } from './TaskHead'
import { usePlanSeen } from './taskPlanSeen'
import { splitPlan } from './taskPlan'
import { TaskReading } from './TaskNotes'
import { TaskTitle } from './TaskTitle'
import { TaskRunTable } from './TaskRunTable'
import { shortStamp } from './taskView'
import { useVerdict } from './useVerdict'

/**
 * 형식 2 작업의 문서 (명세 107, 설계는 명세 102 절 2): 파일 하나가 보고서다.
 * 1 목표 · 완료 조건 · 계획과 5 사용자 의견은 사용자 구역이라 여기서 고친다. 2–4절은 에이전트가 쓰고, 2절의 주장마다 사용자가 판정한다.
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
      if (id) requestAnimationFrame(() => scroller.current?.querySelector(`[data-claim="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center' }))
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
  const to = (selector: string) => scroller.current?.querySelector(selector)?.scrollIntoView({ block: 'center' })
  const showRun = (id: string) => { setRun(id); to(`[data-ui="실행 줄"][data-ui-item="${CSS.escape(id)}"]`) }
  const showClaim = (id: string) => to(`[data-claim="${CSS.escape(id)}"]`)

  const planZone = useZone(`${rid}/${t.id}/plan`, s?.plan ?? '', v2.reportHash, async (text, baseHash) => { void apply((await api.plan(t.id, { text, baseHash })).task) }, apply)
  const opinionZone = useZone(`${rid}/${t.id}/opinion`, s?.opinion ?? '', v2.reportHash, async (text, baseHash) => { void apply(await api.opinion(t.id, { text, baseHash })) }, apply)

  const waiting = v2.claims.filter((c) => c.verdict === 'send-back' && !c.sentAt)
  // 맡은 대화를 멈추거나 이어 가거나 보관하면 못 보낸 의견의 전달 상태가 달라진다: 작업 파일은 그대로라 여기서 다시 받는다
  const list = useChatList(rid), row = list.data?.chats.find((c) => c.id === v2.chat)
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
  const gone = !!v2.chat && list.isSuccess && holderGone(v2.chat, row)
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
      if (!await askConfirm({ title: tr('보는 사이 계획이 바뀌었습니다. 지금 계획을 승인할까요?', 'The plan changed while you were viewing it. Approve the plan as it is now?'), hint: tr('에이전트가 1절을 다시 냈습니다. 바뀐 글을 먼저 읽으려면 취소하세요.', 'The agent proposed section 1 again. Cancel to read the new text first.'), ok: start ? tr('승인하고 시작', 'Approve and start') : tr('계획 승인', 'Approve the plan') })) return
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
  // 독립 검산 (명세 110): 닫은 작업에서는 열지 않는다
  const onCheck = canWrite && !closed && rid !== LIBRARY_RID ? setCheckId : undefined
  const checked = checkId ? runs.data?.runs.find((r) => r.id === checkId) : undefined
  return (
    <div className="ws-doc" data-ui="작업 문서">
      {checked && <RunCheckDialog rid={rid} task={t} claims={v2.claims} r={checked} onClose={() => setCheckId(null)} />}
      {reviewing && s && <ReviewDialog rid={rid} task={t} claims={v2.claims} sections={s} onClose={() => setReviewing(false)} />}
      <section className="pane">
        <TaskHead task={t} v2={v2} status={status} delivery={delivery} canWrite={canWrite} busy={busy} canApprove={v2.planBy !== 'user' && !!s?.plan.trim() && !planZone.open} canStart={canStart} moves={moves}>
          <ChatMark rid={rid} id={v2.chat} />
          {checking && !marks && <span className="muted" role="status">{tr('근거를 확인하는 중…', 'Checking the evidence…')}</span>}
        </TaskHead>
        {/* 본문 틀은 노트 화면과 같다 (명세 107 H7) */}
        <div className="scroll" ref={scroller} onClick={(e) => { if (!followPath(rid, e)) followLink(rid, e) }}>
          <div className="page-body cn-body td-body">
            <header className="td-top" data-ui="작업 머리">
              <TextButton muted type="button" data-ui="작업 목록으로" onClick={() => go({ page: 'tasks', rid })}>← {tr('작업', 'Tasks')}</TextButton>
              <TaskTitle title={t.title} canEdit={canWrite && !closed} save={saveTitle}>
                <div className="td-line muted"><span className="mono">{t.id}</span>{topic && <>· <TextButton type="button" onClick={() => { if (t.topic) go({ page: 'topic', rid, tid: t.topic }) }}>{topic}</TextButton></>}· <AgentTag by={t.agent} /> · <span>{shortStamp(t.resultAt ?? t.created)}</span></div>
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
              <p className="error-text">{tr(`본문의 절이 맞지 않아 1 · 5절을 고칠 수 없습니다: ${v2.sectionsError ?? ''}`, `Sections 1 and 5 cannot be edited because the body sections do not fit: ${v2.sectionsError ?? ''}`)}</p>
              <ObsidianMarkdown text={t.body} />
            </Card>}

            {s && <PlanSection rid={rid} plan={s.plan} v2={v2} zone={planZone} canWrite={canWrite && !closed} changed={planSeen.changed} reported={!!t.resultAt} canStart={canStart} onSaved={() => onSaved(tr('1절을 저장했습니다', 'Section 1 saved'))} />}

            <TaskReading rid={rid} task={t.id} />

            <section className="td-sec" data-ui="결론">
              <Head n={2} title={tr('결론', 'Conclusion')} who={tr('에이전트가 쓰고, 사용자가 주장마다 판정', 'Written by the agent; you judge each claim')} />
              {s?.summary && <ObsidianMarkdown text={s.summary} />}
              {runs.error && <p className="error-text">{tr(`실행 기록을 읽지 못해 근거의 사실을 보이지 못합니다: ${runs.error.message}`, `The run log could not be read, so run facts are missing: ${runs.error.message}`)}</p>}
              {v2.claims.map((c) => <ClaimCard key={c.id} taskId={t.id} claim={c} marks={marks?.claims.find((m) => m.id === c.id)} marksFailed={!!marksError} runs={runs.data} delivery={delivery} resultAt={t.resultAt} agent={t.agent}
                closed={!!closed} canJudge={canWrite && !closed} onVerdict={verdict}
                onRun={showRun} runAct={onCheck && ((id) => <RunCheckButton r={runs.data?.runs.find((r) => r.id === id)} data={runs.data} onCheck={onCheck} />)} onClaim={showClaim} onProcess={() => to('[data-ui="과정"]')} noteRow={toNote.row(c)} noteFoot={toNote.foot(c)} onCopyLink={toNote.copy(c)} />)}
              {toNote.all}
              {!v2.claims.length && (t.resultAt
                ? <Card data-ui="끝낼 조건 확인"><Line end={endConfirmed(t, v2) && <Tag><span className="g solved" aria-hidden />{tr('확인함', 'Confirmed')}</Tag>}>
                  {tr('판단할 주장이 없는 작업입니다. 완료 조건을 확인하면 끝납니다.', 'This task has no claims to judge. It ends when you confirm the done condition.')}</Line></Card>
                : <Empty>{tr('아직 보고가 없습니다. 첫 보고를 기다립니다.', 'No report yet. Waiting for the first one.')}</Empty>)}
            </section>

            {s && <section className="td-sec" data-ui="과정">
              <Head n={3} title={tr('과정', 'Process')} who={tr('에이전트 · 1절 계획을 따라 차례대로, 막힌 길 포함', 'Agent · in order along the plan, dead ends included')} />
              {s.process ? <ObsidianMarkdown text={s.process} /> : <Empty>{tr('아직 적은 과정이 없습니다.', 'No process written yet.')}</Empty>}
            </section>}

            {s && <section className="td-sec" data-ui="남은 문제 · 다음 일">
              <Head n={4} title={tr('미확인 · 남은 일', 'Not checked · remaining work')} who={tr('에이전트', 'Agent')} />
              {s.issues && <ObsidianMarkdown text={s.issues} />}
              <NextList next={t.next} start={(n) => <NextStart rid={rid} task={t} index={t.next.indexOf(n) + 1} next={n} canStart={canWrite} />} onClaim={showClaim} stateTag={(id) => { const c = v2.claims.find((x) => x.id === id); return c && <ClaimTag c={c} resultAt={t.resultAt} mark={marks?.claims.find((m) => m.id === id)} delivery={delivery} /> }} />
              {!s.issues && !t.next.length && <Empty>{tr('적은 것이 없습니다.', 'Nothing written.')}</Empty>}
            </section>}

            <section className="td-sec" data-ui="사용자 의견">
              <Head n={5} title={tr('사용자 의견', 'Your comments')} who={tr('사용자 구역 · 바로 수정, 에이전트는 덮어쓰지 않음', 'Your section · edit in place; the agent does not overwrite it')} />
              {s && (canWrite ? <ZoneArea zone={opinionZone} rows={3} now={s.opinion} blur
                label={tr('이 작업에 대한 의견 · 메모 (Markdown). 에이전트는 다음에 작업을 읽을 때(task_read) 봅니다.', 'Comments and notes on this task (Markdown). The agent sees them the next time it reads the task (task_read).')} onSaved={() => onSaved(tr('5절을 저장했습니다', 'Section 5 saved'))} />
                : s.opinion && <ObsidianMarkdown text={s.opinion} />)}
              {sent.length > 0 && <EvidenceList data-ui="보낸 의견 목록">{sent.map((c) => <EvidenceRow key={c.id}><Tag line>{tr(`${c.id} 의견 보내기`, `Comment on ${c.id}`)}</Tag><span>{c.reason}</span>
                <span className="muted">{c.sentAt ? tr(`전달 ${shortStamp(c.sentAt)}`, `delivered ${shortStamp(c.sentAt)}`) : delivery === 'waiting' ? tr('보내는 중', 'sending') : delivery === 'no-chat' ? tr('전달 못 함 (받을 대화 없음)', 'not delivered (no conversation)') : tr('전달 못 함', 'not delivered')}</span></EvidenceRow>)}</EvidenceList>}
              <div className="td-line">
                <span className="muted">{tr('2–4절은 에이전트가 씁니다. 고칠 것은 ', 'The agent writes sections 2–4. To change them, use ')}{v2.chat && !gone
                  ? <TextButton type="button" onClick={() => openChatInSidebar(rid, v2.chat ?? '')}>{tr('맡은 에이전트와 대화 ›', 'the conversation with the agent ›')}</TextButton> : tr('오른쪽 에이전트 칸에 말합니다.', 'the agent panel on the right.')}</span>
              </div>
            </section>

            <section className="td-sec" data-ui="실행 기록">
              <Head title={tr('부록 · 실행 · 검증 기록', 'Appendix · runs and checks')} who={<>{tr('앱이 적음', 'Written by the app')} · <span className="mono">{t.id}.runs.jsonl</span></>}>{onCheck && runs.data && <RunCheckMenu data={runs.data} onCheck={onCheck} onReview={s?.process.trim() && v2.claims.length ? () => setReviewing(true) : undefined} />}</Head>
              <OngoingChecks rid={rid} taskId={t.id} chats={list.data?.chats ?? []} />
              {runs.error ? <p className="error-text">{runs.error.message} <TextButton type="button" onClick={() => void runs.refetch()}>{tr('다시 읽기', 'Read again')}</TextButton></p>
                : !runs.data ? <Empty>{tr('읽는 중…', 'Loading…')}</Empty>
                  : runs.data.runs.length || runs.data.reviews?.length || runs.data.skipped ? <TaskRunTable taskId={t.id} data={runs.data} picked={run} onPick={setRun} onCheck={onCheck} /> : <Empty>{tr('실행 기록이 없습니다.', 'No runs recorded.')}</Empty>}
            </section>
          </div>
        </div>
      </section>
    </div>
  )
}

const Head = ({ n, title, who, children }: { n?: number; title: string; who: ReactNode; children?: ReactNode }) =>
  <SecHead ui="절 머리"><h2>{n ? `${n}. ` : ''}{title}</h2><span className="count">{who}</span><span className="sp" />{children}</SecHead>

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

/** 1절: 사용자 구역. 저장하거나 머리줄의 「계획 승인」을 누르면 plan-by: user로 잠긴다. 그 전에는 에이전트가 다시 낼 수 있다. changed = 지난번에 본 계획과 다르다 */
function PlanSection({ rid, plan, v2, zone, canWrite, changed, reported, canStart, onSaved }: { plan: string; v2: TaskV2; zone: Zone; canWrite: boolean; changed: boolean; reported: boolean; canStart: boolean; onSaved(): void; rid: string }) {
  const editing = canWrite && zone.open
  return (
    <section className="td-sec" data-ui="요청">
      <Head n={1} title={tr('요청', 'Request')} who={tr('사용자 구역 · 에이전트는 덮어쓰지 않음', 'Your section · the agent does not overwrite it')}>
        <span className="td-acts">
          {v2.planBy === 'agent' ? <Tag caution data-ui="1절 미확인">{changed ? tr('계획이 바뀜 · 승인 전', 'Plan changed · not approved') : tr('에이전트 제안 · 승인 전', 'Proposed by the agent · not approved')}</Tag> : v2.planBy === 'none' ? <Tag line>{tr('승인 전', 'Not approved')}</Tag> : <span className="muted">{tr(`사용자 승인 ${shortStamp(v2.planConfirmedAt)}`, `Approved by you ${shortStamp(v2.planConfirmedAt)}`)}</span>}
          {canWrite && !editing && <TextButton muted type="button" onClick={zone.start}>{tr('수정', 'Edit')}</TextButton>}
        </span>
      </Head>
      {canWrite && !editing && v2.planBy !== 'user' && plan.trim() && <p className="muted td-next" data-ui="승인하면">{tr('승인하면 에이전트가 이 절을 더 고치지 못합니다.', 'Once you approve, the agent can no longer change this section.')}{!reported && ` ${canStart ? tr('「승인하고 시작」을 누르면 대화가 바로 일을 시작합니다.', '"Approve and start" also starts the work in the conversation.') : tr('자동으로 시작하지는 않으니, 오른쪽 에이전트 칸에서 시작하라고 말해 주세요.', 'It does not start by itself: ask for the start in the agent panel on the right.')}`}</p>}
      {editing ? <ZoneArea zone={zone} rows={8} now={plan} label={tr('목표 · 완료 조건 · 계획 (Markdown)', 'Goal · done condition · plan (Markdown)')} onSaved={onSaved}
        hint={tr('저장하면 1절은 사용자가 승인한 것으로 잠깁니다. 에이전트는 다음에 작업을 읽거나 보고할 때 변경사항을 받습니다(따로 깨우지 않음).', 'Saving locks section 1 as approved by you. The agent gets the change the next time it reads the task or reports (it is not woken).')} />
        : plan.trim() ? <PlanText text={plan} pending={v2.planBy !== 'user'} />
          : <Empty>{tr('목표 · 완료 조건 · 계획이 아직 비어 있습니다. 에이전트가 제안으로 채울 수 있고, 사용자가 바로 적어도 됩니다.', 'Goal, done condition and plan are still empty. The agent may fill them in as a proposal, or you can write them now.')}</Empty>}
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

/** 사용자 구역의 글 상자. blur: 칸을 떠날 때 저장 (5절). 그사이 바뀌었으면 지금 글을 보이고, 덮어쓸지는 사용자가 고른다 */
function ZoneArea({ zone, rows, label, hint, now, blur = false, onSaved }: { zone: Zone; rows: number; label: string; hint?: string; now: string; blur?: boolean; onSaved(): void }) {
  const save = async (over = false) => { if (await zone.save(over)) onSaved() }
  return (
    <div className="field td-zone" data-ui="사용자 구역 입력란">
      <ListArea grow rows={rows} value={zone.text} aria-label={label} placeholder={label} onText={zone.write} onSend={() => void save()} onBlur={blur ? () => { if (zone.dirty && !zone.fail) void save() } : undefined} />
      {zone.fail && <p className="error-text" role="alert">{zone.fail.text}</p>}
      {zone.fail?.conflict && <Card data-ui="지금 글"><p className="muted">{tr('지금 파일의 글', 'What the file says now')}</p>{now.trim() ? <ObsidianMarkdown text={now} /> : <p className="muted">{tr('비어 있음', 'Empty')}</p>}</Card>}
      {(!blur || zone.dirty) && <div className="td-line"><span className="muted">{hint ?? (zone.busy ? tr('저장하는 중…', 'Saving…') : tr('아직 저장하지 않음', 'Not saved yet'))}</span><span className="sp" /><span className="td-acts">
        <Button sm onMouseDown={(e) => e.preventDefault()} disabled={zone.busy} onClick={zone.cancel}>{tr('취소', 'Cancel')}</Button>
        <Button sm primary onMouseDown={(e) => e.preventDefault()} disabled={zone.busy} onClick={() => void save(zone.fail?.conflict)}>{zone.fail?.conflict ? tr('내 글로 덮어쓰기', 'Overwrite with mine') : tr('저장', 'Save')}</Button>
      </span></div>}
    </div>
  )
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
