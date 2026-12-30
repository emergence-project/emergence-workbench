// Claude Code PreToolUse 훅 (Bash): 셸 명령이 보호 경로를 고칠 수 있으면 실행 전에 사용자에게 묻는다.
// 묻기 규칙(.claude/settings.json의 permissions.ask)의 Edit(...) 규칙은 고치는 도구(Edit · Write)에만 걸린다.
// 그래서 `sed -i` · `>` · `cp` · `git checkout --` 같은 셸 쓰기는 묻지 않고 지나갔다. 이 훅이 그 틈을 막는다.
// - 보호 경로는 같은 파일의 permissions.ask에서 읽는다 (목록은 하나: protected.test.mjs가 개발 원칙의 목록과 견준다).
// - 판정은 글자 보기다. 명령에 보호 경로(또는 그 위 폴더 · 저장소 맨 위)가 보이고, 그 명령이 읽기만 하는 명령이 아니면 묻는다.
//   경로를 글로 적지 않고 쓰는 스크립트(변수로 만든 경로 등)는 잡지 못한다. 마지막 방어는 CI protected(허락 줄 검사)다.
// - 묻기만 한다. 막지 않는다(deny 아님). 훅이 스스로 실패하면 묻는 쪽으로 간다.
// - 셸 샌드박스(settings.json의 sandbox) 안에서 도는 명령은 묻지 않는다: 운영체제가 보호 경로 쓰기를 막는다 (명세 117).
//   샌드박스 밖에서 도는 명령(밖으로 낸 재시도 · 제외한 명령)과 샌드박스가 꺼진 세션은 아래 글자 보기로 판정한다.
// - 워크트리 세션(.claude/worktrees/<이름>/ 에 선 셸)은 그 워크트리를 맨 위로 보고 판정한다 (할 일 117의 고칠 명세).
//   워크트리는 보호 폴더 .claude 아래지만, 그 안의 보통 파일은 보호 경로가 아니다. 워크트리의 보호 경로와
//   워크트리 밖(본 저장소 · 다른 워크트리)의 보호 경로는 그대로 묻는다.
// 앱 안 에이전트는 저장소 설정을 읽지 않아(settingSources: []) 이 훅을 받지 않는다.
// node 기본 모듈만 쓴다 (설치 없이 돈다).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

/** permissions.ask의 Edit(...) 규칙 → 보호 경로 (`.agents/rules`, `AGENTS.md`, `~/.config/research-workspace` 꼴, 끝의 / 없음) */
export function protectedFromAsk(ask) {
  return (ask ?? []).map((r) => /^Edit\((.+)\)$/.exec(r)?.[1]).filter(Boolean)
    .map((p) => p.replace(/\/\*\*$/, '').replace(/^\/(?!\/)/, ''))
}

// ---- 셸 글을 명령으로 나누기 (따옴표 · 백슬래시만 안다. 완전한 셸 해석기가 아니다) ----

/** 명령 글 → 차례(`&&` `||` `;` 줄바꿈 `&`)로 나눈 파이프라인들. 파이프라인은 명령들, 명령은 { words, redirects } */
/** @typedef {{ words: string[], redirects: string[], mark?: boolean }} Cmd */

/** @param {string} src @returns {Cmd[][]} */
export function parse(src) {
  /** @type {Cmd[][]} */
  const seqs = [[]]
  const last = () => /** @type {Cmd[]} */ (seqs[seqs.length - 1])
  /** @type {Cmd} */
  let cmd = { words: [], redirects: [] }
  /** @type {string | null} */
  let word = null
  let redirectNext = false
  /** 여기 문서(<<EOF): 본문은 그 명령의 낱말 하나가 된다 (python - <<EOF의 본문도 대상이다) */
  /** @type {{ dash: boolean, delim: string, cmd: Cmd }[]} */
  const heredocs = []
  /** @type {{ dash: boolean } | null} */
  let heredocNext = null
  const pushWord = () => {
    if (word === null) return
    if (heredocNext) { heredocs.push({ ...heredocNext, delim: word, cmd }); heredocNext = null } else if (redirectNext) { cmd.redirects.push(word); redirectNext = false } else cmd.words.push(word)
    word = null
  }
  /** 줄바꿈 뒤 i에서 여기 문서 본문들을 읽고, 마지막 구분 줄 끝의 자리를 돌려준다 */
  const readHeredocs = (i) => {
    for (const h of heredocs.splice(0)) {
      const body = []
      while (i < src.length) {
        const j = src.indexOf('\n', i)
        const end = j < 0 ? src.length : j
        const line = src.slice(i, end)
        i = end + 1
        if ((h.dash ? line.replace(/^\t+/, '') : line) === h.delim) break
        body.push(line)
      }
      h.cmd.words.push(body.join('\n'))
    }
    return i - 1
  }
  const endCmd = () => { pushWord(); if (cmd.words.length || cmd.redirects.length) last().push(cmd); cmd = { words: [], redirects: [] } }
  const endPipeline = () => { endCmd(); if (last().length) seqs.push([]) }
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '\\' && i + 1 < src.length) { word = (word ?? '') + src[++i]; continue }
    if (c === "'") { const j = src.indexOf("'", i + 1); const end = j < 0 ? src.length : j; word = (word ?? '') + src.slice(i + 1, end); i = end; continue }
    if (c === '"') {
      let s = ''
      let j = i + 1
      for (; j < src.length && src[j] !== '"'; j++) s += src[j] === '\\' && j + 1 < src.length ? src[++j] : src[j]
      word = (word ?? '') + s; i = j; continue
    }
    // $( … ) · `…` 는 낱말 하나로 둔다 (sed -i … $(git ls-files))
    // <( … ) · >( … ) 도 낱말 하나 (안의 명령은 substitutions로 따로 판정한다)
    if (c === '$' && src[i + 1] === '(' || (c === '<' || c === '>') && src[i + 1] === '(' && word === null) {
      let depth = 0
      let j = i + 1
      for (; j < src.length; j++) {
        if (src[j] === "'") { const k = src.indexOf("'", j + 1); if (k < 0) break; j = k; continue }
        if (src[j] === '(') depth++
        else if (src[j] === ')' && --depth === 0) break
      }
      word = (word ?? '') + src.slice(i, j + 1); i = j; continue
    }
    if (c === '`') { const j = src.indexOf('`', i + 1); const end = j < 0 ? src.length - 1 : j; word = (word ?? '') + src.slice(i, end + 1); i = end; continue }
    if (c === ' ' || c === '\t') { pushWord(); continue }
    if (c === '\n') { endPipeline(); if (heredocs.length) i = readHeredocs(i + 1); continue }
    if (c === ';') { endPipeline(); continue }
    if (c === '&' && src[i + 1] === '&') { endPipeline(); i++; continue }
    if (c === '|' && src[i + 1] === '|') { endPipeline(); i++; continue }
    if (c === '|') { endCmd(); continue }
    if (c === '#' && word === null) { const j = src.indexOf('\n', i); i = (j < 0 ? src.length : j) - 1; continue } // 주석
    if (c === '&' && src[i + 1] === '>') { pushWord(); continue } // &> 파일
    if (c === '&' && src[i - 1] !== '>') { endPipeline(); continue }
    if (c === '>') {
      // 2>&1 · >&2 같은 짝 돌리기는 파일이 아니다. 앞의 숫자(2>)는 낱말에서 뗀다. >& 파일은 파일이다
      if (word !== null && /^\d+$/.test(word)) word = null
      pushWord()
      if (src[i + 1] === '>' || src[i + 1] === '|') i++
      if (src[i + 1] === '&') {
        i++
        if (/[\d-]/.test(src[i + 1] ?? '')) { while (/[\d-]/.test(src[i + 1] ?? '')) i++; continue }
      }
      redirectNext = true
      continue
    }
    if (c === '<' && src[i + 1] === '<' && src[i + 2] !== '<') {
      pushWord(); i++
      const dash = src[i + 1] === '-'
      if (dash) i++
      heredocNext = { dash }
      continue
    }
    if (c === '<') { pushWord(); while (src[i + 1] === '<') i++; continue } // 읽기 (<, <<<): 뒤 낱말은 보통 낱말로 둔다
    // ( … ) 묶음은 표시 명령으로 남긴다: 안의 cd는 밖으로 새지 않는다
    if (c === '(' || c === ')') { endCmd(); last().push({ words: [c], redirects: [], mark: true }); continue }
    // 묶음 { …; }의 괄호는 낱말이 아니다 (a/{b,c} 같은 펼치기는 낱말 안이라 그대로 둔다)
    if ((c === '{' || c === '}') && word === null && /[\s;]/.test(src[i + 1] ?? ' ')) continue
    word = (word ?? '') + c
  }
  endPipeline()
  return seqs.filter((p) => p.length)
}

