import fs from 'node:fs'
import path from 'node:path'
// 라이브러리 읽기 도구: library_check(라이브러리 상태) · study_chapter(공부 계획의 한 장). 자료는 모두 지어낸 것
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { bodyHash } from './conceptNotes.js'
import { createMcpServer } from './mcp.js'
import { isResearchWrite } from './mcpToolKinds.js'
import { REFRESH_MS } from './readCache.js'
import { app, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const LONG = 'A sentence that is long enough to count as real prose for this note.'
let lib: string
const note = (id: string, fm: Record<string, unknown>, body: string) => fs.writeFileSync(path.join(lib, 'concepts', `${id}.md`), `---\n${YAML.stringify(fm)}---\n${body}`)

const methods: string[] = []
const injectFetch: typeof fetch = async (input, init) => {
  const u = new URL(String(input))
  methods.push(init?.method ?? 'GET')
  const res = await app.inject({ method: 'GET', url: u.pathname + u.search })
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}
async function call(name: string, args: Record<string, unknown> = {}): Promise<{ text: string; error: boolean }> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: injectFetch }).connect(a)
  const c = new Client({ name: 'test', version: '0' })
  await c.connect(b)
  const r = await c.callTool({ name, arguments: args })
  const [first] = Array.isArray(r.content) ? r.content : []
  return { text: String(first?.text), error: r.isError === true }
}
/** 라이브러리 폴더의 모든 파일과 글 (도구가 아무것도 쓰지 않는지) */
const snapshot = () => fs.readdirSync(lib, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => `${f}\n${fs.readFileSync(f, 'utf8')}`)

beforeEach(() => {
  lib = fs.mkdtempSync(path.join(tmp, 'library-check-'))
  fs.mkdirSync(path.join(lib, 'concepts'))
  methods.length = 0
  app.registry.setLibrary(lib)
})

