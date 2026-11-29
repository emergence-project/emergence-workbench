// 기록 읽기 캐시 (11/29 사용자 결정 「기록이 많아져도」): 바뀐 파일만 다시 읽되, 쓰고 바로 읽거나 노트 · 기록 파일이 밖에서 바뀌어도 지난 글이 나오지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addComment, listComments, listRecords, readComments, updateComment } from './comments.js'
import { hashOf } from './fsutil.js'
import { SETTLE_MS, settling } from './readCache.js'
import { app, R, repo, useSampleApp } from './testkit.js'

let repository: string
let root: string
const realNow = Date.now
/** 시계를 앞으로 돌려 방금 쓴 파일도 「자리 잡은」 것으로 보게 한다 (캐시가 실제로 쓰이는 길을 시험한다) */
const later = () => vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 60_000)
const recordFile = (target: string) => path.join(root, 'comments', `${target}.md`)
const writeNote = (lines: string[]) => {
  const file = path.join(repository, 'workbench/notes/cache/note.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${lines.join('\n')}\n`)
  return file
}
const source = 'workbench/notes/cache/note.md'

beforeEach(() => {
  repository = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-record-cache-'))
  root = path.join(repository, 'workbench')
  fs.mkdirSync(root)
})
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(repository, { recursive: true, force: true }) })

describe('기록 읽기 캐시', () => {
  it('막 바뀐 파일은 캐시를 믿지 않는다 (시각 단위가 거친 파일 시스템에서 같은 도장이 나와도)', () => {
    const stat = { mtimeMs: 1_000_000, ctimeMs: 1_000_000 } as fs.Stats
    expect(settling(stat, 1_000_000 + SETTLE_MS - 1)).toBe(true)
    expect(settling(stat, 1_000_000 + SETTLE_MS + 1)).toBe(false)
    // 다른 컴퓨터에서 받아 시각이 앞선 파일도 믿지 않는다
    expect(settling(stat, 1_000_000 - 5_000)).toBe(true)
  })

  it('그대로인 파일은 다시 읽지 않고, 돌려준 값을 고쳐도 캐시는 그대로다', () => {
    later()
    addComment(root, 'project', { kind: '메모', title: '프로젝트', text: '처음 메모' })
    const read = vi.spyOn(fs, 'readFileSync')
    const first = listComments(root)
    const calls = read.mock.calls.length
    first[0]!.comments[0]!.body = '바꿔 버림'
    first[0]!.comments.length = 0
    const again = listComments(root)
    expect(read.mock.calls.length).toBe(calls)
    expect(again[0]!.comments.map((c) => c.body)).toEqual(['처음 메모'])
    expect(listRecords(root, '프로젝트')[0]!.comments.map((c) => c.body)).toEqual(['처음 메모'])
  })

  it('쓰고 바로 읽으면 새 글과 새 해시가 나오고, 지난 해시로 고치면 409', () => {
    later()
    const { entry, hash } = addComment(root, 'project', { kind: '할 일', title: '프로젝트', text: '할 일 하나' })
    expect(readComments(root, 'project').hash).toBe(hash)
    const next = updateComment(root, 'project', entry.id, { state: '끝냄' }, hash, { journal: false })
    const now = readComments(root, 'project')
    expect(now.comments[0]!.state).toBe('끝냄')
    expect(now.hash).toBe(next.hash)
    expect(now.hash).toBe(hashOf(fs.readFileSync(recordFile('project'), 'utf8')))
    expect(() => updateComment(root, 'project', entry.id, { state: '대기' }, hash, { journal: false })).toThrow(/다른 곳에서/)
  })

  it('밖에서 같은 길이로 바꿔 쓰고 고친 시각을 되돌려도 새 글을 읽는다', () => {
    later()
    addComment(root, 'project', { kind: '메모', title: '프로젝트', text: 'AAAA' })
    const file = recordFile('project')
    const before = fs.statSync(file)
    expect(listComments(root)[0]!.comments[0]!.body).toBe('AAAA')
    // 제자리 쓰기(같은 inode) · 같은 크기 · 같은 mtime: ctime만 다르다
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('AAAA', 'BBBB'))
    fs.utimesSync(file, before.atime, before.mtime)
    expect(listComments(root)[0]!.comments[0]!.body).toBe('BBBB')
    // 원자적 바꿔 쓰기(다른 inode)
    fs.writeFileSync(`${file}.tmp`, fs.readFileSync(file, 'utf8').replace('BBBB', 'CCCC'))
    fs.renameSync(`${file}.tmp`, file)
    expect(readComments(root, 'project').comments[0]!.body).toBe('CCCC')
    // 지운 파일
    fs.rmSync(file)
    expect(readComments(root, 'project').comments).toEqual([])
    expect(listComments(root)).toEqual([])
  })

  it('인용 위치는 노트가 바뀌면 다시 찾는다 (기록 파일은 그대로여도)', () => {
    later()
    const note = writeNote(['# 노트', '', '첫 줄', '고른 글이 여기 있다', '끝'])
    addComment(root, 'note-cache', { kind: '메모', title: '노트', source, text: '여기', quote: '고른 글', line: 4, prefix: '', suffix: '이 여기' })
    expect(readComments(root, 'note-cache').comments[0]).toMatchObject({ line: 4 })
    expect(listRecords(root, '프로젝트').find((f) => f.target === 'note-cache')!.comments[0]).toMatchObject({ line: 4 })
    // 위에 두 줄을 더한다
    writeNote(['# 노트', '', '더한 줄', '또 더한 줄', '첫 줄', '고른 글이 여기 있다', '끝'])
    expect(readComments(root, 'note-cache').comments[0]).toMatchObject({ line: 6 })
    expect(listRecords(root, '프로젝트').find((f) => f.target === 'note-cache')!.comments[0]).toMatchObject({ line: 6 })
    // 인용한 글이 사라지면 분실
    writeNote(['# 노트', '', '다른 글뿐'])
    expect(readComments(root, 'note-cache').comments[0]!.lost).toBe(true)
    // 다시 돌아오면 분실이 풀린다 (캐시에 남은 분실 표시를 쓰지 않는다)
    fs.rmSync(note)
    writeNote(['고른 글이 여기 있다'])
    expect(readComments(root, 'note-cache').comments[0]).toMatchObject({ line: 1 })
    expect(readComments(root, 'note-cache').comments[0]!.lost).toBeUndefined()
  })

  it('막 쓴 파일은 시계를 돌리지 않아도 바로 새 글을 읽는다', () => {
    addComment(root, 'project', { kind: '메모', title: '프로젝트', text: '하나' })
    expect(listComments(root)[0]!.comments).toHaveLength(1)
    addComment(root, 'project', { kind: '메모', title: '프로젝트', text: '둘' })
    expect(listComments(root)[0]!.comments.map((c) => c.body)).toEqual(['하나', '둘'])
    const file = recordFile('project')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('하나', '셋'))
    expect(readComments(root, 'project').comments.map((c) => c.body)).toEqual(['셋', '둘'])
  })
})

