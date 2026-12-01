/**
 * 같은 줄이 새로 만든 파일을 치우는 rm (12/1 피드백 「허락 카드」): `cat > src/tmp.test.ts <<E … E; pnpm vitest run src/tmp.test.ts; rm src/tmp.test.ts`
 * 는 판정 때 없던 파일을 만들고 지울 뿐이라 잃는 것이 없다. 그 rm 만 빼고 판정하면 그 줄은 「편집」(+ 실행)이 된다.
 * 좁게만 본다: 아래가 하나라도 아니면 null(전처럼 「지우기」).
 * - 셸이 글을 바꿔 읽는 꼴이 없다($ · ` · 괄호 · 중괄호 · \ · # · 무늬 · ~, cat 이 받지 않는 히어독)
 * - 작업 폴더를 바꾸는 것은 절대 경로로 적은 cd 뿐이다(그 자리를 따라 경로를 푼다)
 * - 지우는 rm 의 옵션은 -f · -r · -R · -v 뿐이고, 경로가 모두 그 앞 조각의 > · >> 로 만든 파일이며, 그 파일은 판정 때 없었다(exists: 서버가 실제 파일로)
 * - 그 파일을 다른 파일로 바꿀 수 있는 명령(mv · cp · ln · tee · git …)이 그 경로를 적지 않는다
 */
import { certainHeredoc, redirects, segments, words } from './chat-shell.js'

/**
 * cat 이 받는 확실한 히어독의 본문(자료)을 뺀 명령 글 (11/26): 명령 글 전체를 읽는 다른 판정(앱이 맡는 일 · 크리티컬 · 비밀)이 메모에 든 글에 걸리지 않게.
 * python 이 받는 본문은 빼지 않는다: 코드는 파일을 스스로 읽고 프로그램을 스스로 돌리며, 그 길을 다 알아낼 수 없다
 * (o = os; o.system(…) · pydoc.pipepager · 전각 글자 이름이 codeSpawns 를 지나갔다, 다섯째 검토)
 */
export function heredocBodiesRemoved(cmd0: string): string {
  let cmd = cmd0
  for (let n = 0; n < 20; n++) {
    const hd = certainHeredoc(cmd)
    if (!hd || hd.prog !== 'cat' || hd.piped) break
    cmd = hd.rest ? `${hd.head}\n${hd.rest}` : hd.head
  }
  return cmd
}

/** 경로를 바꿔 끼울 수 있는 프로그램: 만든 파일 자리에 다른 파일을 옮겨 오면 rm 이 그것을 지운다 */
const SWAPS = /^(mv|cp|ln|tee|install|rsync|tar|unzip|git|patch|ditto|link)$/
const LITERAL_PATH = /^[\w./+@%:,=-]+$/

/** 같은 줄이 만든 파일만 지우는 rm 조각을 뺀 명령 글 (뺄 것이 없거나 확실하지 않으면 null) */
export function ownCleanupRemoved(cmd: string, o: { cwd: string; exists(abs: string): boolean }): string | null {
  const text = heredocBodiesRemoved(cmd)
  if (text.includes('<<') || /[$`(){}\\#*?[\]~]/.test(text.replace(/2>&1/g, ''))) return null
  let here = o.cwd
  const made = new Set<string>()
  const keep: string[] = []
  let dropped = 0
  const segs = segments(text)
  // 먼저 바꿔 끼우는 명령이 적은 경로를 모은다 (뒤에서 옮겨 오는 것도: rm 이 앞이어도 줄이 되풀이될 수 있다)
  const swapped = new Set<string>()
  let at = o.cwd
  for (const seg of segs) {
    const w = words(redirects(seg).rest)
    if (w[0] === 'cd') { if (w.length === 2 && w[1]!.startsWith('/') && LITERAL_PATH.test(w[1]!)) at = resolve('/', w[1]!); else return null; continue }
    if (/^(pushd|popd)$/.test(w[0] ?? '')) return null
    if (SWAPS.test((w[0] ?? '').split('/').pop()!)) for (const a of w.slice(1)) if (!a.startsWith('-')) swapped.add(resolve(at, a))
  }
  for (const seg of segs) {
    const r = redirects(seg)
    const w = words(r.rest)
    if (w[0] === 'cd') { here = resolve('/', w[1]!); keep.push(seg); continue }
    for (const target of r.out) {
      if (!LITERAL_PATH.test(target)) continue
      const abs = resolve(here, target)
      if (!o.exists(abs)) made.add(abs)
    }
    if (w[0] === 'rm' && !r.out.length && !r.in.length) {
      const opts = w.slice(1).filter((a) => a.startsWith('-'))
      const paths = w.slice(1).filter((a) => !a.startsWith('-'))
      const ok = paths.length > 0 && opts.every((a) => /^-[frRv]+$/.test(a))
        && paths.every((p) => LITERAL_PATH.test(p) && made.has(resolve(here, p)) && !swapped.has(resolve(here, p)))
      if (ok) { dropped++; continue }
    }
    keep.push(seg)
  }
  return dropped ? keep.join('\n') : null
}

/** 자리 here 에서 본 경로 p 의 절대 경로 (.. 와 . 를 푼다. core는 브라우저에서도 돌아 path 모듈 없이) */
function resolve(here: string, p: string): string {
  const out: string[] = []
  for (const part of `${p.startsWith('/') ? '' : here}/${p}`.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') out.pop(); else out.push(part)
  }
  return `/${out.join('/')}`
}
