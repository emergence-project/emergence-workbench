import { useState, type ReactNode } from 'react'
import type { Claim, ClaimMarks, ClaimVerdict, OpinionDelivery, TaskRuns, Verdict } from '@rw/core/contract/tasks'
import { askText } from './askText'
import { josa, t } from './i18n'
import { Icon } from './icons'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { AgentTag } from './parts/NameTag'
import { TextButton } from './parts/Button'
import { Card, CardAct, CardActions, CardLabel, CardTurn } from './parts/Card'
import { ComposeBox } from './parts/Conversation'
import { ClaimPeek, EvidenceList, EvidenceRow } from './parts/Facts'
import { Tag, TagButton } from './parts/Tag'
import { ReviewLines } from './ProofReview'
import { CLAIM_STATE, claimMine, claimState, EVIDENCE_NAME, evidenceGroups, markTexts, type ClaimState, type EvidenceFact } from './taskFacts'
import { useZone } from './taskDocData'
import { shortStamp } from './taskView'
import { ZoneEditor } from './TaskZone'
import { str } from './store'
import { keptDrafts } from './unsent'
import { TaskMoreMenu } from './WorkTasks'

/**
 * 작업 문서 2절의 주장 카드 (명세 107 C2 · C3 · C5 · C7): 앱 판단 카드(SuggestionReview)와 같은 틀 · 단추 차례다.
 * 상단줄은 「주장 C-05」와 상태, 본문은 주장 문장 · 조건 · 근거 줄 · 판정할 것, 하단줄은 쓴 에이전트와 판정 때.
 * 재확인 필요는 사용자 차례라 주황 점이고, 주의 태그는 차례가 아닌 것(비교 못 함 · 닫은 작업의 근거 변경 · 근거의 주의)에만 쓴다.
 */

/** 보내지 않은 의견 글 (주장마다) */
const opinions = keptDrafts('claim', str)

const VERDICT_NAME: Record<ClaimVerdict, string> = { reject: t('기각', 'Rejected'), approve: t('승인', 'Approved'), 'send-back': t('의견 보내기', 'Comment sent'), pause: t('멈춤으로 두기', 'Paused'), discard: t('폐기', 'Dropped') }
const ENDED_BY = { rereport: t('다시 보고함', 'reported again'), replaced: t('새 주장으로 바꿈', 'replaced by a new claim'), rejudge: t('판정을 바꿈', 'verdict changed') }
const endedBy = (h: Claim['history'][number]) => (h.edited ? t('문장을 수정', 'statement edited') : ENDED_BY[h.by])

export function ClaimStateTag({ s }: { s: ClaimState }) {
  const f = CLAIM_STATE[s]
  return <Tag line={f.line} data-ui="주장 상태">{f.dot && <span className={`g ${f.dot}`} aria-hidden />}{f.name}</Tag>
}

/** 주장의 글: 수식이 있을 때만 노트처럼 그린다 (없으면 적은 글자 그대로) */
const ClaimText = ({ text }: { text: string }) => (text.includes('$') ? <ObsidianMarkdown text={text} /> : <>{text}</>)

export interface ClaimCardProps {
  taskId: string
  claim: Claim
  marks: ClaimMarks | undefined
  /** 지문을 견주지 못했다 (요청 실패) */
  marksFailed: boolean
  runs: TaskRuns | undefined
  delivery: OpinionDelivery | undefined
  /** 그 작업의 마지막 보고 때 */
  resultAt: string | undefined
  agent: string
  /** 닫은 작업: 상태만 보이고 판정하지 않는다 */
  closed: boolean
  /** 판정 단추를 둔다 (닫지 않음 · 저장소가 형식 2 쓰기를 켬) */
  canJudge: boolean
  /** 판정 하나를 보낸다. 받아들여졌으면 true */
  onVerdict(claim: string, verdict: Verdict, reason: string | undefined, seen: string): Promise<boolean>
  onRun(id: string): void
  /** 계산 근거 줄 끝의 단추 (독립 검산, RunCheck.tsx) */
  runAct?(id: string): ReactNode
  onClaim(id: string): void
  onProcess(): void
  /** 노트에 반영 (명세 109, ClaimToNote.tsx): 사실 줄 · 카드 본문의 끝 · 「출처 링크 복사」. 작업 문서만 준다 */
  noteRow?: ReactNode
  noteFoot?: ReactNode
  onCopyLink?: (() => void) | undefined
  /** 문장 고치기 (명세 156 C14): 작업 문서만 준다 */
  edit?: { rid: string; save(claim: string, text: string, was: string): Promise<unknown>; reload(): unknown } | undefined
}

