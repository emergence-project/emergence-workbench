import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isProtected, shellSegments, shellWords } from '@rw/core'

/**
 * git으로 그대로 되살릴 수 있는 지우기인가 (12/14 피드백 15:40 「git으로 되돌릴 수 있으면 자동 모드에서는 묻지 말고 진행」).
 * 줄 전체가 rm · git rm 만으로 되어 있고, 지우는 것이 모두 이 저장소 안의, git이 아는, 커밋한 뒤 바뀌지 않은 파일(폴더면 그 안이 모두 그렇다)일 때만 참이다.
 * 확실하지 않으면 거짓(지금처럼 묻는다): 변수 · 치환 · 글로브 · 돌려보내기 · 파이프 · 다른 명령이 섞인 줄, 옵션을 모르는 것, git이 모르거나 무시하는 파일,
 * 커밋 안 한 변경, 저장소 밖 · .git 안, git 명령이 실패한 경우.
 * protectedList: 앱 고치기 대화의 보호 목록. 지우는 것이 보호 경로이거나 보호 경로를 품은 폴더면 거짓이다(보호 영역은 사용자 허락으로만 고친다, 12/20 검토). null(목록을 읽지 못함)이면 늘 거짓
 * 남은 위험(낮음, 검토): 저장소 설정의 clean 필터는 git status 가 돌릴 수 있다. .git/config 를 고치는 일은 따로 묻는다
 */
export function restorableDelete(cmd: string, repo: string, protectedList?: readonly string[] | null): boolean {
  if (protectedList === null) return false
  // 셸이 글을 바꾸는 글자는 하나도 받지 않는다 (줄 이음 && · ; 만)
  // 따옴표도 받지 않는다: 셸이 풀어 읽는 글을 이 검사가 다르게 읽으면 다른 자리를 지운다 (12/14 둘째 검토: cd …/L"" 가 링크 L 로 감)
  if (/[|<>`$(){}*?[\]~\\!#\n"']/.test(cmd) || /(^|[^&])&($|[^&])/.test(cmd)) return false
  // 빈칸은 보통 빈칸과 탭만: 앱의 낱말 나누기(JS \s)는 U+00A0 같은 것도 나누지만 bash는 나누지 않는다 (검토 4)
  if (/[^\S \t]/.test(cmd)) return false
  // 앞에서 cd 로 옮겼을 수 있어(대화의 셸은 차례 사이에 자리를 기억한다) 상대 경로는 줄이 저장소로 cd 하고 시작할 때만 받는다 (검토 3)
  let base = ''
  const lead = /^cd\s+(\/[^\s;&]+)\s*&&\s*/.exec(cmd)
  if (lead) { base = lead[1]!; cmd = cmd.slice(lead[0].length) }
  const segs = shellSegments(cmd).map((s) => s.trim()).filter(Boolean)
  if (!segs.length) return false
  const targets: string[] = []
  for (const seg of segs) {
    const w = shellWords(seg)
    let args: string[]
    if (w[0] === 'rm') args = w.slice(1)
    else if (w[0] === 'git' && w[1] === 'rm') args = w.slice(2)
    else return false
    let ended = false
    const files: string[] = []
    for (const a of args) {
      if (!ended && a === '--') { ended = true; continue }
      if (!ended && a.startsWith('-')) {
        // rm -f -r -R -v, git rm -r -f -q (--cached 는 파일을 남겨 더 가볍지만 단순하게 함께 받는다)
        if (/^-[frRvq]+$/.test(a) || /^--(force|recursive|verbose|quiet|cached)$/.test(a)) continue
        return false
      }
      files.push(a)
    }
    if (!files.length) return false
    targets.push(...files)
  }
  let root: string
  try { root = fs.realpathSync(repo) } catch { return false }
  let cwd = ''
  if (base) { try { cwd = fs.realpathSync(base) } catch { return false } }
  for (const target of targets) {
    // . · .. 조각과 끝의 / 는 받지 않는다: 링크 뒤의 .. 는 링크 너머로 가고, 폴더 링크 끝의 / 는 링크가 가리키는 곳을 지운다 (검토 1 · 2). : 로 시작하는 git 경로 마법도
    if (target.endsWith('/') || target.split('/').some((x) => x === '.' || x === '..') || target.startsWith(':')) return false
    if (!path.isAbsolute(target) && !cwd) return false
    const abs = path.resolve(cwd || root, target)
    const rel = path.relative(root, abs)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).includes('.git')) return false
    if (protectedList && touchesProtected(rel.split(path.sep).join('/'), protectedList)) return false
    // 지우는 대상까지 가는 길에 링크가 하나도 없어야 한다 (대상 자체가 링크면 링크만 지워지고 git이 되살린다)
    let real: string
    try { real = fs.realpathSync(path.dirname(abs)) } catch { return false }
    if (real !== path.dirname(abs)) return false
    if (!fs.existsSync(abs) && !isSymlink(abs)) return false
    try {
      const tracked = git(root, ['ls-files', '-v', '-s', '--', rel])
      if (!tracked) return false
      // skip-worktree(S) · assume-unchanged(소문자) 파일은 git status 가 고친 것을 숨긴다. 하위 모듈(160000)은 안의 일을 보지 않는다 (검토 5 · 낮음)
      if (tracked.split('\n').some((l) => /^[a-zS] /.test(l) || / 160000 /.test(` ${l.slice(2)}`))) return false
      // 커밋 안 한 변경 · git이 모르는 파일 · 무시한 파일이 하나라도 있으면 되살릴 수 없다
      if (git(root, ['status', '--porcelain', '--ignored', '--untracked-files=all', '--', rel])) return false
    } catch { return false }
  }
  return true
}

/** rel 이 보호 경로이거나, 보호 폴더 자체이거나, 보호 경로를 안에 품는가 (~ 로 시작하는 것은 저장소 밖이라 뺀다) */
function touchesProtected(rel: string, list: readonly string[]): boolean {
  return isProtected(rel, list) || isProtected(`${rel}/`, list) || list.some((p) => !p.startsWith('~') && isProtected(p, [`${rel}/`]))
}
function isSymlink(p: string): boolean { try { return fs.lstatSync(p).isSymbolicLink() } catch { return false } }
/** 저장소가 정한 git 설정이 서버(격리 밖)에서 프로그램을 돌리지 않게 (fsmonitor · 훅), 경로는 글자 그대로 (검토 6 · 낮음) */
const git = (cwd: string, args: string[]) => execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '--literal-pathspecs', ...args], {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' },
}).trim()