/** 묶음 표시를 뺀 명령들 */
const real = (cmds) => cmds.filter((c) => !c.mark)

// ---- 경로가 보이는가 ----

const PATH_CHAR = /[\w.@+-]/
const GLOB = /[*?[]/

/** 홈 폴더를 ~로 적은 글 */
function homeToTilde(s, home) {
  let t = s.replace(/\$\{HOME\}|\$HOME/g, '~')
  if (home && home !== '/') t = t.split(home).join('~')
  return t
}

/** 견줄 꼴: ~ 로 바꾸고, /./ · // 를 접고, 소문자로 (맥의 파일 이름은 대소문자를 가리지 않는다) */
const tidy = (s, home) => homeToTilde(s, home).replace(/\/\.(?=\/)/g, '').replace(/\/{2,}/g, '/').toLowerCase()

/** a/{b,c}/d → a/b/d, a/c/d (64개까지) */
export function expandBraces(w) {
  const out = []
  const go = (s) => {
    if (out.length >= 64) return
    const m = /\{([^{}]*,[^{}]*)\}/.exec(s)
    if (!m) { out.push(s); return }
    for (const alt of (m[1] ?? '').split(',')) go(s.slice(0, m.index) + alt + s.slice(m.index + m[0].length))
  }
  go(w)
  return out
}

/** 글 s에 경로 p가 경로 꼴로 들어 있는가 (앞은 처음 · / · 경로 아닌 글자, 뒤는 끝 · / · 경로 아닌 글자) */
function containsPath(s, p) {
  let i = s.indexOf(p)
  while (i >= 0) {
    const before = s[i - 1]
    const after = s[i + p.length]
    const okBefore = before === undefined || before === '/' || !PATH_CHAR.test(before) || p.startsWith('~')
    const okAfter = after === undefined || after === '/' || !PATH_CHAR.test(after) || GLOB.test(after)
    if (okBefore && okAfter) return true
    i = s.indexOf(p, i + 1)
  }
  return false
}

const escRe = (t) => t.replace(/[.+^${}()|\\[\]]/g, '\\$&')
/** glob 한 마디 → 정규식. 짝이 맞지 않는 [ 는 글자 그대로 본다 */
const globRe = (seg) => {
  const body = escRe(seg.replace(/\*+/g, '*')).replace(/\\\*/g, '*').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')
  try { return new RegExp(`^${body.replace(/\\\[([^\]\\]*)\\\]/g, '[$1]')}$`) } catch { return new RegExp(`^${body}$`) }
}

/** glob 낱말(.agents/r*\/x.md, .agent*, *.md)이 보호 경로나 그 아래를 가리킬 수 있는가. 상대 낱말은 저장소 맨 위에서만 본다 */
function globHits(w, pSegsList, atRoot) {
  const segs = w.replace(/^\.\//, '').split('/').filter(Boolean)
  const rel = !w.startsWith('/') && !w.startsWith('~')
  if (rel && !atRoot) return false
  if (segs.includes('**')) return true
  for (const { segs: ps, dir } of pSegsList) {
    for (let k = 0; k < (rel ? 1 : segs.length); k++) {
      let ok = true
      let i = 0
      for (; i < ps.length; i++) {
        if (k + i >= segs.length) { ok = GLOB.test(segs.at(-1) ?? ''); break } // 위 폴더를 glob으로 가리킨다
        if (!globRe(segs[k + i]).test(ps[i])) { ok = false; break }
      }
      if (ok && (i < ps.length || dir || k + ps.length === segs.length)) return true
    }
  }
  return false
}

/** 보호 경로의 위 폴더들 (`apps/web/src/about/principles` → apps · apps/web · …). ~ 경로는 ~/.x 아래만 */
function parentsOf(paths) {
  const out = new Set()
  for (const p of paths) {
    const parts = p.split('/')
    for (let k = 1; k < parts.length; k++) {
      const q = parts.slice(0, k).join('/')
      if (q && q !== '~') out.add(q)
    }
  }
  for (const p of paths) out.delete(p)
  return [...out]
}

/** 저장소 맨 위를 통째로 가리키는 낱말 (prettier --write . 같은 것) */
const ROOT_WORDS = new Set(['*'])

/**
 * 낱말 하나가 보호 경로를 가리킬 수 있는지 보는 함수. ctx.prefix: 셸이 선 자리의 저장소 기준 경로 ('' 맨 위, null 모름). 상대 경로는 그 자리에서 잰다.
 * protectedOnly: 보호 경로(와 그 아래)만 본다 (cd가 보호 폴더 안으로 들어가는지 볼 때).
 * skip: 저장소 기준 폴더 하나. 그 폴더와 그 아래를 가리키는 경로 낱말은 세지 않는다 (세션 워크트리: 그 안은 따로 판정한다).
 *   skip을 주면 풀어 읽지 못하는 낱말 속의 `..`도 센다 (따옴표 안에 빈칸이 든 '../../skills/x y').
 * anyCase: 홈 폴더를 대소문자를 가리지 않고 찾고, 맥의 /System/Volumes/Data 앞머리를 뗀다 (워크트리 세션에서만 쓴다).
 */
export function makeMatcher(paths, { home = os.homedir(), root = '', fsRoot = root, skip = '', anyCase = false } = {}) {
  const hl = anyCase && home && home !== '/' ? home.toLowerCase() : ''
  /** 견줄 꼴 (tidy). anyCase면 맥의 /System/Volumes/Data 앞머리를 떼고, 대소문자가 다른 홈 폴더도 ~ 로 바꾼다 */
  const td = (x) => {
    if (!anyCase) return tidy(x, home)
    const t = tidy(x.replace(/(^|=)\/System\/Volumes\/Data(?=\/)/i, '$1'), home)
    return hl ? t.split(hl).join('~') : t
  }
  const ps = paths.map((p) => p.toLowerCase())
  const pSegsList = ps.map((p, n) => ({ segs: p.split('/'), dir: !/\.[a-z]+$/.test(paths[n]) || paths[n].endsWith('/') }))
  const parents = parentsOf(ps)
  const homeParents = parents.filter((q) => q.startsWith('~'))
  const r = root ? td(root).replace(/\/$/, '') : ''
  const toRepo = (s) => (r && (s === r ? '' : s.startsWith(`${r}/`) ? s.slice(r.length + 1) : null)) ?? null
  const sk = skip ? skip.toLowerCase().replace(/\/$/, '') : ''
  /** 저장소 기준 경로가 건너뛸 폴더 안인가 */
  const skipped = (rp) => !!sk && rp != null && (rp === sk || rp.startsWith(`${sk}/`))
  /** s가 p 자리에서 시작하는 경로인가 (p 자체 · p 아래 · p 뒤 glob) */
  const startsAt = (s, p) => s === p || s.startsWith(`${p}/`) || (s.startsWith(p) && GLOB.test(s[p.length] ?? ''))
  const one = (raw, ctx, protectedOnly) => {
    let w = td(raw)
    const opt = /^(?:--?[\w-]+|[a-z]+)=(.+)$/.exec(w) // --file=… · dd of=…
    if (opt) w = opt[1]
    // 변수 · 치환으로 시작하는 경로 ($CLAUDE_PROJECT_DIR/x, $(pwd)/x): 저장소 맨 위나 지금 자리에서 잰다. 모르는 변수는 맨 위로 본다
    const v = /^(?:\$\{?([a-z_][a-z0-9_]*)\}?|\$\(([^()]*)\)|`([^`]*)`)(?:\/(.*))?$/.exec(w)
    // 꼬리 없는 변수는 저장소 맨 위 · 지금 자리를 뜻하는 것만 본다 ($TMP · $PID 는 아니다)
    if (v && v[1] !== 'home' && (v[4] !== undefined || ['claude_project_dir', 'pwd'].includes(v[1] ?? '') || (v[2] ?? v[3] ?? '').trim() === 'pwd')) {
      const here = v[1] === 'pwd' || (v[2] ?? v[3] ?? '').trim() === 'pwd'
      return one(v[4] || '.', here ? ctx : { ...ctx, prefix: '', here: null }, protectedOnly)
    }
    // 경로 낱말이 아니면(스크립트 글 · 여기 문서 · 치환) 글 어디든 보호 경로가 보이면 센다
    if (/[\s'"(){};,`]/.test(w)) return ps.some((p) => containsPath(w, p)) || (!!sk && /(^|[^\w.])\.\.(?![\w.])/.test(w))
    let abs = w.startsWith('/') || w.startsWith('~')
    let s = w.replace(/^\.\//, '').replace(/\/$/, '')
    // 셸이 선 자리를 알면 상대 경로를 절대 경로로 바꾼다 (../repo/AGENTS.md)
    if (!abs && ctx.here) { s = path.posix.join(ctx.here, s); abs = true }
    if (abs) s = path.posix.normalize(s).replace(/\/$/, '')
    // 상대 경로는 셸이 선 자리(저장소 맨 위에서 prefix) 기준으로 저장소 경로를 만든다. 저장소 밖이면 세지 않는다
    const repoPath = abs ? toRepo(s) : ctx.prefix == null ? null : path.posix.normalize(path.posix.join(ctx.prefix, s)).replace(/^\.$/, '')
    if (skipped(repoPath)) return ps.some((p) => p.startsWith('~') && startsAt(s, p))
    if (ps.some((p) => (p.startsWith('~') ? startsAt(s, p) : repoPath != null && startsAt(repoPath, p)))) return true
    if (protectedOnly) return false
    // leaf: 받는 곳(cp · mv의 끝, mkdir)이 보호 폴더의 위 폴더면 새 파일만 생긴다. 보호 경로 자체만 센다
    if (ctx.leaf) return repoPath != null && GLOB.test(repoPath) && globHits(repoPath, pSegsList, true)
    if (abs && homeParents.includes(s)) return true
    if (repoPath == null || repoPath.startsWith('..')) return false
    if (GLOB.test(repoPath) && globHits(repoPath, pSegsList, true)) return true
    return ROOT_WORDS.has(repoPath) || repoPath === '' || parents.some((q) => repoPath === q)
  }
  const matches = (raw, ctx = { prefix: '' }, protectedOnly = false) => {
    // $( … ) · `…` 안의 낱말도 따로 본다 ("$(git ls-files *.md)")
    const pieces = /\$\(|`|<\(/.test(raw) ? [raw, ...raw.split(/[\s()`"'$<]+/).filter(Boolean)] : [raw]
    return pieces.flatMap(expandBraces).some((x) => one(x, ctx, protectedOnly))
  }
  /** 저장소 맨 위인가 (cd 판정) */
  matches.isRoot = (raw) => !!r && td(raw).replace(/\/$/, '') === r
  /** 절대 경로 → 저장소 기준 경로 (밖이면 null) */
  matches.repoRel = (raw) => toRepo(path.posix.normalize(td(raw)).replace(/\/$/, ''))
  /** 절대 경로의 견줄 꼴 */
  matches.tidy = (raw) => path.posix.normalize(td(raw)).replace(/\/$/, '')
  matches.root = r
  /** 낱말이 저장소 안의 보호되지 않은 폴더 · 파일을 가리키는가 (목록을 그 폴더로 좁혔는가). 보호 경로 · 그 위 폴더 · 맨 위는 아니다 */
  matches.narrows = (raw, ctx) => {
    if (raw.startsWith('-') || raw.startsWith(':') || /[\s$`*?[]/.test(raw) || raw.includes('..') && !raw.includes('/')) return false
    if (one(raw, ctx, false)) return false
    let s = td(raw).replace(/^\.\//, '')
    if (!(s.startsWith('/') || s.startsWith('~'))) s = ctx.here ? path.posix.join(ctx.here, s) : r ? path.posix.join(r, ctx.prefix ?? '', s) : s
    const rel = toRepo(path.posix.normalize(s))
    if (rel == null || rel === '' || rel.startsWith('..') || !fsRoot) return false
    try { fs.statSync(path.join(fsRoot, rel)); return true } catch { return false }
  }
  /** skip을 줬을 때: 폴더 낱말이 건너뛸 폴더 안이라고 확인되지 않는가 (git -C <폴더>의 폴더가 세션 워크트리 밖일 수 있는가) */
  matches.outside = sk ? (raw, ctx) => {
    const w = td(raw)
    if (/[\s'"(){};,`$*?[]/.test(w)) return true
    const abs = w.startsWith('/') || w.startsWith('~')
    const s = abs ? w : ctx.here ? path.posix.join(ctx.here, w) : w
    const rp = abs || ctx.here ? toRepo(path.posix.normalize(s).replace(/\/$/, '')) : ctx.prefix == null ? null : path.posix.normalize(path.posix.join(ctx.prefix, s)).replace(/^\.$/, '')
    return !skipped(rp)
  } : null
  return matches
}

/** 명령 글 안의 $( … ) · `…` · <( … ) · >( … ) 본문 (작은따옴표 안은 뺀다) */
export function substitutions(src) {
  const out = []
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === "'") { const j = src.indexOf("'", i + 1); i = j < 0 ? src.length : j; continue }
    if (c === '`') { const j = src.indexOf('`', i + 1); if (j < 0) break; out.push(src.slice(i + 1, j)); i = j; continue }
    if ((c === '$' || c === '<' || c === '>') && src[i + 1] === '(' && src[i + 2] !== '(') {
      let depth = 0
      let j = i + 1
      for (; j < src.length; j++) {
        if (src[j] === '(') depth++
        else if (src[j] === ')' && --depth === 0) break
      }
      out.push(src.slice(i + 2, j))
      i = j
    }
  }
  return out
}

