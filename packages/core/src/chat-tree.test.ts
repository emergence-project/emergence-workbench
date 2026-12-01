// 중앙 판정 점검 (12/1): 줄 안의 작업 트리 · 체크아웃한 가지를 바꾸는 git 과 그것이 도는 폴더를 글에서 찾는다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import { inTemp, neverBypass, tmpdirKept, treeGits, writesFiles } from './chat-bypass.js'
import { withRealTemp } from './chat-shell.js'
import { TREE_GIT } from './chat-tree.js'

const subs = (c: string) => treeGits(c).gits.map((g) => g.sub)

describe('작업 트리를 바꾸는 git 찾기', () => {
  it('하위 명령과 -C · --git-dir · --work-tree 를 읽는다', () => {
    expect(treeGits('git checkout main')).toEqual({ gits: [{ sub: 'checkout', at: [], also: [], both: false, unknown: false }], cds: [], lost: false })
    expect(treeGits('git -C /a -C b pull').gits).toEqual([{ sub: 'pull', at: ['/a', 'b'], also: [], both: false, unknown: false }])
    expect(treeGits('git --git-dir=/a/.git --work-tree /b stash').gits).toEqual([{ sub: 'stash', at: [], also: ['/a/.git', '/b'], both: true, unknown: false }])
    expect(treeGits('cd /a && git merge x; cd ~/b; git -C ../c reset HEAD~1')).toMatchObject({ cds: ['/a', '~/b'], lost: false })
    for (const sub of TREE_GIT) expect(subs(`git ${sub} a b`), sub).toEqual([sub])
  })
  it('감싼 글 · 묶음 · 치환 · 앞말 · 값을 넣은 변수 안에서도 찾는다', () => {
    for (const c of [
      "sh -c 'git checkout main'", 'eval "git checkout main"', '(git checkout main)', '{ git checkout main; }', 'echo $(git checkout main)', 'if true; then git checkout main; fi', 'ls | xargs git checkout',
      'find . -maxdepth 0 -exec git checkout main \\;', 'command git checkout main', '/usr/bin/git checkout main', 'env A=1 git checkout main', 'sudo git checkout main', 'nohup git checkout main &',
      "git 'checkout' main", 'git chec""kout main', 's=checkout; git $s main', 'for s in checkout; do git $s main; done', 'git status && git checkout main',
    ]) expect(subs(c), c).toContain('checkout')
  })
  it('읽기만 하는 꼴과 다른 git 은 아니다', () => {
    for (const c of [
      'git status', 'git log -3', 'git stash list', 'git stash show -p', 'git submodule', 'git submodule status', 'git sparse-checkout list', 'git bisect log', 'git symbolic-ref HEAD', 'git symbolic-ref --short HEAD',
      'git add -A', 'git commit -m "git checkout main"', 'git push origin x', 'git branch -m a b', 'git fetch origin', 'git -c user.name=x commit -m y', "echo 'git checkout main'", 'grep -rn "git pull" docs',
      'git -c "user.name=A (B)" commit -m y',
    ]) expect(treeGits(c).gits, c).toEqual([])
    // 설정을 끼워도 폴더를 알면 그대로 읽고, 설정을 변수로 적으면 무엇인지 모른다
    expect(treeGits('git -c user.name=x checkout main').gits).toEqual([{ sub: 'checkout', at: [], also: [], both: false, unknown: false }])
    expect(treeGits('git -c "$K=$V" commit -m y').gits).toMatchObject([{ unknown: true }])
  })
  it('폴더나 하위 명령을 글로 알 수 없으면 unknown, 지금 폴더를 알 수 없으면 lost', () => {
    for (const c of ['git -C $X checkout main', 'git -C "$(pwd)" pull', 'git -C /w/a* stash', "git -C '' checkout main", 'git -C ~other/x checkout main', 'git $SUB main', 'git "$(echo checkout)" main',
      'git -c core.worktree=/x checkout main', 'git -c alias.x=checkout x main', 'git --config-env=alias.x=A x', 'git -c include.path=/tmp/c checkout main', 'ls | xargs -I{} git -C {} checkout main',
    ]) expect(treeGits(c).gits.some((g) => g.unknown), c).toBe(true)
    for (const c of ['cd - && git pull', 'cd $X && git pull', 'cd app && git pull', 'pushd /a && git pull', 'git pull; popd', 'cd /a /b && git pull', 'GIT_DIR=/a/.git git pull', 'export GIT_WORK_TREE=/a; git pull',
      'env -C /a git pull', 'CDPATH=/w cd app && git pull', 'find / -name .git -execdir git pull \\;', 'cd /a; cd /b; cd /c; cd /d; cd /e; git pull',
    ]) expect(treeGits(c), c).toMatchObject({ lost: true })
    for (const c of ['cd /a && git pull', 'cd ./a && git pull', 'cd ../a && git pull', 'cd && git pull', 'cd ~ && git pull', 'builtin cd /a && git pull', 'cd -P /a && git pull']) expect(treeGits(c).lost, c).toBe(false)
  })
  it('gh 로 가지를 옮기는 것도 같다', () => {
    expect(subs('gh pr checkout 3')).toEqual(['gh pr checkout'])
    expect(subs('gh -R o/r pr checkout 3')).toEqual(['gh pr checkout'])
    expect(subs('gh repo sync')).toEqual(['gh repo sync'])
    for (const c of ['gh pr merge 3 --squash --delete-branch', 'gh pr merge 3 -sd', 'gh pr merge 3 --squash -d']) expect(subs(c), c).toEqual(['gh pr merge --delete-branch'])
    for (const c of ['gh pr merge 3 --squash', 'gh pr view 3', 'gh pr create --title "pr checkout"']) expect(subs(c), c).toEqual([])
  })
})

