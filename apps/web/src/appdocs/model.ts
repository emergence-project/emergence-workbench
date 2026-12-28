import { docTabOf, docWay, isProtected, lockOf, type DocLock, type SpecDoc, type SpecState } from '@rw/core'
import { aboutAreas, type AboutIndex, type DocTab } from '@rw/core/contract/aboutIndex'
import type { AppDoc, AppDocCheck, AppDocs, AppDocSource, AppDocWrite, ChatRow } from '../api'
import type { AboutPart } from '../about/types'
import { sectionAnchor } from '../about/places'
import type { Route } from '../router'
import { docTurns } from './turns'
import { lockOn } from './writes'

/**
 * 앱 문서 화면이 보일 것 (명세 133 PR 2a): 서버가 준 글(AppDocs) + docs/about/index.yaml + 앱에 든 소개 → 탭 · 묶음 · 상자 · 명세 목록.
 * 왼쪽 목록과 첫 화면이 같은 것을 여기서 받는다(이름과 차례가 같게). 화면 코드에는 글의 이름 · 영역의 이름 · 수를 적지 않는다.
 */
export type Lang = 'ko' | 'en'
type Words = { ko: string; en?: string }

/** 고정된 자리를 가진 두 탭. 나머지 탭의 id는 index.yaml이 정한다 */
export const HOME_TAB = 'home'
export const ABOUT_TAB = 'about'
/** 개발 현황. 할 일(#/docs/todo)도 이 탭의 화면이다 */
export const STATUS_TAB = 'status'
/** 앱 이력 (12/27): 앱이 적은 오류의 표 */
export const HISTORY_TAB = 'history'
/** 에이전트 지침: 첫 화면과 환경은 AgentEnvironments.tsx가 그린다 */
export const GUIDES_TAB = 'guides'

/** 글 한 장의 상자 */
export interface DocCard {
  kind: 'doc'
  path: string
  title: string
  summary?: string
  /** 영어 화면에서 한국어 글을 그대로 보인다 */
  untranslated: boolean
  /** YYYY-MM-DD */
  updated: string | null
  /** 상자 아래에 작게 보일 파일 이름 (에이전트와 파일 이름으로 말하는 글만) */
  fileName?: string
  locked: boolean
  to: Route
}
/** 글 여러 장의 상자 */
export interface BundleCard { kind: 'bundle'; id: string; name: string; summary: string; docs: DocCard[]; locked: boolean; to: Route }
export type ItemCard = DocCard | BundleCard

export interface ItemGroup { name?: string; rows: boolean; items: ItemCard[] }

/** 앱 소개의 쪽 하나: 글이 여럿이면 묶음, 하나면 글, 앱이 그리는 쪽이면 그 쪽 */
export interface AboutEntry { id: string; name: string; summary: string; docs: { card: DocCard; group?: string }[]; to: Route }
export interface AboutGroup { id: string; name: string; /** 소개 밖의 글을 담는 갈래 (사용 안내 등): 왼쪽에서 접지 않고 이름 아래에 편다 */ more: boolean; pages: AboutEntry[] }

/** 명세 · 목표 목록의 한 줄. 초안이면 sources가 있고, 믿지 않는 PR의 초안은 제목뿐이다 */
export interface SpecRow {
  key: string
  path: string
  title: string
  short: string
  summary?: string
  /** 영역의 한국어 이름 (첫째가 주된 영역) */
  area: string[]
  state: SpecState | null
  design: boolean
  updated: string | null
  goal: string | null
  number: number | null
  spec: SpecDoc | null
  sources: AppDocSource[]
  trusted: boolean
  to: Route
}

export interface TabView { id: string; name: string; summary: string; locked: boolean }
/** 글이 있는 자리: 켤 왼쪽 줄. row = 하위 줄(묶음 id · 글 경로 · 소개 쪽 id) */
export interface Place { tab: string; row?: string; name?: string; to?: Route }

