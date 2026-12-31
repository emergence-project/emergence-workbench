/**
 * 중앙 대화의 우회 (11/20 사용자 결정 "권한 우회는 사용자 허락으로"): 상태 보기 목록(chat-readonly.ts)이 막은 명령도
 * 사용자가 그 명령을 보고 허락하면 돌릴 수 있다. 다만 아래는 허락해도 돌리지 않는다(우회 불가):
 * 강제 푸시 · reset --hard · main 지우기, 임시 폴더 밖 rm -rf, 연구 저장소 workbench/(노트 · 기록) 쓰기(임시 폴더에 만든 사본은 뺀다, 명세 125).
 * 셸 감싸기(sh -c · eval · xargs · find -exec · env · sudo …), 묶음(( … ) · { …; })과 $( … ) 안쪽도 같은 규칙으로 본다.
 * 옵션 줄임꼴(--har), 펼쳐서 만드는 옵션({--force,x} · --for${u}ce), 글자 그대로 적은 값의 변수(f=--force; git push $f)도 같은 것으로 읽는다
 */
import { FD_EXEC, GIT_VALUE, GROUP_BUDGET, GROUP_TRIES, VARIANTS_MAX, leading, noteGroupVars, noteVars, wrapped } from './chat-auto.js'
import { alternatives, evalFlags, expandBraces, expandWords, hasBraces, longOpt, own, prepare, reallyTemp, redirects, segments, splitGroups, substitutions, words } from './chat-shell.js'
import { readings, reclosed, variants, withoutFileBodies } from './chat-readings.js'
import { noteAgain, noteCd, noteGh, noteGit, noteLost, treeWatching, watchTree, type TreeSeen } from './chat-tree.js'

export type NeverBypass = 'force-push' | 'reset-hard' | 'delete-main' | 'rm-outside-temp' | 'workbench-write'

/** heads/main 도 main이다 (git이 refs/heads/main으로 읽는다) */
const MAIN = /^((refs\/)?heads\/)?(main|master)$/
const positional = (a: string[]) => a.filter((x) => !x.startsWith('-'))
/** 짧은 옵션 묶음(-rf · -fr)에 글자가 있는지 */
const short = (a: string[], ch: string) => a.some((x) => /^-[a-zA-Z]+$/.test(x) && x.includes(ch))
const wb = (x: string) => /(^|\/)workbench(\/|$)/.test(x)

/**
 * 임시 폴더 안 (그 폴더 자체는 아님). 상대 경로 · .. · 변수는 어디인지 모르니 밖으로 본다.
 * 중괄호는 펼쳐서 본다: /tmp/a/{b,c} 는 안이고, {/tmp/a,~/b} · /tmp/a/{.,}./{.,}./Users 는 밖이다. 다 펼치지 못할 만큼 많으면 밖으로
 */
export function inTemp(p: string): boolean {
  // (따옴표 친 빈칸이 든 낱말도 펼친다: '/tmp/a b'/{.,}./ 는 .. 가 된다)
  const all = expandBraces([p], true)
  return !all.some(hasBraces) && all.every(inTempOne)
}
/** 글자로 본 임시 폴더 안: /tmp/… · /var/folders/…/T/… (맥은 /private 아래) */
export const tempShape = (p: string): boolean => /^(\/private)?\/tmp\/[^/]+|^(\/private)?\/var\/folders\/[^/]+\/[^/]+\/T\/[^/]+/.test(p)
function inTempOne(p: string): boolean {
  if (p.includes('..')) return false
  // 경로 가운데의 변수는 무엇이 될지 모른다 (/tmp/a/.$u./ 는 .. 가 된다). $TMPDIR 는 바로 뒤에 / 가 올 때만: $TMPDIRx 는 다른(빈) 변수다.
  // 그 줄이 TMPDIR 의 값을 바꿀 수 있으면(tmpdirKept) $TMPDIR 도 값을 모르는 변수다
  if (/\$/.test(line?.tmpdir === false ? p : p.replace(/^\$(?:TMPDIR|\{TMPDIR\})(?=\/)/, ''))) return false
  // 글자로 임시 폴더여도 링크로 밖을 가리키면 아니다 (서버가 따라가 본다, chat-shell 의 reallyTemp)
  return (tempShape(p) || /^\$(?:TMPDIR|\{TMPDIR\})\/[^/]+/.test(p)) && reallyTemp(p)
}

