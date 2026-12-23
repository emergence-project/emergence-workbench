import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AboutFixTab } from './AboutFix'
import { AboutInfo } from './AboutInfo'
import { AboutSide, markChanges, useAboutChanges, type Picked, type SideTab } from './AboutHistorySide'
import { InfoOrAgent } from './AgentSide'
import { SideTabs } from './SectionToc'
import { openRight, rightModeNow, useRightMode } from './noteScreen'
import { ABOUT_PARTS, aboutRoute, CARD_PARTS, type AboutPart, type AboutSection, partOf } from './aboutContent'
import { aboutPlaceOf, sectionAnchor } from './about/places'
import { checkKey, checkRecord, checkState, lastPr, prsSince, useAboutChecks, type AboutCheckState } from './aboutChecks'
import type { AboutCheck, AboutChecks, RulesView } from './api'
import { Tag } from './parts/Tag'
import { askPart, needsUser, useRuleAsks } from './ResearchTables'
import { queryClient, qk } from './queries'
import { countBadge } from './format'
import { t } from './i18n'
import { oneOf, store } from './store'
import { go, href, type Route } from './router'
import { Intro, SymbolTable, Reference, PartTitle, type SectionCheckView, Section } from './AboutParts'
import { TextButton } from './parts/Button'
import { PaneHead } from './parts/PageHead'

/**
 * 이 앱 소개: 앱의 왼쪽 사이드바에서 한 쪽을 고른다 (#/about/<쪽>).
 * 쪽마다 지금 앱이 어떤지를 화면의 짜임대로 절로 나눠 보여 준다 (내용은 aboutContent.tsx).
 * 오른쪽 레일의 정보 단추나 상단바의 사이드바 단추로 앱의 오른쪽 사이드바를 연다 (11/20 시안 2 · 3절, AboutHistorySide.tsx. 11/24부터 따로 띄운 칸이 아니라
 * 앱 사이드바 한 칸이라 에이전트 사이드바와 둘이 함께 열리지 않는다): 기본은 지금 절의 기본정보(AboutInfo.tsx, 11/30 「화면 결정 모음」 8a).
 * 머리줄 시계를 켜면 「이력」: 이 쪽을 고친 (절, 업데이트) 표로 줄마다 확인을 받고, 줄을 누르면 그 절로 가서 그 업데이트가 바꾼 문장에 하이라이트를 붙인다.
 * 머리줄 연필을 켜면 「수정」: 본문의 한 곳을 눌러 고친 글을 담아 보낸다(AboutFix.tsx). 둘 다 켜고 끄는 단추라 다시 누르면 기본정보로 돌아온다.
 * 확인 전인 절은 절 제목 옆 무채색 「확인 전 ›」, 왼쪽 목록 줄 끝의 옅은 주황 점, 머리줄 「소개」 옆 옅은 수(모든 쪽의 합)로 보인다
 * (본문 위 확인 항목 상자는 11/20에 없앰. 줄마다의 「확인 n」 알약은 11/29 사용자 결정 「머리줄에 합만, 줄에는 점」으로 바꿈).
 * 모두 누르면 버전 기록을 켜고 그 절의 가장 최근 확인 전 줄을 고른다 (11/20 피드백 08:54 「클릭하면 오른쪽 사이드바가 뜨거나 알려 줘야」). 기본정보의 「버전 기록 ›」도 같은 길.
 */
const REVIEW_EVENT = 'rw-about-review'
/** 「확인 전」 · 목록의 점 · 머리줄의 수를 눌렀을 때: 그 쪽의 그 절(없으면 첫 확인 전 절)을 이력에서 연다 */
export function openReview(part: string, sec?: number) { window.dispatchEvent(new CustomEvent(REVIEW_EVENT, { detail: { part, sec } })) }

