// 공백 든 경로(iCloud 볼트 등)의 라이브러리: 정하고 읽고 고칠 수 있고, LaTeX PDF를 만들 때만 알린다 (명세 91 PR 2)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { findRepoPreambles } from './library.js'
import { inputRepoPreamble } from './manuscript.js'
import { Registry } from './registry.js'

const tmps: string[] = []
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libspace-'))); tmps.push(d); return d }
afterEach(() => { for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

it('공백 든 라이브러리를 정하고 노트를 읽고 고치며, PDF를 만들 때만 까닭을 알린다', async () => {
  const root = tmp()
  const lib = path.join(root, 'Mobile Documents', 'my library')
  fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
  fs.writeFileSync(path.join(lib, 'concepts', 'x.tex'), '본문\n')
  const app = await buildApp({ configDir: path.join(root, 'config') })
  try {
    const set = await app.inject({ method: 'PUT', url: '/api/setup/library', payload: { path: lib } })
    expect(set.statusCode).toBe(200)
    expect(app.registry.libraryPath).toBe(lib)
    expect((await app.inject('/api/library')).json().path).toBe(lib)
    const note = (await app.inject('/api/library/notes/concept/x')).json()
    const saved = await app.inject({ method: 'PUT', url: '/api/library/notes/concept/x', payload: { content: '고친 본문\n', baseHash: note.hash } })
    expect(saved.statusCode).toBe(200)
    expect(fs.readFileSync(path.join(lib, 'concepts', 'x.tex'), 'utf8')).toBe('고친 본문\n')
    const pdf = await app.inject({ method: 'POST', url: '/api/library/notes/concept/x/compile', payload: {} })
    expect(pdf.statusCode).toBe(400)
    expect(pdf.json().error).toMatch(/공백이나 특수문자|spaces or special/)
  } finally { await app.close() }
})

it('다시 켜도 공백 든 라이브러리가 그대로다', () => {
  const root = tmp()
  const lib = path.join(root, 'my library'); fs.mkdirSync(lib)
  new Registry(path.join(root, 'config')).setLibrary(lib)
  expect(new Registry(path.join(root, 'config')).libraryPath).toBe(lib)
})

it('저장소의 서식 파일은 경로에 공백이 있어도 찾는다', () => {
  const repo = path.join(tmp(), 'my repo')
  fs.mkdirSync(path.join(repo, 'paper one'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'paper one', 'macros.tex'), '\\newcommand{\\x}{x}\n')
  expect(findRepoPreambles(repo)).toEqual([path.join('paper one', 'macros.tex')])
})

it('프로젝트 노트의 LaTeX는 공백 든 라이브러리 폴더에서도 서식을 찾고, 다른 특수문자가 든 폴더는 뺀다', () => {
  expect(inputRepoPreamble('/p/preamble.tex', ['/p', '/my lib', '/a%b'])[0]).toContain('{{/p/}{/my lib/}}')
})
