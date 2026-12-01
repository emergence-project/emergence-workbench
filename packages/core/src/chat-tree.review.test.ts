// 중앙 판정 점검의 독립 검토(12/1)가 찾은 것: 구멍(돌려보내기를 붙인 source · . · eval)과 과잉 막기(글 인자의 히어독 본문, 읽기만 하는 꼴, 둘 다 적은 --git-dir · --work-tree)
import { describe, expect, it } from 'vitest'
import { neverBypass, treeGits } from './chat-bypass.js'
import { gitTextRemoved } from './chat-gittext.js'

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
describe('검토 (가): git · gh 의 글 인자에 넣은 따옴표 친 히어독의 본문은 명령이 아니다', () => {
  it('재현: 커밋 · PR 글 속의 git pull · git checkout 줄로 작업 트리를 바꾸는 git 을 찾지 않는다', () => {
    for (const c of [
      `git commit -m "$(cat <<'EOF'\n${body}\n)"`, `git add -A && git commit -m "$(cat <<'EOF'\n${body}\n)"`, `git commit -F - <<'EOF'\n${body}`, `git commit --file=- <<"EOF"\n${body}`,
      `gh pr create --title "판정: 고침" --body "$(cat <<'EOF'\n${body}\n)"`, `gh pr edit 3 --body "$(cat <<'EOF'\n${body}\n)"`, `gh pr comment 3 --body "$(cat <<'EOF'\n${body}\n)"`,
      `gh pr create --title t --body-file - <<'EOF'\n${body}`, `git commit -m "$(cat <<-'EOF'\n\t${body.replace(/\n/g, '\n\t')}\n)"`,
    ]) expect(subs(c), c).toEqual([])
  })
  it('본문 뒤의 명령과 그 줄의 git 자체는 그대로 읽는다', () => {
    expect(subs(`git commit -m "$(cat <<'EOF'\n${body}\n)" && git pull`)).toEqual(['pull'])
    expect(subs(`git commit -F - <<'EOF'\n${body}\ngit checkout main`)).toEqual(['checkout'])
    expect(gitTextRemoved(`git commit -m "$(cat <<'EOF'\n${body}\n)" && ls`)).toBe('git commit -m "$(cat </dev/null\n)" && ls')
  })
  it('펼침이 일어나거나 본문이 돌 수 있는 꼴은 전처럼 본문도 읽는다', () => {
    for (const c of [
      // 따옴표 없는 히어독 (펼침), 셸이 본문을 받는 꼴, cat 의 출력이 다른 프로그램으로 가는 꼴
      `git commit -m "$(cat <<EOF\n${body}\n)"`, `sh <<'EOF'\n${body}`, `bash <<'EOF'\n${body}`, `cat <<'EOF' | sh\n${body}`, `git commit -m "$(cat <<'EOF' | sh\n${body}\n)"`, `git commit -m "$(sh <<'EOF'\n${body}\n)"`,
      // 앞에서 cat 을 바꿔 둘 수 있는 줄, git commit 이 아닌 git, 변수 · 별명 설정이 낀 git
      `cat() { sh; }; git commit -m "$(cat <<'EOF'\n${body}\n)"`, `alias cat=sh; git commit -m "$(cat <<'EOF'\n${body}\n)"`, `git -c alias.commit='!sh' commit -F - <<'EOF'\n${body}`,
      `git $X -F - <<'EOF'\n${body}`, `git commit -F - <<'EOF' | sh\n${body}`, `eval "$(cat <<'EOF'\n${body}\n)"`, `echo "$(cat <<'EOF'\n${body}\n)" | sh`, `git commit -m "$(cat <<'EOF'\n${body}\n)" | sh`,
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

describe('검토 (다): --git-dir 와 --work-tree 를 둘 다 적었는지', () => {
  it('둘 다 적으면 both', () => {
    expect(treeGits('git --git-dir=/o/.git --work-tree=/o checkout main').gits).toMatchObject([{ also: ['/o/.git', '/o'], both: true }])
    expect(treeGits('git --git-dir /o/.git --work-tree /o checkout main').gits).toMatchObject([{ both: true }])
    for (const c of ['git --git-dir=/o/.git checkout main', 'git --work-tree=/o checkout main', 'git --work-tree=/o --work-tree=/p checkout main', 'git checkout main']) expect(treeGits(c).gits, c).toMatchObject([{ both: false }])
  })
})
