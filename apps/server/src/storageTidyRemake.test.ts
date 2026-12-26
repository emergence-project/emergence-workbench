// 다시 만들 수 있는 것을 지운 뒤 앱이 다시 만든다 (명세 93 C2): 노트 컴파일 · tikz 그림 · 개념 색인. TeX은 흉내 낸다
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { TidyKind } from '@rw/core/contract/storage'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ConceptIndex } from './conceptIndex.js'
import { tikzSetup, tikzSvg, useTikzRunner } from './figures.js'
import { buildDirOf, compileManuscript, manuscriptPdfState } from './manuscript.js'
import { Registry } from './registry.js'
import { StorageTidy } from './storageTidy.js'
import type { TidyPlaces } from './storageUnits.js'
import { Workbench } from './workbench.js'

const gate = vi.hoisted(() => ({ wait: Promise.resolve() }))
vi.mock('node:child_process', async () => ({
  ...await vi.importActual<typeof import('node:child_process')>('node:child_process'),
  spawn: vi.fn((_command: string, args: string[]) => {
    const child = Object.assign(new EventEmitter(), { kill: () => true })
    const out = args.find((a) => a.startsWith('-outdir='))!.slice(8), base = args.find((a) => a.startsWith('-jobname='))!.slice(9)
    void gate.wait.then(() => {
      fs.mkdirSync(out, { recursive: true })
      fs.writeFileSync(path.join(out, `${base}.pdf`), '%PDF-1.7\nresult\n%%EOF'); fs.writeFileSync(path.join(out, `${base}.log`), '')
      child.emit('close', 0)
    })
    return child
  }),
}))

let tmp: string, config: string, repo: string, places: TidyPlaces, tidy: StorageTidy, wb: Workbench
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-tidy-remake-')); config = path.join(tmp, 'config'); repo = path.join(tmp, 'repo')
  put(path.join(repo, 'workbench/research.yaml'), 'title: Test\nsources:\n  manuscript: main.tex\n'); put(path.join(repo, 'main.tex'), '\\documentclass{article}\n\\begin{document}\nA\n\\end{document}\n')
  wb = new Workbench(path.join(repo, 'workbench'))
  places = { configDir: config, workbenches: [{ root: wb.root, place: 'Test', project: { rid: 'r', wb } }], records: [], registry: new Registry(config) }
  tidy = new StorageTidy(() => places, { configDir: config })
})
afterEach(() => { useTikzRunner(null); gate.wait = Promise.resolve(); fs.rmSync(tmp, { recursive: true, force: true }) })
const clear = async (kind: TidyKind) => { const g = (await tidy.list(kind))[0]!; return tidy.tidy({ kind, ids: g.items.map((i) => i.id), baseHash: g.hash }) }
const compile = () => compileManuscript(wb, 'pdflatex')

it('노트 컴파일: 지운 뒤 다시 컴파일된다', async () => {
  expect((await compile()).hasPdf).toBe(true)
  expect(await clear('latex-build')).toMatchObject({ items: 1, failed: [] })
  expect(fs.existsSync(buildDirOf(wb))).toBe(false)
  expect(manuscriptPdfState(wb)).toMatchObject({ hasPdf: false })
  expect((await compile()).hasPdf).toBe(true)
})

it('컴파일하는 동안은 그 노트의 빌드 폴더가 목록에 없다 (C4)', async () => {
  await compile()
  let go = () => {}
  gate.wait = new Promise((r) => { go = r })
  const job = compile()
  expect((await tidy.list('latex-build'))[0]!.items).toEqual([])
  go(); await job
  expect((await tidy.list('latex-build'))[0]!.items).toHaveLength(1)
})

it('tikz 그림: 지운 뒤 다시 그린다', async () => {
  const src = path.join(repo, 'workbench/figures/a.tikz'); put(src, '\\begin{tikzpicture}\\end{tikzpicture}\n')
  useTikzRunner(async (cmd, _args, cwd) => { if (cmd === 'dvisvgm') fs.writeFileSync(path.join(cwd, 'fig.svg'), '<svg/>') })
  const draw = () => tikzSvg(config, src, tikzSetup(undefined, 'pdflatex'))
  const svg = await draw()
  expect(await clear('figure-cache')).toMatchObject({ items: 1, failed: [] })
  expect(fs.existsSync(svg)).toBe(false)
  expect(fs.readFileSync(await draw(), 'utf8')).toContain('<svg')
  expect(fs.existsSync(src)).toBe(true)
})

it('개념 색인: 전 라이브러리의 색인을 지운 뒤 그 라이브러리로 돌아가면 다시 만든다', async () => {
  const lib = path.join(tmp, 'lib'), file = ConceptIndex.fileFor(config, lib), note = path.join(lib, 'concepts/spin.md')
  put(note, '---\ntitle: Spin\n---\n본문\n')
  const read = async () => { const ix = new ConceptIndex(lib, file); try { await ix.refresh(); return ix.list({ filter: 'all', showEmpty: true }).total } finally { await ix.close() } }
  expect(await read()).toBe(1)
  expect(await clear('old-index')).toMatchObject({ items: 1, failed: [] })
  expect(fs.existsSync(file)).toBe(false)
  expect(await read()).toBe(1)
  expect(fs.existsSync(note)).toBe(true)
})
