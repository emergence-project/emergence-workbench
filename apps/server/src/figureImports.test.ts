// 라이브러리 › 작업물 › 프로젝트별 (12/9): 그림 형식인 작업물 목록과 공용 그림으로 가져오기 (figures.yaml의 from)
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const AGENT = { 'x-rw-agent': 'claude-code' }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>'
type Row = { rid: string; id: string; file: string; ext: string; kind: string; v: number; preview: string; pulled?: { id: string; v: number }; newer?: true }

function library(): string {
  const lib = path.join(tmp, 'fig-import-lib')
  fs.mkdirSync(path.join(lib, 'figures'), { recursive: true })
  fs.writeFileSync(path.join(lib, 'references.bib'), '')
  app.registry.setLibrary(lib)
  return lib
}
/** 대화가 파일을 건넨다 (같은 대화 · 같은 이름이면 새 판) */
async function hand(name: string, body: string, chat = 'chat-fig'): Promise<string> {
  fs.writeFileSync(path.join(repo, name), body)
  const r = await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: name, chat } })
  expect(r.statusCode).toBe(200)
  return r.json().output.id
}
const outputs = async (q = '') => ((await app.inject({ method: 'GET', url: `/api/figures/outputs${q}` })).json() as { outputs: Row[] }).outputs
const pull = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/figures/import', payload })

