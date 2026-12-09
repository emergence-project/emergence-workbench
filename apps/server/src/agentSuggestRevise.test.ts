import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RESTART_WHY, ReviseState } from './agentSuggestRevise.js'

describe('ReviseState: 다시 제안 상태를 파일에 남긴다', () => {
  let dir = ''
  let file = ''
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-revise-')); file = path.join(dir, 'agent-edits', 'revise-abc.json') })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('파일 이름은 제안 기록 파일 옆', () => {
    expect(ReviseState.fileFor('/c/agent-edits/edits-123abc.json')).toBe(path.join('/c/agent-edits', 'revise-123abc.json'))
  })

  it('바꿀 때마다 쓰고, 다시 읽으면 실패 까닭과 대화에 맡긴 것이 남는다', () => {
    const a = new ReviseState(file)
    a.revising.set('s1', { chat: { id: 'c1', rid: 'r' }, at: 'T1' })
    a.failed.set('s2', { why: '답에 새 글이 없음' })
    a.failed.set('s3', { why: '대화가 바꾸지 않고 끝남', chat: { id: 'c2', rid: 'r' }, at: 'T3' })
    const b = new ReviseState(file)
    expect(b.revising.get('s1')).toEqual({ chat: { id: 'c1', rid: 'r' }, at: 'T1' })
    expect(b.failed.get('s2')).toEqual({ why: '답에 새 글이 없음' })
    expect(b.failed.get('s3')).toEqual({ why: '대화가 바꾸지 않고 끝남', chat: { id: 'c2', rid: 'r' }, at: 'T3' })
  })

  it('대화가 맡을 시간 · 맡음 · 보낸 의견도 남는다 (12/8 #928: 다시 켜도 그 시간이 지나면 풀린다)', () => {
    const a = new ReviseState(file)
    a.revising.set('s1', { chat: { id: 'c1', rid: 'r' }, at: 'T1', until: '2026-12-08T10:30:00.000Z', text: '더 짧게' })
    a.revising.set('s2', { chat: { id: 'c2', rid: 'r' }, at: 'T2', until: '2026-12-08T10:31:00.000Z', taken: true, text: 'x', prompt: 'The user left a comment', line: '2026-12-08T10:01:00.000Z' })
    const b = new ReviseState(file)
    expect(b.revising.get('s1')).toEqual({ chat: { id: 'c1', rid: 'r' }, at: 'T1', until: '2026-12-08T10:30:00.000Z', text: '더 짧게' })
    expect(b.revising.get('s2')).toEqual({ chat: { id: 'c2', rid: 'r' }, at: 'T2', until: '2026-12-08T10:31:00.000Z', taken: true, text: 'x', prompt: 'The user left a comment', line: '2026-12-08T10:01:00.000Z' })
  })

  it('한 번짜리 실행이 고치던 것은 다시 켜면 실패로 바뀐다', () => {
    new ReviseState(file).revising.set('s1', { at: 'T1' })
    const b = new ReviseState(file)
    expect(b.revising.has('s1')).toBe(false)
    expect(b.failed.get('s1')).toEqual({ why: RESTART_WHY() })
    expect(new ReviseState(file).failed.get('s1')).toEqual({ why: RESTART_WHY() }) // 바꾼 것도 파일에 남는다
  })

  it('없어진 제안의 줄은 읽을 때 버린다', () => {
    const a = new ReviseState(file)
    a.failed.set('gone', { why: 'x' })
    a.failed.set('kept', { why: 'y' })
    const b = new ReviseState(file, new Set(['kept']))
    expect([...b.failed.keys()]).toEqual(['kept'])
    expect([...new ReviseState(file).failed.keys()]).toEqual(['kept'])
  })

  it('다 비면 파일을 지우고, 깨진 파일은 빈 상태로 시작한다', () => {
    const a = new ReviseState(file)
    a.failed.set('s', { why: 'x' })
    expect(fs.existsSync(file)).toBe(true)
    a.failed.delete('s')
    expect(fs.existsSync(file)).toBe(false)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, '{ not json')
    const b = new ReviseState(file)
    expect(b.revising.size + b.failed.size).toBe(0)
  })

  it('모양이 틀린 줄은 버린다', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({ revising: { a: { chat: 1 }, b: 'x' }, failed: { c: { why: 3 }, d: { why: 'ok', chat: { id: 1 } } } }))
    const s = new ReviseState(file)
    expect(s.revising.size).toBe(0)
    expect([...s.failed]).toEqual([['d', { why: 'ok' }]])
  })
})
