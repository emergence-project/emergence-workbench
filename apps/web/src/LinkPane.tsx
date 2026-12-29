// 노트와 작업 문서의 「링크」 칸 (12/28 사용자 결정: 연구노트 · 개념노트 · 문헌노트 · 작업 문서가 같은 묶음 · 같은 이름 · 같은 칩)
import { useState, type ReactNode } from 'react'
import type { ChatRow } from './api'
import { t } from './i18n'
import { LinkGroup, NoLinks } from './InfoViews'
import { TextButton } from './parts/Button'
import { LinkChip } from './parts/LinkChip'
import { RELATED_CHATS, RelatedChats, RelatedRow } from './RelatedLinks'
import { go } from './router'

/** 노트나 작업으로 가는 칩 하나. mark · state가 있으면 한 줄에 하나씩, 앞에 상태 기호 · 오른쪽 끝에 상태 이름 (noteLinkState.tsx). 작업의 사용처만 상태 이름 앞에 주장 번호를 더 적는다 (TaskLinks.tsx) */
export interface NoteLink { key: string; title: string; kind?: 'concept' | 'manuscript' | 'task'; missing?: boolean; mark?: ReactNode; state?: ReactNode; onClick(): void }
/** 참조한 노트를 나누는 종류와 차례 */
const KINDS = [
  { kind: 'concept', label: t('개념노트', 'Concept notes') }, { kind: 'manuscript', label: t('프로젝트 노트', 'Project notes') }, { kind: 'task', label: t('작업', 'Tasks') },
] as const

/** 이 노트를 쓰는 프로젝트 하나와 그 노트들. notes가 비면 프로젝트 전체가 기댄다 */
export interface ProjectUse {
  rid: string; project: string; notes: { file: string; title: string }[]
  /** 이름 줄 끝의 단추 · 노트 아래의 글 (개념노트의 연결 끊기 · 출처 대조) */
  act?: ReactNode; below?: ReactNode
}

/** 사용처의 수: 프로젝트의 노트마다 하나, 노트 없이 프로젝트 전체가 기대면 하나 */
export const usedCount = (back: readonly unknown[], projects: readonly Pick<ProjectUse, 'notes'>[]) =>
  back.length + projects.reduce((n, p) => n + Math.max(1, p.notes.length), 0)
/** 칸 머리줄의 수: 보이는 묶음의 합 (인용한 논문은 제 칸이 있어 세지 않는다) */
export const linkPaneCount = (x: Pick<LinkPaneProps, 'out' | 'back' | 'projects' | 'chats' | 'missing' | 'task'>) =>
  x.out.length + usedCount(x.back, x.projects ?? []) + (x.chats?.length ?? 0) + (x.task?.holder ? 1 : 0) + x.missing.length

const SHOWN = 10
/** 칩 목록. 열 개까지 보이고 나머지는 「n개 더 보기」로 그 자리에서 편다 */
function LinkChips({ items, ui }: { items: NoteLink[]; ui: string }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, SHOWN)
  const chip = (x: NoteLink) => <LinkChip key={x.key} kind={x.kind} missing={x.missing} data-ui={ui} title={x.missing ? undefined : x.title}
    data-tip={x.missing ? t('이 이름의 개념노트가 아직 없습니다', 'No concept note with this name yet') : undefined} onClick={(e) => { e.stopPropagation(); x.onClick() }}>{x.title}</LinkChip>
  const rows = items.some((x) => x.mark || x.state)
  return <div className={rows ? 'iv-rows' : 'cn-facts'}>
    {shown.map((x) => rows ? <RelatedRow key={x.key} chip={<><span className="iv-mark">{x.mark}</span>{chip(x)}</>} meta={<span className="iv-state">{x.state}</span>} /> : chip(x))}
    {items.length > shown.length && <TextButton sm muted className="rs-more" onClick={() => setAll(true)}>{t(`${items.length - shown.length}개 더 보기`, `Show ${items.length - shown.length} more`)}</TextButton>}
  </div>
}

