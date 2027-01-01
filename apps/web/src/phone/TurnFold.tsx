// 「내 차례」가 많을 때 (2027-01-01 사용자가 시안 카드에서 고른 안 A): 같은 곳 · 같은 종류가 FOLD_FROM개부터 한 줄로 접힌다.
// 무엇이 접히는지는 turns.ts의 foldTurns가 정하고, 여기는 그 줄과 펼친 목록, 그리고 「그 자리」로 가는 길을 둔다
import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { feedbackSummary } from '../feedbackFormat'
import { feedbackKindName } from '../feedbackTags'
import { projectColor } from '../format'
import { t } from '../i18n'
import { Icon } from '../icons'
import { NoticePlace, noticeKindName, placeNameOf } from '../NoticeBell'
import { openRecord, openRecordEntry } from '../openRecord'
import { Card, CardLabel, CardTurn } from '../parts/Card'
import { Empty } from '../parts/Empty'
import { Tag } from '../parts/Tag'
import { TextButton } from '../parts/Button'
import { useAgentEdits } from '../projectQueries'
import { qk } from '../queries'
import { RECORD_KIND_ICON } from '../recordKindIcon'
import { kindLabel, recordTitleLabel } from '../recordLabels'
import { recordKind } from '../recordsPanelHelpers'
import { go } from '../router'
import { taskListRow } from '../taskList'
import { editNotes, editNoteSub } from '../turnCounts'
import { recordLine } from '../workRecords'
import { opens } from './opens'
import { turnPlace, type TurnFold, type TurnItem } from './turns'

/** 펼친 목록이 처음 보이는 줄 수 */
const FIRST = 4

/** 프로젝트 이름: 사용자가 지은 이름이라 알약(라벨), 하단줄에 (12/1 카드 통일 「태그」). 앞의 색 띠는 레일 머리글자와 같은 프로젝트 색 (12/1 사용자 답) */
export function Project({ rid, name }: { rid: string; name: string }) {
  const color = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches.find((r) => r.id === rid)?.color
  const style: Record<string, string> = { '--pc': projectColor(rid, color) }
  return <span className="ph-project"><Tag label style={style}><span className="ph-pc" aria-hidden />{name}</Tag></span>
}

/** 그 항목을 처리하는 자리로 간다 (알림 종의 줄과 같은 곳). 작업은 판정할 첫 주장, 기록은 그 기록이 있는 곳 */
export function goTurn(x: TurnItem) {
  if (x.kind === 'feedback') return go({ page: 'feedback', key: x.item.key })
  if (x.kind === 'record') return openRecordEntry(x.rid, x.rec.file, x.rec.entry.id)
  if (x.kind === 'library') return openRecord({ rid: x.rid, target: x.rec.file.target, source: x.rec.file.source, id: x.rec.entry.id })
  if (x.kind === 'task') {
    const claim = x.task.v2?.status.reasons.find((r) => r.claims?.length)?.claims?.[0]
    return go({ page: 'task', rid: x.rid, task: x.task.id, ...(claim && { claim }) })
  }
  if (x.kind === 'edits') return go({ page: 'edits', rid: x.rid })
  if (x.kind === 'flow') return go({ page: 'problems', rid: x.rid })
  x.notice.open?.()
}

type Line = { key: string; title: string; sub?: string; open(): void }
function lineOf(x: TurnItem, open: () => void): Line {
  if (x.kind === 'feedback') return { key: x.key, title: feedbackSummary(x.item.status?.clean ?? x.item.text), sub: x.item.kind && feedbackKindName(x.item.kind), open }
  if (x.kind === 'record' || x.kind === 'library') return { key: x.key, title: recordLine(x.rec.entry) || t('(빈 기록)', '(empty)'), sub: x.rec.file.target === 'project' ? undefined : recordTitleLabel(x.rec.file.title), open }
  if (x.kind === 'task') return { key: x.key, title: x.task.title, sub: taskListRow(x.task).text, open }
  if (x.kind === 'notice') return { key: x.key, title: x.notice.part?.title ?? x.notice.text, sub: (x.notice.n ?? 1) > 1 ? String(x.notice.n) : undefined, open }
  return { key: x.key, title: '', open }
}