describe('라이브러리에서 작업물 가져오기', () => {
  it('그림 형식인 작업물만 보이고, 데이터 · 다른 파일 · 보관한 것은 뺀다', async () => {
    library()
    const svg = await hand('wheel.svg', SVG)
    const tikz = await hand('ring.tikz', '\\draw (0,0) circle (1);')
    await hand('table.csv', 'a,b\n1,2\n')
    await hand('report.md', '# 보고\n')
    await hand('anim.gif', 'GIF89a')
    const old = await hand('old.png', 'png')
    const hash = (await app.inject({ method: 'GET', url: `${R}/outputs/${old}` })).json().output.hash
    expect((await app.inject({ method: 'PATCH', url: `${R}/outputs/${old}`, payload: { baseHash: hash, state: 'archived' } })).statusCode).toBe(200)

    const rows = await outputs()
    expect(rows.map((r) => r.id).sort()).toEqual([svg, tikz].sort())
    expect(rows.find((r) => r.id === svg)).toMatchObject({ rid: 'sample-research', file: 'wheel.svg', ext: 'svg', kind: 'svg', v: 1, preview: 'image' })
    expect(rows.find((r) => r.id === tikz)).toMatchObject({ kind: 'tikz' })
    expect(rows.every((r) => !r.pulled)).toBe(true)
    expect(await outputs('?rid=sample-research')).toHaveLength(2)
    expect(await outputs('?rid=nope')).toEqual([])
  })

  it('가져오면 파일을 복사하고 figures.yaml에 이름 · 설명 · from을 적는다. 새 판이 오면 newer, replace로 바꾼다', async () => {
    const lib = library()
    const meta = path.join(lib, 'figures', 'figures.yaml')
    fs.writeFileSync(meta, '# 공용 그림\nother.svg: { name: 다른 그림, extra: keep }\n')
    const id = (await outputs()).find((r) => r.file === 'wheel.svg')!.id
    const r = await pull({ rid: 'sample-research', output: id, name: '바퀴', description: '바퀴 그래프' })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toEqual({ id: 'library/wheel.svg' })
    expect(fs.readFileSync(path.join(lib, 'figures', 'wheel.svg'), 'utf8')).toBe(SVG)
    const text = fs.readFileSync(meta, 'utf8')
    expect(text).toContain('# 공용 그림')
    expect(YAML.parse(text)).toEqual({ 'other.svg': { name: '다른 그림', extra: 'keep' }, 'wheel.svg': { name: '바퀴', description: '바퀴 그래프', from: { project: 'sample-research', output: id, v: 1 } } })
    expect((await outputs()).find((x) => x.id === id)).toMatchObject({ pulled: { id: 'library/wheel.svg', v: 1 } })
    expect((await outputs()).find((x) => x.id === id)?.newer).toBeUndefined()
    // 공용 그림 목록에도 보인다
    expect(((await app.inject({ method: 'GET', url: '/api/figures' })).json().figures as { id: string; name: string }[]).find((f) => f.id === 'library/wheel.svg')?.name).toBe('바퀴')

    // 같은 대화가 새 판을 건넴 → newer
    await hand('wheel.svg', SVG.replace('r="4"', 'r="2"'))
    expect((await outputs()).find((x) => x.id === id)).toMatchObject({ v: 2, pulled: { v: 1 }, newer: true })
    // replace 없이 다시 가져오면 409, replace면 덮고 from.v를 고친다
    const again = await pull({ rid: 'sample-research', output: id, name: '바퀴' })
    expect(again.statusCode).toBe(409)
    expect(again.json().error).toContain('공용 그림 바꾸기')
    expect((await pull({ rid: 'sample-research', output: id, name: '바퀴', replace: true })).statusCode).toBe(200)
    expect(fs.readFileSync(path.join(lib, 'figures', 'wheel.svg'), 'utf8')).toContain('r="2"')
    const after = YAML.parse(fs.readFileSync(meta, 'utf8'))['wheel.svg']
    expect(after).toEqual({ name: '바퀴', description: '바퀴 그래프', from: { project: 'sample-research', output: id, v: 2 } })
    expect((await outputs()).find((x) => x.id === id)).toMatchObject({ pulled: { v: 2 } })
    expect((await outputs()).find((x) => x.id === id)?.newer).toBeUndefined()
    // 같은 작업물을 다른 파일 이름으로 또 가져오지는 않는다
    expect((await pull({ rid: 'sample-research', output: id, file: 'wheel-2.svg', name: '바퀴 2', replace: true })).statusCode).toBe(409)
  })

  it('다른 곳에서 온 같은 이름의 그림과는 부딪혀 409, 다른 파일 이름이면 가져온다', async () => {
    const lib = library()
    fs.writeFileSync(path.join(lib, 'figures', 'Ring.tikz'), '\\draw (0,0) -- (1,1);')
    const id = (await outputs()).find((r) => r.file === 'ring.tikz')!.id
    const clash = await pull({ rid: 'sample-research', output: id, name: '고리', replace: true })
    expect(clash.statusCode).toBe(409)
    expect(clash.json().error).toContain('다른 파일 이름')
    expect(fs.readFileSync(path.join(lib, 'figures', 'Ring.tikz'), 'utf8')).toContain('-- (1,1)')
    // 디스크의 이름이 NFD여도(맥) NFC로 보낸 같은 이름과 부딪힌다
    fs.writeFileSync(path.join(lib, 'figures', '고리.tikz'.normalize('NFD')), '\\draw (0,0) -- (2,2);')
    const nfd = await pull({ rid: 'sample-research', output: id, file: '고리.tikz'.normalize('NFC'), name: '고리' })
    expect(nfd.statusCode).toBe(409)
    expect(fs.readFileSync(path.join(lib, 'figures', '고리.tikz'.normalize('NFD')), 'utf8')).toContain('-- (2,2)')
    // 확장자가 다르면 거절
    expect((await pull({ rid: 'sample-research', output: id, file: 'ring-2.png', name: '고리' })).statusCode).toBe(400)
    const ok = await pull({ rid: 'sample-research', output: id, file: 'ring-2.tikz', name: '고리' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().id).toBe('library/ring-2.tikz')
    expect(YAML.parse(fs.readFileSync(path.join(lib, 'figures', 'figures.yaml'), 'utf8'))['ring-2.tikz'].from).toEqual({ project: 'sample-research', output: id, v: 1 })
  })

  it('그림 형식이 아닌 작업물(gif · csv)은 400, 이름에 [ ] | #는 400, 없는 작업물은 404', async () => {
    library()
    const all = ((await app.inject({ method: 'GET', url: `${R}/outputs` })).json().outputs as { id: string; name: string }[])
    const gif = all.find((o) => o.name === 'anim.gif')!.id
    const csv = all.find((o) => o.name === 'table.csv')!.id
    expect((await pull({ rid: 'sample-research', output: gif, name: 'x' })).statusCode).toBe(400)
    expect((await pull({ rid: 'sample-research', output: csv, name: 'x' })).statusCode).toBe(400)
    const png = await hand('dot.png', 'png')
    expect((await pull({ rid: 'sample-research', output: png, name: 'a|b' })).statusCode).toBe(400)
    expect(fs.existsSync(path.join(tmp, 'fig-import-lib', 'figures', 'dot.png'))).toBe(false)
    expect((await pull({ rid: 'sample-research', output: '2020-01-01-nope', name: 'x' })).statusCode).toBe(404)
  })
})
