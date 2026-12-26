import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { allManuscripts, manuscriptInfo, manuscriptKeys } from './manuscript.js'
import { Workbench } from './workbench.js'

const made: string[] = []
afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

function repoOf(notes: number): Workbench {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ms-list-'))
  made.push(repo)
  const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true }); fs.writeFileSync(path.join(repo, file), text) }
  put('paper/main.tex', '\\documentclass{article}\n\\begin{document}\n\\input{ch1}\n\\end{document}\n')
  put('paper/ch1.tex', '\\section{First}\n')
  put('workbench/research.yaml', 'title: T\nsources:\n  manuscript: paper/main.tex — Paper\n')
  for (let i = 0; i < notes; i++) {
    const md = i % 2 === 0
    put(`workbench/notes/n${i}/${md ? 'note.md' : 'main.tex'}`, md ? `## A${i}\n\ntext ${i}\n` : `\\section{B${i}}\ntext ${i}\n`)
    put(`workbench/notes/n${i}/note.yaml`, `name: Note ${i}\n`)
  }
  return new Workbench(path.join(repo, 'workbench'))
}

it('lists every manuscript with the same content as asking for each one', () => {
  const wb = repoOf(6)
  fs.mkdirSync(path.join(wb.root, '.build/manuscript-workbench-notes-n0-note'), { recursive: true })
  const all = allManuscripts(wb)
  expect(all).toHaveLength(7)
  expect(all).toEqual(manuscriptKeys(wb).map((k) => manuscriptInfo(wb, k)))
  expect(all.find((m) => m.key === '')?.parts.map((p) => p.title)).toEqual(['First'])
})

it('reads the note folders once, not once per note', () => {
  const wb = repoOf(12)
  const own = vi.spyOn(wb, 'ownNotes')
  allManuscripts(wb)
  expect(own).toHaveBeenCalledTimes(1)
})
