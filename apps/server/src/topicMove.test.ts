// 주제를 통째로 다른 프로젝트로 옮기기 (12/29)
import fs from 'node:fs'
import path from 'node:path'
import type { DocMovePlaces, DocUndone, TopicMoved, TopicMovePlan } from '@rw/core/contract/docs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import * as noteList from './noteList.js'
import { app, makeRepo, tmp, useSampleApp } from './testkit.js'

useSampleApp()
let a: string, b: string, A: string, B: string, n = 0
const put = (root: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text) }
const get = (root: string, f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const has = (root: string, f: string) => fs.existsSync(path.join(root, f))
const file = (id: string, topic?: string) => `workbench/${topic ? `topics/${topic}` : 'notes'}/${id}/note.md`
const note = (root: string, at: string, name: string, body: string, more: Record<string, unknown> = {}) => { put(root, at, body); put(root, at.replace(/note\.md$/, 'note.yaml'), YAML.stringify({ name, ...more })) }
const address = (rid: string, f: string) => `#/r/${rid}/w/${encodeURIComponent(f)}`
const snapshot = (root: string): Record<string, string> => Object.fromEntries(fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => !f.startsWith('.git') && fs.statSync(path.join(root, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(root, f), 'latin1')]))

const call = async <T>(method: 'GET' | 'POST', url: string, payload?: object, status = 200, headers: Record<string, string> = {}): Promise<T> => {
  const r = await app.inject({ method, url, headers, ...(payload && { payload }) })
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}
type To = { rid: string; group: string | null }
const url = (tid = 't') => `/api/researches/${A}/topics/${tid}/move`
const preview = (to: To, tid?: string) => call<TopicMovePlan>('POST', `${url(tid)}/preview`, { to })
const move = async (to: To) => {
  const p = await preview(to)
  expect(p.refuse).toBeUndefined()
  expect(p.blocked).toEqual([])
  return { p, moved: await call<TopicMoved>('POST', url(), { to, plan: p.plan }) }
}
const undo = (token: string, status = 200) => call<DocUndone & { error?: string }>('POST', '/api/docs/undo', { undo: token }, status)

const project = async (name: string, topics: Record<string, string>) => {
  const root = makeRepo(name, false)
  put(root, 'workbench/research.yaml', `title: ${name}\ntopics: [${Object.keys(topics).join(', ')}]\n`)
  for (const [id, text] of Object.entries(topics)) put(root, `workbench/topics/${id}/topic.yaml`, text)
  return [root, (await call<{ id: string }>('POST', '/api/researches', { path: root })).id] as const
}
beforeEach(async () => {
  n++
  const lib = path.join(tmp, `topic-lib-${n}`)
  put(lib, 'concepts/planar.md', '---\ntitle: Planar graph\n---\nA graph.\n')
  ;[a, A] = await project(`gamma-${n}`, { t: 'title: Topic T\ndescription: What it holds\nstar: true\npreview:\n  text: abc\n  image: workbench/figures/topics/t.png\n  color: teal\n', keep: 'title: Kept\n' })
  ;[b, B] = await project(`delta-${n}`, { other: 'title: Other\n' })
  app.registry.setLibrary(lib)
  put(a, 'workbench/figures/topics/t.png', 'CARD')
  put(a, 'workbench/figures/one.png', 'ONE')
  put(a, 'workbench/figures/both.png', 'BOTH')
  note(a, file('first', 't'), 'First', 'See [[Second]] and [[second|the second]], [file](../second/note.md), [[Outside]], [[Planar graph]].\n\n![[one.png]]\n\n![[both.png]]\n', { topics: ['t', 'keep'] })
  note(a, file('second', 't'), 'Second', 'Back to [[First#Part]].\n\n![[one.png]]\n', { topics: ['t'] })
  note(a, file('outside', 'keep'), 'Outside', 'By [[First]] and [[Second]].\n\n![[both.png]]\n', { topics: ['keep', 't'] })
  note(b, file('far', 'other'), 'Far', `By [first](${address(A, file('first', 't'))}).\n`, { topics: ['other'] })
})