const under = (dir: string, p: string) => p.startsWith(`${dir}/`)
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1)
/** 소개 절 키 → 저장소 기준 경로 */
export const aboutPath = (key: string) => `${key.startsWith('principles/') ? 'apps/web/src/about' : 'docs/about'}/${key}.md`
/** 저장소 기준 경로 → 소개 절 키. 소개가 아니면 null */
export const aboutKeyOf = (path: string) => /^(?:docs\/about|apps\/web\/src\/about)\/([^/]+\/[^/]+)\.md$/.exec(path)?.[1] ?? null
/** 목표 파일의 이름: 명세의 머리말 goal이 가리키는 것 */
export const goalIdOf = (path: string) => base(path).replace(/\.md$/, '')

export interface ModelInput {
  list: AppDocs | undefined
  index: AboutIndex
  about: AboutPart[]
  lang: Lang
  /** 머리말이 없는 글과 짝인 소개 글의 한 줄 설명 (규칙 셋). 저장소 기준 경로 → 값 */
  paired?: ReadonlyMap<string, Words>
  /** 규칙 · 스킬과 짝인 소개 절의 키 → 그 지침 글. 관리자 앱에서는 지침 글 하나로만 보이고, 소개 절의 결정은 그 끝에 잇는다 */
  moved?: ReadonlyMap<string, string>
  /** 대화 목록: 앱 고치기 대화가 남긴 물음을 내 차례에 넣는다 (turns.ts) */
  chats?: readonly ChatRow[] | undefined
}
/** 글 하나의 잠금과, 바뀌는 중이거나 막힌 잠금 PR */
export type DocLockState = DocLock & { write?: AppDocWrite; /** 도는 앱에는 아직 적용되지 않음 (서버 lockLater) */ later?: boolean }
export type DocsModel = ReturnType<typeof docsModel>

