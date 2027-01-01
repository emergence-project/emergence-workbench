/**
 * 에이전트 대화의 권한을 명령 대신 하는 일로 (10/28 사용자 결정, 시안 4절 "읽기 · 편집 · 실행 · 외부"):
 * 명령 한 줄이 무엇을 하는지 판정하고(commandKind), 권한 이름마다의 「자동 허용」 기본값(presetAuto)을 둔다.
 * 서버의 허락 판정(agentChats.ts judge)과 화면의 토글(AgentChats.tsx)이 함께 쓴다.
 */
import { sureEnd } from './chat-sure.js'
import { alternatives, certainHeredoc, evalFlags, expandBraces, expandWords, grepOpens, hasBraces, longOpt, qualifierRuns, qualifiers, reallyTemp, redirects, segments, splitGroups, substitutions, unmask, words } from './chat-shell.js'
import { GAP_PROGRAM, readings, reclosed, variants } from './chat-readings.js'
import { ghReadRemoved } from './chat-gh.js'
import { askInside, once, perLine, xargsLift } from './chat-once.js'
import { fileCompiles, uniqNames } from './chat-readonly.js'
import { lessRuns } from './chat-less.js'
import { sedScripts, sedWrites } from './chat-sed.js'
import { GIT_VALUE, hashesOnly, markQuotedSubst, VAR_PROGS, VarWatch, XARGS_WORD } from './chat-vars.js'
import { codeSpawns, codeTouchesOutside } from './chat-pycode.js'
import { heredocBodiesRemoved, ownCleanupRemoved } from './chat-cleanup.js'
import { gitOutside, looksLikePath, normalize, pathPart, pathWord, pathWords } from './chat-place.js'
import { leading } from './chat-lead.js'
import { heft, tempOnly, WEIGHT } from './chat-weight.js'
import { xargsCommands, xargsInner } from './chat-xargs.js'

// 셸 글 읽기는 chat-shell.ts로 옮겼다: 여기서 가져다 쓰던 곳을 위해 그대로 내보낸다
export { bare, joinLines, prepare, redirects, segments, substitutions, unmask, words } from './chat-shell.js'
// 앞말 떼기 · xargs 읽기는 chat-lead.ts · chat-xargs.ts 로 나눴다 (파일 크기 한도)
export { leading, packageRun } from './chat-lead.js'
export { xargsInner } from './chat-xargs.js'
export { variants } from './chat-readings.js'

export type ChatKind = 'read' | 'edit' | 'delete' | 'run' | 'web' | 'outside'
export interface ChatAutoValues { read: boolean; run: boolean; web: boolean }

type Mode = 'ask' | 'plan' | 'edit' | 'auto'
/** 권한 이름(읽기 전용 · 수동 · 계획 · 편집 자동 수락 · 자동)의 토글 기본값. 편집은 모드가 정한다. 자동은 셋 다 켠다 (11/23) */
export function presetAuto(write: 'read' | 'notes', mode: Mode): ChatAutoValues {
  if (write !== 'read' && mode === 'auto') return { read: true, run: true, web: true }
  if (write === 'read' || mode !== 'ask') return { read: true, run: false, web: false }
  return { read: false, run: false, web: false }
}

/** 이 대화의 토글 값: 기본값 위에 하나씩 바꾼 것 */
export function autoOf(c: { write: 'read' | 'notes'; mode: Mode; auto?: Partial<ChatAutoValues> }): ChatAutoValues {
  return { ...presetAuto(c.write, c.mode), ...c.auto }
}

/** 하나씩 바꿔서 권한 이름의 기본값과 다른지 (화면의 「직접 정함」) */
export function autoCustom(c: { write: 'read' | 'notes'; mode: Mode; auto?: Partial<ChatAutoValues> }): boolean {
  const p = presetAuto(c.write, c.mode)
  const a = autoOf(c)
  return a.read !== p.read || a.run !== p.run || a.web !== p.web
}

export const READS = new Set([
  'ls', 'cat', 'head', 'tail', 'less', 'more', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'find', 'fd', 'wc', 'sort', 'uniq', 'cut', 'tr', 'nl', 'echo', 'printf',
  'pwd', 'which', 'type', 'file', 'stat', 'du', 'df', 'diff', 'cmp', 'tree', 'jq', 'yq', 'basename', 'dirname', 'realpath', 'readlink', 'date', 'true', 'false',
  'cd', 'column', 'comm', 'md5', 'md5sum', 'shasum', 'sha256sum', 'xxd', 'hexdump', 'od', 'strings', 'env', 'printenv', 'whoami', 'uname', 'test', '[',
  'pdftotext', 'pdfinfo', 'sed', 'awk', 'read',
])
export const EDITS = new Set(['mv', 'cp', 'mkdir', 'touch', 'tee', 'ln', 'patch', 'chmod'])
export const DELETES = new Set(['rm', 'rmdir', 'unlink', 'shred', 'trash'])
export const OUTSIDE = new Set(['curl', 'wget', 'ssh', 'scp', 'rsync', 'sftp', 'ftp', 'nc', 'telnet', 'sudo', 'su', 'brew', 'apt', 'apt-get', 'port', 'gh', 'open', 'osascript', 'launchctl', 'kill', 'killall', 'pkill', 'crontab', 'docker'])
export const GIT_READ = new Set(['log', 'diff', 'show', 'status', 'blame', 'branch', 'ls-files', 'rev-parse', 'grep', 'describe', 'shortlog', 'tag', 'remote', 'config', 'cat-file', 'ls-tree', 'reflog', 'merge-base', 'name-rev', 'whatchanged'])
export const GIT_EDIT = new Set(['add', 'commit', 'mv', 'switch', 'merge', 'cherry-pick', 'revert', 'fetch', 'pull', 'rebase', 'apply', 'am', 'init'])
export const GIT_DELETE = new Set(['rm', 'clean', 'reset', 'restore', 'checkout', 'stash'])
export const GIT_OUTSIDE = new Set(['push', 'clone', 'submodule', 'worktree'])
/** 내려받아 까는 명령 (꾸러미 관리자의 하위 명령) */
const INSTALL = /^(install|i|add|remove|uninstall|update|upgrade|publish|link|global)$/


/**
 * 명령이 하는 일. inside(path, raw)는 그 절대 경로가 프로젝트나 등록한 폴더 안인지 (cwd는 프로젝트 폴더, raw = .. 를 풀기 전의 글).
 * 폴더 밖 경로를 건드리면 외부, 모르는 프로그램은 실행으로 본다. slashes: / 가 든 낱말도 본다 (서버가 실제 파일로, 11/27)
 */
