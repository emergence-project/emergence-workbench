import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { restorableDelete } from './restorableDelete'

describe('restorableDelete: git으로 그대로 되살릴 수 있는 지우기만 (12/14 피드백 15:40)', () => {
  let repo = ''
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' })
  beforeAll(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rd-')))
    g('init', '-q'); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 'a')
    fs.mkdirSync(path.join(repo, 'dir')); fs.mkdirSync(path.join(repo, 'mixed'))
    for (const f of ['a.txt', 'b.txt', 'dir/x.txt', 'dir/y.txt', 'mixed/t.txt', 'changed.txt']) fs.writeFileSync(path.join(repo, f), f)
    fs.writeFileSync(path.join(repo, '.gitignore'), 'ignored.log\n')
    g('add', '.'); g('commit', '-qm', 'x')
    fs.writeFileSync(path.join(repo, 'changed.txt'), 'edited')
    fs.writeFileSync(path.join(repo, 'new.txt'), 'n')
    fs.writeFileSync(path.join(repo, 'mixed/untracked.txt'), 'u')
    fs.writeFileSync(path.join(repo, 'ignored.log'), 'i')
  })
  afterAll(() => fs.rmSync(repo, { recursive: true, force: true }))
  it('커밋한 그대로인 파일 · 폴더는 묻지 않는다', () => {
    for (const c of ['rm a.txt', 'rm -f a.txt b.txt', 'git rm -q a.txt', 'rm -rf dir', 'rm a.txt && git rm -r dir', 'rm -- a.txt', 'rm dir/x.txt']) expect(restorableDelete(`cd ${repo} && ${c}`, repo), c).toBe(true)
    expect(restorableDelete(`rm ${repo}/a.txt`, repo)).toBe(true)
    expect(restorableDelete(`cd ${repo}/dir && rm x.txt`, repo)).toBe(true)
  })
  it('보호 경로이거나 보호 경로를 품은 폴더면 묻고, 보호 목록을 읽지 못하면 늘 묻는다 (12/20 검토)', () => {
    const list = ['dir/x.txt', 'mixed/', '~/.config/x/']
    expect(restorableDelete(`cd ${repo} && rm dir/x.txt`, repo, list)).toBe(false)
    expect(restorableDelete(`cd ${repo} && rm -rf dir`, repo, list)).toBe(false)
    expect(restorableDelete(`cd ${repo} && git rm -r dir`, repo, ['dir/'])).toBe(false)
    expect(restorableDelete(`cd ${repo} && rm dir/y.txt`, repo, list)).toBe(true)
    expect(restorableDelete(`cd ${repo} && rm a.txt`, repo, list)).toBe(true)
    expect(restorableDelete(`cd ${repo} && rm a.txt`, repo, null)).toBe(false)
  })
  it('되살릴 수 없거나 확실하지 않으면 묻는다', () => {
    for (const cmd of ['rm changed.txt', 'rm new.txt', 'rm -rf mixed', 'rm ignored.log', 'rm missing.txt', 'rm ../x', 'rm /etc/hosts', 'rm .git/config', 'rm -rf .git',
      'rm *.txt', 'rm $F', 'rm `ls`', 'rm a.txt | cat', 'rm a.txt > o', 'rm a.txt & ls', 'rm a.txt; echo hi', 'rm -i a.txt', 'git clean -fd', 'git rm --dry-run a.txt', 'rm ~/a.txt', 'sudo rm a.txt', 'rm "a.txt" \\\n b.txt', 'rm'])
      expect(restorableDelete(`cd ${repo} && ${cmd}`, repo), cmd).toBe(false)
  })
  it('독립 검토가 찾은 구멍 (12/14)', () => {
    fs.symlinkSync('/tmp', path.join(repo, 'up'))
    fs.symlinkSync(path.join(repo, 'dir'), path.join(repo, 'dl'))
    const at = (c: string) => restorableDelete(`cd ${repo} && ${c}`, repo)
    expect(at('rm up/../a.txt')).toBe(false) // 링크 뒤 ..
    expect(at('rm ./a.txt')).toBe(false)
    expect(at('rm -r dl/')).toBe(false) // 폴더 링크 끝의 /
    expect(at('rm -rf dir/.')).toBe(false)
    expect(at('rm dl/x.txt')).toBe(false) // 길에 링크
    expect(restorableDelete('rm a.txt', repo)).toBe(false) // cd 없는 상대 경로: 셸이 어디 있는지 모른다
    expect(at('rm a\u00a0b.txt')).toBe(false) // bash가 나누지 않는 빈칸
    g('update-index', '--skip-worktree', 'b.txt'); fs.writeFileSync(path.join(repo, 'b.txt'), 'edited')
    expect(at('rm b.txt')).toBe(false) // status 가 고친 것을 숨김
    g('update-index', '--assume-unchanged', 'dir/y.txt')
    expect(at('rm dir/y.txt')).toBe(false)
    expect(at("git rm ':(glob)*.txt'")).toBe(false)
    expect(restorableDelete(`cd ${repo}/""dir && rm x.txt`, repo)).toBe(false) // 따옴표: 셸과 다르게 읽는다
    expect(at("rm 'a.txt'")).toBe(false)
  })
  it('git 저장소가 아니면 묻는다', () => {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-plain-'))
    fs.writeFileSync(path.join(plain, 'a.txt'), 'a')
    expect(restorableDelete('rm a.txt', plain)).toBe(false)
    fs.rmSync(plain, { recursive: true, force: true })
  })
})
