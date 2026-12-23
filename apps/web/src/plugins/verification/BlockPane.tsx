import { findBlock, LIBRARY_RID } from '@rw/core'
import { canHandOver } from '@rw/core/plugins/verification'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { Task } from '../../api'
import { archiveBlock, type VerificationBlock, type VerificationList } from '../../api/verification'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { Icon } from '../../icons'
import { openBlock } from '../../noteBlocks'
import { Button, IconButton, TextButton } from '../../parts/Button'
import { Empty } from '../../parts/Empty'
import { Tag } from '../../parts/Tag'
import { useTaskScan } from '../../projectQueries'
import { InfoSection } from '../../InfoSection'
import { qk } from '../../queries'
import { go, href } from '../../router'
import { ClaimCard } from '../../TaskClaim'
import { useTaskMarks, useTaskRuns } from '../../taskDocData'
import { failText } from '../../TaskStart'
import { useVerdict } from '../../useVerdict'
import { BlockName, BlockRow, StateTag } from './blockParts'
import { BlockText } from './BlockText'
import { HandOver } from './HandOver'
import { PairPick } from './PairPick'
import { LeanProof } from './LeanProof'
import { PromoteButton } from './Promote'
import { MeaningCheck } from './MeaningCheck'
import { findPicked, paneBlocks } from './list'
import { setPaneView, showBlock, useApproved, useCodeRid, usePaneView, usePicked, usePickedAt, useVerification, useWithShared, type PaneView } from './pick'

const VIEWS: { v: PaneView; icon: React.ReactNode; name: string; ui: string }[] = [
  { v: 'list', icon: Icon.list, name: t('목록', 'List'), ui: '블록 목록 보기' },
  { v: 'detail', icon: Icon.info, name: t('세부정보', 'Details'), ui: '블록 세부정보 보기' },
]

/** 오른쪽 레일의 「기계 검증」 칸 (명세 123): 지금 노트의 블록 목록과, 블록 하나의 세부정보 */
export function BlockPane({ rid: here, file }: { rid: string; file?: string }) {
  const view = usePaneView(), open = usePickedAt()
  // 프로젝트의 노트에 끼워 넣은 라이브러리의 블록도 이 칸에서 연다
  const rid = view === 'detail' && open?.rid === LIBRARY_RID ? LIBRARY_RID : here
  const { data, error, refetch } = useVerification(rid), at = usePicked(rid)
  const picked = findPicked(data?.blocks ?? [], at)
  const rows = paneBlocks(data?.blocks ?? [], file)
  return <>
    <div className="rs-head rs-name" data-ui="기계 검증 칸 머리">
      <span className="rs-name-t">{view === 'detail' ? t('세부정보', 'Details') : <>{file ? t('이 노트의 블록', 'Blocks in this note') : t('할 일', 'To do')}{rows.length > 0 && <span className="rs-name-n">{rows.length}</span>}</>}</span>
      <div className="side-head-views" role="tablist" aria-label={t('기계 검증 칸 보기', 'Machine verification view')}>
        {VIEWS.map((x) => <IconButton key={x.v} role="tab" aria-selected={view === x.v} on={view === x.v} className="tip-end" data-ui={x.ui} data-tip={x.name} aria-label={x.name} onClick={() => setPaneView(x.v)}>{x.icon}</IconButton>)}
      </div>
    </div>
    <div className="rs-scroll rs-pad vf-pane">
      {error ? <p className="error-text">{t('블록을 읽지 못했습니다: ', 'Could not read the blocks: ')}{error.message} <TextButton type="button" onClick={() => void refetch()}>{t('다시 읽기', 'Reload')}</TextButton></p>
        : !data ? <Empty>{t('불러오는 중…', 'Loading…')}</Empty>
          : view === 'list' ? <BlockList rows={rows} note={!!file} picked={picked} onOpen={(b) => showBlock(rid, b)} />
            : picked ? <BlockDetail key={`${picked.doc}:${picked.n}`} rid={rid} b={picked} data={data} />
              : <Empty>{at ? t('이 블록을 찾을 수 없습니다. 노트에서 지웠을 수 있습니다.', 'This block was not found. It may have been deleted from the note.') : t('목록이나 표에서 블록을 고르세요', 'Choose a block from the list or the table')}</Empty>}
    </div>
  </>
}

