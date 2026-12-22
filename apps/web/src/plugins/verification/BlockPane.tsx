import { findBlock } from '@rw/core'
import { useMemo } from 'react'
import { researchApi, type Task } from '../../api'
import type { VerificationBlock, VerificationList } from '../../api/verification'
import { t } from '../../i18n'
import { Icon } from '../../icons'
import { followLink, useNoteRender } from '../../noteReading'
import { openBlock } from '../../noteBlocks'
import { NoteMarkdown } from '../../NoteMarkdown'
import { Button, IconButton, TextButton } from '../../parts/Button'
import { Empty } from '../../parts/Empty'
import { EvidenceList, EvidenceRow, Facts } from '../../parts/Facts'
import { Tag } from '../../parts/Tag'
import { useTaskScan } from '../../projectQueries'
import { InfoSection } from '../../InfoSection'
import { go } from '../../router'
import { Evidence } from '../../TaskClaim'
import { useTaskMarks, useTaskRuns } from '../../taskDocData'
import { EVIDENCE_NAME, evidenceGroups, markTexts } from '../../taskFacts'
import { BlockName, BlockRow, StateTag } from './blockParts'
import { findPicked, paneBlocks } from './list'
import { setPaneView, showBlock, usePaneView, usePicked, useVerification, type PaneView } from './pick'

const VIEWS: { v: PaneView; icon: React.ReactNode; name: string; ui: string }[] = [
  { v: 'list', icon: Icon.list, name: t('목록', 'List'), ui: '블록 목록 보기' },
  { v: 'detail', icon: Icon.info, name: t('세부정보', 'Details'), ui: '블록 세부정보 보기' },
]

/** 오른쪽 레일의 「기계 검증」 칸 (명세 123): 지금 노트의 블록 목록과, 블록 하나의 세부정보 */
export function BlockPane({ rid, file }: { rid: string; file?: string }) {
  const { data, error, refetch } = useVerification(rid)
  const view = usePaneView(), at = usePicked(rid)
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

function BlockDetail({ rid, b, data }: { rid: string; b: VerificationBlock; data: VerificationList }) {
  const rapi = useMemo(() => researchApi(rid), [rid])
  const base = useNoteRender(b.body, rapi, rid)
  const options = useMemo(() => ({ ...base, block: (ref: string) => { const to = findBlock(data.blocks, ref, b.doc); return to && { ...to, from: 0, to: 0 } } }), [base, data, b.doc])
  const asset = useMemo(() => (name: string) => rapi.noteAssetUrl(b.doc, name), [rapi, b.doc])
  const refs = b.refs.map((ref) => ({ ref, to: findBlock(data.blocks, ref, b.doc) }))
  return <div className="vf-detail" data-ui="블록 세부정보 내용">
    <div className="vf-title"><h3><BlockName b={b} /></h3><StateTag s={b.state} /></div>
    <Button sm data-ui="노트에서 보기" onClick={() => openBlock(rid, b)}>{t('노트에서 보기', 'Show in the note')}</Button>
    <div className="vf-text" data-ui="블록 글" onClick={(e) => followLink(rid, e)}><NoteMarkdown text={b.body} options={options} asset={asset} /></div>
    <InfoSection label={t('검증 결과', 'Verification')} ui="블록 검증 결과">
      {b.claim ? <ClaimResult rid={rid} claim={b.claim} recheck={b.state === 'recheck'} /> : <Empty>{t('아직 검증하지 않음', 'Not checked yet')}</Empty>}
    </InfoSection>
    {b.tags.length > 0 && <InfoSection label={t('태그', 'Tags')} ui="블록 태그"><div className="rs-chips">{b.tags.map((x) => <Tag label key={x}>{x}</Tag>)}</div></InfoSection>}
    {refs.length > 0 && <InfoSection label={t('참조', 'References')} count={refs.length} ui="블록 참조">
      <div className="vf-rows">{refs.map(({ ref, to }) => (to ? <BlockRow key={ref} b={to} onOpen={(x) => showBlock(rid, x)} /> : <p key={ref} className="muted">{t('찾을 수 없음: ', 'Not found: ')}{ref}</p>))}</div>
    </InfoSection>}
  </div>
}

/** 작업에 적힌 주장과 근거. 실행 기록에 있는 사실만 그 말 그대로 보이고, 판정은 작업에서 한다 */
function ClaimResult({ rid, claim, recheck }: { rid: string; claim: { task: string; id: string }; recheck: boolean }) {
  const scan = useTaskScan(rid)
  const task: Task | undefined = scan.data?.tasks.find((x) => x.id === claim.task)
  const c = task?.v2?.claims.find((x) => x.id === claim.id)
  const runs = useTaskRuns(rid, claim.task), marks = useTaskMarks(rid, task)
  const openTask = () => go({ page: 'task', rid, task: claim.task })
  if (scan.error) return <p className="error-text">{t('작업을 읽지 못했습니다: ', 'Could not read the task: ')}{scan.error.message}</p>
  if (!c) return <Empty>{scan.isPending ? t('불러오는 중…', 'Loading…') : t('주장을 찾을 수 없습니다', 'The claim was not found')}</Empty>
  const mark = marks.marks?.claims.find((m) => m.id === c.id)
  const groups = evidenceGroups(claim.task, c, runs.data, mark?.drift)
  return <>
    <Facts>
      <dt>{t('주장', 'Claim')}</dt><dd>{c.statement}</dd>
      {c.condition && <><dt>{t('조건', 'Condition')}</dt><dd>{c.condition}</dd></>}
      {groups.map((g) => <Row key={g.kind} name={EVIDENCE_NAME[g.kind]}><EvidenceList>{g.rows.map((r, i) => <Evidence key={i} r={r} onRun={openTask} onProcess={openTask} />)}</EvidenceList></Row>)}
      {!groups.length && <><dt>{t('근거', 'Evidence')}</dt><dd className="muted">{t('아직 없음', 'None yet')}</dd></>}
      {recheck && mark && <Row name={t('변경사항', 'Changes')}><EvidenceList><EvidenceRow>{markTexts(mark).changed.map((x) => <Tag key={x}>{x}</Tag>)}</EvidenceRow></EvidenceList></Row>}
      {c.question && <><dt>{t('판정할 것', 'To judge')}</dt><dd>{c.question}</dd></>}
    </Facts>
    {(runs.error || marks.error) && <p className="error-text">{t('근거를 읽지 못했습니다: ', 'Could not read the evidence: ')}{runs.error?.message ?? marks.error}</p>}
    <Button sm data-ui="작업에서 보기" onClick={openTask}>{t('작업에서 보기', 'Open in the task')}</Button>
  </>
}
const Row = ({ name, children }: { name: string; children: React.ReactNode }) => <><dt>{name}</dt><dd>{children}</dd></>
