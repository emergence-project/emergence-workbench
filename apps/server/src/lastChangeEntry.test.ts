import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bibEntryLines, lastChange, lastChangeOf, savedState, yamlEntryLines } from './fileHistory.js'

let dir: string
const g = (name: string, email: string, ...args: string[]) => execFileSync('git', ['-c', `user.name=${name}`, '-c', `user.email=${email}`, '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' })
const write = (file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }
const save = (file: string, text: string, msg: string, who: [string, string] = ['홍길동', 'me@example.com'], date = '2026-11-20T10:00:00+09:00', body?: string) => {
  write(file, text)
  g(...who, 'add', '-A')
  execFileSync('git', ['-c', `user.name=${who[0]}`, '-c', `user.email=${who[1]}`, '-c', 'commit.gpgsign=false', 'commit', '-qm', msg, ...(body ? ['-m', body] : [])], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } })
}
const bib = (b: string) => `@article{a,\n  title = {A},\n}\n\n@article{b,\n  title = {${b}},\n}\n`

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-lastcommit-'))
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir })
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('고친 때: 한 항목 · 여러 대상 (11/30 8e)', () => {
  it('항목의 줄 범위: bib 항목 · YAML 맨 위 칸', () => {
    expect(bibEntryLines('b')(bib('B'))).toEqual([5, 7])
    expect(bibEntryLines('a')(bib('B'))).toEqual([1, 3])
    expect(bibEntryLines('c')(bib('B'))).toBeNull()
    const yaml = 'a.svg:\n  name: 가\n"b.svg":\n  name: 나\n  description: 둘\n# 끝\n'
    expect(yamlEntryLines('a.svg')(yaml)).toEqual([1, 2])
    expect(yamlEntryLines('b.svg')(yaml)).toEqual([3, 5])
  })

  it('파일 하나: 마지막 커밋의 쓴 날짜 · 누가(공동 작성자 포함)와 커밋 전 고침', async () => {
    save('figures/x.svg', '<svg/>', '처음')
    save('figures/x.svg', '<svg>1</svg>', '고침', ['Claude', 'claude@agents.emergence-workbench'], '2026-11-29T09:00:00+09:00', 'Co-Authored-By: 홍길동 <me@example.com>')
    const r = await lastChange(dir, 'figures/x.svg')
    expect(r.commit?.authors).toEqual([{ name: 'Claude', agent: true }, { name: '홍길동', agent: false }])
    expect(Date.parse(r.commit!.at)).toBe(Date.parse('2026-11-29T09:00:00+09:00'))
    expect(r.uncommitted).toBe(false)
    write('figures/x.svg', '<svg>2</svg>')
    expect((await lastChange(dir, 'figures/x.svg')).uncommitted).toBe(true)
  })

  it('항목 하나: 다른 항목을 고친 커밋은 세지 않고, 그 항목만 바뀌었을 때 올리기 전', async () => {
    save('references.bib', bib('B'), '둘 더함', ['홍길동', 'me@example.com'], '2026-11-01T10:00:00+09:00')
    save('references.bib', bib('B2'), 'b만 고침', ['Codex', 'codex@agents.emergence-workbench'], '2026-11-10T10:00:00+09:00')
    const a = await lastChangeOf(dir, [{ rel: 'references.bib', block: bibEntryLines('a') }])
    expect(Date.parse(a.commit!.at)).toBe(Date.parse('2026-11-01T10:00:00+09:00'))
    const b = await lastChangeOf(dir, [{ rel: 'references.bib', block: bibEntryLines('b') }])
    expect(b.commit?.authors).toEqual([{ name: 'Codex', agent: true }])
    write('references.bib', bib('B3'))
    expect((await lastChangeOf(dir, [{ rel: 'references.bib', block: bibEntryLines('a') }])).uncommitted).toBe(false)
    expect((await lastChangeOf(dir, [{ rel: 'references.bib', block: bibEntryLines('b') }])).uncommitted).toBe(true)
  })

  it('여러 대상은 가장 최근 커밋, 커밋 전 항목은 올리기 전, 무시하는 파일과 git 밖은 없음', async () => {
    save('references.bib', bib('B'), '처음', ['홍길동', 'me@example.com'], '2026-11-01T10:00:00+09:00')
    save('papers.yaml', 'b:\n  projects: [x]\n', '프로젝트', ['홍길동', 'me@example.com'], '2026-11-15T10:00:00+09:00')
    const both = [{ rel: 'references.bib', block: bibEntryLines('b') }, { rel: 'papers.yaml', block: yamlEntryLines('b') }]
    expect(Date.parse((await lastChangeOf(dir, both)).commit!.at)).toBe(Date.parse('2026-11-15T10:00:00+09:00'))
    // 아직 커밋하지 않은 항목
    write('papers.yaml', 'b:\n  projects: [x]\nc:\n  projects: [y]\n')
    expect(await lastChangeOf(dir, [{ rel: 'papers.yaml', block: yamlEntryLines('c') }])).toEqual({ commit: null, uncommitted: true })
    write('.gitignore', 'secret.svg\n')
    write('secret.svg', '<svg/>')
    expect(await lastChangeOf(dir, [{ rel: 'secret.svg', block: yamlEntryLines('x') }])).toEqual({ commit: null, uncommitted: false })
    const outside = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-lastcommit-nogit-'))
    try { expect(await lastChangeOf(outside, [{ rel: 'x.svg', block: bibEntryLines('x') }])).toEqual({ commit: null, uncommitted: false }) } finally { fs.rmSync(outside, { recursive: true, force: true }) }
  })
})

describe('저장본의 때 · 커밋 · 브랜치 (병합 편집기)', () => {
  it('커밋한 그대로면 그 커밋과 브랜치를, 고쳤으면 커밋 전임을 알린다', async () => {
    save('study/a.yaml', 'title: 가\n', '처음')
    const at = path.join(dir, 'study/a.yaml'), base = path.join(dir, 'study')
    const r = await savedState(base, at)
    expect(r.git).toMatchObject({ branch: 'main', short: expect.stringMatching(/^[0-9a-f]{7,}$/), last: { uncommitted: false } })
    fs.writeFileSync(at, 'title: 나\n')
    expect((await savedState(base, at)).git?.last.uncommitted).toBe(true)
  })
  it('git에 올리지 않는 파일과 git 밖의 파일은 쓴 때만 준다', async () => {
    write('.gitignore', 'big.txt\n'); write('big.txt', '가')
    expect(Object.keys(await savedState(dir, path.join(dir, 'big.txt')))).toEqual(['mtime'])
    fs.rmSync(path.join(dir, '.git'), { recursive: true })
    expect(Object.keys(await savedState(dir, path.join(dir, 'big.txt')))).toEqual(['mtime'])
  })
})
