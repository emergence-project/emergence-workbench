import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { heavyFacts, heavyShown } from './heavyFacts'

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
  it('파일 · 폴더 · 노트 제목', () => {
    expect(heavyFacts('rm -rf old && git rm note.md plain.md x.py', repo)).toEqual([
      { path: 'old', dir: true, files: 3 },
      { path: 'note.md', title: 'Petz recovery' },
      { path: 'plain.md', title: 'Heading title' },
      { path: 'x.py' },
    ])
    expect(heavyFacts(`rm ${repo}/x.py`, repo)).toEqual([{ path: 'x.py' }])
  })
  it('확실하지 않으면 빈 목록 (카드는 명령만 보인다)', () => {
    for (const cmd of ['rm $X', 'rm *.py', 'cd old && rm a.txt', 'rm "x.py"', 'rm ../y', 'rm .git/config', 'ls && rm x.py', 'rm /etc/hosts'])
      expect(heavyFacts(cmd, repo), cmd).toEqual([])
    expect(heavyFacts('rm missing.txt', repo)).toEqual([])
  })
  it('버튼 한 번으로 허락하므로 링크 · 저장소 밖으로 이어진 폴더 · 20개 넘는 목록은 읽지 않는다 (12/25)', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-out-'))
    fs.writeFileSync(path.join(out, 'keep.txt'), 'x')
    fs.symlinkSync(out, path.join(repo, 'link'))
    expect(heavyFacts('rm -rf link/', repo)).toEqual([])
    expect(heavyFacts('rm link/keep.txt', repo)).toEqual([])
    expect(heavyFacts('rm -rf link', repo)).toEqual([])
    fs.rmSync(path.join(repo, 'link'))
    fs.rmSync(out, { recursive: true, force: true })
    fs.mkdirSync(path.join(repo, 'many'))
    const names = Array.from({ length: 21 }, (_, i) => `many/f${i}.txt`)
    for (const f of names) fs.writeFileSync(path.join(repo, f), 'x')
    expect(heavyFacts(`rm ${names.slice(0, 20).join(' ')}`, repo)).toHaveLength(20)
    expect(heavyFacts(`rm ${names.join(' ')}`, repo)).toEqual([])
  })
  it('에이전트 설명은 Bash 의 description', () => {
    expect(heavyShown({ command: 'rm x.py', description: ' Remove the old script ' }, repo)).toEqual({ targets: [{ path: 'x.py' }], told: 'Remove the old script' })
    expect(heavyShown({ command: 'rm $X' }, repo)).toEqual({})
  })
})