export function AboutPage({ part: partIn, anchor: anchorIn, rightOpen, onSaved }: { part?: string; anchor?: string; rightOpen: boolean; onSaved(m: string): void }) {
  // V1 주소(12/7 V2 전의 쪽)는 새 자리로 바꿔 연다
  const { part, anchor, moved } = aboutRoute(partIn, anchorIn)
  useEffect(() => { if (moved && part) location.replace(href({ page: 'about', part, ...(anchor && { anchor }) })) }, [moved, part, anchor])
  const p = partOf(part)
  // 절이 있는 쪽은 절 하나씩 따로 연다 (10/15 14:12 "서브섹션보다 서브페이지 구조로, 스크롤이 힘들다"). #/about/<쪽>은 첫 절
  const at = sectionIndex(p, anchor)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }) }, [p.id, at])
  // 절은 왼쪽 쪽 목록에 펼치고, 목차 보기는 연 절 문서의 항목 이름 · 지킬 것 · 결정 (12/2 사용자 결정). 절이 없는 쪽은 본문 제목.
  // 둘 다 본문을 pageToc.tsx가 읽는다: 절 제목(h2)은 빼고(data-toc-off), 요약 · 항목 이름(data-toc-lead) · 지킬 것 · 결정에 표시를 단다
  const pages = aboutPages()
  const i = pages.findIndex((x) => x.part === p && x.at === at)
  const prev = pages[i - 1]
  const next = pages[i + 1]
  // 오른쪽 사이드바가 열려 있고 에이전트 · 터미널이 아닌 갈래면 이력 · 수정이 보인다 (AgentSide.tsx의 InfoOrAgent)
  const mode = useRightMode()
  const side = rightOpen && mode !== 'agent' && mode !== 'terminal'
  // 이력 · 수정을 연다. 에이전트 · 터미널을 보던 때만 갈래를 바꾼다: 「기록」을 「정보」로 바꿔 적으면 프로젝트의 오른쪽 사이드바가 다음에 정보로 열린다
  const openSide = () => openRight(rightModeNow() === 'agent' || rightModeNow() === 'terminal' ? 'info' : rightModeNow())
  const [tab, setTab] = useState<SideTab>(tabOn)
  const [picked, setPicked] = useState<Picked | null>(null)
  // 다른 쪽의 점을 누르면 쪽을 옮긴 뒤 고를 줄
  const pending = useRef<Picked | null>(null)
  useEffect(() => { setPicked(pending.current); pending.current = null }, [p.id])
  const checks = useAboutChecks()
  useEffect(() => {
    const on = (e: Event) => {
      const d = e instanceof CustomEvent ? e.detail : undefined
      const x = ABOUT_PARTS.find((y) => y.id === d?.part)
      if (!x?.sections) return
      const todo = (i: number) => prsSince(x.sections![i]!, checkRecord(checks.sections, x, x.sections![i]!, sectionAnchor(x.sections![i]!, i)))
      const i = typeof d.sec === 'number' ? d.sec : x.sections.findIndex((_, j) => todo(j).length > 0)
      const ns = i >= 0 ? todo(i) : []
      if (!ns.length) return
      const v = { n: Math.max(...ns), sec: i }
      openSide(); setTab('history')
      if (x.id !== p.id) pending.current = v
      else setPicked(v)
      if (x.id !== p.id || i !== at) go({ page: 'about', part: x.id, ...(i > 0 && { anchor: sectionAnchor(x.sections[i]!, i) }) })
    }
    window.addEventListener(REVIEW_EVENT, on)
    return () => window.removeEventListener(REVIEW_EVENT, on)
  }, [checks, p.id, at])
  const sec = at >= 0 ? p.sections![at] : undefined
  useEffect(() => { if (!side) setPicked(null) }, [side])
  const showTab = (v: SideTab) => { setTab(v); keepTab(v); if (v !== 'history') setPicked(null) }
  // 기본정보의 「버전 기록 ›」: 확인 전인 절이면 「확인 전 ›」처럼 그 절의 최근 확인 전 줄을 고르고, 아니면 버전 기록만 켠다
  const historyHere = () => {
    if (sec && prsSince(sec, checkRecord(checks.sections, p, sec, sectionAnchor(sec, at))).length) openReview(p.id, at)
    else showTab('history')
  }
  // 줄을 고르면 그 절로 간다
  const pick = (v: Picked | null) => {
    setPicked(v)
    if (v && v.sec !== at) go({ page: 'about', part: p.id, ...(v.sec > 0 && { anchor: sectionAnchor(p.sections![v.sec]!, v.sec) }) })
  }
  // 고른 업데이트가 바꾼 문장에 하이라이트 (그 절을 연 뒤)
  const article = useRef<HTMLElement>(null)
  const changes = useAboutChanges(side && tab === 'history' ? picked?.n : undefined)
  const sentences = picked && picked.sec === at ? changes.data?.sentences : undefined
  useEffect(() => {
    markChanges(article.current, sentences ?? [])
    return () => { markChanges(null, []) }
  }, [sentences, p.id, at])
  // 수정 탭: 고른 요소가 속한 절
  const sectionKey = useCallback((el: Element) => {
    const id = el.closest('section[id^="about-"]')?.id.slice('about-'.length)
    const i = (p.sections ?? []).findIndex((x, j) => sectionAnchor(x, j) === id)
    const x = p.sections?.[i]
    return x ? { key: checkKey(p, sectionAnchor(x, i)), pr: lastPr(x), name: x.ui ?? x.title } : undefined
  }, [p])
  return (
    <main className={`stage full${rightOpen ? ' about-with-side' : ''}`} data-ui="소개">
      <section className="pane">
        <PaneHead className="about-tools" ui="머리줄">
          <span className="crumb"><b>{sec ? sec.title : p.title}</b></span>
        </PaneHead>
        <div className="scroll" ref={scroll}>
          <PartTitle.Provider value={p.ui ?? p.title}>
            <article ref={article} className="page-body about" data-ui={`소개 › ${p.ui ?? p.title}`}>
              <header>
                {p.id === 'intro' ? <h1 className="h-title" data-ui="제목">Emergence Workbench</h1> : <h1 className="h-title">{p.title}</h1>}
                {at <= 0 && <p className="h-sub" data-ui="부제">{p.sub}</p>}
                {at <= 0 && p.open && <p className="about-open">{p.open.map((o) => <TextButton key={o.label} onClick={() => go(o.to)}>{o.label} ›</TextButton>)}</p>}
              </header>
              {p.id === 'intro' ? <Intro /> : p.id === 'reference' ? <Reference /> : <Sections part={p} at={at} history={side && tab === 'history'} />}
              <footer className="about-pager" data-ui="소개 앞뒤">
                {/* 앞뒤 넘기기: 본문과 띄운 두 칸 (10/15 15:03 제안) */}
                {prev ? <a className="about-step" href={pageHref(prev)}><span className="k">‹ {t('이전', 'Previous')}</span><b>{pageLabel(prev, p)}</b></a> : <span />}
                {next ? <a className="about-step next" href={pageHref(next)}><span className="k">{t('다음', 'Next')} ›</span><b>{pageLabel(next, p)}</b></a> : <span />}
              </footer>
            </article>
          </PartTitle.Provider>
        </div>
      </section>
      {rightOpen && <InfoOrAgent ui="소개 이력" infoClass="about-rs" onSaved={onSaved}>
        <AboutSide part={p} tab={tab} onTab={showTab} picked={picked} onPick={pick}
          info={<AboutInfo part={p} at={at} onHistory={historyHere} />}
          fix={<AboutFixTab key={`${p.id}-${at}`} root={article} partName={p.ui ?? p.title} sectionKey={sectionKey} />} />
      </InfoOrAgent>}
    </main>
  )
}

