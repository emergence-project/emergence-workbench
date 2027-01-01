import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { approvableLines, CENTRAL_ASK_EN, conceptOfRecord, isCentralAsk, partlyDone, userChecks } from '@rw/core'
import { api, type FeedbackItem } from '../api'
import { ApproveButton, askOpinion, Compose } from '../FeedbackAnswer'
import { Card, CardActions, CardLabel, cardClass, CardTurn, type CardKind } from '../parts/Card'
import { eulReul, plural, t } from '../i18n'
import { kindLabel, recordTitleLabel } from '../recordLabels'
import { Icon } from '../icons'
import { RecordList } from '../RecordList'
import { RECORD_KIND_ICON } from '../recordKindIcon'
import { recordKind, recordRoute } from '../recordsPanelHelpers'
import { fixPictures } from '../feedbackPictures'
import { feedbackKindName, REPLY } from '../feedbackTags'
import { passedLabel, userCheckName } from '../feedbackRowState'
import { go, type Route } from '../router'
import { agentName, TASK_STATE_LABEL, taskLine } from '../taskView'
import { AgentTag } from '../parts/NameTag'
import { NoticePlace, noticeKindName, placeNameOf, type Notice } from '../NoticeBell'
import { recordLine } from '../workRecords'
import { SendBackRow, sendJudgment, TaskCard } from '../WorkTasks'
import { qk } from '../queries'
import { ApproveConfirmAll, approveEach } from '../TurnGroup'
import { usePhone } from '../phoneLayout'
import { HomeTurnLine } from './HomeTurn'
import { PhoneLine } from './lines'
import { MakeSheet } from './MakeSheet'
import { opens } from './opens'
import { useScreenBar } from './screen'
import { Sheet } from './Sheet'
import { ChatTurnCard, RecordTurnReply, whereLabel, WhereTo } from './TurnReply'
import { FoldLine, goTurn, Project } from './TurnFold'
import { asksFirst, emptyTurns, failedIn, feedbackTurns, foldTurns, homeTurns, inOrder, isConfirm, isOldTurn, researchTurns, turnPlace, turnPlaces, turnSum, useTurns, type TurnFold, type TurnItem } from './turns'
import { Empty } from '../parts/Empty'
import { Select } from '../parts/Select'
import { Tag } from '../parts/Tag'
import { Button, TextButton } from '../parts/Button'
import { Banner } from '../parts/Banner'

/**
 * 폰의 답할 것 (12/26 사용자 승인): 홈의 맨 위(scope research, max장까지) · 「답할 것 n」 화면(#/turns) · 관리 › 피드백(scope feedback)이 이 목록 하나를 쓴다.
 * 맥 폭의 #/turns는 앱의 일까지 모두 보인다. 알림 종의 「모두 보기 ›」와 중앙의 작업 현황 「앱 전체 n ›」이 이 화면을 연다 (2027-01-01 시안 A).
 * 모든 프로젝트에서 나를 기다리는 것을 카드로. 같은 곳 · 같은 종류가 많으면 한 줄로 접는다(TurnFold.tsx). 결과를 알린 피드백은 카드의 승인 · 진행 · 중단을 바로 누르고,
 * 글이 필요한 답(질문 · 반려)과 기록 · 맡긴 일은 폰에서는 카드를 눌러 아래에서 올라오는 시트에서 한다. 시트 안은 맥 화면과 같은 부품이다. 맥에서는 카드를 누르면 그 자리로 간다.
 */
