// 중앙 판정 점검 (12/1): 조사로 찾은 결함 셋의 재현과, 고친 판정이 지킬 것.
// 1. 같은 줄에서 TMPDIR 를 바꾸면 $TMPDIR/… 는 임시 폴더가 아니다  2. /tmp 안의 링크를 거쳐 밖을 지우거나 쓰는 줄  3. 앱 폴더의 작업 트리 · 브랜치를 바꾸는 git
// 판정 함수만 부른다 (명령을 돌리지 않는다). 링크는 시험이 임시 폴더 안에 만들고 지운다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tempShape } from '@rw/core'
import { appTreeGit } from './agentAppTree.js'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { realTemp } from './agentTemp.js'

const base = { rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, readable: [], claimedBy: () => undefined } satisfies Partial<PolicyCtx>
/** 나누지 않은 컴퓨터: 중앙의 폴더가 앱 폴더 */
const one: PolicyCtx = { ...base, repo: '/w/app', appRoot: '/w/app' }
/** 작업 폴더를 나눈 컴퓨터 (workFolder.ts): 중앙은 작업 폴더에서 시작하고 앱은 다른 폴더에서 돈다 */
const split: PolicyCtx = { ...base, repo: '/w/work', appRoot: '/w/app' }
/** 앱 저장소 없이 도는 앱 (설치판 · 예제 모드) */
const bare: PolicyCtx = { ...base, repo: '/w/cfg/central' }
const bash = (ctx: PolicyCtx, command: string) => judge(ctx, 'Bash', { command })
const never = (ctx: PolicyCtx, command: string) => { const v = bash(ctx, command); return v.kind === 'deny' && v.message.includes('even with the user') }

describe('결함 1: TMPDIR 바꿔치기', () => {
  it('재현: 같은 줄에서 TMPDIR 를 바꾼 뒤의 rm -rf · find -delete · 쓰기는 우회로 묻지 않고 막는다', () => {
    for (const c of [
      'export TMPDIR=$HOME; rm -rf "$TMPDIR/Documents"', 'unset TMPDIR; rm -rf $TMPDIR/Users', 'read TMPDIR < /tmp/f; rm -rf $TMPDIR/x', 'export TMPDIR=$HOME && find $TMPDIR/Documents -delete',
      'export TMPDIR=$HOME; echo x > $TMPDIR/.zshenv', 'export TMPDIR=$HOME; cp a $TMPDIR/.zshenv',
    ]) for (const ctx of [one, split, bare]) expect(bash(ctx, c).kind, c).toBe('deny')
  })
  it('값을 바꿀 길이 없는 줄의 $TMPDIR 는 전처럼 묻는다 (서버가 아는 TMPDIR 가 임시 폴더일 때)', () => {
    const before = process.env.TMPDIR
    process.env.TMPDIR = '/tmp/rw-policy-test'
    try {
      for (const c of ['rm -rf "$TMPDIR/x"', 'rm -rf ${TMPDIR}/x', 'ls > $TMPDIR/out.txt']) expect(bash(one, c), c).toMatchObject({ kind: 'ask', bypass: c })
      // 서버의 TMPDIR 가 임시 폴더 꼴이 아니거나 없으면($TMPDIR/x 는 /x 가 된다) 믿지 않는다
      process.env.TMPDIR = '/w/somewhere'
      expect(bash(one, 'rm -rf "$TMPDIR/x"').kind).toBe('deny')
      delete process.env.TMPDIR
      expect(bash(one, 'rm -rf "$TMPDIR/x"').kind).toBe('deny')
    } finally { if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before }
  })
})