export function ClaimCard({ taskId, claim: c, marks, marksFailed, runs, delivery, resultAt, agent, closed, canJudge, onVerdict, onRun, runAct, onClaim, onProcess, noteRow, noteFoot, onCopyLink, edit }: ClaimCardProps) {
  const key = `${taskId}/${c.id}`
  const [opinion, setOpinion] = useState<string | null>(() => opinions.get(key) ?? null)
  const [busy, setBusy] = useState(false)
  const s = claimState(c, resultAt, marks, delivery)
  const zone = useZone(`${edit?.rid ?? ''}/${key}/statement`, c.statement, c.statement, async (text, was) => { await edit?.save(c.id, text, was) }, () => edit?.reload())
  const editing = !!edit && zone.open
  const { changed, unable } = markTexts(marks)
  const write = (v: string) => { opinions.set(key, v); setOpinion(v) }
  // 판정은 화면이 본 지문을 싣는다: 지문을 받기 전에는 판정하지 않는다
  const seen = marks?.seen
  const judge = async (verdict: Verdict, reason?: string) => {
    if (!seen || busy) return false
    setBusy(true)
    try { return await onVerdict(c.id, verdict, reason?.trim() || undefined, seen) } finally { setBusy(false) }
  }
  const send = async () => { if (opinion?.trim() && await judge('send-back', opinion)) { opinions.delete(key); setOpinion(null) } }
  const withReason = async (verdict: Verdict, title: string, ok: string) => {
    const reason = await askText({ optional: true, title, label: t('이유 한 줄 (비워도 됩니다)', 'Reason in one line (optional)'), ok })
    if (reason !== null) void judge(verdict, reason)
  }
  const wait = !seen
  const waitTip = marksFailed ? t('근거를 견주지 못해 판정할 수 없습니다', 'Cannot judge: the evidence could not be checked') : t('근거를 확인하는 중', 'Checking the evidence')
  const groups = evidenceGroups(taskId, c, runs, marks?.drift)
  return (
    <Card kind="claim" wide data-ui="주장 카드" data-ui-item={c.id} data-claim={c.id} aria-label={t(`주장 ${c.id}`, `Claim ${c.id}`)}
      top={<>
        {!closed && claimMine(s) && <CardTurn />}
        <CardLabel>{t(`주장 ${c.id}`, `Claim ${c.id}`)}</CardLabel>
        <ClaimStateTag s={s} />
        {c.negative && <Tag line data-ui="안 됨">{t('안 됨 (부정 결과)', 'Does not hold (negative result)')}</Tag>}
        {c.replacedBy && <TagButton line type="button" data-ui="바뀐 주장" onClick={() => onClaim(c.replacedBy ?? '')}>{t(`${c.replacedBy}${josa(c.replacedBy, '로')} 바꿈`, `Replaced by ${c.replacedBy}`)}</TagButton>}
        {/* 문장을 고치는 동안에는 판정하지 않는다: 저장하기 전의 문장을 승인하게 된다 */}
        {canJudge && !editing && <CardActions>
          <CardAct icon={Icon.comment} label={t('의견 보내기', 'Send comment')} data-ui="주장 의견" className={c.verdict === 'send-back' ? 'on' : undefined} aria-expanded={opinion !== null} disabled={busy || wait}
            tip={wait ? waitTip : t('의견 보내기: 의견과 함께 다시 해 오게 합니다', 'Send comment: the agent works on it again with your comment')}
            onClick={() => setOpinion(opinion === null ? opinions.get(key) ?? (c.verdict === 'send-back' ? c.reason ?? '' : '') : null)} />
          <CardAct icon={Icon.approve} label={t('승인', 'Approve')} data-ui="주장 승인" className={c.verdict === 'approve' ? 'on' : undefined} disabled={busy || wait} tip={wait ? waitTip : undefined} onClick={() => void judge('approve')} />
          {!wait && !busy && <TaskMoreMenu items={[
            { label: t('멈춤으로 두기', 'Pause'), onClick: () => void withReason('pause', t(`주장 ${c.id} 멈춤으로 두기`, `Pause claim ${c.id}`), t('멈춤으로 두기', 'Pause')) },
            { label: t('폐기', 'Drop'), dot: 'stopped', onClick: () => void withReason('discard', t(`주장 ${c.id} 폐기`, `Drop claim ${c.id}`), t('폐기', 'Drop')) },
            ...(edit && !c.replacedBy ? [{ label: t('문장 수정', 'Edit statement'), onClick: () => zone.start() }] : []),
            { label: t('이유 적고 승인', 'Approve with a reason'), onClick: () => void withReason('approve', t(`주장 ${c.id} 승인`, `Approve claim ${c.id}`), t('승인', 'Approve')) },
            ...(onCopyLink ? [{ label: t('출처 링크 복사', 'Copy source link'), onClick: onCopyLink }] : []),
          ]} />}
        </CardActions>}
      </>}
      bottom={<>
        <AgentTag by={agent} />
        {c.verdict && c.verdict !== 'send-back' && c.reason && <span className="td-why">{t('이유', 'Reason')}: {c.reason}</span>}
        {c.judgedAt && <span className="kcard-when">{t(`판정 ${shortStamp(c.judgedAt)}`, `Judged ${shortStamp(c.judgedAt)}`)}</span>}
      </>}>
      <ClaimPeek statement={editing ? <ZoneEditor caret="end" rid={edit.rid} zone={zone} now={c.statement} label={t(`주장 ${c.id}의 문장`, `Statement of claim ${c.id}`)} hint={t('주장의 문장', 'Statement of the claim')} onSaved={() => {}}
        note={c.verdict && c.verdict !== 'send-back' ? t('저장하면 앞의 판정은 이력에 남고, 다시 판정합니다.', 'Saving moves your verdict to the history, and you judge the claim again.') : t('에이전트가 근거가 맞는지 다시 봅니다.', 'The agent checks again that the evidence fits.')} /> : <ClaimText text={c.statement} />}>
        {c.editedAt && <Row name={t('수정', 'Edited')} ui="문장 고침">{t(`${shortStamp(c.editedAt)}에 내가 문장을 고쳤습니다. 에이전트가 근거를 다시 확인하기 전입니다.`, `You edited the statement on ${shortStamp(c.editedAt)}. The agent has not checked the evidence again yet.`)}</Row>}
        <dt>{t('조건', 'Condition')}</dt><dd>{c.condition ? <ClaimText text={c.condition} /> : <span className="muted">{t('(에이전트가 채울 것)', '(the agent fills this in)')}</span>}</dd>
        {groups.length ? groups.map((g) => <Row key={g.kind} name={EVIDENCE_NAME[g.kind]}>
          <EvidenceList data-ui="근거 줄">{g.rows.map((r, i) => <Evidence key={i} r={r} onRun={onRun} onProcess={onProcess} act={r.run && runAct?.(r.run)} />)}</EvidenceList>
        </Row>) : <><dt>{t('근거', 'Evidence')}</dt><dd className="muted">{c.from ? t('아직 없음 (대화에서 막 남긴 주장, 에이전트가 채움)', 'None yet (just kept from a conversation; the agent fills this in)') : t('아직 없음 (에이전트가 채울 것)', 'None yet (the agent fills this in)')}</dd></>}
        {runs?.reviews?.some((v) => v.claim === c.id) && <Row name={t('증명 검토', 'Proof review')} ui="증명 검토 줄"><EvidenceList><ReviewLines claim={c.id} reviews={runs.reviews} onRun={onRun} /></EvidenceList></Row>}
        {!!c.uses?.length && <Row name={t('쓴 정리', 'Theorems used')} ui="쓴 정리">
          <EvidenceList>{c.uses.map((u) => <EvidenceRow key={u.theorem}><span className="mono">{u.theorem}</span>{u.conditions.map((x) => <span key={x.condition} className="muted">{x.condition}: {x.why}</span>)}</EvidenceRow>)}</EvidenceList>
        </Row>}
        {!!c.tried?.length && <Row name={t('막힌 길', 'Tried')} ui="막힌 길">
          <EvidenceList>{c.tried.map((x, i) => <EvidenceRow key={i}><span>{x.method}</span><span className="muted">{x.why}</span>{x.evidence ? <Tag line>{t(`근거 ${x.evidence}`, `Evidence ${x.evidence}`)}</Tag> : <Tag line>{t('근거 없이 그만둠', 'Given up without evidence')}</Tag>}</EvidenceRow>)}</EvidenceList>
        </Row>}
        {c.question && <><dt>{t('판정할 것', 'To judge')}</dt><dd><ClaimText text={c.question} /></dd></>}
        {s === 'recheck' && !closed && <Row name={t('재확인', 'Recheck')} ui="재확인 사유">
          <EvidenceList><EvidenceRow>{changed.map((x) => <Tag key={x}>{x}</Tag>)}</EvidenceRow></EvidenceList>
          {t('승인은 그대로 둡니다. 다시 보고 승인하거나 의견을 보내세요.', 'Your approval stays. Look again, then approve or send a comment.')}
        </Row>}
        {((closed && changed.length > 0) || unable.length > 0) && <Row name={t('주의', 'Caution')} ui="주의">
          <EvidenceList><EvidenceRow>{[...(closed ? changed : []), ...unable].map((x) => <Tag key={x} caution>{x}</Tag>)}</EvidenceRow></EvidenceList>
          <span className="muted">{t('내 차례는 아닙니다.', 'This is not your turn.')}</span>
        </Row>}
        {c.replacedBy && !c.verdict && !closed && <Row name={t('바꿈', 'Replaced')}>
          {t('에이전트가 의견에 새 주장 ', 'The agent answered your comment with the new claim ')}<TextButton type="button" onClick={() => onClaim(c.replacedBy ?? '')}>{c.replacedBy}</TextButton>
          {t(`${josa(c.replacedBy, '로')} 답했습니다. 이 주장은 판정 대기로 돌아왔고, 필요 없으면 ⋯ 폐기로 닫습니다.`, '. This claim is waiting for your verdict again; drop it from ⋯ if you no longer need it.')}
        </Row>}
        {c.verdict === 'send-back' && <Row name={t('의견', 'Comment')} ui="보낸 의견">
          {c.reason} <span className="muted">{s === 'rereport' ? t(`· 전달 ${shortStamp(c.sentAt)} · 에이전트가 다시 보고하면 판정 대기로 돌아옵니다.`, `· Delivered ${shortStamp(c.sentAt)} · Comes back for your verdict when the agent reports again.`)
            : s === 'sending' ? t('· 저장했습니다. 의견을 모아 대화에 보내는 중입니다.', '· Saved. Comments are being gathered and sent to the conversation.')
              : delivery === 'no-chat' ? t('· 저장만 하고 전달하지 못했습니다(받을 대화 없음).', '· Saved but not delivered (no conversation to receive it).') : delivery === 'stopped' ? t('· 저장만 했습니다(대화를 멈춰 둠).', '· Saved but not sent (you stopped the conversation).') : t('· 저장만 하고 전달하지 못했습니다.', '· Saved but not delivered.')}</span>
        </Row>}
        {noteRow}
        {c.verdict === 'approve' && <MarkRow marks={marks} />}
        {c.history.length > 0 && <Row name={t('이력', 'History')}>
          <EvidenceList data-ui="판정 이력">{c.history.map((h, i) => <EvidenceRow key={i} className="muted">{`${shortStamp(h.at)} ${VERDICT_NAME[h.verdict]}${h.reason ? `: ${h.reason}` : ''} → ${shortStamp(h.endedAt)} ${endedBy(h)}`}</EvidenceRow>)}</EvidenceList>
        </Row>}
      </ClaimPeek>
      {noteFoot}
      {canJudge && !editing && opinion !== null && <div className="ns-opinion" data-ui="주장 의견 칸">
        <ComposeBox value={opinion} onChange={write} focus placeholder={t('무엇을 고쳐 다시 해 올지 적기', 'What should be done again, and how')} send={{ onSend: () => void send(), disabled: busy || wait || !opinion.trim() }} />
      </div>}
    </Card>
  )
}