export function PhoneTurns({ scope: given, max, above, place: wanted, old = false, onSaved }: { /** 홈: 바로 위 「허락을 기다림」에 이미 있는 대화. 수는 그대로 센다 */ above?: readonly string[]; scope?: 'research' | 'feedback'; /** 홈: 이만큼의 줄만 보이고 나머지는 「모두 n ›」 */ max?: number; /** 이 곳의 것만 (맥 폭, 주소의 ?place=) */ place?: string; /** 일주일 넘은 것만 (폰, 주소의 ?old=1): 홈의 「일주일 넘은 것 n개」가 연다 */ old?: boolean; onSaved(m: string): void }) {
  const phone = usePhone(), { items: all, loading, failed: unread } = useTurns()
  const scope = given ?? (phone ? 'research' : undefined), [memo, setMemo] = useState(false)
  const failed = failedIn(unread, scope)
  const scoped = scope === 'research' ? researchTurns(all) : scope === 'feedback' ? feedbackTurns(all) : all
  // 고른 곳에 남은 것이 없으면 전체로 돌아간다 (알림 종과 같다)
  const places = turnPlaces(scoped), place = !phone && places.some((p) => p.id === wanted) ? wanted : undefined
  const items = place ? scoped.filter((x) => turnPlace(x) === place) : phone && old ? scoped.filter((x) => isOldTurn(x)) : scoped
  const count = turnSum(items)
  useScreenBar(phone && scope === 'research' && !max ? { title: old ? t(`일주일 넘은 것 ${count}`, `Over a week old ${count}`) : count ? t(`답할 것 ${count}`, `${count} to answer`) : t('답할 것', 'To answer') } : null)
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const [open, setOpen] = useState<string | null>(null)
  // 카드의 「질문」 단추로 연 시트: 의견 종류를 질문으로 골라 둔다
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 카드에서 바로 보낸 답: 끝날 때까지 그 카드의 단추를 꺼서 두 번 보내지 않게 (맥 피드백 화면의 busy와 같다)
  const [busy, setBusy] = useState<string | null>(null)
  const sheet = open ? items.find((x) => x.key === open) : undefined
  // 결정 필요는 카드, 확인만은 그 아래에 옅은 한 줄씩 (11/23 시안 turn-split ④). 11/30부터 묶음 머리 없이 한 목록
  const confirm = items.filter(isConfirm)
  // 「내가 확인」 조건이 남은 피드백은 한꺼번에 승인하지 않는다 (12/28): 보지 않고 확인한 것이 된다
  const bulk = confirm.filter((x) => x.kind !== 'feedback' || !userChecks(x.item).length)
  const client = useQueryClient()
  const approve = (x: TurnItem): Promise<unknown> => x.kind === 'feedback' ? api.reviewFeedback(x.item.key, '승인', undefined, x.item.status?.handled_at)
    : x.kind === 'task' ? sendJudgment(x.rid, x.task, 'approve', {}, () => undefined, () => client.invalidateQueries({ queryKey: qk.tasks(x.rid) })) : Promise.resolve()
  const act = (key: string, send: () => Promise<unknown>) => {
    setError(null); setBusy(key)
    send().catch((e: Error) => setError(e.message)).finally(() => setBusy(null))
  }
  // 폰은 허락 카드가 열린 대화부터 (2027-01-02). 맥의 차례는 그대로다
  const cards = phone ? asksFirst(inOrder(items)) : inOrder(items)
  // 누르면 폰은 시트, 맥은 그 자리 (2027-01-01). 글이 필요한 답의 단추(ask)는 맥에서도 시트에서 적는다
  const show = (x: TurnItem, ask = false) => { if (!ask && (!phone || x.kind === 'notice')) return goTurn(x); setAsking(ask); setOpen(x.key) }
  const card = (x: TurnItem) => x.kind === 'notice' ? <NoticeCard key={x.key} notice={x.notice} projects={projects} /> : <TurnCard key={x.key} x={x} onOpen={(ask) => show(x, ask)} busy={busy === x.key} act={(send) => act(x.key, send)} onSaved={onSaved} />
  const row = (x: TurnItem | TurnFold) => x.kind === 'fold' ? <FoldLine key={x.key} fold={x} onPick={show} /> : card(x)
  const alerts = <>
    {error && <Banner danger>{error}</Banner>}
    {failed.length > 0 && <Banner danger>{t(`${failed.join(' · ')}${eulReul(failed[failed.length - 1]!)} 읽지 못해 그 차례가 빠져 있습니다. 잠시 뒤 다시 열어 보세요.`, `Could not read ${failed.join(', ')}, so those turns are missing. Open this again in a moment.`)}</Banner>}
  </>
  const answering = sheet && <TurnSheet x={sheet} ask={asking} onClose={() => setOpen(null)} onSaved={onSaved} />
  // 홈의 맨 위: 짧은 줄 몇 개와 「모두 n ›」 (2027-01-02 사용자 승인, 전에는 카드 두 장). 확인만 줄은 「모두」 안에서 본다
  const home = homeTurns(items), lines = home.shown.filter((x) => x.kind !== 'notice' || !x.notice.chat || !above?.includes(x.notice.chat)).slice(0, max), past = turnSum(home.old)
  if (max) return (
    <section className="ph-lines" data-ui="홈의 답할 것">
      <div className="ph-lines-head"><h2>{t('답할 것', 'To answer')}</h2>{items.length > 0 && <button type="button" className="ph-all" data-ui="답할 것 모두" onClick={() => go({ page: 'turns' })}>{count ? t(`모두 ${count}`, `All ${count}`) : t(`확인 ${confirm.length}`, `Confirm ${confirm.length}`)} ›</button>}</div>
      {alerts}
      {lines.length + past > 0 && <div className="ph-lines-box">
        {/* 수로만 아는 것(수정 검토 · 흐름)은 시트가 없어 그 화면으로 간다 */}
        {lines.map((x) => <HomeTurnLine key={x.key} x={x} projects={projects} onOpen={() => (x.kind === 'edits' || x.kind === 'flow' ? goTurn(x) : show(x))} />)}
        {past > 0 && <PhoneLine ui="홈의 오래된 답할 것" title={<span className="muted">{t(`일주일 넘은 것 ${past}개`, `Over a week old: ${past}`)}</span>} onClick={() => go({ page: 'turns', old: true })} />}
      </div>}
      {!cards.length &&<p className="ph-none">{loading ? t('불러오는 중…', 'Loading…') : t('지금 답할 것이 없습니다', 'Nothing to answer right now')}</p>}
      {answering}
    </section>
  )
  return (
    <main className="stage full ph-turns" data-ui="내 차례">
      <h1 className="sr-only">{t('내 차례', 'Your turn')}</h1>
      {/* 수 줄 (11/30): 왼쪽 수, 오른쪽 끝 「확인만 모두 승인」. 폰은 수가 머리줄의 이름이나 보기 단추에 있어 확인만 있을 때만 (12/26) */}
      {(!phone || confirm.length > 0) && <div className="ph-head">{items.length > 0 && <span className="muted">{confirm.length ? t(`결정 ${count} · 확인 ${confirm.length}`, `Decide ${count} · Confirm ${confirm.length}`) : t(`${count}개`, `${count}`)}</span>}
        {!phone && places.length > 1 && <Select mini data-ui="내 차례 곳 고르기" aria-label={t('내 차례를 볼 곳', 'Where to show your turn from')} value={place ?? ''} onChange={(e) => go({ page: 'turns', ...(e.target.value && { place: e.target.value }) })}>
          <option value="">{t('전체', 'All')}</option>
          {places.map((p) => <option key={p.id} value={p.id}>{placeNameOf(p.id, projects)}{p.n ? ` (${p.n})` : ''}</option>)}
        </Select>}
        <span className="sp" /><ApproveConfirmAll count={bulk.length} onApprove={async () => { await approveEach(bulk, approve); onSaved(t('모두 승인했습니다', 'Approved all')) }} />{!phone && <Button data-ui="폰 메모 버튼" onClick={() => setMemo(true)}>{t('＋ 메모', '＋ Memo')}</Button>}</div>}
      {alerts}
      {/* 묶음 머리 없이 한 목록 (11/30 사용자 결정, 맥과 같다): 결정 필요 카드가 종류 차례로, 그 아래 확인만 줄 */}
      {items.length > 0 && <section className="ph-group" data-ui="내 차례 묶음">
        {/* 관리 › 피드백은 피드백만 모은 화면이라 접지 않는다 */}
        {(scope === 'feedback' ? cards : foldTurns(cards)).map(row)}
        {confirm.map((x) => <ConfirmLine key={x.key} x={x} onOpen={() => show(x)} busy={busy === x.key} onApprove={() => act(x.key, () => approve(x))} />)}
      </section>}
      {!items.length && <Empty className="ph-empty">{loading ? t('불러오는 중…', 'Loading…') : emptyTurns(scope)}</Empty>}
      {answering}
      {memo && <MakeSheet first="메모" onClose={() => setMemo(false)} />}
    </main>
  )
}

