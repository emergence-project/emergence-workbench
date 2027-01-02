import { useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { setCitesSlot, setRightMode, useCiteCount, useInfoView, useInfoViews, useInfoViewsOwner, type InfoView, type RightMode } from './noteScreen'
import { t } from './i18n'

/**
 * 노트 문서의 세 칸 (명세 70 정보 패널, 12/28 사용자 결정 「오른쪽 레일로 · 인용한 논문은 나누기」):
 * 정보(기본정보와 그 노트만의 절) · 링크(LinkPane.tsx) · 인용한 논문(NoteCites.tsx).
 * 개념노트 · 프로젝트 Markdown 노트 · Markdown 문헌노트가 같은 칸 · 같은 차례를 쓴다. 칸은 오른쪽 레일로 고르고(RightRail.tsx), 레일이 없는 폰만 머리줄 단추로 고른다.
 * 버전 기록은 기본정보의 「고친 때」(NoteHistory.tsx의 changedLink), 고치기 연필은 기본정보 줄 끝(DocInfo.tsx의 InfoEditButton)
 */
export interface InfoViewTab<V extends string> { v: V; icon: ReactNode; label: () => string; ui: string }
const VIEWS: InfoViewTab<InfoView>[] = [
  { v: 'info', icon: Icon.info, label: () => t('정보', 'Info'), ui: '정보 보기' },
  { v: 'links', icon: Icon.link, label: () => t('링크', 'Links'), ui: '링크 보기' },
  { v: 'cites', icon: Icon.quote, label: () => t('인용한 논문', 'Cited papers'), ui: '인용한 논문 보기' },
]

/** 머리줄의 이름: 지금 칸(view)과 그 수. 버전 기록을 열었으면(history) 그 이름 */
export function InfoViewName({ view, history }: { view: InfoView; history: boolean }) {
  const links = useInfoViews()
  const cites = useCiteCount()
  if (view === 'info') return history ? t('버전 기록', 'Version history') : t('정보', 'Info')
  return view === 'links' ? <>{t('링크', 'Links')}{links !== null && <span className="rs-name-n">{links}</span>}</> : <>{t('인용한 논문', 'Cited papers')}<span className="rs-name-n">{cites}</span></>
}

/** 머리줄 오른쪽의 보기 단추. 대화의 링크 칸(ChatLinkKinds.tsx)과 폰의 노트 정보 칸이 쓴다 */
export function ViewTabs<V extends string>({ views, on, onChoose, label = t('정보 칸 보기', 'Info view') }: { views: InfoViewTab<V>[]; on: V; onChoose(v: V): void; label?: string }) {
  return (
    <div className="side-head-views" role="tablist" aria-label={label}>
      {views.map((x) => <IconButton key={x.v} role="tab" aria-selected={on === x.v} on={on === x.v} className="tip-end" data-ui={x.ui} data-tip={x.label()} aria-label={x.label()} onClick={() => onChoose(x.v)}>{x.icon}</IconButton>)}
    </div>
  )
}

type PhoneView = InfoView | 'records' | 'review'
const PHONE_VIEWS: InfoViewTab<PhoneView>[] = [...VIEWS,
  { v: 'records', icon: Icon.comment, label: () => t('기록', 'Records'), ui: '기록 칸 보기' },
  { v: 'review', icon: Icon.review, label: () => t('수정 검토', 'Edit review'), ui: '수정 검토 칸 보기' },
]
/** 폰에는 오른쪽 레일이 없다: 그 문서가 가진 칸(modes)을 어느 칸에서나 머리줄에서 고른다. 전에는 기록 칸을 한 번 열면 정보로 돌아올 길이 없었다 (2027-01-02) */
export function PhoneInfoTabs({ on, modes }: { on: RightMode; modes: readonly RightMode[] }) {
  const views = PHONE_VIEWS.filter((x) => modes.includes(x.v)), now = views.find((x) => x.v === on)
  return now && views.length > 1 ? <ViewTabs views={views} on={now.v} onChoose={setRightMode} /> : null
}

/** 정보 · 링크 · 인용한 논문 칸의 내용. 링크 수를 머리줄에 알린다. cites가 거짓이면 인용한 논문 칸이 없는 문서(작업)라 정보를 보인다 */
export function InfoViews({ links, info, linksBody, cites = true }: { links: number; info: ReactNode; linksBody: ReactNode; cites?: boolean }) {
  useInfoViewsOwner(links)
  const chosen = useInfoView(), view = chosen === 'cites' && !cites ? 'info' : chosen
  if (view === 'info') return <>{info}</>
  if (view === 'links') return <div className="iv-links" data-ui="링크">{linksBody}</div>
  // 인용 목록은 노트 본문이 이 자리에 그린다 (NoteCitesPortal)
  return <div ref={setCitesSlot} className="nc-slot" data-ui="인용한 논문" />
}

/** 링크 칸의 한 묶음: 이름 · 수와 목록 (접지 않는다). 비면 숨는다 */
export function LinkGroup({ label, count, hint, ui, children }: { label: string; count: number; hint?: string; ui: string; children: ReactNode }) {
  if (!count) return null
  return (
    <section className="iv-group" data-ui={ui}>
      <h3 className="rs-label" title={hint}>{label}<span className="rs-n">· {count}</span></h3>
      {children}
    </section>
  )
}

/** 링크가 하나도 없을 때 */
export const NoLinks = ({ task = false }: { task?: boolean }) => <p className="muted iv-empty">{task ? t('이 작업의 링크가 없습니다', 'This task has no links') : t('이 노트의 링크가 없습니다', 'This note has no links')}</p>

/** 5개까지 보이고 나머지는 "N개 더 보기"로 그 자리에서 편다 */
export function MoreList<T>({ items, render, empty }: { items: T[]; render(x: T): ReactNode; empty: string }) {
  const [all, setAll] = useState(false)
  if (!items.length) return <Empty className="rs-empty">{empty}</Empty>
  const shown = all ? items : items.slice(0, 5)
  return <>
    <ul className="rs-list">{shown.map((x, i) => <li key={i}>{render(x)}</li>)}</ul>
    {items.length > 5 && !all && <TextButton sm muted className="rs-more" onClick={() => setAll(true)}>{t(`${items.length - 5}개 더 보기`, `Show ${items.length - 5} more`)}</TextButton>}
  </>
}
