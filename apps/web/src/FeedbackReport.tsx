// 피드백 표에서 펼친 항목 = 보고서 한 장 + 대화 (12/2 사용자 결정 「이대로 만들기」, 시안 feedback-redesign 3절). 폭과 상관없이 한 칸
import { approvableLines, CENTRAL_ASK_EN, centralUnconfirmed, confirmedInChat, isCentralAsk, partlyDone, userChecks } from '@rw/core'
import { useRef, useState } from 'react'
import { api, type FeedbackItem, type FeedbackPickableKind } from './api'
import { askConfirm } from './askText'
import { isLive } from './AgentChats'
import { AgentLine, goHold, useFeedbackAuto, useFeedbackChat } from './FeedbackAgentLine'
import { ClaimLine, Compose, JudgeButton } from './FeedbackAnswer'
import { OwnTalk, TalkChatHead, useFeedbackTalkChat } from './FeedbackChat'
import { FeedbackTalk, FIELD_NAME, handlingName, InApp } from './FeedbackConversation'
import { BeforeAfter, HandlingPictures } from './FeedbackViewer'
import { feedbackWhen, whenOf } from './feedbackFormat'
import { ChatNow, Clash, EdField, editFieldName, LegacyNote, MineMark, NewVersion, Row, SpecRows, WorkInfo } from './FeedbackSpecRows'
import { draftChanged, draftEdit, draftOf, editProblem, isLegacy, reportView, versionOf, type EditField, type ReportDraft } from './feedbackSpec'
import { canAsk, useFeedbackWait, WaitFoot, WaitLead, WaitRow } from './FeedbackWait'
import { FeedbackChats, useFeedbackLinks } from './FeedbackLinks'
import { useCmdEnter } from './cmdEnter'
import { like } from './store'
import { keptDrafts } from './unsent'
import { APP_STAGE, confirmOnly, GATE_STAGES, LEAD_ASK, PASSED_TIP, passedLabel, primaryOf, STAGES, stageDone, stageOf, waitName, type RowState } from './feedbackRowState'
import { jumpToFeedbackTarget } from './feedbackJump'
import { feedbackKindName as kindName } from './feedbackTags'
import { plural, shown, t } from './i18n'
import { Icon } from './icons'
import { VoiceArea } from './parts/VoiceArea'
import { MemoText } from './memo'
import { uiShown } from './uiNames'
import { Tag } from './parts/Tag'
import { SegmentedInline } from './parts/Segmented'
import { Button, IconButton, TextButton } from './parts/Button'

/** 종류는 에이전트가 처리하며 가린다 (status.yaml의 kind). 아직이면 날짜 파일의 종류 */
export const kindOf = (e: FeedbackItem): string => e.status?.kind ?? e.kind
/** 남긴 이: 나 · 중앙 대화 · 에이전트(받은 에이전트 제안, 12/2) · 다른 사람(피드백 파일 · 미리보기 댓글로 받은 것은 보낸 이름) */
export const whoOf = (e: FeedbackItem): string => (e.source ? shown(e.sender ?? e.source) : e.by === 'central' ? t('중앙 대화', 'Central') : e.by === 'chat' ? t('대화', 'Conversation') : e.by === 'agent' ? t('에이전트', 'Agent') : t('나', 'Me'))