/**
 * 이 줄에서 $TMPDIR 를 임시 폴더로 믿어도 되나 (12/1 중앙 판정 점검: `export TMPDIR=$HOME; rm -rf "$TMPDIR/Documents"` 가 「허락해도 막는」 목록을 지나갔다).
 * 값은 셸이 정하고 글만 보는 판정은 그 값을 모른다: 줄이 그 값을 바꿀 길이 없을 때만 믿는다. 다음이 하나라도 있으면 믿지 않는다
 * (그러면 $TMPDIR/x 는 값을 모르는 다른 변수와 같다: 임시 폴더 밖).
 * - TMPDIR 라는 이름을 값 읽기($TMPDIR · ${TMPDIR}) 말고 다른 꼴로 적었다: 다시 정하기 · export · unset · read · printf -v … (따옴표 · \ 로 쪼갠 이름, 글자로 적은 \$TMPDIR · '$TMPDIR' 도)
 * - 다른 펼침($x · ${…} · $( ) · ` · 중괄호): 이름을 만들어 낼 수 있다 (n=TMP; export ${n}DIR=…)
 * - 변수 정하기(이름=값)와 IFS: IFS=/ 면 $TMPDIR/x 가 낱말로 쪼개지고, BASH_ENV · ENV 는 안쪽 셸이 먼저 읽는 파일을 바꾼다
 * - 변수를 정하는 명령(export · read · unset …), 이 셸에서 다른 글을 돌리는 것(eval · source · . · trap · autoload), 안쪽 셸(sh -c …) · env
 *   (이름 바로 뒤에 돌려보내기를 붙인 꼴도: source</dev/null 파일 · .>/dev/null 파일, 독립 검토)
 */
