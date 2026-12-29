import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { briefShown, changedAfterApproval, firstHeading, isProtected, protectedPaths, readSpecDoc, REPORT_PARTS, specFrontMatter, specSection, SPEC_STATES, splitFront } from '@rw/core'
import type { AboutIndex } from '@rw/core/contract/aboutIndex'
import { aboutAreas } from '@rw/core/contract/aboutIndex'
import type { AppDocs, AppDraft } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { ABOUT_PARTS } from '../aboutContent'
import { ABOUT_MD, GUIDE_OF } from '../about/md'
import { aboutPlaceOf } from '../about/places'
import { guidePageOf, guideRoute, guideShown, guideSubs } from '../agentGuideNames'
import { href, parseRoute } from '../router'
import { renderObsidian } from '../ObsidianMarkdown'
import { conditionItem } from './DocView'
import { placeOfRoute } from './DocsSide'
import { CALM, COMPARED, OWN, PLAIN } from './sample.fixture'
import { aboutPath, attachments, dateless, docsModel, matches, notesByMonth, sortSpecs, splitSpecs, type DocsModel, type ItemCard, type SpecRow } from './model'
import { addPiece, addQuestion, docPieces, docText, firstLine, hasLine, linkedPath, piecesOf, putPiece, readVision, specPieces, specReport, splitDecisions, spotOf, withoutRepeats } from './text'

