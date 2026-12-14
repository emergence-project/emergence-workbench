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
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-'))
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
    for (const cmd of ['rm a.txt', 'rm -f a.txt b.txt', 'git rm -q a.txt', 'rm -rf dir', 'rm a.txt && git rm -r dir', 'rm -- a.txt', `rm ${'./dir/x.txt'}`]) expect(restorableDelete(cmd, repo), cmd).toBe(true)
  })
  it('되살릴 수 없거나 확실하지 않으면 묻는다', () => {
    for (const cmd of ['rm changed.txt', 'rm new.txt', 'rm -rf mixed', 'rm ignored.log', 'rm missing.txt', 'rm ../x', 'rm /etc/hosts', 'rm .git/config', 'rm -rf .git',
      'rm *.txt', 'rm $F', 'rm `ls`', 'rm a.txt | cat', 'rm a.txt > o', 'rm a.txt & ls', 'rm a.txt; echo hi', 'rm -i a.txt', 'git clean -fd', 'git rm --dry-run a.txt', 'rm ~/a.txt', 'sudo rm a.txt', 'rm "a.txt" \\\n b.txt', 'rm'])
      expect(restorableDelete(cmd, repo), cmd).toBe(false)
  })
  it('git 저장소가 아니면 묻는다', () => {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-plain-'))
    fs.writeFileSync(path.join(plain, 'a.txt'), 'a')
    expect(restorableDelete('rm a.txt', plain)).toBe(false)
    fs.rmSync(plain, { recursive: true, force: true })
  })
})