/** 지식 라이브러리 기록이 가리키는 곳: 개념노트면 그 노트, 아니면 지식 첫 화면 (알림 종과 같다) */
const libraryRoute = (target: string, source?: string | null): Route => { const topic = conceptOfRecord(target, source); return topic ? { page: 'library', topic } : { page: 'library' } }

/** 피드백 항목의 이름: 교정한 문장, 없으면 원문 첫 줄 */
const feedbackTitle = (e: FeedbackItem) => (e.status?.clean || e.text).split('\n')[0]!.trim()
/** 묻는 글. 앱이 붙인 중앙 대화의 확인 물음은 영어 화면에서 영어로 */
const askText = (e: FeedbackItem) => (isCentralAsk(e.status) ? t(e.status!.ask!, CENTRAL_ASK_EN) : e.status?.ask)
/** 에이전트 답의 첫 줄 (답의 첫 줄은 상태: 수정 완료 (#PR) · 확인 필요 …) */
const feedbackHead = (e: FeedbackItem) => (e.status?.note ?? '').split('\n')[0]!.trim()

/** 기록 종류 → 본문줄 모양 (카드 틀 data-kind) */
const CARD_KIND: Record<string, CardKind> = { 질문: 'ask', 메모: 'memo', '할 일': 'todo', 지시: 'task' }