// 이 저장소의 실제 글로 본다 (서버 appDocs.ts와 같은 규칙으로 읽는다). 영역의 이름과 글의 수는 적지 않는다: 글을 더해도 이 시험은 그대로다
const ROOT = path.resolve(import.meta.dirname, '../../../..')
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && fs.existsSync(path.join(ROOT, f)))
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const locks = protectedPaths(read('.agents/rules/development.md'))
const isSpec = (p: string) => /^\.agents\/(goals|specs)\//.test(p) && !p.endsWith('/README.md')
/** 머리말에 적힌 제목 (말 하나나 ko): 서버 appDocs.ts headOf가 읽는 것과 같다 */
const titleIn = (text: string) => /^title:[ \t]*(?:\{ *ko: *([^,}]+).*|\n[ \t]+ko:[ \t]*(.+)|(.+))$/m.exec(splitFront(text).front)?.slice(1).find(Boolean)?.trim().replace(/^(['"])(.*)\1$/, '$2')
const list: AppDocs = {
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks, drafts: [], prs: { at: null, error: null }, todo: { mine: [], asks: [] }, ...CALM,
  docs: files.filter((f) => f.endsWith('.md') && (f === 'AGENTS.md' || /^(\.agents|docs|apps\/web\/src\/about)\//.test(f))).map((p) => {
    const text = read(p), spec = isSpec(p) ? readSpecDoc(text, { file: p, comparedText: text }) : null, { body } = specFrontMatter(text)
    return { path: p, title: { ko: spec?.title ?? titleIn(text) ?? firstHeading(body) ?? p }, summary: null, updated: null, locked: isProtected(p, locks), spec, course: null, highRisk: false, risk: [], chars: text.length }
  }),
}
const model = docsModel({ list, index: ABOUT_INDEX, about: ABOUT_PARTS, lang: 'ko', moved: GUIDE_OF })
const withDocs = (o: Partial<AppDocs>) => docsModel({ list: { ...list, ...o }, index: ABOUT_INDEX, about: ABOUT_PARTS, lang: 'ko' })
const under = (dir: string) => files.filter((f) => f.startsWith(`${dir}/`) && f.endsWith('.md'))
const name = (it: ItemCard) => (it.kind === 'doc' ? it.title : it.name)
/** 탭마다 첫 화면과 그 묶음에서 열 수 있는 글 */
const opens = (m: DocsModel) => m.tabs.flatMap(({ id }) => {
  const raw = m.raw(id)!
  return [
    ...m.groups(id).flatMap((g) => g.items).flatMap((it) => (it.kind === 'doc' ? [it.path] : it.docs.map((d) => d.path))),
    ...(raw.file ? [raw.file] : []), ...(raw.head && m.head(id) ? [raw.head] : []),
    ...(raw.folder ? (m.rows(id).length ? m.rows(id).map((r) => r.path) : m.inFolder(raw.folder).map((d) => d.path)) : []),
    ...(id === 'about' ? m.aboutGroups.flatMap((g) => g.pages).flatMap((p) => p.docs.map((d) => d.card.path)) : []),
  ]
})

describe('앱 문서의 탭과 상자 (명세 133 PR 2a)', () => {
  it('목차에 적은 글과 폴더가 저장소에 있다 (비전은 초안일 수 있다)', () => {
    const at = ABOUT_INDEX.tabs.flatMap((x) => [x.folder, x.file, ...(x.groups ?? []).flatMap((g) => g.items.map((it) => (typeof it === 'string' ? it : it.folder)))])
      .concat(ABOUT_INDEX.groups.flatMap((g) => g.pages.flatMap((p) => p.files ?? [])))
    for (const p of at) if (p) expect(files.some((f) => f === p || f.startsWith(`${p}/`)), p).toBe(true)
  })
  it('C3 · C14 모든 탭의 글이 열리고, 한 글은 한 번만 보인다', () => {
    const all = opens(model)
    expect(all.filter((p, i) => all.indexOf(p) !== i)).toEqual([])
    for (const p of all) expect(model.placeOf(p), p).toBeDefined()
    // 명세 · 목표 · 작업 기록 · 지침의 글은 하나도 빠지지 않는다
    for (const p of [...under('.agents/specs'), ...under('.agents/goals'), ...under('.agents/notes'), ...under('.agents/rules'), ...under('.agents/skills')].filter((p) => !p.endsWith('README.md'))) expect(all, p).toContain(p)
  })
  it('C2 옮긴 사용 안내는 새 자리의 글만 보이고, 옛 자리의 한 줄 글은 목록에 없다', () => {
    const all = opens(model), guides = under('docs/guides')
    expect(model.aboutPage('usage')!.docs.map((d) => d.card.path).filter((p) => p.startsWith('docs/guides/')).sort()).toEqual(guides.sort())
    for (const p of guides) { const old = p.replace('guides/', ''); expect(files, old).toContain(old); expect(all, old).not.toContain(old) }
  })
  it('C14 규칙 · 스킬과 짝인 소개 절은 지침 글 하나로만 보이고, 옛 소개 주소와 설정 주소는 그 자리로 간다', () => {
    const all = opens(model), guides = [...under('.agents/rules'), ...under('.agents/skills')].filter((p) => !p.endsWith('README.md'))
    // 머리말 source: · skill:이 기준이다. 규칙과 스킬마다 짝이 하나 있다
    expect([...ABOUT_MD].filter(([, m]) => m.source || m.skill).map(([key]) => key).sort()).toEqual([...GUIDE_OF.keys()].sort())
    // 개발 기간 규칙과 연구 규칙은 짝이 없다: 앱 소개에 보이지 않고, 한 줄 설명을 제 머리말에 가진다
    expect([...GUIDE_OF.values()].sort()).toEqual(guides.filter((p) => !/\/(?:dev-period|research-use)\.md$/.test(p)).sort())
    for (const [key, to] of GUIDE_OF) {
      const old = aboutPath(key), at = aboutPlaceOf(key)!
      expect(all, key).not.toContain(old)
      expect(all.filter((p) => p === to), key).toHaveLength(1)
      expect(model.routeOf(old), key).toEqual({ page: 'docs', view: 'doc', id: to })
      expect(placeOfRoute(model, { page: 'about', part: at.part, anchor: at.anchor }), key).toMatchObject({ tab: 'guides' })
      expect(model.pairedAbout(to)).toBe(key)
    }
    expect(parseRoute('#/settings/agents/guides')).toEqual({ page: 'docs', view: 'guides' })
    // 지침을 다루는 법은 이 탭에만 있다
    const about = model.groups('guides').flatMap((g) => g.items).flatMap((it) => (it.kind === 'doc' && it.path.startsWith('docs/about/') ? [it.path] : []))
    expect(about).toHaveLength(4)
    for (const p of about) expect(all.filter((x) => x === p), p).toHaveLength(1)
  })
  it('에이전트 지침의 화면마다 주소가 하나다', () => {
    for (const id of ['central', 'project', 'app', 'outside', 'forms', 'rules', 'skills', 'manage', 'locks']) {
      const to = guidePageOf(id)!, route = guideRoute(to)
      expect(parseRoute(href(route)), id).toEqual({ page: 'docs', view: 'guides', id })
      expect(placeOfRoute(model, route), id).toEqual({ tab: 'guides', ...((to.kind === 'env' || id === 'forms') && { row: id }) })
      if (to.kind === 'bundle') expect(model.bundle('guides', id)?.docs.length, id).toBeGreaterThan(0)
    }
    expect(guidePageOf('nowhere')).toBeUndefined()
    // 왼쪽 하위 줄을 누르면 그 줄이 켜진다
    const agents = { path: 'AGENTS.md', title: { ko: 'a', en: 'a' }, summary: null, envs: [], about: null }
    for (const s of guideSubs({ envs: [], docs: { agents, forms: [{ ...agents, path: '.agents/forms/README.md' }], rules: [], skills: [], design: null, manage: [], about: [] } })) expect(placeOfRoute(model, s.to.kind === 'doc' ? model.routeOf(s.to.path) : guideRoute(s.to))?.row).toBe(s.key)
  })
  it('양식 하나였던 옛 글과 폴더의 주소는 「양식」 화면을 열고, 양식 하나는 그 글을 연다', () => {
    for (const old of ['.agents%2Fforms.md', '.agents/forms.md', '.agents%2Fforms', '.agents%2Fforms%2F']) expect(parseRoute(`#/docs/doc/${old}`), old).toEqual({ page: 'docs', view: 'guides', id: 'forms' })
    for (const p of under('.agents/forms')) {
      expect(parseRoute(href(model.routeOf(p)!)), p).toEqual({ page: 'docs', view: 'doc', id: p })
      expect(placeOfRoute(model, model.routeOf(p)!), p).toMatchObject({ tab: 'guides', row: 'forms' })
    }
  })
  it('C3 관리자 앱이 아니면 앱 소개와, 앱을 쓰는 대화의 지침만 보인다 (12/28)', () => {
    const m = docsModel({ list: { ...list, source: 'bundle', admin: false, locks: null, docs: [] }, index: ABOUT_INDEX, about: ABOUT_PARTS, lang: 'ko', moved: GUIDE_OF })
    expect(m.tabs.map((x) => [x.id, x.locked])).toEqual([['guides', false], ['about', false]])
    expect(m.groups('guides')).toEqual([])
    for (const id of ['central', 'project', 'app', 'outside', 'forms', 'rules', 'skills', 'manage', 'locks']) expect(guideShown(guidePageOf(id)!, false), id).toBe(id === 'central' || id === 'project')
    // 그때는 다른 탭이 맡던 소개의 글도 앱 소개에 남는다
    const shown = m.aboutGroups.flatMap((g) => g.pages).flatMap((p) => p.docs.map((d) => d.card.path))
    const lead = new Set(m.tabPages('about').map((x) => x.part.id))
    for (const part of ABOUT_PARTS) if (!lead.has(part.id)) for (const s of part.sections ?? []) if (s.key) expect(shown).toContain(aboutPath(s.key))
  })
  it('C28 왼쪽의 하위 줄은 첫 화면의 상자이고 이름과 차례가 같다', () => {
    for (const { id } of model.tabs) {
      const groups = model.groups(id), rows = groups.filter((g) => g.rows).flatMap((g) => g.items)
      expect(groups.flatMap((g) => g.items).filter((it) => rows.includes(it)).map(name)).toEqual(rows.map(name))
    }
    expect(model.groups('guides').filter((g) => g.rows).flatMap((g) => g.items).length).toBeGreaterThan(0)
    // 앱 소개는 왼쪽과 첫 화면이 같은 aboutGroups를 그린다: 이름이 빈 것과 겹친 것이 없다
    const pages = model.aboutGroups.flatMap((g) => g.pages.map((p) => p.name))
    expect(new Set(pages).size).toBe(pages.length)
  })
  it('C20 상자의 제목은 글의 제목이고, 파일 이름은 지침과 기준에만 보인다', () => {
    const cards = model.tabs.flatMap(({ id }) => model.groups(id).flatMap((g) => g.items).flatMap((it) => (it.kind === 'doc' ? [it] : it.docs)))
    for (const c of cards) {
      expect(c.title.trim(), c.path).not.toBe('')
      expect(c.fileName, c.path).not.toBe(c.title)
    }
    for (const c of [...model.inFolder('.agents/specs'), ...model.inFolder('.agents/notes'), ...model.aboutGroups.flatMap((g) => g.pages.flatMap((p) => p.docs.map((d) => d.card)))]) expect(c.fileName, c.path).toBeUndefined()
    const doc = list.docs.find((d) => d.path.startsWith('.agents/notes/'))!
    expect(withDocs({ docs: list.docs.map((d) => (d === doc ? { ...d, title: { ko: '바꾼 제목' } } : d)) }).card(doc.path)?.title).toBe('바꾼 제목')
  })
  it('C20 모든 탭에서 상자의 제목이 그 글의 제목이다', () => {
    // 글의 제목은 글에서만 읽는다: 소개의 글은 그 글의 머리말, 나머지는 서버가 글에서 읽어 준 제목 (목차에 제목을 적은 글은 그 목차)
    const titleOf = (p: string) => ABOUT_INDEX.docs?.[p]?.title?.ko ?? list.docs.find((d) => d.path === p)?.title.ko
    const boxes = model.tabs.flatMap(({ id }) => [
      ...model.groups(id).flatMap((g) => g.items).flatMap((it) => (it.kind === 'doc' ? [it] : it.docs)), ...model.rows(id),
      ...(id === 'about' ? model.aboutGroups.flatMap((g) => g.pages.flatMap((p) => p.docs.map((d) => d.card))) : []),
      ...(model.raw(id)?.folder ? model.inFolder(model.raw(id)!.folder!) : []),
    ])
    for (const b of boxes) expect(b.title, b.path).toBe(titleOf(b.path))
    expect(new Set(boxes.map((b) => b.path)).size).toBeGreaterThan(200)
  })
  it('C20 화면 코드에 글의 제목을 따로 적은 곳이 없다', () => {
    // 에이전트 지침 화면의 파일은 AgentEnvironments.test.tsx가 본다.
    // 한 낱말 제목(양식 「명세」)과 소개의 기능 글(「라이브러리 관리」), 할 일 파일은 화면이나 갈래의 이름과 같은 말이라 글의 이름을 적은 것인지 가릴 수 없다
    const named = (p: string, ko: string) => ko.includes(' ') && p !== '.agents/todo.md' && !p.startsWith('docs/about/')
    const code = files.filter((f) => /^apps\/web\/src\/(appdocs\/[^/]+|AboutPage)\.tsx?$/.test(f) && !/\.(test|fixture)\./.test(f)).map((f) => [f, read(f)] as const)
    expect(code.length).toBeGreaterThan(10)
    const written = list.docs.filter((d) => named(d.path, d.title.ko)).flatMap(({ path: p, title: { ko } }) => code.filter(([, c]) => [`'${ko}'`, `"${ko}"`, `\`${ko}\``, `>${ko}<`].some((x) => c.includes(x))).map(([f]) => `${f}: ${ko} (${p})`))
    expect(written).toEqual([])
  })
  it('C21 묶음의 수는 그 폴더의 글 수다', () => {
    let n = 0
    for (const tab of ABOUT_INDEX.tabs) for (const g of tab.groups ?? []) for (const it of g.items) {
      if (typeof it === 'string') continue
      expect(model.bundle(tab.id, it.id)?.docs.length, it.id).toBe(under(it.folder).length)
      n++
    }
    expect(n).toBeGreaterThan(0)
  })
  it('C21 영역마다 모인 글이 필터로 고른 글과 같고, 글마다 셋까지다', () => {
    const rows = [...model.rows('goals'), ...model.rows('specs')], keys = (x: SpecRow[]) => x.map((r) => r.key).sort()
    for (const a of aboutAreas(ABOUT_INDEX)) expect(keys(model.inArea(a.name.ko))).toEqual(keys(rows.filter((r) => matches(r, { state: '', area: a.name.ko }))))
    for (const r of model.rows('specs')) expect(r.area.length >= 1 && r.area.length <= 3, r.path).toBe(true)
  })
  it('C17 자물쇠는 잠긴 글 목록과 같고, 목록이 바뀌면 묶음도 바뀐다', () => {
    for (const f of files) expect(model.locked(f), f).toBe(isProtected(f, locks))
    // 지침에 관한 글 넷도 목록에 있다 (PR 5)
    for (const f of ['agents/agent-guides', 'agents/central-rules', 'rules/registry', 'rules/review']) expect(model.locked(`docs/about/${f}.md`), f).toBe(true)
    expect(model.tabs.filter((x) => x.locked).map((x) => x.id)).toEqual(['goals', 'decisions', 'guides'])
    expect(withDocs({ locks: [] }).tabs.some((x) => x.locked)).toBe(false)
    // 목록을 읽지 못하면 모두 잠긴 것으로 보인다
    expect(withDocs({ locks: null }).tabs.filter((x) => !x.locked).map((x) => x.id)).toEqual(['home', 'status', 'history', 'about'])
  })
  it('C19 작업 기록의 글과 딸린 파일을 더하면 폴더의 파일과 같다', () => {
    const notes = notesByMonth(model.inFolder('.agents/notes')).flatMap((m) => m.notes.map((l) => l.card.path)), rest = attachments(files, '.agents/notes')
    expect([...notes, ...rest].sort()).toEqual(files.filter((f) => f.startsWith('.agents/notes/') && f !== '.agents/notes/README.md').sort())
  })
  it('C46 승인한 명세는 모두 상태가 있고, 끝나지 않은 것은 완료 조건을 셀 수 있다', () => {
    for (const r of model.rows('specs')) {
      if (r.design) continue
      expect(SPEC_STATES, r.path).toContain(r.state)
      if (r.spec?.approved && r.state !== '완료') expect(r.spec.conditions.countable, r.path).toBe(true)
      expect(r.summary ?? '', r.path).not.toMatch(/`|\*\*/)
    }
  })
  it('예전 소개 주소와 새 주소가 왼쪽의 줄을 켠다', () => {
    for (const g of model.aboutGroups) for (const p of g.pages) for (const d of p.docs) expect(placeOfRoute(model, d.card.to)).toMatchObject({ tab: 'about', row: p.id })
    expect(placeOfRoute(model, { page: 'about', part: 'decisions' })).toEqual({ tab: 'decisions' })
    expect(placeOfRoute(model, { page: 'about', part: 'intro' })?.tab).toBe('about')
    expect(placeOfRoute(model, { page: 'docs' })).toEqual({ tab: 'home' })
    for (const [view, tab] of [['status', 'status'], ['todo', 'status'], ['ask', 'home']] as const) expect(placeOfRoute(model, { page: 'docs', view, id: 'x' })?.tab).toBe(tab)
  })
})

// ---------- 지어낸 글로 ----------
const doc = (o: { n: number; area?: string; status?: string; ok?: boolean; conds?: string; goal?: string }) => `---\narea: [${o.area ?? '가'}]\n${o.status ? `status: ${o.status}\n` : ''}${o.goal ? `goal: ${o.goal}\n` : ''}---\n# ${o.n} 예제 ${o.n}\n\n${o.status ? OWN : ''}**완료 조건.**\n${o.conds ?? '- [ ] C1. 하나 (시험)'}\n\n**승인.** ${o.ok ? '2026-12-01, 사용자' : ''}\n${o.status ? COMPARED : ''}`
const INDEX: AboutIndex = { ...ABOUT_INDEX, areas: [{ name: { ko: '갈래', en: 'G' }, areas: ['가', '나', '다'].map((ko) => ({ name: { ko, en: `${ko}-en` }, summary: { ko, en: ko } })) }] }
const made = (texts: Record<string, string>, drafts: AppDraft[] = []) => docsModel({
  index: INDEX, about: ABOUT_PARTS, lang: 'ko',
  list: { ...list, drafts, docs: Object.entries(texts).map(([p, t]) => ({ path: p, title: { ko: firstHeading(specFrontMatter(t).body) ?? p }, summary: null, updated: '2026-12-01', locked: false, spec: isSpec(p) ? readSpecDoc(t, { file: p, comparedText: t }) : null, ...PLAIN })) },
})
const S = (n: number) => `.agents/specs/${n}-x.md`

describe('명세와 목표의 목록', () => {
  it('C14 명세를 더해도 왼쪽 줄은 그대로고, 필터와 정렬은 글을 잃거나 겹치지 않는다', () => {
    const one = made({ [S(1)]: doc({ n: 1 }) }), many = made(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [S(i + 1), doc({ n: i + 1, area: i % 2 ? '가, 나' : '다', ok: i % 3 === 0, status: i % 5 ? undefined : '승인 기다림' })])))
    expect(many.tabs).toEqual(one.tabs)
    const rows = many.rows('specs')
    expect(rows).toHaveLength(30)
    for (const sort of ['turn', 'date', 'number', 'agent'] as const) expect(sortSpecs(rows, sort).map((r) => r.key).sort()).toEqual(rows.map((r) => r.key).sort())
    const { open, done, design } = splitSpecs(rows)
    expect(open.length + done.length + design.length).toBe(30)
    expect(SPEC_STATES.reduce((n, state) => n + rows.filter((r) => matches(r, { state, area: '' })).length, 0)).toBe(30)
    expect(sortSpecs(rows, 'turn')[0]?.state).toBe('승인 기다림')
    // 영역 하나라도 맞으면 나오고, 영역마다의 수는 겹쳐 셀 수 있다
    expect(matches(many.rows('specs').find((r) => r.area.length === 2)!, { state: '', area: '나' })).toBe(true)
  })
  it('C4 초안도 목록과 「승인할 글」에 나오고, C41 다른 계정의 PR은 제목만 보이고 세지 않는다', () => {
    const draft = (n: number, trusted: boolean): AppDraft => ({ path: S(n), title: trusted ? `${n} 초안` : 'PR 제목', trusted, updated: null, spec: trusted ? readSpecDoc(doc({ n, status: '승인 기다림' }), { file: S(n), comparedText: doc({ n, status: '승인 기다림' }) }) : null, risk: [], sources: [{ id: `pr:${n}`, kind: 'pr', name: 'b', pr: n, url: null }] })
    const m = made({ [S(1)]: doc({ n: 1, ok: true }) }, [draft(2, true), draft(3, false)])
    expect(m.rows('specs').map((r) => r.path).sort()).toEqual([S(1), S(2), S(3)])
    expect(m.turns.map((x) => [x.kind, x.path])).toEqual([['approve', S(2)]])
    expect(m.rows('specs').find((r) => !r.trusted)).toMatchObject({ title: 'PR 제목', spec: null, state: null, area: [] })
    expect(m.rows('specs').find((r) => r.path === S(2))?.to).toEqual({ page: 'docs', view: 'doc', id: S(2), from: 'pr:2' })
  })
  it('목표의 딸린 명세는 상위 목표에 적은 것이다', () => {
    const m = made({ '.agents/goals/2026-12-01-g.md': doc({ n: 0 }), [S(1)]: doc({ n: 1, goal: '2026-12-01-g' }), [S(2)]: doc({ n: 2 }) })
    expect(m.specsOf(m.rows('goals')[0]!).map((r) => r.path)).toEqual([S(1)])
    expect(m.goalOf('2026-12-01-g')?.path).toBe('.agents/goals/2026-12-01-g.md')
  })
  it('C22 막대는 근거와 확인이 있는 조건만 세고, 확인이 남으면 완료가 아니다', () => {
    const conds = '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음\n- [x] C2. 둘 (시험)\n- [x] C3. 셋 (사용자 확인)\n  - 근거: #8'
    const r = made({ [S(1)]: doc({ n: 1, ok: true, conds }) }).rows('specs')[0]!
    expect(r.spec?.conditions).toMatchObject({ done: 1, total: 3 })
    expect(r.state).not.toBe('완료')
  })
})

describe('글 한 장', () => {
  it('제목을 한 번만 보이고, 정보와 겹치는 줄만 뺀다', () => {
    const { body, heading } = docText('---\narea: [가]\n---\n<!-- 숨은 말 -->\n# 제목\n\n상위 목표: [가](../goals/a.md)\n상태: 초안. 승인 전.\n상태: 아직 쓰는 중이고 넷째 절이 비었다.\n\n```md\n# 코드 속\n상태: 초안.\n```')
    expect(heading).toBe('제목')
    const text = withoutRepeats(body)
    expect(text).not.toContain('상위 목표')
    expect(text).toContain('상태: 아직 쓰는 중')
    expect(text).toContain('# 코드 속\n상태: 초안.')
    expect(body).not.toContain('숨은 말')
  })
  it('숨은 주석 속의 제목에서 칸을 나누지 않고, 두 주석 사이의 글과 코드 상자 속의 주석은 남긴다', () => {
    const t = (v: string) => `## 1. 목표\n\n가\n\n## 3. 변경\n\n앞\n\n${v}\n\n뒤\n\n## 5. 위험\n\n없음`
    for (const v of ['<!--\n## 11. 참고\n-->', '<!--\n## 11. 참고\n--> 끝']) {
      const parts = specReport(docText(t(v)).body).parts
      expect(parts[2]!.text, v).toContain('뒤')
      expect(parts[10]!.text, v).toBeNull()
      expect(specPieces(t(v)).map((p) => p.n), v).toEqual([1, 3, 5])
    }
    expect(docText(t('<!-- 가 --> 보이는 글\n\n<!-- 나 -->')).body).toContain('보이는 글')
    expect(docText(t('```\n<!-- 예 -->\n```')).body).toContain('<!-- 예 -->')
  })
  it('명세를 열두 칸으로: 옛 이름은 새 자리로, 정한 이름이 아닌 칸은 「참고」로', () => {
    const at = (r: ReturnType<typeof specReport>) => Object.fromEntries(r.parts.map((p) => [p.name, p.text]))
    const old = specReport('앞 글\n\n**내가 읽을 것.**\n- **변경.** 하나\n  - 딸린 것\n- **정할 것.** 없음.\n- **위험.** 둘\n- **확인할 것.** 셋\n\n**목표.** 넷\n\n**배경.** 까닭\n\n**바꿀 것.**\n- PR 1: 가\n\n**견준 방식.** 표\n\n**완료 조건 (12/24).**\n- C1. 된다 (시험)\n\n```\n**목표.** 코드 속\n```\n\n**승인.** 승인 전.\n견줌: x')
    expect(old.parts.map((p) => p.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(at(old)).toMatchObject({ 목표: '넷', 배경: '까닭', 변경: '하나\n\n- 딸린 것', '정할 것': '없음.', 위험: '둘', '확인할 것': '셋', '작업 계획': '- PR 1: 가', '하지 않을 것': null, 참고: '앞 글\n\n### 견준 방식\n\n표', 승인: '승인 전.\n견줌: x' })
    expect(at(old)['완료 조건']).toContain('(12/24)')
    expect(at(old)['완료 조건'], '코드 속의 이름은 칸이 아니다').toContain('**목표.** 코드 속')
    expect(old.extra).toEqual(['견준 방식'])
    // 「내가 읽을 것」이 없는 옛 명세: 바꿀 것이 변경이고 배경은 비어 있다
    expect(at(specReport('**목표.** 가\n\n## 바꿀 것\n나\n\n**굵은 말.** 다\n\n**하지 않을 것.** 라'))).toMatchObject({ 목표: '가', 배경: null, 변경: '나\n\n**굵은 말.** 다', '작업 계획': null, '하지 않을 것': '라' })
    // 새 양식은 ##에서만 나눈다
    const now = specReport('## 1. 목표\n가\n\n## 2. 배경\n나\n\n## 3. 변경\n**목표.** 굵은 글\n\n## 7. 작업 계획\n- PR 1: 다\n\n## 11. 참고\n### 견준 방식\n라')
    expect(at(now)).toMatchObject({ 목표: '가', 배경: '나', 변경: '**목표.** 굵은 글', '작업 계획': '- PR 1: 다', 참고: '### 견준 방식\n라' })
  })
  it('새 양식의 「내가 읽을 것」은 「참고」로 가고, 1–6번 칸은 승인 판정이 보는 글과 같다', () => {
    const own = '- **변경.** 숨긴 변경\n- **정할 것.** 없음.\n- **위험.** 숨긴 위험\n- **확인할 것.** 숨긴 그림'
    const brief = ['목표', '배경', '변경', '정할 것', '위험', '확인할 것'], fresh = `# 200 보기\n\n${REPORT_PARTS.map((n, i) => `## ${i + 1}. ${n}\n\n${n}의 글 하나.\n\n- ${n}의 글 둘.`).join('\n\n')}`
    const at = (t: string) => { const r = specReport(docText(t).body); return { ...Object.fromEntries(r.parts.map((p) => [p.name, p.text ?? ''])), extra: r.extra } as Record<string, string> & { extra: string[] } }
    const put = (t: string, more: string) => t.replace('\n\n## 12. 승인', `\n\n${more}\n\n## 12. 승인`)
    // 제목이면 참고의 작은 제목으로, 굵은 글씨면 참고의 글 그대로
    const headed = put(fresh, `## 내가 읽을 것\n\n${own}`), bold = put(fresh, `**내가 읽을 것.**\n${own}`)
    expect(at(headed).extra).toEqual(['내가 읽을 것'])
    expect(at(headed)['참고']).toContain(`### 내가 읽을 것\n\n${own}`)
    expect(at(bold)['참고']).toContain(`**내가 읽을 것.**\n${own}`)
    // 같은 칸을 두 번 적어도 화면과 승인 판정(core)이 같은 글을 본다
    const twice = put(fresh, '## 5. 위험\n\n더한 위험')
    for (const t of [fresh, headed, bold, twice, read('.agents/specs/146-spec-report-form.md')]) for (const n of brief) expect(at(t)[n], n).toBe(specSection(specFrontMatter(t).body, n))
    expect(at(twice)['위험']).toContain('더한 위험')
    for (const t of [fresh, headed, bold]) {
      for (const n of brief) { const next = t.replace(`${n}의 글 하나.`, '바뀐 글.'); expect(at(next)[n], n).toContain('바뀐 글.'); expect(changedAfterApproval(t, next), n).toEqual([n === '목표' ? '목표' : '승인할 내용']) }
      expect(changedAfterApproval(t, t.replace('참고의 글 하나.', '바뀐 글.'))).toEqual([])
    }
    // 옛 양식은 전과 같이 네 칸으로 나눈다
    for (const head of ['**내가 읽을 것.**', '## 내가 읽을 것']) expect(at(`${head}\n${own}\n\n**목표.** 가`)).toMatchObject({ 목표: '가', 변경: '숨긴 변경', '정할 것': '없음.', 위험: '숨긴 위험', '확인할 것': '숨긴 그림', 참고: '', extra: [] })
  })
  it('실제 명세는 칸으로 나눠도 낱말을 잃지 않고, 옛 양식의 넷은 앞의 여섯 칸에 있다', () => {
    const words = (s: string) => s.replace(/[*#`.()\s-]+/g, ' ').split(' ').filter(Boolean).sort()
    // 자리가 말해 주는 칸 이름과 번호만 빠질 수 있다
    const names = new Set(words(`${REPORT_PARTS.join(' ')} 바꿀 것 내가 에이전트가 읽을`))
    for (const p of under('.agents/specs')) {
      const { body } = docText(read(p)), r = specReport(body), left = new Map<string, number>()
      for (const w of words(r.parts.map((x) => x.text ?? '').join('\n'))) left.set(w, (left.get(w) ?? 0) + 1)
      const lost = words(body).filter((w) => { const n = left.get(w) ?? 0; left.set(w, n - 1); return n <= 0 })
      expect(lost.filter((w) => !names.has(w) && !/^\d+$/.test(w)), p).toEqual([])
      if (/^(?:\*\*|## )내가 읽을 것/m.test(body)) expect(r.parts.slice(2, 6).every((x) => x.text), p).toBe(true)
    }
  })
  it('칸마다 고치기: 실제 명세의 어느 칸을 고쳐도 읽는 화면의 그 칸만 바뀌고, 그대로 두면 파일이 그대로다', () => {
    const at = (body: string) => specReport(docText(body).body).parts.map((p) => p.text ?? '')
    for (const p of under('.agents/specs')) {
      const { body } = splitFront(read(p)), pieces = specPieces(body), before = at(body)
      expect([...new Set(pieces.filter((x) => x.text.trim()).map((x) => x.n))], p).toEqual(before.flatMap((x, i) => (x ? [i + 1] : [])))
      for (const x of pieces) {
        expect(putPiece(body, x, x.text), p).toBe(body)
        const after = at(putPiece(body, x, `${x.text}\n\n더한 글 하나`))
        expect(after.flatMap((t, i) => (t === before[i] ? [] : [i + 1])), `${p} ${x.n}`).toEqual([x.n])
        expect(after[x.n - 1]).toContain('더한 글 하나')
      }
      // 적혀 있지 않던 칸은 제 이름으로 생기고 다른 칸은 그대로다
      before.forEach((x, i) => { if (!x && i !== 2 && i !== 6) expect(at(addPiece(body, i + 1, '새 글\n- 줄')).flatMap((t, k) => (t === before[k] ? [] : [k + 1])), `${p} +${i + 1}`).toEqual([i + 1]) })
    }
  })
  it('명세가 아닌 글은 제목마다 나누고, 고친 절만 바뀐다: 실제 글 모두', () => {
    for (const p of [...under('.agents/rules'), ...under('.agents/goals'), '.agents/decisions.md', 'AGENTS.md']) {
      const { body } = splitFront(read(p)), pieces = docPieces(body)
      expect(pieces.map((x) => x.text).join('').replace(/\s/g, ''), p).toBe(body.replace(/\s/g, ''))
      for (const x of pieces) { expect(putPiece(body, x, x.text), p).toBe(body); expect(putPiece(body, x, `${x.text}\n더한 줄`).split('\n').length, p).toBe(body.split('\n').length + 1) }
    }
  })
  it('고른 줄이 든 절을 연다: 같은 줄이 여러 절에 있으면 앞의 제목으로, 같은 이름의 제목은 몇째인지로 가른다', () => {
    const body = '# 글\n\n앞.\n\n## 가\n\n- **같은** 줄\n\n## 나\n\n- 같은 줄\n\n```\n## 울타리\n```\n\n## 가\n\n끝.\n', open = (line: string, text?: string, nth = 0) => piecesOf(body, 0)[spotOf(body, 0, line, text ? { text, nth } : undefined).i]!.text
    expect(open('같은 줄', '나')).toMatch(/^## 나[^]*울타리/)
    expect(open('같은 줄', '가')).toBe('## 가\n\n- **같은** 줄')
    expect(open('끝.', '가', 1)).toBe('## 가\n\n끝.')
    expect(open('같은 줄')).toBe('## 가\n\n- **같은** 줄')
    expect(open('없는 줄')).toBe('# 글\n\n앞.')
    expect([hasLine(body, '같은 줄'), hasLine(body, '없는 줄'), hasLine(body, ' ')]).toEqual([true, false, false])
  })
  it('빈 물음 더하기: 「없음.」은 바꾸고, 있던 물음 뒤에는 다음 번호로 붙는다', () => {
    const first = addQuestion('없음.')
    expect(first.text.split('\n')).toEqual(['- Q1. ', '  - 배경: ', '  - 선택:  — ', '  - 선택:  — '])
    expect(first.text.slice(0, first.at)).toBe('- Q1. ')
    expect(addQuestion('', '- Q1. 무엇?').text).toMatch(/^- Q2\. /)
    expect(addQuestion('- Q3. 무엇?\n  - 배경: 가\n').text).toMatch(/^- Q3\. 무엇\?\n {2}- 배경: 가\n- Q4\. \n/)
  })
  it('승인할 내용의 줄 수는 앱이 승인할 때 세는 것과 같다: 스무 줄까지고, 물음 아래의 줄은 세지 않는다', () => {
    const form = (n: number) => `# 1 명세\n\n${['목표', '배경', '변경', '정할 것', '위험', '확인할 것'].map((x, i) => `## ${i + 1}. ${x}\n\n${x === '변경' ? Array.from({ length: n }, (_, k) => `- 줄 ${k}`).join('\n') : x === '정할 것' ? '- Q1. 무엇?\n  - 배경: 가\n  - 선택: 나 — 다' : '가.'}\n`).join('\n')}\n## 8. 완료 조건\n\n- C1. 하나\n`
    for (const [n, long] of [[15, false], [16, true]] as const) {
      expect(briefShown(form(n))).toEqual({ empty: [], lines: n + 5 })
      expect(readSpecDoc(form(n), { file: '.agents/specs/1-x.md' }).gaps.includes('long')).toBe(long)
    }
    expect(briefShown('# 1\n\n**내가 읽을 것.**\n- **변경.** 가\n')).toBeNull()
  })
  it('칸마다 고치기: 이름과 들여쓰기는 앱이 붙이고, 바뀌지 않은 줄은 그대로 둔다', () => {
    const old = '# 제목\n\n**내가 읽을 것.**\n- **변경.** 하나\n  - 딸린 것\n- **위험.** 둘\n\n**목표.** 넷\n\n**승인.** 승인 전.\n', of = (body: string, n: number) => specPieces(body).find((p) => p.n === n)!
    expect(of(old, 3).text).toBe('하나\n- 딸린 것')
    expect(putPiece(old, of(old, 3), '앞줄\n하나\n- 딸린 것\n- 또')).toBe(old.replace('- **변경.** 하나\n  - 딸린 것', '- **변경.** 앞줄\n  하나\n  - 딸린 것\n  - 또'))
    expect(putPiece(old, of(old, 3), '- 딸린 것')).toBe(old.replace('- **변경.** 하나\n  - 딸린 것', '- **변경.** - 딸린 것'))
    expect(addPiece(old, 4, '물음')).toBe(old.replace('- **위험.**', '- **정할 것.** 물음\n- **위험.**'))
    expect(addPiece(old, 6, '볼 것')).toBe(old.replace('둘\n', '둘\n- **확인할 것.** 볼 것\n'))
    expect(addPiece(old, 2, '까닭')).toBe(old.replace('**승인.**', '**배경.** 까닭\n\n**승인.**'))
    const now = '## 1. 목표\n가\n\n## 3. 변경\n\n## 12. 승인\n승인 전.\n'
    expect(putPiece(now, of(now, 3), '나')).toBe(now.replace('## 3. 변경\n', '## 3. 변경\n\n나\n'))
    expect(addPiece(now, 2, '까닭')).toBe(now.replace('## 3.', '## 2. 배경\n\n까닭\n\n## 3.'))
  })
  it('접힌 줄에는 표시를 뗀 첫 줄이 보인다', () => {
    expect(firstLine('### 제목\n\n- [x] **가.** [나](a.md)와 `다`\n- 라')).toBe('가. 나와 다')
    expect(firstLine('| 표 |')).toBe('')
  })
  it('결정 기록은 결정이 먼저이고 적는 법은 따로다', () => {
    const { how, decisions } = splitDecisions(docText(read('.agents/decisions.md')).body)
    expect(decisions).toContain('**D1.**')
    expect(how).not.toContain('**D1.**')
  })
  it('비전의 글 · 승인 전의 생각 · 공통 목적 · 사용자의 말', () => {
    const v = readVision('**비전.** 한 줄.\n- 사용자의 말(1/2): 「가」\n\n**비전에 더할 것 (승인 전).**\n1. **나.** 다\n   - 사용자의 말: 「라」\n\n**공통 목적.**\n1. **마.** 바\n')
    expect(v).toMatchObject({ text: '한 줄.', ideas: [{ title: '나', text: '다' }], aims: [{ title: '마', text: '바' }] })
    expect(v.quotes).toHaveLength(1)
    expect(v.ideas[0]?.quotes).toHaveLength(1)
    expect(v.ideas[0]?.line).toMatch(/^1\. \*\*나\.?\*\* 다/)
  })
  it('글 사이의 링크는 저장소 경로로, 바깥 주소는 그대로', () => {
    expect(linkedPath('.agents/specs/1-x.md', '../goals/a.md#b')).toBe('.agents/goals/a.md')
    expect(linkedPath('AGENTS.md', '.agents/rules/working.md')).toBe('.agents/rules/working.md')
    for (const x of ['https://a.b/c', '#c', 'mailto:a@b.c', '../../../x']) expect(linkedPath('.agents/a.md', x)).toBeNull()
    expect(renderObsidian('[가](b.md)', { href: () => '#/docs/doc/b' })).toContain('href="#/docs/doc/b"')
  })
  it('C19 AGENTS.md는 링크가 아니고 https://와 메일 주소는 링크다', () => {
    expect(renderObsidian('AGENTS.md를 읽는다')).not.toContain('<a')
    expect(renderObsidian('https://example.com 을 본다')).toContain('href="https://example.com"')
    expect(renderObsidian('someone@example.com')).toContain('href="mailto:someone@example.com"')
  })
  it('조건 줄에 점을 달고, 근거가 없으면 그렇다고 적는다', () => {
    const text = '**완료 조건.**\n- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음\n- [ ] C2. <b>둘</b> (시험)\n\n**승인.** 2026-12-01, 사용자'
    const html = renderObsidian(text, { item: conditionItem(readSpecDoc(text, { file: S(1) })) })
    expect(html).toContain('g solved')
    expect(html.match(/아직 근거 없음/g)).toHaveLength(1)
    expect(html).not.toContain('[x]')
    expect(html).not.toContain('<b>둘')
  })
  it('기록의 제목에서 끝의 날짜만 뺀다', () => {
    expect(dateless('가나 (2026-12-12)')).toBe('가나')
    expect(dateless('가나 (명세 43, 2026-12-10)')).toBe('가나 (명세 43)')
    expect(dateless('가나 (다)')).toBe('가나 (다)')
  })
})