/** 쪽 안에서 열 절: 주소의 절 이름이 없거나 모르는 것이면 첫 절. 절이 없는 쪽은 -1 (쪽 전체) */
function sectionIndex(p: AboutPart, anchor?: string): number {
  const secs = p.sections ?? []
  if (!secs.length) return -1
  const k = anchor ? secs.findIndex((sec, j) => sectionAnchor(sec, j) === anchor) : 0
  return k < 0 ? 0 : k
}

/** 앞뒤로 넘기는 차례: 절이 있는 쪽은 절마다 한 장, 없는 쪽은 쪽 하나 */
interface AboutPageRef { part: AboutPart; at: number }
const aboutPages = (): AboutPageRef[] => ABOUT_PARTS.flatMap((part) => part.sections?.length ? part.sections.map((_, at) => ({ part, at })) : [{ part, at: -1 }])
const pageHref = (x: AboutPageRef) => href({ page: 'about', part: x.part.id, ...(x.at > 0 && { anchor: sectionAnchor(x.part.sections![x.at]!, x.at) }) })
const pageLabel = (x: AboutPageRef, here: AboutPart) => x.at < 0 ? x.part.title : x.part === here ? x.part.sections![x.at]!.title : `${x.part.title} › ${x.part.sections![x.at]!.title}`