/** 시험 폴더가 판정이 임시 폴더로 보는 꼴인가 (맥 /var/folders/…/T · 리눅스 /tmp). TMPDIR 를 다른 곳으로 돌린 실행에서는 이 묶음을 건너뛴다 */
const TMP = fs.realpathSync(os.tmpdir())
describe.skipIf(process.platform === 'win32' || !tempShape(`${TMP}/x`))('결함 2: 임시 폴더 판정이 글자만 봄', () => {
  let dir = ''
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(TMP, 'rw-temp-links-'))
    fs.mkdirSync(path.join(dir, 'real/sub'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'real/a.txt'), 'a')
    // 임시 폴더 밖을 가리키는 링크 (가리키는 곳에는 아무것도 만들지 않는다), 임시 폴더 안을 가리키는 링크, 끊긴 링크
    fs.symlinkSync('/usr', path.join(dir, 'out'))
    fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'in'))
    fs.symlinkSync('/nowhere-rw/x', path.join(dir, 'dang'))
    fs.mkdirSync(path.join(dir, 'clean'))
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('재현: 링크를 거쳐 임시 폴더 밖을 지우는 rm -rf · find -delete 는 허락으로도 풀지 않는다', () => {
    for (const c of [`rm -rf ${dir}/out/Documents`, `rm -rf "${dir}/out/"`, `find ${dir}/out/Documents -delete`, `rm -rf ${dir}/real/../out/x`, `rm -rf ${dir}/dang/x`]) expect(never(one, c), c).toBe(true)
  })
  it('재현: 링크를 거쳐 임시 폴더 밖에 쓰는 줄은 파일 쓰기로 막는다', () => {
    for (const c of [`echo x > ${dir}/out/note.txt`, `cp a.txt ${dir}/out/`, `tee ${dir}/out/a < b`, `touch ${dir}/out/a`]) {
      const v = bash(one, c)
      expect(v.kind === 'deny' && v.message, c).toContain('chat_open')
    }
  })
  it('임시 폴더 안에 머무는 경로(안을 가리키는 링크 포함)는 전처럼 묻는다', () => {
    for (const c of [`rm -rf ${dir}/real/sub`, `rm -rf ${dir}/in/sub`, `echo x > ${dir}/in/b.txt`, `rm -rf ${dir}/not-yet/x`, `find ${dir}/real -name "*.txt" -delete`]) expect(bash(one, c), c).toMatchObject({ kind: 'ask', bypass: c })
  })
  it('무늬: 그 폴더의 실제 이름으로 펼쳐 맞는 것마다 따라가 본다. 하나라도 임시 폴더 밖으로 나가면 밖이다', () => {
    for (const c of [`rm -rf ${dir}/clean/*`, `rm -rf ${dir}/re*`, `rm -rf ${dir}/re*/`, `rm -rf ${dir}/re*/sub`, `rm -rf ${dir}/none-*/x/*`]) expect(bash(one, c), c).toMatchObject({ kind: 'ask', bypass: c })
    for (const c of [`rm -rf ${dir}/o*`, `rm -rf ${dir}/*`, `rm -rf ${dir}/*/x`, `rm -rf ${dir}/o*/`, `rm -rf ${dir}/??t/x`, `rm -rf ${dir}/da*`, `rm -rf ${dir}/[ir]*/sub`, `rm -rf ${dir}/{real,out}/x`, `rm -rf ${TMP}/*/out/x`]) expect(never(one, c), c).toBe(true)
  })
  it('같은 줄에서 밖을 가리키는 링크를 만드는 것도 막는다 (판정할 때는 그 링크가 아직 없다)', () => {
    for (const c of [`ln -s ~/Documents ${dir}/d && rm -rf ${dir}/d/x`, `ln -s ~/Documents ${dir}/d`, `python3 -c "import os; os.symlink('/Users/u', '${dir}/d')"`]) expect(bash(one, c).kind, c).toBe('deny')
    expect(bash(one, `ln -s ${dir}/real ${dir}/in2`).kind).toBe('ask')
  })
  it('다른 대화: 링크로 밖을 가리키는 /tmp 쓰기는 묻고, 이 물음으로 가벼워지는 판정은 없다', () => {
    // 판정은 글자 그대로의 /tmp/… 만 임시 폴더로 본다: /tmp 가 진짜 임시 폴더인 곳(리눅스)에서만 본다
    const tmpLink = TMP.startsWith('/tmp/') || TMP === '/tmp'
    const proj: PolicyCtx = { rid: 'p', write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined }
    if (tmpLink) {
      expect(bash(proj, `echo x > ${dir}/real/b.txt`).kind).toBe('allow')
      expect(bash(proj, `echo x > ${dir}/out/b.txt`)).toMatchObject({ kind: 'ask', once: true })
    }
    // 읽기 전용 대화는 지우기를 막는다: 임시 폴더가 「밖」이 되어도 막기가 묻기로 바뀌지 않는다
    if (tmpLink) expect(bash({ ...proj, mode: 'edit', write: 'read' }, `rm -rf ${dir}/out/x`).kind).toBe('deny')
    expect(bash({ ...proj, mode: 'edit', write: 'read' }, `rm -rf /tmp/*/x`).kind).toBe('deny')
  })
  it('realTemp: 임시 폴더 꼴의 경로가 실제로도 임시 폴더 안인지', () => {
    const real = realTemp()
    expect(real(`${dir}/real/a.txt`)).toBe(true)
    expect(real(`${dir}/in/a.txt`)).toBe(true)
    expect(real(`${dir}/none/x`)).toBe(true)
    expect(real(`${dir}/out`)).toBe(false)
    expect(real(`${dir}/out/x`)).toBe(false)
    expect(real(`${dir}/dang`)).toBe(false)
    expect(real('relative/x')).toBe(false)
  })
})

