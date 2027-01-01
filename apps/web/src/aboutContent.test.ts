import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { aboutCardProblems, aboutDecisionParts, aboutGlobMatch, parseAboutMd } from '@rw/core'
import { aboutIndexPages, aboutIndexProblems } from '@rw/core/contract/aboutIndex'
import { checkRecord } from './aboutChecks'
import { ABOUT_MD, mdSection } from './about/md'
import { ABOUT_INDEX, aboutPagesOf } from './about/pages'
import { aboutPlaceOf } from './about/places'
import v1Anchors from './about/v1-anchors.json'
import { ABOUT_PARTS_EN, ABOUT_PARTS_KO, COLOR_ROWS_EN, COLOR_ROWS_KO, SYMBOL_GROUPS_EN, SYMBOL_GROUPS_KO, type AboutPart, aboutRoute, withPrFragments } from './aboutContent'

// 소개 글은 절 파일마다 두 언어(ko · en)가 함께 있다. 영어 쪽 data-ui는 같은 자리의 한국어 제목을 쓰므로(withUi) 모양이 같아야 한다
const shape = (parts: AboutPart[]) => parts.map((p) => ({
  id: p.id,
  open: p.open?.map((o) => o.to),
  left: p.left?.length ?? 0,
  sections: (p.sections ?? []).map((s) => ({ id: s.id, figure: !!s.figure, items: s.items.length, ask: !!s.ask, keep: s.keep?.length ?? 0, decisions: s.decisions?.length ?? 0, summary: !!s.summary })),
}))
const icons = Object.fromEntries(['pencil', 'trash', 'play', 'download', 'comment', 'approve', 'memo', 'feedback', 'panelLeft', 'more', 'reopen', 'search'].map((k) => [k, k])) as Parameters<typeof SYMBOL_GROUPS_KO>[0]['icons']

describe('소개 두 언어', () => {
  it('쪽 · 절 · 항목 · 물음이 같은 자리에 있다', () => {
    expect(shape(ABOUT_PARTS_EN)).toEqual(shape(ABOUT_PARTS_KO))
  })
  it('색 표와 기호 표의 줄이 같다', () => {
    expect(COLOR_ROWS_EN.map((r) => [r.status, r.token])).toEqual(COLOR_ROWS_KO.map((r) => [r.status, r.token]))
    const rows = (g: ReturnType<typeof SYMBOL_GROUPS_KO>) => g.map((x) => x.rows.length)
    expect(rows(SYMBOL_GROUPS_EN({ icons, logo: null }))).toEqual(rows(SYMBOL_GROUPS_KO({ icons, logo: null })))
  })
})

describe('소개와 업데이트 1대1', () => {
  // V2(12/7)에서 이력을 비웠다: 절의 prs와 조각이 있으면 그 PR이 고친 절을 찾고, 없는 번호는 빈 목록
  it('업데이트(PR)가 고친 절을 찾는다', async () => {
    const { ABOUT_PARTS, aboutChangesOf } = await import('./aboutContent')
    const { sectionAnchor } = await import('./about/places')
    const hit = ABOUT_PARTS.flatMap((p) => (p.sections ?? []).map((s, i) => ({ p, s, i }))).find((x) => x.s.prs?.length)
    if (hit) expect(aboutChangesOf(hit.s.prs![0]!)).toContainEqual({ part: hit.p.id, anchor: sectionAnchor(hit.s, hit.i), label: `${hit.p.title} › ${hit.s.title}` })
    expect(aboutChangesOf(1)).toEqual([])
  })
})

