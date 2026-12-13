// 그림 원본을 앱에서 고치기 (명세 92 PR 2): tikz · svg만, 사용자만, 읽은 뒤 바뀌었으면 409. 노트가 넣은 그림은 고친 그림을 보인다
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { app, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const SVG = (r: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="${r}"/></svg>`
const read = (id: string) => app.inject({ method: 'GET', url: `/api/figures/source?id=${encodeURIComponent(id)}` })
const put = (payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'PUT', url: '/api/figures/source', headers, payload })

describe('그림 원본 고치기', () => {
  it('공용 · 프로젝트의 svg · tikz 원본을 고치고, 에이전트 · 낡은 hash · 다른 형식은 거절한다', async () => {
    const lib = path.join(tmp, 'fig-source-lib')
    const figs = path.join(lib, 'figures')
    fs.mkdirSync(figs, { recursive: true })
    fs.writeFileSync(path.join(lib, 'references.bib'), '')
    app.registry.setLibrary(lib)
    fs.writeFileSync(path.join(figs, 'wheel.svg'), SVG(4))
    fs.writeFileSync(path.join(figs, 'photo.png'), 'png')
    const own = path.join(repo, 'workbench', 'figures')
    fs.mkdirSync(own, { recursive: true })
    fs.writeFileSync(path.join(own, 'graph.tikz'), '\\draw (0,0) -- (1,0);\n')

    const r = await read('library/wheel.svg')
    expect(r.statusCode).toBe(200)
    const { text, hash } = r.json() as { text: string; hash: string }
    expect(text).toBe(SVG(4))
    // 에이전트는 403, 파일은 그대로
    expect((await put({ id: 'library/wheel.svg', baseHash: hash, text: SVG(2) }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    // 낡은 hash는 409
    expect((await put({ id: 'library/wheel.svg', baseHash: 'stale', text: SVG(2) })).statusCode).toBe(409)
    expect(fs.readFileSync(path.join(figs, 'wheel.svg'), 'utf8')).toBe(SVG(4))
    // 고치면 파일이 바뀌고, 노트가 여는 그림 주소도 새 그림을 준다
    const ok = await put({ id: 'library/wheel.svg', baseHash: hash, text: SVG(2) })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().hash).not.toBe(hash)
    expect((await app.inject({ method: 'GET', url: '/api/figures/file?id=library%2Fwheel.svg' })).body).toBe(SVG(2))
    // 프로젝트 그림의 tikz 원본도
    const t = (await read('sample-research/graph.tikz')).json() as { hash: string }
    expect((await put({ id: 'sample-research/graph.tikz', baseHash: t.hash, text: '\\draw (0,0) -- (2,0);\n' })).statusCode).toBe(200)
    expect(fs.readFileSync(path.join(own, 'graph.tikz'), 'utf8')).toBe('\\draw (0,0) -- (2,0);\n')
    // png는 400, 없는 그림은 404
    expect((await read('library/photo.png')).statusCode).toBe(400)
    expect((await put({ id: 'library/photo.png', baseHash: 'x', text: 'y' })).statusCode).toBe(400)
    expect((await read('library/none.svg')).statusCode).toBe(404)
  })
})
