// 중앙 판정 점검의 독립 검토(12/1, 두 차례)가 찾은 것: 구멍(돌려보내기를 붙인 source · . · eval), 과잉 막기(읽기만 하는 꼴), 느려지는 정규식.
// 1차 검토 뒤 넣었던 두 예외(글 인자의 히어독 본문은 읽지 않음 · --git-dir 와 --work-tree 를 둘 다 적으면 시작 폴더를 보지 않음)는 2차 검토가
// 속이는 길을 여럿 찾아 통째로 뺐다: 그 길들이 다시 열리지 않는지도 여기서 본다
import { describe, expect, it } from 'vitest'
import { neverBypass, tmpdirKept, treeGits, writesFiles } from './chat-bypass.js'

const subs = (c: string) => treeGits(c).gits.map((g) => g.sub)

describe('검토 ③: 돌려보내기를 바로 붙인 source · . · eval 도 TMPDIR 를 바꾸는 길이다', () => {
  it('재현: 그 뒤의 rm -rf $TMPDIR/… 는 임시 폴더 밖이다', () => {
    for (const c of [
      'source</dev/null /tmp/f; rm -rf "$TMPDIR/Documents"', '.>/dev/null /tmp/f; rm -rf "$TMPDIR/Documents"', 'source<&0 /tmp/f; rm -rf $TMPDIR/x', 'eval>/dev/null *; rm -rf $TMPDIR/x',
      '. </dev/null /tmp/f; rm -rf $TMPDIR/x', 'export>/dev/null X; rm -rf $TMPDIR/x', 'read</tmp/f X; rm -rf $TMPDIR/x',
    ]) expect(neverBypass(c), c).toBe('rm-outside-temp')
    for (const c of ['rm -rf $TMPDIR/x >/dev/null', 'rm -rf "$TMPDIR/x" 2>&1 | tail -3']) expect(neverBypass(c), c).toBeUndefined()
  })
})

const body = ['Before: x', '', 'git pull --rebase 로 받는다', '- git checkout main 뒤에 다시 시작', 'git stash', 'EOF'].join('\n')
describe('2차 검토: 히어독의 본문은 어떤 꼴이든 명령으로 읽는다 (글 인자의 예외는 뺐다)', () => {
  it('커밋 · PR 글의 본문에 든 git pull · git stash 줄도 작업 트리를 바꾸는 git 으로 찾는다', () => {
    for (const c of [
      `git commit -m "$(cat <<'EOF'\n${body}\n)"`, `git commit -F - <<'EOF'\n${body}`, `gh pr create --title t --body "$(cat <<'EOF'\n${body}\n)"`, `gh pr comment 3 --body "$(cat <<'EOF'\n${body}\n)"`,
      `sh <<'EOF'\n${body}`, `cat <<'EOF' | sh\n${body}`, `git commit -m "$(cat <<EOF\n${body}\n)"`,
    ]) expect(subs(c).length, c).toBeGreaterThan(0)
  })
  it('예외를 속이던 길: 주석으로 가린 히어독, 구분자 뒤의 보이지 않는 글자, 본문의 ) 로 치환을 일찍 닫기', () => {
    for (const c of [
      // 낱말 첫 글자 # 뒤는 주석이다: << 도 주석이 되어 다음 줄이 그대로 돈다
      `git commit -m x #"$(cat <<'EOF'\ngit checkout main\nEOF\n)"`, `git commit -m x # -F - <<'EOF'\ngit pull\nEOF`,
      // 구분자 뒤의 \\r · \\f · NBSP: 셸은 구분자의 일부나 다른 낱말로 읽는다
      `git commit -F - <<'EOF'\r\ngit pull\nEOF`, `git commit -F - <<'EOF'\f\ngit pull\nEOF\ngit stash`, `git commit -F - <<'EOF' \ngit pull\nEOF`,
      // bash 3.2 · 4.x 는 "$(cat <<'EOF' 본문의 ) 를 치환의 끝으로 본다
      `git commit -m "$(cat <<'EOF'\n)"\ngit checkout main\nEOF\n)"`, `git commit -m "$(cat <<'EOF'\n)" ; git reset HEAD~1 ; echo "\nEOF\n)"`,
    ]) expect(subs(c).length, c).toBeGreaterThan(0)
  })
})

