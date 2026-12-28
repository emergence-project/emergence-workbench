// 다시 만들 수 있는 것을 지운 뒤 앱이 다시 만든다 (명세 93 C2): 노트 컴파일 · tikz 그림 · 개념 색인. TeX은 흉내 낸다
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BUILTIN_TEMPLATES } from '@rw/core'
import type { TidyKind } from '@rw/core/contract/storage'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ConceptIndex } from './conceptIndex.js'
import { tikzSetup, tikzSvg, useTikzRunner } from './figures.js'
import { inUse } from './inUse.js'
import { compileLibraryNote } from './latex.js'
import { templatePreview } from './latexPreview.js'
import { buildDirOf, compileManuscript, manuscriptPdfState } from './manuscript.js'
import { Registry } from './registry.js'
import { StorageTidy } from './storageTidy.js'
import type { TidyPlaces } from './storageUnits.js'
import { ConflictError, Workbench } from './workbench.js'

/** wait = TeX이 끝나는 때, fails = PDF 없이 실패한다 */
const gate = vi.hoisted(() => ({ wait: Promise.resolve(), fails: false }))
vi.mock('node:child_process', async () => ({
  ...await vi.importActual<typeof import('node:child_process')>('node:child_process'),
  spawn: vi.fn((_command: string, args: string[], o: { cwd: string }) => {
    const child = Object.assign(new EventEmitter(), { kill: () => true })
    // 라이브러리 노트와 서식 미리보기는 빌드 폴더 안에서 main.tex를 그대로 돌린다
    const out = args.find((a) => a.startsWith('-outdir='))?.slice(8) ?? o.cwd, base = args.find((a) => a.startsWith('-jobname='))?.slice(9) ?? 'main'
    void gate.wait.then(() => {
      if (gate.fails) { child.emit('close', 1); return }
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
afterEach(() => { useTikzRunner(null); gate.wait = Promise.resolve(); gate.fails = false; fs.rmSync(tmp, { recursive: true, force: true }) })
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

/** 일이 도는 동안은 목록에 없고 앞서 본 목록으로도 지우지 못하며, 끝나면 다시 나온다 */
async function heldWhile(kind: TidyKind, start: () => Promise<unknown>): Promise<void> {
  const seen = (await tidy.list(kind))[0]!
  expect(seen.items).toHaveLength(1)
  let go = () => {}
  gate.wait = new Promise((r) => { go = r })
  const job = start().catch((e: unknown) => e)
  expect((await tidy.list(kind))[0]!.items).toEqual([])
  await expect(tidy.tidy({ kind, ids: seen.items.map((i) => i.id), baseHash: seen.hash })).rejects.toThrow(ConflictError)
  go(); await job
}
const listed = async (kind: TidyKind) => (await tidy.list(kind))[0]!.items.length

it.each([['끝나면', false], ['TeX이 실패해도', true]])('라이브러리 노트를 컴파일하는 동안은 그 폴더가 목록에 없고, %s 풀린다 (C4)', async (_name, fails) => {
  const lib = path.join(tmp, 'lib'), note = path.join(lib, 'notes/a.tex'), dir = path.join(config, 'library-build/note-a'); put(note, 'A')
  const run = () => compileLibraryNote(lib, [], note, dir)
  expect((await run()).hasPdf).toBe(true)
  gate.fails = fails
  await heldWhile('library-build', run)
  expect(await listed('library-build')).toBe(1)
  expect(await clear('library-build')).toMatchObject({ items: 1, failed: [] })
})
it('라이브러리 노트가 사라져 컴파일이 도중에 던져도 풀린다', async () => {
  const dir = path.join(config, 'library-build/note-a'); put(path.join(dir, 'main.pdf'), 'x')
  const job = compileLibraryNote(tmp, [], path.join(tmp, 'gone.tex'), dir)
  expect(inUse(dir)).toBe(true)
  await expect(job).rejects.toThrow()
  expect(await listed('library-build')).toBe(1)
})

it.each([['끝나면', false], ['TeX이 실패해도', true]])('서식 미리보기를 만드는 동안은 그 폴더가 목록에 없고, %s 풀린다 (C4)', async (_name, fails) => {
  const shape = BUILTIN_TEMPLATES[0]!, run = (engine: 'pdflatex' | 'xelatex') => templatePreview(config, shape, engine)
  expect(await run('pdflatex')).toMatchObject({ ok: true })
  gate.fails = fails
  // 엔진이 바뀌면 지난 PDF를 쓰지 않고 다시 만든다
  await heldWhile('template-previews', () => run('xelatex'))
  expect(await listed('template-previews')).toBe(1)
  expect(await clear('template-previews')).toMatchObject({ items: 1, failed: [] })
})

it('tikz 그림을 그리는 동안은 그 그림의 자리를 잡고, 끝나거나 실패하면 푼다 (C4)', async () => {
  const src = path.join(repo, 'workbench/figures/a.tikz'); put(src, '\\begin{tikzpicture}\\end{tikzpicture}\n')
  let fails = false, held: boolean | undefined, svg = path.join(config, 'figure-cache')
  useTikzRunner(async (cmd, _args, cwd) => { await gate.wait; held = inUse(svg); if (fails) throw new Error('no'); if (cmd === 'dvisvgm') fs.writeFileSync(path.join(cwd, 'fig.svg'), '<svg/>') })
  const draw = () => tikzSvg(config, src, tikzSetup(undefined, 'pdflatex'))
  svg = await draw()
  for (const f of [false, true]) {
    fs.rmSync(svg); fails = f; held = undefined
    await draw().catch(() => {})
    expect([held, inUse(svg)]).toEqual([true, false])
    fs.writeFileSync(svg, '<svg/>')
  }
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