// ---- 읽기만 하는 명령인가 ----

const READ_ONLY = new Set(['cat', 'head', 'tail', 'less', 'more', 'wc', 'ls', 'tree', 'stat', 'file', 'diff', 'cmp', 'grep', 'egrep', 'fgrep', 'rg', 'ag',
  'echo', 'printf', 'pwd', 'test', '[', '[[', 'true', 'false', 'jq', 'basename', 'dirname', 'realpath', 'readlink', 'du', 'cut', 'tr', 'nl', 'column',
  'md5sum', 'md5', 'shasum', 'sha256sum', 'sha1sum', 'which', 'type', 'xxd', 'od', 'hexdump', 'strings', 'comm', 'paste', 'fold', 'rev', 'tac', 'look',
  'uniq', 'pbcopy', 'pbpaste', 'open', 'date', 'sleep', 'read', 'printenv', 'id', 'whoami', 'uname', 'hostname', 'ps', 'vitest', 'tsc', 'for', 'case', 'select'])
/** 일하는 파일을 바꾸지 않는 git 하위 명령 */
const GIT_READ = new Set(['status', 'diff', 'log', 'show', 'blame', 'ls-files', 'ls-tree', 'grep', 'rev-parse', 'rev-list', 'show-ref', 'for-each-ref', 'ls-remote',
  'add', 'commit', 'fetch', 'push', 'cat-file', 'shortlog', 'describe', 'remote', 'branch', 'tag', 'reflog', 'whatchanged', 'merge-base', 'name-rev',
  'check-ignore', 'config', 'help', 'version'])