describe('새 주제로', () => {
  it('주제 · 노트 · 그림 · 기록을 함께 옮기고, 함께 옮긴 노트끼리의 [[이름]]은 그대로다', async () => {
    put(a, 'workbench/comments/note-first.md', `# 코멘트 · First\n<!-- rw-source: ${file('first', 't')} -->\n\n## c-20261201-100000 · 메모 · 전체\n\nOne.\n`)
    put(a, 'workbench/comments/topic-t.md', '# 코멘트 · 주제 T\n<!-- rw-source: t -->\n\n## c-20261201-110000 · 메모 · 전체\n\nTwo.\n')
    const { p, moved } = await move({ rid: B, group: null })
    expect(p).toMatchObject({ notes: 2, records: 2, stays: { tasks: 0, notes: ['Outside'] } })
    expect(p.pictures.sort((x, y) => (x.name < y.name ? -1 : 1))).toEqual([{ name: 'both.png', copy: true }, { name: 'one.png', copy: false }])
    expect(p.links.map((l) => l.title).sort()).toEqual(['Far', 'Outside'])
    expect(moved).toMatchObject({ rid: B, tid: 't', title: 'Topic T', links: 2 })
    expect(moved.docs.sort()).toEqual([file('first', 't'), file('second', 't')])

    const first = get(b, file('first', 't'))
    expect(first).toContain('See [[Second]] and [[second|the second]]')
    expect(first).toContain(`[file](${address(B, file('second', 't'))})`)
    expect(first).toContain(`[Outside](${address(A, file('outside', 'keep'))})`)
    expect(first).toContain('[[Planar graph]]')
    expect(get(b, file('second', 't'))).toContain('[[First#Part]]')
    expect(get(b, file('far', 'other'))).toContain(`[first](${address(B, file('first', 't'))})`)
    expect(get(a, file('outside', 'keep'))).toContain(`By [First](${address(B, file('first', 't'))})`)
    expect(YAML.parse(get(b, 'workbench/topics/t/first/note.yaml'))).toEqual({ name: 'First', topics: ['t'] })

    expect(YAML.parse(get(b, 'workbench/research.yaml')).topics).toEqual(['other', 't'])
    expect(YAML.parse(get(b, 'workbench/topics/t/topic.yaml'))).toEqual({ title: 'Topic T', description: 'What it holds', star: true, preview: { text: 'abc', image: 'workbench/figures/topics/t.png', color: 'teal' } })
    expect(get(b, 'workbench/figures/topics/t.png')).toBe('CARD')
    expect(get(b, 'workbench/figures/one.png')).toBe('ONE')
    expect(get(b, 'workbench/comments/note-first.md')).toContain(`rw-source: ${file('first', 't')}`)
    expect(get(b, 'workbench/comments/topic-t.md')).toContain('Two.')

    expect(YAML.parse(get(a, 'workbench/research.yaml')).topics).toEqual(['keep'])
    for (const f of ['workbench/topics/t', 'workbench/figures/topics/t.png', 'workbench/figures/one.png', 'workbench/comments/note-first.md', 'workbench/comments/topic-t.md']) expect(has(a, f), f).toBe(false)
    expect(has(a, 'workbench/figures/both.png')).toBe(true)
    expect(YAML.parse(get(a, 'workbench/topics/keep/outside/note.yaml')).topics).toEqual(['keep'])
  })

  it('알림의 되돌리기 한 번이면 두 프로젝트가 처음 그대로다', async () => {
    const before = [snapshot(a), snapshot(b)]
    const { moved } = await move({ rid: B, group: null })
    expect([snapshot(a), snapshot(b)]).not.toEqual(before)
    expect(await undo(moved.undo)).toMatchObject({ rid: A, skipped: [] })
    expect([snapshot(a), snapshot(b)]).toEqual(before)
    expect(has(b, 'workbench/topics/t')).toBe(false)
  })

  it('옮긴 뒤 노트를 고쳤거나 그 주제에 새 노트를 넣었으면 되돌리지 않고 이름을 알린다', async () => {
    const { moved } = await move({ rid: B, group: null }), at = file('first', 't'), was = get(b, at)
    put(b, at, `${was}\nNew line.\n`)
    expect(JSON.stringify(await undo(moved.undo, 409))).toContain('First')
    put(b, at, was)
    note(b, file('newer', 't'), 'Newer', 'x\n', { topics: ['t'] })
    const now = [snapshot(a), snapshot(b)]
    expect(JSON.stringify(await undo(moved.undo, 409))).toContain('Newer')
    expect([snapshot(a), snapshot(b)]).toEqual(now)
  })

  it('쓰다가 실패하면 두 프로젝트를 처음으로 되돌린다', async () => {
    const before = [snapshot(a), snapshot(b)], p = await preview({ rid: B, group: null })
    const spy = vi.spyOn(noteList, 'dropTopicsFromNotes').mockImplementation(() => { throw new Error('disk full') })
    try { await call('POST', url(), { to: { rid: B, group: null }, plan: p.plan }, 500) } finally { spy.mockRestore() }
    expect([snapshot(a), snapshot(b)]).toEqual(before)
  })

  it('주제 폴더를 쓰지 않는 프로젝트로도 옮긴다', async () => {
    const root = makeRepo(`flat-${n}`, false)
    put(root, 'workbench/research.yaml', 'title: Flat\n')
    const { id } = await call<{ id: string }>('POST', '/api/researches', { path: root })
    await move({ rid: id, group: null })
    expect(YAML.parse(get(root, 'workbench/research.yaml')).topics).toMatchObject([{ id: 't', title: 'Topic T' }])
    expect(get(root, file('first'))).toContain('[[Second]]')
    expect(YAML.parse(get(root, 'workbench/notes/first/note.yaml')).topics).toEqual(['t'])
  })

  it('id나 폴더 이름이 이미 쓰였으면 겹치지 않는 이름을 쓴다', async () => {
    put(b, 'workbench/topics/t/topic.yaml', 'title: Another\n')
    note(b, file('plan-a', 'other'), 'Someone else', 'x\n', { topics: ['other'] })
    note(a, file('plan-a', 't'), 'Strategy', 'From [[First]].\n', { topics: ['t'] })
    note(a, file('outside', 'keep'), 'Outside', 'By [[plan-a]].\n', { topics: ['keep'] })
    const { moved } = await move({ rid: B, group: null })
    expect(moved.tid).toBe('t-2')
    expect(get(b, file('second', 't-2'))).toContain('[[First#Part]]')
    expect(get(b, file('plan-a-2', 't-2'))).toContain('[[First]]')
    expect(get(a, file('outside', 'keep'))).toContain(address(B, file('plan-a-2', 't-2')))
    expect(get(b, 'workbench/figures/topics/t-2.png')).toBe('CARD')
  })

  it('프로젝트의 그림을 건 카드는 그림을 복사하고 새 프로젝트의 그림을 건다', async () => {
    put(a, 'workbench/topics/t/topic.yaml', `title: Topic T\npreview:\n  image: figure:${A}/one.png\n`)
    await move({ rid: B, group: null })
    expect(YAML.parse(get(b, 'workbench/topics/t/topic.yaml')).preview.image).toBe(`figure:${B}/one.png`)
    expect(get(b, 'workbench/figures/one.png')).toBe('ONE')
    expect((await app.inject({ method: 'GET', url: `/api/researches/${B}/topics/t/image` })).statusCode).toBe(302)
  })
})

