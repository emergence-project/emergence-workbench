/**
 * 명령 판정의 경로를 글자와 실제 자리 둘 다로 본다 (11/27 앱 전체 보안 검토). 판정(commandKind)은 글자로 경로를 읽는데,
 * 프로젝트에 든 링크(notes/k → ~/.ssh/id_ed25519 · h → .git/hooks)는 글자와 다른 곳을 가리킨다.
 * 셸의 cd 와 읽기 도구는 .. 를 글자로 풀고(notes/in/../..), 파일을 여는 커널은 링크를 따라간 뒤 푼다. 그래서 둘 다 안이어야 안이다
 * (실제 자리만 보면 링크 뒤의 .. 로 글자상 밖이 지나갔다: 별도 검토).
 * 무늬(* ?)는 펼치지 않고, 아주 긴 경로와 너무 많은 경로는 보지 않고 밖으로 본다: 판정은 서버에서 바로 돌아 오래 걸리면 앱이 멈춘다.
 * 무늬 · 셸의 다른 꼴로 비켜 가는 것은 OS 격리가 막을 몫이다.
 * noGit: git 내부(.git 아래)는 작업 폴더로 치지 않는다 (훅 · 설정은 git이 실행한다). .git 에 맞을 수 있는 무늬도 그렇게 본다
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { foldPath } from '@rw/core'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'

/**
 * 절대 경로 글(.. 를 풀기 전)이 실제로 가리키는 자리: 마디마다 링크를 따라가고 .. 는 지금 실제 자리에서 올라간다.
 * 없는 마디부터는 글자 그대로. 대상이 없는(끊긴) 링크는 어디를 가리킬지 몰라 null
 */
export function realPlace(raw: string): string | null {
  // 너무 긴 글은 보지 않는다(판정은 서버에서 바로 돈다): 어디인지 모르는 것으로
  if (raw.length > MAX_CHARS) return null
  // 윈도우: C:\… 로 시작하고 \ 와 / 를 함께 쓴다
  const drive = /^([A-Za-z]:)[\\/]/.exec(raw)
  const segs = raw.slice(drive?.[0].length ?? 0).split(process.platform === 'win32' ? /[\\/]/ : '/').filter((x) => x && x !== '.')
  if (segs.length > MAX_SEGS) return null
  let cur = drive ? `${drive[1]}${path.sep}` : '/'
  for (const seg of segs) {
    if (seg === '..') { cur = path.dirname(cur); continue }
    const p = cur.endsWith(path.sep) ? cur + seg : cur + path.sep + seg
    let link = false
    try { link = fs.lstatSync(p).isSymbolicLink() } catch { cur = p; continue }
    if (!link) { cur = p; continue }
    try { cur = fs.realpathSync.native(p) } catch { return null }
  }
  return cur
}
const MAX_CHARS = 4096
const MAX_SEGS = 256
/** 한 판정에서 실제 파일로 볼 경로 수의 한도: 넘으면 밖으로 (묻는다) */
const MAX_KEYS = 2000

