import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ConceptList, ConceptMissing } from '@rw/core/contract/concepts'
import { buildApp } from './app.js'

const LONG = 'A sentence that is long enough to count as real prose for this note.'
const note = (title: string, body = LONG) => `---\ntitle: ${JSON.stringify(title)}\n---\n${body}\n`

/** 옵시디언과 같이 파일 이름으로 잇기 (명세 86 PR 3, 86-3) */
describe('옵시디언 링크 쓰기', () => {
  let tmp: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const put = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(lib, rel)), { recursive: true })
    fs.writeFileSync(path.join(lib, rel), text)
  }
  const links = async () => Object.fromEntries((await app.inject({ url: '/api/concepts/list' })).json<ConceptList>().items.map((r) => [r.id, r.link]))

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-links-'))
    lib = path.join(tmp, 'vault')
    put('concepts/alpha.md', note('Alpha'))
    // 같은 파일 이름 둘
    put('concepts/Graph.md', note('Graph'))
    put('topology/Graph.md', note('Graph (topology)'))
    // 파일 이름이 다른 노트의 제목이기도 한 노트
    put('concepts/beta.md', note('Bee'))
    put('주제/평면 그래프.md', note('Planar graph'))
    put('concepts/gamma.md', note('beta'))
    put('concepts/user.md', note('User', `${LONG} See [[Old name]] and [[Old name#Proof|the proof]].`))
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('[[ 자동완성의 링크 이름: 파일 이름, 같은 파일 이름이 또 있거나 다른 노트로 읽히면 경로', async () => {
    const l = await links()
    expect(l['alpha']).toBe('alpha')
    // concepts/ 아래 영문 이름은 예전 id(Graph)를 쓴다
    expect(l['Graph']).toBe('concepts/Graph')
    expect(l['topology/Graph']).toBe('topology/Graph')
    expect(l['gamma']).toBe('gamma')
    expect(l['beta']).toBe('concepts/beta')
    expect(l['주제/평면 그래프']).toBe('평면 그래프')
  })

  it('경로로 쓴 [[폴더/파일 이름]]은 그 노트를 가리킨다', async () => {
    const at = async (name: string) => (await app.inject({ url: `/api/concepts/missing?name=${encodeURIComponent(name)}` })).json<ConceptMissing>().note?.id
    expect(await at('topology/Graph')).toBe('topology/Graph')
    expect(await at('concepts/Graph')).toBe('Graph')
    expect(await at('concepts/beta')).toBe('beta')
    expect(await at('topology/Graph#Proof')).toBe('topology/Graph')
  })

  it('링크를 이 노트로 바꾸면 경로 이름을 쓰고, 보이는 글은 그대로', async () => {
    const m = (await app.inject({ url: `/api/concepts/missing?name=${encodeURIComponent('Old name')}` })).json<ConceptMissing>()
    const notes = Object.fromEntries(m.concepts.map((c) => [c.id, c.hash]))
    const r = await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Old name', to: 'topology/Graph', notes } })
    expect(r.statusCode, r.body).toBe(200)
    expect(fs.readFileSync(path.join(lib, 'concepts/user.md'), 'utf8')).toContain('See [[topology/Graph|Old name]] and [[topology/Graph#Proof|the proof]].')
  })

  it('새 노트의 파일 이름은 제목, 같은 이름의 노트가 있으면 그 노트, 이름이 겹치는 옛 .tex 파일이 있으면 뒤에 번호', async () => {
    const make = async (title: string) => (await app.inject({ method: 'POST', url: '/api/library/concepts', payload: { title } })).json().id as string
    expect(await make('Lie group: an intro?')).toBe('concepts/Lie group- an intro-')
    expect(fs.existsSync(path.join(lib, 'concepts', 'Lie group- an intro-.md'))).toBe(true)
    expect(await make('ALPHA')).toBe('alpha')
    fs.writeFileSync(path.join(lib, 'concepts', 'Old tex.tex'), '\\section{Another title}\n')
    expect(await make('old TEX')).toBe('concepts/old TEX 2')
    expect(await make('평면 그래프')).toBe('주제/평면 그래프')
    expect(await make('쌍대 그래프')).toBe('concepts/쌍대 그래프')
    // 링크에 못 쓰는 # ^ [ ]도 -로 (12/13)
    expect(await make('Kempe [draft] #2')).toBe('concepts/Kempe -draft- -2')
  })
})
