import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { heavyChanged, heavyFacts, heavyShown, toldOf } from './heavyFacts'

describe('heavyFacts: 무거운 카드가 지울 것을 사실로 (12/25 할 일 99)', () => {
  let repo = ''
  beforeAll(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hf-')))
    fs.mkdirSync(path.join(repo, 'old/sub'), { recursive: true })
    for (const f of ['old/a.txt', 'old/b.txt', 'old/sub/c.txt']) fs.writeFileSync(path.join(repo, f), 'x')
    fs.writeFileSync(path.join(repo, 'note.md'), '---\ntitle: Petz recovery\n---\nbody')
    fs.writeFileSync(path.join(repo, 'plain.md'), '# Heading title\n')
    fs.writeFileSync(path.join(repo, 'x.py'), 'print(1)')
  })
  afterAll(() => fs.rmSync(repo, { recursive: true, force: true }))
  it('파일 · 폴더 · 노트 제목 (상대 경로는 저장소로 cd 하고 시작할 때만)', () => {
    expect(heavyFacts(`cd ${repo} && rm -rf old && git rm note.md plain.md x.py`, repo)).toEqual([
      { path: 'old', dir: true, files: 3 },
      { path: 'note.md', title: 'Petz recovery' },
      { path: 'plain.md', title: 'Heading title' },
      { path: 'x.py' },
    ])
    expect(heavyFacts(`rm ${repo}/x.py ${repo}/x.py`, repo)).toEqual([{ path: 'x.py' }])
  })
  it('확실하지 않으면 빈 목록 (카드는 명령만 보이고 문장을 받는다)', () => {
    for (const cmd of ['rm x.py', 'rm $X', 'rm *.py', 'cd old && rm a.txt', 'rm "x.py"', `rm ${repo}/../y`, `rm ${repo}/.git/config`, `rm -rf ${repo}/.GIT`,
      `ls && rm ${repo}/x.py`, 'rm /etc/hosts', `rmdir -p ${repo}/old/sub`, `cd ${repo} && git rm -r x.py :/`, `cd ${repo} && rm x.py =ls`,
      `cd ${repo} && rm x.py missing`, `cd ${repo} && rm x.py\u3000plain.md`, `cd ${repo} && rm x.py\u00a0plain.md`, `cd ${repo} && rm x.py\rplain.md`, `cd ${repo} && rm -rf old/`, `cd ${repo} && rm x.py -- plain.md`])
      expect(heavyFacts(cmd, repo), cmd).toEqual([])
  })
  it('버튼 한 번으로 허락하므로 링크 · 저장소 밖으로 이어진 폴더 · 20개 넘는 목록은 읽지 않는다 (12/25)', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-out-'))
    fs.writeFileSync(path.join(out, 'keep.txt'), 'x')
    fs.symlinkSync(out, path.join(repo, 'link'))
    for (const cmd of ['rm -rf link/', 'rm link/keep.txt', 'rm -rf link']) expect(heavyFacts(`cd ${repo} && ${cmd}`, repo), cmd).toEqual([])
    fs.rmSync(path.join(repo, 'link'))
    fs.rmSync(out, { recursive: true, force: true })
    fs.mkdirSync(path.join(repo, 'many'))
    const names = Array.from({ length: 21 }, (_, i) => `many/f${i}.txt`)
    for (const f of names) fs.writeFileSync(path.join(repo, f), 'x')
    expect(heavyFacts(`cd ${repo} && rm ${names.slice(0, 20).join(' ')}`, repo)).toHaveLength(20)
    expect(heavyFacts(`cd ${repo} && rm ${names.join(' ')}`, repo)).toEqual([])
  })
  it('실행 직전에 다시 읽어 바뀌었으면 알린다', () => {
    const input = { command: `cd ${repo} && rm -rf old` }
    const shown = heavyFacts(input.command, repo)
    expect(heavyChanged(shown, input, repo)).toBe(false)
    fs.writeFileSync(path.join(repo, 'old/new.txt'), 'x')
    expect(heavyChanged(shown, input, repo)).toBe(true)
  })
  it('Bash 만, 에이전트 설명은 Bash 의 description', () => {
    expect(heavyShown('Bash', { command: `rm ${repo}/x.py`, description: ' Remove the old script ' }, repo)).toEqual({ targets: [{ path: 'x.py' }], told: 'Remove the old script' })
    expect(heavyShown('Bash', { command: 'rm $X' }, repo)).toEqual({})
    expect(heavyShown('mcp__x__send', { command: `rm ${repo}/x.py` }, repo)).toEqual({})
    expect(heavyShown('mcp__x__send', { description: 'Body of the issue' }, repo)).toEqual({})
  })
  it('에이전트의 설명은 무겁지 않은 카드에도 (12/23 시안 permit-one-press): Bash 의 description 만, 400자까지', () => {
    expect(toldOf('Bash', { command: 'ls', description: ' List the files ' })).toEqual({ told: 'List the files' })
    expect(toldOf('Bash', { command: 'ls' })).toEqual({})
    expect(toldOf('Bash', { command: 'ls', description: '   ' })).toEqual({})
    expect(toldOf('Bash', { command: 'ls', description: 'x'.repeat(500) }).told).toHaveLength(400)
    expect(toldOf('mcp__github__create_issue', { description: 'Body of the issue' })).toEqual({})
    // 보이지 않는 글자만 있는 설명은 없는 것으로, 섞인 제어 · 방향 글자는 지운다 (12/25 검토 4)
    for (const blank of ['\u200B\u200C\u200D', '\u202E\u2066\u2069', '\u3000\u3000', '\uFEFF \t\n', '\u3164\u115F']) expect(toldOf('Bash', { command: 'ls', description: blank }), JSON.stringify(blank)).toEqual({})
    expect(toldOf('Bash', { command: 'ls', description: '노트\u202E 목록\u200B 보기\n\u0007끝' })).toEqual({ told: '노트 목록 보기 끝' })
  })
})
