import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { AgentEditStore, carryUserEdits, diffBlocks, joinBlocks, sectionAt, splitBlocks, withContext, withSections } from './agentEdits.js'
import { buildApp } from './app.js'
import { bodyHash } from './conceptNotes.js'
import { fixture } from './testkit.js'

// 여기서는 에이전트가 쓴 문단의 검토(기준판 · 승인 · 되돌리기 · 묻기)를 본다: 문단은 모두 에이전트 것으로 둔다.
// 누구의 문단인지 가르는 것(git 이력 · 주인을 모를 때)은 agentSuggest · conceptSuggest · ownerUnknown 시험이 본다
vi.mock('./agentSuggest.js', async (orig) => ({ ...(await orig<typeof import('./agentSuggest.js')>()), humanBlocks: async () => new Set<string>() }))

describe('문단 나누기와 비교', () => {
  it('조각을 이어 붙이면 원래 글과 같다', () => {
    const text = '# T\n\nOne\nline two\n\n\n- a\n\n- b\n\n```\nx\n\ny\n```\n\n$$\na\n\nb\n$$\n\n\\begin{align}\nx\n\ny\n\\end{align}\n\nlast'
    const b = splitBlocks(text)
    expect(b.join('')).toBe(text)
    expect(b.map((x) => x.trim())).toEqual(['# T', 'One\nline two', '- a\n\n- b', '```\nx\n\ny\n```', '$$\na\n\nb\n$$', '\\begin{align}\nx\n\ny\n\\end{align}', 'last'])
    expect(joinBlocks(b)).toBe(text)
  })
  it('짝 없는 $$ 하나가 그 뒤 전체를 한 조각으로 만들지 않는다', () => {
    const text = 'A\n\nprice $$5\n\nB\n\nC\n\n$$\nx\n\ny\n$$\n\nD\n'
    const ok = splitBlocks('A\n\n$$\nx\n\ny\n$$\n\nD\n')
    expect(ok.map((x) => x.trim())).toEqual(['A', '$$\nx\n\ny\n$$', 'D'])
    const b = splitBlocks('A\n\nprice $$5\n\nB\n\nC\n')
    expect(b.join('')).toBe('A\n\nprice $$5\n\nB\n\nC\n')
    expect(b.map((x) => x.trim())).toEqual(['A', 'price $$5', 'B', 'C'])
    expect(splitBlocks(text).join('')).toBe(text)
  })
  it('바뀐 곳마다 든 절을 붙인다 (머리말 · 코드 울타리의 # 줄은 빼고, 노트 제목은 아래 단계가 있으면 뺀다)', () => {
    expect(sectionAt('---\n# comment\nid: x\n---\n# Note\n\n## Setup\n\n```\n# not a head\n```\n\n### Symbols\n\ntext\n')).toBe('Setup › Symbols')
    expect(sectionAt('# Note\n\nintro\n')).toBe('Note')
    expect(sectionAt('intro\n')).toBeUndefined()
    expect(sectionAt('\\section{Setup}\n\\subsection{Gauge $\\{x\\}$}\n\n')).toBe('Setup › Gauge $\\{x\\}$')
    expect(sectionAt('## A\n\n### B\n\n## C\n\n')).toBe('C')
    expect(sectionAt('## Progress \\label{sec: progress}\n\ntext\n')).toBe('Progress')
    const base = splitBlocks('# T\n\n## Setup\n\nold\n\n## Open\n\ngone\n')
    const cur = splitBlocks('# T\n\n## Setup\n\nnew\n\n## Open\n\n## Checks\n\nadded\n')
    const hunks = withSections(diffBlocks(base, cur), base, cur)
    expect(hunks.map((h) => [h.base, h.current, h.section])).toEqual([['old', 'new', 'Setup'], ['gone', '', 'Open'], ['', '## Checks', 'Checks'], ['', 'added', 'Checks']])
    const removed = withSections(diffBlocks(splitBlocks('## Open\n\ngone\n'), splitBlocks('## Open\n')), splitBlocks('## Open\n\ngone\n'), splitBlocks('## Open\n'))
    expect(removed.map((h) => [h.base, h.section])).toEqual([['gone', 'Open']])
  })
  it('깨진 고침 기록 파일은 덮어쓰지 않고 옆에 보관한다', () => {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-store-'))
    const file = path.join(dir, 'edits.json')
    fs.writeFileSync(file, '{"pending": [ broken')
    const store = new AgentEditStore(file)
    store.update((d) => { d.attempts.push({ at: 'now' } as never) })
    const kept = fs.readdirSync(dir).filter((n) => n.startsWith('edits.json.broken-'))
    expect(kept).toHaveLength(1)
    expect(fs.readFileSync(path.join(dir, kept[0]!), 'utf8')).toBe('{"pending": [ broken')
    expect(store.read().attempts).toHaveLength(1)
    fs.rmSync(dir, { recursive: true, force: true })
  })
  it('바뀐 곳만 묶는다', () => {
    const base = splitBlocks('A\n\nB\n\nC\n\nD\n')
    const cur = splitBlocks('A\n\nB2\n\nC\n\nD\n\nE\n')
    expect(diffBlocks(base, cur).map((h) => [h.base, h.current])).toEqual([['B', 'B2'], ['', 'E']])
  })
  it('붙은 고침도 문단 하나씩 나누고, 수가 다르면 닮은 문단끼리 짝짓는다', () => {
    const pairs = (a: string, b: string) => diffBlocks(splitBlocks(a), splitBlocks(b)).map((h) => [h.base, h.current])
    // 붙은 두 문단을 고침: 따로 승인할 수 있게 둘
    expect(pairs('A\n\nB\n\nC\n\nD\n', 'A\n\nB2\n\nC2\n\nD\n')).toEqual([['B', 'B2'], ['C', 'C2']])
    // 새 문단을 앞에 넣고 다음 문단을 고침: 새 문단과 고친 문단
    expect(pairs('A\n\nThe state is a chain.\n\nD\n', 'A\n\nA new remark.\n\nThe state is exactly a chain.\n\nD\n'))
      .toEqual([['', 'A new remark.'], ['The state is a chain.', 'The state is exactly a chain.']])
    // 닮은 것이 없으면 지운 문단과 새 문단
    expect(pairs('A\n\nold words\n\nD\n', 'A\n\nfresh one\n\nfresh two\n\nD\n')).toEqual([['old words', ''], ['', 'fresh one'], ['', 'fresh two']])
  })
  it('바뀐 곳마다 앞뒤의 바뀌지 않은 문단을 붙인다 (붙은 바뀐 곳 쪽과 머리말은 없음)', () => {
    const base = splitBlocks('---\nid: x\n---\n\nA\n\nB\n\nC\n\nD\n')
    const cur = splitBlocks('---\nid: x\n---\n\nA2\n\nB2\n\nC\n\nD\n\nE\n')
    const hunks = withContext(diffBlocks(base, cur), cur)
    expect(hunks.map((h) => [h.current, h.prev, h.next])).toEqual([['A2', undefined, undefined], ['B2', undefined, 'C'], ['E', 'D', undefined]])
  })
  it('에이전트가 쓴 뒤 사용자가 고친 것은 기준판으로 옮기고, 에이전트 문단을 다시 고친 것은 yours로 남긴다', () => {
    // 에이전트: B → B2, 한 문단 더함(X). 사용자: D → D2, 맨 앞에 Z, B2 → B3
    const p = { base: 'A\n\nB\n\nC\n\nD\n', after: 'A\n\nB2\n\nX\n\nC\n\nD\n' }
    const r = carryUserEdits(p, 'Z\n\nA\n\nB3\n\nX\n\nC\n\nD2\n')!
    expect(r.base).toBe('Z\n\nA\n\nB\n\nC\n\nD2\n')
    expect(r.yours).toEqual(['B3'])
    expect(carryUserEdits(p, p.after)).toBeNull()
    expect(carryUserEdits({ base: p.base }, 'anything')).toBeNull()
  })
})