/** 파일을 바꾸지 않는 gh 하위 명령 (네트워크만 쓴다). 내려받는 것만 뺀다 */
const GH_WRITE = [['pr', 'checkout'], ['repo', 'clone'], ['repo', 'sync'], ['release', 'download'], ['run', 'download'], ['gist', 'clone']]
/** 읽기만 하는 pnpm 스크립트 */
const PNPM_READ = new Set(['agent:about', 'agent:dev-status', 'agent:status', 'agent:rules'])
const WRAPPERS = new Set(['sudo', 'env', 'nice', 'time', 'nohup', 'exec', 'command', 'builtin', 'export', 'local', 'declare', 'readonly'])
/** 문법 낱말은 명령이 아니다 (if grep -q …; then …) */
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'while', 'until', 'do', 'done', '!', 'esac'])
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/

/** 앞의 문법 낱말 · VAR=값 · 감싸는 명령(sudo, env …)을 벗긴 낱말들 */
function strip(words) {
  let i = 0
  while (i < words.length && (KEYWORDS.has(words[i]) || ASSIGN.test(words[i]) || (WRAPPERS.has(words[i]) && words[i + 1] !== undefined && !words[i + 1].startsWith('-')))) i++
  return words.slice(i)
}
const assignments = (words) => words.filter((w) => ASSIGN.test(w)).map((w) => w.slice(w.indexOf('=') + 1))

/** 값을 받는 깃발을 건너뛰고 첫 낱말의 자리 */
function skipFlags(args, withValue) {
  let i = 0
  while (i < args.length && args[i].startsWith('-') && args[i] !== '-') i += withValue.includes(args[i]) ? 2 : 1
  return i
}

/** 파일 이름 목록을 내는 명령인가 (그 목록으로 고치면 목록이 어디까지인지 본다) */
export function isLister(words) {
  const w = strip(words)
  const [name = '', ...args] = w
  const base = name.split('/').pop()
  const has = (...f) => args.some((a) => f.includes(a) || f.some((x) => /^-[a-zA-Z]$/.test(x) && /^-[a-zA-Z]+$/.test(a) && a.includes(x[1])))
  if (['ls', 'find', 'fd', 'fdfind', 'cat', 'tree'].includes(base)) return true
  if (base === 'git') {
    const sub = args[skipFlags(args, ['-C', '-c', '--git-dir', '--work-tree'])]
    return sub === 'ls-files' || sub === 'ls-tree' || (sub === 'status' && has('--porcelain', '--short', '-s')) || ((sub === 'diff' || sub === 'show' || sub === 'log') && has('--name-only', '--name-status')) || (sub === 'grep' && has('-l', '-L', '--name-only', '--files-with-matches'))
  }
  if (['rg', 'grep', 'egrep', 'ag'].includes(base)) return has('-l', '-L', '--files', '--files-with-matches', '--files-without-match')
  return false
}

/** 파일 목록 명령에서 목록을 좁히는 경로 낱말들 (검색어 · 커밋 이름은 빼고) */
export function listerPaths(words) {
  const w = strip(words)
  const [name = '', ...args] = w
  const base = name.split('/').pop()
  const pos = (a, valued) => a.filter((x, k) => !x.startsWith('-') && !valued.includes(a[k - 1]))
  const afterDash = (a) => (a.includes('--') ? a.slice(a.indexOf('--') + 1) : [])
  if (base === 'git') {
    const i = skipFlags(args, ['-C', '-c', '--git-dir', '--work-tree'])
    const sub = args[i]
    const rest = args.slice(i + 1)
    if (sub === 'ls-files') return pos(rest, ['-x', '--exclude', '-X', '--exclude-from'])
    return afterDash(rest) // git grep · diff · log · show: -- 뒤만 경로다
  }
  if (['rg', 'grep', 'egrep', 'ag'].includes(base)) {
    const valued = ['--sort', '--sortr', '-j', '--threads', '-M', '--max-columns', '--max-depth', '--color', '--colors', '-e', '-f', '--regexp', '--file', '-g', '--glob', '-t', '--type', '-T', '--type-not', '-m', '--max-count', '-A', '-B', '-C', '--include', '--exclude', '--exclude-dir']
    const p = pos(args, valued)
    return args.some((a) => ['-e', '-f', '--regexp', '--file'].includes(a) || /^--(regexp|file)=/.test(a)) ? p : p.slice(1)
  }
  if (base === 'find') { const e = args.findIndex((a) => a.startsWith('-') || a === '(' || a === '!'); return args.slice(0, e < 0 ? args.length : e) }
  if (base === 'fd' || base === 'fdfind') return pos(args, ['-e', '--extension', '-t', '--type', '-E', '--exclude', '-d', '--max-depth', '-x', '--exec', '-X', '--exec-batch']).slice(1)
  return pos(args, [])
}