const STAGE_NAME: Record<typeof STAGES[number], string> = {
  보고서: t('보고서', 'Report'), '진행 승인': t('진행 승인', 'Approve to build'), '만드는 중': t('만드는 중', 'Building'), '앱에 반영': t('앱에 반영', 'In the app'), '반영 확인': t('반영 확인', 'Check result'),
}
/** 단계 줄: 지난 단계 ✓, 지금 굵게(사용자 차례면 주황 ●), 두 승인 자리는 점선 밑줄 */
function StageLine({ e, row, asks }: { e: FeedbackItem; row: RowState; /** 다른 PR을 기다릴 때: 합치기를 요청할 수 있나 */ asks: boolean }) {
  const stage = stageOf(e, row, asks)
  if (!stage) return null
  const pale = confirmOnly(row)
  const part = partlyDone(e)
  return (
    <ol className="fbp-stages" data-ui="단계 줄" aria-label={t('단계', 'Stages')}>
      {STAGES.map((s, i) => (
        <li key={s} title={i === APP_STAGE && i < stage.now && !stageDone(e, stage, i) ? t('변경사항이 아직 이 앱에 들어 있지 않거나 알 수 없습니다', 'The fix is not in this app yet, or it is not known') : undefined}
          className={`${stageDone(e, stage, i) ? 'st-done' : i === stage.now ? `st-now${stage.mine ? (pale ? ' st-mine st-pale' : ' st-mine') : ''}` : ''}${GATE_STAGES.includes(i) ? ' st-gate' : ''}`} aria-current={i === stage.now ? 'step' : undefined}>{i === stage.now && stage.mine && <span className={pale ? 'turn-dot pale' : 'turn-dot'} />}{i === stage.now && row.state === '일부 반영' && part ? <span title={PASSED_TIP}>{`${t('일부 반영', 'Partly done')} · ${passedLabel(part)}`}</span> : i === stage.now && row.waits ? waitName(row.waits) : STAGE_NAME[s]}</li>
      ))}
    </ol>
  )
}

/** 사용자 차례의 첫 줄: 주황 굵은 물음 + 한 문장 */
function Lead({ e, row }: { e: FeedbackItem; row: RowState }) {
  const ask = LEAD_ASK[row.state]
  if (!ask) return null
  const q = ask === 'go' ? t('진행할까요?', 'Go ahead?') : ask === 'check' ? t('확인해 주세요.', 'Please check.') : t('답해 주세요.', 'Please answer.')
  const part = row.state === '일부 반영' ? partlyDone(e) : undefined
  const left = part ? part.total - part.met : 0
  const checks = userChecks(e).length
  const say = part ? (approvableLines(e).length ? t(`완료 조건 ${part.total}개 가운데 ${part.met}개가 통과했습니다. 통과한 것만 승인하면 남은 ${left}개는 이 피드백에 남습니다.`, `${part.met} of ${part.total} done conditions passed. Approve only those and the other ${left} stay on this feedback.`)
    : part.met ? t(`통과한 ${part.met}개는 승인했습니다. 진행하면 에이전트가 남은 ${left}개를 마저 합니다.`, `You approved the ${part.met} that passed. Go ahead and the agent finishes the other ${left}.`)
      : t(`완료 조건 ${part.total}개가 남았습니다. 진행하면 에이전트가 마저 합니다.`, `${part.total} done conditions are left. Go ahead and the agent finishes them.`))
    : row.state === '진행 승인' ?t('아직 아무것도 만들지 않았습니다. 이대로 진행하면 만들기 시작합니다.', 'Nothing is built yet. Go ahead and the agent starts building.')
    // 남은 것이 「내가 확인」 조건뿐 (12/28): 에이전트가 할 일은 끝났고, 닫는 것이 그 확인이다
    : row.state === '반영 확인' && checks ? (e.inApp === false ? t(`에이전트가 할 일은 끝났습니다. 고친 코드가 아직 이 앱에 없으니, 업데이트한 뒤 「내가 확인」 ${checks}개를 보고 닫습니다.`, `The agent is done. The fix is not in this app yet: update, check the ${checks} marked “I check”, then close it.`)
      : t(`에이전트가 할 일은 끝났습니다. 「내가 확인」 ${checks}개를 앱에서 보고 맞으면 닫습니다.`, `The agent is done. Check the ${checks} marked “I check” in the app and close it if right.`))
    : row.state === '반영 확인' ? (e.inApp === false ? t('고친 코드가 아직 이 앱에 없습니다. 업데이트한 뒤 앱에서 확인하세요.', 'The fix is not in this app yet. Update, then check it in the app.')
      // 들어 있는지 모르면 들어갔다고 하지 않는다: 단계 줄 「앱에 반영」의 ✓와 같은 규칙 (12/25)
      : e.inApp === true ? t('변경사항이 앱에 들어갔습니다. 앱에서 보고 맞으면 닫습니다.', 'The fix is in the app. Check it there and close it if it is right.') : t('앱에서 보고 맞으면 닫습니다.', 'Check it in the app and close it if it is right.'))
      : row.state === '답 확인' ? t('답을 읽고 맞으면 닫습니다.', 'Read the answer and close it if it is right.')
        : isCentralAsk(e.status) ? t('중앙 대화가 남긴 글이 말씀하신 뜻과 맞나요? 맞으면 진행, 아니면 중단으로 알려 주세요.', 'Does the text the central conversation left match what you meant? Proceed if so, or Stop.') : t('아래 「정할 것」에 답해 주세요.', 'Answer “To decide” below.')
  return <p className="fbp-lead" data-ui="첫 줄 물음"><b className={confirmOnly(row) ? 'pale' : undefined}>{q}</b> {say}</p>
}