/**
 * 결정 필요 카드 (12/1 「카드 통일」 다 판단 카드, 폰 변형): 카드 틀 그대로 상단줄 [차례 점][종류][상태 태그] … ⋯, 본문줄 종류마다(제목 · 글),
 * 하단줄 쓴 이 · 시각 · 곳. 폰은 판단 단추를 상단줄 아이콘 대신 하단줄 아래 전체 폭 줄에(누르기 쉽게, 시안 6절 「폰」), 채우지 않은 모양으로.
 * 글이 필요한 답은 시트에서. 피드백의 결정을 묻는 답: 질문(시트) · 중단 · 진행, 지시: 의견 보내기(카드 안 입력란) · 승인 (12/1 사용자 답)
 */
function TurnCard({ x, onOpen, busy, act, onSaved }: { x: Exclude<TurnItem, { kind: 'notice' }>; onOpen(ask?: boolean): void; busy: boolean; act(send: () => Promise<unknown>): void; onSaved(m: string): void }) {
  const client = useQueryClient()
  // 지시의 의견 보내기: 카드 안 한 줄 입력란 (시트의 지시 카드와 같은 부품 · 같은 판단 보내기)
  const [sendBack, setSendBack] = useState(false)
  let label: ReactNode, state: ReactNode = null, body: ReactNode, bottom: ReactNode, kind: CardKind | undefined, buttons: ReactNode = null, reply: ReactNode = null
  if (x.kind === 'feedback') {
    const e = x.item
    const part = partlyDone(e), passed = approvableLines(e).length
    const text = askText(e) ?? (part ? `${t('일부 반영', 'Partly done')} · ${passedLabel(part)} · ${feedbackHead(e)}` : feedbackHead(e))
    label = <CardLabel icon={Icon.feedback}>{t('피드백', 'Feedback')}</CardLabel>
    state = e.kind && <Tag line>{feedbackKindName(e.kind)}</Tag>
    body = <><div className="kcard-title">{feedbackTitle(e)}</div>{text && <div className="ph-body">{text}</div>}</>
    bottom = <span className="kcard-when">{e.date.slice(5).replace('-', '/')}</span>
    // 결정을 묻는 답만 카드에 온다(결과를 알린 답은 아래 확인만 줄). 질문은 시트에서, 글 없이 끝나는 중단 · 진행은 카드에서 바로.
    // 피드백 답의 종류는 지난 결정이라 셋 다 늘 보인다 (12/1 사용자 답, 채우지 않은 모양)
    buttons = <>
      <Button disabled={busy} onClick={() => onOpen(true)}>{REPLY[askOpinion(e)]}</Button>
      {/* 일부 반영은 이미 결과를 알린 답이라 중단이 없다 (서버도 받지 않는다, 12/23). 그 자리에 통과한 조건만 승인 (12/26) */}
      {!part && <Button disabled={busy} onClick={() => act(() => api.reviewFeedback(e.key, '중단', undefined, e.status?.handled_at))}>{REPLY['중단']}</Button>}
      {passed > 0 && <Button data-ui="통과한 조건 승인" disabled={busy} onClick={() => act(() => api.approveFeedbackPart(e.key, e.status?.handled_at))}>{t(`${passed}개 승인`, `Approve ${passed}`)}</Button>}
      <Button disabled={busy} onClick={() => act(() => api.reviewFeedback(e.key, '진행', undefined, e.status?.handled_at))}>{part ? t(`${part.total - part.met}개 진행`, `Do ${part.total - part.met} left`) : REPLY['진행']}</Button>
    </>
  } else if (x.kind === 'record' || x.kind === 'library') {
    const { entry, file } = x.rec
    const k = recordKind(entry)
    kind = CARD_KIND[k]
    label = <CardLabel icon={RECORD_KIND_ICON[k]}>{kindLabel(k)}</CardLabel>
    if (file.target !== 'project') state = <span className="kcard-m">{recordTitleLabel(file.title)}</span>
    body = <div className={`kcard-text${k === '질문' ? ' is-asked' : ''}`}>{recordLine(entry) || t('(빈 기록)', '(empty)')}</div>
    bottom = <>{entry.by && <span className="record-by"><AgentTag by={entry.by} /></span>}<Project rid={x.rid} name={x.project} /></>
    reply = <RecordTurnReply rid={x.rid} rec={x.rec} onSaved={onSaved} />
  } else if (x.kind === 'task') {
    kind = 'task'
    label = <CardLabel icon={Icon.send}>{t('작업', 'Task')}</CardLabel>
    state = <Tag>{TASK_STATE_LABEL[x.task.state]}</Tag>
    body = <><div className="kcard-title">{x.task.title}</div>{x.task.conclusion && <div className="ph-body">{x.task.conclusion}</div>}</>
    bottom = <><span className="record-by"><AgentTag by={x.task.agent} /></span><span className="kcard-fill">{taskLine(x.task)}</span><Project rid={x.rid} name={x.project} /></>
    // 판단 카드의 행동 쌍 「의견 보내기 · 승인」 (12/1 사용자 답): 시트의 지시 카드와 같은 판단 보내기(sendJudgment). 카드를 누르면 지금처럼 시트에서 보고서를 읽는다
    const { rid, task } = x
    const judge = (verdict: 'approve' | 'send-back', note?: string) => act(() => sendJudgment(rid, task, verdict, note === undefined ? {} : { note }, onSaved, () => client.invalidateQueries({ queryKey: qk.tasks(rid) })))
    buttons = sendBack
      ? <SendBackRow onCancel={() => setSendBack(false)} onSend={(note) => { setSendBack(false); judge('send-back', note) }} />
      : <>
        <Button data-ui="수정 요청" disabled={busy} onClick={() => setSendBack(true)}>{t('의견 보내기', 'Send comment')}</Button>
        <Button data-ui="승인" disabled={busy} onClick={() => judge('approve')}>{t('승인', 'Approve')}</Button>
      </>
  } else if (x.kind === 'flow') {
    label = <CardLabel icon={Icon.branch}>{t('흐름', 'Flow')}</CardLabel>
    body = <><div className="kcard-title">{t(`결정을 기다리는 흐름 ${x.n}개`, `${plural(x.n, 'flow')} awaiting your decision`)}</div>
      <div className="ph-body">{t('방향 보고를 보고 계속 · 좁히기 · 종료를 정합니다.', 'Read the direction report and decide to continue, narrow or close.')}</div></>
    bottom = <><Project rid={x.rid} name={x.project} /><WhereTo label={t('흐름에서 보기', 'See in Flow')} onOpen={() => goTurn(x)} /></>
  } else {
    label = <CardLabel icon={Icon.review}>{t('수정 검토', 'Edit review')}</CardLabel>
    body = <><div className="kcard-title">{t(`에이전트가 고친 노트 ${x.n}개`, `${plural(x.n, 'note')} edited by agents`)}</div>
      <div className="ph-body">{t('컴퓨터에서 변경사항을 보고 받거나 되돌립니다.', 'Review the changes and keep or undo them.')}</div></>
    bottom = <><Project rid={x.rid} name={x.project} /><WhereTo label={t('수정 검토에서 보기', 'See in Edit review')} onOpen={() => goTurn(x)} /></>
  }
  const open = x.kind === 'edits' || x.kind === 'flow' ? () => goTurn(x) : () => onOpen()
  // 판단 단추 줄이 하단줄 아래에 하나 더 있어 Card 대신 틀의 클래스(cardClass)로 그린다: 자리 · 값은 같다
  return (
    <article className={cardClass({ link: true, className: 'ph-card' })} data-kind={kind} data-ui="내 차례 카드" {...opens(open)}>
      <div className="kcard-top"><CardTurn />{label}{state}</div>
      <div className="kcard-body">{body}{reply}</div>
      <div className="kcard-bot">{bottom}</div>
      {buttons && <div className={`ph-btns${sendBack ? ' is-form' : ''}`}>{buttons}</div>}
    </article>
  )
}