/** 다른 폴더에서 돌게 하는 깃발 (git -C x, pnpm --dir x, make -C x) */
const DIR_FLAGS = { git: ['-C', '--work-tree', '--git-dir'], make: ['-C', '--directory'] }
for (const n of ['pnpm', 'npm', 'yarn']) DIR_FLAGS[n] = ['-C', '--dir', '--prefix', '--cwd']
/** 그 깃발들의 값 (-C x · --dir=x · make -Cx) */
export function dirFlagValues(words) {
  const [name = '', ...args] = strip(words)
  const base = name.split('/').pop() ?? ''
  const flags = Object.hasOwn(DIR_FLAGS, base) ? DIR_FLAGS[base] : []
  return args.flatMap((a, k) => (flags.includes(args[k - 1]) ? [a]
    : [...flags.filter((f) => f.startsWith('--') && a.startsWith(`${f}=`)).map((f) => a.slice(f.length + 1)), ...(base === 'make' && /^-C./.test(a) ? [a.slice(2)] : [])]))
}

/** 값을 받는 깃발(-C apps/web)의 값을 뺀 낱말들 */
function dropFlagValues(args, withValue) {
  return args.filter((a, k) => !withValue.includes(a) && !withValue.includes(args[k - 1]) && !withValue.some((f) => f.startsWith('--') && a.startsWith(`${f}=`)))
}

/**
 * 명령 하나: { readOnly, targets, leafTargets?, stdinFiles?, rootWriter? }. targets는 보호 경로인지 볼 낱말들이다.
 * - 실행할 스크립트 파일(node scripts/ci/x.mjs)과 테스트 파일은 대상이 아니다: 보호 스크립트를 돌리는 것은 그 파일을 고치는 것이 아니다.
 * - cp · rsync · install · ln · tee는 받는 곳만 대상이다.
 * - xargs는 안의 명령으로 가른다. stdinFiles: 고칠 파일 이름을 앞 명령에서 받는다.
 * - rootWriter: 파일을 글로 적지 않고 고친다 (git apply, patch). 맨 위 · 보호 폴더 안에서 돌면 묻는다.
 */
