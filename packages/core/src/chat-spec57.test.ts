// 명세 57 (명령 판정 구멍 넷): ref 지우기 · 꾸러미 도구로 감싼 명령 · xargs 가 붙이는 자리 · git 의 "$(…)" 예외 좁히기
import { describe, expect, it } from 'vitest'
import { commandKind, runPrograms } from './chat-auto.js'
import { unreadWhy } from './chat-known.js'

const o = { cwd: '/u/p', home: '/u', inside: (a: string) => a === '/u/p' || a.startsWith('/u/p/') }
const k = (c: string) => commandKind(c, o)
const unread = (c: string) => unreadWhy(c, { known: () => false })

describe('① ref 를 지우는 git 하위 명령은 「삭제」다', () => {
  it('update-ref -d · --delete · --stdin, symbolic-ref -d, read-tree -u', () => {
    for (const c of ['git update-ref -d refs/heads/main', 'git update-ref --no-deref -d HEAD', 'git update-ref --delete refs/heads/x', 'echo "delete refs/heads/main" | git update-ref --stdin',
      'git symbolic-ref -d HEAD', 'git symbolic-ref --delete HEAD', 'git read-tree -u --reset HEAD~5', 'git read-tree --reset -u HEAD~5', 'git read-tree -um HEAD~5'])
      expect(k(c), c).toBe('delete')
  })
  it('지우지 않는 꼴은 전과 같다', () => {
    expect(k('git symbolic-ref HEAD')).not.toBe('delete')
    expect(k('git read-tree HEAD')).not.toBe('delete')
    expect(k('git update-ref refs/heads/x HEAD')).not.toBe('delete')
  })
})

describe('② 꾸러미 도구(npx · pnpm exec · uv run …)로 감싼 명령은 안쪽을 본다', () => {
  it('안쪽의 지우기는 「삭제」다', () => {
    for (const c of ['npx git reset --hard HEAD~5', 'npm exec git reset --hard HEAD~5', 'npm x git reset --hard HEAD~5', 'pnpm exec git reset --hard HEAD~5', 'pnpm dlx rimraf x && rm -rf /u/p/a',
      'pnpm --filter web exec git reset --hard HEAD~5', 'pnpm -r exec git reset --hard HEAD~5', 'yarn exec git reset --hard HEAD~5', 'uv run git reset --hard HEAD~5', 'uvx git reset --hard HEAD~5',
      'conda run -n base git reset --hard HEAD~5', 'bun x git reset --hard HEAD~5', 'bunx git reset --hard HEAD~5', 'npx -c "git reset --hard HEAD~5"', 'npx --package=x -- git reset --hard HEAD~5'])
      expect(k(c), c).toBe('delete')
  })
  it('안쪽이 읽기여도 「실행」 아래로 내려가지 않는다', () => {
    for (const c of ['npx cat package.json', 'pnpm exec cat package.json', 'uv run cat a.txt']) expect(k(c), c).toBe('run')
  })
  it('「늘」 열쇠 · 실행 이름은 전처럼 꾸러미 도구의 이름이다', () => {
    expect(runPrograms('npx prettier --check .')).toEqual(['npx'])
    expect(runPrograms('pnpm exec tsc --noEmit')).toEqual(['pnpm exec'])
    expect(runPrograms('uv run pytest')).toEqual(['uv run'])
  })
  it('흔한 줄은 전과 같다', () => {
    for (const c of ['pnpm test', 'pnpm exec tsc --noEmit', 'uv run pytest', 'npx vitest run', 'npx prettier --check .', 'pnpm exec eslint .']) {
      expect(k(c), c).toBe('run')
      expect(unread(c), c).toBeUndefined()
    }
  })
  it('스크립트 이름 · 설치 꼴은 벗기지 않는다', () => {
    for (const c of ['pnpm run git', 'pnpm git', 'yarn git', 'bun run git']) expect(k(c), c).not.toBe('delete')
  })
})

describe('③ xargs 가 붙이는 자리는 값을 모르는 낱말이다', () => {
  it('find · fd · git · sed 에 붙이면 값을 모르는 낱말로 읽지 못한다', () => {
    for (const c of ['echo --hard | xargs git reset', 'echo -D main | xargs git branch', 'echo -delete | xargs find .', 'echo -i s/a/b/ f | xargs sed', 'echo -fdx | xargs git clean'])
      expect(unread(c), c).toBeDefined()
  })
  it('프로그램 자리에 붙이는 꼴(xargs env · xargs command)은 읽지 못한다', () => {
    for (const c of ['echo git reset --hard HEAD~5 | xargs env', 'echo push --force | xargs env git', 'echo git push | xargs command']) expect(unread(c), c).toBeDefined()
  })
  it('-I {} 이 있으면 그 자리만 본다', () => {
    expect(unread("git ls-files | xargs -I{} wc -l {}")).toBeUndefined()
    expect(unread("echo x | xargs -I{} git log {}")).toMatchObject({ why: 'var' })
  })
  it('흔한 줄은 전과 같다', () => {
    for (const c of ['git ls-files | xargs wc -l', 'git ls-files | xargs grep foo']) expect(unread(c), c).toBeUndefined()
  })
})

describe('④ git 의 "$(…)" 예외는 값 자리 · 수정 꼴 · -- 뒤에만 둔다', () => {
  it('하위 명령 · 옵션 자리의 치환은 값을 모르는 낱말이다', () => {
    for (const c of ['git "$(echo push)" --force origin main', 'git $(echo push)', 'git reset "$(echo --hard)" HEAD~5', 'git branch "$(echo -D)" main', 'git clean "$(echo -fdx)"', 'git show $(cat f)'])
      expect(unread(c), c).toBeDefined()
    expect(k('git show $(cat f)')).toBe('outside')
  })
  it('값 자리 · 수정 꼴 · -- 뒤는 전과 같다', () => {
    expect(k('git commit -m "$(cat <<EOF\n제목\nEOF\n)"')).toBe('run')
    expect(k('git log $(git merge-base a b)..HEAD')).toBe('read')
    for (const c of ['git commit -m "$(cat <<EOF\n제목\nEOF\n)"', 'git log $(git merge-base a b)..HEAD', 'git -C "$(git rev-parse --show-toplevel)" status', 'git log --author "$(git config user.name)"',
      'git show "$(git rev-parse HEAD)^"', 'git log -- "$(cat f)"'])
      expect(unread(c), c).toBeUndefined()
  })
})
