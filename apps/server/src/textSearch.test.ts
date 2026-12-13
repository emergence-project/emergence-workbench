// 본문 찾기 (명세 87 PR 3): 노트 · 원고(md · tex)와 일지 본문을 모든 프로젝트에서 줄 단위로 찾는다
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { TextSearch } from '@rw/core/contract/search'
import { app, repo, useSampleApp } from './testkit.js'

useSampleApp()

const find = async (q: string, limit?: number): Promise<TextSearch> => {
  const res = await app.inject({ method: 'GET', url: `/api/search/text?q=${encodeURIComponent(q)}${limit ? `&limit=${limit}` : ''}` })
  expect(res.statusCode).toBe(200)
  return res.json()
}
const PROJECT = '예제 연구 — 5색 정리 재유도'

describe('본문 찾기', () => {
  it('LaTeX · Markdown 노트와 일지의 줄을 프로젝트 · 파일 · 줄 번호 · 앞뒤 줄과 함께 찾는다', async () => {
    fs.mkdirSync(path.join(repo, 'workbench/notes/talk'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'workbench/notes/talk/note.md'), '# Talk\n\nAlpha line.\nDischarging rule for the Kempe chain.\nOmega line.\n')
    fs.mkdirSync(path.join(repo, 'workbench/log'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'workbench/log/2026-12-13.md'), '# 2026-12-13\n\n- 10:00 메모: Kempe chain 다시 보기\n')

    const tex = await find('kempe 사슬')
    expect(tex.items[0]).toMatchObject({ rid: 'sample-research', project: PROJECT, file: 'workbench/notes/kempe-chains/main.tex', line: 1, text: '\\section{5색 정리: Kempe 사슬을 이용한 접근}', kind: 'note' })
    expect(tex.items[0]!.before).toBeUndefined()

    // 대소문자를 가리지 않고, 낱말이 모두 든 줄만. 노트가 일지보다 먼저
    const md = await find('KEMPE chain')
    expect(md.total).toBe(2)
    expect(md.items[0]).toMatchObject({ file: 'workbench/notes/talk/note.md', line: 4, text: 'Discharging rule for the Kempe chain.', before: 'Alpha line.', after: 'Omega line.' })
    expect(md.items[1]).toMatchObject({ file: 'workbench/log/2026-12-13.md', kind: 'log', name: '2026-12-13', line: 3 })

    // 보일 수만 돌려주고 total은 모두 센다. 빈 말은 찾지 않는다
    const one = await find('line', 1)
    expect(one.items).toHaveLength(1)
    expect(one.total).toBeGreaterThanOrEqual(2)
    expect(await find('   ')).toEqual({ items: [], total: 0 })
  })

  it('파일을 고치면 다음 찾기에 반영된다', async () => {
    const file = path.join(repo, 'workbench/notes/kempe-chains/main.tex')
    expect((await find('zeta reducible')).total).toBe(0)
    fs.appendFileSync(file, '\nThe Zeta configuration is reducible.\n')
    const after = await find('zeta reducible')
    expect(after.items).toEqual([expect.objectContaining({ file: 'workbench/notes/kempe-chains/main.tex', text: 'The Zeta configuration is reducible.' })])
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('The Zeta configuration is reducible.', 'Gone.'))
    expect((await find('zeta reducible')).total).toBe(0)
  })

  it('악센트를 가리지 않는다', async () => {
    fs.mkdirSync(path.join(repo, 'workbench/notes/accent'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'workbench/notes/accent/note.md'), '# Accent\n\nErdős and Pólya.\n')
    expect((await find('erdos polya')).items[0]).toMatchObject({ file: 'workbench/notes/accent/note.md', line: 3 })
  })
})