describe('검토에서 찾은 것 (12/29)', () => {
  const RECORD = '# 코멘트\n<!-- rw-source: x -->\n\n## c-20261203-100000 · 메모 · 전체\n\nNew.\n'
  it('100MB가 넘는 그림과 저장할 수 없는 주제 이름은 옮기기 전에 거절한다', async () => {
    fs.truncateSync(path.join(a, 'workbench/figures/one.png'), 101 * 1024 * 1024)
    expect((await preview({ rid: B, group: null })).refuse).toContain('one.png')
    put(a, 'workbench/figures/one.png', 'ONE')
    put(a, 'workbench/topics/t/topic.yaml', `title: ${'가'.repeat(81)}\n`)
    expect((await preview({ rid: B, group: null })).refuse).toContain('80')
  })
  it('topic.yaml의 주석과 앱이 모르는 칸도 함께 간다', async () => {
    put(a, 'workbench/topics/t/topic.yaml', '# my plan\ntitle: Topic T\nowner: someone\n')
    await move({ rid: B, group: null })
    expect(get(b, 'workbench/topics/t/topic.yaml')).toBe('# my plan\ntitle: Topic T\nowner: someone\n')
  })
  it.each([['노트에', 'note-first', null], ['새 주제에', 'topic-t', null], ['합친 주제의 기록에', 'topic-other', 'other']] as const)('옮긴 뒤 %s 기록을 달았으면 되돌리지 않는다', async (_, target, group) => {
    if (group) {
      put(a, 'workbench/comments/topic-t.md', RECORD.replace('1203', '1201'))
      put(b, 'workbench/comments/topic-other.md', RECORD.replace('1203', '1202'))
    }
    const { moved } = await move({ rid: B, group }), at = `workbench/comments/${target}.md`
    put(b, at, group ? get(b, at) + RECORD.slice(RECORD.indexOf('## ')) : RECORD)
    const now = [snapshot(a), snapshot(b)]
    await undo(moved.undo, 409)
    expect([snapshot(a), snapshot(b)]).toEqual(now)
  })
  it('받는 프로젝트의 노트에 옛 주제 id가 남아 있으면 그 id를 쓰지 않는다', async () => {
    note(b, file('far', 'other'), 'Far', 'x\n', { topics: ['other', 't'] })
    const { moved } = await move({ rid: B, group: null })
    expect(moved.tid).toBe('t-2')
    await undo(moved.undo)
  })
  it('되돌려도 실행 권한이 남는다', async () => {
    const run = path.join(a, 'workbench/topics/t/first/run.sh')
    fs.writeFileSync(run, 'echo\n', { mode: 0o700 })
    const { moved } = await move({ rid: B, group: null })
    await undo(moved.undo)
    expect(fs.statSync(run).mode & 0o777).toBe(0o700)
  })
  it('단 기록을 다시 지웠으면 되돌린다', async () => {
    const { moved } = await move({ rid: B, group: null })
    put(b, 'workbench/comments/note-first.md', RECORD.slice(0, RECORD.indexOf('## ')))
    await undo(moved.undo)
    expect(has(a, file('first', 't'))).toBe(true)
  })
  it('남는 노트의 폴더를 옮기다 되돌릴 수 없게 될 파일이 있으면 미리 거절한다', async () => {
    note(a, file('loose'), 'Loose', 'x\n', { topics: ['keep', 't'] })
    fs.symlinkSync('/nowhere', path.join(a, 'workbench/notes/loose/data'))
    expect((await preview({ rid: B, group: null })).refuse).toContain('Loose')
  })
})

