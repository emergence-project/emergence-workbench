// 명령 글 전체를 정규식으로 보는 판정(서버의 크리티컬 목록 critical.ts)이 쓰는 도우미 (2026-11-30 피드백 「허락 판정」).
// 그 판정은 따옴표 안 글을 빼고 본다(grep "restart" 가 걸리지 않게). 그러면 sh -c "…" · eval "…" 안의 명령까지 빠지므로 안의 글을 꺼내 같은 판정을 다시 돌린다
import { leading, wrapped } from './chat-auto.js'
import { heredocBodiesRemoved } from './chat-cleanup.js'
import { redirects, segments, splitGroups, substitutions, unmask, words } from './chat-shell.js'

/**
 * 낱말들을 셸 글로 되돌린다: 프로그램 뒤의 낱말은 모두 작은따옴표로 싼다. 원래 따옴표였는지 알 수 없어서, 따옴표 안을 빼고 보는 판정이
 * 인자를 명령으로 읽지 않게 한다 (xargs grep 'service:restart' 의 찾는 글). 맨 글자로 적은 인자는 바깥 줄에서 이미 보였다
 */
const asText = (w: string[]) => [w[0]!, ...w.slice(1).map((x) => `'${x.replace(/'/g, `'\\''`)}'`)].join(' ')

/**
 * 한 겹 안의 명령 글들: $( … ) · ` … ` 안, sh · bash · zsh -c 의 글, eval 의 글, xargs · find -exec · fd -x 가 돌리는 명령(asText 로 되돌려서).
 * 겹친 것은 받는 쪽이 이 글로 다시 부른다
 */
export function wrappedTexts(cmd: string): string[] {
  const sub = substitutions(cmd, { proc: true })
  const segs = segments(sub.flat).map((seg) => words(redirects(seg).rest))
  // git · gh 만 있는 줄의 $( … ) 안에서 cat 이 받는 히어독 본문은 커밋 · PR 글이다 (git commit -m "$(cat <<'EOF' … EOF)"): 빼고 본다.
  // 바깥에 eval · sh -c · | sh 처럼 그 글을 다시 돌리는 프로그램이 있으면 빼지 않는다
  const message = segs.every((w) => /^(git|gh)$/.test(leading(w, false).rest.map(unmask)[0]?.split('/').pop() ?? ''))
  const out = sub.inner.map((t) => (message ? heredocBodiesRemoved(t) : t))
  for (const all of segs) {
    // 꾸러미 도구를 떼어도, 떼지 않고도(명세 57 전) 본다
    for (const group of [all, ...splitGroups(all)]) for (const pkg of [true, false]) {
      const w = leading(group, pkg).rest.map(unmask)
      if (!w.length) continue
      for (const x of wrapped(w[0]!.split('/').pop()!, w.slice(1))) out.push(typeof x === 'string' ? x : asText(x))
    }
  }
  return [...new Set(out)]
}
