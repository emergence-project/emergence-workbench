import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { createConceptMd, inlineCites, listConceptMd, parseMacros, patchFrontmatter, readConceptMd, setReview, splitFrontmatter, unfinishedReasons, type ReviewChoice } from './conceptNotes.js'
import { buildKnowledge } from './knowledge.js'
import { listLibraryNotes } from './libraryNotes.js'
import { readComments } from './comments.js'
import { SCREEN } from './testPassword.js'

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../fixtures/knowledge')

describe('Markdown 개념노트', () => {
  let lib: string
  beforeAll(() => {
    lib = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-concepts-'))
    fs.cpSync(path.join(fixtures, 'library'), lib, { recursive: true })
  })
  afterAll(() => fs.rmSync(lib, { recursive: true, force: true }))

  it('목록: 확인함·확인 뒤 고침·미완성을 본문에서 계산한다', () => {
    const by = Object.fromEntries(listConceptMd(lib).map((n) => [n.id, n]))
    expect(by['planar-graph']).toMatchObject({ checked: 'ok', unfinished: [] })
    expect(by['planar-graph']!.meta.aliases).toEqual(['PG', 'plane graph'])
    expect(by['graph-coloring']).toMatchObject({ checked: 'changed', unfinished: [] })
    expect(by['discharging-method']!.checked).toBe('none')
    expect(by['discharging-method']!.unfinished).toEqual(['빈 절: 성질', 'TODO·작성 중 표시'])
  })

  it('Study에서 만든 개념노트: 본문은 기본 양식, 원문은 기록 카드로', () => {
    createConceptMd(lib, 'from-study', { title: 'From study', study: { path: 'Concept-Space/X.md', text: 'Original $x$ text.' } })
    const n = readConceptMd(lib, 'from-study')
    expect(n.meta.study).toBe('Concept-Space/X.md')
    expect(n.body).toContain('## Definition')
    expect(n.body).not.toContain('Original')
    const cards = readComments(path.join(lib, '.workbench'), 'concept-from-study').comments
    expect(cards.map((c) => c.kind)).toEqual(['할 일', '메모'])
    expect(cards[1]!.body).toContain('Study 원문 (Concept-Space/X.md)\n\nOriginal $x$ text.')
    expect(fs.existsSync(path.join(lib, 'concepts', 'from-study.memo.md'))).toBe(false)
    expect(() => createConceptMd(lib, 'from-study', { title: 'Again' })).toThrow(/이미 있는/)
    fs.rmSync(path.join(lib, 'concepts', 'from-study.md')); fs.rmSync(path.join(lib, '.workbench'), { recursive: true })
  })

  it('미완성 기준', () => {
    expect(unfinishedReasons('# Title\n\n## 정의\n\n## 예\n')).toEqual(['제목·틀뿐'])
    const long = 'A sentence that is long enough to count as real prose for the note. '
    // 더 깊은 제목만 있는 절은 빈 절이 아니다
    expect(unfinishedReasons(`# T\n## Definition\n${long}\n## A\n### A1\n${long}\n## B\n`)).toEqual(['빈 절: B'])
    // ## Definition 절이 없어도 미완성이 아니다 (10/6: "맨 위에 무엇인지부터"는 README 규칙 4, 기계 판정 아님)
    expect(unfinishedReasons(`# T\n${long}\n`)).toEqual([])
    expect(unfinishedReasons(`# T\n## 정의\n${long}\n`)).toEqual([])
    // 체크하지 않은 할 일 상자는 TODO로 센다. 체크한 것과 코드 블록 안은 세지 않는다
    expect(unfinishedReasons(`# T\n${long}\n- [ ] 예 더하기\n`)).toEqual(['TODO·작성 중 표시'])
    expect(unfinishedReasons(`# T\n${long}\n  * [ ] nested\n`)).toEqual(['TODO·작성 중 표시'])
    expect(unfinishedReasons(`# T\n${long}\n- [x] 끝냄\n`)).toEqual([])
    expect(unfinishedReasons(`# T\n${long}\n\`\`\`\n- [ ] in code\n\`\`\`\n`)).toEqual([])
    // 코드·표시 수식 안의 TODO와 제목은 보지 않는다
    expect(unfinishedReasons(`# T\n## Definition\n${long}\n\`\`\`\n# TODO\n\`\`\`\n$$\nTODO\n$$\n`)).toEqual([])
    expect(unfinishedReasons(`# T\n## Definition\n${long}\n> [!todo] 증명 채우기\n`)).toEqual(['TODO·작성 중 표시'])
  })

  it('확인함·잠금은 머리말만 고치고 본문 바이트는 그대로 둔다', () => {
    // 문서 머리 고치기(docs.ts patchDocHead)가 하는 두 고침을 그대로: 확인 상태는 setReview, 잠금은 locked 칸
    const setConceptReview = (l: string, id: string, choice: ReviewChoice, hash: string) => patchFrontmatter(l, id, hash, (doc, body) => setReview(doc, choice, body))
    const setConceptLocked = (l: string, id: string, on: boolean, hash: string) => patchFrontmatter(l, id, hash, (doc) => { if (on) doc.set('locked', true); else doc.delete('locked') })
    const file = path.join(lib, 'concepts', 'discharging-method.md')
    const before = splitFrontmatter(fs.readFileSync(file, 'utf8')).body
    let n = setConceptReview(lib, 'discharging-method', 'ok', readConceptMd(lib, 'discharging-method').hash)
    expect(n.checked).toBe('ok')
    n = setConceptLocked(lib, 'discharging-method', true, n.hash)
    expect(n.meta.locked).toBe(true)
    const raw = fs.readFileSync(file, 'utf8')
    expect(splitFrontmatter(raw).body).toBe(before)
    expect(raw).toContain('subject: Mathematics › Combinatorics')
    // 본문을 바깥에서 고치면 확인 뒤 고침
    fs.writeFileSync(file, raw.replace('is negative', 'is negative (below zero)'))
    expect(readConceptMd(lib, 'discharging-method').checked).toBe('changed')
    // 끄기
    n = setConceptReview(lib, 'discharging-method', 'none', readConceptMd(lib, 'discharging-method').hash)
    n = setConceptLocked(lib, 'discharging-method', false, n.hash)
    expect(n).toMatchObject({ checked: 'none', meta: { locked: false } })
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/checked|locked/)
  })

  it('파일이 바깥에서 바뀌었으면 머리말을 고치지 않는다', () => {
    const old = readConceptMd(lib, 'graph-coloring').hash
    const file = path.join(lib, 'concepts', 'graph-coloring.md')
    fs.appendFileSync(file, '\nMore.\n')
    expect(() => patchFrontmatter(lib, 'graph-coloring', old, (doc, body) => setReview(doc, 'ok', body))).toThrow(/바뀌어/)
  })

  it('기호 모음: \\newcommand·\\DeclareMathOperator를 KaTeX macros로', () => {
    expect(parseMacros('\\newcommand{\\Kempe}[3]{K^{#1}_{#2#3}} % 주석\n\\DeclareMathOperator*{\\argmax}{arg\\,max}\n\\renewcommand\\Im{\\operatorname{Im}}\n% \\newcommand{\\no}{x}'))
      .toEqual({ '\\Kempe': 'K^{#1}_{#2#3}', '\\argmax': '\\operatorname*{arg\\,max}', '\\Im': '\\operatorname{Im}' })
  })

  it('라이브러리 목록과 지식 색인에 들어간다 (Study 노트와 한 주제로)', () => {
    const notes = listLibraryNotes(lib)
    expect(notes.find((n) => n.id === 'planar-graph')).toMatchObject({ kind: 'concept', format: 'md', status: 'reviewed', checked: 'ok' })
    const k = buildKnowledge({ library: lib, study: path.join(fixtures, 'study'), notes, usedBy: {} })
    const pg = k.topics.find((t) => t.title === 'Planar graph')!
    expect(pg.study).toBeDefined()
    expect(pg.concept).toMatchObject({ id: 'planar-graph', format: 'md', checked: 'ok' })
    expect(pg.links).toContain(k.topics.find((t) => t.title === 'Kempe recoloring')!.key)
    expect(pg.names).toContain('pg')
    expect(k.topics.filter((t) => t.title === 'Planar graph')).toHaveLength(1)
  })
})

