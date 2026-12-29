// 앱 고치기 대화의 작업 폴더에서 바뀐 파일을 읽는다 (appWorktree.ts에서 나눔 12/27). 쓰는 곳: 대화의 고친 줄(agentItems.ts) · PR이 없거나 읽지 못할 때의 깊은 검토(agentCentralReview.ts)
import type { FileDiff } from './appWorktree.js'
import { git } from './git.js'
import { readIn } from './gitBox.js'

/** 화면에 보일 때 파일마다 읽는 글자 수. 깊은 검토는 더 크게 준다 */
const MAX_PATCH = 6000
/** 글까지 읽어 보일 새 파일의 수: 넘으면 이름만 (하나씩 읽는 동안 서버가 멈추지 않게) */
const MAX_NEW = 200

/** 작업 폴더의 바뀐 파일: main과 갈라진 곳부터 지금 파일까지 (커밋 · 올리지 않은 것 · 새 파일) */
export async function worktreeDiff(dir: string, max = MAX_PATCH): Promise<FileDiff[]> {
  const base = (await git(dir, ['merge-base', 'HEAD', 'origin/main']).catch(() => 'HEAD')).trim() || 'HEAD'
  const out: FileDiff[] = []
  for (const line of (await git(dir, ['diff', '--numstat', base])).split('\n')) {
    const m = line.match(/^(\S+)\t(\S+)\t(.+)$/)
    if (!m) continue
    const file = m[3]!
    const patch = await git(dir, ['diff', base, '--', file]).catch(() => '')
    // 줄 수가 「-」면 글이 아닌 파일이다. 이름을 바꾼 파일은 「옛 => 새」라 글이 비어 있다
    const cut = !patch || patch.length > max || m[1] === '-'
    out.push({ file, added: Number(m[1]) || 0, removed: Number(m[2]) || 0, patch: patch.slice(0, max), ...(cut && { cut }) })
  }
  for (const [i, file] of (await git(dir, ['ls-files', '--others', '--exclude-standard'])).split('\n').filter(Boolean).entries()) {
    if (i >= MAX_NEW) { out.push({ file, added: 0, removed: 0, patch: '', cut: true }); continue }
    const whole = readIn(dir, file)?.toString('utf8'), text = whole?.slice(0, max)
    if (whole === undefined || text === undefined || text.includes('\0')) {
      // 화면의 고친 줄에는 넣지 않고, 검토(max를 준다)에는 못 본 파일로 알린다
      if (max > MAX_PATCH) out.push({ file, added: 0, removed: 0, patch: '', cut: true })
      continue
    }
    const lines = text.split('\n'), cut = whole.length > max
    out.push({ file, added: lines.length, removed: 0, patch: `@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}`, ...(cut && { cut }) })
  }
  return out
}