describe('검토 (나): 읽기만 하는 꼴은 작업 트리를 바꾸는 git 이 아니다', () => {
  it('도움말 · 미리 보기 · 검사 · 지금 패치 보기', () => {
    for (const c of [
      'git checkout --help', 'git checkout -h', 'git merge -h', 'git clean -n', 'git clean --dry-run', 'git clean -nfd', 'git clean -n -f -d', 'git apply --check x.patch', 'git apply --stat x.patch',
      'git apply --numstat x.patch', 'git apply --summary x.patch', 'git apply --check -v -p1 x.patch', 'git rm -n a.txt', 'git rm --dry-run -r src', 'git mv -n a b', 'git pull --dry-run',
      'git pull --dry-run origin main', 'git rebase --show-current-patch', 'git am --show-current-patch', 'git am --show-current-patch=diff',
    ]) expect(subs(c), c).toEqual([])
  })
  it('옵션이 섞여 실제로 쓰는 꼴, 값을 받는 옵션 뒤에 온 것은 그대로 바꾸는 것으로 본다', () => {
    for (const c of [
      'git checkout -h main', 'git checkout main --help x', 'git clean -f -e -n', 'git clean -fd --exclude -n', 'git clean -f', 'git apply --check --apply x.patch', 'git apply --directory --check x.patch',
      'git apply x.patch', 'git apply --stat --index --apply x', 'git rm --pathspec-from-file -n', 'git rm a.txt', 'git mv a b', 'git pull -n', 'git pull', 'git pull --dry-run --upload-pack x origin',
      'git rebase --show-current-patch --continue', 'git rebase --continue', 'git am x.patch',
    ]) expect(subs(c).length, c).toBe(1)
  })
})

describe('2차 검토: 긴 글에서도 판정이 바로 끝난다 (되짚기가 겹치는 정규식 둘)', () => {
  const took = (run: () => unknown) => Math.min(...[0, 1, 2].map(() => { const t = performance.now(); run(); return performance.now() - t }))
  // 고치기 전에는 10초를 넘겼다(길이의 제곱). 지금은 이 맥에서 100ms 안팎, CI 에서 300ms 안팎이다: 느린 기계에서도 흔들리지 않게 넉넉히 둔다
  const LIMIT = 2000
  it('재현: env 를 되풀이한 글 300KB (지금 폴더를 바꾸는 env -C 찾기)', () => {
    // (env 로 시작하는 줄은 앞말 env 를 하나씩 떼는 전부터 있던 읽기가 따로 느리다: 그 길을 타지 않게 echo 뒤에 둔다)
    const cmd = `echo ${'env '.repeat(75_000)} -${'a'.repeat(1000)}`
    expect(cmd.length).toBeGreaterThan(300_000)
    expect(took(() => treeGits(cmd))).toBeLessThan(LIMIT)
    // 찾는 것은 그대로다
    for (const c of ['env -C /a git pull', 'env -i -C /a git pull', 'env A=1 -iC /a git pull']) expect(treeGits(c).lost, c).toBe(true)
    for (const c of ['env A=1 git pull', 'git pull; ls -C', 'env | grep X; git -C /a pull']) expect(treeGits(c).lost, c).toBe(false)
  })
  it('재현: a[ 를 되풀이한 글 300KB (변수 정하기 찾기)', () => {
    const cmd = ' a['.repeat(100_000)
    expect(cmd.length).toBeGreaterThanOrEqual(300_000)
    expect(took(() => tmpdirKept(cmd))).toBeLessThan(LIMIT)
    expect(took(() => neverBypass(cmd))).toBeLessThan(LIMIT)
    expect(took(() => writesFiles(cmd))).toBeLessThan(LIMIT)
    // 찾는 것은 그대로다: 변수 · 배열 칸에 값을 정하는 줄은 $TMPDIR 를 믿지 않는다
    for (const c of ['a=1; rm -rf $TMPDIR/x', 'a[1]=x; rm -rf $TMPDIR/x', 'a[k]+=x; rm -rf $TMPDIR/x', 'a[ 1 ]=x; rm -rf $TMPDIR/x', 'BASH_ENV=/tmp/f; rm -rf $TMPDIR/x']) expect(tmpdirKept(c), c).toBe(false)
    for (const c of ['rm -rf $TMPDIR/x', 'ls a[1] && rm -rf $TMPDIR/x']) expect(tmpdirKept(c), c).toBe(true)
  })
})
