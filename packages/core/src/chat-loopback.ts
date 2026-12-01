// curl 로 이 컴퓨터(루프백 주소)의 앱 API 를 읽기만 하는 확실한 줄 (2026-11-30 피드백 「허락 판정」).
// 판정을 가볍게 하는 일이라 막을 꼴을 늘어놓지 않고, 맞는 꼴만 적어 둔다 (chat-gh.ts 의 ghReadRemoved 와 같은 방식).
// 서버(agentLoopback.ts)가 어느 포트 · 길을 허락할지 정하고, 그 줄의 curl 조각을 true 로 바꾼 글이 묻지 않고 지나갈 때만 쓴다.
// 같은 주소라도 보내기 · 고치기(-d · -F · -T · -X POST …)는 앱 API 로 파일을 바꿀 수 있어 여기서 맞지 않는다
import { bare, redirects, segments, words } from './chat-shell.js'

/** 루프백 주소 하나: 포트(적지 않으면 0), 길(/api/…), 물음표 뒤 */
export interface LoopbackUrl { port: number; path: string; query: string }

/** 값을 받지 않는 짧은 옵션 글자 (-sSf 처럼 붙여 쓴다): 조용히 · 오류 보이기 · 실패 코드 · 머리 보이기 · HEAD · 인증서 무시 · 자세히 · 버퍼 없이 · IPv4/6 · 무늬 끄기 · curlrc 끄기 */
const SHORT_FLAGS = new Set(['s', 'S', 'f', 'i', 'I', 'k', 'v', 'N', '4', '6', 'g', 'q'])
/** 값을 받지 않는 긴 옵션 */
const LONG_FLAGS = new Set(['--silent', '--show-error', '--fail', '--fail-with-body', '--include', '--head', '--insecure', '--verbose', '--no-buffer', '--compressed', '--globoff', '--ipv4', '--ipv6', '--no-progress-meter', '--disable'])
const NUM = /^\d+(\.\d+)?$/
/** 머리는 받는 꼴을 정하는 것만, 값은 맨 글자만: X-HTTP-Method-Override 같은 머리로 GET 을 쓰기로 바꾸지 못하게, @파일로 머리를 읽지 못하게 */
const HEADER = /^(accept|accept-encoding|accept-language|cache-control)\s*:[ \w./,;=+*-]*$/i
/** 값을 받는 옵션과 그 값의 꼴. 짧은 것은 붙여 써도 된다 (-m5 · -XGET · -sX GET) */
const VALUE: Record<string, (v: string) => boolean> = {
  '-m': (v) => NUM.test(v), '--max-time': (v) => NUM.test(v), '--connect-timeout': (v) => NUM.test(v),
  '-X': (v) => v === 'GET' || v === 'HEAD', '--request': (v) => v === 'GET' || v === 'HEAD',
  '-H': (v) => HEADER.test(v), '--header': (v) => HEADER.test(v),
}
/**
 * 루프백 주소: http(s):// 는 있어도 없어도, 호스트는 localhost · 127.0.0.1 · [::1] 하나, 포트는 숫자, 길은 / 로 이은 맨 이름들
 * (. 으로 시작하는 이름 · % · 빈 이름이 없다: curl 은 /../ 를 풀어 다른 길로 간다), 물음표 뒤는 맨 글자 이름=값.
 * 호스트 바로 뒤가 다른 글자면 아니다 (localhost.evil.com · localhost@evil.com · localhost?evil.com/x)
 */
