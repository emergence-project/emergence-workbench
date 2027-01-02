import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isProtected, shellSegments, shellWords } from '@rw/core'

/** 한 줄에서 보는 대상 · 파일 · 바이트의 끝: 서버가 멈춰 기다리는 검사라, 넘으면 묻는다 */
const MAX_TARGETS = 20
const MAX_FILES = 2000
const MAX_BYTES = 64 * 1024 * 1024

/**
 * git으로 그대로 되살릴 수 있는 지우기인가 (12/14 피드백 15:40 「git으로 되돌릴 수 있으면 자동 모드에서는 묻지 말고 진행」).
 * 줄 전체가 rm · git rm 만으로 되어 있고, 지우는 것이 모두 이 저장소 안의, 마지막 커밋과 내용이 같은 파일(폴더면 그 안이 모두 그렇다)일 때만 참이다.
 * 확실하지 않으면 거짓(지금처럼 묻는다): 변수 · 치환 · 글로브 · 돌려보내기 · 파이프 · 다른 명령이 섞인 줄, 옵션을 모르는 것, git이 모르거나 무시하는 파일,
 * 커밋 안 한 변경, 안에 .git 을 품은 폴더, 저장소 밖 · .git 안, git 명령이 실패한 경우.
 * protectedList: 앱 고치기 대화의 보호 목록. 지우는 것이 보호 경로이거나 보호 경로를 품은 폴더면 거짓이다(보호 영역은 사용자 허락으로만 고친다, 12/20 검토). null(목록을 읽지 못함)이면 늘 거짓
 * git은 색인과 커밋의 목록만 읽고, 내용은 앱이 직접 해시해 견준다: git status 는 저장소 설정의 clean 필터를 격리 밖에서 돌릴 수 있다 (12/9 결정의 까닭, 12/23)
 */
export function restorableDelete(cmd: string, repo: string, protectedList?: readonly string[] | null): boolean {
  if (protectedList === null) return false
  const found = deletePaths(cmd, repo)
  if (!found || (protectedList && found.some((x) => touchesProtected(x.rel, protectedList)))) return false
  try { return sameAsCommit(fs.realpathSync(repo), found.map((x) => x.rel)) } catch { return false }
}

/**
 * 한 줄의 rm · git rm 이 지우는 것을 셸과 똑같이 읽을 수 있으면 저장소 안의 경로들(abs · rel), 아니면 undefined.
 * restorableDelete(묻지 않고 지우기)와 heavyFacts(무거운 카드의 「삭제」 상자 · 버튼 한 번 허락, 12/25)가 함께 쓴다
 */
export function deletePaths(cmd: string, repo: string): { abs: string; rel: string }[] | undefined {
  // 셸이 글자 그대로 읽는 글자만 받는다. 나머지(따옴표 · 글로브 · zsh의 =이름 과 ^무늬 · 보통 빈칸과 탭이 아닌 빈칸)는 셸과 이 검사가 다르게 읽을 수 있다 (12/14 · 12/23 검토)
  if (!/^[\p{L}\p{M}\p{N}_@%+:,./ \t;&-]+$/u.test(cmd) || /(^|[^&])&($|[^&])/.test(cmd) || /&&(&|\s*$)/.test(cmd)) return undefined
  // 앞에서 cd 로 옮겼을 수 있어(대화의 셸은 차례 사이에 자리를 기억한다) 상대 경로는 줄이 저장소로 cd 하고 시작할 때만 받는다 (검토 3)
  let base = ''
  const lead = /^cd\s+(\/[^\s;&]+)\s*&&\s*/.exec(cmd)
  if (lead) { base = lead[1]!; cmd = cmd.slice(lead[0].length) }
  if (hasDots(base)) return undefined
  const targets = deleteTargets(cmd)
  if (!targets || targets.length > MAX_TARGETS) return undefined
  try {
    const root = fs.realpathSync(repo)
    const cwd = base ? fs.realpathSync(base) : ''
    const out = new Map<string, string>()
    for (const target of targets) {
      // . · .. 조각과 끝의 / 는 받지 않는다: 링크 뒤의 .. 는 링크 너머로 가고, 폴더 링크 끝의 / 는 링크가 가리키는 곳을 지운다 (검토 1 · 2). : 로 시작하는 git 경로 마법도
      if (target.endsWith('/') || hasDots(target) || target.startsWith(':')) return undefined
      if (!path.isAbsolute(target) && !cwd) return undefined
      const abs = path.resolve(cwd || root, target)
      const rel = path.relative(root, abs)
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).some(isGitDir)) return undefined
      // 지우는 대상까지 가는 길에 링크가 하나도 없어야 한다 (대상 자체가 링크면 링크만 지워지고 git이 되살린다)
      if (fs.realpathSync(path.dirname(abs)) !== path.dirname(abs)) return undefined
      out.set(rel.split(path.sep).join('/'), abs)
    }
    return [...out].map(([rel, abs]) => ({ abs, rel }))
  } catch { return undefined }
}

