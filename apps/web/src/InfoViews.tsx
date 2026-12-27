import { useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { MoreMenu } from './parts/MoreMenu'
import { setCitesSlot, setInfoView, useCiteCount, useInfoView, useInfoViews, useInfoViewsOwner, type InfoView } from './noteScreen'
import { setNoteHistory, useNoteHistory } from './NoteHistory'
import { t } from './i18n'

/**
 * 노트 문서의 정보 칸을 보기 셋으로 나눈다 (명세 70 정보 패널, 12/12 시안 2판 「오른쪽 단추로」):
 * 정보(기본정보와 그 노트만의 절) · 링크(거는 · 받는 · 노트 없는 링크, 개념노트는 사용처) · 인용한 논문(NoteCites.tsx).
 * 개념노트와 프로젝트 Markdown 노트가 같은 단추 · 같은 차례를 쓴다. 단추는 오른쪽 사이드바 머리줄(에이전트 칸 SideTabs와 같은 모양),
 * 버전 기록은 그 뒤 ⋯ 안, 고치기 연필은 기본정보 줄 끝(DocInfo.tsx의 InfoEditButton). 마지막에 본 보기를 기억한다(noteScreen.ts)
 */
export interface InfoViewTab<V extends string> { v: V; icon: ReactNode; label: () => string; ui: string }
const VIEWS: InfoViewTab<InfoView>[] = [
  { v: 'info', icon: Icon.info, label: () => t('정보', 'Info'), ui: '정보 보기' },
  { v: 'links', icon: Icon.link, label: () => t('링크', 'Links'), ui: '링크 보기' },
  { v: 'cites', icon: Icon.quote, label: () => t('인용한 논문', 'Cited papers'), ui: '인용한 논문 보기' },
]

/** 머리줄 왼쪽 이름: 지금 보기와 그 수. 보기 단추를 쓰지 않는 정보 칸이면 null */
export function useInfoViewHead(): ReactNode | null {
  const links = useInfoViews()
  const view = useInfoView()
  const cites = useCiteCount()
  const history = useNoteHistory()
  if (links === null) return null
  if (history.on || view === 'info') return t('정보', 'Info')
  return view === 'links' ? <>{t('링크', 'Links')}<span className="rs-name-n">{links}</span></> : <>{t('인용한 논문', 'Cited papers')}<span className="rs-name-n">{cites}</span></>
}

/** 머리줄 오른쪽의 보기 단추. 노트의 정보 칸과 「이 대화」 칸(RelatedLinks.tsx)이 함께 쓴다. on이 null이면 켜진 것이 없다 */
export function ViewTabs<V extends string>({ views, on, onChoose, children }: { views: InfoViewTab<V>[]; on: V | null; onChoose(v: V): void; children?: ReactNode }) {
  return (
    <div className="side-head-views" role="tablist" aria-label={t('정보 칸 보기', 'Info view')}>
      {views.map((x) => <IconButton key={x.v} role="tab" aria-selected={on === x.v} on={on === x.v} className="tip-end" data-ui={x.ui} data-tip={x.label()} aria-label={x.label()} onClick={() => onChoose(x.v)}>{x.icon}</IconButton>)}
      {children}
    </div>
  )
}

/** 머리줄 오른쪽: 보기 단추 셋과 ⋯(버전 기록) */
export function InfoViewTabs({ history }: { history: boolean }) {
  const view = useInfoView()
  const h = useNoteHistory()
  const choose = (v: InfoView) => { setInfoView(v); if (h.on) setNoteHistory(false) }
  return (
    <ViewTabs views={VIEWS} on={h.on && view !== 'info' ? null : view} onChoose={choose}>
      {history && <MoreMenu ui="정보 칸 더 보기" on={h.on}
        items={[{ label: h.on ? t('버전 기록 닫기', 'Close version history') : t('버전 기록', 'Version history'), lead: Icon.history, checked: h.on, ui: '버전 기록', onClick: () => { setInfoView('info'); setNoteHistory(!h.on) } }]} />}
    </ViewTabs>
  )
}

/** 정보 칸의 내용: 지금 보기에 따라 정보 · 링크 · 인용한 논문 자리. 링크 수를 머리줄에 알린다 */
export function InfoViews({ links, info, linksBody }: { links: number; info: ReactNode; linksBody: ReactNode }) {
  useInfoViewsOwner(links)
  const view = useInfoView()
  const history = useNoteHistory()
  if (history.on || view === 'info') return <>{info}</>
  if (view === 'links') return <div className="iv-links" data-ui="링크">{linksBody}</div>
  // 인용 목록은 노트 본문이 이 자리에 그린다 (NoteCitesPortal)
  return <div ref={setCitesSlot} className="nc-slot" data-ui="인용한 논문" />
}

/** 링크 보기의 한 묶음: 이름 · 수와 목록 (접지 않는다). 비면 숨는다 */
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
export const NoLinks = () => <p className="muted iv-empty">{t('이 노트의 링크가 없습니다', 'This note has no links')}</p>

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