/** 접힌 줄의 종류와 글 */
function faceOf(x: TurnItem): { icon?: ReactNode; kind: string; text: string } {
  switch (x.kind) {
    case 'feedback': return { icon: Icon.feedback, kind: t('피드백', 'Feedback'), text: t('결정을 묻는 답', 'Answers that ask you to decide') }
    case 'record': case 'library': { const k = recordKind(x.rec.entry); return { icon: RECORD_KIND_ICON[k], kind: kindLabel(k), text: t('에이전트가 남긴 기록', 'Records left by agents') } }
    case 'task': return { icon: Icon.send, kind: t('작업', 'Task'), text: t('판단을 기다리는 작업', 'Tasks awaiting your decision') }
    case 'edits': return { icon: Icon.review, kind: t('수정 검토', 'Edit review'), text: t('에이전트가 고친 노트', 'Notes edited by agents') }
    case 'flow': return { icon: Icon.branch, kind: t('흐름', 'Flow'), text: t('결정을 기다리는 흐름', 'Flows awaiting your decision') }
    case 'notice': return { kind: noticeKindName(x.notice), text: x.notice.part?.name ?? (x.notice.kind === 'chat' ? t('답을 기다리는 대화', 'Conversations waiting for your answer') : x.notice.text) }
  }
}

/** 접힌 줄 하나: 차례 점 · 종류 · 무엇 … 곳 · 수 · 꺾쇠. 누르면 그 자리에서 펴진다. 수로만 아는 것(점검 · 저장소)은 펼 것이 없어 바로 그 화면으로 간다 */
export function FoldLine({ fold, onPick }: { fold: TurnFold; /** 펼친 줄을 눌렀을 때 (폰은 시트, 맥은 그 자리) */ onPick(x: TurnItem): void }) {
  const [open, setOpen] = useState(false)
  const first = fold.items[0]!, face = faceOf(first), place = turnPlace(first)
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const inside = fold.items.length > 1 || first.kind === 'edits'
  return (
    <div className="ph-fold" data-ui="내 차례 접힌 줄" data-ui-item={fold.key}>
      <Card line link className="ph-fold-row" aria-expanded={inside ? open : undefined} {...opens(() => (inside ? setOpen(!open) : goTurn(first)))}
        top={<>
          <CardTurn />
          <CardLabel icon={face.icon}>{face.kind}</CardLabel>
          <span className="kcard-m ph-fold-text">{face.text}{place && <span className="ph-fold-in"> · {placeNameOf(place, projects)}</span>}</span>
          {place && <span className="ph-fold-place"><NoticePlace id={place} projects={projects} /></span>}
          <span className="rail-count">{fold.n}</span>
          <span className={`ph-fold-caret${inside && open ? ' open' : ''}`} aria-hidden>{Icon.caret}</span>
        </>} />
      {open && (first.kind === 'edits' ? <EditLines rid={first.rid} /> : <Lines lines={fold.items.map((x) => lineOf(x, () => onPick(x)))} />)}
    </div>
  )
}

function Lines({ lines }: { lines: Line[] }) {
  const [all, setAll] = useState(false)
  const rest = all ? 0 : Math.max(0, lines.length - FIRST)
  return (
    <div className="ph-fold-list">
      {(rest ? lines.slice(0, FIRST) : lines).map((l) => (
        <button key={l.key} type="button" className="ph-fold-line" data-ui="내 차례 펼친 줄" title={l.title} onClick={l.open}>
          <span className="ph-fold-title">{l.title}</span>{l.sub && <span className="muted">{l.sub}</span>}<span className="muted" aria-hidden>›</span>
        </button>
      ))}
      {rest > 0 && <TextButton sm muted className="ph-fold-more" data-ui="내 차례 펼친 줄 더 보기" onClick={() => setAll(true)}>{t(`${rest}개 더 보기`, `Show ${rest} more`)}</TextButton>}
    </div>
  )
}

/** 수정 검토는 프로젝트마다 수로만 알아, 펼 때 그 프로젝트의 노트를 받는다 (홈의 「수정 검토」 위젯과 같은 줄) */
function EditLines({ rid }: { rid: string }) {
  const q = useAgentEdits(rid)
  if (!q.data) return <Empty>{q.isError ? t('수정 검토를 읽지 못했습니다', 'Could not read the edit reviews') : t('불러오는 중…', 'Loading…')}</Empty>
  return <Lines lines={editNotes(q.data).map((n) => ({ key: n.key, title: n.title, sub: editNoteSub(n), open: () => go({ page: 'edits', rid, ...(n.changes > 0 && { key: n.key }) }) }))} />
}