describe('PR 번호 조각 about/prs/<번호>.json (11/20)', () => {
  const sec = { title: '흐름', id: 'flow', prs: [90, 12], items: [] }
  const other = { title: '편집', items: [] }
  const parts = [{ id: 'project', title: '과제', sub: '', sections: [sec, other] }] as AboutPart[]
  const files = { './about/project/flow.tsx': { ko: sec }, './about/project/edits.tsx': { ko: other } }
  it('조각의 번호를 그 절의 prs에 합친다 (차례대로, 겹치면 하나)', () => {
    const out = withPrFragments(parts, files, { './about/prs/95.json': ['project/flow'], './about/prs/90.json': ['project/flow'] })
    expect(out[0]!.sections![0]!.prs).toEqual([12, 90, 95])
    expect(out[0]!.sections![1]!.prs).toBeUndefined()
  })
  it('옛 절 키(was)를 가리키는 조각도 그 절에 붙는다', () => {
    const merged = { title: '용어', file: 'project/terms', was: ['project/old'], items: [] }
    const out = withPrFragments([{ id: 'project', title: '과제', sub: '', sections: [merged] }], {}, { './about/prs/7.json': ['project/old'], './about/prs/8.json': ['project/terms'] })
    expect(out[0]!.sections![0]!.prs).toEqual([7, 8])
  })
  it('조각이 없으면 그대로', () => {
    expect(withPrFragments(parts, files, {})).toBe(parts)
  })
  /** 쪽 목록(sections)에 넣지 않고 쪽 부품이 직접 그리는 .md 절 (AboutParts.tsx Reference, 12/8 .tsx에서 옮김) */
  const OWN_SECTIONS = aboutIndexPages(ABOUT_INDEX).flatMap((p) => p.drawn ?? [])
  it('있는 조각은 모두 있는 절을 가리키고 그 절에 번호가 붙는다', () => {
    const frags = import.meta.glob<string[]>('./about/prs/*.json', { eager: true, import: 'default' })
    const sections = Object.keys({ ...import.meta.glob('./about/*/*.{tsx,md}'), ...import.meta.glob('../../../docs/about/*/*.md') }).map((f) => f.match(/([^/]+\/[^/]+)\.(?:tsx|md)$/)![1])
    const was = ABOUT_PARTS_KO.flatMap((p) => (p.sections ?? []).flatMap((s) => s.was ?? []))
    for (const [f, keys] of Object.entries(frags)) {
      const n = Number(f.match(/(\d+)\.json$/)![1])
      for (const k of keys) {
        expect([...sections, ...was], `${f}: ${k}`).toContain(k)
        // 쪽이 직접 그리는 절(쪽 목록에 없어 번호가 붙을 곳이 없다)은 절이 있는지만 본다
        if (OWN_SECTIONS.includes(k)) continue
        // V2(12/7)부터 절 파일의 폴더는 쪽 id가 아니다: 어느 쪽에 있든 그 번호가 붙은 절이 있으면 된다
        expect(ABOUT_PARTS_KO.some((p) => p.sections?.some((s) => s.prs?.includes(n))), `${f}: ${k}`).toBe(true)
      }
    }
  })
})