describe('개념노트 API', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-concepts-api-'))
    const lib = path.join(tmp, 'library')
    fs.cpSync(path.join(fixtures, 'library'), lib, { recursive: true })
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') })
  })
  afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('새 개념노트는 기본 양식의 Markdown (요약 자리 · Definition · Examples · Applications)', async () => {
    const c = (await app.inject({ method: 'POST', url: '/api/library/concepts', payload: { title: 'Kempe recoloring' } })).json()
    // 새 노트의 파일 이름은 제목 그대로 (명세 86 PR 3)
    expect(c.id).toBe('concepts/Kempe recoloring')
    const n = (await app.inject({ url: `/api/concepts/${encodeURIComponent(c.id)}` })).json()
    expect(n.meta.title).toBe('Kempe recoloring')
    expect(n.body).toBe('# Kempe recoloring\n\n\n\n## Definition\n\n## Examples\n\n## Applications\n')
    expect(n.unfinished).toEqual(['제목·틀뿐'])
    expect((await app.inject({ url: `/api/concepts/${encodeURIComponent(c.id)}/memo` })).json().exists).toBe(false)
    // 같은 이름(대소문자 · 빈칸만 다른 것 포함)이면 또 만들지 않고 그 노트를 준다: 빈 노트가 같은 이름의 링크를 가로채지 않게
    for (const title of ['Kempe recoloring', '  kempe  Recoloring ']) {
      expect((await app.inject({ method: 'POST', url: '/api/library/concepts', payload: { title } })).json()).toEqual({ id: c.id, existed: true })
    }
    expect(fs.readdirSync(path.join(tmp, 'library/concepts')).filter((f) => /^kempe recoloring/i.test(f))).toEqual(['Kempe recoloring.md'])
  })

  it('지식 종류를 켜고 끄면 scope만 바뀌고, 다른 정보를 고쳐도 남는다 (명세 165 C2)', async () => {
    const file = path.join(tmp, 'library/concepts/planar-graph.md'), before = fs.readFileSync(file, 'utf8')
    const read = async () => (await app.inject({ url: '/api/concepts/planar-graph' })).json()
    const set = async (shared: boolean, headers: Record<string, string> = SCREEN) => app.inject({ method: 'PUT', url: '/api/concepts/planar-graph/scope', headers, payload: { shared, baseHash: (await read()).hash } })
    // 사용자가 화면에서 한 것만 받는다 (명세 165 C3)
    for (const h of [{}, { ...SCREEN, 'x-rw-agent': 'claude-code' }]) expect((await set(true, h)).statusCode).toBe(403)
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    const on = (await set(true)).json()
    expect(on).toMatchObject({ checked: 'ok', meta: { scope: 'shared' } })
    const lines = fs.readFileSync(file, 'utf8').split('\n')
    expect(lines.filter((l) => l !== 'scope: shared')).toEqual(before.split('\n'))
    // 머리말의 다른 칸을 고쳐도 남는다
    await app.inject({ method: 'PATCH', url: '/api/researches/_library/docs/head', payload: { doc: 'planar-graph', patch: { summary: '요약' }, baseHash: on.hash } })
    expect((await read()).meta.scope).toBe('shared')
    expect((await app.inject({ method: 'PUT', url: '/api/concepts/planar-graph/scope', headers: SCREEN, payload: { shared: false, baseHash: 'old' } })).statusCode).toBe(409)
    expect((await set(false)).json().meta.scope).toBeUndefined()
    fs.writeFileSync(file, before)
    // 「프로젝트」 탭에서 만든 노트는 처음부터 공통지식이다
    const c = (await app.inject({ method: 'POST', url: '/api/library/concepts', payload: { title: 'Shared recipe', shared: true } })).json()
    expect((await app.inject({ url: `/api/concepts/${encodeURIComponent(c.id)}` })).json().meta.scope).toBe('shared')
    fs.rmSync(path.join(tmp, 'library', `${c.id}.md`))
  })

  it('읽기, 기호 모음, 사용자 확인', async () => {
    const r = await app.inject({ url: '/api/concepts/planar-graph' })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ id: 'planar-graph', checked: 'ok' })
    const m = await app.inject({ url: '/api/concepts/macros' })
    expect(m.json().macros['\\Kempe']).toBe('K^{#1}_{#2#3}')
    // 사용자 확인 고르기는 노트 문서 머리말 경로로 (명세 70): 검토 예정 ↔ 확인함은 하나만 남는다
    const review = (choice: string, baseHash: string) => app.inject({ method: 'PATCH', url: '/api/researches/_library/docs/head', payload: { doc: 'planar-graph', patch: { review: choice }, baseHash } })
    const off = await review('none', r.json().hash)
    expect(off.json().review).toBe('none')
    expect((await review('ok', r.json().hash)).statusCode).toBe(409)
    const todo = (await review('todo', off.json().headHash)).json()
    expect(todo.review).toBe('todo')
    expect((await app.inject({ url: '/api/concepts/planar-graph' })).json()).toMatchObject({ checked: 'none', meta: { review: 'todo' } })
    const ok = (await review('ok', todo.headHash)).json()
    expect(ok.review).toBe('ok')
    expect((await app.inject({ url: '/api/concepts/planar-graph' })).json().meta.review).toBeUndefined()
    expect((await review('yes', ok.headHash)).statusCode).toBe(400)
    expect((await app.inject({ url: '/api/concepts/..%2Fsecret' })).statusCode).toBe(400)
    // 출처: 머리말 sources + 본문 [@키]를 references.bib에서
    const s = (await app.inject({ url: '/api/concepts/planar-graph/sources' })).json()
    expect(s.cited).toEqual(['ipsumListColoringPlanar2015'])
    expect(s.sources.map((e: { key: string; year?: string }) => [e.key, e.year])).toEqual([['ipsumListColoringPlanar2015', '2015'], ['doeStructurePlanar2004', '2004']])
  })

  it('고친 때 (11/30 8e): 라이브러리가 git이면 마지막 커밋과 커밋하지 않은 고침, 아니면 비움', async () => {
    expect((await app.inject({ url: '/api/concepts/planar-graph/last' })).json()).toEqual({ commit: null, uncommitted: false })
    expect((await app.inject({ url: '/api/concepts/..%2Fsecret/last' })).statusCode).toBe(400)
    const lib = path.join(tmp, 'library')
    const g = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Claude', '-c', 'user.email=claude@agents.emergence-workbench', '-c', 'commit.gpgsign=false', ...args], { cwd: lib })
    g('init', '-q', '-b', 'main'); g('add', '-A'); g('commit', '-qm', '처음')
    const last = (await app.inject({ url: '/api/concepts/planar-graph/last' })).json()
    expect(last.commit.authors).toEqual([{ name: 'Claude', agent: true }])
    expect(last.uncommitted).toBe(false)
    fs.appendFileSync(path.join(lib, 'concepts', 'planar-graph.md'), '\nMore.\n')
    expect((await app.inject({ url: '/api/concepts/planar-graph/last' })).json().uncommitted).toBe(true)
    fs.rmSync(path.join(lib, '.git'), { recursive: true, force: true })
  })

  it('본문 고치기: 머리말 글자는 그대로, 잠긴 노트·바깥에서 바뀐 파일은 고치지 않는다', async () => {
    const lib = path.join(tmp, 'library')
    const file = path.join(lib, 'concepts/discharging-method.md')
    const before = fs.readFileSync(file, 'utf8')
    const fmText = before.slice(0, before.indexOf('---', 3) + 4)
    const n = (await app.inject({ url: '/api/concepts/discharging-method' })).json()
    const put = await app.inject({ method: 'PUT', url: '/api/concepts/discharging-method', payload: { body: '# Discharging method\r\n\nNew body text.', baseHash: n.hash } })
    expect(put.statusCode).toBe(200)
    const raw = fs.readFileSync(file, 'utf8')
    expect(raw.startsWith(fmText)).toBe(true)
    expect(raw.endsWith('# Discharging method\r\n\nNew body text.')).toBe(true)
    expect((await app.inject({ method: 'PUT', url: '/api/concepts/discharging-method', payload: { body: 'x', baseHash: n.hash } })).statusCode).toBe(409)
    const locked = (await app.inject({ method: 'PATCH', url: '/api/researches/_library/docs/head', payload: { doc: 'discharging-method', patch: { locked: true }, baseHash: put.json().hash } })).json()
    expect((await app.inject({ method: 'PUT', url: '/api/concepts/discharging-method', payload: { body: 'x', baseHash: locked.hash } })).statusCode).toBe(423)
    expect((await app.inject({ method: 'PUT', url: '/api/concepts/discharging-method', payload: { body: locked.body, baseHash: locked.hash } })).statusCode).toBe(423)
    fs.writeFileSync(file, before)
  })

  it.each([
    ['crlf', '---\r\ntitle: Preserve CRLF\r\n---\r\n## Definition\r\n\r\nKeep both lines.\r\n'],
    ['no-final-newline', '---\ntitle: Preserve ending\n---\nKeep this final character.'],
    ['multiple-final-newlines', '---\ntitle: Preserve blank lines\n---\nKeep blank lines.\n\n\n'],
    ['empty-body', '---\ntitle: Empty body\n---\n'],
    ['single-final-newline', '---\ntitle: Preserve mtime\n---\nAlready normalized.\n'],
  ])('preserves unchanged concept bytes (%s), hash and mtime while rejecting a stale hash', async (name, raw) => {
    const id = `preserve-${name}`
    const file = path.join(tmp, 'library/concepts', `${id}.md`)
    const original = Buffer.from(raw!, 'utf8')
    fs.writeFileSync(file, original)
    // A fixed old mtime makes any unnecessary write observable without waiting.
    const timestamp = new Date('2001-01-01T00:00:00.000Z')
    fs.utimesSync(file, timestamp, timestamp)
    const beforeStat = fs.statSync(file)
    const url = `/api/concepts/${id}`
    const read = (await app.inject({ url })).json()
    const stale = await app.inject({ method: 'PUT', url, payload: { body: read.body, baseHash: 'stale' } })
    expect(stale.statusCode).toBe(409)
    expect(fs.readFileSync(file)).toEqual(original)
    const saved = await app.inject({ method: 'PUT', url, payload: { body: read.body, baseHash: read.hash } })
    expect(saved.statusCode).toBe(200)
    expect(fs.readFileSync(file)).toEqual(original)
    expect(saved.json().hash).toBe(read.hash)
    expect(saved.json().body).toBe(read.body)
    expect(fs.statSync(file).mtimeMs).toBe(beforeStat.mtimeMs)
  })

  it('옛 메모 파일 읽기: 없으면 빈 값, 노트 목록에는 들어가지 않는다', async () => {
    const lib = path.join(tmp, 'library')
    const empty = (await app.inject({ url: '/api/concepts/planar-graph/memo' })).json()
    expect(empty).toMatchObject({ text: '', exists: false })
    fs.writeFileSync(path.join(lib, 'concepts/planar-graph.memo.md'), '- [ ] Kempe 바꾸기 증명 붙이기\n')
    expect((await app.inject({ url: '/api/concepts/planar-graph/memo' })).json()).toMatchObject({ text: '- [ ] Kempe 바꾸기 증명 붙이기\n', exists: true })
    expect(listConceptMd(lib).map((n) => n.id)).not.toContain('planar-graph.memo')
    expect((await app.inject({ url: '/api/concepts/nope/memo' })).statusCode).toBe(404)
    fs.rmSync(path.join(lib, 'concepts/planar-graph.memo.md'))
  })

  it('옛 메모 파일 읽기: 다른 편집기가 CRLF로 저장해도 줄은 \\n으로 준다', async () => {
    const lib = path.join(tmp, 'library')
    fs.writeFileSync(path.join(lib, 'concepts/planar-graph.memo.md'), '> 인용\r\n<!-- rw: {} -->\r\n메모\r\n')
    const got = (await app.inject({ url: '/api/concepts/planar-graph/memo' })).json()
    expect(got.text).toBe('> 인용\n<!-- rw: {} -->\n메모\n')
    fs.rmSync(path.join(lib, 'concepts/planar-graph.memo.md'))
  })
})

describe('본문 인용', () => {
  it('[@키]: 여러 편·쪽수, 링크·메일·수식·이스케이프는 아님', () => {
    expect(inlineCites('A [@a; @b, p. 3] and [see @c]. [text](http://x@y) [me@x.com] $[@no]$ \\[@lit] [[Link]] [0,1]')).toEqual(['a', 'b', 'c'])
  })
})