export function classify(words) {
  const w = strip(words)
  const [name = '', ...args] = w
  const base = name.split('/').pop()
  if (base === 'git') {
    const targets = []
    let i = 0
    while (i < args.length && args[i].startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree'].includes(args[i]) ? 2 : 1
    const sub = args[i]
    targets.push(...args.slice(i + 1))
    if (sub === 'apply' || sub === 'am') return { readOnly: args.includes('--check') || args.includes('--stat'), targets, rootWriter: true }
    if (sub === 'reset' && !args.some((a) => ['--hard', '--merge', '--keep'].includes(a))) return { readOnly: true, targets }
    if (sub === 'restore' && args.includes('--staged') && !args.includes('--worktree') && !args.includes('-W')) return { readOnly: true, targets }
    return { readOnly: GIT_READ.has(sub), targets }
  }
  if (base === 'patch') return { readOnly: args.includes('--dry-run'), targets: args, rootWriter: true }
  if (base === 'gh') return { readOnly: !GH_WRITE.some(([a, b]) => args[0] === a && args[1] === b), targets: args }
  if (base === 'npx' || base === 'bunx') return classify(args.slice(skipFlags(args, ['-p', '--package'])))
  if (base === 'pnpm' || base === 'npm' || base === 'yarn') {
    // 어느 패키지에서 도는지(-C apps/web, --filter ./apps/web)는 고칠 대상이 아니다
    const flags = ['--filter', '-F', '-C', '--dir', '--workspace', '-w', '--prefix', '--cwd']
    const i = skipFlags(args, flags)
    const sub = args[i]
    if (['exec', 'dlx', 'x'].includes(sub)) return classify(args.slice(i + 1))
    if (['vitest', 'tsc', 'eslint', 'prettier'].includes(sub)) return classify(args.slice(i))
    const s = sub === 'run' ? args[i + 1] : sub
    return { readOnly: PNPM_READ.has(s), targets: dropFlagValues(args, flags) }
  }
  if (base === 'make') return { readOnly: false, targets: dropFlagValues(args, ['-C', '--directory', '-f', '--file', '--makefile']) }
  if (base === 'unzip') return { readOnly: args.some((a) => /^-[a-zA-Z]*[ltvZ]/.test(a)), targets: args, rootWriter: true }
  if (base === 'parallel') {
    const rest = args.slice(skipFlags(args, ['-j', '--jobs', '-a', '--arg-file', '-d', '-S', '--sshlogin']))
    const inner = classify(rest.slice(0, rest.includes(':::') ? rest.indexOf(':::') : rest.length))
    return { ...inner, stdinFiles: !inner.readOnly }
  }
  if (base === 'fd' || base === 'fdfind') {
    const e = args.findIndex((a) => ['-x', '--exec', '-X', '--exec-batch'].includes(a))
    if (e < 0) return { readOnly: true, targets: args }
    const inner = classify(args.slice(e + 1).filter((a) => a !== ';'))
    return { ...inner, stdinFiles: !inner.readOnly, selfList: args.slice(0, e) }
  }
  if (base === 'xargs') {
    const inner = classify(args.slice(skipFlags(args, ['-I', '-n', '-P', '-L', '-d', '-E', '-s', '-a'])))
    return { ...inner, stdinFiles: !inner.readOnly }
  }
  // BSD · macOS sed 의 `-i ''`(백업 없음)에서 빈 낱말은 파일이 아니다. 경로로 보면 저장소 맨 위가 되어 모든 sed -i 가 묻는다 (12/12 Mac 확인)
  if (base === 'sed') return { readOnly: !args.some((a) => /^-[a-zA-Z]*i/.test(a) || a.startsWith('--in-place')), targets: args.filter((a) => a !== '') }
  if (base === 'awk' || base === 'gawk') return { readOnly: !args.some((a, k) => a === '-i' && args[k + 1] === 'inplace'), targets: args }
  if (base === 'sort') return { readOnly: !args.some((a) => a === '-o' || a.startsWith('--output')), targets: args }
  if (base === 'prettier') return { readOnly: !args.some((a) => a === '--write' || a === '-w'), targets: args }
  if (base === 'eslint') return { readOnly: !args.some((a) => a.startsWith('--fix')), targets: args }
  if (base === 'tar') {
    const extract = args.some((a) => a === '-x' || a === '--extract' || a === '--get' || /^-?[a-wyzA-Z]*x/.test(a) && !a.startsWith('--'))
    return { readOnly: !extract, targets: args, rootWriter: extract }
  }
  if (base === 'find') {
    const e = args.findIndex((a) => ['-exec', '-execdir', '-ok', '-okdir'].includes(a))
    const firstExpr = args.findIndex((a) => a.startsWith('-') || a === '(' || a === '!')
    const where = args.slice(0, firstExpr < 0 ? args.length : firstExpr)
    const from = where.length ? where : ['.']
    const deletes = args.some((a) => ['-delete', '-fprint', '-fprint0', '-fprintf', '-fls'].includes(a))
    if (e < 0) return { readOnly: !deletes, targets: from }
    const rest = args.slice(e + 1)
    const end = rest.findIndex((a) => a === ';' || a === '+')
    const inner = classify(rest.slice(0, end < 0 ? rest.length : end))
    return { readOnly: inner.readOnly && !deletes, targets: [...from, ...inner.targets] }
  }
  if (['node', 'bun', 'deno', 'tsx', 'python', 'python3', 'bash', 'sh', 'zsh'].includes(base)) {
    // 스크립트 · 테스트 파일 낱말은 뺀다. -e · -c 의 글과 여기 문서 본문은 대상이다
    const testing = args.includes('--test')
    const targets = args.filter((a) => !/\.(mjs|cjs|js|ts|mts|py|sh|zsh)$/.test(a) && !(testing && !a.startsWith('-') && !/\s/.test(a)))
    return { readOnly: false, targets }
  }
  if (['cp', 'rsync', 'install', 'ln', 'mv'].includes(base)) {
    // 받는 곳만 고친다 (mv는 옮겨 가는 것도). 통째로 복사(-r · -a)가 아니면 받는 곳은 그 자리만 본다
    const t = args.findIndex((a) => a === '-t' || a === '--target-directory')
    const pos = args.filter((a, k) => !a.startsWith('-') && !(t >= 0 && k === t + 1))
    const dest = t >= 0 ? [args[t + 1] ?? ''] : pos.slice(-1)
    const sources = t >= 0 ? pos : pos.slice(0, -1)
    const recursive = base === 'rsync' || args.some((a) => /^-[a-zA-Z]*[rRa]/.test(a) || a === '--recursive' || a === '--archive')
    const moved = base === 'mv' ? sources : []
    // 폴더로 받으면 그 안에 같은 이름이 생긴다 (cp /tmp/AGENTS.md .)
    const into = dest.flatMap((d) => sources.map((x) => `${d.replace(/\/$/, '')}/${x.split('/').filter(Boolean).pop() ?? ''}`))
    return recursive ? { readOnly: false, targets: [...moved, ...dest, ...into] } : { readOnly: false, targets: moved, leafTargets: [...dest, ...into] }
  }
  if (base === 'zip') return { readOnly: false, targets: [], leafTargets: args.filter((a) => !a.startsWith('-')).slice(0, 1) }
  if (base === 'tee' || base === 'mkdir' || base === 'touch') return { readOnly: false, targets: [], leafTargets: args.filter((a) => !a.startsWith('-')) }
  return { readOnly: READ_ONLY.has(base), targets: args }
}

/**
 * 명령 글을 판정한다. 보호 경로를 고칠 수 있으면 그 까닭(글), 아니면 null.
 * cwdProtected: 셸이 이미 보호 폴더 안에 있다(상대 경로 쓰기도 보호 경로다). prefix: 셸이 선 자리의 저장소 기준 경로.
 */
/**
 * @param {string} command
 * @param {any} matches
 * @param {{ cwdProtected?: boolean, prefix?: string | null, cwd?: string | null, depth?: number }} [opts]
 * @returns {string | null}
 */
export function judgeCommand(command, matches, { cwdProtected = false, prefix = cwdProtected ? null : '', cwd = null, depth = 0 } = {}) {
  // $( … ) · `…` 안의 명령도 따로 판정한다 (echo "$(sed -i … AGENTS.md)")
  if (depth < 4) for (const sub of substitutions(command)) {
    const why = judgeCommand(sub, matches, { cwdProtected, prefix, cwd, depth: depth + 1 })
    if (why) return why
  }
  let inProtected = cwdProtected
  /** 셸이 선 자리의 저장소 기준 경로 ('' 맨 위, null 저장소 밖). 자리를 모르게 되면(cd "$X", cd -) 맨 위로 본다 */
  let at = prefix
  /** 셸이 선 자리의 절대 경로 (모르면 null) */
  let here = cwd ? matches.tidy(cwd) : prefix != null && matches.root ? (prefix ? `${matches.root}/${prefix}` : matches.root) : null
  /** 보호 경로를 담았을 수 있는 셸 변수가 있다 (F=.agents/x; for f in .agents/rules/*; … | while read f; F=$(git ls-files)) */
  let tainted = false
  /** 지금 자리에서 폴더로 좁히지 않은 고치기가 보호 경로에 닿을 수 있는가 (맨 위 · 보호 폴더의 위 폴더 · 보호 폴더 안) */
  const broad = () => inProtected || (at != null && (at === '' || matches(at, { prefix: '' })))
  /** 낱말들이 보호 경로가 아닌 폴더로 좁혀졌는가 (git ls-files apps/web/src/lib) */
  const scoped = (words) => listerPaths(words).some((x) => matches.narrows?.(x, { prefix: at, here }))
  /** 파일 목록을 내는 명령들이 폴더로 좁히지 않았는가 (git ls-files | grep -v x 는 좁히지 않았다) */
  const unscopedList = (cmds) => cmds.some((c) => isLister(c.words)) && !cmds.some((c) => isLister(c.words) && scoped(strip(c.words)))
  /** 치환 본문들 가운데 좁히지 않은 파일 목록이 있는가 ($(git ls-files) 는 맞고 $(date) · $(pgrep x) 는 아니다) */
  const unscopedSub = (word) => substitutions(word).some((body) => parse(body).some((pl) => unscopedList(real(pl))))
  const usesSub = (w) => /\$\(|`/.test(w)
  /** ( … ) · pushd 앞의 자리 (닫히면 · popd면 돌아간다) */
  /** @type {{ at: string | null, here: string | null, inProtected: boolean, sub: boolean }[]} */
  const saved = []
  /** @param {boolean} sub */
  const lastSaved = (sub) => { for (let k = saved.length - 1; k >= 0; k--) if (saved[k]?.sub === sub) return k; return -1 }
  for (const pipeline of parse(command)) {
    let mentioned = false
    for (const cmd of pipeline) {
      if (cmd.mark) {
        if (cmd.words[0] === '(') saved.push({ at, here, inProtected, sub: true })
        else { const k = lastSaved(true); const top = k >= 0 ? saved.splice(k)[0] : undefined; if (top) ({ at, here, inProtected } = top) }
        continue
      }
      const ctx = { prefix: at, here }
      const before = real(pipeline.slice(0, pipeline.indexOf(cmd)))
      const unscopedBefore = broad() && unscopedList(before)
      for (const v of assignments(cmd.words)) if (matches(v, ctx) || (usesSub(v) && broad() && unscopedSub(v))) tainted = true
      const words = strip(cmd.words)
      if (words[0] === 'popd') { const k = lastSaved(false); const top = k >= 0 ? saved.splice(k, 1)[0] : undefined; if (top) ({ at, here, inProtected } = top); continue }
      if (words[0] === 'pushd') saved.push({ at, here, inProtected, sub: false })
      if (words[0] === 'cd' || words[0] === 'pushd') {
        const to = words[1] ?? '~'
        const abs = to.startsWith('/') || to.startsWith('~')
        if (to === '-' || /[$`]/.test(to)) {
          // 갈 곳을 모른다: 맨 위로 보고, 글에 보호 경로가 보이면 그 안으로 본다
          here = null
          at = ''
          inProtected = matches(to, ctx, true)
          continue
        }
        if (abs) here = matches.tidy(to)
        else if (here != null) here = path.posix.normalize(path.posix.join(here, to))
        if (here != null) at = matches.repoRel(here)
        else if (at != null) { at = path.posix.normalize(path.posix.join(at, to)).replace(/^\.$/, ''); if (at.startsWith('..')) at = '' }
        if (at != null) inProtected = at !== '' && matches(at, { prefix: '' }, true)
        else inProtected = here != null ? matches(here, ctx, true) : matches(to, ctx, true) || (!abs && inProtected)
        continue
      }
      // bash -c '…' 의 글도 명령으로 판정한다
      if (['bash', 'sh', 'zsh'].includes(words[0]) && words.includes('-c')) {
        const why = depth < 4 && judgeCommand(words[words.indexOf('-c') + 1] ?? '', matches, { cwdProtected: inProtected, prefix: at, cwd: here, depth: depth + 1 })
        if (why) return why
      }
      if (cmd.words[0] === 'for' && cmd.words.slice(2).some((x) => matches(x, ctx) || (usesSub(x) && broad() && unscopedSub(x)))) { tainted = true; continue }
      if (words[0] === 'read' && (mentioned || unscopedBefore)) { tainted = true; continue }
      const bad = cmd.redirects.find((r) => !/^\/dev\//.test(r) && (matches(r, ctx) || inProtected && !r.startsWith('/') && !r.startsWith('~') || tainted && r.includes('$')))
      if (bad) return `보호 경로에 쓰기(> ${bad})`
      const c = classify(cmd.words)
      const hits = inProtected || c.targets.some((t) => matches(t, ctx)) || (c.leafTargets ?? []).some((t) => matches(t, { ...ctx, leaf: true }))
        // 워크트리 세션: 다른 폴더에서 돌게 하는 깃발이 워크트리 밖을 가리킬 수 있으면 센다 (git -C <본 저장소> checkout -- .)
        || (!!matches.outside && dirFlagValues(cmd.words).some((d) => matches.outside(d, ctx)))
      if (hits) mentioned = true
      if (c.readOnly) continue
      if (hits) return `보호 경로를 고칠 수 있는 명령(${words[0]})`
      const all = [...c.targets, ...(c.leafTargets ?? [])]
      if (tainted && all.some((t) => t.includes('$'))) return `보호 경로를 담았을 수 있는 변수로 고치는 명령(${words[0]})`
      // 파일 이름을 치환으로 받아 고친다 (sed -i … $(git ls-files)): 폴더로 좁히지 않았으면 묻는다
      if (broad() && all.some((t) => usesSub(t) && unscopedSub(t))) return `저장소 파일 목록으로 고칠 수 있는 명령(${words[0]})`
      if (c.rootWriter && broad()) return `저장소 파일을 통째로 고칠 수 있는 명령(${words[0]})`
      // 파일 이름을 앞 명령에서 받아 고친다 (… | xargs sed -i): 앞이 보호 경로를 내거나, 폴더로 좁히지 않았으면 묻는다
      if (c.stdinFiles && (mentioned || unscopedBefore || (c.selfList && broad() && !scoped([words[0], ...c.selfList])))) return `보호 경로를 파이프로 받아 고칠 수 있는 명령(${words.join(' ').slice(0, 40)})`
    }
  }
  return null
}

