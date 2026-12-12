// 프로젝트 대화의 첫 지시에 넣는 그 프로젝트의 목록 (명세 87 PR 1)
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { LIBRARY_RID } from '@rw/core'
import { briefFor, useProjectContext } from './agentPrompts.js'
import { listMaterials } from './materials.js'
import { allManuscripts } from './manuscript.js'
import { CONTEXT_MAX, projectContextBrief } from './projectContext.js'
import { repo, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()

describe('project context brief', () => {
  const bibOf = (wb: Workbench) => wb.readResearch().sources.bib[0] ?? fs.readdirSync(repo).find((n) => n.endsWith('.bib')) ?? 'refs.bib'

  it('노트 이름과 bib 논문을 넣고, 본문은 넣지 않는다', () => {
    let wb = new Workbench(path.join(repo, 'workbench'))
    fs.appendFileSync(path.join(repo, bibOf(wb)), '\n@article{ctx1,\n  title = {Context {P}aper},\n  year = {2021}\n}\n')
    wb = new Workbench(path.join(repo, 'workbench'))
    const text = projectContextBrief(wb)
    const notes = allManuscripts(wb)
    const bib = listMaterials(wb.root, wb.readResearch().sources).bib
    expect(notes.length).toBeGreaterThan(0)
    expect(bib.length).toBeGreaterThan(0)
    expect(text).toContain(notes[0]!.main)
    expect(text).toContain(bib[0]!.key)
    expect(text).toContain('ctx1 "Context Paper"')
    expect(text.length).toBeLessThanOrEqual(CONTEXT_MAX)
  })

  it('목록이 길면 3,000자에서 끊고 남은 수를 적는다', () => {
    const bibFile = bibOf(new Workbench(path.join(repo, 'workbench')))
    const many = Array.from({ length: 300 }, (_, i) => `@article{long${i},\n  title = {A rather long paper title number ${i} about emergence},\n  year = {2020}\n}\n`).join('\n')
    fs.appendFileSync(path.join(repo, bibFile), `\n${many}`)
    const text = projectContextBrief(new Workbench(path.join(repo, 'workbench')))
    expect(text.length).toBeLessThanOrEqual(CONTEXT_MAX)
    expect(text).toMatch(/… \d+ more \(see the \.bib file\)/)
    // 논문이 많아도 노트 묶음은 남는다
    expect(text).toContain('Notes and manuscripts')
  })

  it('briefFor는 프로젝트 · 주제 · 노트 대화에만 목록을 넣는다', () => {
    const o = { rid: 'proj', title: 'P', scope: { kind: 'project' as const }, write: 'read' as const, others: [] }
    useProjectContext((rid) => `What this project has: ${rid}`)
    try {
      expect(briefFor(o)).toContain('What this project has: proj')
      expect(briefFor({ ...o, scope: { kind: 'note', target: 'a.md' } })).toContain('What this project has: proj')
      expect(briefFor({ ...o, scope: { kind: 'all' } })).not.toContain('What this project has')
      expect(briefFor({ ...o, rid: CENTRAL_RID })).not.toContain('What this project has')
      expect(briefFor({ ...o, rid: LIBRARY_RID })).not.toContain('What this project has')
    } finally { useProjectContext(undefined) }
    expect(briefFor(o)).not.toContain('What this project has')
  })
})