/**
 * keepEdit: 편집을 막고 실행 · 외부는 묻는 대화(읽기 전용 · 계획 승인 전)에서만 쓴다. 전의 읽기로 「편집」 · 「삭제」인 줄을 새 읽기로 찾은 실행 · 외부로 바꾸지 않는다: 바꾸면 막던 것이 풀린다 (명세 127)
 * old · foreign · plain 은 이 파일 안에서만 쓴다. old = 명세 126까지의 읽기만, foreign = zsh가 아닌 셸이 읽을 수 있는 글(bash -c 의 안쪽 …), plain = 따옴표를 끝까지 읽은 것(Quotes) 없이
 */
/** varLift = false: 값을 모르는 변수가 든 줄을 「외부」로 올리지 않는다 (서버가 「외부」가 그 변수 때문인지 가릴 때만 쓴다, 할 일 82) */
export type Where = { cwd: string; inside(abs: string, raw?: string): boolean; home?: string; slashes?: boolean; exists?(abs: string): boolean; varLift?: boolean; keepEdit?: boolean; old?: boolean; foreign?: boolean; plain?: boolean; /** holdsEdit만 쓴다: 편집을 앞에 세고, 이 자리(임시 폴더)에 쓰는 것은 편집으로 세지 않는다 */ editFirst?: (path: string) => boolean }

/** 치환이 겹친 깊이의 한도: 넘으면 따라가지 않고 가장 무겁게 본다 */
const DEPTH_MAX = 40
/** 한 줄에서 변수에 값을 넣어 다시 판정하는 횟수의 한도 */
export const VARIANTS_MAX = 600

/**
 * 확실한 히어독의 본문이 셸 명령으로 돌 수 없는가. cat: 받는 줄에 | 가 없을 때(있으면 본문이 다른 프로그램으로 간다).
 * python: 다른 프로그램을 돌리는 코드(os.system · subprocess · exec …)가 없고, 출력을 받는 프로그램이 읽기만 할 때
 * (python3 - <<E | sh 는 문자열 속 글이 실제로 돈다, 11/26)
 */
const bodyIsNotShell = (hd: NonNullable<ReturnType<typeof certainHeredoc>>) => (hd.prog === 'cat' ? !hd.piped : hd.reader && !codeSpawns(hd.body))

/**
 * 값을 모르는 변수 때문에만 「외부」인 줄인가 (할 일 82): 변수로 올리면 「외부」이고 올리지 않으면 「외부」가 아니다.
 * 서버가 이런 「외부」 카드도 변수 말고 다른 까닭으로 못 읽었는지 보려고 쓴다 (git -C $(…) -c a=b log · git --exec-path=… log $(…))
 */