/** 행동 줄 왼쪽의 한 줄 안내 */
const footHint = (row: RowState): string => ({
  '진행 승인': t('승인하면 만들기 시작합니다. 고칠 점은 의견으로 보냅니다.', 'Approve to start building. Send changes as a reply.'),
  '일부 반영': t('필요 없는 조건은 보고서 수정에서 뺍니다.', 'Remove a condition you do not need with Edit report.'),
  '반영 확인': t('맞으면 닫고, 아니면 의견을 보냅니다.', 'Close it if it is right, or send a reply.'),
  '답 확인': t('맞으면 닫고, 아니면 의견을 보냅니다.', 'Close it if it is right, or send a reply.'),
  '답 필요': t('아래 입력란에 답을 적어 보냅니다.', 'Write your answer in the box below.'),
  '만드는 중': t('에이전트가 만드는 중입니다.', 'The agent is building it.'),
  '에이전트 차례': t('에이전트 차례입니다.', 'It is the agent\'s turn.'),
  기다림: '', // 기다림의 행동 줄은 WaitFoot
  끝남: t('끝난 피드백입니다. 다시 열려면 의견을 보냅니다.', 'This is done. Send a reply to reopen it.'),
}[row.state])

/** 자동 처리를 켰을 때의 안내: 고칠 점은 아래 대화에서 말하고 보고서가 그에 맞춰 새 판이 된다 (12/23) */
const talkHint = (row: RowState): string => ({
  '진행 승인': t('고칠 점은 아래 대화에 말하면 보고서가 새로 고쳐집니다.', 'Say what to change in the conversation below and the report is updated.'),
  '일부 반영': footHint(row),
  '반영 확인': t('맞으면 닫고, 아니면 아래 대화에 말합니다.', 'Close it if it is right, or say so in the conversation below.'),
  '답 확인': t('맞으면 닫고, 아니면 아래 대화에 말합니다.', 'Close it if it is right, or say so in the conversation below.'),
  '답 필요': t('아래 대화에서 답하거나, 이대로 진행합니다.', 'Answer in the conversation below, or go ahead as is.'),
  '만드는 중': footHint(row),
  '에이전트 차례': footHint(row),
  기다림: footHint(row),
  끝남: t('끝난 피드백입니다. 다시 열려면 아래 대화에 말합니다.', 'This is done. Say so in the conversation below to reopen it.'),
}[row.state])

/** 행동 줄: 왼쪽 안내, 오른쪽 의견 보내기(아래 입력란으로) + 주 버튼. 자동 처리를 켰으면(talks) 말은 아래 대화에서 하므로 의견 보내기를 쓸 수 없다 */
function Foot({ e, row, onReply, stale, talks }: { e: FeedbackItem; row: RowState; onReply(): void; stale?: boolean; talks: boolean }) {
  const verdict = primaryOf(row, talks)
  const hold = goHold(useFeedbackChat(e).chat?.state)
  return (
    <div className="fbp-foot">
      <span className="muted fbp-foot-hint">{(verdict === '진행' && hold) || (talks ? talkHint(row) : footHint(row))}</span>
      <span className="sp" />
      <Button type="button" data-ui="의견 남기기" disabled={talks} title={talks ? t('자동 처리를 켜서 아래 대화에 바로 말합니다', 'Auto handling is on: talk in the conversation below') : undefined} onClick={onReply}>{t('의견 보내기', 'Send a reply')}</Button>
      <JudgeButton e={e} verdict={verdict} stale={stale} hold={hold} />
    </div>
  )
}

