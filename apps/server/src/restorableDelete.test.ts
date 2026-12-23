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
  it('독립 검토가 찾은 구멍 (12/23)', () => {
    const at = (c: string) => restorableDelete(`cd ${repo} && ${c}`, repo)
    const put = (f: string, text = f) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text) }
    for (const f of ['=ls', '^a.txt', 'nest/x.txt', 'emp/x.txt', 'mode.sh', 'staged.txt', '한글/노트.md', 'ok.txt']) put(f)
    g('add', '=ls', '^a.txt', 'nest', 'emp', 'mode.sh', 'staged.txt', '한글', 'ok.txt'); g('commit', '-qm', 'y')
    for (const c of ['rm ok.txt', 'rm -rf nest', 'rm -rf emp', 'rm mode.sh', 'rm staged.txt', 'rm 한글/노트.md', 'rm -r 한글']) expect(at(c), c).toBe(true)
    expect(at('rm =ls')).toBe(false) // zsh: =ls 는 /bin/ls
    expect(at('rm -rf ^a.txt')).toBe(false) // zsh extended_glob
    expect(at('rm ok.txt &&')).toBe(false)
    expect(at('rm ok.txt &&& rm ok.txt')).toBe(false)
    expect(at('rm ok.txt -v')).toBe(false) // 맥의 rm 은 -v 를 파일로 지운다
    expect(at('git rm ok.txt -f')).toBe(false)
    expect(restorableDelete(`cd ${repo}/nest/.. && rm ok.txt`, repo)).toBe(false)
    fs.mkdirSync(path.join(repo, 'nest/.git'))
    expect(at('rm -rf nest')).toBe(false) // 안쪽 저장소의 기록은 되살릴 수 없다
    fs.mkdirSync(path.join(repo, 'emp/empty'))
    expect(at('rm -rf emp')).toBe(false)
    g('config', 'core.fileMode', 'false'); fs.chmodSync(path.join(repo, 'mode.sh'), 0o755)
    expect(at('rm mode.sh')).toBe(false)
    put('staged.txt', 'staged'); g('add', 'staged.txt'); put('staged.txt')
    expect(at('git rm -f staged.txt')).toBe(false) // 색인에만 있는 내용
    expect(at(`rm ${Array(21).fill('ok.txt').join(' ')}`)).toBe(false)
  })
  it('저장소 설정의 필터를 돌리지 않고, 물려받은 GIT_DIR 을 따르지 않는다 (12/23)', () => {
    const at = (c: string) => restorableDelete(`cd ${repo} && ${c}`, repo)
    const mark = path.join(repo, 'filter-ran')
    fs.writeFileSync(path.join(repo, '.git/info/attributes'), 'ok.txt filter=x\n')
    g('config', 'filter.x.clean', `touch ${mark}; cat`)
    fs.utimesSync(path.join(repo, 'ok.txt'), new Date(), new Date())
    expect(at('rm ok.txt')).toBe(true)
    expect(fs.existsSync(mark)).toBe(false)
    const old = process.env.GIT_DIR
    process.env.GIT_DIR = '/nonexistent'
    try { expect(at('rm ok.txt')).toBe(true) } finally { if (old === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = old }
  })
  it('git 저장소가 아니면 묻는다', () => {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-plain-'))
    fs.writeFileSync(path.join(plain, 'a.txt'), 'a')
    expect(restorableDelete('rm a.txt', plain)).toBe(false)
    fs.rmSync(plain, { recursive: true, force: true })
  })
})