export function docsModel({ list, index, about, lang, paired, moved, chats }: ModelInput) {
  const admin = !!list?.admin
  const say = (w: Words) => w[lang] ?? w.ko
  const docs = new Map((list?.docs ?? []).map((d) => [d.path, d]))
  const locked = (p: string) => (!admin ? false : list!.locks ? isProtected(p, list!.locks) : true)
  // 관리자 앱이 아니면 앱 소개와 에이전트 지침만 보인다. 그 지침은 앱을 쓰는 대화의 것이라, 앱 개발의 글(묶음)은 뺀다: 그 소개 글은 앱 소개에 남는다
  const shownTabs = admin ? index.tabs : index.tabs.filter((x) => x.id === ABOUT_TAB || x.id === GUIDES_TAB).map((x): DocTab => (x.id === GUIDES_TAB ? { ...x, groups: [] } : x))
  const groupsOf = (tab: DocTab) => tab.groups ?? []

  // ---------- 앱 소개의 글 ----------
  const places = new Map<string, { part: AboutPart; i: number }>()
  for (const part of about) (part.sections ?? []).forEach((s, i) => { if (s.key) places.set(aboutPath(s.key), { part, i }) })
  /** 에이전트 지침 탭의 글로 옮겨 보이는 소개 절 → 그 글 */
  const movedTo = (path: string): string | undefined => { const key = aboutKeyOf(path), to = key ? moved?.get(key) : undefined; return to && admin && docs.has(to) ? to : undefined }
  const routeOf = (path: string, from?: string): Route => {
    const to = from ? undefined : movedTo(path)
    if (to) return { page: 'docs', view: 'doc', id: to }
    const at = from ? undefined : places.get(path)
    if (at) return { page: 'about', part: at.part.id, anchor: sectionAnchor(at.part.sections![at.i]!, at.i) }
    return { page: 'docs', view: 'doc', id: path, ...(from && { from }) }
  }
  /** 다른 탭이 맡은 소개의 글 (화면 기준 등): 앱 소개에는 다시 보이지 않는다 */
  const claimed = (path: string) => shownTabs.some((x) => groupsOf(x).some((g) => g.items.some((it) => (typeof it === 'string' ? it === path : under(it.folder, path)))))

  // ---------- 상자 ----------
  const nameShown = (path: string) => admin && index.fileNames.some((x) => x === path || under(x, path))
  /** 파일 이름으로 부르는 이름: 스킬은 폴더 이름 */
  const called = (path: string) => (base(path) === 'SKILL.md' ? base(path.slice(0, path.lastIndexOf('/'))) : base(path))
  function card(path: string): DocCard | null {
    const at = places.get(path), doc: AppDoc | undefined = docs.get(path), extra = index.docs?.[path]
    if (!at && !doc && !extra) return null
    const sec = at?.part.sections?.[at.i]
    const front: Words | undefined = doc?.title, title = sec ? sec.title : extra?.title ? say(extra.title) : front ? say(front) : base(path)
    const said = doc?.summary ?? extra?.summary ?? paired?.get(path)
    const name = nameShown(path) ? called(path) : undefined
    return {
      kind: 'doc', path, title, summary: sec?.summary ?? (said && say(said)),
      untranslated: lang === 'en' && (sec ? !!sec.untranslated : !extra?.title?.en && !front?.en && /[가-힣]/.test(title)),
      updated: doc?.updated?.slice(0, 10) ?? null, locked: locked(path), to: routeOf(path),
      ...(name && name !== title && { fileName: name }),
    }
  }
  const inFolder = (dir: string) => [...docs.keys()].filter((p) => under(dir, p)).sort().map(card).filter((c): c is DocCard => !!c)
  const present = <T,>(xs: (T | null | undefined)[]) => xs.filter((x): x is T => x !== null && x !== undefined)

  /** 적은 글과 묶음으로 짠 탭(에이전트 지침 · 기준)의 상자들 */
  function groups(tabId: string): ItemGroup[] {
    const tab = shownTabs.find((x) => x.id === tabId)
    return (tab ? groupsOf(tab) : []).map((g): ItemGroup => ({
      ...(g.name && { name: say(g.name) }), rows: !!g.rows,
      items: present(g.items.map((it): ItemCard | null => {
        if (typeof it === 'string') return card(it)
        const inside = inFolder(it.folder)
        return inside.length ? { kind: 'bundle', id: it.id, name: say(it.name), summary: say(it.summary), docs: inside, locked: locked(`${it.folder}/`), to: { page: 'docs', view: tabId, id: it.id } } : null
      })),
    })).filter((g) => g.items.length > 0)
  }

  /** 앱 소개의 갈래와 쪽: 왼쪽의 하위 줄과 첫 화면이 함께 쓴다 */
  const aboutGroups: AboutGroup[] = index.groups.map((g, n): AboutGroup => ({
    id: `g${n}`, name: say(g.name), more: g.pages.some((p) => p.files),
    pages: present(g.pages.map((p): AboutEntry | null => {
      if (p.tab && shownTabs.some((x) => x.id === p.tab)) return null
      const part = about.find((x) => x.id === p.id)
      const secs = (part?.sections ?? []).filter((s) => s.key)
      const all = [
        ...secs.map((s) => ({ path: aboutPath(s.key!), group: s.card?.group })),
        ...(p.files ?? []).flatMap((f) => (f.endsWith('.md') ? (docs.has(f) ? [f] : []) : [...docs.keys()].filter((x) => under(f, x)).sort()).map((path) => ({ path, group: undefined }))),
      ]
      const mine = present(all.filter((x) => !claimed(x.path) && !movedTo(x.path)).map((x) => { const c = card(x.path); return c && { card: c, ...(x.group && { group: x.group }) } }))
      // 글이 모두 다른 탭으로 갔거나(화면 기준), 이 앱에 없는 글만 있는 쪽(내려받은 앱의 안내서)은 보이지 않는다
      if (!mine.length && (all.length > 0 || !part)) return null
      const to: Route = mine.length > 1 ? { page: 'docs', view: ABOUT_TAB, id: p.id } : mine[0]?.card.to ?? { page: 'about', part: p.id }
      return { id: p.id, name: say(p.short ?? p.name), summary: say(p.summary), docs: mine, to }
    })),
  })).filter((g) => g.pages.length > 0)

  // ---------- 명세와 목표 ----------
  const tabOfFolder = (path: string) => shownTabs.find((x) => x.folder && under(x.folder, path))
  const rowOf = (path: string, spec: SpecDoc | null, o: { title: string; updated: string | null; sources: AppDocSource[]; trusted: boolean }): SpecRow => {
    const from = o.sources[0]?.id
    return {
      key: from ? `${path}\0${o.trusted ? '' : from}` : path, path, title: o.title, short: spec?.short ?? o.title, // 상자의 요약은 글자로만 보인다: 코드 · 굵게 표시는 뗀다
      ...(spec?.summary && { summary: spec.summary.replace(/`|\*\*/g, '') }),
      area: spec?.area ?? [], state: spec?.state ?? null, design: !!spec?.design, updated: o.updated?.slice(0, 10) ?? null, goal: spec?.goal ?? null, number: spec?.number ?? null,
      spec, sources: o.sources, trusted: o.trusted, to: routeOf(path, from),
    }
  }
  const allRows = [
    ...(list?.docs ?? []).filter((d) => d.spec).map((d) => rowOf(d.path, d.spec, { title: d.title.ko, updated: d.updated, sources: [], trusted: true })),
    ...(list?.drafts ?? []).map((d) => rowOf(d.path, d.spec, d)),
  ]
  const heads = new Set(shownTabs.flatMap((x) => x.head ?? []))
  /** 폴더 탭(목표 · 명세)의 줄들. 맨 위에 펼쳐 보일 글(head)은 뺀다 */
  const rows = (tabId: string) => allRows.filter((r) => tabOfFolder(r.path)?.id === tabId && !heads.has(r.path))
  const head = (tabId: string) => { const h = shownTabs.find((x) => x.id === tabId)?.head; return h ? allRows.find((r) => r.path === h && r.trusted) : undefined }
  const goalOf = (id: string | null) => (id ? allRows.find((r) => r.trusted && r.spec?.kind === 'goal' && goalIdOf(r.path) === id) : undefined)
  const specsOf = (goal: SpecRow) => allRows.filter((r) => r.spec?.kind === 'spec' && !r.design && r.goal === goalIdOf(goal.path))

  // ---------- 탭과 자리 ----------
  // 폴더가 있으면 폴더로 정한다: 낱장으로 더한 글의 자물쇠는 그 글에 보인다.
  // 왼쪽에 제 줄이 있는 묶음(양식)은 빼고 본다: 글마다 켜고 끄는 자물쇠가 탭의 자리를 바꾸지 않는다
  const isLocked = (tab: DocTab) => {
    const dirs = groupsOf(tab).filter((g) => !g.rows).flatMap((g) => g.items.flatMap((it) => (typeof it === 'string' ? [] : [`${it.folder}/`])))
    const at = dirs.length ? dirs : [...(tab.folder ? [`${tab.folder}/`] : []), ...(tab.file ? [tab.file] : []), ...groupsOf(tab).flatMap((g) => g.items.filter((it) => typeof it === 'string'))]
    return at.length > 0 && at.every(locked)
  }
  const tabs: TabView[] = shownTabs.map((x) => ({ id: x.id, name: say(x.name), summary: say(x.summary), locked: isLocked(x) }))

  function placeOf(path: string): Place | undefined {
    const to = movedTo(path)
    if (to) return placeOf(to)
    for (const x of shownTabs) {
      if (x.file === path || (x.folder && under(x.folder, path))) return { tab: x.id }
      for (const g of groupsOf(x)) for (const it of g.items) {
        if (typeof it === 'string') { if (it === path) return { tab: x.id, ...(g.rows && { row: path }) } }
        else if (under(it.folder, path)) return { tab: x.id, name: say(it.name), to: { page: 'docs', view: x.id, id: it.id }, ...(g.rows && { row: it.id }) }
      }
    }
    for (const g of aboutGroups) for (const p of g.pages) if (p.docs.some((d) => d.card.path === path)) return { tab: ABOUT_TAB, row: p.id, ...(p.docs.length > 1 && { name: p.name, to: p.to }) }
    return places.has(path) ? { tab: ABOUT_TAB } : undefined
  }

  return {
    admin, lang, tabs, tab: (id: string) => tabs.find((x) => x.id === id), raw: (id: string) => shownTabs.find((x) => x.id === id),
    /** rows: 왼쪽에 하위 줄이 있는 묶음만 */
    groups, bundle: (tabId: string, id: string, rows?: boolean) => groups(tabId).filter((g) => !rows || g.rows).flatMap((g) => g.items).find((it): it is BundleCard => it.kind === 'bundle' && it.id === id),
    aboutGroups, aboutPage: (id: string) => aboutGroups.flatMap((g) => g.pages).find((p) => p.id === id),
    /** 초안들이 있는 곳 전부 */
    sources: (list?.drafts ?? []).flatMap((d) => d.sources), draftPaths: (list?.drafts ?? []).filter((d) => d.trusted).map((d) => d.path),
    /** 이 소개 쪽을 맡은 탭 (결정 목록 → 결정 기록). 없으면 undefined */
    pageTab: (id: string) => { const tab = index.groups.flatMap((g) => g.pages).find((p) => p.id === id)?.tab; return shownTabs.some((x) => x.id === tab) ? tab : undefined },
    /** 탭이 맡은 소개 쪽들 */
    tabPages: (tabId: string) => index.groups.flatMap((g) => g.pages).filter((p) => p.tab === tabId).flatMap((p) => { const part = about.find((x) => x.id === p.id); return part ? [{ part, name: say(p.name) }] : [] }),
    card, inFolder, rows, head, goalOf, specsOf, placeOf, routeOf, movedTo, locked,
    /** 지침 글과 짝인 소개 절의 키: 결정과 이유를 글 끝에 잇는다 */
    pairedAbout: (path: string) => [...(moved ?? [])].find(([, to]) => to === path)?.[0],
    row: (path: string, from?: string) => allRows.find((r) => r.path === path && (from ? r.sources.some((s) => s.id === from) : r.sources.length === 0)),
    /** 경로만 아는 링크(「맡은 명세」 등)로 연 글이 main에 없으면 그 초안이 있는 곳. 남이 연 PR의 초안은 고르지 않는다 */
    draftAt: (path: string): string | undefined => (docs.has(path) ? undefined : allRows.find((r) => r.path === path && r.trusted)?.sources[0]?.id),
    /** 이 영역을 적은 목표와 명세 */
    inArea: (area: string) => allRows.filter((r) => r.area.includes(area) && !heads.has(r.path)),
    /** 사용자가 그 글을 고치는 방식 (서버와 같은 core docWay). 고칠 수 없는 앱이면 undefined */
    way: (path: string, spec?: SpecDoc | null) => { const d = docs.get(path); return list?.editable ? docWay(path, { tab: docTabOf(index.tabs, path), chars: d?.chars ?? 0, spec: spec ?? d?.spec }) : undefined },
    /** 「잠금」 스위치에 보일 것. 고칠 수 없는 앱이거나 main에 없는 글이면 undefined */
    lock: (path: string): DocLockState | undefined => (list?.editable && docs.has(path) ? { ...lockOf(path, list.locks), write: lockOn(list.writes, path), later: docs.get(path)?.lockLater } : undefined),
    editable: !!list?.editable, writes: list?.writes ?? [], checks: list?.checks ?? [],
    /** 「건드릴 영역」 가운데 고위험 · 잠긴 파일 */
    risk: (path: string, from?: string) => (from ? list?.drafts.find((d) => d.path === path && d.sources.some((s) => s.id === from)) : docs.get(path))?.risk ?? [],
    /** 승인한 명세의 진행 · 판단 (main의 글만) */
    course: (path: string) => docs.get(path)?.course ?? null,
    /** 고위험 영역의 글인가 (서버 highRisk.ts가 정한다): 고치면 합치기 전 브리핑을 본다. 잠긴 글과 다르다 */
    highRisk: (path: string) => docs.get(path)?.highRisk ?? false,
    /** 내 차례: 레일 · 알림 종 · 폰과 같은 목록 (turns.ts) */
    turns: docTurns(list, chats),
    areaName: (ko: string) => { const a = aboutAreas(index).find((x) => x.name.ko === ko); return a ? a.name[lang] : ko },
    area: (ko: string) => aboutAreas(index).find((x) => x.name.ko === ko),
    areaGroups: index.areas.map((g) => ({ name: say(g.name), areas: g.areas.map((a) => ({ id: a.name.ko, name: say(a.name) })) })),
  }
}

// ---------- 거르기 · 정렬 ----------
export type SpecSort = 'turn' | 'date' | 'number' | 'agent'
export interface SpecFilter { state: SpecState | ''; area: string; query?: string }
/** 내 차례인 상태가 먼저, 완료가 끝 */
const TURN: Record<SpecState, number> = { '승인 기다림': 0, '확인 기다림': 1, '진행 중': 2, 승인함: 3, '작성 중': 4, 완료: 6 }
const turnOf = (r: SpecRow) => (r.state ? TURN[r.state] : 5)

export const matches = (r: SpecRow, f: SpecFilter) => (!f.state || r.state === f.state) && (!f.area || r.area.includes(f.area))
  && (!f.query?.trim() || r.title.toLowerCase().includes(f.query.trim().toLowerCase()))

/** agentOf: 맡은 에이전트로 정렬할 때 그 이름 (claims.tsx claimKey) */
export function sortSpecs(rows: readonly SpecRow[], sort: SpecSort, agentOf: (r: SpecRow) => string = () => ''): SpecRow[] {
  const date = (a: SpecRow, b: SpecRow) => (b.updated ?? '').localeCompare(a.updated ?? '') || (b.number ?? 0) - (a.number ?? 0) || a.key.localeCompare(b.key)
  const by: Record<SpecSort, (a: SpecRow, b: SpecRow) => number> = {
    turn: (a, b) => turnOf(a) - turnOf(b), date: () => 0, number: (a, b) => (b.number ?? 0) - (a.number ?? 0), agent: (a, b) => agentOf(a).localeCompare(agentOf(b)),
  }
  return [...rows].sort((a, b) => by[sort](a, b) || date(a, b))
}

/** 목록의 세 자리: 위의 상자들 · 끝의 완료한 글 · 따로 두는 설계 참고 */
export function splitSpecs(rows: readonly SpecRow[]) {
  return { open: rows.filter((r) => !r.design && r.state !== '완료'), done: rows.filter((r) => !r.design && r.state === '완료'), design: rows.filter((r) => r.design) }
}

// ---------- 작업 기록 ----------
export interface NoteLine { card: DocCard; title: string; date: string | null }
const DAY = /\d{4}-\d{2}-\d{2}/
/** 제목 끝 괄호 속의 날짜를 뺀다: 날짜는 오른쪽에 한 번만 보인다 */
export const dateless = (title: string) => title.replace(/\s*\(([^()]*?)[,·\s]*\d{4}-\d{2}-\d{2}\)\s*$/, (_, rest: string) => (rest.trim() ? ` (${rest.trim()})` : ''))
/** 작업 기록의 글을 달마다, 새것부터 */
export function notesByMonth(cards: readonly DocCard[]): { month: string; notes: NoteLine[] }[] {
  const lines = cards.filter((c) => base(c.path) !== 'README.md').map((card): NoteLine => ({ card, title: dateless(card.title), date: DAY.exec(base(card.path))?.[0] ?? card.updated }))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.card.path.localeCompare(b.card.path))
  const out: { month: string; notes: NoteLine[] }[] = []
  for (const l of lines) {
    const month = l.date?.slice(0, 7) ?? '', last = out[out.length - 1]
    if (last?.month === month) last.notes.push(l)
    else out.push({ month, notes: [l] })
  }
  return out
}
/** 폴더의 글이 아닌 파일 */
export const attachments = (files: readonly string[], folder: string) => files.filter((f) => under(folder, f) && !f.endsWith('.md')).sort()