/** 지난 처리(revised): 맨 아래 「이전 판 n개」로 펼친다 */
function Earlier({ e }: { e: FeedbackItem }) {
  const revised = e.status?.revised ?? []
  if (!revised.length) return null
  return (
    <details className="fbp-earlier" data-ui="고친 이력">
      <summary>{t(`이전 판 ${revised.length}개`, plural(revised.length, 'earlier version'))}</summary>
      {[...revised].reverse().map((h) => (
        <div key={h.at} className="fbp-old">
          <span className="muted">{whenOf(h.handled_at ?? h.at)}</span>
          <dl className="fbp-rep-table">{(['understood', 'cause', 'note'] as const).map((f) => h[f] && <Row key={f} name={FIELD_NAME[f]}><MemoText text={h[f]} /></Row>)}</dl>
          <BeforeAfter e={e} pictures={h.pictures} />
        </div>
      ))}
    </details>
  )
}

/** 고치다 만 보고서 (항목마다): 접었다 펴도 남고, 남아 있는 동안 저절로 새로 고치기가 미룬다 (unsent.ts). 바뀐 것이 있을 때만 쥔다 */
const reportDrafts = keptDrafts<ReportDraft>('report', like({ title: '', done: [], change: '', keep: '', decided: '', orig: { title: '', done: [], change: '', keep: '', decided: '' } }), { words: (d) => [d.title, ...d.done, d.change, d.keep, d.decided].filter(Boolean).join('\n') })

/** 결과를 알린 뒤 · 끝난 항목에는 옛 양식 안내를 두지 않는다 (진행할 일이 없다) */
const RESULT_STATES: readonly RowState['state'][] = ['반영 확인', '답 확인', '끝남']

/**
 * 펼친 항목: 보고서 한 장(머리 · 단계 · 제목 · 첫 줄 · 표 · 그림 · 행동 줄 · 이전 판)과 그 아래 대화 · 입력란.
 * 보고서는 작업 명세다 (12/2 PR1b): 완료 조건 · 건드릴 영역 · 정한 것 · 작업 정보. 펼쳐 둔 동안 새 판이 오면 알림 한 줄을 띄우고 누를 때 바꾼다.
 * 연필로 같은 표에서 고치고, 저장하면 사용자 답의 코멘트(edit)로 남아 에이전트 차례가 된다
 */