export function BlockList({ rows, note, picked, onOpen }: { rows: VerificationBlock[]; note: boolean; picked?: VerificationBlock; onOpen(b: VerificationBlock): void }) {
  if (!rows.length) return <Empty>{note ? t('이 노트에 블록 없음', 'No blocks in this note') : t('할 일 없음', 'Nothing to do')}</Empty>
  return <div className="vf-rows" data-ui="블록 카드 목록">{rows.map((b) => <BlockRow key={`${b.doc}:${b.n}`} b={b} on={b === picked} onOpen={onOpen} />)}</div>
}

export function BlockDetail({ rid, b, data }: { rid: string; b: VerificationBlock; data: VerificationList }) {
  const old = useApproved(rid, b), code = useCodeRid(rid)
  const oldOf = (label: string | undefined) => old.data?.blocks.find((x) => x.label === label)
  const blocks = useWithShared(rid, data.blocks, b.refs, b.doc)
  const refs = b.refs.map((ref) => ({ ref, to: findBlock(blocks, ref, b.doc) }))
  // 바로 참조하지 않았지만 정의를 거쳐 이어진 블록이 바뀌었으면 함께 보인다
  const behind = (old.data?.blocks ?? []).filter((x) => x.label !== b.label && !refs.some((r) => r.to?.label === x.label)).flatMap((x) => { const to = blocks.find((d) => d.label === x.label); return to ? [{ ref: x.label, to }] : [] })
  const rows = [...refs, ...behind]
  return <div className="vf-detail" data-ui="블록 세부정보 내용">
    <div className="vf-title"><h3><BlockName b={b} /></h3><StateTag s={b.state} /></div>
    <div className="vf-acts">
      <Button sm data-ui="노트에서 보기" onClick={() => openBlock(rid, b)}>{t('노트에서 보기', 'Show in the note')}</Button>
      {rid !== LIBRARY_RID && b.state === 'approved' && b.label && <PromoteButton rid={rid} b={b} label={b.label} />}
      <ArchiveButton rid={rid} b={b} />
    </div>
    {b.archived && <p className="muted">{t('보관한 블록입니다. 할 일이 생길 때까지 목록에서 숨깁니다.', 'Archived. It stays out of the lists until there is something to do.')}</p>}
    <BlockText rid={rid} b={b} blocks={blocks} old={oldOf(b.label)} pick />
    {old.error && <p className="error-text">{t('승인한 때의 글을 읽지 못했습니다: ', 'Could not read the approved text: ')}{old.error.message}</p>}
    <InfoSection label={t('검증 결과', 'Verification')} ui="블록 검증 결과">
      {b.claim ? <ClaimResult rid={rid} claim={b.claim} /> : <Empty>{t('아직 검증하지 않음', 'Not checked yet')}</Empty>}
      {rid === LIBRARY_RID && code === null && <PairPick />}
      {canHandOver(b.state, !!b.claim?.closed) && <HandOver rid={rid} b={b} />}
    </InfoSection>
    <LeanProof rid={rid} b={b} />
    <MeaningCheck rid={rid} b={b} blocks={blocks} />
    {b.tags.length > 0 && <InfoSection label={t('태그', 'Tags')} ui="블록 태그"><div className="rs-chips">{b.tags.map((x) => <Tag label key={x}>{x}</Tag>)}</div></InfoSection>}
    {rows.length > 0 && <InfoSection label={t('참조', 'References')} count={rows.length} ui="블록 참조">
      <div className="vf-rows">{rows.map(({ ref, to }) => {
        if (!to) return <p key={ref} className="muted">{t('찾을 수 없음: ', 'Not found: ')}{ref}</p>
        const was = oldOf(to.label)
        return <div key={ref}><BlockRow b={to} onOpen={(x) => showBlock(to.rid ?? rid, x)} />{was && <BlockText rid={to.rid ?? rid} b={to} blocks={blocks} old={was} />}</div>
      })}</div>
    </InfoSection>}
    {b.usedIn && <InfoSection label={t('쓰는 노트', 'Used in')} count={b.usedIn.length} ui="블록을 쓰는 노트">
      <ul className="vf-files">{b.usedIn.map((x) => <li key={`${x.rid}:${x.doc}`}><TextButton href={href({ page: 'part', rid: x.rid, file: x.doc })}>{x.note}</TextButton> <span className="muted">{x.project}</span></li>)}</ul>
    </InfoSection>}
  </div>
}