describe('library_check', () => {
  beforeEach(() => {
    fs.writeFileSync(path.join(lib, 'subjects.yaml'), YAML.stringify({ fruit: { name: 'Fruit' }, 'fruit/citrus': { name: 'Citrus' } }))
    // apple → banana(별칭 Plantain으로) · Ghost(없음). banana → apple
    note('apple', { title: 'Apple', subjects: ['fruit'], sources: ['k1'] }, `# Apple\n\n${LONG} See [[Plantain]] and [[Ghost]], and itself [[Apple]].\n`)
    note('banana', { title: 'Banana', aliases: ['Plantain'], subjects: ['fruit/citrus'] }, `# Banana\n\n${LONG} See [[apple]] [@k2].\n`)
    // 출처 없음 · 들어오는 링크는 자기 것뿐 · 나무에 없는 분류
    note('cherry', { title: 'Cherry', subjects: ['fruit', 'fruit/stone'] }, `# Cherry\n\n${LONG} See [[Cherry]].\n`)
    note('date', { title: 'Date', subjects: ['fruit/stone'] }, '# Date\n\n## Definition\n')
    fs.writeFileSync(path.join(lib, 'concepts', ' bad name.md'), `# Bad\n\n${LONG}\n`)
  })

  it('counts every kind first, then lists it; links by alias count as links', async () => {
    const before = snapshot()
    const { text, error } = await call('library_check')
    expect(error).toBe(false)
    expect(text).toBe([
      'Knowledge library: 4 concept notes.',
      '- empty: 1 (only a title or template)',
      '- no_source: 1 (no sources: and no [@key]; empty notes not counted)',
      '- broken_links: 1 (notes with a [[link]] or related: name that no note has)',
      '- no_incoming: 2 (no other concept note links here; project notes not counted)',
      '- file_names: 1 (.md files the app cannot read as a note because of the name)',
      '- unknown_subjects: 1 (subjects in notes but not in subjects.yaml)',
      '- non_english_titles: not checked (the library README does not set English for titles)',
      '',
      '## empty (1)', 'date',
      '', '## no_source (1)', 'cherry',
      '', '## broken_links (1)', 'apple: [[Ghost]]',
      '', '## no_incoming (2)', 'cherry', 'date',
      '', '## file_names (1)', 'concepts/ bad name.md',
      '', '## unknown_subjects (1)', 'fruit/stone: cherry, date',
    ].join('\n'))
    expect(snapshot()).toEqual(before)
    expect(new Set(methods)).toEqual(new Set(['GET']))
    expect(isResearchWrite('library_check')).toBe(false)
  })

  it('caps each list with the number left out, and gives one full list when asked', async () => {
    for (let i = 10; i < 25; i++) note(`empty-${i}`, { title: `Empty ${i}` }, `# Empty ${i}\n`)
    const { text } = await call('library_check')
    expect(text).toContain('- empty: 16 (')
    expect(text).toContain('empty-18\n(6 more: call library_check with list: "empty")')
    expect(text).not.toContain('empty-19\n(')
    const full = (await call('library_check', { list: 'empty' })).text
    expect(full.split('\n')).toHaveLength(17)
    expect(full.split('\n')[0]).toBe('empty: 16 (only a title or template)')
    expect(full).toContain('empty-24')
    // 한 줄에 늘어놓는 노트도 자른다
    for (let i = 0; i < 6; i++) note(`odd-${i}`, { title: `Odd ${i}`, subjects: ['odd'] }, `# Odd\n\n${LONG}\n`)
    await new Promise((r) => setTimeout(r, REFRESH_MS + 50))
    expect((await call('library_check')).text).toContain('odd: odd-0, odd-1, odd-2, odd-3, odd-4 (+1 more)')
    expect((await call('library_check', { list: 'unknown_subjects' })).text).toContain('odd: odd-0, odd-1, odd-2, odd-3, odd-4, odd-5')
  })

  it('reports titles that are not in English only when the library README sets English titles', async () => {
    note('grape', { title: '포도' }, `# 포도\n\n${LONG}\n`)
    note('guava', { title: 'Guava (구아바)' }, `# Guava\n\n${LONG}\n`)
    note('acai', { title: 'Açaí σ-berry' }, `# Açaí\n\n${LONG}\n`)
    fs.writeFileSync(path.join(lib, 'README.md'), '# Library\n\n## concepts/\n\n- 제목은 영어로 씁니다.\n')
    // 첫 화면의 줄이 여는 목록도 같은 노트다
    const listed = async () => (await app.inject({ url: '/api/concepts/list?check=nonEnglishTitles&showEmpty=1' })).json().items.map((i: { id: string }) => i.id).sort()
    expect(await listed()).toEqual(['grape', 'guava'])
    const before = snapshot()
    expect((await call('library_check', { list: 'non_english_titles' })).text).toBe('non_english_titles: 2 (only a notice: do not rename a note unless the user asks)\nguava\ngrape')
    expect(snapshot()).toEqual(before)
    fs.writeFileSync(path.join(lib, 'README.md'), '# Library\n\n## concepts/\n\n- 제목은 한국어로 씁니다.\n')
    const { text } = await call('library_check')
    expect(text).toContain('- non_english_titles: not checked (the library README does not set English for titles)')
    expect(text).not.toContain('## non_english_titles')
    expect(await listed()).toEqual([])
  })

  it('says so when there is no subject tree to check against', async () => {
    const other = fs.mkdtempSync(path.join(tmp, 'library-plain-'))
    fs.mkdirSync(path.join(other, 'concepts'))
    app.registry.setLibrary(other)
    const { text } = await call('library_check')
    expect(text).toContain('Knowledge library: 0 concept notes.')
    expect(text).toContain('- unknown_subjects: not checked (the library has no subjects.yaml)')
    expect(text).not.toContain('##')
  })

  it('the Knowledge home request stays as it was without detail', async () => {
    expect((await app.inject({ url: '/api/concepts/brief' })).json()).not.toHaveProperty('detail')
  })
})

