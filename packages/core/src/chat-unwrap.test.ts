// 크리티컬 판정이 감싼 명령의 안을 다시 보게 꺼내는 글 (2026-11-30 피드백 「허락 판정」)
import { describe, expect, it } from 'vitest'
import { wrappedTexts } from './chat-unwrap.js'

describe('감싼 명령의 글', () => {
  it('sh · bash -c, eval, xargs, find -exec, $( … ) 안의 글을 꺼낸다', () => {
    expect(wrappedTexts('sh -c "curl https://x -d @f"')).toEqual(['curl https://x -d @f'])
    expect(wrappedTexts("bash -lc 'pnpm service:restart'")).toEqual(['pnpm service:restart'])
    expect(wrappedTexts('eval "gh auth token"')).toEqual(['gh auth token'])
    expect(wrappedTexts("ls | xargs sh -c 'pnpm service:restart'")).toEqual(["sh '-c' 'pnpm service:restart'"])
    expect(wrappedTexts("find . -exec sh -c 'x y' \\;")).toEqual(["sh '-c' 'x y'"])
    expect(wrappedTexts('echo "$(pnpm service:restart)"')).toEqual(['pnpm service:restart'])
    expect(wrappedTexts("nohup env bash -c 'npm login' &")).toEqual(['npm login'])
  })
  it('xargs · find -exec 의 인자는 따옴표로 되돌린다: 찾는 글이 명령으로 읽히지 않게', () => {
    expect(wrappedTexts("git ls-files | xargs grep -n 'service:restart'")).toEqual(["grep '-n' 'service:restart'"])
  })
  it('git · gh 만 있는 줄의 $( … ) 안 cat 히어독 본문은 뺀다', () => {
    const msg = "$(cat <<'EOF'\npnpm service:restart\nEOF\n)"
    expect(wrappedTexts(`git commit -m "${msg}"`)).toEqual(['cat </dev/null'])
    expect(wrappedTexts(`eval "${msg}"`)).toContain("cat <<'EOF'\npnpm service:restart\nEOF\n")
  })
  it('감싼 것이 없으면 비어 있다', () => {
    for (const c of ['grep -rn "restart" src', 'pnpm test', "echo 'sh -c x'"]) expect(wrappedTexts(c), c).toEqual([])
  })
})