export interface LinkPaneProps {
  /** 이 사이드바의 에이전트 칸이 보이는 프로젝트: 관련 대화를 거기서 연다 */
  rid: string
  /** 본문이 가리키는 노트와 작업 */
  out: NoteLink[]
  /** 이 노트로 링크를 건 노트: 개념노트끼리, 또는 같은 프로젝트의 노트 */
  back: NoteLink[]
  /** 이 노트를 쓰는 프로젝트 (개념노트 · 문헌노트). 프로젝트 이름을 붙인다 */
  projects?: ProjectUse[]
  /** 사용처를 읽지 못한 까닭: 「없음」으로 보이지 않게 */
  error?: string
  chats?: ChatRow[]
  missing: NoteLink[]
  /** 묶음 아래에 더할 것 (개념노트의 「연결」) */
  children?: ReactNode
  /** 작업 문서의 링크 칸: 관련 대화 대신 이 작업을 맡은 대화의 줄 하나(없으면 null). 묶음의 말도 작업에 맞춘다 */
  task?: { holder: ReactNode | null }
}

/** 링크 칸의 묶음과 차례: 참조한 노트 · 사용처 · 관련 대화 · 아직 없는 노트. 빈 묶음은 숨는다 */
export function LinkPane({ rid, out, back, projects = [], error, chats = [], missing, children, task }: LinkPaneProps) {
  const used = usedCount(back, projects)
  return <>
    {!linkPaneCount({ out, back, projects, chats, missing, task }) && !error && <NoLinks task={!!task} />}
    <LinkGroup label={t('참조한 노트', 'Linked notes')} count={out.length} hint={task ? t('이 작업이 링크나 경로로 가리키는 노트와 작업', 'Notes and tasks this task points to with a link or a path') : t('이 노트가 본문에서 가리키는 노트와 작업', 'Notes and tasks this note links to in its text')} ui="참조한 노트">
      {KINDS.map(({ kind, label }) => {
        const items = out.filter((x) => (x.kind ?? 'manuscript') === kind)
        return items.length > 0 && <div key={kind} className="iv-kind" data-ui="참조한 노트의 종류" data-ui-item={kind}><span className="iv-kind-h">{label} {items.length}</span><LinkChips items={items} ui="참조한 노트 링크" /></div>
      })}
    </LinkGroup>
    {error && <p className="error-text">{t(`사용처를 읽지 못했습니다: ${error}`, `Could not read where this is used: ${error}`)}</p>}
    <LinkGroup label={t('사용처', 'Used in')} count={used} hint={task ? t('이 작업의 주장이 들어간 노트', 'Notes that hold a claim of this task') : t('이 노트로 링크를 걸거나 이 노트에 기대는 노트', 'Notes that link to this note or rely on it')} ui="사용처">
      {back.length > 0 && <LinkChips items={back} ui="사용처 링크" />}
      {projects.map((p) => <div key={p.rid} className="cn-use" data-ui="사용처 프로젝트" data-ui-item={p.project}>
        <div className="cn-use-head">
          <TextButton className="cn-use-name" onClick={(e) => { e.stopPropagation(); go({ page: 'map', rid: p.rid }) }}>{p.project}</TextButton>
          {p.act}
        </div>
        {p.notes.length > 0 && <LinkChips ui="사용처 링크" items={p.notes.map((n) => ({ key: n.file, title: n.title, onClick: () => go({ page: 'part', rid: p.rid, file: n.file }) }))} />}
        {p.below}
      </div>)}
    </LinkGroup>
    <LinkGroup label={RELATED_CHATS.label} count={chats.length} hint={RELATED_CHATS.hint} ui={RELATED_CHATS.ui}><RelatedChats rid={rid} chats={chats} /></LinkGroup>
    {task && <LinkGroup label={RELATED_CHATS.label} count={task.holder ? 1 : 0} hint={t('이 작업을 맡은 대화', 'The conversation that holds this task')} ui={RELATED_CHATS.ui}>{task.holder}</LinkGroup>}
    {/* 이름을 누르면 「아직 없는 노트」 화면 (11/30 결정 2 B) */}
    <LinkGroup label={t('아직 없는 노트', 'Not written yet')} count={missing.length} hint={t('본문의 [[링크]] 가운데 그 이름의 개념노트가 아직 없는 것', '[[Links]] in the text with no concept note of that name yet')} ui="아직 없는 노트 절">
      <LinkChips items={missing} ui="아직 없는 노트 링크" />
    </LinkGroup>
    {children}
  </>
}