export function FeedbackEntry({ e, row, onFold }: { e: FeedbackItem; row: RowState; onFold(): void }) {
  const box = useRef<HTMLElement>(null)
  const talk = useFeedbackTalkChat(e)
  // 자동 처리를 켰으면 의견 대신 맡은 대화 (12/23)
  const auto = useFeedbackAuto(e)
  // 보던 판: 펼친 뒤 처리 시각이 바뀌면 새 판. 보기를 누르기 전에는 보던 판의 처리 기록을 그대로 보인다
  const [seen, setSeen] = useState(e.status?.handled_at)
  const snap = useRef(e.status)
  const cur = e.status?.handled_at
  if (seen === undefined && cur !== undefined) setSeen(cur)
  const stale = seen !== undefined && cur !== seen
  if (!stale) snap.current = e.status
  const vis: FeedbackItem = stale ? { ...e, status: snap.current } : e
  const st = vis.status
  const view = reportView(vis)
  const [draft, setDraftNow] = useState<ReportDraft | null>(() => reportDrafts.get(e.key) ?? null)
  const setDraft = (d: ReportDraft | null) => {
    setDraftNow(d)
    if (d && draftChanged(d)) reportDrafts.set(e.key, d); else reportDrafts.delete(e.key)
  }
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  // 새 판에서도 바뀐 칸 (저장하지 않고 짚는다)
  const [conflicts, setConflicts] = useState<ReadonlySet<EditField>>(new Set())
  const canEdit = !!st?.handled_at && row.state !== '끝남' && !isCentralAsk(st) && !centralUnconfirmed(e)
  const stopEdit = () => { setDraft(null); setEditError(null); setConflicts(new Set()) }
  const save = () => {
    if (!draft || saving) return
    // 지금 파일의 판(보던 판이 아니라 가장 새 판)에 견준다: 시작한 판에서 바뀐 칸만 보내고, 새 판에서도 바뀐 칸은 막는다 (12/2 검토)
    const base = e.status?.handled_at
    const { edit, conflicts: clash } = draftEdit(draft, reportView(e))
    setConflicts(new Set(clash))
    if (clash.length) {
      setEditError(t(`새 판이나 다른 곳의 고침에서도 바뀐 칸이라 저장하지 않았습니다: ${clash.map(editFieldName).join(' · ')}. 취소하고 다시 열어 고쳐 주세요`, `Not saved: a new version or an edit made elsewhere also changed ${clash.map(editFieldName).join(', ')}. Cancel and edit it again`))
      return
    }
    const bad = editProblem(edit)
    if (bad) { setConflicts(new Set([bad])); setEditError(bad === 'done_when' ? t('완료 조건을 한 줄 이상 적어 주세요', 'Write at least one done condition') : t('건드릴 영역을 한 줄 이상 적어 주세요', 'Write at least one line under Areas')); return }
    if (!Object.keys(edit).length || !base) { stopEdit(); return }
    setSaving(true)
    api.editFeedbackReport(e.key, base, edit).then(stopEdit, (err: Error) => setEditError(err.message)).finally(() => setSaving(false))
  }
  const cmdEnter = useCmdEnter(save)
  const reply = () => {
    const field = box.current?.querySelector<HTMLTextAreaElement>('[data-ui="코멘트 입력란"] textarea')
    field?.scrollIntoView({ block: 'center' }); field?.focus()
  }
  const ask = st?.ask && !isCentralAsk(st) ? st.ask : undefined
  const n = versionOf(st)
  const wait = useFeedbackWait(e.key, row.waits)
  const related = useFeedbackLinks(e.key)
  const editing = !!draft
  return (
    <article ref={box} className={`fbp-entry${row.mine ? ' mine' : ''}`} data-ui="피드백 항목" data-ui-item={`${e.time} ${e.target}`} data-fb-key={e.key}>
      <section className={`fbp-rep${editing ? ' editing' : ''}`} data-ui="피드백 보고서"
        onKeyDown={editing ? (ev) => { cmdEnter.onKeyDown(ev) } : undefined} onCompositionEnd={editing ? cmdEnter.onCompositionEnd : undefined}>
        <div className="fbp-rep-head">
          <Tag>{kindName(kindOf(e))}</Tag>
          <span className="muted fbp-rep-meta">{[`${t('남긴 이', 'By')} ${whoOf(e)}`, feedbackWhen(e.date, e.time), e.version && `${t('남긴 버전', 'Version')} ${e.version}`, st?.handled_at && t(`보고서 ${n}판 ${whenOf(st.handled_at)}`, `Report v${n} ${whenOf(st.handled_at)}`)].filter(Boolean).join(' · ')} · <Spot e={e} /></span>
          {confirmedInChat(e) && st?.confirmed && <Tag data-ui="대화에서 확인함" title={t('이 처리를 한 대화에서 결과를 보고 끝내서, 승인을 다시 묻지 않고 닫았습니다. 다시 열려면 의견을 보냅니다', 'You saw the result and closed this in the conversation that handled it, so it was closed without asking you to approve again. Send a reply to reopen it')}>{t('대화에서 확인함', 'Confirmed in conversation')} · {whenOf(st.confirmed)}</Tag>}
          <span className="sp" />
          <AgentLine e={e} />
          {canEdit && <IconButton type="button" on={editing} className="fbp-rep-edit" data-ui="보고서 수정" data-tip={t('수정', 'Edit')} aria-label={t('보고서 수정', 'Edit the report')} aria-pressed={editing}
            onClick={() => { if (editing) stopEdit(); else { setEditError(null); setConflicts(new Set()); setDraft(draftOf(view, st?.handled_at)) } }}>{Icon.pencil}</IconButton>}
          <IconButton type="button" className="fbp-foldback" data-ui="접기" data-tip={t('접기', 'Collapse')} aria-label={t('접기', 'Collapse')} onClick={onFold}>{Icon.fold}</IconButton>
        </div>
        {stale && <NewVersion n={versionOf(e.status)} at={cur} onShow={() => setSeen(cur)} />}
        <StageLine e={e} row={row} asks={canAsk(wait)} />
        {draft
          ? <h3 className="fbp-rep-title"><EdTitle draft={draft} setDraft={setDraft} />{conflicts.has('title') && <Clash />}</h3>
          : <h3 className="fbp-rep-title">{view.title}{view.mine.has('title') && <MineMark />}</h3>}
        {editing
          ? <p className="fbp-edit-hint" data-ui="고치는 중 안내">{t('고치는 중 · 밑줄 친 곳을 눌러 고칩니다. 흐린 칸은 고칠 수 없습니다.', 'Editing · Click an underlined part to edit it. Dimmed parts cannot be edited.')}</p>
          : row.waits ? <WaitLead n={row.waits} wait={wait} /> : <Lead e={e} row={row} />}
        <dl className="fbp-rep-table" data-ui="처리 요약">
          <Row name={t('원문', 'Original')} ui="피드백 원문" locked={editing}><Original e={e} /></Row>
          {st?.cause && <Row name={FIELD_NAME.cause} locked={editing}><MemoText text={st.cause} /></Row>}
          <SpecRows e={vis} view={view} draft={draft} setDraft={setDraft} conflicts={conflicts} />
          {st?.note && <Row name={handlingName(st.state)} locked={editing}><MemoText text={st.note} /></Row>}
          {row.waits && <Row name={t('기다리는 PR', 'Waiting for')} ui="기다리는 PR" locked={editing}><WaitRow n={row.waits} wait={wait} /></Row>}
          {ask && <Row name={t('정할 것', 'To decide')} ui="물음" locked={editing}><MemoText text={ask} /></Row>}
          {isCentralAsk(st) && <Row name={t('정할 것', 'To decide')} ui="물음">{t(st!.ask!, CENTRAL_ASK_EN)}</Row>}
          {st?.commit && <Row name={t('결과', 'Result')} locked={editing}><span className="mono">{st.version ?? st.commit}</span><InApp e={e} /></Row>}
          {!!related.length && <Row name={t('관련 대화', 'Related conversations')} ui="피드백 관련 대화" locked={editing}><FeedbackChats links={related} /></Row>}
          {st && <WorkInfo st={st} locked={editing} />}
        </dl>
        {isLegacy(st) && !RESULT_STATES.includes(row.state) && <LegacyNote />}
        {st && <div className="fbp-figs"><HandlingPictures e={vis} judge={{ row, stale, n, onNew: () => setSeen(cur) }} /></div>}
        {e.merged && (
          <details className="fbp-merged" data-ui="합친 코멘트">
            <summary>{t(`같은 지적 ${e.merged.length}건을 이 항목으로 합침`, `Merged ${plural(e.merged.length, 'duplicate')} into this item`)} · {e.merged.map((m) => `${m.date.slice(5)} ${m.time}`).join(', ')}</summary>
            {e.merged.map((m) => (
              <div key={`${m.source ?? ''} ${m.date} ${m.time} ${m.n}`} className="fbp-merged-one">
                <span className="muted">{m.date.slice(5)} {m.time} · {m.source ? `${m.source} · ` : ''}{kindName(m.kind)} · {uiShown(m.target)}</span>
                <MemoText text={m.text} />
              </div>
            ))}
          </details>
        )}
        {!row.waits && <ClaimLine e={e} />}
        {editing
          ? (
            <div className="fbp-edit-bar" data-ui="보고서 수정 줄">
              <span className="muted">{t('저장하면 대화에 「보고서를 고침」으로 남고, 에이전트가 다음 판에 반영합니다.', 'Saving leaves "Edited the report" in the conversation, and the agent puts it in the next version.')}</span>
              {editError && <span className="error-text" role="alert">{editError}</span>}
              <span className="sp" />
              <TextButton type="button" onClick={stopEdit}>{t('취소', 'Cancel')}</TextButton>
              <Button type="button" primary className="tip-end" data-ui="보고서 저장" disabled={saving} data-tip={t('저장 (⌘↵)', 'Save (⌘↵)')} onClick={save}>{t('저장', 'Save')}</Button>
            </div>
          )
          : row.waits ? <WaitFoot wait={wait} /> : <Foot key={seen} e={e} row={row} onReply={reply} stale={stale} talks={auto.on} />}
        <div className="fbp-rep-foot">
          <Earlier e={vis} />
          <ChatNow chat={talk.chat} live={talk.live} />
        </div>
      </section>
      <div className="fbp-talk-head" data-ui={talk.chat ? '에이전트 진행' : '대화 머리'}>
        <b>{auto.on ? t('대화', 'Conversation') : t('의견', 'Reply')}</b>
        {auto.chat ? <TalkChatHead chat={auto.chat} live={isLive(auto.chat.state)} /> : talk.chat && <TalkChatHead chat={talk.chat} live={talk.live} bundle={talk.bundle} />}
        {auto.off && !talk.chat && <span>{t('자동 처리가 꺼져 있어, 에이전트는 맡긴 뒤에 읽습니다', 'Auto handling is off: the agent reads this after you hand it off')}</span>}
      </div>
      {auto.chat
        ? <OwnTalk e={e} chat={auto.chat} />
        : <>
          <FeedbackTalk e={e} chatLines={talk.lines} />
          <Compose e={e} base={seen} pill />
        </>}
    </article>
  )
}