export function varOnlyOutside(cmd: string, o: Where): boolean {
  return commandKind(cmd, o) === 'outside' && commandKind(cmd, { ...o, varLift: false }) !== 'outside'
}
const OTHER_SHELL = /(^|[\s/;|&(])(ba|da|k)?sh(?=[\s;|&)<>]|$)/
export function commandKind(cmd0: string, o: Where, depth = 0): ChatKind {
  if (depth === 0) return perLine((forget) => {
    // 전의 읽기로 본 답이 바닥이다: 새 읽기는 더 무거운 것을 찾을 때만 쓴다 (한 읽기의 「편집」이 다른 읽기의 「외부」를 막는 차례 때문에 가벼워지지 않게)
    const floor = kindAny(cmd0, { ...o, old: true }, 0)
    // 새 읽기가 다르게 읽을 글자가 하나도 없으면 다시 보지 않는다
    if ((o.keepEdit && (floor === 'edit' || floor === 'delete')) || (!/[<>!(`]|\$['{]/.test(cmd0) && sureEnd(cmd0) >= cmd0.length)) return floor
    forget()
    const kind = kindAny(cmd0, o, 0)
    return heft(o)[kind] > heft(o)[floor] ? kind : floor
  })
  return once(`${depth}:${o.foreign ? 'x' : ''}${o.plain ? 'p' : ''}:${cmd0}`, () => kindAny(cmd0, o, depth))
}
function kindAny(cmd0: string, o: Where, depth: number): ChatKind {
  // 확실한 히어독(certainHeredoc)을 cat 이나 python 이 받으면 본문은 셸 명령이 아니다 (11/26 "heredoc 본문 오탐"): 본문을 빼고 판정한다.
  // cat 은 본문을 자료로 받는다(받는 줄에 | 가 있으면 본문이 다른 프로그램으로 가므로 빼지 않는다). python 은 코드로 받는다: 셸 글로 읽지 않고
  // 폴더 밖을 가리키는 글만 본다(codeTouchesOutside). 그 밖의 프로그램(sh · bash · tee · 묶음 …)과 확실하지 않은 꼴은 전처럼 본문도 읽는다.
  // 쓴 파일을 뒤에서 돌리는 것(cat > x.sh <<E … ; sh x.sh)은 쓰기 도구로 쓰고 돌리는 것과 같다: 파일의 내용은 여기서 보지 않는다
  // 방금 쓴 임시 파일을 치우는 한 꼴의 줄에서만 그 rm 을 빼고 본다 (12/1, chat-cleanup.ts). exists(실제 파일)는 서버가, 고칠 수 있는 대화에만 준다
  let cmd = (depth === 0 && o.exists ? ownCleanupRemoved(cmd0, { cwd: o.cwd, exists: o.exists }) : null) ?? cmd0
  let code: ChatKind = 'read'
  const W = heft(o)
  for (let n = 0; depth === 0 && n < 20; n++) {
    const hd = certainHeredoc(cmd)
    if (!hd || !bodyIsNotShell(hd)) break
    if (hd.prog === 'python' && codeTouchesOutside(hd.body, o, (p) => touchesOutside(p, o))) code = 'outside'
    cmd = hd.rest ? `${hd.head}\n${hd.rest}` : hd.head
  }
  // 확실한 gh 읽기 명령(ghReadRemoved)은 「외부」가 아니라 「웹 보기」다 (11/26): 그 명령만 빼고 나머지를 전처럼 판정한다
  let ghRead = false
  for (let n = 0; depth === 0 && n < 8; n++) {
    const without = ghReadRemoved(cmd)
    if (without === null) break
    cmd = without
    ghRead = true
  }
  // 값을 모르는 변수 (VarWatch): 맨 바깥 글에서만 본다. 값을 넣어 다시 읽는 글(variants)에서는 아직 넣지 않은 변수가 모르는 변수로 보인다
  const watch = depth === 0 ? new VarWatch() : undefined
  const liftBefore = xargsLift.seen
  if (depth === 0) xargsLift.seen = false
  const more = readings(cmd, depth)
  // 맨 바깥 줄과 그 안의 치환은 에이전트의 셸(zsh)이 읽는다. 다른 셸이 읽는 글은 그 셸을 부른 글(wordsKind)과 그 셸이 받는 히어독이다
  const foreign = !!o.foreign || (cmd.includes('<<') && OTHER_SHELL.test(cmd))
  // 줄의 따옴표를 셸마다 끝까지 읽은 것 (명세 128): 맨 바깥 줄은 zsh가 읽을 수 있는 것만 본다
  const q = o.old || o.plain ? undefined : more.quotes(!foreign)
  const plain = q && !q.same ? { ...o, plain: true } : o
  let kind = kindCore(more.cmd, plain, depth, watch)
  const unknownVar = !!watch?.hit
  if (W[code] > W[kind]) kind = code
  // 히어독으로도 읽어 보고 무거운 쪽을 쓴다 (본문의 따옴표가 뒤 명령을 가리는 꼴, 본문에서 펼쳐지는 $( … ))
  // (겹친 깊이마다 여러 번 읽으면 일이 곱절로 불어나므로 바깥 몇 겹에서만. 안쪽의 히어독은 바깥에서 읽을 때 함께 읽힌다)
  for (const alt of more.docs) {
    const other = kindCore(alt, plain, depth)
    if (W[other] > W[kind]) kind = other
  }
  const first = kind
  // 다르게도 읽어 본다 (chat-readings.ts, 명세 126 · 127 = .agents/specs/archive/126-shell-reading.md · .agents/specs/archive/127-shell-reading-rest.md). lift 가 아니면 「편집」 · 「삭제」를 실행 · 외부로 올리지 않는다. 「삭제」는 늘 그렇다: 늘 묻는 일이고, 삭제 카드의 이름을 지킨다
  const consider = (alts: string[], lift: boolean) => {
    for (const alt of alts) {
      const other = kindCore(alt, plain, depth)
      if (W[other] > W[kind] && (other === 'delete' || (kind !== 'delete' && (kind !== 'edit' || lift)))) kind = other
    }
  }
  if (o.old) consider(more.old, false)
  else {
    // 맨 바깥 줄에서 bash로 읽은 글은 「편집」을 올리지 않고, dash · ksh로 읽은 글은 보지 않는다
    // (`>! a.txt ls` · `ls &>/dev/null -la` 가 괜히 묻지 않게)
    consider(more.zsh, true)
    consider(more.bash, foreign)
    if (foreign) consider(more.ksh, true)
    if (more.unread && kind !== 'delete') kind = 'outside'
    if (q) {
      // (다 읽지 못한 줄의 답은 정해져 있다: 하나씩 판정하지 않는다)
      const lost = q.unread || q.gapsLeft
      const found: ChatKind[] = lost ? [] : [...q.gaps.map((x) => { const k = kindCore(x, { ...o, plain: true }, depth); return k === 'run' && !q.heads.has(x) && !GAP_PROGRAM.test(x) ? 'read' : k }), ...q.texts.map((x) => kindCore(x, o, depth)), ...[...q.inner, ...q.bodies].map((x) => commandKind(x, foreign ? { ...o, foreign } : o, depth + 1))]
      // 편집을 막는 대화(keepEdit): 읽기로만 보이던 줄에서 편집 · 삭제를 찾았거나 다 읽지 못했으면, 함께 찾은 「실행」 · 「외부」가 그것을 묻는 일로 풀지 않는다
      if (o.keepEdit && kind !== 'delete' && (kind === 'edit' || (first === 'read' && (lost || found.some((k) => k === 'edit' || k === 'delete'))))) kind = found.includes('delete') ? 'delete' : 'edit'
      else {
        for (const other of found) if (W[other] > W[kind] && (kind !== 'delete' || other === 'delete')) kind = other
        if (lost && kind !== 'delete') kind = 'outside'
      }
    }
  }
  // 나머지가 읽기뿐일 때만 「웹 보기」다. 다른 일(실행 · 편집 · 삭제)이 이어진 줄은 전처럼 「외부」로 둔다:
  // 한 줄의 판정은 하나라, 「웹 보기」로 올리면 웹 보기만 켠 대화에서 그 실행 · 편집까지 묻지 않고 지나간다 (gh pr view 1; sh f)
  // 값을 모르는 변수: 모든 읽기를 합친 판정이 읽기 · 실행 · 웹 보기일 때만 「외부」로 올려 한 번 묻는다. 편집 · 삭제인 줄은 그대로 둔다
  // (읽기 전용 대화는 편집 · 삭제를 막고 외부는 묻는다: 올리면 막던 것이 묻는 것으로 풀린다. 읽기마다 올리면 다른 읽기의 삭제를 가린다, 11/26 검토)
  if (unknownVar && o.varLift !== false && (kind === 'read' || kind === 'run' || kind === 'web')) kind = 'outside'
  if (depth === 0) {
    if (xargsLift.seen && kind === 'read') kind = 'run'
    xargsLift.seen = liftBefore
  }
  if (ghRead) return kind === 'read' ? 'web' : 'outside'
  return kind
}

function kindCore(cmd: string, o: Where, depth: number, watch?: VarWatch): ChatKind {
  if (depth > DEPTH_MAX) return 'outside'
  let worst: ChatKind = 'read'
  const W = heft(o)
  const bump = (k: ChatKind) => { if (W[k] > W[worst]) worst = k }
  // $( … ) · ` … ` 안의 명령도 본다 (겹친 것은 안쪽부터). 다 풀지 못하면 무엇을 돌리는지 모르니 실행으로
  const sub = substitutions(cmd, { proc: true })
  for (const part of sub.inner) bump(commandKind(part, o, depth + 1))
  if (sub.left) bump('run')
  const vars = new Map<string, string[]>()
  // 묶음 안에서 정한 값 (noteGroupVars): 따로 적고 따로 센다
  const groupVars = new Map<string, string[]>()
  let groupBudget = GROUP_BUDGET
  // 변수에 값을 넣어 보는 횟수의 한도 (줄 전체에서): 값이 수백 개인 변수를 수백 번 쓰면 그 곱만큼 다시 판정하게 된다
  let budget = VARIANTS_MAX
  for (const seg of segments(sub.flat)) {
    const r = redirects(seg)
    // 쓰기 돌려보내기: > 파일 · 2> 파일 · &> 파일 (2>&1 · >/dev/null은 빼고)
    for (const target of r.out) if (target !== '/dev/null' && !o.editFirst?.(unmask(target))) bump(touchesOutside(target, o) ? 'outside' : 'edit')
    // 읽어 들이는 돌려보내기도 폴더 밖이면 외부 (cat < /etc/passwd)
    for (const target of r.in) if (touchesOutside(target, o)) bump('outside')
    for (const q of qualifiers(seg)) {
      const runs = qualifierRuns(q)
      if (runs.calls || runs.code.length) bump('run')
      for (const code of runs.code) bump(commandKind(code, o, depth + 1))
    }
    const all = words(r.rest)
    // 글자 그대로 적은 값의 변수는 그 값을 넣어서도 본다: for x in -delete; do find . $x; done
    const tried = variants(unmask(seg), vars, Math.min(256, budget))
    // 다 넣어 보지 못했으면(짝이 너무 많다 · 한도를 다 썼다) 무엇이 될지 모르니 실행으로
    if (tried.partial) bump('run')
    for (const v of tried.texts) bump(commandKind(v, o, depth + 1))
    budget = Math.max(0, budget - tried.texts.length)
    // 값을 모르는 변수가 find · git · sed · fd 의 인자 맨 앞에 오는지 적어 둔다 (11/26). 묶음으로 나눈 명령도 본다
    // 큰따옴표 친 치환은 SUBST 뒤에 QMARK 를 붙여 본다 (git 의 값 자리 예외는 쪼개지지 않는 치환에만, 명세 57)
    const allQ = words(markQuotedSubst(r.rest))
    watch?.see(all, [allQ, ...splitGroups(allQ)].map((g) => leading(g).rest), unmask, (n) => vars.get(n) ?? groupVars.get(n), hashesOnly(sub.inner))
    noteVars(all, vars)
    // 묶음 안에서 정한 값으로도 넣어 본다. 위에서 이미 본 글은 다시 보지 않는다
    if (groupBudget > 0) {
      const again = variants(unmask(seg), groupVars, Math.min(GROUP_TRIES, groupBudget)).texts.filter((v) => !tried.texts.includes(v))
      for (const v of again) bump(commandKind(v, o, depth + 1))
      groupBudget -= again.length
    }
    noteGroupVars(all, groupVars)
    // for x in /etc/*: 도는 낱말이 폴더 밖이면 그 변수를 읽는 것도 밖이다
    if (all[0] === 'for' && all[2] === 'in') for (const x of expandWords(all.slice(3))) { const v = pathPart(x); if (pathWord(v, o.slashes) && touchesOutside(v, o)) bump('outside') }
    // zsh의 ${(e)…}: 값을 한 번 더 펼친다 (안의 $( … )가 돈다)
    for (const text of evalFlags(seg)) { bump('run'); bump(commandKind(text, o, depth + 1)) }
    // 묶음으로도 나눠 보고(`{ true } always { rm x }`), 나누지 않고도 본다(인자로 쓴 { 는 낱말이다: rm a { b)
    bump(wordsKind(all, o, 0, depth))
    for (const group of splitGroups(all)) bump(wordsKind(group, o, 0, depth))
  }
  return worst
}

/** 낱말로 나눈 명령 하나가 하는 일: 앞말을 떼고, 감싸 돌리는 안의 명령(sh -c · find -exec · xargs · env …)도 끝까지 따라간다 */
/**
 * xargs 가 find · fd · git · sed · env · xargs 나 붙는 낱말로 파일을 쓰는 프로그램(sort · tree · uniq …, xargsWrites)에 값을 모르는 낱말을 붙였는가 (명세 57 ③). 줄 전체의 판정이 「읽기」일 때만 「실행」으로 올린다:
 * 계획 승인 전 격리 대화는 읽기만 허락한다. 편집 · 삭제가 든 줄은 그대로 둔다 (올리면 막던 편집이 묻는 것으로 풀린다, 다섯째 검토)
 */
function wordsKind(all: string[], o: Where, depth: number, outer: number, pkg = true): ChatKind {
  return once(`words:${depth}:${outer}:${pkg ? 'k' : ''}${o.foreign ? 'x' : ''}${o.plain ? 'p' : ''}:${JSON.stringify(all)}`, () => wordsKindOnce(all, o, depth, outer, pkg), o)
}
function wordsKindOnce(all: string[], o: Where, depth: number, outer: number, pkg: boolean): ChatKind {
  let worst: ChatKind = 'read'
  const W = heft(o)
  const bump = (k: ChatKind) => { if (W[k] > W[worst]) worst = k }
  const lead = leading(all, pkg)
  // 꾸러미 도구(lead.wrap)는 안쪽이 읽기여도 도구가 무엇인가를 내려받거나 돌린다: 전처럼 「실행」보다 가볍게 보지 않는다 (명세 57)
  if (lead.env || lead.wrap) bump('run')
  // 꾸러미 도구를 떼기 전의 읽기(명세 57 전)로도 보고 무거운 쪽을 쓴다: 도구의 경로 옵션(yarn --cwd /other · pnpm -C ..) · 프로그램 자리의 경로(uv run ../x.py) ·
  // 겹친 도구 · -c 뒤 낱말까지 전과 같이 본다 (재검토 둘째 · 셋째). 떼어 읽으면 안쪽의 삭제 · 외부를 더 본다
  if (lead.wrap) bump(wordsKind(all, o, depth, outer, false))
  const w = lead.rest
  if (!w.length) return worst
  // 프로그램과 인자는 진짜 글로 본다 (가린 글자를 되돌려서). 경로만 가린 채로: 작은따옴표 안의 $HOME 은 글자다
  // 셸이 펼쳐 만들 수 있는 낱말(중괄호 · 기본값 · 빈 변수)로도 보고, 적힌 그대로도 본다: find . -{delete,print} · cat {/etc/passwd,}
  for (const ew of alternatives(w, depth === 0 && outer === 0)) {
    // 프로그램과 인자는 진짜 글로 본다 (가린 글자를 되돌려서). 경로만 가린 채로: 작은따옴표 안의 $HOME 은 글자다
    const plain = ew.map(unmask)
    const prog = (plain[0] ?? '').split('/').pop()!
    const args = plain.slice(1)
    if (!(o.editFirst && tempOnly(prog, args, o.editFirst))) bump(kindOf(prog, args, W))
    // 다른 명령을 감싸 돌리는 것은 안의 명령도 본다: 실행을 자동 허용해도 삭제 · 외부는 묻게 (bash -c "rm -rf x" · find -exec rm · eval).
    // 낱말로 받은 안의 명령도 같은 길로: find -exec sh -c 'rm …' · xargs env rm · find -exec nice rm (11/25 검토)
    const inner = wrapped(prog, args)
    // xargs 가 find · fd · git · sed · env · xargs 에 낱말을 붙이면 무엇을 할지 모른다: 읽기로 두지 않는다 (명세 57 ③, 계획 승인 전 격리 대화는 읽기만 허락한다. 셋째 검토)
    if (prog === 'xargs' && [xargsInner(args), xargsInner(args, true)].some((xi) => xi.some((x) => x.includes(XARGS_WORD)))) xargsLift.seen = true
    if (depth > 5 && inner.length) bump('run')
    // 떼지 않은 읽기(pkg = false)는 이 겹만 본다: 안쪽 명령은 뗀 읽기가 이미 두 읽기로 본다 (겹마다 둘로 갈라지면 시간이 곱절씩 는다, 넷째 검토)
    else if (pkg) for (const x of inner) {
      if (typeof x !== 'string') { bump(wordsKind(x, o, depth + 1, outer)); continue }
      const inside = o.old || o.foreign || !/^(ba|da|k)?sh$/.test(prog) ? o : { ...o, foreign: true }
      for (const text of o.old ? [x] : [x, ...reclosed(x)]) bump(commandKind(text, inside, outer + 1))
    }
    // 폴더 밖 경로 (읽기라도 폴더 밖이면 외부)
    for (const v of pathWords(ew.slice(1), o.slashes)) if (touchesOutside(v, o)) bump('outside')
    // 따옴표 친 빈칸이 든 중괄호도 펼쳐 본다 (11/26): cat {/etc/passwd,"a b"} 는 따옴표를 벗기면 빈칸이 든 낱말이라 펼치지 않았다
    // (코드를 받는 프로그램의 낱말은 빼고: awk '{print $1,/x/}' 의 /x/ 는 경로가 아니다. 많이 펼쳐진다고 밖으로 보지는 않는다: 따옴표 친 JSON이 흔하다)
    if (!CODE_ARG.test(prog)) for (const a of ew.slice(1)) if (a.includes('{') && /[\s"]/.test(a)) {
      for (const piece of expandBraces([a], true)) { const v = pathPart(piece); if (piece !== a && looksLikePath(v) && touchesOutside(v, o)) bump('outside') }
    }
    if (prog === 'cd' && ew[1] && touchesOutside(ew[1], o)) bump('outside')
  }
  return worst
}

/** 값을 넣어 볼 만한 낱말: 글자 그대로이고(변수 · 치환 · 무늬가 없고) 다시 읽어도 뜻이 바뀌지 않는 글자만 */
const LITERAL = /^[\w./:,@%+=-]+( [\w./:,@%+=-]+)*$/
/** for x in a b · x=a 를 적어 둔다. 값이 글자 그대로가 아니면 그 이름은 모르는 것으로 */
export function noteVars(all: string[], vars: Map<string, string[]>): void {
  const w = /^(do|then|else|\{)$/.test(all[0] ?? '') ? all.slice(1) : all
  if (w[0] === 'for' && /^[A-Za-z_]\w*$/.test(w[1] ?? '') && w[2] === 'in') {
    const vals = w.slice(3)
    if (vals.length && vals.every((x) => LITERAL.test(x))) vars.set(w[1]!, vals); else vars.delete(w[1]!)
    return
  }
  if (!w.length || !w.every((x) => /^[A-Za-z_]\w*=/.test(x))) return
  for (const x of w) {
    const name = x.slice(0, x.indexOf('=')), value = x.slice(x.indexOf('=') + 1)
    if (LITERAL.test(value)) vars.set(name, [value]); else vars.delete(name)
  }
}
/** 묶음 안의 값으로 넣어 볼 때의 한도 (조각마다 · 줄 전체) */
export const GROUP_TRIES = 16
export const GROUP_BUDGET = 64
const GROUP_HEAD = /^(do|then|else|elif|if|while|until|always|\{|\(|\(\)|!)$/
/**
 * 묶음 안에서 정한 값도 적는다 (11/26): `(f=--force; git push origin main $f)` · `( for x in -delete; do find . $x; done )` · `() { x=-delete; find . $x }`.
 * noteVars의 표와는 따로 둔다: 여기 것은 더하기만 하고(지우지 않는다) 따로 넣어 보므로, 원래 판정과 그 한도에는 손대지 않는다
 * (묶음 안의 값은 밖에서 쓰이지 않을 수도 있다. 그럴 수도 있는 값으로 한 번 더 볼 뿐이다)
 */
export function noteGroupVars(all: string[], vars: Map<string, string[]>): void {
  // 묶음 밖에서 정한 것(noteVars가 읽는 꼴)은 noteVars처럼 값을 바꾼다: 다시 정한 이름의 옛 값으로는 보지 않는다 (f=--force; f=; git push $f)
  const plain = /^(do|then|else|\{)$/.test(all[0] ?? '') ? all.slice(1) : all
  if (noteInto(plain, vars, false)) return
  let w = all
  for (let n = 0; n < 16; n++) {
    if (GROUP_HEAD.test(w[0] ?? '') || /^[A-Za-z_][\w-]*\(\)$/.test(w[0] ?? '')) w = w.slice(1)
    else if (w[0] === 'function' && w.length > 1) w = w.slice(w[2] === '()' ? 3 : 2)
    else if (/^[({]+[^({)]/.test(w[0] ?? '')) w = [w[0]!.replace(/^[({]+/, ''), ...w.slice(1)]
    else break
  }
  while (w.length > 1 && /^[)}]+$/.test(w[w.length - 1]!)) w = w.slice(0, -1)
  if (w.length) w = [...w.slice(0, -1), w[w.length - 1]!.replace(/[)}]+$/, '')].filter(Boolean)
  // 묶음 안에서 정한 것은 더하기만 한다: 묶음 밖에서는 바깥 값이 그대로다
  noteInto(w, vars, true)
}
/** for x in … · x=… 를 적는다. merge = 앞의 값에 더한다(지우지 않는다), 아니면 바꾼다. 그런 꼴이었으면 true */
function noteInto(w: string[], vars: Map<string, string[]>, merge: boolean): boolean {
  const put = (name: string, vals: string[]) => {
    if (!vals.length) { if (!merge) vars.delete(name); return }
    // 새 값을 앞에 둔다: 한도를 넘으면 오래된 값부터 버린다
    if (vars.size < 64 || vars.has(name)) vars.set(name, merge ? [...new Set([...vals, ...(vars.get(name) ?? [])])].slice(0, 16) : vals.slice(0, 16))
  }
  if (w[0] === 'for' && /^[A-Za-z_]\w*$/.test(w[1] ?? '') && w[2] === 'in') {
    const vals = w.slice(3)
    put(w[1]!, merge ? vals.filter((x) => LITERAL.test(x)) : vals.length && vals.every((x) => LITERAL.test(x)) ? vals : [])
    return true
  }
  if (!w.length || !w.every((x) => /^[A-Za-z_]\w*=/.test(x))) return false
  for (const x of w) { const value = x.slice(x.indexOf('=') + 1); put(x.slice(0, x.indexOf('=')), LITERAL.test(value) ? [value] : []) }
  return true
}
/** 감싸 돌리는 안의 명령: 글 한 줄(sh -c · eval)이면 string, 낱말들(find -exec · xargs)이면 string[] */
export function wrapped(prog: string, args: string[]): (string | string[])[] {
  if (/^(sh|bash|zsh|dash|ksh|fish)$/.test(prog)) {
    // -c 는 다른 글자와 붙여 쓰기도 하고(-ce · -lc), 뒤에 -- 를 두기도 한다
    const i = args.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a))
    // 명령 글은 -c 뒤의 낱말인데 사이에 옵션과 그 값이 낄 수 있다(bash -c -o errexit '…' · zsh -c -- '- …'):
    // 옵션 모양이 아닌 낱말을 모두 명령 글로 읽어 본다 (뒤의 $0 · $1 값도 읽히지만 더 무거워질 뿐이다)
    return i < 0 ? [] : args.slice(i + 1).filter((a) => a && a !== '--' && !/^[-+][a-zA-Z]+$/.test(a) && !/^--[\w-]+$/.test(a))
  }
  // eval eval … 은 한 번의 eval과 같다 (겹친 만큼 깊이 들어가지 않게)
  if (prog === 'eval') { const rest = args.slice(args.findIndex((x) => x !== 'eval')); return rest.length && rest[0] !== 'eval' ? [rest.join(' ')] : [] }
  if (prog === 'find') {
    const out: string[][] = []
    for (let i = 0; i < args.length; i++) {
      if (!/^-(exec|execdir|ok|okdir)$/.test(args[i]!)) continue
      // find는 「{} +」일 때만 +에서 끝난다: 홀로 선 +(sort -t + …) 뒤의 인자를 놓치지 않게
      const end = args.findIndex((a, j) => j > i && (a === ';' || (a === '+' && args[j - 1] === '{}')))
      const inner = args.slice(i + 1, end < 0 ? undefined : end)
      if (inner.length) out.push(inner)
      // -exec 가 터무니없이 많으면 하나씩 보지 않고 지우는 것으로 본다 (낱말 수의 제곱만큼 걸린다)
      if (out.length > 64) return [['rm']]
    }
    return out
  }
  if (prog === 'xargs') return xargsCommands(args).filter((inner) => inner.length)
  // fd -x 명령 · -X 명령 (11/26): 찾은 파일마다(-X는 한꺼번에) 그 명령을 돌린다. 명령은 ; 나 끝까지
  if (prog === 'fd' || prog === 'fdfind') {
    const out: string[][] = []
    for (let i = 0; i < args.length; i++) {
      const m = /^(?:--exec(?:-batch)?(?:=(.*))?|-[HILsiapgFlu0]*[xX](.*))$/.exec(args[i]!)
      if (!m) continue
      const end = args.findIndex((a, j) => j > i && a === ';')
      // 붙여 쓴 명령(--exec=rm · -xrm)은 그 글이 첫 낱말이다
      const inner = [...(m[1] || m[2] ? [m[1] || m[2]!] : []), ...args.slice(i + 1, end < 0 ? undefined : end)]
      if (inner.length) out.push(inner)
      // 너무 많으면 하나씩 보지 않고 지우는 것으로 본다 (find -exec 와 같게)
      if (out.length > 16) return [['rm', '-rf']]
    }
    return out
  }
  return []
}
/** fd가 명령을 돌리는 옵션: -x · -X · --exec · --exec-batch 와 붙여 쓴 꼴(--exec=rm · -xrm · -Hx). 값을 받는 옵션 뒤의 x(-tx: 실행 파일만)는 아니다 */
export const FD_EXEC = /^(--exec(-batch)?(=.*)?|-[HILsiapgFlu0]*[xX].*)$/
/** 코드 · 무늬를 낱말로 받는 프로그램: 그 낱말의 중괄호는 셸이 펼치는 것이 아닐 때가 많다 */
const CODE_ARG = /^([gmn]?awk|jq|yq|sed|gsed|perl|python3?|node|ruby|grep|egrep|rg)$/


/** 값을 따로 받는 git의 전역 옵션 (chat-vars.ts 에 둔다: 치환 낱말 검사도 쓴다) */
export { GIT_VALUE }
/** git의 전역 옵션(-C <폴더> · -c k=v · --git-dir <폴더> 와 붙여 쓴 꼴 · 다른 -옵션)을 뗀, 하위 명령부터의 인자 */
function gitArgs(args: string[]): string[] {
  let i = 0
  while (i < args.length && args[i]!.startsWith('-')) i += GIT_VALUE.test(args[i]!) ? 2 : 1
  return args.slice(i)
}

function kindOf(prog: string, args: string[], W = WEIGHT): ChatKind {
  if (prog === 'git') {
    // -C <폴더> · -c k=v 의 값은 하위 명령이 아니다: 건너뛰고 찾는다 (git -C . clean -fdx)
    const bare = gitArgs(args)
    if (bare.length !== args.length) {
      const k = kindOf('git', bare, W)
      // -c k=v 는 pager · 편집기 같은 프로그램을 바꿔 돌릴 수 있다: 읽는 하위 명령이어도 실행으로
      const config = args.slice(0, args.length - bare.length).some((a) => a === '-c' || a.startsWith('--config-env'))
      return config && W[k] < W.run ? 'run' : k
    }
    const sub = args.find((a) => !a.startsWith('-')) ?? ''
    if (GIT_OUTSIDE.has(sub)) return 'outside'
    if (GIT_DELETE.has(sub)) {
      // checkout <브랜치>는 바꾸기, checkout -- <파일> · reset --hard · restore는 고친 것을 버린다
      // checkout -f · checkout <커밋> <파일>도 고친 것을 버린다
      if (sub === 'checkout' && !args.includes('--') && !args.includes('.') && !args.some((a) => /^(-f|--force)$/.test(a)) && (args.filter((a) => !a.startsWith('-')).length <= 2 || args.some((a) => /^(-b|-B|-t|--track|--orphan)$/.test(a)))) return 'edit'
      if (sub === 'reset' && !args.some(longOpt('--hard'))) return 'edit'
      if (sub === 'stash' && /^(list|show)$/.test(args[args.indexOf('stash') + 1] ?? '')) return 'read'
      return 'delete'
    }
    if (sub === 'switch' && args.some((a) => /^(-f|--force|--discard-changes)$/.test(a))) return 'delete'
    if (gitOutside(sub, args.slice(args.indexOf(sub) + 1))) return 'outside'
    if (GIT_EDIT.has(sub)) return 'edit'
    // 읽는 하위 명령의 쓰는 쓰임: 브랜치 · 태그 지우기와 만들기, 설정 쓰기, 원격 바꾸기, --output 파일
    const rest = args.slice(args.indexOf(sub) + 1)
    const named = rest.filter((a) => !a.startsWith('-'))
    if (sub === 'branch' || sub === 'tag') {
      if (rest.some((a) => /^-[a-zA-Z]*[dD]/.test(a) || a === '--delete')) return 'delete'
      if (rest.some((a) => (sub === 'branch' ? /^-[a-zA-Z]*[mMcCfu]/ : /^-[a-zA-Z]*[asfmuF]/).test(a) || /^--(move|copy|force|set-upstream|unset-upstream|edit-description|annotate|sign)/.test(a))) return 'edit'
      if (named.length && !rest.some((a) => /^(-l|--list|--contains|--merged|--no-merged|--points-at|-n\d*|--sort)/.test(a))) return 'edit'
    }
    // 모든 저장소의 설정을 바꾸는 것은 폴더 밖이다
    if (sub === 'config' && rest.some((a) => /^--(global|system)$/.test(a)) && !rest.some((a) => /^(--get|--get-all|--get-regexp|--list|-l)$/.test(a)) && named.length > 1) return 'outside'
    if (sub === 'config' && !rest.some((a) => /^(--get|--get-all|--get-regexp|--list|-l|--show-origin|--show-scope)$/.test(a)) && (named.length > 1 || rest.some((a) => /^--(unset|add|replace-all|remove-section|rename-section|edit)|^-e$/.test(a)))) return 'edit'
    if (sub === 'remote' && /^(remove|rm|rename|set-head|set-branches|prune|update)$/.test(named[0] ?? '')) return 'edit'
    // 다른 프로그램을 돌리는 옵션: grep -O<명령> · --ext-diff
    if (rest.some((a) => /^--(open-files-in-pager|ext-diff)(=|$)/.test(a)) || (sub === 'grep' && rest.some(grepOpens))) return 'run'
    if (rest.some((a) => /^--output(=|$)/.test(a))) return 'edit'
    if (sub === 'reflog' && /^(expire|delete)$/.test(named[0] ?? '')) return 'delete'
    // ref 를 지우거나 작업 트리를 덮어쓰는 배관 명령 (명세 57): update-ref -d · --stdin(지우기 줄을 받는다), symbolic-ref -d, read-tree -u(-um · -u --reset)
    if (sub === 'update-ref' && rest.some((a) => a === '-d' || longOpt('--delete', '--stdin')(a))) return 'delete'
    if (sub === 'symbolic-ref' && rest.some((a) => a === '-d' || longOpt('--delete')(a))) return 'delete'
    if (sub === 'read-tree' && rest.some((a) => /^-[a-zA-Z]*u[a-zA-Z]*$/.test(a))) return 'delete'
    if (GIT_READ.has(sub)) return 'read'
    return 'run'
  }
  // 읽는 프로그램이라도 파일을 쓰거나 다른 명령을 돌리는 쓰임은 읽기가 아니다 (11/20 보안 검토)
  const positional = args.filter((a) => !a.startsWith('-'))
  const shortHas = (ch: string) => args.some((a) => /^-[a-zA-Z]+/.test(a) && a.slice(1).includes(ch))
  // sed: -i와 w 명령(파일 쓰기)
  // -Ei · -ni처럼 붙여 쓴 꼴과 주소 뒤의 w(1,5w 파일 · $w 파일)도
  // sed: -i와 w 명령(파일 쓰기). 스크립트만 본다(파일 이름 words.txt 의 w 는 아니다): 처음 · ; 뒤의 w, 주소 · s///깃발 뒤의 w
  // 주소 · 깃발에 붙여 쓴 파일 이름(1wout · s/x/y/wout)은 스크립트를 읽어서 본다 (sedWrites, 11/26). 앞의 정규식 판정에 더한다
  if (prog === 'sed') return args.some((a) => /^-[a-zA-Z]*i/.test(a) || /^--in-place/.test(a)) || (sedScripts(args).some((x) => /(^|[;{}\n])\s*w\s*[^\s;]|[^A-Za-z\s][gpIiM\d]*\s*w\s+\S/.test(x)) || sedScripts(args, true).some(sedWrites)) ? 'edit' : 'read'
  // awk의 system() · 명령으로 잇기(| · getline) · 파일 쓰기는 실행으로. print … | 명령 은 문자열 밖의 | 만 (printf "%s|%s" 는 아니다)
  if (prog === 'awk') return args.some((a) => /system\s*\(|getline|\|\s*"|"\s*\||print[^;}|]*>/.test(a) || /print[^;}\n]*\|/.test(a.replace(/"(?:\\.|[^"\\])*"/g, '""'))) ? 'run' : 'read'
  if (prog === 'find') {
    if (args.includes('-delete')) return 'delete'
    if (args.some((a) => /^-(exec|execdir|ok|okdir)$/.test(a))) return 'run'
    return args.some((a) => /^-(fprint|fprint0|fprintf|fls)$/.test(a)) ? 'edit' : 'read'
  }
  if ((prog === 'fd' || prog === 'fdfind') && args.some((a) => FD_EXEC.test(a))) return 'run'
  // rg --pre는 파일마다 그 명령을 돌린다
  if (prog === 'rg' && args.some((a) => /^--(pre|hostname-bin)(=|$)/.test(a))) return 'run'
  // ag --pager 는 그 명령을 셸로 돌린다. getopt_long 은 줄여 써도 받는다 (--pag=…)
  if (prog === 'ag' && args.some(longOpt('--pager'))) return 'run'
  // GNU sort 도 줄여 써도 받는다 (--outp=파일 · --compress-prog=…)
  // 쓰는 것을 먼저 본다: 둘이 함께 있을 때 실행으로 보면 읽기 전용 대화가 막던 편집이 묻기로 풀린다 (묻는 것은 chat-known.ts 가 맡는다)
  if (prog === 'sort' && (shortHas('o') || args.some(longOpt('--output')))) return 'edit'
  if (prog === 'sort' && args.some(longOpt('--compress-program'))) return 'run'
  if (prog === 'tree' && args.some((a) => /^-[a-zA-Z]*[oR]/.test(a))) return 'edit'
  // less -o · -O · --log-file 은 받은 글을 파일에 쓴다 (맥의 more 도 less 다). 묶음의 글자는 세지 않고 o 가 있으면 엄한 쪽으로 (grepOpens 처럼)
  if (/^(less|more)$/.test(prog) && args.some((a) => /^-(?!-).*[oO]/s.test(a) || /^--log?(-|=|$)/i.test(a))) return 'edit'
  // 셸 명령을 돌릴 수 있는 인자(+! · --lesskey-content …)는 실행이다. 쓰는 옵션도 있으면 편집으로 둔다: 막던 편집이 묻기로 풀리지 않고, 묻는 것은 chat-known.ts 가 맡는다
  if (/^(less|more)$/.test(prog) && lessRuns(prog, args)) return 'run'
  if (prog === 'file' && fileCompiles(args)) return 'edit'
  // uniq [입력 [출력]]: 둘째 이름은 쓸 파일이다. 입력을 뜻하는 - 와 -- 뒤의 낱말도 이름으로 센다 (uniq - out · uniq -- -a out, 11/26 검토)
  if (prog === 'uniq' && uniqNames(args) > 1) return 'edit'
  // 둘째 이름은 쓸 파일이다
  if (prog === 'xxd' && (shortHas('r') || args.filter((a, n) => !a.startsWith('-') && !/^-[lscgon]$/.test(args[n - 1] ?? '')).length > 1)) return 'edit'
  // Go 판은 --inplace, 파이썬 판은 --in-place 다. Go 판의 --split-exp(-s)는 결과마다 파일을 만든다. 파이썬 판의 -s 는 읽기라 어느 쪽인지 몰라 실행으로 묻는다
  if (prog === 'yq' && (shortHas('i') || args.some(longOpt('--inplace', '--in-place', '--split-exp', '--split-exp-file')))) return 'edit'
  if (prog === 'yq' && shortHas('s')) return 'run'
  if (prog === 'pdftotext' && positional.length > 0 && positional[positional.length - 1] !== '-' && !args.includes('-')) return 'edit'
  if (prog === 'xargs') {
    let worst: ChatKind = 'read'
    // xargs xargs … 는 겹마다 두 읽기로 갈라진다. 안쪽 명령은 늘 args 의 뒷부분이므로 길이가 같으면 같은 명령이다: 한 번만 본다
    const seen = new Set<number>(), todo = [args]
    for (let next = todo.pop(); next; next = todo.pop()) for (const inner of xargsCommands(next)) {
      if (!inner.length || seen.has(inner.length)) continue
      seen.add(inner.length)
      const name = inner[0]!.split('/').pop()!
      if (name === 'xargs') { todo.push(inner.slice(1)); continue }
      const k = kindOf(name, inner.slice(1), W); if (W[k] > W[worst]) worst = k
    }
    return worst
  }
  if (READS.has(prog)) return 'read'
  if (EDITS.has(prog)) return 'edit'
  if (DELETES.has(prog)) return 'delete'
  if (OUTSIDE.has(prog)) return 'outside'
  if (/^(npm|pnpm|yarn|bun|pip|pip3|uv|conda|mamba|gem|cargo|go|julia|R)$/.test(prog)) {
    const sub = args.find((a) => !a.startsWith('-')) ?? ''
    if (INSTALL.test(sub) || (prog === 'julia' && args.some((a) => /Pkg\.add/.test(a)))) return 'outside'
  }
  if ((prog === 'python' || prog === 'python3') && args[0] === '-m' && /^pip$/.test(args[1] ?? '') && INSTALL.test(args[2] ?? '')) return 'outside'
  return 'run'
}

function touchesOutside(p: string, o: Where): boolean {
  // 중괄호로 여럿이 되는 경로는 하나라도 밖이면 밖이다 ({a,~/x}). 다 펼치지 못할 만큼 많으면 어디인지 모르니 밖으로
  const alts = expandBraces([p])
  return alts.some((x) => hasBraces(x) && !/[\s"]/.test(x)) || alts.some((x) => outsideOne(x, o))
}
function outsideOne(p: string, o: Where): boolean {
  if (p === '/dev/null' || p.startsWith('/dev/std')) return false
  const home = o.home ?? ''
  const cwd = o.cwd.replace(/\/$/, '')
  const bare = p.replace(/^"/, '').replace(/^\$\{?HOME\}?/, '~').replace(/^\$(?:PWD(?!\w)|\{PWD\})/, cwd)
  // ~다른사람 은 그 사람의 홈이다. ${PWD%/*} 처럼 고쳐 펼치는 것은 어디인지 모른다
  if (/^~[^/]/.test(bare) || /^\$\{?(HOME|PWD)/.test(bare)) return true
  const expanded = bare.startsWith('~') ? `${home}${bare.slice(1)}` : bare
  const raw = expanded.startsWith('/') ? expanded : `${cwd}/${expanded}`, abs = normalize(raw)
  // 임시 폴더는 .. 를 푼 뒤에 본다(/tmp/../etc/passwd 는 아니다). 프로젝트가 /tmp 안이면 그 안은 inside 로 본다(git 내부 판정). inside 에는 .. 를 풀기 전의 글(raw)도 준다
  return !((abs === '/tmp' || abs.startsWith('/tmp/')) && abs !== cwd && !abs.startsWith(`${cwd}/`) && reallyTemp(raw)) && !askInside(o, abs, raw)
}

/** 실행 프로그램의 이름: 꾸러미 관리자 · 스크립트 도구는 하위 명령까지 (pnpm test · npm run build), git은 하위 명령까지 */
function programName(w: string[]): string {
  const prog = w[0]!.split('/').pop()!
  if (/^(npm|pnpm|yarn|bun|uv|make|cargo|go)$/.test(prog)) return [prog, ...w.slice(1).filter((a) => !a.startsWith('-')).slice(0, prog === 'npm' && w[1] === 'run' ? 2 : 1)].join(' ')
  if (prog === 'git') return ['git', gitArgs(w.slice(1)).find((a) => !a.startsWith('-')) ?? ''].join(' ').trim()
  return prog
}

/**
 * 명령 줄에서 읽기가 아닌 것을 하는 프로그램 모두 ($( ) 안도). 「늘」은 이 모두가 허락됐을 때만 묻지 않는다:
 * 첫 프로그램만 보면 「pnpm test 늘」이 `pnpm test && ./deploy.sh`도 묻지 않고 돌린다
 */
export function runPrograms(cmd: string, depth = 0): string[] {
  const out: string[] = []
  if (depth > DEPTH_MAX) return out
  const sub = substitutions(cmd, { proc: true })
  for (const part of sub.inner) for (const p of runPrograms(part, depth + 1)) if (!out.includes(p)) out.push(p)
  for (const seg of segments(sub.flat)) {
    const all = words(redirects(seg).rest).map(unmask)
    const { rest: w, env, wrap } = leading(all)
    if (!w.length) continue
    const prog = w[0]!.split('/').pop()!
    const reads = !wrap && kindOf(prog, w.slice(1)) === 'read'
    if (!env && reads) continue
    // 꾸러미 도구 안의 명령은 전처럼 도구의 이름이다 (npx · pnpm exec · uv run): 「늘」 열쇠를 바꾸지 않는다. 안쪽의 지우기 · 바깥은 판정이 따로 묻는다
    const shown = wrap ?? w
    // 환경 변수를 붙여 돌리는 것은 그 변수 이름까지가 이름이다 (GIT_PAGER= git log)
    const name = env && reads ? `${all.filter((x) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(x)).map((x) => x.slice(0, x.indexOf('=') + 1)).join(' ')} ${programName(shown)}` : programName(shown)
    if (!out.includes(name)) out.push(name)
  }
  return out
}

/** 실행의 「늘」은 프로그램마다: 명령 줄에서 첫 실행 프로그램 이름 (pnpm test면 pnpm test) */
export function runProgram(cmd: string): string {
  return runPrograms(cmd)[0] ?? words(cmd)[0] ?? cmd
}