// ---- 셸 샌드박스 (명세 117) ----

/** 관리 설정 파일. 여기서 샌드박스를 끄면 저장소 설정보다 앞선다 */
const MANAGED = process.platform === 'darwin' ? '/Library/Application Support/ClaudeCode/managed-settings.json' : '/etc/claude-code/managed-settings.json'

/** 이 훅을 부른 Claude Code가 시작한 때(ms). 부모 프로세스를 거슬러 찾고, 없으면 null (리눅스의 /proc) */
function claudeStart(proc, pid) {
  const boot = Number(/^btime (\d+)$/m.exec(fs.readFileSync(path.join(proc, 'stat'), 'utf8'))?.[1])
  for (let at = pid; at > 0;) {
    // `번호 (이름) 상태 부모 …`: 이름에 빈칸과 괄호가 올 수 있어 마지막 `)`에서 나눈다. 22번째 칸이 시작한 때(1/100초)
    const stat = fs.readFileSync(path.join(proc, String(at), 'stat'), 'utf8')
    const end = stat.lastIndexOf(')')
    const rest = stat.slice(end + 2).split(' ')
    if (stat.slice(stat.indexOf('(') + 1, end) === 'claude') return (boot + Number(rest[19]) / 100) * 1000
    at = Number(rest[1])
  }
  return null
}

/**
 * 파일까지 가는 길의 모든 폴더와 링크가 바뀐 때(ms). 전부터 있던 프로그램도 도는 중에 링크나 폴더 이름을 바꾸어 PATH에 놓을 수 있다 (12/30 독립 검토).
 * 폴더는 담긴 것이 바뀌어도 때가 바뀌므로, 도는 중에 다른 프로그램을 설치한 세션도 꺼진 것으로 본다 (묻는 쪽)
 */
function pathTimes(file) {
  const times = []
  for (let at = path.resolve(file), hops = 0; hops < 40; hops++) {
    let link
    for (let p = at; p !== path.dirname(p); p = path.dirname(p)) {
      const st = fs.lstatSync(p)
      times.push(st.ctimeMs)
      if (st.isSymbolicLink()) link = p
    }
    if (!link) return times
    at = path.join(path.resolve(path.dirname(link), fs.readlinkSync(link)), path.relative(link, at))
  }
  return [Infinity]
}

/** 실행할 수 있는 파일인가. 파일만 있고 실행 권한이 없으면 Claude Code는 샌드박스를 켜지 않고 명령을 그냥 돌린다 (12/29 시험) */
const runs = (f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile() } catch { return false } }

/**
 * 클라우드 세션(리눅스 컨테이너)의 샌드박스가 켜졌는가 (12/29 시험).
 * Claude Code는 시작할 때 bwrap과 socat이 있어야 샌드박스를 켠다. 도는 중에 설치하면 다시 시작할 때까지 명령이 그냥 돈다.
 * 그래서 두 프로그램이 Claude Code보다 먼저 있었을 때만 믿는다. 클라우드 환경의 설치 스크립트가 시작 전에 설치한다
 */
export function cloudSandbox({ env = process.env, proc = '/proc', pid = process.pid } = {}) {
  if (env.CLAUDE_CODE_REMOTE !== 'true') return false
  try {
    const began = claudeStart(proc, pid)
    return began !== null && ['bwrap', 'socat'].every((name) => {
      const at = (env.PATH ?? '').split(':').filter(Boolean).map((d) => path.join(d, name)).find(runs)
      return !!at && pathTimes(at).every((t) => t < began)
    })
  } catch { return false }
}

/**
 * 이 세션의 셸 샌드박스가 켜져 있는가. 확실할 때만 참이다 (모르면 꺼진 것으로 보고 글자 보기로 판정한다).
 * - macOS(Seatbelt는 늘 있다)와, 샌드박스가 켜진 것을 확인한 클라우드 세션(cloudSandbox)에서만 믿는다. 다른 곳은 샌드박스가 못 뜨고 그냥 돌 수 있다.
 * - 저장소 설정이 켜 두어야 한다. 다른 설정 파일(로컬 · 워크트리 · 사용자 · 관리)이 끄거나 읽히지 않으면 꺼진 것으로 본다.
 *   `/sandbox`로 끄면 settings.local.json에 적힌다. 명령줄 `--settings`로 끈 것은 알 수 없다.
 * - seen: 읽은 다른 설정 파일들을 담아 준다 (그 파일들의 제외 목록도 합쳐 보려고).
 * @param {any} settings
 * @param {{ root: string, cwd?: string, home?: string, platform?: string, managed?: string, seen?: any[], cloud?: () => boolean }} o
 */