/** 폰에 카드가 따로 없는 답할 것 (12/22): 알림 종의 줄을 같은 카드 틀로. 누르면 처리하는 화면으로 간다. 대화면 「ㄴ」이 있고, 대화가 없으면 처리하는 화면의 이름이 있다 (2027-01-01) */
export function NoticeCard({ notice, projects }: { notice: Notice; projects?: { id: string; title: string }[] }) {
  if (notice.chat && notice.wait) return <ChatTurnCard notice={notice} chat={notice.chat} wait={notice.wait} projects={projects} />
  return (
    <Card link className="ph-card" data-ui="내 차례 카드" {...opens(() => notice.open?.())}
      top={<><CardTurn /><CardLabel>{noticeKindName(notice)}</CardLabel></>}
      bottom={<>{notice.place && <NoticePlace id={notice.place} projects={projects} />}<WhereTo label={whereLabel(notice, placeNameOf(notice.place ?? '', projects))} onOpen={() => notice.open?.()} /></>}>
      <div className="kcard-title">{notice.text}</div>
    </Card>
  )
}

/** 확인만 한 줄 (카드 틀의 접힌 한 줄): 옅은 고리 점 · 종류 · 제목 … 승인 하나. 줄을 누르면 시트(질문 · 반려 · 승인)가 올라온다 */
export function ConfirmLine({ x, onOpen, busy, onApprove }: { x: TurnItem; onOpen(): void; busy: boolean; onApprove(): void }) {
  const title = x.kind === 'feedback' ? feedbackTitle(x.item) : x.kind === 'task' ? x.task.title : ''
  // 볼 조건이 있으면 줄에서 바로 승인하지 않는다: 줄을 눌러 시트에서 조건을 보고 승인한다 (12/28)
  const checks = x.kind === 'feedback' ? userChecks(x.item).length : 0
  return (
    <Card line link className="ph-confirm-row" data-ui="확인만 줄" {...opens(onOpen)}
      top={<>
        <CardTurn pale />
        <CardLabel icon={x.kind === 'feedback' ? Icon.feedback : Icon.send}>{x.kind === 'feedback' ? t('피드백', 'Feedback') : t('작업', 'Task')}</CardLabel>
        <span className="kcard-m ph-confirm-title">{title}</span>
        <CardActions>{checks ? <Button data-ui="내가 확인할 조건" onClick={onOpen}>{userCheckName()} {checks}</Button> : <Button data-ui="승인" disabled={busy} onClick={onApprove}>{t('승인', 'Approve')}</Button>}</CardActions>
      </>} />
  )
}