const LOOP_URL = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?((?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\/?)(?:\?((?:[A-Za-z0-9_.-]+=[A-Za-z0-9_./,:-]*)(?:&[A-Za-z0-9_.-]+=[A-Za-z0-9_./,:-]*)*))?$/i
export function loopbackUrl(v: string): LoopbackUrl | null {
  const m = LOOP_URL.exec(v)
  return m ? { port: Number(m[1] ?? 0), path: m[2]!.replace(/\/$/, '') || '/', query: m[3] ?? '' } : null
}

/**
 * 낱말로 나눈 curl 명령(프로그램과 인자, 따옴표를 벗긴 글)의 주소들. 읽기만 하는 확실한 꼴이 아니면 null.
 * 옵션은 위 목록의 것만, 주소는 하나 이상이고 모두 루프백이다. 목록에 없는 옵션(-d · -F · -T · -o · -K · -x · -L · -w · --url …)이 하나라도 있으면 아니다
 */
export function loopbackCurl(w: string[]): LoopbackUrl[] | null {
  if (w[0] !== 'curl') return null
  const urls: LoopbackUrl[] = []
  for (let i = 1; i < w.length; i++) {
    const a = w[i]!
    if (LONG_FLAGS.has(a)) continue
    if (a.startsWith('--')) {
      const check = VALUE[a]
      if (!check || i + 1 >= w.length || !check(w[++i]!)) return null
      continue
    }
    if (a.startsWith('-') && a.length > 1) {
      // 짧은 옵션 묶음: 값을 받는 글자(m · X · H)가 나오면 묶음의 나머지나 다음 낱말이 그 값이다
      let ok = false
      for (let j = 1; j < a.length; j++) {
        const ch = a[j]!
        if (SHORT_FLAGS.has(ch)) { if (j === a.length - 1) ok = true; continue }
        const check = VALUE[`-${ch}`]
        if (!check) return null
        const v = j < a.length - 1 ? a.slice(j + 1) : w[++i]
        if (v === undefined || !check(v)) return null
        ok = true
        break
      }
      if (!ok) return null
      continue
    }
    const u = loopbackUrl(a)
    if (!u) return null
    urls.push(u)
  }
  return urls.length ? urls : null
}

/** curl 의 출력을 받아도 읽기만 하는 프로그램 (그 줄의 다른 조각): 받은 글을 돌리거나 다른 곳으로 보내는 쓰임이 없다. 파일 인자는 나머지 판정이 본다 */
const READER = /^(head|tail|grep|egrep|fgrep|wc|cut|jq|tr|nl|column)(?=\s|$)/
/** 출력을 버리거나 합치는 돌려보내기 (2>&1 · 2>/dev/null · >/dev/null) */
const QUIET = /(?:\b2)?>[ \t]*(?:&1|\/dev\/null)(?=[\s;|&]|$)/g

/**
 * 줄의 루프백 읽기 curl 조각을 true 로 바꾼 글. 확실하지 않으면 null. ok = 주소마다 서버가 허락하는 포트 · 길인지.
 * 확실하다는 것:
 * - 한 줄이고, 작은따옴표 밖에 $ · ` · \ 가 없다 (치환 · 변수 · 이름을 숨기는 꼴이 없다). 따옴표 밖은 아스키 인쇄 글자 · 빈칸 · 탭뿐이다
 * - 따옴표 밖에 셸이 펼치거나 다르게 읽는 글자(? * [ ] ( ) { } < > ~ ^ # = !)와 홀로 선 &(뒤에서 돌리기)가 없다. 버리는 돌려보내기만 된다
 * - 조각은 맨 글자로 시작하는 curl(앞말 · 대입 · 따옴표 · \ 없이)이거나 읽기만 하는 프로그램뿐이다: 대입 · 내장 명령(cd · export · printf -v · source …) ·
 *   다른 프로그램이 있으면 아니다. 그래서 출력이 sh · python · nc 로 가거나 파일에 쓰이지 않는다
 * - curl 조각은 모두 loopbackCurl 이고 주소가 모두 ok 다
 */
export function loopbackReadsReplaced(cmd: string, ok: (u: LoopbackUrl) => boolean): string | null {
  if (/[\n\r]/.test(cmd) || /[$`\\]/.test(cmd.replace(/'[^']*'/g, "''"))) return null
  const plain = bare(cmd).replace(QUIET, ' ')
  // 따옴표 밖은 아스키 인쇄 글자 · 빈칸 · 탭만: U+00A0 · U+3000 · \v 같은 글자를 판정은 빈칸으로, 셸은 낱말의 글자로 읽는다 (11/30 재검토)
  if (/[^\x20-\x7e\t]/.test(plain) || /[?*[\](){}<>~^#=!]/.test(plain) || /(^|[^&])&(?!&)/.test(plain)) return null
  let out = ''
  let at = 0
  let found = false
  for (const seg of segments(cmd)) {
    const from = cmd.indexOf(seg, at)
    if (from < 0) return null
    if (/^curl\s/.test(seg)) {
      const urls = loopbackCurl(words(redirects(seg).rest))
      if (!urls || !urls.every(ok)) return null
      out += `${cmd.slice(at, from)}true`
      found = true
    } else if (READER.test(seg)) out += cmd.slice(at, from + seg.length)
    else return null
    at = from + seg.length
  }
  return found ? out + cmd.slice(at) : null
}

/** curl 이 주소로 받는 낱말이 루프백인 꼴 (포트 · 길은 무엇이든). 0.0.0.0 도 이 컴퓨터다 */
const LOOP_TARGET = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::\d{1,5})?(?:[/?#].*)?$/i
/** 값을 받지 않는 옵션 (그 뒤의 낱말은 주소 자리다). 모르는 옵션 뒤의 낱말은 그 옵션의 값일 수 있어 주소로 보지 않는다 */
const BEFORE_URL = /^(?:-[sSfiIkvLNgq46]+|--(?:silent|show-error|fail|fail-with-body|include|head|insecure|verbose|location|compressed|no-buffer|globoff|ipv4|ipv6|no-progress-meter|url))$/

/**
 * 줄에 curl 이 이 컴퓨터의 루프백 주소로 붙는 조각이 있는가 (2026-12-01, OS 격리 안의 대화에서 돌리기 전에 거절하려고: 격리가 루프백을 막아 반드시 실패한다).
 * 거절하는 데 쓰니 맞는 꼴만 본다: 위의 확실한 읽기 줄(loopbackReadsReplaced, 포트 · 길 무관)이거나, curl 조각의 주소 자리(맨 앞 · 옵션이 아닌 낱말 뒤 ·
 * 값을 받지 않는 옵션 뒤)에 루프백 주소(localhost · 127.0.0.1 · [::1] · 0.0.0.0)가 선 꼴. -d localhost · -o localhost · -x localhost:8080 처럼
 * 다른 옵션의 값으로 선 낱말, 변수 · 치환으로 만든 주소, curl 이 아닌 프로그램은 보지 않는다 (그 줄은 전처럼 판정한다)
 */
export function curlsLoopback(cmd: string): boolean {
  if (loopbackReadsReplaced(cmd, () => true) !== null) return true
  // heredoc 본문 · 주석의 curl 은 돌지 않는다 (문서 · 스크립트를 쓰는 줄): 거절하지 않고 전처럼 판정한다
  if (/<<|(?:^|\s)#/.test(cmd)) return false
  return segments(cmd).some((seg) => {
    if (!/^curl\s/.test(seg)) return false
    const w = words(redirects(seg).rest)
    return w.some((a, i) => i > 0 && LOOP_TARGET.test(a) && (!w[i - 1]!.startsWith('-') || BEFORE_URL.test(w[i - 1]!)))
  })
}