/** 설정과 같은 앱 사이드바의 쪽 목록. 쪽 주소와 피드백 부위 이름은 그대로 둔다. */
/** 왼쪽 목록의 묶음. 쪽 번호는 묶음을 넘어 이어진다. */
const NAV_GROUPS: { title: string; parts: string[] }[] = [
  // 12/7 사용자 확정 목차 (V2): 한눈에 › 앱 구성 · 확장 › 기능 › 원칙 › 절차 › 참조 › 앞으로 (12/7 이름: 정의 → 앱 구성, 약속 → 원칙). 원칙 쪽은 합치기 전까지 원칙 묶음의 첫 쪽
  { title: t('한눈에', 'At a glance'), parts: ['intro'] },
  { title: t('앱 구성', 'App structure'), parts: ['definitions', 'extensions'] },
  { title: t('기능', 'Features'), parts: ['f-library', 'f-project', 'f-common', 'f-network', 'f-agents', 'f-app', 'f-ext'] },
  { title: t('원칙', 'Principles'), parts: ['principles', 'promises'] },
  { title: t('절차', 'Procedures'), parts: ['procedures'] },
  { title: t('참조', 'Reference'), parts: ['refs', 'decisions', 'symbols', 'reference', 'design'] },
  { title: t('앞으로', 'Ahead'), parts: ['next'] },
]

/** 소개 쪽 목록은 탭처럼 (12/2 사용자 결정 「소개 목록」, 11/30 「쪽 목록 안에 절을 펼치지 않고 목차로」를 바꿈): 지금 연 쪽만 그 아래에 절을 펼치고,
 *  절이 있는 다른 쪽은 › 로 접는다(절이 없는 쪽은 꺾쇠 없음). 쪽 줄을 누르면 그 쪽의 첫 절을 열어 펼치고, 전에 펼친 쪽은 접힌다.
 *  고른 표시는 절 줄에만(설정 › 에이전트와 같은 .tree-notes · .nav.tree-note), 펼친 쪽의 확인 전 점은 쪽 줄에서 절 줄로 옮긴다.
 *  목차 보기는 연 절 문서의 항목 이름 · 지킬 것 · 결정이다(pageToc.tsx가 본문에서 읽음) */