/** 아래에서 올라오는 시트. 바깥(어두운 곳)이나 ×를 누르면 닫힌다. 답해서 내 차례에서 빠지면 저절로 닫힌다 */
export function TurnSheet({ x, ask, onClose, onSaved }: { x: TurnItem; ask?: boolean; onClose(): void; onSaved(m: string): void }) {
  let head: ReactNode, inner: ReactNode
  if (x.kind === 'feedback') {
    const e = x.item
    const pictures = fixPictures(e.status?.pictures), checks = userChecks(e)
    head = feedbackTitle(e)
    inner = <>
      <div className="ph-meta">{t('피드백', 'Feedback')}{e.kind && ` · ${feedbackKindName(e.kind)}`} · {e.date} {e.time}</div>
      {e.status?.note && <div className="ph-note">{e.status.note}</div>}
      {askText(e) && <div className="ph-ask">{askText(e)}</div>}
      {pictures.length > 0 && <div className="ph-pics">{pictures.map((p) => (
        <figure key={p.path}><img src={`/api/feedback/picture?path=${encodeURIComponent(p.path)}`} alt={p.label} /><figcaption>{p.label}</figcaption></figure>
      ))}</div>}
      {checks.length > 0 && <div className="ph-ask" data-ui="내가 확인할 조건">{userCheckName()}{checks.map((d) => <div key={d.text}>☐ {d.text}</div>)}</div>}
      <ApproveButton e={e} />
      <Compose e={e} focus={ask} start={ask ? askOpinion(e) : undefined} />
      <TextButton className="ph-more" onClick={() => go({ page: 'feedback', key: e.key })}>{t('피드백 화면에서 전체 대화 보기', 'See the whole thread on the feedback screen')}</TextButton>
    </>
  } else if (x.kind === 'record' || x.kind === 'library') {
    const { file, entry } = x.rec
    head = entry.by ? t(`${agentName(entry.by)}의 ${kindLabel(recordKind(entry))}`, `${kindLabel(recordKind(entry))} from ${agentName(entry.by)}`) : kindLabel(recordKind(entry))
    inner = <>
      <div className="ph-meta"><Project rid={x.rid} name={x.project} />{file.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(file.title)}</div>
      <RecordList rid={x.rid} file={file} filter={recordKind(entry) === '지시' ? '지시' : '질문'} items={[entry]} work
        onGo={() => { const r = x.kind === 'library' ? libraryRoute(file.target, file.source) : recordRoute(x.rid, file, () => undefined); if (r) go(r) }} />
    </>
  } else if (x.kind === 'task') {
    head = x.task.title
    inner = <>
      <div className="ph-meta"><Project rid={x.rid} name={x.project} />{t('작업', 'Task')}</div>
      <TaskCard rid={x.rid} task={x.task} open onToggle={onClose} onSaved={onSaved} reload={() => undefined}
        onEditProposal={() => go({ page: 'task', rid: x.rid, task: x.task.id })} />
    </>
  } else return null
  return <Sheet head={head} onClose={onClose}>{inner}</Sheet>
}