describe('있는 주제에 합치기', () => {
  it('노트와 기록만 넣고 받는 주제의 이름 · 설명은 그대로다. 되돌리면 처음 그대로다', async () => {
    put(a, 'workbench/comments/topic-t.md', '# 코멘트 · 주제 T\n<!-- rw-source: t -->\n\n## c-20261201-110000 · 메모 · 전체\n\nTwo.\n')
    put(b, 'workbench/comments/topic-other.md', '# 코멘트 · 주제 O\n<!-- rw-source: other -->\n\n## c-20261202-110000 · 메모 · 전체\n\nOld.\n')
    const before = [snapshot(a), snapshot(b)]
    const { moved } = await move({ rid: B, group: 'other' })
    expect(moved).toMatchObject({ tid: 'other', title: 'Other' })
    expect(get(b, 'workbench/topics/other/topic.yaml')).toBe('title: Other\n')
    expect(YAML.parse(get(b, 'workbench/topics/other/first/note.yaml')).topics).toEqual(['other'])
    expect(get(b, 'workbench/comments/topic-other.md')).toMatch(/Old\.\n\n## c-20261201-110000[^]*Two\./)
    await undo(moved.undo)
    expect([snapshot(a), snapshot(b)]).toEqual(before)
  })
})

describe('옮기지 않는 때', () => {
  const none = async (to: To, plan: string) => {
    const before = [snapshot(a), snapshot(b)]
    await call('POST', url(), { to, plan }, 409)
    expect([snapshot(a), snapshot(b)]).toEqual(before)
  }
  it('노트 하나라도 잠겼거나 이름이 겹치면 까닭을 모두 보이고 하나도 옮기지 않는다', async () => {
    note(a, file('second', 't'), 'Second', 'x\n', { topics: ['t'], locked: true })
    note(b, file('one', 'other'), 'First', 'x\n', { topics: ['other'] })
    const to = { rid: B, group: null }, p = await preview(to)
    expect(p.blocked.map((x) => [x.title, x.why]).sort()).toEqual([['First', 'other'], ['Second', 'locked']])
    expect(p.notes).toBe(2)
    await none(to, p.plan)
  })
  it('옮길 곳에 이름은 같고 내용이 다른 그림이 있으면 그 노트를 알린다', async () => {
    put(b, 'workbench/figures/one.png', 'DIFFERENT')
    const to = { rid: B, group: null }, p = await preview(to)
    expect(p.blocked.map((x) => x.title).sort()).toEqual(['First', 'Second'])
    await none(to, p.plan)
  })
  it('프로젝트 설명이 가리키는 노트와 LaTeX 노트는 까닭을 알린다', async () => {
    put(a, 'workbench/research.yaml', `title: G\nquestion: See [first](${file('first', 't')})\ntopics: [t, keep]\n`)
    put(a, 'workbench/topics/t/paper/main.tex', '\\section{X}\n')
    put(a, 'workbench/topics/t/paper/note.yaml', 'name: Paper\ntopics: [t]\n')
    const p = await preview({ rid: B, group: null })
    expect(Object.fromEntries(p.blocked.map((x) => [x.title, x.message]))).toMatchObject({ First: expect.stringContaining('프로젝트 설명'), Paper: expect.stringContaining('LaTeX') })
    expect(p.notes).toBe(3)
  })
  it('본 뒤에 노트나 주제가 바뀌었으면 옮기지 않는다', async () => {
    const to = { rid: B, group: null }, p = await preview(to)
    put(a, 'workbench/topics/t/topic.yaml', 'title: Renamed\n')
    await none(to, p.plan)
  })
  it('같은 이름의 주제가 있으면 합치기를 권하고, 같은 프로젝트와 장을 묶은 주제는 거절한다', async () => {
    put(b, 'workbench/topics/other/topic.yaml', 'title: topic t\n')
    expect((await preview({ rid: B, group: null })).refuse).toContain('topic t')
    expect((await preview({ rid: B, group: 'other' })).refuse).toBeUndefined()
    expect((await preview({ rid: A, group: null })).refuse).toBeTruthy()
    put(a, 'workbench/topics/keep/topic.yaml', 'title: Kept\nparts: [main.tex]\n')
    expect((await preview({ rid: B, group: null }, 'keep')).refuse).toBeTruthy()
    await call('POST', `${url('none')}/preview`, { to: { rid: B, group: null } }, 404)
  })
  it('에이전트는 옮기지 못한다', async () => {
    const to = { rid: B, group: null }, p = await preview(to)
    await call('POST', url(), { to, plan: p.plan }, 403, { 'x-rw-agent': 'claude' })
  })
})

it('고를 수 있는 곳에는 지금 자리와 다른 프로젝트의 주제가 있고 라이브러리는 없다', async () => {
  const p = await call<DocMovePlaces>('GET', url())
  expect(p.here).toEqual({ rid: A, group: 't' })
  expect(p.library).toBeNull()
  expect(p.projects.find((x) => x.rid === B)?.topics.map((x) => x.title)).toEqual(['Other'])
})