/** 고치는 동안의 제목 칸 */
const EdTitle = ({ draft, setDraft }: { draft: ReportDraft; setDraft(d: ReportDraft): void }) =>
  <EdField single value={draft.title} label={t('제목', 'Title')} onChange={(v) => setDraft({ ...draft, title: v })} />

/** 부위: 그 자리로 가는 링크 (갈 화면이 있을 때만) */
export function Spot({ e }: { e: FeedbackItem }) {
  const name = uiShown(e.target)
  return e.route
    ? <TextButton type="button" className="fbp-spot" data-ui="그 자리로 가기" title={`${t('그 자리로 가기', 'Go to the spot')}: ${name}`} onClick={(ev) => { ev.stopPropagation(); jumpToFeedbackTarget(e.route, e.target) }}>{name}</TextButton>
    : <span className="fbp-spot">{name}</span>
}

/** 원문 칸: 교정문이 있으면 교정문, 「원문 보기」로 원문. 내 글이면 고치기 · 지우기 */
function Original({ e }: { e: FeedbackItem }) {
  const [raw, setRaw] = useState(false)
  const mine = !e.source
  const original = mine ? <FeedbackText e={e} locked={!!e.status && !isCentralAsk(e.status)} /> : <div className="fbp-text"><MemoText text={e.text} /></div>
  if (!e.status?.clean) return original
  return <>
    {raw ? original : <div className="fbp-text"><MemoText text={e.status.clean} /></div>}
    <TextButton sm type="button" className="fbp-raw" onClick={() => setRaw((v) => !v)}>{raw ? t('교정문 보기', 'Show corrected text') : t('원문 보기', 'Show original')}</TextButton>
  </>
}

