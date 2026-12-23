// 공용 그림 삭제 (명세 51 A): 그림 파일과 figures.yaml 항목을 지운다. 프로젝트 그림 · 에이전트 · 그새 바뀜 · 쓰는 노트는 거절
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { app, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>'
type Row = { id: string; subjectsHash: string; uses: unknown[] }

const rows = async () => (await app.inject({ method: 'GET', url: '/api/figures' })).json().figures as Row[]
const hashOf = async (id: string) => (await rows()).find((f) => f.id === id)!.subjectsHash
const del = (payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'DELETE', url: '/api/figures', headers, payload })

describe('그림 넣기', () => {
  it('이름에 쓸 수 없는 문자는 형식 오류가 아니라 이름 오류로 알린다', async () => {
    const add = (name: string) => app.inject({ method: 'PUT', url: `/api/figures/upload?scope=sample-research&name=${encodeURIComponent(name)}`, headers: { 'content-type': 'application/octet-stream' }, payload: Buffer.from(SVG) })
    const bad = await add('a#1.svg')
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error).toContain('a#1.svg')
    expect((await add('a.gif')).json().error).toContain('tikz')
  })
})

describe('공용 그림 삭제', () => {
  it('파일과 figures.yaml 항목만 지우고, 거절할 것은 거절한다', async () => {
    const lib = path.join(tmp, 'fig-delete-lib')
    const figs = path.join(lib, 'figures')
    fs.mkdirSync(figs, { recursive: true })
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'references.bib'), '')
    app.registry.setLibrary(lib)
    for (const f of ['gone.svg', 'kept.svg', 'used.svg', 'concept.svg']) fs.writeFileSync(path.join(figs, f), SVG)
    const meta = path.join(figs, 'figures.yaml')
    fs.writeFileSync(meta, '# 손으로 적은 주석\ngone.svg: {name: 지울 그림, from: {project: sample-research, output: x, v: 1}}\nkept.svg: {name: 남는 그림}\nused.svg: {name: 쓰는 그림}\n')
    const own = path.join(repo, 'workbench', 'figures')
    fs.mkdirSync(own, { recursive: true })
    fs.writeFileSync(path.join(own, 'mine.svg'), SVG)
    const d = path.join(repo, 'workbench', 'notes', 'fig-delete')
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'note.yaml'), 'name: 그림 노트\n')
    fs.writeFileSync(path.join(d, 'note.md'), '![[쓰는 그림]]\n')
    fs.writeFileSync(path.join(lib, 'concepts', 'c.md'), '---\ntitle: 개념\n---\n\n![[concept]]\n')

    const hash = await hashOf('library/gone.svg')
    // 에이전트는 403
    expect((await del({ id: 'library/gone.svg', baseHash: hash }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    // 프로젝트 그림은 400
    expect((await del({ id: 'sample-research/mine.svg', baseHash: await hashOf('sample-research/mine.svg') })).statusCode).toBe(400)
    expect(fs.existsSync(path.join(own, 'mine.svg'))).toBe(true)
    // 노트 · 개념노트가 쓰면 400
    const used = await del({ id: 'library/used.svg', baseHash: hash })
    expect(used.statusCode).toBe(400)
    expect(used.json().error).toContain('노트')
    expect((await del({ id: 'library/concept.svg', baseHash: hash })).statusCode).toBe(400)
    // 그새 figures.yaml이 바뀌면 409
    expect((await del({ id: 'library/gone.svg', baseHash: 'stale' })).statusCode).toBe(409)
    expect(fs.existsSync(path.join(figs, 'gone.svg'))).toBe(true)

    const ok = await del({ id: 'library/gone.svg', baseHash: hash })
    expect(ok.statusCode).toBe(200)
    expect(fs.existsSync(path.join(figs, 'gone.svg'))).toBe(false)
    const text = fs.readFileSync(meta, 'utf8')
    expect(text.startsWith('# 손으로 적은 주석\n')).toBe(true)
    expect(YAML.parse(text)).toEqual({ 'kept.svg': { name: '남는 그림' }, 'used.svg': { name: '쓰는 그림' } })
    // 목록에서도 곧바로 빠진다 (읽기 캐시를 비움)
    expect((await rows()).map((f) => f.id)).not.toContain('library/gone.svg')
    // 없는 그림은 404
    expect((await del({ id: 'library/gone.svg', baseHash: await hashOf('library/kept.svg') })).statusCode).toBe(404)
  })
})