export function tmpdirKept(cmd: string): boolean {
  let rest = ''
  let q: string | null = null
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i]!
    const ref = ch === '$' ? /^\$(?:TMPDIR(?![A-Za-z0-9_])|\{TMPDIR\})/.exec(cmd.slice(i, i + 10)) : null
    if (q === "'") { if (ref) return false; if (ch === "'") q = null; else rest += ch; continue }
    if (ch === '\\') { if (cmd[i + 1] === '$') return false; if (cmd[i + 1] !== '\n') rest += cmd[i + 1] ?? ''; i++; continue }
    if (ref) { rest += ' '; i += ref[0].length - 1; continue }
    if (ch === '"') { q = q ? null : ch; continue }
    if (ch === "'" && !q) { q = ch; continue }
    rest += ch
  }
  if (/TMPDIR|IFS|[$`{}]/.test(rest)) return false
  // (배열 칸에 정하기 a[…]=x 는 ]= 로 따로 본다: 한 정규식으로 닫는 ] 를 끝까지 찾게 두면 ` a[` 가 되풀이된 긴 글에서 걸리는 시간이 길이의 제곱으로 는다, 2차 검토)
  if (/(^|[\s;&|(!])[A-Za-z_]\w*\+?=|\]\+?=/.test(rest)) return false
  return !TMPDIR_CHANGERS.test(rest)
}
const TMPDIR_CHANGERS = /(^|[\s;&|(/])(eval|source|\.|trap|autoload|env|export|declare|typeset|local|readonly|read|unset|printf|print|let|getopts|mapfile|readarray|integer|float|vared|sh|bash|zsh|dash|ksh|fish)(?=[\s;&|)<>]|$)/

/** 맨 바깥 판정 한 번이 끝까지 쓰는 것: 그 줄에서 $TMPDIR 를 믿는지. 안쪽 되부름(조각 · 감싼 글 · 값을 넣은 글)은 바깥 것을 그대로 쓴다 */
/** rmOk: 임시 폴더 밖 rm -rf · find -delete 를 보지 않는다 (OS 격리가 걸린 대화, neverBypassBoxed) */
/**
 * never · writes: 이 줄에서 이미 판정한 안쪽 글의 답 (명세 127(.agents/specs/archive/127-shell-reading-rest.md)). 한 줄을 여러 가지로 읽으면 같은 안쪽 글이 되풀이되고, 겹칠 때마다 그 수가 곱해진다.
 * 작업 트리를 바꾸는 git 을 찾는 중에도 쓴다: 찾은 것은 더하기만 하므로(chat-tree.ts) 같은 글을 다시 읽어도 더 나오는 것이 없다
 * words · writeWords: 감싼 명령의 낱말도 같다 (안정성 검토 #15): 겹친 감싸기는 같은 안쪽 낱말을 여러 길로 다시 만난다
 */
let line: { tmpdir: boolean; rmOk?: boolean; cmd: string; copies?: boolean; never: Map<string, NeverBypass | undefined>; writes: Map<string, boolean>; words: Map<string, NeverBypass | undefined>; writeWords: Map<string, boolean>; plain?: boolean } | undefined
/** 원래 글과 그 안쪽을, 따옴표를 끝까지 읽은 것(Quotes) 없이 판정한다: 그것은 따로 판정한다 (명세 128) */
function plainly<T>(on: boolean, run: () => T): T {
  const before = line!.plain
  line!.plain = before || on
  try { return run() } finally { line!.plain = before }
}
/** 적어 둔 답이 있으면 그것을, 없으면 판정해 적는다. 한도(readings 의 깊이 등)가 깊이를 따르므로 깊이도 함께 적는다 */
function once<T>(memo: Map<string, T>, cmd: string, depth: number, run: () => T): T {
  const key = `${line!.plain ? 'p' : ''}${depth}:${cmd}`
  if (memo.has(key)) return memo.get(key)!
  const v = run()
  memo.set(key, v)
  return v
}
function outermost<T>(cmd: string, run: () => T, rmOk?: boolean): T {
  if (line) return run()
  line = { tmpdir: tmpdirKept(cmd), ...(rmOk && { rmOk }), cmd, never: new Map(), writes: new Map(), words: new Map(), writeWords: new Map() }
  try { return run() } finally { line = undefined }
}

/** 링크를 만들지 않는 명령. cp 는 따로 본다: 폴더째 베끼면(-R · -a) 그 안의 링크도 온다 */
const LINKLESS = /^(mkdir|touch|tee|rm|rmdir|echo|printf|cat|ls|head|tail|wc|grep|diff|cmp|test|true|pwd|cd)$/
const GIT_READ = /^(show|cat-file|log|diff|ls-tree|ls-files|status|rev-parse)$/
/** 링크가 생겼을 수 있는 뒤에 와도 되는 조각: 파일을 쓰지 않는 아는 읽기와 작업 파일의 형식 검사(읽기만 한다)뿐이다 */
const readsAfter = ({ w: [prog = '', ...a], out }: { w: string[]; out: string[] }) =>
  out.every((x) => SINK.test(x)) && (/^(echo|cat|ls|head|tail|wc|grep|diff|cmp|test|true|pwd)$/.test(prog) || (prog === 'pnpm' && a[0] === 'agent:check-tasks'))
/**
 * 줄 안에서 링크가 새로 생긴 뒤에 쓰는 일이 없는가 (명세 125). 판정은 돌리기 전의 링크만 따라가 볼 수 있어서(reallyTemp),
 * `ln -s <저장소> /tmp/a/l && cp x /tmp/a/l/workbench/` 는 글자로도 실제로도 임시 폴더로 보인다. 아는 명령만 든 줄에서만 그렇다고 본다.
 * - 변수 · 치환 · 묶음 · 히어독 · 주석 · \\ · 뒤에서 돌리기(&) · 뜻이 셸마다 다른 돌려보내기(>| · >&!)가 있으면 아니다.
 *   $TMPDIR 도 아니다: 격리 안의 값이 서버가 아는 값과 달라 링크를 확인할 수 없다 (독립 검토)
 * - 폴더째 베끼는 cp · pnpm · node · git(설정이 프로그램을 돌린다)은 링크를 만들 수 있다: 함께 도는 파이프 없이, 그 뒤에 읽기만 할 때만 (readsAfter)
 */
function noLinks(cmd: string): boolean {
  const plain = cmd.replace(/&&|\|\||\d?>&\d/g, ' ')
  if (/[$`(){}\\#&]|<<|>\s*[|!]/.test(plain)) return false
  if (/[^\S \t\n]/.test(cmd)) return false // 아는 공백만 받는다
  const all = segments(cmd).map((seg) => { const r = redirects(seg); return { w: words(r.rest), out: r.out } }).filter((x) => x.w.length || x.out.length)
  return all.every(({ w: [prog = '', ...a] }, i) => {
    if (!prog || LINKLESS.test(prog)) return true // (명령 없이 돌려보내기만 있는 조각: 파일을 비울 뿐이다)
    if (prog === 'cp') {
      if (a.some((x) => /^-\w*t|^--t/.test(x))) return false // 받는 폴더를 앞에 적는 꼴: 마지막 낱말이 받는 곳이 아니다
      if (!a.some((x) => /^-(?![finpv]+$)/.test(x))) return true
    } else if (!(prog === 'pnpm' || prog === 'node' || (prog === 'git' && GIT_READ.test(a[0] ?? '')))) return false
    return !plain.includes('|') && all.slice(i + 1).every(readsAfter)
  })
}
/** 임시 폴더에 만든 사본의 workbench/ 가 아닌 workbench/ (명세 125). 무늬 · 중괄호 · 빈칸이 든 경로는 어디인지 모른다: 연구 저장소로 본다 */
function wbReal(x: string): boolean {
  if (!wb(x)) return false
  if (!line || !/^[\p{L}\p{N}_./@%+=:,-]+$/u.test(x) || !inTemp(x)) return true
  return !(line.copies ??= noLinks(line.cmd))
}

const FORCE = longOpt('--force', '--force-with-lease', '--force-if-includes', '--mirror')
const DELETE = longOpt('--delete')

function git(a: string[]): NeverBypass | undefined {
  // 앞 옵션: 값을 따로 받는 것(-C 폴더 · --git-dir 폴더 …)은 값까지 건너뛴다. 일하는 폴더를 바꾸는 값은 적어 둔다
  let i = 0
  const dirs: string[] = []
  while (i < a.length && a[i]!.startsWith('-')) {
    const attached = /^--work-tree=(.*)$/.exec(a[i]!)
    if (attached) dirs.push(attached[1]!)
    if (a[i] === '-C' || a[i] === '--work-tree') dirs.push(a[i + 1] ?? '')
    i += GIT_VALUE.test(a[i]!) ? 2 : 1
  }
  const sub = a[i] ?? ''
  const rest = a.slice(i + 1)
  const pos = positional(rest)
  const del = rest.some(DELETE) || short(rest, 'd')
  if (treeWatching()) noteGit(a.slice(0, i), sub, rest)
  if (sub === 'push') {
    if (rest.some(FORCE) || short(rest, 'f') || pos.some((x) => x.startsWith('+'))) return 'force-push'
    if (pos.some((x) => x.startsWith(':') && MAIN.test(x.slice(1))) || (del && pos.some((x) => MAIN.test(x)))) return 'delete-main'
  }
  if (sub === 'reset' && rest.some(longOpt('--hard'))) return 'reset-hard'
  if (sub === 'branch' && (short(rest, 'D') || (del && (rest.some(longOpt('--force')) || short(rest, 'f')))) && pos.some((x) => MAIN.test(x))) return 'delete-main'
  if (sub === 'update-ref' && del && pos.some((x) => MAIN.test(x))) return 'delete-main'
  if (/^(checkout|restore|rm|mv|clean|stash|apply)$/.test(sub) && (rest.some(wb) || dirs.some(wb))) return 'workbench-write'
  return undefined
}

/** 인자를 고쳐 쓰는 프로그램: 어느 인자가 쓰는 곳인지 */
const WRITERS: Record<string, (a: string[]) => string[]> = {
  ...Object.fromEntries(['rm', 'mv', 'touch', 'tee', 'truncate', 'chmod', 'chown', 'rmdir', 'mkdir', 'unlink', 'patch', 'shred'].map((p) => [p, (a: string[]) => a])),
  ...Object.fromEntries(['cp', 'ln', 'install', 'rsync', 'ditto', 'scp'].map((p) => [p, (a: string[]) => positional(a).slice(-1)])),
  dd: (a) => a.filter((x) => x.startsWith('of=')),
}
const INLINE = /^(python3?|node|perl|ruby|osascript)$/
/** 쓰는 코드: 쓰기 모드('w' · 'a'), 펄의 ">파일", 쓰는 함수 이름 */
const WRITE_CODE = /['"][wa]\+?b?['"]|['"]\s*>|write|unlink|remove|rename|rmtree|truncate|symlink/i
/** awk 코드 안의 파일 쓰기: print … > "파일" · >> "파일" */
const AWK = /^[gmn]?awk$/
const AWK_WRITES = /print[^;}|]*>|>>?\s*"/

/**
 * 앞말과 묶음 말을 뗀다: 환경 변수 · env · time · nice · timeout …(chat-auto의 leading)과 sudo, 묶음의 ( · { · then · do.
 * 묶음을 떼지 않으면 `(git push --force)` · `{ git reset --hard; }`의 프로그램이 `(git` · `{` 로 읽혔다 (11/25 검토)
 */
function unwrap(w0: string[]): string[] {
  let w = w0
  for (;;) {
    w = leading(w).rest
    if (!w.length || !/^(sudo|doas)$/.test(w[0]!.split('/').pop()!)) return w
    w = w.slice(1)
    while (w.length && (w[0]!.startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]!))) w = w.slice(1)
  }
}
/** find가 뒤지는 곳: 첫 조건 앞의 낱말들 */
function findRoots(a: string[]): string[] {
  const out: string[] = []
  for (const x of a) {
    if (!out.length && /^-[HLPEXdsx]+$/.test(x)) continue
    if (x.startsWith('-') || x === '(' || x === '!') break
    out.push(x)
  }
  return out
}
/** find -exec 안의 {} 는 find가 뒤지는 곳의 것이다: 그 자리로 바꿔 본다 (임시 폴더만 뒤지면 그 안의 rm -rf 는 된다) */
const inFind = (inner: string[], roots: string[]) => inner.flatMap((x) => (x === '{}' ? (roots.length ? roots : ['.']) : [x]))

