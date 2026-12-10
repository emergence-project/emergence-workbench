// 공용 그림으로 가져온 작업물의 쓰임 (명세 51 B): 그 그림을 ![[이름]]으로 넣은 노트 · 개념노트가 작업물의 쓰임이 된다
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const AGENT = { 'x-rw-agent': 'claude-code' }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>'
type Use = { kind: string; label: string; ref: string; rid?: string; via?: { id: string; name: string } }

async function hand(name: string): Promise<string> {
  fs.writeFileSync(path.join(repo, name), SVG)
  const r = await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: name, chat: 'chat-uses' } })
  expect(r.statusCode).toBe(200)
  return r.json().output.id
}
const one = async (id: string) => (await app.inject({ method: 'GET', url: `${R}/outputs/${id}` })).json().output as { hash: string; state: string; uses: Use[] }
function note(dir: string, title: string, body: string) {
  const d = path.join(repo, 'workbench', 'notes', dir)
  fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(d, 'note.yaml'), `name: ${title}\n`)
  fs.writeFileSync(path.join(d, 'note.md'), body)
}

describe('공용 그림으로 가져온 작업물의 쓰임', () => {
  it('가져온 그림을 넣은 노트 · 개념노트마다 쓰임 하나, 쓰이면 보관 · 삭제를 거절한다. 가져오지 않은 그림은 세지 않는다', async () => {
    const lib = path.join(tmp, 'uses-lib')
    fs.mkdirSync(path.join(lib, 'figures'), { recursive: true })
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'references.bib'), '')
    app.registry.setLibrary(lib)

    const wheel = await hand('wheel.svg')
    const other = await hand('other.svg')
    expect((await app.inject({ method: 'POST', url: '/api/figures/import', payload: { rid: 'sample-research', output: wheel, name: '바퀴' } })).statusCode).toBe(200)
    // other.svg와 같은 파일 이름의 공용 그림이지만 가져온 곳이 없다
    fs.writeFileSync(path.join(lib, 'figures', 'other.svg'), SVG)
    const meta = path.join(lib, 'figures', 'figures.yaml')
    fs.writeFileSync(meta, YAML.stringify({ ...YAML.parse(fs.readFileSync(meta, 'utf8')), 'other.svg': { name: '다른 그림' } }))

    note('wheel-a', '바퀴 노트', '![[바퀴]]\n\n다시 ![[바퀴|200]]\n')
    note('other-a', '다른 노트', '![[다른 그림]] ![[other]]\n')
    fs.writeFileSync(path.join(lib, 'concepts', 'wheel-graph.md'), '---\ntitle: 바퀴 그래프\n---\n\n![[wheel.svg]]\n')

    const o = await one(wheel)
    expect(o.state).toBe('used')
    expect(o.uses).toHaveLength(2)
    const via = { id: 'library/wheel.svg', name: '바퀴' }
    expect(o.uses).toContainEqual({ kind: 'note', label: '노트 「바퀴 노트」', ref: 'workbench/notes/wheel-a/note.md', via })
    expect(o.uses).toContainEqual({ kind: 'concept', label: '개념노트 「바퀴 그래프」', ref: 'wheel-graph', via })
    // 목록도 같은 쓰임
    const list = (await app.inject({ method: 'GET', url: `${R}/outputs` })).json().outputs as { id: string; uses: Use[] }[]
    expect(list.find((x) => x.id === wheel)?.uses).toHaveLength(2)

    const archive = await app.inject({ method: 'PATCH', url: `${R}/outputs/${wheel}`, payload: { baseHash: o.hash, state: 'archived' } })
    expect(archive.statusCode).toBe(400)
    const del = await app.inject({ method: 'DELETE', url: `${R}/outputs/${wheel}`, payload: { baseHash: o.hash } })
    expect(del.statusCode).toBe(400)
    expect(fs.existsSync(path.join(repo, 'workbench', 'outputs', wheel))).toBe(true)

    // 이 작업물에서 가져오지 않은 공용 그림을 넣은 노트는 세지 않는다
    expect((await one(other)).uses).toEqual([])

    // 프로젝트 전용 그림이 같은 이름이면 프로젝트 노트의 ![[바퀴]]는 그쪽을 가리킨다: 개념노트만 남는다
    const own = path.join(repo, 'workbench', 'figures')
    fs.mkdirSync(own, { recursive: true })
    fs.writeFileSync(path.join(own, '바퀴.svg'), SVG)
    expect((await one(wheel)).uses.map((u) => u.kind)).toEqual(['concept'])
  })
})