/** 목록에서 숨기거나 되돌린다. 노트의 글과 기록은 그대로다 */
function ArchiveButton({ rid, b }: { rid: string; b: VerificationBlock }) {
  const client = useQueryClient(), [busy, setBusy] = useState(false), { doc, n, kind, title, body } = b
  const go = async () => {
    setBusy(true)
    try { client.setQueryData(qk.verification(rid), await archiveBlock(rid, { block: { doc, n, kind, title, body }, on: !b.archived })); flash(b.archived ? t('보관함에서 꺼냈습니다', 'Unarchived') : t('보관함에 넣었습니다', 'Archived')) } catch (e) { flash(failText(e)) }
    setBusy(false)
  }
  return <Button sm disabled={busy} data-ui="블록 보관" onClick={() => void go()}>{b.archived ? t('보관함에서 복원', 'Restore') : t('보관함에 넣기', 'Archive')}</Button>
}

/** 이 블록의 주장: 작업 문서와 같은 카드라, 여기서 한 판정과 작업에서 한 판정이 같다 */
export function ClaimResult({ rid, claim }: { rid: string; claim: { task: string; id: string } }) {
  const scan = useTaskScan(rid), client = useQueryClient()
  const task: Task | undefined = scan.data?.tasks.find((x) => x.id === claim.task)
  const c = task?.v2?.claims.find((x) => x.id === claim.id)
  const runs = useTaskRuns(rid, claim.task), marks = useTaskMarks(rid, task)
  const { verdict } = useVerdict(rid, claim.task, flash)
  // 라이브러리의 작업에는 작업 화면이 없다: 그 일을 맡은 대화를 연다
  const library = rid === LIBRARY_RID, chat = task?.v2?.chat
  const openTask = () => { if (!library) go({ page: 'task', rid, task: claim.task }); else if (chat) go({ page: 'agent', id: chat }) }
  if (scan.error) return <p className="error-text">{t('작업을 읽지 못했습니다: ', 'Could not read the task: ')}{scan.error.message}</p>
  if (!task || !c) return <Empty>{scan.isPending ? t('불러오는 중…', 'Loading…') : t('주장을 찾을 수 없습니다', 'The claim was not found')}</Empty>
  const closed = !!task.v2?.closed
  return <>
    <ClaimCard taskId={task.id} claim={c} marks={marks.marks?.claims.find((m) => m.id === c.id)} marksFailed={!!marks.error} runs={runs.data} delivery={marks.marks?.delivery} resultAt={task.resultAt} agent={task.agent}
      closed={closed} canJudge={scan.data?.format2 === true && !closed} onRun={openTask} onClaim={openTask} onProcess={openTask}
      onVerdict={async (...a) => { const ok = await verdict(...a); void client.invalidateQueries({ queryKey: qk.verification(rid) }); return ok }} />
    {(runs.error || marks.error) && <p className="error-text">{t('근거를 읽지 못했습니다: ', 'Could not read the evidence: ')}{runs.error?.message ?? marks.error}</p>}
    {library ? chat && <Button sm data-ui="대화에서 보기" onClick={openTask}>{t('대화에서 보기', 'Open the conversation')}</Button>
      : <Button sm data-ui="작업에서 보기" onClick={openTask}>{t('작업에서 보기', 'Open in the task')}</Button>}
  </>
}