export function AboutSidebar({ part: partIn, anchor: anchorIn }: { part?: string; anchor?: string }) {
  const { part, anchor } = aboutRoute(partIn, anchorIn)
  const current = partOf(part)
  const at = sectionIndex(current, anchor)
  const checks = useAboutChecks()
  // 사용자가 여닫은 소제목 (쪽 id/소제목). 누르지 않은 소제목은 지금 연 절이 들어 있을 때만 펼친다
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const grouped = new Set(NAV_GROUPS.flatMap((g) => g.parts))
  const groups = [...NAV_GROUPS, { title: '', parts: ABOUT_PARTS.filter((p) => !grouped.has(p.id)).map((p) => p.id) }]
  // 고른 쪽 · 절이 목록 밖에 있으면 보이게 옮긴다: 펼친 쪽 줄을 먼저, 그다음 고른 절 줄 (위 머리줄에 가리지 않게 줄의 scroll-margin, about.css)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      nav.current?.querySelector('.about-nav-row.open')?.scrollIntoView({ block: 'nearest' })
      nav.current?.querySelector('.nav.on')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(id)
  }, [part, anchor, checks])
  return (
    <SideTabs label={t('소개', 'About')} actions={<AboutHeadCount checks={checks} current={current} />}>
    <nav ref={nav} className="set-side about-nav" data-ui="소개 목록" aria-label={t('소개 쪽', 'About pages')}>
      {groups.map((g) => {
        const parts = g.parts.map((id) => ABOUT_PARTS.find((p) => p.id === id)).filter((p): p is AboutPart => !!p)
        if (parts.length === 0) return null
        return (
          <div key={g.title || 'rest'} className="about-nav-group">
            {g.title && <div className="side-label">{g.title}</div>}
            {parts.map((p) => {
              const secs = p.sections ?? []
              const here = p === current
              const open = here && secs.length > 0
              const count = open ? 0 : uncheckedCount(p, checks)
              const states = open ? sectionChecks(p, checks) : []
              return (
                <div key={p.id}>
                  <a href={href({ page: 'about', part: p.id })} className={`nav about-nav-row${here && !open ? ' on' : ''}${open ? ' open' : ''}`}
                    aria-current={here && !open ? 'page' : undefined} {...(secs.length > 0 && { 'aria-expanded': open })} title={p.title}>
                    <span className="tree-chev" aria-hidden>{secs.length > 0 && <span>›</span>}</span>
                    <span className="n">{ABOUT_PARTS.indexOf(p) + 1}</span><span className="label">{p.title}</span>
                    {/* 줄마다는 수 없이 옅은 점 하나, 수는 머리줄에 합만 (11/29 사용자 결정 안 B). 점은 확인만 남은 것의 모양(.turn-dot.pale) */}
                    {count > 0 && <ReviewFlag className="about-nav-flag" ui="확인 필요 표시" part={p.id} tip={t(`확인 전인 절 ${count}: 눌러 버전 기록에서 보기`, `Sections not reviewed: ${count}. Click to see them in version history`)}><span className="turn-dot pale" aria-hidden /></ReviewFlag>}
                  </a>
                  {open && <div className="tree-notes about-nav-secs" data-ui="소개 절 목록">
                    {navRuns(secs).map((run, _, runs) => {
                      // 소제목이 있는 쪽에서는 혼자인 절 줄도 꺾쇠 자리를 비워 소제목 글자와 맞춘다
                      const pad = runs.some((r) => r.group && r.items.length > 1)
                      // 혼자인 절 줄도 구성요소 이름을 보인다. 절 제목은 마우스를 올리면 보인다 (12/9 사용자 결정)
                      const row = ({ sec, i }: { sec: AboutSection; i: number }, inGroup = false) => {
                        const label = (!inGroup && sec.card?.group) || sec.title
                        const on = i === at
                        const unchecked = states[i]?.state === 'unchecked'
                        return (
                          <a key={sectionAnchor(sec, i)} href={href({ page: 'about', part: p.id, ...(i > 0 && { anchor: sectionAnchor(sec, i) }) })}
                            className={`nav tree-note about-nav-row${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} data-ui="소개 절 줄" data-ui-item={sec.ui ?? sec.title} title={sec.title}>
                            {pad && !inGroup && <span className="tree-chev" aria-hidden />}
                            <span className="label">{label}</span>
                            {unchecked && <ReviewFlag className="about-nav-flag" ui="확인 필요 표시" part={p.id} sec={i} tip={t('확인 전인 절: 눌러 버전 기록에서 보기', 'Section not reviewed. Click to see it in version history')}><span className="turn-dot pale" aria-hidden /></ReviewFlag>}
                          </a>
                        )
                      }
                      // 같은 구성요소의 절이 둘 이상이면 접는 소제목 아래로 (12/7 사용자 결정 「소제목 방식」). 하나뿐이면 구성요소 이름의 절 줄
                      if (!run.group || run.items.length < 2) return run.items.map((x) => row(x))
                      const key = `${p.id}/${run.group}`
                      const has = run.items.some((x) => x.i === at)
                      const expanded = folds[key] ?? has
                      const pending = !expanded && run.items.some((x) => states[x.i]?.state === 'unchecked')
                      return (
                        <div key={key} className="about-nav-sub" data-ui="소개 소제목">
                          <button type="button" className={`nav tree-note about-nav-row about-nav-sub-head${expanded ? ' open' : ''}${!expanded && has ? ' on' : ''}`}
                            aria-expanded={expanded} data-ui="소개 소제목 줄" data-ui-item={run.group} title={run.group}
                            onClick={() => setFolds((f) => ({ ...f, [key]: !expanded }))}>
                            <span className="tree-chev" aria-hidden><span>›</span></span>
                            <span className="label">{run.group}</span>
                            <span className="n">{run.items.length}</span>
                            {pending && <span className="about-nav-flag" title={t('확인 전인 절이 있습니다', 'Has sections not reviewed')}><span className="turn-dot pale" aria-hidden /></span>}
                          </button>
                          {expanded && <div className="tree-notes about-nav-subsecs">{run.items.map((x) => row(x, true))}</div>}
                        </div>
                      )
                    })}
                  </div>}
                </div>
              )
            })}
          </div>
        )
      })}
    </nav>
    </SideTabs>
  )
}

/** 연 쪽의 절을 소제목(기능 절의 구성요소)마다 이어진 묶음으로. 소제목이 없는 절은 혼자 한 묶음 */
function navRuns(secs: AboutSection[]): { group?: string; items: { sec: AboutSection; i: number }[] }[] {
  const out: { group?: string; items: { sec: AboutSection; i: number }[] }[] = []
  secs.forEach((sec, i) => {
    const group = sec.card?.group
    const last = out[out.length - 1]
    if (group && last?.group === group) last.items.push({ sec, i })
    else out.push({ group, items: [{ sec, i }] })
  })
  return out
}

/** 누르면 그 쪽의 확인 전 절을 이력에서 여는 표시 (줄 안의 링크라 단추 대신 role=button, 누름이 줄의 이동으로 넘어가지 않게) */
function ReviewFlag({ className, part, sec, tip, ui, children }: { className: string; part: string; sec?: number; tip: string; ui: string; children: ReactNode }) {
  const open = (e: { preventDefault(): void; stopPropagation(): void }) => { e.preventDefault(); e.stopPropagation(); openReview(part, sec) }
  return <span role="button" tabIndex={0} className={className} title={tip} aria-label={tip} data-ui={ui}
    onClick={open} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') open(e) }}>{children}</span>
}

/** 머리줄 「소개」 옆의 수: 모든 쪽의 확인 전 절 합. 확인만 남은 것이라 옅은 알약(.rail-count.pale).
 *  누르면 지금 쪽에 확인 전 절이 있으면 그 쪽, 없으면 첫 확인 전 쪽의 이력 (줄 밖이라 진짜 단추) */
function AboutHeadCount({ checks, current }: { checks: AboutChecks; current: AboutPart }) {
  const n = ABOUT_PARTS.reduce((sum, x) => sum + uncheckedCount(x, checks), 0)
  const to = uncheckedCount(current, checks) > 0 ? current : ABOUT_PARTS.find((x) => uncheckedCount(x, checks) > 0)
  if (!n || !to) return null
  const tip = t(`확인 전인 절 ${n}: 눌러 버전 기록에서 보기`, `Sections not reviewed: ${n}. Click to see them in version history`)
  return <button type="button" className="rail-count pale about-head-n" data-ui="확인 전 절 수" data-tip={tip} aria-label={tip} onClick={() => openReview(to.id)}>{n}</button>
}

/** 이 쪽 각 절의 확인 상태 */
interface SectionCheck { sec: AboutSection; i: number; key: string; state: AboutCheckState; rec?: AboutCheck }
const sectionChecks = (x: AboutPart, c: AboutChecks): SectionCheck[] => c.enabled ? (x.sections ?? []).map((sec, i) => {
  const key = checkKey(x, sectionAnchor(sec, i))
  const rec = checkRecord(c.sections, x, sec, sectionAnchor(sec, i))
  return { sec, i, key, rec, state: checkState(sec, rec, c.exists) }
}) : []

/** 쪽에서 확인 전인 절 수 (왼쪽 목록의 점과 머리줄의 합, 레일 소개 버튼의 수) */
const uncheckedCount = (x: AboutPart, c: AboutChecks) => sectionChecks(x, c).filter((s) => s.state === 'unchecked').length

/** 띠의 소개 버튼: 확인할 곳이 있으면 그 첫 쪽으로 연다 (10/8 11:36 "알림이 가리키는 곳으로") */
export function aboutRailRoute(): Route {
  const c = queryClient.getQueryData<AboutChecks>(qk.aboutChecks)
  // 레일의 수와 같은 차례: 결정을 기다리는 규칙 · 실험(주황, 소개 › 실험)이 먼저, 없으면 확인 전인 절(옅은 수)
  const ask = queryClient.getQueryData<RulesView>(qk.rules)?.rows.find(needsUser)
  if (ask) return { page: 'about', part: askPart(ask) }
  const part = c && ABOUT_PARTS.find((x) => uncheckedCount(x, c) > 0)
  return part ? { page: 'about', part: part.id } : { page: 'about' }
}

/** 소개에서 확인 전인 절 수 (레일의 옅은 수. 알림 종의 답할 것에는 넣지 않는다, 12/22) */
function useAboutUncheckedCount(): number {
  const checks = useAboutChecks()
  return ABOUT_PARTS.reduce((sum, x) => sum + uncheckedCount(x, checks), 0)
}
/** 레일의 수: 결정을 기다리는 규칙 · 실험은 주황(종의 수와 같게). 없으면 확인 전인 절을 옅은 수로: 앱을 익히는 확인이라 연구의 차례와 섞지 않는다 (12/22) */
export function AboutRailCount() {
  const sections = useAboutUncheckedCount()
  const asks = useRuleAsks().length
  const n = asks || sections
  if (!n) return null
  const title = [sections && t(`소개에서 확인 전인 절 ${sections}`, `About sections not reviewed: ${sections}`), asks && t(`결정을 기다리는 규칙 · 실험 ${asks}`, `Rules or experiments awaiting a decision: ${asks}`)].filter(Boolean).join(' · ')
  return <span {...countBadge(n, !asks)} data-ui="확인할 곳 수" title={title} />
}

/** 기본정보 · 이력 · 수정 가운데 고른 보기 (기본은 기본정보, 11/30). 「확인 전 ›」 등이 켠 이력은 적지 않는다: 다음에 열면 고른 보기로.
 *  사이드바를 여닫는 것은 앱의 오른쪽 사이드바가 기억한다 */
const TAB_KEY = 'rw-about-side-tab'
export const tabOn = (): SideTab => store.get<SideTab>(TAB_KEY, 'info', oneOf(['fix', 'history']))
const keepTab = (v: SideTab) => store.set(TAB_KEY, v)

/** 다시 정리한 설명: 절마다 항목 목록, 그리고 남은 것 */
/** .md 절의 지킬 것 · 결정 (11/27 "소개를 에이전트가 읽는 정본으로"): 지킬 것은 펼쳐 두고, 결정은 접는다.
 *  구현 파일 · MCP · 이식 안내서는 11/30부터 정보 칸의 「구현」 절에 (AboutInfo.tsx, 본문과 겹치지 않게 여기서 뺌) */
/** 카드 (12/7 소개 기준): 단계 줄과 목표, 칸들, 앱이 모은 기능 표 · 붙는 확장. 요약 다음, (옮기기 전 카드의) 옛 항목 앞에 그린다. 지킬 것 · 결정은 SectionMore가 그린다 */
function CardBody({ card }: { card: NonNullable<AboutSection['card']> }) {
  // 기능 표 · 붙는 확장의 주소와 차례는 목차에서 (목차 차례, 목차에 없는 절은 맨 뒤)
  const place = (key: string) => aboutPlaceOf(key)
  const href = (key: string) => { const p = place(key); return p ? `#/about/${p.part}/${p.anchor}` : undefined }
  const byToc = <T extends { key: string }>(xs: T[]) => [...xs].sort((a, b) => (place(a.key)?.order ?? 1e9) - (place(b.key)?.order ?? 1e9))
  return (
    <div className="about-card" data-ui="새 양식">
      <p className="about-card-line">{card.line}{card.unmoved && <span className="about-card-unmoved"> · {t('바꾸기 전', 'Not converted yet')}</span>}</p>
      {card.goal && <p className="about-card-goal"><b>{t('목표', 'Goal')}</b> {card.goal}</p>}
      {card.fields.map((f) => (
        <div key={f.head} className="about-card-field"><h3 data-toc="2">{f.head}{f.draft && <> <Tag line data-ui="의도 초안" title={t('에이전트가 쓴 초안입니다. 사용자가 확정하면 머리말에 intent: confirmed를 적습니다', 'Drafted by an agent. Once the user confirms it, the front matter gets intent: confirmed')}>{t('초안', 'Draft')}</Tag></>}</h3><ul className="about-list">{f.items.map((it, n) => <li key={n}>{it.text}</li>)}</ul></div>
      ))}
      {card.features && card.features.length > 0 && (
        <div className="about-card-field" data-ui="기능 표"><h3 data-toc="2">{t('기능', 'Features')}</h3>
          <table className="about-card-table"><thead><tr><th>{t('기능', 'Feature')}</th><th>{t('목표', 'Goal')}</th><th>{t('상태', 'Status')}</th><th>{t('단계', 'Tier')}</th></tr></thead>
            <tbody>{byToc(card.features).map((f) => <tr key={f.key}><td><a href={href(f.key)}>{f.title}</a></td><td>{f.goal}</td><td>{f.status}</td><td>{f.tier}</td></tr>)}</tbody></table>
        </div>
      )}
      {card.extensions && card.extensions.length > 0 && (
        <p className="about-card-ext" data-ui="붙는 확장"><b>{t('붙는 확장', 'Extensions')}</b> {byToc(card.extensions).map((x, n) => <span key={x.key}>{n > 0 && ' · '}<a href={href(x.key)}>{x.title}</a></span>)}</p>
      )}
    </div>
  )
}

function SectionMore({ sec }: { sec: AboutSection }) {
  return (
    <>
      {sec.keep && <div className="about-keep" data-ui="지킬 것"><h3 data-toc="2">{t('지킬 것', 'Keep')}</h3><ul className="about-list">{sec.keep.map((it, n) => <li key={n}>{it.text}</li>)}</ul></div>}
      {sec.decisions && <details className="about-more" data-ui="결정"><summary data-toc="2">{t('결정', 'Decisions')}</summary><ul className="about-list">{sec.decisions.map((it, n) => <li key={n}>{it.text}</li>)}</ul></details>}
    </>
  )
}

function Sections({ part, at, history }: { part: AboutPart; at: number; history: boolean }) {
  const last = at === part.sections!.length - 1
  const checks = useAboutChecks()
  return (
    <>
      {part.sections!.map((sec, i) => {
        if (i !== at) return null
        const key = checkKey(part, sectionAnchor(sec, i))
        const rec = checkRecord(checks.sections, part, sec, sectionAnchor(sec, i))
        const check: SectionCheckView = { key, rec, prs: sec.prs ?? [], dates: checks.prDates, enabled: checks.enabled, history, state: checks.enabled ? checkState(sec, rec, checks.exists) : 'checked' }
        return (
        <Section key={sec.title} name={sec.title} ui={sec.ui ?? sec.title} id={sectionAnchor(sec, i)} check={check} onReview={() => openReview(part.id, i)} noToc>
          {/* 목차 (12/2): 요약 · 글 맨 앞이 굵은 항목의 이름(정의 · 하위 요소와 그 안 항목 · 저장 위치 · 자세히) · 지킬 것 · 결정. 절 제목은 목록에 있어 뺀다 */}
          {sec.summary && <p className="about-summary" data-ui="요약" data-toc="2" data-toc-title={t('요약', 'Summary')}>{sec.summary}</p>}
          {part.id !== 'symbols' && sec.figure && <div className="about-figs">{sec.figure}</div>}
          {sec.card && <CardBody card={sec.card} />}
          {!sec.card && CARD_PARTS.has(part.id) && <p className="about-card-line" data-ui="바꾸기 전">{t('옛 절 · 새 양식으로 바꾸기 전', 'Old section · not converted to the new format yet')}</p>}
          {/* 옮긴 카드의 첫 칸 위 항목은 「동작」 칸 (12/7 검토) */}
          {sec.items.length > 0 && sec.card && !sec.card.unmoved && <h3 className="about-card-head" data-toc="2">{t('동작', 'Behavior')}</h3>}
          {sec.items.length > 0 && <ul className="about-list" data-toc-lead>{sec.items.map((it, n) => <li key={n}>{it.text}</li>)}</ul>}
          <SectionMore sec={sec} />
          {/* 이식 안내서 줄은 11/30부터 정보 칸의 「구현」 절에 (AboutInfo.tsx) */}
          {/* 기호와 의미 쪽은 설명 한 줄 다음에 표 */}
          {part.id === 'symbols' && sec.figure && <div className="about-figs">{sec.figure}</div>}
          {part.id === 'symbols' && sec.id && <SymbolTable id={sec.id} />}
        </Section>
        )
      })}
      {/* 남은 것은 쪽의 마지막 절 아래에 */}
      {last && part.left && part.left.length > 0 && (
        <Section name={t('남은 것', 'Still to do')} ui="남은 것">
          <ul className="about-list">{part.left.map((x, n) => <li key={n}>{x}</li>)}</ul>
        </Section>
      )}
    </>
  )
}