const Row = ({ name, ui, children }: { name: string; ui?: string; children: ReactNode }) => <><dt>{name}</dt><dd data-ui={ui}>{children}</dd></>

/** 근거 한 줄: 실행이면 부록의 그 줄로 가는 칩, 추론이면 3절로.
 *  설명(note)을 맨 위 한 줄로 먼저 보이고, 실행 결과 · 커밋 · 상태 표시는 그 아래 줄에 둔다
 *  (12/24 에이전트 제안 「근거가 한 덩어리로 이어져 무엇을 확인한 근거인지 읽지 못했다」) */
function Evidence({ r, onRun, onProcess, act }: { r: EvidenceFact; onRun(id: string): void; onProcess(): void; act?: ReactNode }) {
  return (
    <EvidenceRow>
      {r.note && <div className="ev-note" data-ui="근거 설명">{r.note}</div>}
      {r.run ? <TagButton line type="button" className="mono" data-ui="실행 칩" title={t('부록의 이 실행으로', 'Go to this run in the appendix')} onClick={() => onRun(r.run ?? '')}>{r.run}</TagButton>
        : r.kind === 'reason' ? <TextButton type="button" onClick={onProcess}>{t('3절 과정', 'Section 3, Process')}{r.ref ? ` · ${r.ref}` : ''}</TextButton>
          : r.ref && <span>{r.ref}</span>}
      {r.finding && <Tag line={!r.finding.against} caution={r.finding.against}>{r.finding.name}</Tag>}
      {r.facts.length > 0 && <span className="ev-facts">{r.facts.join(' · ')}</span>}
      {r.cautions.map((x) => <Tag key={x} caution>{x}</Tag>)}
      {r.tags.map((x) => <Tag key={x} line>{x}</Tag>)}
      {act}
    </EvidenceRow>
  )
}

