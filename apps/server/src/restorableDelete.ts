import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { shellSegments, shellWords } from '@rw/core'

/**
 * git으로 그대로 되살릴 수 있는 지우기인가 (12/14 피드백 15:40 「git으로 되돌릴 수 있으면 자동 모드에서는 묻지 말고 진행」).
 * 줄 전체가 rm · git rm 만으로 되어 있고, 지우는 것이 모두 이 저장소 안의, git이 아는, 커밋한 뒤 바뀌지 않은 파일(폴더면 그 안이 모두 그렇다)일 때만 참이다.
 * 확실하지 않으면 거짓(지금처럼 묻는다): 변수 · 치환 · 글로브 · 돌려보내기 · 파이프 · 다른 명령이 섞인 줄, 옵션을 모르는 것, git이 모르거나 무시하는 파일,
 * 커밋 안 한 변경, 저장소 밖 · .git 안, git 명령이 실패한 경우
 */
export function restorableDelete(cmd: string, repo: string): boolean {
  // 셸이 글을 바꾸는 글자는 하나도 받지 않는다 (줄 이음 && · ; 만)
  if (/[|<>`$(){}*?[\]~\\!#\n]/.test(cmd) || /(^|[^&])&($|[^&])/.test(cmd)) return false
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
  for (const target of targets) {
    const abs = path.resolve(root, target)
    const rel = path.relative(root, abs)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).includes('.git')) return false
    // 링크를 따라 밖으로 나가는 폴더는 받지 않는다 (지우는 대상 자체가 링크면 링크만 지워지고 git이 되살린다)
    let real: string
    try { real = fs.realpathSync(path.dirname(abs)) } catch { return false }
    const realRel = path.relative(root, real)
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) return false
    if (!fs.existsSync(abs) && !isSymlink(abs)) return false
    try {
      const tracked = git(root, ['ls-files', '-z', '--', rel])
      if (!tracked) return false
      // 커밋 안 한 변경 · git이 모르는 파일 · 무시한 파일이 하나라도 있으면 되살릴 수 없다
      if (git(root, ['status', '--porcelain', '--ignored', '--untracked-files=all', '--', rel])) return false
    } catch { return false }
  }
  return true
}

function isSymlink(p: string): boolean { try { return fs.lstatSync(p).isSymbolicLink() } catch { return false } }
const git = (cwd: string, args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim()
