import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { infoText } from '@rw/core/contract/conceptInfo'
import { holdHumanEdits,humanBlocks, takeInto } from './agentSuggest.js'

let dir: string
const file = () => path.join(dir, 'workbench/notes/a/note.md')
const save = (text: string, who: [string, string], body?: string) => {
  fs.mkdirSync(path.dirname(file()), { recursive: true })
  fs.writeFileSync(file(), text)
  const g = (...a: string[]) => execFileSync('git', ['-c', `user.name=${who[0]}`, '-c', `user.email=${who[1]}`, '-c', 'commit.gpgsign=false', ...a], { cwd: dir })
  g('add', '-A'); g('commit', '-qm', 'x', ...(body ? ['-m', body] : []))
}
const ME: [string, string] = ['홍길동', 'me@example.com']
const CLAUDE: [string, string] = ['Claude', 'claude@agents.emergence-workbench']

beforeEach(() => { dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-suggest-')); execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir }) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('내 문단은 제안으로 (11/16 시안 2절 ②)', () => {
  it('git blame으로 사람이 마지막에 쓴 문단을 안다 (Co-Authored-By 에이전트는 에이전트, 커밋 안 한 줄은 사람)', async () => {
    save('# 제목\n\n내 문단 하나.\n\n내 문단 둘.\n', ME)
    save('# 제목\n\n내 문단 하나.\n\n내 문단 둘.\n\n에이전트 문단.\n', CLAUDE)
    save('# 제목\n\n내 문단 하나.\n\n받은 제안 문단.\n\n에이전트 문단.\n', ME, 'Co-Authored-By: Claude <claude@agents.emergence-workbench>')
    expect([...(await humanBlocks(file()))!].sort()).toEqual(['# 제목', '내 문단 하나.'])
    fs.appendFileSync(file(), '\n아직 안 올린 글.\n')
    expect((await humanBlocks(file()))!.has('아직 안 올린 글.')).toBe(true)
  })

  it('끝에 줄바꿈이 없던 내 마지막 문단은 에이전트가 그 뒤에 문단을 더해도 내 문단이다. 줄 끝 빈칸만 지운 문단도 같다', async () => {
    save('# 제목\n\n빈칸이 남은 문단. \n\n내 끝 문단.', ME)
    save('# 제목\n\n빈칸이 남은 문단.\n\n내 끝 문단.\n\n에이전트 문단.\n', CLAUDE)
    expect([...(await humanBlocks(file()))!].sort()).toEqual(['# 제목', '내 끝 문단.', '빈칸이 남은 문단.'])
    // 에이전트 문단의 들여쓰기만 사용자가 바꾸면 사용자의 문단이 된다
    save('# 제목\n\n빈칸이 남은 문단.\n\n내 끝 문단.\n\n  에이전트 문단.\n', ME)
    expect((await humanBlocks(file()))!.has('에이전트 문단.')).toBe(true)
  })

  it('git 밖이면 null: 주인을 모름 (쓰는 쪽이 모든 문단을 사람 것으로 본다)', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-nogit-'))
    fs.writeFileSync(path.join(out, 'n.md'), 'a\n')
    expect(await humanBlocks(path.join(out, 'n.md'))).toBeNull()
    fs.rmSync(out, { recursive: true, force: true })
  })

  it('사람 문단을 바꾸는 곳은 빼고 제안으로, 에이전트 문단 · 새 문단은 그대로 쓴다', () => {
    const text = '## Setup\n\n내 문단.\n\n에이전트 문단.\n'
    const next = '## Setup\n\n내 문단을 고침.\n\n에이전트 문단 고침.\n\n새 문단.\n'
    const r = holdHumanEdits(text, next, new Set(['## Setup', '내 문단.']))
    expect(r.applied).toBe('## Setup\n\n내 문단.\n\n에이전트 문단 고침.\n\n새 문단.\n')
    expect(r.held).toEqual([{ before: '내 문단.', after: '내 문단을 고침.', section: 'Setup' }])
  })

  it('개념노트의 첫 문단 앞에 넣는 새 문단은 정보 조각이 아니라 뒤 문단과 묶여, 바뀌지 않은 글에서 승인된다 (12/28)', () => {
    const info = `${infoText({ subjects: ['x'], aliases: [], related: [], sources: [], scope: [] })}\n\n`
    const text = `${info}첫 문단.\n\n둘째 문단.\n`, next = `${info}새 문단이다.\n\n첫 문단.\n\n둘째 문단.\n`
    const r = holdHumanEdits(text, next, null)
    expect(r).toEqual({ applied: text, held: [{ before: '첫 문단.', after: '새 문단이다.\n\n첫 문단.' }] })
    expect(takeInto(text, r.held[0]!)).toBe(next)
    // 에이전트의 첫 문단을 지우고 새 문단 둘을 넣음: 새 문단만 제안으로 둘 때도 정보 조각은 그대로 남는다
    const swap = `${info}하나.\n\n둘.\n\n둘째 문단.\n`, s = holdHumanEdits(text, swap, new Set(['하나.', '둘.']))
    expect(s).toEqual({ applied: text, held: [{ before: '첫 문단.', after: '하나.\n\n둘.' }] })
    expect(takeInto(text, s.held[0]!)).toBe(swap)
  })

  it('받기는 지금 글에서 한 곳을 찾아 바꾸고, 못 찾으면 null. 지우는 제안은 뒤 빈 줄도', () => {
    expect(takeInto('a\n\n내 문단.\n\nb\n', { before: '내 문단.', after: '고친 문단.' })).toBe('a\n\n고친 문단.\n\nb\n')
    expect(takeInto('a\n\n내 문단.\n\nb\n', { before: '내 문단.', after: '' })).toBe('a\n\nb\n')
    expect(takeInto('a\n\n다른 글.\n', { before: '내 문단.', after: 'x' })).toBeNull()
    // 같은 글이 다른 문단 속에도 있으면 문단 전체가 같은 곳, 같은 문단이 또 있으면 그 절 안의 것 (12/27)
    const add = { before: '## 증명', after: '## 증명\n\n준비.' }
    expect(takeInto('# N\n\n## 증명\n\nA.\n\n## 증명 (B)\n\nB.\n', add)).toBe('# N\n\n## 증명\n\n준비.\n\nA.\n\n## 증명 (B)\n\nB.\n')
    const two = '# N\n\n## A\n\n끝.\n\n## B\n\n끝.\n'
    expect(takeInto(two, { before: '끝.', after: '끝!', section: 'B' })).toBe('# N\n\n## A\n\n끝.\n\n## B\n\n끝!\n')
    expect(takeInto(two, { before: '끝.', after: '끝!' })).toBeNull()
    expect(takeInto('끝.\n\n끝.\n', { before: '끝.', after: '끝!' })).toBeNull()
  })
})