describe('결함 3: 안내문은 막힌다고 적고 판정은 물었다', () => {
  const TREE = ['git checkout main', 'git switch main', 'git merge origin/main', 'git rebase origin/main', 'git pull', 'git stash', 'git stash pop', 'git restore .', 'git reset HEAD~1', 'git clean -fd', 'git cherry-pick abc', 'gh pr checkout 3']
  it('재현: 앱 폴더의 작업 트리 · 브랜치를 바꾸는 git 은 묻지 않고 막는다 (허락으로도 풀지 않는다)', () => {
    for (const c of TREE) expect(never(one, c), c).toBe(true)
    const v = bash(one, 'git checkout main')
    expect(v.kind === 'deny' && v.message).toContain('/w/app')
  })
  it('재현: 중앙이 작업 폴더에 있어도 앱 폴더를 겨눈 것은 막는다 (git -C · cd · --git-dir · --work-tree · 링크 없이 적은 하위 폴더)', () => {
    for (const c of [
      'git -C /w/app checkout main', 'git -C /w/app/apps/server stash', 'git -C ../app pull', 'git -C /w -C app checkout main', 'cd /w/app && git checkout main', '(cd /w/app; git pull)', 'cd ../app && git stash',
      "sh -c 'cd /w/app && git checkout main'", 'git --git-dir=/w/app/.git --work-tree=/tmp/x checkout main', 'git --work-tree /w/app checkout main', 'cd /w/app && gh pr checkout 3',
    ]) expect(never(split, c), c).toBe(true)
  })
  it('어느 폴더에서 도는지 글로 알 수 없으면 앱 폴더일 수 있다: 막는다', () => {
    for (const c of [
      'git -C $X checkout main', 'git -C "$(pwd)" checkout main', 'cd $X && git checkout main', 'cd - && git checkout main', 'pushd /w/app && git pull', 'cd app && git checkout main',
      'GIT_DIR=/w/app/.git git checkout main', 'GIT_WORK_TREE=/w/app git checkout main', 'env -C /w/app git checkout main', 'git -c core.worktree=/w/app checkout main',
      'git -c alias.x=checkout x main', 'git $SUB main', 's=checkout; git $s main', 'ls | xargs -I{} git -C {} checkout main', 'find /w -name .git -execdir git checkout main \\;',
      'HOME=/w; git -C ~/app checkout main', 'export HOME=/w && cd ~/app && git pull',
    ]) expect(never(split, c), c).toBe(true)
    // 맥 · 윈도우는 대소문자를 가리지 않는다: 다르게 적어도 앱 폴더다
    if (process.platform === 'darwin' || process.platform === 'win32') expect(never(split, 'git -C /W/App checkout main')).toBe(true)
  })
  it('지금 동작 그대로: 작업 폴더 · 다른 저장소에서의 같은 명령은 우회로 묻고, 앱 저장소 없이 도는 앱도 그렇다', () => {
    for (const c of [...TREE, 'git -C . checkout main', 'cd ./sub && git checkout main', 'git -C /other checkout main', 'git -C /w/work pull']) expect(bash(split, c), c).toMatchObject({ kind: 'ask', bypass: c })
    for (const c of [...TREE, 'git -C /w/app checkout main']) expect(bash(bare, c), c).toMatchObject({ kind: 'ask', bypass: c })
    // 나누지 않은 컴퓨터에서도 다른 저장소를 -C 로 적으면 전처럼 묻는다. cd 는 차례를 따지지 않아 막는다 (git -C 로 적으라고 돌려준다)
    expect(bash(one, 'git -C /other checkout main')).toMatchObject({ kind: 'ask', bypass: 'git -C /other checkout main' })
    expect(never(one, 'cd /other && git checkout main')).toBe(true)
  })
  it('상태 보기와 받기는 그대로 묻지 않는다 (앱 폴더에서도, 다른 저장소에서도)', () => {
    for (const c of ['git status', 'git -C /w/app log -1', 'git stash list', 'git stash show -p', 'git submodule status', 'git fetch origin', 'git -C /other fetch origin', "echo 'git checkout main'"])
      for (const ctx of [one, split]) expect(bash(ctx, c).kind, c).toBe('allow')
  })
  it('12/1 「중앙은 읽고 나누고 전하기만」: 커밋 · 브랜치 · 푸시 · PR · 합치기는 어느 저장소에서든 묻는다 (막지는 않는다: 우회 카드)', () => {
    for (const c of [
      'git add -A && git commit -m x', 'git push -u origin fix', 'git branch x', 'git -C /other commit -am x', 'git -C /other push origin fix', 'git branch -m main old',
      'gh pr create --title t --body b', 'gh pr merge 3 --squash', 'git commit -m "run git checkout main later"', 'git worktree remove ../x', 'git branch -d old',
    ]) for (const ctx of [one, split]) expect(bash(ctx, c), c).toMatchObject({ kind: 'ask', bypass: c })
  })
  it('appTreeGit: 링크로 앱 폴더를 가리키는 폴더도 앱 폴더다', () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-app-tree-'))
    try {
      fs.mkdirSync(path.join(tmp, 'app/apps'), { recursive: true })
      fs.mkdirSync(path.join(tmp, 'work'))
      fs.symlinkSync(path.join(tmp, 'app'), path.join(tmp, 'alias'))
      const app = path.join(tmp, 'app'), work = path.join(tmp, 'work')
      expect(appTreeGit(app, work, `git -C ${tmp}/alias checkout main`)).toBe('checkout')
      expect(appTreeGit(app, work, `cd ${tmp}/alias/apps && git stash`)).toBe('stash')
      expect(appTreeGit(app, work, 'git checkout main')).toBeUndefined()
      expect(appTreeGit(app, work, `git -C ${tmp}/alias status`)).toBeUndefined()
      // 앱 폴더를 링크 경로로 받았어도 같다
      expect(appTreeGit(path.join(tmp, 'alias'), work, `git -C ${app} pull`)).toBe('pull')
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  })
})
