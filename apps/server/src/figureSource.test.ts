// 그림 원본을 앱에서 고치기 (명세 92 PR 2): tikz · svg만, 사용자만, 읽은 뒤 바뀌었으면 409. 노트가 넣은 그림은 고친 그림을 보인다
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { FigureList } from '@rw/core/contract/figures'
import { resolveFigure, useTikzRunner } from './figures.js'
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
  it('tikz 그림을 고치면 그 그림을 ![[이름]]으로 넣은 노트가 여는 주소가 새 그림을 준다 (명세 92 C3)', async () => {
    const figs = path.join(repo, 'workbench', 'figures'), id = 'sample-research/ring.tikz', file = '/api/figures/file?id=sample-research%2Fring.tikz'
    fs.mkdirSync(figs, { recursive: true })
    fs.writeFileSync(path.join(figs, 'ring.tikz'), '\\draw (0,0) circle (1);\n')
    // 노트가 쓰는 날짜를 되돌려, 저장한 뒤의 mtime이 반드시 달라지게 한다
    fs.utimesSync(path.join(figs, 'ring.tikz'), new Date(2026, 0, 1), new Date(2026, 0, 1))
    // TeX 대신: 원본의 반지름을 SVG에 옮겨 적는다
    useTikzRunner(async (cmd, _a, cwd) => {
      if (cmd !== 'dvisvgm') return
      const r = /circle \((\d+)\)/.exec(fs.readFileSync(path.join(cwd, 'fig.tex'), 'utf8'))?.[1]
      fs.writeFileSync(path.join(cwd, 'fig.svg'), SVG(Number(r)))
    })
    const row = async () => ((await app.inject({ method: 'GET', url: '/api/figures' })).json() as FigureList).figures.find((f) => f.id === id)!
    try {
      const before = await row()
      expect((await app.inject({ method: 'GET', url: file })).body).toBe(SVG(1))
      const { hash } = (await read(id)).json() as { hash: string }
      expect((await put({ id, baseHash: hash, text: '\\draw (0,0) circle (3);\n' })).statusCode).toBe(200)
      const after = await row()
      // 노트는 mtime이 든 주소로 그림을 연다: 달라져야 브라우저가 새로 받는다
      expect(after.mtime).not.toBe(before.mtime)
      expect(resolveFigure([after], 'ring', 'sample-research')?.id).toBe(id)
      expect(resolveFigure([after], 'ring.tikz.svg', 'sample-research')?.id).toBe(id)
      expect((await app.inject({ method: 'GET', url: file })).body).toBe(SVG(3))
      expect(fs.readFileSync(path.join(figs, 'ring.tikz.svg'), 'utf8')).toBe(SVG(3))
    } finally { useTikzRunner(null) }
  })
  it('에이전트는 라이브러리에 새 그림을 더하지 못한다 (명세 92 C7)', async () => {
    const add = (headers: Record<string, string> = {}) => app.inject({ method: 'PUT', url: '/api/figures/upload?scope=sample-research&name=mine.tikz', headers: { 'content-type': 'application/octet-stream', ...headers }, payload: Buffer.from('\\draw (0,0) -- (1,0);') })
    expect((await add({ 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect(fs.existsSync(path.join(repo, 'workbench', 'figures', 'mine.tikz'))).toBe(false)
    expect((await add()).statusCode).toBe(200)
  })
  it('저장하기 전의 tikz 글을 그리고, 파일은 그대로다. 에이전트는 403, 오류는 원본의 줄과 함께 (명세 92 C6 · C7)', async () => {
    const draw = (text: string, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url: '/api/figures/preview', headers, payload: { text } })
    let runs = 0
    useTikzRunner(async (_c, _a, cwd) => {
      runs++
      const src = fs.readFileSync(path.join(cwd, 'fig.tex'), 'utf8')
      if (src.includes('oops')) {
        const at = src.split('\n').findIndex((l) => l.includes('oops')) + 1
        fs.writeFileSync(path.join(cwd, 'fig.log'), `! Undefined control sequence.\nl.${at} \\oops\n`)
        throw new Error('x')
      }
      fs.writeFileSync(path.join(cwd, 'fig.pdf'), 'PDF')
    })
    try {
      expect((await draw('\\draw (0,0) -- (1,0);', { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
      expect(runs).toBe(0)
      const ok = await draw('\\draw (0,0) -- (3,0);')
      expect(ok.statusCode).toBe(200)
      expect(ok.json()).toEqual({ pdf: Buffer.from('PDF').toString('base64'), points: [] })
      const bad = await draw('\\draw (0,0) -- (1,0);\n\\oops')
      expect(bad.statusCode).toBe(422)
      expect(bad.body).toContain('원본 2번째 줄')
    } finally { useTikzRunner(null) }
  })
})
