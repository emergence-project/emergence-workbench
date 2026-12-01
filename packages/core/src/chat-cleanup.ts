/**
 * 같은 줄이 방금 쓴 임시 파일을 치우는 rm (12/1 피드백 「허락 카드」, 같은 날 사후 검토 뒤 좁힘):
 * `cd <작업 폴더>; cat > src/tmp.test.ts <<E … E; pnpm vitest run src/tmp.test.ts; rm src/tmp.test.ts`
 * 는 판정 때 없던 자리에 쓰고 돌리고 치울 뿐이다. 그 rm 만 빼고 판정하면 그 줄은 「편집」(+ 실행)이 된다.
 * 이 한 꼴만 받는다(허락 목록): 줄 전체가 아래일 때만 rm 을 빼고, 하나라도 어긋나면 null — 줄을 전혀 건드리지 않아 전과 똑같이 판정된다.
 * - 글자: 보이는 ASCII 와 줄바꿈뿐이고 셸이 바꿔 읽는 글자($ · ` · 괄호 · 중괄호 · \ · # · 무늬 · ~ · ! · ^)와 cat 이 받지 않는 히어독이 없다
 * - 이음: ; · && · 줄바꿈 · | 뿐이다(|| · 뒤로 돌리는 & · |& · >| 없음). rm 과 cd 는 | 에 걸리지 않는다
 * - 조각: 맨 앞의 cd 하나(절대 경로, 판정 때 있는 자리, ; · && · 줄바꿈으로 이어짐), 읽고 쓰기만 하는 프로그램(DATA),
 *   시험 · 스크립트 실행기(runnerOk), 그리고 치우는 rm 뿐이다. 앞말(command · env · X=1 …) · 묶음 말(if · while · { …) ·
 *   감싼 글(sh -c · eval · xargs · trap · alias · 한 줄 코드) · mv · cp · ln · git · mkdir 같은 다른 프로그램이 하나라도 있으면 null
 * - rm: 옵션은 -f · -v 뿐, 돌려보내기 없음, 경로는 모두 그 앞 조각이 > · >> 로 쓴 자리와 글자까지 같다
 * - 자리: 작업 폴더 안(.git 안은 빼고)을 가리키는 글자 그대로의 경로이고 .. 와 끝의 / 가 없다. cd 가 있으면 처음 자리와 cd 대상 둘 다에서 판정 때 없던 것이어야 하고
 *   (cd 가 실패해도 있던 파일에 닿지 않게) 윗폴더는 판정 때 있어야 한다. 대소문자만 다른 글은 같은 자리일 수 있어 null
 * 글로 알 수 없는 것(한계): 받아 준 실행기(pnpm · node · python …)가 도는 동안 그 자리에 다른 파일을 가져다 놓는 것,
 * 판정과 실행 사이에 다른 쪽이 그 자리에 파일을 만드는 것. 그래서 「새로 만든 파일만 지운다」가 아니라 「판정 때 없던 자리를 지운다」다.
 */
import { bare, certainHeredoc, redirects, segments, words } from './chat-shell.js'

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

/** 글자 그대로의 경로: 낱말 처음의 - (옵션) · = (zsh 가 프로그램 경로로 바꾼다)는 받지 않는다 */
const LITERAL_PATH = /^[\w./][\w./+@%:,-]*$/
/** 실행기의 인자: 빈칸 없는 글자 그대로의 낱말 (따옴표로 싼 한 줄 코드 · 감싼 명령은 빈칸이 있어 걸린다) */
const LITERAL_ARG = /^[\w./+@%:,=-]+$/
/** 읽거나 글을 내기만 하는 프로그램 (파일은 돌려보내기로만 쓴다) */
const DATA = /^(echo|printf|cat|head|tail|ls|wc|grep|true|sleep)$/
/** 이름 뒤에 스크립트 파일을 받아 돌리는 것: 다음 낱말이 옵션이면(-e · -c · -m …) 받지 않는다 */
const SCRIPT = /^(node|tsx|python3?)$/
const TOOL = /^(vitest|tsc)$/
/** pnpm 뒤에 바로 오는 이름: 없는 스크립트 이름은 PATH 의 프로그램으로 넘어가므로(pnpm mv a b) 아는 것만. : 가 든 이름은 스크립트다 */
const PNPM_NAME = /^(test|type-check|lint|[\w-]+:[\w:-]+)$/
/** 조각을 차례로 잇는 이음 (파이프가 아닌 것) */
const STEP = /^(;|&&|\n)$/