// 11/27 "소개를 에이전트가 읽는 정본으로": .md 절은 요약 한 줄과 구현 파일이 반드시 있고, 구현 glob은 저장소의 파일에 맞아야 한다
describe('소개 .md 절', () => {
  const root = path.resolve(__dirname, '../../..')
  const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((e) => e.name === 'node_modules' || e.name.startsWith('.') ? [] : e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`])
  const all = ['apps/web/src', 'apps/server/src', 'apps/server/keeper', 'packages/core/src', 'docs/about'].flatMap(files)
  it('요약이 있고, 기능 절은 구현 파일이 있고, glob마다 맞는 파일이 있다', () => {
    expect(ABOUT_MD.size).toBeGreaterThan(0)
    for (const [key, m] of ABOUT_MD) {
      expect(m.summary?.ko && m.summary.en, `${key}: summary`).toBeTruthy()
      // 규범 · 참조 절(기본 원칙 · 용어)은 어느 파일의 구현도 아니다 (11/27 Fable 안)
      // 정의 · 확장 카드는 여러 기능을 묶어 한 구현이 없을 수 있다 (12/7 검토)
      if (m.kind === 'feature' && m.card !== 'definition' && m.card !== 'extension') expect(m.code.length, `${key}: code`).toBeGreaterThan(0)
      for (const g of m.code) expect(all.some((f) => aboutGlobMatch(g, f)), `${key}: ${g}`).toBe(true)
    }
  })
  // 12/12 명세 26 PR 4: 절 파일의 정본은 docs/about/이다. 옛 자리에는 보호 경로인 원칙 쪽과 PR 번호 조각만 남는다
  it('apps/web/src/about/에는 principles/ · prs/ 폴더만 있고, docs/about/과 같은 절이 없다', () => {
    const old = fs.readdirSync(path.join(root, 'apps/web/src/about'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    expect(old).toEqual(['principles', 'prs'])
    expect(fs.existsSync(path.join(root, 'docs/about/principles'))).toBe(false)
  })
  it('카드가 가리키는 정의 · 확장 카드가 있다 (12/7 소개 기준)', () => {
    expect(aboutCardProblems(ABOUT_MD)).toEqual([])
  })
  it('MCP 도구 이름은 서버에 등록된 것이다', () => {
    const src = ['mcp.ts', 'mcpConceptEdit.ts', 'mcpTasks.ts', 'mcpOutputs.ts', 'mcpProblems.ts', 'mcpChats.ts', 'mcpCentralRead.ts', 'mcpCentralTidy.ts', 'mcpTalk.ts', 'mcpGuide.ts', 'mcpPrClose.ts', 'mcpSettings.ts', 'mcpSettingsNow.ts', 'mcpProjectProposals.ts'].map((f) => fs.readFileSync(path.join(root, 'apps/server/src', f), 'utf8')).join('\n')
    const tools = new Set([...src.matchAll(/registerTool\('([\w-]+)'/g)].map((m) => m[1]))
    for (const [key, m] of ABOUT_MD) for (const t of m.mcp) expect(tools.has(t), `${key}: ${t}`).toBe(true)
  })
})

describe('결정 양식 (할 일 17, 12/12)', () => {
  it('날짜가 있는 결정은 모두 새 꼴(굵은 문장과 끝의 날짜)이다', () => {
    for (const [key, m] of ABOUT_MD) for (const lang of ['ko', 'en'] as const) {
      for (const l of m[lang].decisions) {
        const p = aboutDecisionParts(l)
        if (p.form === 'old') throw new Error(`${key} ${lang}: 옛 꼴의 결정 「${p.date} …」을 **결정 문장** (YYYY-MM-DD)로 바꿉니다`)
      }
    }
  })
})

describe('결정 번호 (12/7 8단계)', () => {
  it('절의 결정 칸은 D번호로 결정 목록의 그 달을 가리키고, 목록은 그 절로 돌아간다', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { createElement, Fragment } = await import('react')
    const html_ = (n: unknown) => renderToStaticMarkup(createElement(Fragment, null, n as never))
    const list = ABOUT_PARTS_KO.find((x) => x.id === 'decisions')!
    const sec = mdSection('building/about-standard').ko
    const html = sec.decisions!.map((d) => html_(d.text)).join('\n')
    expect(html).toMatch(/href="#\/about\/decisions\/d-2026-\d\d"[^>]*>D\d+</)
    // 할 일 17: 결정 문장과 날짜, 까닭은 접어 둔다. 출처 · 다시 볼 때는 화면에 없다
    expect(html).toMatch(/<span class="about-decision-date"> \(2026-\d\d-\d\d\)<\/span>/)
    expect(html).toContain('<details class="about-why"><summary>까닭</summary>')
    expect(html).not.toMatch(/출처:|다시 볼 때:/)
    expect(list.sections!.length).toBeGreaterThan(0)
    const first = html_(list.sections![0]!.items[0]!.text)
    expect(first).toMatch(/^<span id="decision-\d+"><b>D\d+<\/b>/)
  })
})

describe('쪽 목록을 파일에서 만들기 (명세 133)', () => {
  const root = path.resolve(__dirname, '../../..')
  /** 옮긴 절: 옛 키 → 지금 키 */
  const moved = new Map([...ABOUT_MD].flatMap(([key, m]) => m.was.map((old) => [old, key] as const)))

  it('폴더에 한국어로만 쓴 파일 하나를 넣으면 그 쪽의 끝에 나타난다 (C1)', () => {
    const now = aboutPagesOf(ABOUT_MD)
    const after = aboutPagesOf(new Map([...ABOUT_MD, ['network/a-new-note', parseAboutMd('---\ntitle: 새 글\nsummary: 새 글의 요약입니다.\ncode: [a.ts]\n---\n- 본문\n')]]))
    const titles = (pages: typeof now, id: string) => pages.find((p) => p.ko.id === id)!.ko.sections!.map((s) => s.title)
    expect(titles(after, 'f-network')).toEqual([...titles(now, 'f-network'), '새 글'])
    expect(after.filter((p, i) => p.ko.sections?.length !== now[i]!.ko.sections?.length).map((p) => p.ko.id)).toEqual(['f-network'])
  })

  it('영어가 없으면 영어 화면에 한국어 글과 「번역 전」이 보인다 (C44)', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { createElement, Fragment } = await import('react')
    const { Section } = await import('./AboutParts')
    const { ko, en } = mdSection('x/y', new Map([['x/y', parseAboutMd('---\ntitle: 새 글\nsummary: 새 글의 요약입니다.\n---\n- 본문\n')]]))
    expect(en).toMatchObject({ title: '새 글', summary: '새 글의 요약입니다.', untranslated: true })
    expect(renderToStaticMarkup(createElement(Fragment, null, en.items[0]!.text))).toBe('본문')
    expect(ko.untranslated).toBeUndefined()
    const head = (s: typeof en) => renderToStaticMarkup(createElement(Section, { name: s.title, ui: s.title, untranslated: s.untranslated, children: null }))
    expect(head(en)).toContain('data-ui="번역 전"')
    expect(head(ko)).not.toContain('번역 전')
    expect(mdSection('common/edits').en.untranslated).toBeUndefined()
  })

  it('모든 절 파일이 꼭 한 쪽에 있고, 적은 절마다 파일이 있다 (C2)', () => {
    expect(aboutIndexProblems(ABOUT_INDEX, ABOUT_MD.keys())).toEqual([])
    const shown = ABOUT_PARTS_KO.flatMap((p) => (p.sections ?? []).flatMap((s) => s.key ?? []))
    expect(new Set(shown).size).toBe(shown.length)
  })

  it('옮기기 전 주소와 절 키가 옮긴 절을 가리킨다 (C2)', () => {
    expect(moved.get('project/edits')).toBe('common/edits')
    for (const [old, key] of moved) {
      const at = aboutPlaceOf(key)!
      expect(aboutPlaceOf(old), old).toEqual(at)
      const [part, anchor] = old.split('/')
      // 같은 주소가 V1 표에 있으면 그 표가 앞선다
      if (!(old in v1Anchors)) expect(aboutRoute(part, anchor), old).toEqual({ part: at.part, anchor: at.anchor, moved: true })
    }
    for (const [address, key] of Object.entries(v1Anchors)) {
      const at = aboutPlaceOf(key)
      expect(at, `${address} → ${key}`).toBeDefined()
      const [part, anchor] = address.split('/')
      const to = aboutRoute(part, anchor)
      if (to.moved) expect(to, address).toEqual({ part: at!.part, anchor: at!.anchor, moved: true })
    }
    // 지금 있는 쪽의 주소는 그대로, 모르는 자리는 쪽을 그대로 둔다
    expect(aboutRoute('f-common', 'edits')).toEqual({ part: 'f-common', anchor: 'edits' })
    expect(aboutRoute('f-common', 'nowhere')).toEqual({ part: 'f-common', anchor: 'nowhere' })
  })

  it('옛 키로 적은 확인 기록과 PR 조각이 옮긴 절에 붙는다 (C2)', () => {
    for (const [old, key] of moved) {
      const at = aboutPlaceOf(key)!
      const part = ABOUT_PARTS_KO.find((p) => p.id === at.part)!
      const sec = part.sections!.find((s) => s.key === key)!
      expect(checkRecord({ [old]: { checked: 7 } }, part, sec, at.anchor), old).toEqual({ checked: 7 })
      const [out] = withPrFragments([{ ...part, sections: [{ ...sec, prs: [] }] }], {}, { './about/prs/9.json': [old] })
      expect(out!.sections![0]!.prs, old).toEqual([9])
    }
  })

  const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const f = `${dir}/${e.name}`
    if (e.isDirectory()) return ['node_modules', 'dist', 'target', 'standalone'].includes(e.name) || f === 'scripts/ci' ? [] : files(f)
    // 시험 자료와, 스킬 rw-pr의 예시를 그대로 보이는 절은 뺀다 (명세 133)
    return /\.(md|tsx?|mjs|ya?ml|json|sh)$/.test(e.name) && !/\.test\./.test(e.name) && f !== 'docs/about/building/pull-requests.md' ? [f] : []
  })

  it('옮긴 절의 옛 경로와 옛 주소를 가리키는 곳이 저장소에 없다 (C2)', () => {
    const old = new RegExp(`about/(${[...moved.keys()].join('|')})(?![\\w-])`)
    const bad = ['docs', 'apps/server/src', 'apps/web/src', 'packages/core/src', 'scripts'].flatMap(files)
      .flatMap((f) => { const m = old.exec(fs.readFileSync(path.join(root, f), 'utf8')); return m ? [`${f}: ${m[0]}`] : [] })
    expect(bad).toEqual([])
  })

  it('옮긴 사용 안내의 옛 경로를 가리키는 곳이 저장소에 없고, 옛 자리의 한 줄 글은 새 자리를 가리킨다 (C2)', () => {
    const names = ['agent-mcp', 'install-mac', 'install-windows', 'mac-setup'].flatMap((n) => [`${n}.md`, `${n}.ko.md`])
    const olds = names.map((n) => `docs/${n}`)
    const text = new RegExp(`docs/(${names.join('|').replaceAll('.', '\\.')})`)
    // 옛 명세 · 목표 · 작업 기록 · 스킬과 scripts/ci의 예시 · 시험 자료는 기록이라 뺀다. 릴리스 관문이 적는 안내는 본다
    const all = [...['docs', 'apps/server/src', 'apps/web/src', 'packages/core/src', 'scripts', 'desktop', '.github', '.agents/reference'].flatMap(files),
      ...fs.readdirSync(root).filter((f) => f.endsWith('.md')), '.agents/todo.md', 'scripts/ci/release-gate.mjs']
    const bad = all.flatMap((f) => {
      const s = fs.readFileSync(path.join(root, f), 'utf8'), m = text.exec(s)
      // 글의 상대 링크: 그 글의 자리에서 풀어 본다
      const links = f.endsWith('.md') ? [...s.matchAll(/\]\(([^)\s#]+)/g)].map((x) => path.posix.join(path.posix.dirname(f), x[1]!)).filter((to) => olds.includes(to)) : []
      return [...(m ? [m[0]] : []), ...links].map((x) => `${f}: ${x}`)
    })
    expect(bad).toEqual([])
    for (const n of names) {
      const stub = fs.readFileSync(path.join(root, 'docs', n), 'utf8')
      expect(stub.trim().split('\n'), n).toHaveLength(1)
      expect(stub, n).toContain(`(guides/${n})`)
      // 안내 글의 상대 링크는 있는 파일을 가리킨다
      for (const [, to] of fs.readFileSync(path.join(root, 'docs/guides', n), 'utf8').matchAll(/\]\((?!https?:|#)([^)\s#]+)/g)) expect(fs.existsSync(path.join(root, 'docs/guides', to!)), `${n}: ${to}`).toBe(true)
    }
  })
})