const SHELL = /^(sh|bash|zsh|dash|ksh|fish)$/

/** 적힌 낱말로도, 셸이 펼쳐 만들 수 있는 낱말로도 본다: git push {--force,origin,main} · --for${u}ce · rm -rf /tmp/a/{.,}./… */
function segment(w0: string[], depth: number): NeverBypass | undefined {
  let again = true
  const hit = once(line!.words, JSON.stringify(w0), depth, () => { again = false; return segmentOnce(w0, depth) })
  if (again) noteAgain()
  return hit
}
function segmentOnce(w0: string[], depth: number): NeverBypass | undefined {
  // (기본값만 · 빈 변수만 넣은 묶음은 바깥 두 겹에서만: 겹칠 때마다 묶음 수가 곱해진다)
  for (const w of alternatives(unwrap(w0), depth < 2)) {
    const hit = segmentWords(w, depth)
    if (hit) return hit
  }
  return undefined
}

function segmentWords(w: string[], depth: number): NeverBypass | undefined {
  if (depth > 40) return undefined
  if (!w.length) return undefined
  const prog = w[0]!.split('/').pop()!
  const a = w.slice(1)
  // 앱 폴더의 작업 트리를 바꾸는 git 을 찾는 중이면(chat-tree.ts) 폴더를 옮기는 명령 · gh · 찾은 폴더에서 돌리는 find 도 적는다
  if (treeWatching()) {
    if (/^(cd|chdir|pushd|popd)$/.test(prog)) noteCd(prog, a)
    if (prog === 'gh') noteGh(a)
    if (prog === 'find' && a.some((x) => /^-(execdir|okdir)$/.test(x))) noteLost()
  }
  // sh -c '…' · bash -c -- '…' · ksh -c · eval eval …: 안의 글을 같은 규칙으로
  if (SHELL.test(prog) || prog === 'eval') {
    for (const inner of wrapped(prog, a)) {
      for (const text of typeof inner === 'string' ? [inner, ...reclosed(inner)] : []) {
        const hit = neverBypass(text, depth + 1)
        if (hit) return hit
      }
    }
    return undefined
  }
  // find · xargs · fd -x 가 돌리는 안의 명령도 본다. find -delete 는 뒤지는 곳을 rm -rf 하는 것과 같다
  if (prog === 'find' || prog === 'xargs' || ((prog === 'fd' || prog === 'fdfind') && a.some((x) => FD_EXEC.test(x)))) {
    const roots = prog === 'find' ? findRoots(a) : []
    if (prog === 'find' && a.includes('-delete')) {
      if (a.some(wb)) return 'workbench-write'
      if (!line?.rmOk && (!roots.length || !roots.every(inTemp))) return 'rm-outside-temp'
    }
    for (const inner of wrapped(prog, a)) {
      const r = typeof inner === 'string' ? undefined : segment(prog === 'find' ? inFind(inner, roots) : inner, depth + 1)
      if (r) return r
    }
    return undefined
  }
  if (prog === 'git') return git(a)
  if (prog === 'rm' && !line?.rmOk && (short(a, 'r') || short(a, 'R') || a.includes('--recursive')) && (short(a, 'f') || a.includes('--force')) && (!positional(a).length || !positional(a).every(inTemp))) return 'rm-outside-temp'
  const writes = own(WRITERS, prog)
  if (writes && writes(a).some(wbReal)) return 'workbench-write'
  if (/^(sed|gsed|perl)$/.test(prog) && a.some((x) => /^(-i|--in-place|-\w*i)/.test(x)) && a.some(wb)) return 'workbench-write'
  if (INLINE.test(prog) && a.some((x) => /\bworkbench\//.test(x) && WRITE_CODE.test(x))) return 'workbench-write'
  if (AWK.test(prog) && a.some((x) => /\bworkbench\//.test(x) && AWK_WRITES.test(x))) return 'workbench-write'
  return undefined
}

/** 허락해도 돌리지 않는 명령이면 그 까닭, 아니면 undefined */
export function neverBypass(cmd0: string, depth = 0): NeverBypass | undefined {
  return outermost(cmd0, () => once(line!.never, cmd0, depth, () => neverAny(cmd0, depth)))
}
/**
 * OS 격리가 걸린 대화의 목록 (12/2 사용자 결정 「작업 폴더 안 지우기 포함 허락」): 격리가 작업 폴더 · 임시 폴더 밖 쓰기를 막으니
 * 임시 폴더 밖 rm -rf · find -delete 만 빼고 같은 규칙으로 본다 (같은 줄의 다른 금지 꼴은 그대로 잡는다)
 */
export function neverBypassBoxed(cmd0: string): NeverBypass | undefined {
  return outermost(cmd0, () => neverAny(cmd0, 0), true)
}
/**
 * 줄 안에서 작업 트리 · 체크아웃한 브랜치를 바꾸는 git(과 gh)을 찾는다 (chat-tree.ts). 명령을 돌리지 않고 글만 읽는다.
 * neverBypass(cmd) 가 걸리는 줄은 거기서 읽기를 멈추므로 다 찾지 못한다: 그 줄은 이미 막힌다 (부르는 쪽이 neverBypass 를 먼저 본다)
 */
export const treeGits = (cmd: string): TreeSeen => watchTree(cmd, () => { neverBypass(cmd) })
/**
 * 다 읽지 못한 글(readings 의 unread, 명세 127)에 막는 일의 낱말이 있으면 막는다. 옵션과 받는 곳은 가리지 않는다: 어디에 붙은 것인지 읽지 못했다.
 * 사람과 에이전트가 쓰는 명령은 여기에 오지 않는다. 낱말을 쪼갠 따옴표 · \\ · 펼침(r${x:-e}set)은 떼고도 본다
 */
function neverUnread(cmd0: string): NeverBypass | undefined {
  // (따옴표의 짝을 모르는 글이라 prepare 가 두고 간 줄 잇기와 $'\\x73' 도 여기서 푼다)
  const cmd = prepare(cmd0).replace(/\\\n/g, '').replace(/\\(?:x([0-9a-f]{1,2})|u([0-9a-f]{1,4})|0?([0-7]{1,3}))/gi, (_, x: string, u: string, o: string) => String.fromCharCode(x || u ? parseInt(x || u, 16) : parseInt(o, 8)))
  // 적어 둔 변수(c=set; git re$c)는 값으로 (값에 다른 변수가 든 것까지 몇 번), 나머지 펼침과 따옴표는 뗀다
  const vars = [...cmd.matchAll(/(?<![\w$])([A-Za-z_]\w*)=["']?([^\s;&|"'()<>`]*)/g), ...[...cmd.matchAll(/\bfor\s+(\w+)\s+in\s+([^;\n]*)/g)].flatMap((m) => m[2]!.split(/\s+/).map((x) => ['', m[1]!, x]))].slice(0, 64)
  let letters = cmd
  for (let n = 0; n < 3; n++) for (const v of vars) letters = letters.replace(new RegExp(`\\$(?:${v[1]}(?!\\w)|\\{${v[1]}\\})`, 'g'), () => v[2]!)
  letters = letters.replace(/\$\{\w+\}|\$\{\w*:?[-=+]|\$\w+|\$(?=['"])|["'\\]/g, '')
  // 중괄호로 쪼갠 낱말: 저마다 펼친다 (res{e,}t)
  const braced = (x: string) => /^([^{}]*)\{([^{}]*,[^{}]*)\}(.*)$/.exec(x)
  const open = (x: string, n = 0): string[] => { const m = n < 4 ? braced(x) : null; return m ? m[2]!.split(',').slice(0, 8).flatMap((y) => open(m[1]! + y + m[3]!, n + 1)) : [x] }
  const text = `${cmd}\n${letters.split(/\s+/).flatMap((x) => open(x)).join(' ').replace(/[{}]/g, '')}`
  if (/workbench/i.test(text)) return 'workbench-write'
  if (/push|send-pack/.test(text)) return 'force-push'
  // git 의 인자에 값을 모르는 펼침이 있으면 무엇을 하는 git 인지 모른다 (set -- · read 로 정한 값). 가장 흔한 막는 일의 이름으로 막는다
  if (/reset/.test(text) || /\bgit\b[^;&|\n]*[$`]/.test(cmd)) return 'reset-hard'
  if (/branch|-ref\b/.test(text)) return 'delete-main'
  return !line?.rmOk && /\brm\b|-delete\b/.test(text) ? 'rm-outside-temp' : undefined
}
function neverAny(cmd0: string, depth: number): NeverBypass | undefined {
  // 히어독으로도, 다른 셸로도 읽어 본다 (본문의 따옴표가 뒤 명령을 가리는 꼴, chat-readings.ts). 원래 글에서 걸리면 그것으로
  const { cmd, docs, old, zsh, bash, ksh, unread, bodies, quotes } = readings(cmd0, depth)
  // 줄의 따옴표를 셸마다 끝까지 읽은 것 (명세 128)
  const q = line!.plain ? undefined : quotes()
  const hit = plainly(!!q && !q.same, () => {
    for (const alt of [cmd, ...docs, ...new Set([...old, ...zsh, ...bash, ...ksh, ...bodies()])]) {
      const other = neverCore(alt, depth)
      if (other) return other
    }
    return undefined
  })
  if (hit) return hit
  // 낱말만으로 막을 때는 셸로 돌 길이 없는 파일의 본문을 뺀다: 코드의 items.push( 를 강제 푸시로 보지 않게. 본문도 위에서 명령으로는 읽었다
  const byWords = () => neverUnread(depth ? cmd : withoutFileBodies(cmd))
  // (다 읽지 못한 줄은 막는 일의 낱말만으로 막는다: 남은 글을 하나씩 판정하기 전에 본다)
  const lost = q?.unread && !treeWatching() ? byWords() : undefined
  if (lost) return lost
  if (q) for (const alt of q.texts) {
    const other = neverCore(alt, depth)
    if (other) return other
  }
  if (q) for (const part of [...q.inner, ...q.bodies]) {
    const other = neverBypass(part, depth + 1)
    if (other) return other
  }
  if (unread || q?.unread) { if (treeWatching()) noteLost(); return byWords() }
  // 셸마다 다르게 읽을 수 있는 자리 뒤: 빈칸마다 명령으로도 본다. 막는 일의 낱말이 없는 글은 볼 것이 없다
  const maybe = q?.gaps.length ? neverUnread(cmd) : undefined
  const left = maybe && q!.gapsLeft ? byWords() : undefined
  if (left) return left
  if (maybe) for (const gap of q!.gaps) {
    const other = plainly(true, () => neverCore(gap, depth))
    if (other) return other
  }
  return undefined
}

function neverCore(cmd0: string, depth: number): NeverBypass | undefined {
  if (depth > 40) return undefined
  // 셸이 읽는 대로 고쳐 쓴 글로 본다: 줄 잇기, git push $'--force', 주석 · $'…' 안의 따옴표로 뒤 명령 숨기기
  const cmd = prepare(cmd0)
  // 겹친 $( $( … ) )도 안쪽부터 본다
  // zsh의 ${(e)…} 도 안의 글을 돌리고, 프로세스 치환 <( … ) · >( … ) · =( … ) 도 그렇다 (명세 127)
  for (const part of [...substitutions(cmd, { proc: true }).inner, ...evalFlags(cmd)]) {
    const r = neverBypass(part, depth + 1)
    if (r) return r
  }
  const vars = new Map<string, string[]>()
  let budget = VARIANTS_MAX
  // 묶음 안에서 정한 값 (noteGroupVars): 따로 적고 따로 센다. 위의 표와 그 한도에는 손대지 않는다
  const groupVars = new Map<string, string[]>()
  let groupBudget = GROUP_BUDGET
  for (const seg of segments(cmd)) {
    const r = redirects(seg)
    // 파일로 돌려보내기: 받는 곳이 workbench/ 안이면
    // (받는 곳도 적힌 그대로와 펼친 것을 둘 다 본다)
    if ([...r.out, ...expandWords(r.out)].some(wbReal)) return 'workbench-write'
    const all = words(r.rest)
    // 글자 그대로 적은 값의 변수는 그 값을 넣어서도 본다: f=--force; git push origin main $f
    const tried = variants(seg, vars, Math.min(256, budget)).texts
    budget = Math.max(0, budget - tried.length)
    for (const v of tried) {
      const hit = neverBypass(v, depth + 1)
      if (hit) return hit
    }
    noteVars(all, vars)
    if (groupBudget > 0) {
      const again = variants(seg, groupVars, Math.min(GROUP_TRIES, groupBudget)).texts.filter((v) => !tried.includes(v))
      groupBudget -= again.length
      for (const v of again) {
        const hit = neverBypass(v, depth + 1)
        if (hit) return hit
      }
    }
    noteGroupVars(all, groupVars)
    // `{ true } always { git push --force }` · `() { … }`: ; 없이 닫힌 묶음으로도 나눠 보고, 나누지 않고도 본다(인자로 쓴 { 는 낱말이다)
    for (const group of [all, ...splitGroups(all)]) {
      const hit = segment(group, depth)
      if (hit) return hit
    }
  }
  return undefined
}

/** 버려지는 곳 · 표준 출력 */
const SINK = /^(\/dev\/(null|stdout|stderr|tty)|&\d)$/
const keep = (p: string) => SINK.test(p) || inTemp(p)

/**
 * 임시 폴더 밖의 파일을 쓰는 명령인가 (11/24: 중앙 대화가 우회 허락으로 앱 코드를 직접 쓰려 했다. 중앙의 폴더는 실사용 앱이라
 * 파일 쓰기는 허락으로도 풀지 않고 하위 대화에 맡긴다). 돌려보내기(> · >> · heredoc을 받는 파일) · 쓰는 프로그램 · sed -i · 쓰는 코드를 본다
 */
export function writesFiles(cmd0: string, depth = 0): boolean {
  return outermost(cmd0, () => once(line!.writes, cmd0, depth, () => {
    const { cmd, docs, old, zsh, bash, ksh, unread, quotes } = readings(cmd0, depth)
    const q = line!.plain ? undefined : quotes()
    if (unread || plainly(!!q && !q.same, () => [cmd, ...docs, ...new Set([...old, ...zsh, ...bash, ...ksh])].some((alt) => writesCore(alt, depth)))) return true
    // (히어독 본문은 명령이 아니다: writesCore 와 같다)
    return !!q && (q.unread || q.texts.some((alt) => writesCore(alt, depth)) || q.inner.some((part) => writesFiles(part, depth + 1)) || q.gapsLeft || plainly(true, () => q.gaps.some((gap) => writesCore(gap, depth))))
  }))
}

function writesCore(cmd0: string, depth: number): boolean {
  if (depth > 40) return false
  // heredoc 본문(코드 속 => 등)은 명령이 아니다
  const cmd = prepare(cmd0).replace(/(<<-?\s*['"]?(\w+)['"]?[^\n]*)\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, '$1')
  for (const part of substitutions(cmd, { proc: true }).inner) if (writesFiles(part, depth + 1)) return true
  for (const seg of segments(cmd)) {
    const r = redirects(seg)
    // > · >> · &> · &>> 가 받는 파일 (11/25: &> 파일을 보지 못했다)
    if ([...r.out, ...expandWords(r.out)].some((x) => !keep(x))) return true
    const all = words(r.rest)
    if ([all, ...splitGroups(all)].some((group) => writesWords(group, depth))) return true
  }
  return false
}

const writesWords = (w0: string[], depth: number): boolean =>
  once(line!.writeWords, JSON.stringify(w0), depth, () => alternatives(unwrap(w0), depth === 0).some((w) => writesExpanded(w, depth)))

function writesExpanded(w: string[], depth: number): boolean {
  if (depth > 40) return false
  if (!w.length) return false
  const prog = w[0]!.split('/').pop()!
  const a = w.slice(1)
  if (SHELL.test(prog) || prog === 'eval') return wrapped(prog, a).some((inner) => typeof inner === 'string' && [inner, ...reclosed(inner)].some((text) => writesFiles(text, depth + 1)))
  if (prog === 'find' || prog === 'xargs' || ((prog === 'fd' || prog === 'fdfind') && a.some((x) => FD_EXEC.test(x)))) {
    const roots = prog === 'find' ? findRoots(a) : []
    if (prog === 'find' && a.some((x) => /^-(fprint|fprint0|fprintf|fls)$/.test(x))) return true
    if (prog === 'find' && a.includes('-delete') && !(roots.length && roots.every(keep))) return true
    // xargs 는 받은 낱말을 뒤에 붙인다: 어디인지 모르는 자리로 본다
    return wrapped(prog, a).some((inner) => typeof inner !== 'string' && writesWords(prog === 'find' ? inFind(inner, roots) : inner.includes('{}') ? inner : [...inner, '{}'], depth + 1))
  }
  const writes = own(WRITERS, prog)
  if (writes && writes(a.filter((x) => !x.startsWith('-'))).some((x) => !keep(x))) return true
  // 임시 폴더 안에 밖을 가리키는 링크를 만들면 그 뒤의 「임시 폴더」 쓰기 · 지우기가 밖을 건드린다 (12/1): 가리키는 곳도 임시 폴더 안이어야 한다
  if (prog === 'ln' && positional(a).some((x) => !keep(x))) return true
  if (/^(sed|gsed|perl)$/.test(prog) && a.some((x) => /^(-i|--in-place|-\w*i)/.test(x))) return true
  if (AWK.test(prog) && a.some((x) => AWK_WRITES.test(x))) return true
  return INLINE.test(prog) && a.some((x) => WRITE_CODE.test(x))
}