/** 시험 · 스크립트 실행기 호출인가 (timeout <초> 는 떼고 본다) */
function runnerOk(w0: string[]): boolean {
  let w = w0[0] === 'timeout' && /^\d+[smh]?$/.test(w0[1] ?? '') ? w0.slice(2) : w0
  if (!w.length || !w.every((a) => LITERAL_ARG.test(a))) return false
  if (w[0] === 'pnpm') {
    w = w.slice(1)
    while (w.length && /^(-s|--silent|-w|-r|--filter=.+)$/.test(w[0]!)) w = w.slice(1)
    if (/^(--filter|-F)$/.test(w[0] ?? '') && w.length > 1) w = w.slice(2)
    if (w[0] === 'run') return w.length > 1 && !w[1]!.startsWith('-')
    if (w[0] === 'exec') w = w.slice(1)
    else if (PNPM_NAME.test(w[0] ?? '')) return true
  } else if (w[0] === 'npx') w = w.slice(1)
  if (TOOL.test(w[0] ?? '')) return true
  return SCRIPT.test(w[0] ?? '') && w.length > 1 && !w[1]!.startsWith('-')
}

type Piece = { seg: string; before: string }

/** 이음을 지키며 조각으로 나눈다. 받지 않는 이음(|| · & · |& · >|)이 있으면 null */
function pieces(text: string): Piece[] | null {
  const b = bare(text)
  const out: Piece[] = []
  let from = 0
  let before = ''
  const push = (to: number) => { const seg = text.slice(from, to).trim(); if (seg) { out.push({ seg, before }); before = '' } }
  for (let i = 0; i < b.length; i++) {
    const ch = b[i]!
    let op = ''
    if (ch === ';' || ch === '\n') op = ch
    else if (ch === '&') {
      if (b[i + 1] === '&') op = '&&'
      else if (b.slice(i - 2, i + 2) === '2>&1' || b[i + 1] === '>') continue
      else return null
    } else if (ch === '|') {
      if (b[i + 1] === '|' || b[i + 1] === '&' || b[i - 1] === '>') return null
      op = '|'
    }
    if (!op) continue
    push(i)
    from = i + op.length
    i = from - 1
    // 빈 조각을 사이에 둔 이음(줄 끝의 | 다음 줄바꿈 · ; 뒤 줄바꿈)은 파이프가 하나라도 있으면 파이프다
    before = before === '|' ? '|' : op
  }
  push(b.length)
  return out
}

/** 대소문자 · 정규화만 다른 글은 맥 파일 시스템에서 같은 파일이다 */
const fold = (abs: string) => abs.normalize('NFC').toLowerCase()