describe('TMPDIR 바꿔치기 (12/1 중앙 판정 점검)', () => {
  it('재현: 같은 줄에서 TMPDIR 를 다시 정한 뒤의 rm -rf · find -delete 는 임시 폴더 밖이다', () => {
    for (const c of [
      'export TMPDIR=$HOME; rm -rf "$TMPDIR/Documents"', 'export TMPDIR=/; rm -rf $TMPDIR/Users', 'unset TMPDIR; rm -rf $TMPDIR/Users', 'read TMPDIR < /tmp/f; rm -rf $TMPDIR/x', 'read -r TMPDIR <<< /; rm -rf $TMPDIR/Users',
      'printf -v TMPDIR /; rm -rf $TMPDIR/Users', 'declare TMPDIR=/; rm -rf $TMPDIR/Users', 'typeset -x TMPDIR=/; rm -rf $TMPDIR/Users', 'TMPDIR=$HOME rm -rf $TMPDIR/y', 'TMPDIR+=/../..; rm -rf $TMPDIR/y',
      ': ${TMPDIR:=/}; rm -rf $TMPDIR/Users', 'let TMPDIR=1; rm -rf $TMPDIR/x', 'export TMPDIR=$HOME && find $TMPDIR/Documents -delete', 'export TMPDIR=$HOME; find $TMPDIR/Documents -exec rm -rf {} +',
    ]) expect(neverBypass(c), c).toBe('rm-outside-temp')
  })
  it('재현: 그 뒤의 쓰기도 임시 폴더 밖 파일 쓰기다', () => {
    for (const c of ['export TMPDIR=$HOME; echo x > $TMPDIR/.zshenv', 'export TMPDIR=$HOME; cp a $TMPDIR/.zshenv', 'export TMPDIR=$HOME; tee $TMPDIR/.zshenv < a', 'unset TMPDIR; echo x > $TMPDIR/etc/hosts']) expect(writesFiles(c), c).toBe(true)
  })
  it('이름을 쪼개거나 만들어 내도, 다른 글을 돌려도, 안쪽 셸에서도, 글자로 적은 $TMPDIR 도 믿지 않는다', () => {
    for (const c of [
      'export TMP""DIR=/; rm -rf $TMPDIR/Users', 'export TMP\\DIR=/; rm -rf $TMPDIR/Users', 'n=TMPDIR; export $n=/; rm -rf $TMPDIR/Users', 'n=TMP; export ${n}DIR=/; rm -rf $TMPDIR/Users', 'export TMP{DIR,}=/; rm -rf $TMPDIR/Users',
      "eval 'TMPDIR=/'; rm -rf $TMPDIR/Users", 'eval "TMP""DIR=/"; rm -rf $TMPDIR/Users', 'source /tmp/f; rm -rf $TMPDIR/Users', '. /tmp/f; rm -rf $TMPDIR/Users', 'declare -n r=TMPDIR; r=/; rm -rf $TMPDIR/Users',
      'x=DIR; read TMP$x < /tmp/f; rm -rf $TMPDIR/Users', 'IFS=/; rm -rf $TMPDIR/x', 'read IFS < /tmp/f; rm -rf $TMPDIR/x', "BASH_ENV=/tmp/f bash -c 'rm -rf $TMPDIR/x'", "sh -c 'rm -rf $TMPDIR/x'",
      "env -u TMPDIR sh -c 'rm -rf $TMPDIR/Users'", "trap 'TMPDIR=/' DEBUG; rm -rf $TMPDIR/Users", 'rm -rf \\$TMPDIR/x', "rm -rf '$TMPDIR/x'", 'rm -rf $TMP""DIR/x', 'rm -rf $TMPDIR/x $HOME/y', 'echo $x; rm -rf $TMPDIR/x',
    ]) expect(neverBypass(c), c).toBe('rm-outside-temp')
  })
  it('값을 바꿀 길이 없는 줄의 $TMPDIR 는 전처럼 임시 폴더다', () => {
    for (const c of ['rm -rf "$TMPDIR/x"', 'rm -rf $TMPDIR/x', 'rm -rf "${TMPDIR}/x"', 'rm -rf "$TMPDIR"/x', 'rm -rf $TMPDIR/shots-*', 'find "$TMPDIR/x" -name a -delete', 'ls -la && rm -rf $TMPDIR/a /tmp/b', "rm -rf $TMPDIR/x && echo 'done'"]) {
      expect(tmpdirKept(c), c).toBe(true)
      expect(neverBypass(c), c).toBeUndefined()
    }
    for (const c of ['ls > $TMPDIR/out.txt', 'mkdir -p $TMPDIR/a && cp x $TMPDIR/a/', 'cat a.txt > "$TMPDIR/b.txt"']) expect(writesFiles(c), c).toBe(false)
    // TMPDIR 를 적지 않은 줄은 이 물음과 상관없다: 글자로 적은 임시 폴더는 그대로다
    for (const c of ['export A=1; rm -rf /tmp/x', "sh -c 'rm -rf /tmp/x'", 'D=1; find /tmp/a -delete']) expect(neverBypass(c), c).toBeUndefined()
    // 낱말 하나만 볼 때(부르는 줄이 없을 때)는 전과 같다
    expect(inTemp('$TMPDIR/x')).toBe(true)
  })
})