export function sandboxOn(settings, { root, cwd = root, home = os.homedir(), platform = process.platform, managed = MANAGED, seen = [], cloud = cloudSandbox }) {
  if (settings?.sandbox?.enabled !== true || !(platform === 'darwin' || (platform === 'linux' && cloud()))) return false
  // launcher-settings.json: 클라우드가 세션마다 넣는 설정
  const files = [path.join(root, '.claude/settings.local.json'), ...['settings.json', 'settings.local.json', 'launcher-settings.json'].map((f) => path.join(home, '.claude', f)), managed]
  const m = /^\.claude\/worktrees\/([^/]+)(\/|$)/.exec(path.relative(root, cwd).split(path.sep).join('/'))
  if (m) for (const name of ['settings.json', 'settings.local.json']) files.push(path.join(root, '.claude/worktrees', m[1] ?? '', '.claude', name))
  // 관리 설정은 옆의 managed-settings.d/*.json으로 나누어 적을 수도 있다
  const parts = managed.replace(/\.json$/, '.d')
  try { files.push(...fs.readdirSync(parts).filter((f) => f.endsWith('.json')).map((f) => path.join(parts, f))) } catch (e) { if (e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') return false }
  for (const file of files) {
    let text
    try { text = fs.readFileSync(file, 'utf8') } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') continue; return false }
    try {
      const other = JSON.parse(text)
      if (other?.sandbox?.enabled === false) return false
      seen.push(other)
    } catch { return false }
  }
  return true
}

/**
 * 이 명령이 샌드박스 밖에서 돌 수 있는가. 넓게 잡는다 (밖으로 나갈 수 있으면 참).
 * - 밖으로 낸 재시도: 도구 입력에 dangerouslyDisableSandbox가 온다 (12/19 훅 입력으로 확인).
 * - 제외한 명령(sandbox.excludedCommands): 이 표시 없이 온다. 명령 글 어디든 그 낱말 차례가 보이면 밖으로 본다
 *   (따옴표 · 백슬래시를 뗀 글에서 찾는다. `cd x && gh …`처럼 실제로는 안에서 도는 꼴도 밖으로 본다).
 */
export function leavesSandbox(toolInput, excluded) {
  const flag = toolInput?.dangerouslyDisableSandbox
  if (flag !== undefined && flag !== null && flag !== false) return true
  // 줄 잇기(백슬래시 + 줄바꿈)는 셸이 붙여 읽는다: `g\<줄바꿈>h`는 gh다
  const text = String(toolInput?.command ?? '').replace(/\\\r?\n/g, '').replace(/["'\\]/g, '')
  return (Array.isArray(excluded) ? excluded : []).some((pattern) => {
    const words = String(pattern).replace(/\s*\*$/, '').trim().split(/\s+/).filter(Boolean)
    if (!words.length) return true
    const body = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')
    return new RegExp(`(^|[^\\w.-])${body}(?![\\w.:-])`).test(text)
  })
}

/**
 * 셸이 선 자리가 본 저장소의 세션 워크트리(.claude/worktrees/<이름>/) 안이면 그 워크트리의 저장소 기준 경로, 아니면 null.
 * @param {string} root @param {string} cwd @returns {string | null}
 */
export function worktreeOf(root, cwd) {
  const m = /^\.claude\/worktrees\/([^/]+)(\/|$)/.exec(path.relative(root, cwd).split(path.sep).join('/'))
  return m && m[1] !== '..' ? `.claude/worktrees/${m[1]}` : null
}

/**
 * 훅 입력(JSON) → 훅 출력(JSON) 또는 null(그대로 진행). sandbox: 샌드박스가 켜졌는지 (시험이 정한다. 없으면 설정 파일에서 읽는다)
 * @param {any} input
 * @param {{ root?: string, home?: string, sandbox?: boolean }} [o]
 */
export function decide(input, { root = process.env.CLAUDE_PROJECT_DIR || path.resolve(HERE, '../..'), home = os.homedir(), sandbox } = {}) {
  if (input?.tool_name !== 'Bash') return null
  const command = String(input.tool_input?.command ?? '')
  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'))
  // 샌드박스 안에서 도는 명령: 보호 경로 쓰기는 운영체제가 막는다. 묻지 않는다
  // 제외 목록은 설정 파일마다의 것을 합쳐 본다 (Claude Code가 목록을 합친다)
  /** @type {any[]} */
  const seen = []
  const on = sandbox ?? sandboxOn(settings, { root, cwd: input.cwd ? path.resolve(input.cwd) : root, home, seen })
  const excluded = [settings, ...seen].flatMap((s) => (Array.isArray(s?.sandbox?.excludedCommands) ? s.sandbox.excludedCommands : []))
  if (on && !leavesSandbox(input.tool_input, excluded)) return null
  const paths = protectedFromAsk(settings.permissions?.ask)
  const cwd = input.cwd ? path.resolve(input.cwd) : root
  /** 셸이 base 저장소의 어디에 섰는가: 저장소 기준 경로(밖이면 null)와 보호 폴더 안인지 */
  const standing = (base) => {
    const rel = path.relative(base, cwd)
    const inRepo = !rel.startsWith('..') && !path.isAbsolute(rel)
    const posix = rel.split(path.sep).join('/')
    const cwdProtected = (inRepo && !!posix && paths.some((p) => !p.startsWith('~') && (posix === p || posix.startsWith(`${p}/`))))
      || paths.some((p) => p.startsWith('~') && tidy(cwd, home).startsWith(p.toLowerCase()))
    return { cwdProtected, prefix: inRepo ? posix : null }
  }
  const wt = worktreeOf(root, cwd)
  let why
  if (wt) {
    // 워크트리 세션: 워크트리 안의 경로는 워크트리를 맨 위로 보고 잰다
    const inside = path.join(root, wt)
    why = judgeCommand(command, makeMatcher(paths, { home, root: inside, anyCase: true }), { ...standing(inside), cwd })
      // 워크트리 밖(본 저장소 · 다른 워크트리)을 가리키는 경로는 본 저장소를 맨 위로 보고 잰다. 워크트리 안은 위에서 봤다
      ?? judgeCommand(command, makeMatcher(paths, { home, root, skip: wt, anyCase: true }), { cwdProtected: false, prefix: path.relative(root, cwd).split(path.sep).join('/'), cwd })
  } else {
    why = judgeCommand(command, makeMatcher(paths, { home, root }), { ...standing(root), cwd })
  }
  return why && ask(`${why}: 보호 영역은 사용자의 허락이 있어야 고칩니다 (개발 원칙 「허락 없이 고치지 않는 것」)`)
}

const ask = (reason) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: reason } })

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let out
  try {
    out = decide(JSON.parse(fs.readFileSync(0, 'utf8') || '{}'))
  } catch (e) {
    // 판정하지 못하면 묻는다 (조용히 지나가지 않게)
    out = ask(`보호 경로 훅이 명령을 판정하지 못했습니다: ${e instanceof Error ? e.message : e}`)
  }
  if (out) process.stdout.write(JSON.stringify(out))
  process.exit(0)
}