/** 판정 때의 지문과 지금: 항목마다 이름 · 해시 앞 12자 · 결과 (접어 둔다) */
function MarkRow({ marks }: { marks: ClaimMarks | undefined }) {
  if (!marks || !marks.items.length) return null
  const n = (now: 'match' | 'changed' | 'unable') => marks.items.filter((i) => i.now === now).length
  const counts = [t(`일치 ${n('match')}`, `${n('match')} match`), n('changed') && t(`바뀜 ${n('changed')}`, `${n('changed')} changed`), n('unable') && t(`비교 못 함 ${n('unable')}`, `${n('unable')} not compared`)].filter(Boolean).join(' · ')
  return <Row name={t('지문', 'Fingerprint')} ui="지문">
    <details><summary className="muted">{t(`판정 때 적은 항목 ${marks.items.length}`, `${marks.items.length} items recorded at the verdict`)} · {counts}</summary>
      <EvidenceList>{marks.items.map((i, k) => <EvidenceRow key={k}>
        <span>{i.name}</span>{i.hash && <span className="mono muted">{i.hash.slice(0, 12)}</span>}
        {i.now === 'match' ? <span className="muted">{t('일치', 'Match')}</span> : <Tag caution={i.now === 'unable'}>{i.text ?? (i.now === 'changed' ? t('바뀜', 'Changed') : t('비교 못 함', 'Not compared'))}</Tag>}
      </EvidenceRow>)}</EvidenceList>
    </details>
  </Row>
}