/**
 * 피드백 글: 읽기, 고치기, 지우기. 피드백 화면과 피드백 모드의 "이번에 남긴 코멘트"가 함께 쓴다.
 * locked: 관리자가 처리한 글은 고치지 않는다 (10/9 11:18). 지우기는 남는다.
 * bubble: 오른쪽 말풍선 .ac-me (피드백 모드의 목록)
 */
const PICKABLE: readonly FeedbackPickableKind[] = ['수정', '질문', '제안']
const pickable = (k: string): FeedbackPickableKind | null => PICKABLE.find((x) => x === k) ?? null

export function FeedbackText({ e, locked, bubble, onChanged }: { e: Pick<FeedbackItem, 'date' | 'time' | 'target' | 'n' | 'text' | 'kind'>; locked?: boolean; bubble?: boolean; onChanged?(text: string | null, kind?: FeedbackPickableKind): void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(e.text)
  /** 고치는 동안 고른 유형 (10/11: 글뿐 아니라 수정 · 질문 · 제안도 고친다). 이전 기록의 유형은 고르기 전까지 그대로 */
  const [kind, setKind] = useState<FeedbackPickableKind | null>(pickable(e.kind))
  const [error, setError] = useState<string | null>(null)
  const at = { date: e.date, time: e.time, target: e.target, n: e.n }
  const changedKind = kind && kind !== e.kind ? kind : undefined
  const save = (text: string | null) => {
    api.editFeedback(at, text, text === null ? undefined : changedKind).then(() => { setEditing(false); setError(null); onChanged?.(text, changedKind) }).catch((err: Error) => setError(err.message))
  }
  const cancel = () => { setEditing(false); setKind(pickable(e.kind)) }
  if (!editing) {
    return (
      <div className={`fbp-text${bubble ? ' ac-me' : ''}`}>
        <MemoText text={e.text} />
        {/* 10/4 15:54 "고치기 지우기 우측 상단으로 옮기고 아이콘으로" */}
        <span className="fbp-edit fbp-edit-icons hover-actions">
          {!locked && <IconButton sm title={t('수정', 'Edit')} aria-label={t(`수정: ${e.date} ${e.time} 피드백`, `Edit: ${e.date} ${e.time} feedback`)} onClick={() => { setDraft(e.text); setKind(pickable(e.kind)); setEditing(true) }}>{Icon.pencil}</IconButton>}
          <IconButton sm title={t('삭제', 'Delete')} aria-label={t(`삭제: ${e.date} ${e.time} 피드백`, `Delete: ${e.date} ${e.time} feedback`)}
            onClick={() => void askConfirm({ title: t('이 피드백을 지울까요?', 'Delete this feedback?'), hint: t('그날 피드백 파일에서 이 항목만 지워지고, 처리 기록(feedback/status.yaml)은 그대로 남습니다.', 'Only this item is removed from that day\'s feedback file. The handling record (feedback/status.yaml) stays.'), ok: t('삭제', 'Delete') }).then((y) => { if (y) save(null) })}>{Icon.trash}</IconButton>
        </span>
        {error && <div className="error-text">{error}</div>}
      </div>
    )
  }
  return (
    <div className="fbp-text">
      <VoiceArea className="fbp-input" grow autoFocus value={draft} onText={setDraft} onSend={() => { if (draft.trim()) save(draft) }}
        onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); cancel() } }} row={(mic) => <span className="fbp-edit on">
        <SegmentedInline small className="fbp-kind" role="radiogroup" aria-label={t('유형', 'Type')} data-ui="피드백 유형 고르기">
          {PICKABLE.map((k) => <button key={k} type="button" role="radio" className={kind === k ? 'on' : ''} aria-checked={kind === k} onClick={() => setKind(k)}>{kindName(k)}</button>)}
        </SegmentedInline>
        {mic}
        <Button onClick={cancel}>{t('취소', 'Cancel')}</Button>
        <Button primary className="tip-end" disabled={!draft.trim()} data-tip={t('저장 (⌘↵)', 'Save (⌘↵)')} onClick={() => save(draft)}>{t('저장', 'Save')}</Button>
      </span>} />
      {error && <div className="error-text">{error}</div>}
    </div>
  )
}