/** 줄의 rm · git rm 이 지우는 것들. 다른 명령이나 모르는 옵션이 있으면 undefined */
function deleteTargets(cmd: string): string[] | undefined {
  const targets: string[] = []
  for (const seg of shellSegments(cmd).map((s) => s.trim()).filter(Boolean)) {
    const w = shellWords(seg)
    const skip = w[0] === 'rm' ? 1 : w[0] === 'git' && w[1] === 'rm' ? 2 : 0
    if (!skip) return undefined
    let ended = false
    const files: string[] = []
    for (const a of w.slice(skip)) {
      // 맥의 rm 은 첫 파일 뒤의 -- 도 파일 이름으로 읽는다 (12/25 재검토)
      if (!ended && a === '--') { if (files.length) return undefined; ended = true; continue }
      if (!ended && a.startsWith('-')) {
        // 맥의 rm 은 첫 파일 뒤의 -v 도 파일 이름으로 읽는다 (12/23 재검토)
        if (files.length) return undefined
        // rm -f -r -R -v, git rm -r -f -q (--cached 는 파일을 남겨 더 가볍지만 단순하게 함께 받는다)
        if (/^-[frRvq]+$/.test(a) || /^--(force|recursive|verbose|quiet|cached)$/.test(a)) continue
        return undefined
      }
      files.push(a)
    }
    if (!files.length) return undefined
    targets.push(...files)
  }
  return targets.length ? targets : undefined
}

/** 파일 하나(저장소 기준 rel)가 마지막 커밋 그대로인가. git에 물을 수 없으면 거짓 (작업 파일의 머리말 고치기, taskHeadFix.ts) */
export function committed(repo: string, rel: string): boolean {
  try { return sameAsCommit(fs.realpathSync(repo), [rel]) } catch { return false }
}

/** 대상 아래의 색인 · 디스크가 모두 마지막 커밋과 같은가. 디스크에만 있는 것(git이 모르는 · 무시한 파일, 빈 폴더, 안쪽 .git)이 하나라도 있으면 거짓 */
function sameAsCommit(root: string, rels: string[]): boolean {
  const head = new Map<string, string>()
  for (const l of lines(git(root, ['ls-tree', '-r', '-z', 'HEAD', '--', ...rels]))) {
    const m = /^(\d+) \w+ ([0-9a-f]+)\t([^]+)$/.exec(l)
    if (!m) return false
    head.set(m[3]!, `${m[1]} ${m[2]}`)
  }
  const index = new Map<string, string>()
  for (const l of lines(git(root, ['ls-files', '-v', '-s', '-z', '--', ...rels]))) {
    // H = 보통 파일만: skip-worktree(S) · assume-unchanged(소문자) · 충돌(차례 1~3) · 하위 모듈(160000)은 받지 않는다
    const m = /^H (100644|100755|120000) ([0-9a-f]+) 0\t([^]+)$/.exec(l)
    if (!m || head.get(m[3]!) !== `${m[1]} ${m[2]}`) return false
    index.set(m[3]!, `${m[1]} ${m[2]}`)
  }
  let files = 0
  let bytes = 0
  const same = (rel: string): boolean => {
    const abs = path.join(root, rel)
    const st = fs.lstatSync(abs)
    if (st.isDirectory()) {
      const names = fs.readdirSync(abs)
      return names.length > 0 && names.every((n) => !isGitDir(n) && same(`${rel}/${n}`))
    }
    const want = index.get(rel)
    if (!want || ++files > MAX_FILES || (bytes += st.size) > MAX_BYTES) return false
    if (!st.isFile() && !st.isSymbolicLink()) return false
    const mode = st.isSymbolicLink() ? '120000' : st.mode & 0o100 ? '100755' : '100644'
    const body = st.isSymbolicLink() ? fs.readlinkSync(abs, 'buffer') : fs.readFileSync(abs)
    // want = 「모드 6자 + 빈칸 + 객체 이름」. 객체 이름이 64자면 sha256 저장소
    return want === `${mode} ${blobId(body, want.length === 7 + 64 ? 'sha256' : 'sha1')}`
  }
  return rels.every(same)
}

const lines = (out: string) => out.split('\0').filter(Boolean)
const hasDots = (p: string) => p.split('/').some((x) => x === '.' || x === '..')
const isGitDir = (name: string) => name.toLowerCase() === '.git'
const blobId = (body: Buffer, algo: string) => crypto.createHash(algo).update(`blob ${body.length}\0`).update(body).digest('hex')

/** rel 이 보호 경로이거나, 보호 폴더 자체이거나, 보호 경로를 안에 품는가 (~ 로 시작하는 것은 저장소 밖이라 뺀다) */
function touchesProtected(rel: string, list: readonly string[]): boolean {
  return isProtected(rel, list) || isProtected(`${rel}/`, list) || list.some((p) => !p.startsWith('~') && isProtected(p, [`${rel}/`]))
}

/** 저장소 설정이 서버(격리 밖)에서 프로그램을 돌리지 않게 (fsmonitor · 빠진 객체 받아 오기), 서버가 물려받은 GIT_* 가 다른 저장소를 보게 하지 않게 */
function git(cwd: string, args: string[]): string {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_')))
  return execFileSync('git', ['-c', 'core.fsmonitor=false', '--literal-pathspecs', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000, maxBuffer: 1024 * 1024,
    env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
  })
}