describe('study_chapter', () => {
  beforeEach(() => {
    const checked = `# Apple\n\n${LONG}\n`
    note('apple', { title: 'Apple', checked: { at: '2026-01-02', hash: bodyHash(checked) } }, checked)
    note('banana', { title: 'Banana' }, `# Banana\n\n${LONG}\n`)
    note('cherry', { title: 'Cherry', checked: { at: '2026-01-02', hash: bodyHash('old') } }, `# Cherry\n\n${LONG}\n`)
    note('date', { title: 'Date' }, '# Date\n\n## Definition\n')
    fs.writeFileSync(path.join(lib, 'references.bib'), '@book{fruitBook2001,\n  title = {A Book of Fruit},\n  author = {Doe, Jane},\n  year = {2001}\n}\n')
    fs.mkdirSync(path.join(lib, 'study'))
    fs.writeFileSync(path.join(lib, 'study', 'fruit.yaml'), YAML.stringify({ title: 'Fruit course', kind: '강의', chapters: [
      { title: 'Introduction' },
      { title: 'Common fruit', state: '읽는 중', goals: ['Name five fruits'],
        read: [{ key: 'fruitBook2001', at: '§2', done: true }, { text: 'Week 2 video', url: 'https://example.org/2' }, 'noSuchKey2020'],
        concepts: [{ id: 'apple', done: true }, 'banana', 'cherry', 'date', 'elder-berry'], do: ['Draw an apple', { text: 'Buy a banana', done: true }] },
      { title: 'Common errors' },
    ] }))
  })

  it('reads one chapter: goals, readings, to-dos and the state of each concept note', async () => {
    const before = snapshot()
    const { text, error } = await call('study_chapter', { plan: 'fruit', chapter: 2 })
    expect(error).toBe(false)
    expect(text).toBe([
      '# Fruit course (fruit) · chapter 2 of 3: Common fruit',
      'state: 읽는 중',
      '', '## Goals (1)', '- Name five fruits',
      '', '## Read (1/3 done)',
      '- [x] Doe 2001, §2 (fruitBook2001: A Book of Fruit)',
      '- [ ] Week 2 video https://example.org/2',
      '- [ ] noSuchKey2020 (not in references.bib)',
      '', '## Do (1/2 done)', '- [ ] Draw an apple', '- [x] Buy a banana',
      '', '## Concept notes (5: missing 1 · empty 1 · draft 2 · checked 1)',
      '- [x] apple: checked', '- [ ] banana: draft', '- [ ] cherry: draft (changed after the user checked it)', '- [ ] date: empty', '- [ ] elder-berry: missing',
    ].join('\n'))
    expect(snapshot()).toEqual(before)
    expect(new Set(methods)).toEqual(new Set(['GET']))
    expect(isResearchWrite('study_chapter')).toBe(false)
  })

  it('finds the plan by title and the chapter by words of its title', async () => {
    expect((await call('study_chapter', { plan: 'fruit course', chapter: 'common FRUIT' })).text).toContain('chapter 2 of 3')
    expect((await call('study_chapter', { plan: 'fruit', chapter: '1' })).text).toContain('chapter 1 of 3: Introduction')
    const two = await call('study_chapter', { plan: 'fruit', chapter: 'common' })
    expect(two.error).toBe(true)
    expect(two.text).toBe('2 chapters of fruit match "common". Pass one number:\n2. Common fruit (읽는 중)\n3. Common errors (아직)')
  })

  it('without a chapter or a plan it lists what there is', async () => {
    expect((await call('study_chapter', { plan: 'fruit' })).text).toBe('Fruit course (fruit): 3 chapters. Pass chapter to read one.\n1. Introduction (아직)\n2. Common fruit (읽는 중)\n3. Common errors (아직)')
    expect((await call('study_chapter')).text).toBe('1 study plan(s). Pass plan to see its chapters.\n- fruit: Fruit course (0/3 chapters done)')
  })

  it('a missing plan or chapter is an error that says what exists', async () => {
    const plan = await call('study_chapter', { plan: 'rocks', chapter: 1 })
    expect(plan).toEqual({ error: true, text: 'No study plan "rocks". Plans:\n- fruit: Fruit course (0/3 chapters done)' })
    for (const chapter of [9, 0, 'rocks']) {
      const r = await call('study_chapter', { plan: 'fruit', chapter })
      expect(r.error).toBe(true)
      expect(r.text).toContain('Fruit course')
      expect(r.text).toContain('3. Common errors')
    }
  })
})
