// 노트의 「링크」 칸 (12/28 사용자 결정: 연구노트 · 개념노트 · 문헌노트가 같은 묶음 · 같은 이름 · 같은 칩)
import { useState, type ReactNode } from 'react'
import type { ChatRow } from './api'
import { t } from './i18n'
import { LinkGroup, NoLinks } from './InfoViews'
import { TextButton } from './parts/Button'
import { LinkChip } from './parts/LinkChip'
import { RELATED_CHATS, RelatedChats } from './RelatedLinks'
import { go } from './router'

/** 노트로 가는 칩 하나 */
export interface NoteLink { key: string; title: string; kind?: 'concept'; missing?: boolean; onClick(): void }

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
export const linkPaneCount = (x: Pick<LinkPaneProps, 'out' | 'back' | 'projects' | 'chats' | 'missing'>) =>
  x.out.length + usedCount(x.back, x.projects ?? []) + (x.chats?.length ?? 0) + x.missing.length

const SHOWN = 10
/** 칩 목록. 열 개까지 보이고 나머지는 「n개 더 보기」로 그 자리에서 편다 */
function LinkChips({ items, ui }: { items: NoteLink[]; ui: string }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, SHOWN)
  return <div className="cn-facts">
    {shown.map((x) => <LinkChip key={x.key} kind={x.kind} missing={x.missing} data-ui={ui} title={x.missing ? undefined : x.title}
      data-tip={x.missing ? t('이 이름의 개념노트가 아직 없습니다', 'No concept note with this name yet') : undefined} onClick={(e) => { e.stopPropagation(); x.onClick() }}>{x.title}</LinkChip>)}
    {items.length > shown.length && <TextButton sm muted className="rs-more" onClick={() => setAll(true)}>{t(`${items.length - shown.length}개 더 보기`, `Show ${items.length - shown.length} more`)}</TextButton>}
  </div>
}

export interface LinkPaneProps {
  /** 이 사이드바의 에이전트 칸이 보이는 프로젝트: 관련 대화를 거기서 연다 */
  rid: string
  /** 본문의 [[링크]]가 가리키는 노트 */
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
}

/** 링크 칸의 묶음과 차례: 참조한 노트 · 사용처 · 관련 대화 · 아직 없는 노트. 빈 묶음은 숨는다 */
export function LinkPane({ rid, out, back, projects = [], error, chats = [], missing, children }: LinkPaneProps) {
  const used = usedCount(back, projects)
  return <>
    {!linkPaneCount({ out, back, projects, chats, missing }) && !error && <NoLinks />}
    <LinkGroup label={t('참조한 노트', 'Linked notes')} count={out.length} hint={t('이 노트가 [[링크]]로 가리키는 노트', 'Notes this note links to with [[links]]')} ui="참조한 노트"><LinkChips items={out} ui="참조한 노트 링크" /></LinkGroup>
    {error && <p className="error-text">{t(`사용처를 읽지 못했습니다: ${error}`, `Could not read where this is used: ${error}`)}</p>}
    <LinkGroup label={t('사용처', 'Used in')} count={used} hint={t('이 노트로 링크를 걸거나 이 노트에 기대는 노트', 'Notes that link to this note or rely on it')} ui="사용처">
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
    {/* 이름을 누르면 「아직 없는 노트」 화면 (11/30 결정 2 B) */}
    <LinkGroup label={t('아직 없는 노트', 'Not written yet')} count={missing.length} hint={t('본문의 [[링크]] 가운데 그 이름의 개념노트가 아직 없는 것', '[[Links]] in the text with no concept note of that name yet')} ui="아직 없는 노트 절">
      <LinkChips items={missing} ui="아직 없는 노트 링크" />
    </LinkGroup>
    {children}
  </>
}