/** 셸 무늬 한 마디가 .git 에 맞을 수 있는지 (* ? [..]). 다 읽지 못하는 꼴(zsh 의 ( ) · [[:class:]])은 맞을 수 있다고 본다 */
export function globHitsGit(seg: string): boolean {
  if (!/[*?[(]/.test(seg)) return seg.toLowerCase() === '.git'
  // 셸은 점으로 시작하는 이름을 무늬의 첫 글자가 점(이나 [ ] · zsh 의 ( ))일 때만 맞춘다: * · ?git 은 .git 을 펼치지 않는다
  if (!/^[.[(]/.test(seg) || (seg.startsWith('(') && !seg.includes('.'))) return false
  if (/[(]|\[\[:|\\/.test(seg)) return true
  const name = '.git'
  // 낱자 단위 DP: 무늬 길이 × 4 (되짚기 없음)
  let at = new Set([0])
  for (let i = 0; i < seg.length && at.size; i++) {
    const ch = seg[i]!
    const next = new Set<number>()
    if (ch === '*') { const lo = Math.min(...at); for (let j = lo; j <= name.length; j++) next.add(j); at = next; continue }
    let hit: (c: string) => boolean
    if (ch === '?') hit = () => true
    else if (ch === '[' && seg.indexOf(']', i + 2) > 0) {
      const close = seg.indexOf(']', i + 2)
      const body = seg.slice(i + 1, close)
      const neg = /^[!^]/.test(body)
      const set = body.replace(/^[!^]/, '')
      hit = (c) => {
        let inSet = false
        for (let k = 0; k < set.length; k++) {
          if (set[k + 1] === '-' && k + 2 < set.length) { if (c.toLowerCase() >= set[k]!.toLowerCase() && c.toLowerCase() <= set[k + 2]!.toLowerCase()) inSet = true; k += 2 }
          else if (set[k]!.toLowerCase() === c.toLowerCase()) inSet = true
        }
        return inSet !== neg
      }
      i = close
    } else hit = (c) => c.toLowerCase() === ch.toLowerCase()
    for (const j of at) if (j < name.length && hit(name[j]!)) next.add(j + 1)
    at = next
  }
  return at.has(name.length)
}

/**
 * 루트에서 본 상대 경로에 git 내부 마디가 있는지: .git(이나 그에 맞을 수 있는 무늬) 마디이고, 그 자리에 실제로 .git 이 있을 때.
 * (sed 's/.git/x/' 의 s/.git 처럼 .git 이 없는 곳의 글자는 git 내부가 아니다. 맥 · 윈도우는 대소문자를 가리지 않는다)
 */
function inGit(root: string, x: string): boolean {
  const segs = path.relative(root, x).split(path.sep)
  return segs.some((seg, i) => {
    if (!globHitsGit(seg)) return false
    const parent = realPlace(path.join(root, ...segs.slice(0, i)))
    try { return !!parent && !!fs.lstatSync(path.join(parent, '.git')) } catch { return false }
  })
}

/**
 * commandKind 의 inside 로 줄 판정: 글자로 푼 경로와 실제 자리가 모두 roots 안인지 (roots 는 적힌 대로와 실제 경로 둘 다).
 * noGit 이면 .git 아래(그 자리에 있든 없든)는 안으로 치지 않는다. 같은 글은 한 번만 본다
 */
export function placer(roots: string[], o: { noGit?: boolean } = {}): (abs: string, raw?: string) => boolean {
  const literal = roots.map((r) => path.resolve(r))
  const real = literal.map((r) => realPlace(r) ?? r)
  const fits = (set: string[], x: string) => set.some((r) => isInside(r, x) && !(o.noGit && inGit(r, x)))
  const seen = new Map<string, boolean>()
  return (abs, raw) => {
    const key = raw ?? abs
    let v = seen.get(key)
    if (v === undefined) {
      if (seen.size >= MAX_KEYS) return false
      const at = realPlace(key)
      v = fits([...literal, ...real], path.resolve(abs)) && !!at && fits(real, at)
      seen.set(key, v)
    }
    return v
  }
}

/** 견주는 꼴: 맥 · 윈도우의 디스크는 대소문자를 가리지 않는다 (아직 없는 열쇠 폴더의 이름도 견준다) */
const fold = (p: string) => { const s = p.normalize('NFC'); return process.platform === 'linux' ? s : s.toLowerCase() }
/** a가 b 안이거나 같은가. 뿌리(/)는 모두를 품는다 (isInside는 뿌리를 품지 않는 것으로 본다) */
export const within = (a: string, b: string): boolean => b === path.parse(b).root || isInside(fold(b), fold(a))

/** 대화를 연 때의 실제 자리(roots) 가운데 지금도 그 자리인 것 (명세 138): 그사이 다른 곳을 가리키게 된 폴더는 판정의 뿌리로 쓰지 않는다 */
export const fixedRoots = (roots: string[]): string[] => roots.filter((r) => realPlace(r) === r)
/** 읽는 도구의 판정이 쓸 뿌리. 벽(open)이 선 대화는 연 때의 자리에 그대로 있는 폴더만: 작업 폴더(repo)도 벽이 연 자리일 때만 */
export function readRoots(repo: string, readable: string[], open?: string[]): string[] {
  if (!open) return [repo, ...readable]
  const roots = fixedRoots([...open, ...readable]), at = realPlace(path.resolve(repo))
  return at && roots.includes(at) ? [repo, ...roots] : roots
}

/** 있는 마디까지는 디스크에 적힌 이름(대소문자)으로, 없는 마디부터는 글자 그대로 */
function onDisk(place: string): string {
  const rest: string[] = []
  for (let at = place; ; at = path.dirname(at)) {
    try { return path.join(fs.realpathSync.native(at), ...rest) } catch { if (path.dirname(at) === at) return place }
    rest.unshift(path.basename(at))
  }
}

/** 이름 하나가 .git 으로 열릴 수 있는지: 대소문자 · 호환 글자 · 보이지 않는 글자(HFS+ 는 없는 것으로 친다)를 가리지 않는다. 무늬는 글자다 (쓰기 도구는 펼치지 않는다) */
const isGitName = (seg: string) => foldPath(seg.replace(/\p{Default_Ignorable_Code_Point}/gu, '')) === '.git'

/** 파일 쓰기 도구가 쓸 자리 (저장소 기준, / 로 나눔). file = 실제 파일, all = 적힌 글자와 실제 자리를 모두 (잡은 파일 · 보호 경로는 all 로 견준다) */
export interface WritePlace { file: string; all: string[] }

/**
 * 파일 쓰기 도구의 경로 칸(paths)이 실제로 가리키는 자리. 저장소 밖이거나 git 내부거나 어디인지 모르면 null (막는다).
 * 글자(path.resolve)만 보면 .GIT/hooks/x · 링크 · 하위 저장소의 .git 이 지나갔다 (할 일 103). 도구마다 경로를 읽는 법이 달라 셋을 다 본다:
 * 글자로 푼 자리, 그 자리에서 링크를 따라간 곳, .. 를 풀기 전 글에서 링크를 따라간 곳. 앞뒤 빈칸을 떼는 것과 ~ 를 홈으로 푸는 것도 함께 본다.
 * 명령 판정의 noGit 을 쓰지 않는 까닭: 그것은 이름을 셸 무늬로 읽고 .git 이 이미 있을 때만 막는다. 여기서는 (.)photo 가 보통 이름이고 새로 만드는 sub/.git 도 막는다.
 * 판정한 뒤 쓰기 전에 바뀐 링크, 이미 있는 하드 링크는 보지 못한다
 */
export function writePlace(repo: string, paths: string[]): WritePlace | null {
  const given = [...new Set(paths.filter(Boolean))]
  const root = path.resolve(repo)
  const realRoot = realPlace(root)
  if (!given.length || !realRoot) return null
  const diskRoot = onDisk(realRoot)
  const relOf = (base: string, at: string) => (at !== base && isInside(base, at) ? path.relative(base, at).split(path.sep).join('/') : null)
  const found: WritePlace[] = []
  for (const p of given) {
    const typed = relOf(root, path.resolve(root, p))
    if (!typed) return null
    let file = ''
    const all = [typed]
    for (const x of new Set([p, p.trim()].map((s) => s.replace(/^~(?=\/|$)/, os.homedir())))) {
      const abs = path.resolve(root, x)
      const raw = path.isAbsolute(x) ? x : `${root}/${x}`
      const [lexical, followed, asOpened] = [relOf(root, abs), realPlace(abs), realPlace(raw)]
      if (!lexical || !followed || !asOpened) return null
      const real = relOf(diskRoot, onDisk(followed))
      const opened = relOf(diskRoot, onDisk(asOpened))
      if (!real || !opened) return null
      // 디스크의 이름이 풀어 쓴 한글(NFD)이어도 적힌 글자와 같은 이름이면 적힌 대로 잡는다 (git diff 가 주는 이름과 같게)
      const same = real.normalize('NFC') === lexical.normalize('NFC') ? lexical : real
      file ||= same
      all.push(lexical, same, opened)
    }
    if (all.some((r) => r.split('/').some(isGitName))) return null
    found.push({ file, all })
  }
  // 경로 칸이 서로 다른 곳을 가리키면 도구가 어느 칸에 쓸지 모른다
  const [first] = found
  if (!first || found.some((f) => f.file !== first.file)) return null
  return { file: first.file, all: [...new Set([first.file, ...found.flatMap((f) => f.all)])] }
}

/** 환경의 벽 (명세 138) 밖을 파일 도구로 읽으려 할 때의 거절: 묻지 않는다. 폴더는 사용자가 설정에서 더한다 */
export const wallDenied = (abs: string): { kind: 'deny'; reason: string; message: string } => ({
  kind: 'deny', reason: t(`이 대화의 환경에 없는 폴더라 읽지 않습니다. 설정 › 에이전트 › 환경에서 추가할 수 있습니다: ${abs}`, `Not a folder of this conversation's environment, so it is not read. You can add it in Settings › Agents › Environments: ${abs}`),
  message: `${abs} is outside the folders this conversation may read (its work folder, the folders of its environment and tool folders). Shell commands cannot read it either. Do not try another way. If you need it, call env_request with the folder and the reason, and go on with other work; the user answers on a card.`,
})
/** 벽 안에서 찾는 Glob 무늬가 별표 뒤에서 위 폴더로 나가거나 중괄호 안에 다른 뿌리를 적지 않았는가 */
export const wallGlob = (pattern: string): boolean => { const wild = pattern.search(/[*?[{]/); return wild < 0 || !/(^|\/|[{,])(\.\.|~)(\/|[},]|$)|[{,]\//.test(pattern.slice(wild)) }

/** 폴더 밖 읽기 카드의 까닭. 앱 고치기 대화는 등록한 프로젝트도 묻고 읽는다: 막은 까닭은 작업 폴더 밖이라서다 (명세 125) */
export const outsideRead = (app: boolean, abs: string) => app
  ? t(`이 대화의 작업 폴더 밖 읽기: ${abs}`, `Read outside this conversation's work folder: ${abs}`)
  : t(`등록한 폴더 밖 읽기: ${abs}`, `Read outside registered folders: ${abs}`)
