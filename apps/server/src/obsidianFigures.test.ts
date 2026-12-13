// 옵시디언에서도 보이는 그림 (명세 86 PR 4, 86-7): tikz 옆 SVG 사본, .tikz.svg로 찾기, 라이브러리 어디서든 파일 이름으로 찾기
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { useTikzRunner } from './figures.js'
import { app, tmp, useSampleApp } from './testkit.js'

useSampleApp()
afterEach(() => useTikzRunner(null))

const TIKZ = '\\begin{tikzpicture}\\draw (0,0) circle (1);\\end{tikzpicture}\n'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>'
type Row = { id: string; subjectsHash: string; uses: { title: string }[] }

function library(name: string): string {
  const lib = path.join(tmp, `obs-fig-${name}`)
  fs.mkdirSync(path.join(lib, 'figures'), { recursive: true })
  fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
  fs.writeFileSync(path.join(lib, 'references.bib'), '')
  app.registry.setLibrary(lib)
  return lib
}
const rows = async () => (await app.inject({ method: 'GET', url: '/api/figures' })).json().figures as Row[]

describe('tikz 그림 옆 SVG 사본 (.tikz.svg)', () => {
  it('그리면 원본 옆에 쓰고, 따로 된 그림으로 세지 않고, .tikz.svg로 찾고, 지울 때 함께 지운다', async () => {
    const lib = library('beside')
    const figs = path.join(lib, 'figures')
    fs.writeFileSync(path.join(figs, 'ring.tikz'), TIKZ)
    fs.writeFileSync(path.join(figs, 'map.tex'), TIKZ.replace('circle (1)', 'circle (2)'))
    let shape = 'rect'
    useTikzRunner(async (cmd, _args, cwd) => { if (cmd === 'dvisvgm') fs.writeFileSync(path.join(cwd, 'fig.svg'), SVG.replace('circle', shape)) })

    expect((await app.inject({ method: 'GET', url: '/api/figures/file?id=library%2Fring.tikz' })).statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: '/api/figures/file?id=library%2Fmap.tex' })).statusCode).toBe(200)
    const beside = path.join(figs, 'ring.tikz.svg')
    expect(fs.readFileSync(beside, 'utf8')).toContain('<rect')
    expect(fs.existsSync(path.join(figs, 'map.tikz.svg'))).toBe(true)

    // 원본을 고치면 다시 그린 SVG로 사본도 바뀐다
    shape = 'ellipse'
    fs.writeFileSync(path.join(figs, 'ring.tikz'), TIKZ.replace('circle (1)', 'circle (3)'))
    fs.utimesSync(path.join(figs, 'ring.tikz'), new Date(), new Date(Date.now() + 5000))
    await app.inject({ method: 'GET', url: '/api/figures/file?id=library%2Fring.tikz' })
    expect(fs.readFileSync(beside, 'utf8')).toContain('<ellipse')

    // 개념노트의 ![[ring.tikz.svg]]가 tikz 원본을 쓴다. 사본은 그림 목록에 없다
    fs.writeFileSync(path.join(lib, 'concepts', 'c.md'), '---\ntitle: 고리\n---\n\n![[ring.tikz.svg]]\n')
    const list = await rows()
    expect(list.map((f) => f.id).sort()).toEqual(['library/map.tex', 'library/ring.tikz'])
    expect(list.find((f) => f.id === 'library/ring.tikz')!.uses.map((u) => u.title)).toEqual(['고리'])

    // 쓰는 노트를 지우고 원본을 지우면 사본도 지운다
    fs.rmSync(path.join(lib, 'concepts', 'c.md'))
    const hash = (await rows()).find((f) => f.id === 'library/ring.tikz')!.subjectsHash
    expect((await app.inject({ method: 'DELETE', url: '/api/figures', payload: { id: 'library/ring.tikz', baseHash: hash } })).statusCode).toBe(200)
    expect(fs.existsSync(beside)).toBe(false)
  })

  it('원본 없는 .tikz.svg는 보통 그림이다', async () => {
    const lib = library('alone')
    fs.writeFileSync(path.join(lib, 'figures', 'lone.tikz.svg'), SVG)
    expect((await rows()).map((f) => f.id)).toEqual(['library/lone.tikz.svg'])
  })
})

describe('개념노트 그림을 라이브러리 어디서든 파일 이름으로 찾기', () => {
  const asset = (name: string) => app.inject({ method: 'GET', url: `/api/concepts/asset?name=${encodeURIComponent(name)}` })

  it('노트 옆 폴더의 그림을 찾고, concepts/attachments가 먼저다', async () => {
    const lib = library('vault')
    fs.mkdirSync(path.join(lib, '위상', 'attachments'), { recursive: true })
    fs.writeFileSync(path.join(lib, '위상', 'attachments', '평면 그림.svg'), SVG)
    fs.mkdirSync(path.join(lib, 'concepts', 'attachments'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts', 'attachments', 'same.svg'), SVG.replace('circle', 'rect'))
    fs.writeFileSync(path.join(lib, '위상', 'same.svg'), SVG)
    // 점 · _ 폴더는 보지 않는다
    fs.mkdirSync(path.join(lib, '.hidden'), { recursive: true })
    fs.writeFileSync(path.join(lib, '.hidden', 'secret.svg'), SVG)

    const a = await asset('평면 그림.svg')
    expect(a.statusCode).toBe(200)
    expect(a.body).toContain('<circle')
    expect((await asset('same.svg')).body).toContain('<rect')
    expect((await asset('secret.svg')).statusCode).toBe(404)
    expect((await asset('위상/평면 그림.svg')).statusCode).toBe(404)
    expect((await asset('notes.md')).statusCode).toBe(404)
  })

  it('라이브러리 밖을 가리키는 링크 그림은 내보내지 않는다', async () => {
    const lib = library('link')
    const outside = fs.mkdtempSync(path.join(tmp, 'obs-fig-outside-'))
    fs.writeFileSync(path.join(outside, 'far.png'), 'x')
    fs.mkdirSync(path.join(lib, 'notes'), { recursive: true })
    fs.symlinkSync(path.join(outside, 'far.png'), path.join(lib, 'notes', 'far.png'))
    expect((await asset('far.png')).statusCode).toBe(404)
  })
})
