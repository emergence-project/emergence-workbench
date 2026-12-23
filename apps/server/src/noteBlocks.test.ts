// 노트의 블록 (명세 123): 프로젝트의 블록 목록, 이름표 붙이기, 끼워 넣은 블록의 PDF
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DocBlock } from '@rw/core/contract/docs'
import { buildApp } from './app.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const FACTS = 'workbench/notes/facts/note.md', MAIN = 'workbench/notes/main/note.md'
let a: ReturnType<typeof buildApp>, R = '', proj = ''
const file = (rel: string) => path.join(proj, rel)
const blocks = async () => (await a.inject({ method: 'GET', url: `${R}/docs/blocks` })).json().blocks as DocBlock[]
const mainTex = (zip: Buffer) => {
  const f = path.join(tmp, 'note-blocks.zip')
  fs.writeFileSync(f, zip)
  return execFileSync('unzip', ['-p', f, '*main.tex'], { encoding: 'utf8' })
}
const label = (b: Pick<DocBlock, 'doc' | 'n' | 'kind' | 'title' | 'body'>) => a.inject({ method: 'POST', url: `${R}/docs/blocks/label`, payload: { doc: b.doc, n: b.n, kind: b.kind, title: b.title, body: b.body } })

beforeAll(async () => {
  proj = makeRepo('note-blocks')
  const w = (rel: string, text: string) => { fs.mkdirSync(path.dirname(file(rel)), { recursive: true }); fs.writeFileSync(file(rel), text) }
  w(FACTS, '# Facts\n\n> [!theorem|blue] Strong subadditivity\n> $S(AB) \\ge S(B)$ [@lieb]\n> #entropy\n<!-- rw-claim: aa111 -->\n\n> [!lemma] Local\n> No label.\n')
  w('workbench/notes/facts/note.yaml', 'name: Entropy facts\n')
  w(MAIN, 'We use\n\n![[Entropy facts#^aa111]]\n\n![[Gone#^zz999]]\n')
  w('workbench/notes/main/note.yaml', 'name: Main note\n')
  w('workbench/research.yaml', 'title: Blocks\n')
  a = buildApp({ configDir: path.join(tmp, 'config-note-blocks') })
  R = `/api/researches/${(await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).json().id}`
})

describe('노트의 블록 (명세 123)', () => {
  it('프로젝트의 모든 Markdown 노트에서 블록을 노트 이름과 함께 준다', async () => {
    expect(await blocks()).toEqual([
      { doc: FACTS, note: 'Entropy facts', n: 0, kind: 'theorem', color: 'blue', title: 'Strong subadditivity', label: 'aa111', tags: ['entropy'], body: '$S(AB) \\ge S(B)$ [@lieb]', line: 3, key: expect.any(String) },
      { doc: FACTS, note: 'Entropy facts', n: 1, kind: 'lemma', title: 'Local', tags: [], body: 'No label.', line: 8, key: expect.any(String) },
    ])
  })

  it('이름표를 붙이고 나머지 글자는 그대로 둔다. 이미 있으면 그것을 준다', async () => {
    const before = fs.readFileSync(file(FACTS), 'utf8')
    const lemma = (await blocks())[1]!
    const made = (await label(lemma)).json().label as string
    expect(made).toMatch(/^[a-z0-9]{5}$/)
    expect(fs.readFileSync(file(FACTS), 'utf8')).toBe(`${before.trimEnd()}\n<!-- rw-claim: ${made} -->\n`)
    expect((await label(lemma)).json().label).toBe(made)
    expect((await blocks())[1]!.label).toBe(made)
  })

  it('그 사이 바뀐 블록은 409, 잠긴 노트는 423이고 파일은 그대로다', async () => {
    const t = (await blocks())[0]!
    fs.appendFileSync(file(FACTS), '\n> [!lemma] New\n> N.\n')
    const now = fs.readFileSync(file(FACTS), 'utf8')
    expect((await label({ ...t, body: 'other' })).statusCode).toBe(409)
    fs.appendFileSync(file('workbench/notes/facts/note.yaml'), 'locked: true\n')
    expect((await label({ doc: FACTS, n: 2, kind: 'lemma', title: 'New', body: 'N.' })).statusCode).toBe(423)
    expect(fs.readFileSync(file(FACTS), 'utf8')).toBe(now)
    await expect.poll(async () => (await blocks())[2], { timeout: 10_000 }).toMatchObject({ title: 'New', locked: true })
  })

  it('내보낸 LaTeX에 원래 블록의 글이 theorem 환경으로 들어가고, 원래 노트를 고치면 바뀐다', async () => {
    const key = ((await a.inject({ method: 'GET', url: `${R}/manuscripts` })).json() as { key: string; name: string }[]).find((m) => m.name === 'Main note')!.key
    const tex = async () => mainTex((await a.inject({ method: 'GET', url: `${R}/export?ms=${encodeURIComponent(key)}` })).rawPayload)
    const first = await tex()
    expect(first).toContain('\\begin{theorem}[{Strong subadditivity}]')
    expect(first).toContain('\\cite{lieb}')
    expect(first).toMatch(/(?:블록을 찾을 수 없음|Block not found).*Gone/)
    fs.writeFileSync(file(FACTS), fs.readFileSync(file(FACTS), 'utf8').replace('S(AB)', 'S(ABC)'))
    expect(await tex()).toContain('S(ABC)')
  })
})