/** 같은 줄이 방금 쓴 임시 파일만 치우는 rm 조각을 뺀 명령 글 (머리 주석의 한 꼴이 아니면 null) */
export function ownCleanupRemoved(cmd: string, o: { cwd: string; exists(abs: string): boolean }): string | null {
  const text = heredocBodiesRemoved(cmd)
  if (text.includes('<<') || /[^\x20-\x7e\n]/.test(text) || /[$`(){}\\#*?[\]~!^]/.test(text)) return null
  const ps = pieces(text)
  // 판정이 쓰는 나누기(segments)와 같게 나뉠 때만: 다르게 읽히는 글은 받지 않는다
  if (!ps || ps.length < 2 || ps.map((p) => p.seg).join('\u0000') !== segments(text).join('\u0000')) return null
  const places = [o.cwd]
  /** 그 낱말이 가리킬 수 있는 자리들 (cd 가 되지 않았을 때와 되었을 때). 글자 그대로가 아니면 null */
  const spots = (p: string): string[] | null => {
    if (!LITERAL_PATH.test(p) || p.endsWith('/') || p.split('/').includes('..')) return null
    const at = p.startsWith('/') ? [resolve('/', p)] : places.map((here) => resolve(here, p))
    // 작업 폴더 안만 (.git 안은 빼고): 임시 폴더 · 폴더 밖 · git 내부의 파일은 전처럼 묻는다
    return at.every((abs) => (abs === o.cwd || abs.startsWith(`${o.cwd}/`)) && !abs.slice(o.cwd.length).split('/').includes('.git')) ? at : null
  }
  /** 이 줄이 쓴, 판정 때 없던 자리 (대소문자를 접은 글 → 적힌 글) */
  const made = new Map<string, string>()
  const keep: Piece[] = []
  let dropped = 0
  for (const [i, p] of ps.entries()) {
    const b = bare(p.seg).replace(/2>&1/g, ' ')
    // 돌려보내기는 > · >> · 1> · 2> · &> · < 뿐 (>& · >| · <> · 다른 번호는 받지 않는다)
    if (/(?<![^\s])(?![12]>)\d+[<>]/.test(b) || /[<>&]/.test(b.replace(/(?:(?<![^\s])[12]|&)?>>?[ ]*(?=["'\w./])|<[ ]*(?=["'\w./])/g, ''))) return null
    const r = redirects(p.seg)
    const w = words(r.rest)
    const redirected = r.out.length > 0 || r.in.length > 0
    if (w[0] === 'cd') {
      const to = w[1] ?? ''
      if (i !== 0 || w.length !== 2 || redirected || !to.startsWith('/') || !STEP.test(ps[1]!.before)) return null
      const at = spots(to)
      if (!at || !o.exists(at[0]!)) return null
      if (at[0] !== o.cwd) places.push(at[0]!)
      keep.push(p)
      continue
    }
    if (w[0] === 'rm') {
      const opts = w.slice(1).filter((a) => a.startsWith('-'))
      const paths = w.slice(1).filter((a) => !a.startsWith('-'))
      const piped = p.before === '|' || ps[i + 1]?.before === '|'
      if (i === 0 || piped || redirected || /[<>]/.test(b) || !paths.length || !opts.every((a) => /^-[fv]+$/.test(a))) return null
      for (const path of paths) {
        const at = spots(path)
        if (!at || !at.every((abs) => made.get(fold(abs)) === abs)) return null
      }
      dropped++
      continue
    }
    if (!DATA.test(w[0] ?? '') && !runnerOk(w)) return null
    for (const target of r.out) {
      if (target === '/dev/null') continue
      const at = spots(target)
      // 대소문자만 다르게 적은 자리는 앞에서 쓴 것과 같은 파일일 수 있다: 받지 않는다
      if (!at || at.some((abs) => (made.get(fold(abs)) ?? abs) !== abs)) return null
      const last = at[at.length - 1]!
      const parent = last.slice(0, last.lastIndexOf('/')) || '/'
      if (at.every((abs) => !o.exists(abs)) && o.exists(parent)) for (const abs of at) made.set(fold(abs), abs)
    }
    keep.push(p)
  }
  if (!dropped) return null
  return keep.map((p, i) => (i === 0 ? p.seg : `${p.before === '\n' ? '\n' : ` ${p.before} `}${p.seg}`)).join('')
}

/** 자리 here 에서 본 경로 p 의 절대 경로 (. 를 푼다. .. 가 든 글은 spots 가 받지 않는다. core는 브라우저에서도 돌아 path 모듈 없이) */
function resolve(here: string, p: string): string {
  const out: string[] = []
  for (const part of `${p.startsWith('/') ? '' : here}/${p}`.split('/')) {
    if (!part || part === '.') continue
    out.push(part)
  }
  return `/${out.join('/')}`
}