describe('기록 API와 캐시', () => {
  useSampleApp()

  it('API로 쓰고 바로 읽거나 파일을 밖에서 바꿔도 목록 · 파일 · 409가 지금 파일을 따른다', async () => {
    later()
    const add = await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '할 일', title: '프로젝트', text: '캐시 시험 할 일' } })
    expect(add.statusCode).toBe(200)
    const { entry, hash } = add.json() as { entry: { id: string }; hash: string }
    const listed = (await app.inject({ method: 'GET', url: `${R}/records` })).json().files.find((f: { target: string }) => f.target === 'project')
    expect(listed.hash).toBe(hash)
    expect(listed.comments.map((c: { body: string }) => c.body)).toContain('캐시 시험 할 일')
    // 밖에서 글을 바꾼다 (에이전트가 파일에 답을 덧붙이듯)
    const file = path.join(repo, 'workbench/comments/project.md')
    fs.appendFileSync(file, '\n### 답 · claude · 2026-11-29 10:00\n\n밖에서 단 답\n\n- 상태: 답함\n')
    const read = (await app.inject({ method: 'GET', url: `${R}/comments/project` })).json()
    expect(read.hash).toBe(hashOf(fs.readFileSync(file, 'utf8')))
    expect(read.comments.find((c: { id: string }) => c.id === entry.id).answers.map((a: { body: string }) => a.body)).toEqual(['밖에서 단 답'])
    // 읽기 전 해시로 고치면 409와 지금 해시
    const stale = await app.inject({ method: 'PATCH', url: `${R}/comments/project/${entry.id}`, payload: { state: '끝냄', baseHash: hash } })
    expect(stale.statusCode).toBe(409)
    expect(stale.json().currentHash).toBe(read.hash)
    const ok = await app.inject({ method: 'PATCH', url: `${R}/comments/project/${entry.id}`, payload: { state: '끝냄', baseHash: read.hash } })
    expect(ok.statusCode).toBe(200)
    const after = (await app.inject({ method: 'GET', url: `${R}/records` })).json().files.find((f: { target: string }) => f.target === 'project')
    expect(after.comments.find((c: { id: string }) => c.id === entry.id).state).toBe('끝냄')
  })
})