describe('임시 폴더의 실제 자리 (12/1 중앙 판정 점검)', () => {
  const outside = (p: string) => !p.includes('link')
  it('서버가 「실제로는 임시 폴더가 아니다」라고 답한 경로는 밖이다. 답을 주지 않으면 글자만 본다', () => {
    for (const c of ['rm -rf /tmp/link/x', 'find /tmp/link/x -delete', 'rm -rf $TMPDIR/link/x', "sh -c 'rm -rf /tmp/link/x'", 'rm -rf /tmp/a /tmp/link']) {
      expect(neverBypass(c), c).toBeUndefined()
      expect(withRealTemp(outside, () => neverBypass(c)), c).toBe('rm-outside-temp')
    }
    for (const c of ['echo x > /tmp/link/note.txt', 'cp a /tmp/link/', 'tee /tmp/link/a < b', 'touch /tmp/a/{b,link}']) {
      expect(writesFiles(c), c).toBe(false)
      expect(withRealTemp(outside, () => writesFiles(c)), c).toBe(true)
    }
    // 글자로 임시 폴더가 아닌 경로에는 묻지 않는다: 이 답으로 가벼워지는 판정은 없다
    expect(withRealTemp(() => true, () => neverBypass('rm -rf ~/x'))).toBe('rm-outside-temp')
    expect(withRealTemp(() => true, () => writesFiles('echo x > src/a.ts'))).toBe(true)
    // 끝나면 물음은 사라진다
    expect(neverBypass('rm -rf /tmp/link/x')).toBeUndefined()
  })
  it('임시 폴더 안에 밖을 가리키는 링크를 만드는 줄은 파일 쓰기다', () => {
    for (const c of ['ln -s ~/Documents /tmp/a/d', 'ln -s ~/Documents /tmp/a/d && rm -rf /tmp/a/d/x', 'ln -s ../../../Users/u /tmp/a/d', 'ln -s $HOME /tmp/a/d', 'ln -sf / /tmp/a/root',
      `python3 -c "import os; os.symlink('/Users/u','/tmp/a/d')"`, `node -e "require('fs').symlinkSync('/Users/u','/tmp/a/d')"`]) expect(writesFiles(c), c).toBe(true)
    for (const c of ['ln -s /tmp/a /tmp/b', 'ln -sf /tmp/a/x /tmp/b/y']) expect(writesFiles(c), c).toBe(false)
  })
})