describe('에이전트 고침 API', () => {
  let tmp: string
  let lib: string
  let repo: string
  let app: ReturnType<typeof buildApp>
  const RID = 'sample-research'
  const concept = (id: string, fm: Record<string, unknown>, body: string) => fs.writeFileSync(path.join(lib, 'concepts', `${id}.md`), `---\n${YAML.stringify(fm)}---\n${body}`)
  const conceptHash = async (id: string) => (await app.inject({ method: 'GET', url: `/api/concepts/${id}` })).json().hash as string
  const write = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/agent-edits/write', payload })
  const review = async (key: string) => (await app.inject({ method: 'GET', url: `/api/agent-edits/review?key=${encodeURIComponent(key)}` })).json().review
  const decideOn = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/agent-edits/review', payload })
  const noteFile = 'workbench/notes/work/note.md'
  const noteText = () => fs.readFileSync(path.join(repo, noteFile), 'utf8')
  const fileHash = async () => (await app.inject({ method: 'GET', url: `/api/agent-edits/review?key=${encodeURIComponent(`note:${RID}:${noteFile}`)}` })).json().review?.hash as string

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-edits-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    concept('draft', { title: 'Draft' }, '# Draft\n\nFirst paragraph.\n\nSecond paragraph.\n')
    const okBody = '# Done\n\nChecked text.\n'
    concept('done', { title: 'Done', checked: { at: '2026-10-01', hash: bodyHash(okBody) } }, okBody)
    concept('locked', { title: 'Locked', locked: true }, '# Locked\n\nText.\n')
    repo = path.join(tmp, RID)
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'workbench/notes/work'), { recursive: true })
    fs.writeFileSync(path.join(repo, noteFile), '# Work\n\nAlpha.\n\nBeta.\n\nGamma.\n')
    fs.mkdirSync(path.join(repo, 'workbench/notes/solved'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'workbench/notes/solved/note.md'), '# Solved\n\nKept.\n')
    fs.writeFileSync(path.join(repo, 'workbench/notes/solved/note.yaml'), 'state: done\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('작업 중인 개념노트는 바로 쓰고 기준판과 바뀐 곳을 보인다', async () => {
    const res = await write({ target: { kind: 'concept', id: 'draft' }, baseHash: await conceptHash('draft'), edits: [{ old: 'Second paragraph.', new: 'Second paragraph, revised.' }], agent: 'claude', summary: 'tighten' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ ok: true, changes: 1, key: 'concept:draft' })
    expect(fs.readFileSync(path.join(lib, 'concepts/draft.md'), 'utf8')).toContain('Second paragraph, revised.')
    const r = await review('concept:draft')
    expect(r.hunks).toHaveLength(1)
    expect(r.hunks[0]).toMatchObject({ base: 'Second paragraph.', current: 'Second paragraph, revised.' })
    expect(r.notes).toEqual(['tighten'])
    expect(r.agents).toEqual(['claude'])
    const list = (await app.inject({ method: 'GET', url: '/api/agent-edits?scope=library' })).json()
    expect(list.reviews).toMatchObject([{ key: 'concept:draft', changes: 1, title: 'Draft', agents: ['claude'] }])
    // 다른 에이전트가 이어 고치면 고친 에이전트가 모두 남는다
    await write({ target: { kind: 'concept', id: 'draft' }, baseHash: r.hash, edits: [{ old: 'paragraph, revised.', new: 'paragraph, revised again.' }], agent: 'codex' })
    expect((await review('concept:draft')).agents).toEqual(['claude', 'codex'])
    const r2 = await review('concept:draft')
    // 승인하면 기준판이 지금 글이 되고 검토가 닫힌다 (파일은 그대로)
    const ok = await decideOn({ key: 'concept:draft', hash: r2.hash, hunk: r2.hunks[0].id, action: 'accept' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().review).toBeNull()
    expect(fs.readFileSync(path.join(lib, 'concepts/draft.md'), 'utf8')).toContain('Second paragraph, revised again.')
  })

  it('검토를 기다리던 개념노트를 잠그면 검토가 닫힌다', async () => {
    concept('tolock', { title: 'To lock' }, '# To lock\n\nOne.\n')
    expect((await write({ target: { kind: 'concept', id: 'tolock' }, baseHash: await conceptHash('tolock'), edits: [{ old: 'One.', new: 'Two.' }] })).statusCode).toBe(200)
    concept('tolock', { title: 'To lock', locked: true }, '# To lock\n\nTwo.\n')
    const list = (await app.inject({ method: 'GET', url: '/api/agent-edits?scope=library' })).json()
    expect(list.reviews.map((r: { key: string }) => r.key)).not.toContain('concept:tolock')
    expect(await review('concept:tolock')).toBeNull()
  })

  it('되돌리기는 그 문단만 기준판 글로, 직접 고치기는 사용자 글로 바꾼다', async () => {
    const key = `note:${RID}:${noteFile}`
    const target = { kind: 'note', rid: RID, file: noteFile }
    const first = await write({ target, baseHash: (await app.inject({ method: 'GET', url: `/api/researches/${RID}/notes` })).json() && hashOfFile(), edits: [{ old: 'Alpha.', new: 'Alpha!' }, { old: 'Gamma.', new: 'Gamma?' }] })
    expect(first.statusCode).toBe(200)
    // 다른 쓰기가 끼어도 기준판은 처음 것 그대로. 붙은 바뀐 곳도 문단마다 따로다
    expect((await write({ target, baseHash: hashOfFile(), edits: [{ old: 'Beta.', new: 'Beta.\n\nNew paragraph.' }] })).json().changes).toBe(3)
    let r = await review(key)
    expect(r.hunks.map((h: { base: string; current: string }) => [h.base, h.current])).toEqual([['Alpha.', 'Alpha!'], ['', 'New paragraph.'], ['Gamma.', 'Gamma?']])
    expect(r.hunks.map((h: { prev?: string; next?: string }) => [h.prev, h.next])).toEqual([[undefined, 'Beta.'], ['Beta.', undefined], [undefined, undefined]])
    // 되돌리기: Alpha만
    r = (await decideOn({ key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })).json().review
    expect(noteText()).toBe('# Work\n\nAlpha.\n\nBeta.\n\nNew paragraph.\n\nGamma?\n')
    expect(r.hunks).toHaveLength(2)
    // 낡은 hash는 409
    expect((await decideOn({ key, hash: 'old', hunk: r.hunks[0].id, action: 'accept' })).statusCode).toBe(409)
    // 직접 고치기: 사용자 글로 바꾸고 그 글을 승인한다. 붙은 Gamma는 따로 남는다
    r = (await decideOn({ key, hash: r.hash, hunk: r.hunks[0].id, action: 'edit', text: 'User paragraph.' })).json().review
    expect(r.hunks.map((h: { base: string; current: string }) => [h.base, h.current])).toEqual([['Gamma.', 'Gamma?']])
    r = (await decideOn({ key, hash: r.hash, hunk: r.hunks[0].id, action: 'accept' })).json().review
    expect(r).toBeNull()
    expect(noteText()).toBe('# Work\n\nAlpha.\n\nBeta.\n\nUser paragraph.\n\nGamma?\n')
    // 마지막 문단 되돌리기: 파일 끝 모양을 지킨다
    await write({ target, baseHash: hashOfFile(), edits: [{ old: 'Gamma?', new: 'Gamma!' }, { old: 'Beta.', new: 'Beta!' }] })
    r = await review(key)
    r = (await decideOn({ key, hash: r.hash, hunk: r.hunks[1].id, action: 'revert' })).json().review
    expect(noteText()).toBe('# Work\n\nAlpha.\n\nBeta!\n\nUser paragraph.\n\nGamma?\n')
    r = (await decideOn({ key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })).json().review
    expect(r).toBeNull()
    expect(noteText()).toBe('# Work\n\nAlpha.\n\nBeta.\n\nUser paragraph.\n\nGamma?\n')
    expect(await fileHash()).toBeUndefined()
  })

  it('에이전트가 쓴 뒤 사용자가 고친 문단은 바뀐 곳에 넣지 않고, 되돌리기가 사용자 글을 지우지 않는다', async () => {
    const file = 'workbench/notes/mine/note.md'
    fs.mkdirSync(path.join(repo, 'workbench/notes/mine'), { recursive: true })
    fs.writeFileSync(path.join(repo, file), '# User\n\nOne.\n\nTwo.\n\nThree.\n')
    const key = `note:${RID}:${file}`
    const target = { kind: 'note', rid: RID, file }
    const text = () => fs.readFileSync(path.join(repo, file), 'utf8')
    const hash = () => hashOfFile(file)
    expect((await write({ target, baseHash: hash(), edits: [{ old: 'One.', new: 'One!' }] })).statusCode).toBe(200)
    // 사용자가 앱 편집기에서 Three를 고친다 (에이전트 쓰기가 아님)
    fs.writeFileSync(path.join(repo, file), text().replace('Three.', 'Three, mine.'))
    let r = await review(key)
    expect(r.hunks.map((h: { base: string; current: string }) => [h.base, h.current])).toEqual([['One.', 'One!']])
    r = (await decideOn({ key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })).json().review
    expect(r).toBeNull()
    expect(text()).toBe('# User\n\nOne.\n\nTwo.\n\nThree, mine.\n')
    // 에이전트가 고친 문단을 사용자가 다시 고쳤으면 되돌리지 않는다
    await write({ target, baseHash: hash(), edits: [{ old: 'Two.', new: 'Two!' }] })
    fs.writeFileSync(path.join(repo, file), text().replace('Two!', 'Two, mine.'))
    r = await review(key)
    expect(r.hunks.map((h: { base: string; current: string }) => [h.base, h.current])).toEqual([['Two.', 'Two, mine.']])
    expect((await decideOn({ key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })).statusCode).toBe(409)
    expect(text()).toContain('Two, mine.')
    expect((await decideOn({ key, hash: r.hash, hunk: r.hunks[0].id, action: 'accept' })).json().review).toBeNull()
  })

  it('검토할 노트의 수: 한 노트의 일부만 정하면 그대로, 모두 정하면 1 줄고, 화면이 받는 목록의 노트 수와 같다', async () => {
    const file = 'workbench/notes/count/note.md'
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
    fs.writeFileSync(path.join(repo, file), '# Count\n\nOne.\n\nTwo.\n')
    const badge = async () => (await app.inject({ method: 'GET', url: '/api/research-issues' })).json().edits[RID] ?? 0
    const listed = async () => {
      const l = (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${RID}` })).json()
      return new Set([...l.reviews, ...l.attempts, ...l.suggestions].map((x: { key: string }) => x.key)).size
    }
    const start = await badge()
    const res = await write({ target: { kind: 'note', rid: RID, file }, baseHash: hashOfFile(file), edits: [{ old: 'One.', new: 'One!' }, { old: 'Two.', new: 'Two!' }] })
    expect([await badge(), await listed()]).toEqual([start + 1, start + 1])
    let r = await review(res.json().key)
    expect(r.hunks).toHaveLength(2)
    r = (await decideOn({ key: r.key, hash: r.hash, hunk: r.hunks[0].id, action: 'accept' })).json().review
    expect([await badge(), await listed()]).toEqual([start + 1, start + 1])
    expect((await decideOn({ key: r.key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })).json().review).toBeNull()
    expect([await badge(), await listed()]).toEqual([start, start])
  })

  it('확인된 노트는 파일을 바꾸지 않고 제안으로 남긴다. 요청이 approved를 보내도 같다', async () => {
    const target = { kind: 'concept', id: 'done' }
    const res = await write({ target, baseHash: await conceptHash('done'), edits: [{ old: 'Checked text.', new: 'Changed text.' }], summary: 'fix typo', approved: true })
    expect(res.json()).toMatchObject({ ok: true, changes: 0, suggested: 1 })
    expect(fs.readFileSync(path.join(lib, 'concepts/done.md'), 'utf8')).toContain('Checked text.')
    // 노트 상태 해결도 확인된 노트. 프로젝트의 정할 수에 든다
    const solved = await write({ target: { kind: 'note', rid: RID, file: 'workbench/notes/solved/note.md' }, baseHash: hashOf('# Solved\n\nKept.\n'), edits: [{ old: 'Kept.', new: 'X' }] })
    expect(solved.json()).toMatchObject({ suggested: 1 })
    const list = (await app.inject({ method: 'GET', url: '/api/agent-edits' })).json()
    expect(list.attempts).toEqual([])
    expect(list.suggestions).toMatchObject([{ key: 'concept:done', before: 'Checked text.', after: 'Changed text.' }, { before: 'Kept.', after: 'X' }])
    expect((await app.inject({ method: 'GET', url: '/api/research-issues' })).json().edits[RID]).toBe(1)
    for (const s of list.suggestions) await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: false } })
  })

  it.each(['accept', 'revert', 'edit'] as const)('에이전트 쓰기와 %s 결정 직후 STATUS가 바뀐다 (파일 감시 없이)', async (action) => {
    const research = path.join(repo, 'workbench/research.yaml')
    const original = fs.readFileSync(research, 'utf8')
    fs.writeFileSync(research, `${original}\nagent-status: true\n`)
    try {
      const file = `workbench/notes/status-${action}/note.md`
      fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
      fs.writeFileSync(path.join(repo, file), '# Status\n\nBefore.\n')
      const target = { kind: 'note', rid: RID, file }
      const res = await write({ target, baseHash: hashOfFile(file), edits: [{ old: 'Before.', new: 'After.' }], agent: 'codex' })
      expect(res.statusCode).toBe(200)
      const statusFile = path.join(repo, 'workbench/STATUS.md')
      const before = fs.readFileSync(statusFile, 'utf8')
      expect(before).toContain(`**status-${action}** — \`${file}\` · 바뀐 곳 1 · 에이전트 codex`)
      const preview = (await app.inject({ method: 'GET', url: `/api/researches/${RID}/agent-status` })).json().markdown
      expect(preview).toContain(`**status-${action}** — \`${file}\` · 바뀐 곳 1`)
      const r = await review(res.json().key)
      const changed = await decideOn({ key: r.key, hash: r.hash, hunk: r.hunks[0].id, action, ...(action === 'edit' ? { text: 'User.' } : {}) })
      expect(changed.statusCode).toBe(200)
      const after = fs.readFileSync(statusFile, 'utf8')
      expect(after).not.toContain(`**status-${action}** — \`${file}\` · 바뀐 곳`)
      expect(hashOfFile(file)).toBe(hashOf(action === 'accept' ? '# Status\n\nAfter.\n' : action === 'revert' ? '# Status\n\nBefore.\n' : '# Status\n\nUser.\n'))
      if (action === 'revert') expect(after).toContain('에이전트 고침 되돌림 · codex · "After.…"')
    } finally { fs.writeFileSync(research, original) }
  })

  it('예전에 남은 쓰기 시도는 그대로 보이고, 지우면 STATUS에서도 바로 빠진다', async () => {
    const research = path.join(repo, 'workbench/research.yaml')
    const original = fs.readFileSync(research, 'utf8')
    const statusFile = path.join(repo, 'workbench/STATUS.md')
    const target = { kind: 'note' as const, rid: RID, file: 'workbench/notes/solved/note.md' }, key = `note:${RID}:${target.file}`
    new AgentEditStore(AgentEditStore.fileFor(path.join(tmp, 'config'), lib)).update((d) => { d.attempts.push({ key, target, title: 'solved', at: '2026-12-01T00:00:00Z', agent: 'codex' }) })
    fs.writeFileSync(research, `${original}\nagent-status: true\n`)
    try {
      expect((await app.inject({ method: 'GET', url: `/api/researches/${RID}/agent-status` })).json().markdown).toContain('- 허락 대기: **solved**')
      expect((await app.inject({ method: 'DELETE', url: `/api/agent-edits/attempts?key=${encodeURIComponent(key)}` })).statusCode).toBe(200)
      expect(fs.readFileSync(statusFile, 'utf8')).not.toContain('- 허락 대기: **solved**')
    } finally { fs.writeFileSync(research, original) }
  })

  it('노트 되돌림은 일지에, 개념노트는 일지 없이 남긴다', async () => {
    const targets = [
      { kind: 'note' as const, rid: RID, file: noteFile },
      { kind: 'concept' as const, id: 'revert-log' },
    ]
    concept('revert-log', { title: 'Revert' }, '# Revert\n\nOriginal.\n')
    const wb = new Workbench(path.join(repo, 'workbench'))
    const excerpt = '가'.repeat(70)
    for (const target of targets) {
      const before = wb.recentJournal(365).filter((e) => e.text.startsWith('에이전트 고침 되돌림')).length
      const res = await write({ target, baseHash: target.kind === 'note' ? hashOfFile(target.file) : await conceptHash(target.id), edits: [{ old: target.kind === 'note' && target.file === noteFile ? 'Alpha.' : 'Original.', new: excerpt }], agent: 'codex' })
      expect(res.statusCode).toBe(200)
      let r = await review(res.json().key)
      await write({ target, baseHash: r.hash, edits: [{ old: excerpt, new: excerpt + '\nline two' }], agent: 'claude-code' })
      r = await review(res.json().key)
      const done = await decideOn({ key: r.key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })
      expect(done.statusCode).toBe(200)
      const entries = wb.recentJournal(365).filter((e) => e.text.startsWith('에이전트 고침 되돌림'))
      expect(entries.length).toBe(before + (target.kind === 'note' ? 1 : 0))
      if (target.kind === 'note') {
        expect(entries[0]).toMatchObject({ kind: 'status', target: noteFile, text: `에이전트 고침 되돌림 · codex, claude-code · "${'가'.repeat(60)}…"` })
      }
    }
  })

  it('일지 쓰기 실패가 되돌림 성공을 취소하지 않는다', async () => {
    const file = 'workbench/notes/log-failure/note.md'
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
    fs.writeFileSync(path.join(repo, file), '# Failure\n\nOriginal.\n')
    const res = await write({ target: { kind: 'note', rid: RID, file }, baseHash: hashOfFile(file), edits: [{ old: 'Original.', new: 'Changed.' }] })
    const r = await review(res.json().key)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const append = vi.spyOn(Workbench.prototype, 'appendJournal').mockImplementation(() => { throw new Error('journal unavailable') })
    try {
      const done = await decideOn({ key: r.key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })
      expect(done.statusCode).toBe(200)
      expect(done.json().review).toBeNull()
      expect(fs.readFileSync(path.join(repo, file), 'utf8')).toContain('Original.')
      expect(log).toHaveBeenCalledWith('[agent-edits] 되돌림 일지 기록 실패', expect.any(Error))
    } finally { append.mockRestore(); log.mockRestore() }
  })

  it('원고 · 맞지 않는 old는 거절한다', async () => {
    expect((await write({ target: { kind: 'note', rid: RID, file: 'src/main.tex' }, baseHash: 'x', edits: [{ old: 'a', new: 'b' }] })).statusCode).toBe(404)
    const h = await conceptHash('draft')
    expect((await write({ target: { kind: 'concept', id: 'draft' }, baseHash: h, edits: [{ old: 'paragraph', new: 'b' }] })).statusCode).toBe(400)
    expect((await write({ target: { kind: 'concept', id: 'draft' }, baseHash: 'stale', edits: [{ old: 'First', new: 'b' }] })).statusCode).toBe(409)
  })

  it('목록과 정하기는 기다리는 노트마다 프로젝트의 모든 노트 파일을 다시 읽지 않는다', async () => {
    // STATUS.md를 다시 쓰는 읽기(요약 전체)는 세지 않는다: 여기서 보는 것은 목록과 정하기가 하는 읽기다
    const research = path.join(repo, 'workbench/research.yaml'), original = fs.readFileSync(research, 'utf8')
    fs.writeFileSync(research, `${original}\nagent-status: false\n`)
    const files = ['p1', 'p2', 'p3'].map((n) => `workbench/notes/${n}/note.md`)
    for (const f of files) {
      fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true })
      fs.writeFileSync(path.join(repo, f), '# P\n\nOne.\n\nTwo.\n')
      expect((await write({ target: { kind: 'note', rid: RID, file: f }, baseHash: hashOfFile(f), edits: [{ old: 'One.', new: 'One!' }] })).statusCode).toBe(200)
    }
    const keys = files.map((f) => `note:${RID}:${f}`)
    // 검토와 상관없는 노트 하나를 읽은 횟수를 센다
    const other = path.join(repo, 'workbench/notes/solved/note.md')
    const read = vi.spyOn(fs, 'readFileSync')
    const reads = () => read.mock.calls.filter(([f]) => f === other).length
    const list = async () => (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${RID}` })).json().reviews as { key: string; title: string; changes: number }[]
    try {
      const mine = (await list()).filter((r) => keys.includes(r.key))
      expect(mine.map((r) => [r.key, r.changes])).toEqual(keys.map((k) => [k, 1]))
      // 예전에는 기다리는 노트 수만큼(여기서는 3번 넘게) 읽었다. 이제 변경 도장이 달라졌을 때 한 번뿐이다
      expect(reads()).toBeLessThanOrEqual(1)
      // 바뀐 것이 없으면 다시 읽지 않는다
      read.mockClear()
      await list()
      expect(reads()).toBe(0)
      // 파일이 바뀌면 다음 목록에 보인다: 본문은 늘 파일에서 읽는다 (바깥에서 되돌린 노트는 목록에서 빠진다)
      fs.writeFileSync(path.join(repo, files[1]!), '# P\n\nOne.\n\nTwo.\n')
      expect((await list()).map((r) => r.key)).not.toContain(keys[1])
      // 노트 이름(note.yaml)은 캐시의 변경 도장이 다시 확인되면(1초 간격) 새 값으로 보인다
      fs.writeFileSync(path.join(repo, 'workbench/notes/p1/note.yaml'), 'name: Renamed\n')
      const later = Date.now() + 5000
      const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
      try { expect((await list()).find((r) => r.key === keys[0])?.title).toBe('Renamed') } finally { clock.mockRestore() }
      // 정하기 한 번: 쓰기 전에 한 번, 쓴 뒤에 한 번 (예전에는 다섯 번)
      const r = await review(keys[2]!)
      read.mockClear()
      expect((await decideOn({ key: r.key, hash: r.hash, hunk: r.hunks[0].id, action: 'revert' })).json().review).toBeNull()
      expect(reads()).toBeLessThanOrEqual(2)
      expect(fs.readFileSync(path.join(repo, files[2]!), 'utf8')).toBe('# P\n\nOne.\n\nTwo.\n')
    } finally { read.mockRestore(); fs.writeFileSync(research, original) }
  })

  function hashOfFile(file = noteFile): string { return hashOf(fs.readFileSync(path.join(repo, file), 'utf8')) }
})

import { hashOf } from './fsutil.js'
import { Workbench } from './workbench.js'
