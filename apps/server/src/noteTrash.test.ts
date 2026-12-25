// 연구노트 지우기: 15일 보관 뒤 지움 (10/4 17:04)
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { listTrash, listTrashIn, restoreFiles, restoreNote, trashFiles } from './noteTrash.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()

describe('연구노트 지우기', () => {
  it('지우면 .trash로 옮겨 두고, 되살리면 원래 자리로, 15일이 지나면 정말 지운다. 원고는 지우지 않는다', async () => {
    const proj = makeRepo('note-trash')
    fs.rmSync(path.join(proj, 'workbench/notes'), { recursive: true }) // 예제의 노트 없이 시작한다
    fs.mkdirSync(path.join(proj, 'workbench'), { recursive: true })
    fs.writeFileSync(path.join(proj, 'PRB.tex'), '\\documentclass{article}\n\\begin{document}\nx\n\\end{document}\n')
    fs.writeFileSync(path.join(proj, 'workbench/research.yaml'), 'title: N\nsources:\n  manuscript: PRB.tex — 논문 원고\n')
    const a = buildApp({ configDir: path.join(tmp, 'config-note-trash') })
    const id = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).json().id
    const R = `/api/researches/${id}`
    await a.inject({ method: 'POST', url: `${R}/notes`, payload: { kind: 'note', name: 'Wheel partition' } })
    const list = (await a.inject({ method: 'GET', url: `${R}/manuscripts` })).json() as { key: string; kind: string; name: string }[]
    const note = list.find((m) => m.kind === 'note')!
    const paper = list.find((m) => m.kind === 'paper')!

    expect((await a.inject({ method: 'DELETE', url: `${R}/notes?ms=${encodeURIComponent(paper.key)}` })).statusCode).toBe(400)
    const del = await a.inject({ method: 'DELETE', url: `${R}/notes?ms=${encodeURIComponent(note.key)}` })
    expect(del.statusCode).toBe(200)
    expect(fs.existsSync(path.join(proj, 'workbench/notes/wheel-partition'))).toBe(false)
    expect(((await a.inject({ method: 'GET', url: `${R}/manuscripts` })).json() as unknown[]).length).toBe(1)
    const trash = (await a.inject({ method: 'GET', url: `${R}/notes/trash` })).json()
    expect(trash).toMatchObject([{ name: 'Wheel partition', from: 'workbench/notes/wheel-partition' }])

    const back = await a.inject({ method: 'POST', url: `${R}/notes/trash/${trash[0].id}/restore` })
    expect(back.json()).toEqual({ path: 'workbench/notes/wheel-partition' })
    expect(fs.existsSync(path.join(proj, 'workbench/notes/wheel-partition/note.md'))).toBe(true)
    expect(fs.existsSync(path.join(proj, 'workbench/notes/wheel-partition/trash.yaml'))).toBe(false)

    const again = (await a.inject({ method: 'DELETE', url: `${R}/notes?ms=${encodeURIComponent(note.key)}` })).json()
    const wbRoot = path.join(proj, 'workbench')
    const wb = { root: wbRoot } as Parameters<typeof listTrash>[0]
    expect(listTrash(wb, new Date(Date.parse(again.at) + 14 * 86400_000))).toHaveLength(1)
    expect(listTrash(wb, new Date(Date.parse(again.at) + 15 * 86400_000))).toHaveLength(0)
    expect(fs.readdirSync(path.join(wbRoot, '.trash'))).toEqual([])
  })
})

describe('안정성 검토 #7', () => {
  const at = new Date('2026-12-26T01:02:03.000Z')
  const conceptAt = (lib: string, text: string) => {
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts/A.md'), text)
    return trashFiles(lib, path.join(lib, '.workbench'), ['concepts/A.md'], 'A', at)
  }
  it('같은 초에 같은 이름의 노트를 두 번 지워도 둘 다 남고, 되살린 이름은 원래 이름이다', () => {
    const lib = fs.mkdtempSync(path.join(tmp, 'trash-twice-'))
    const one = conceptAt(lib, '첫째'), two = conceptAt(lib, '둘째')
    expect(one.id).not.toBe(two.id)
    const root = path.join(lib, '.workbench')
    expect(listTrashIn(path.join(root, '.trash'), at)).toHaveLength(2)
    expect(restoreFiles(lib, root, one.id).path).toBe('concepts/A.md')
    expect(fs.readFileSync(path.join(lib, 'concepts/A.md'), 'utf8')).toBe('첫째')
    expect(restoreFiles(lib, root, two.id).path).toBe('concepts/A-2.md')
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('되살리다 옮기지 못하면 원래 자리 기록(trash.yaml)이 남는다', () => {
    const proj = makeRepo('note-trash-fail')
    const wb = new Workbench(path.join(proj, 'workbench'))
    const dir = path.join(proj, 'workbench/.trash/gone-20261226T010203')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'note.md'), '# gone\n')
    fs.writeFileSync(path.join(dir, 'trash.yaml'), `name: Gone\nfrom: workbench/notes/gone\nat: ${new Date().toISOString()}\n`)
    const notes = path.join(proj, 'workbench/notes')
    fs.mkdirSync(notes, { recursive: true })
    fs.chmodSync(notes, 0o555)
    try { expect(() => restoreNote(wb, path.basename(dir))).toThrow() } finally { fs.chmodSync(notes, 0o755) }
    expect(fs.existsSync(path.join(dir, 'trash.yaml'))).toBe(true)
  })
})
