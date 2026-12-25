import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter, shellSegments, shellWords } from '@rw/core'
import type { AskTarget } from '@rw/core/contract/agentChatsItems'

/**
 * 무거운 카드가 지울 것을 사실로 (12/25 할 일 99, 12/15 사용자 「긴 명령 대신 파일 이름과 역할」): 파일 이름 · 경로 · 폴더 안 파일 수 · 노트 제목.
 * 카드에 보이기만 한다. 칠 문장 · 판정은 critical.ts가 정하고, 여기서 무엇을 찾지 못해도 카드는 그대로다(명령은 상자에 그대로 있다).
 * 확실한 줄만 읽는다: 조각마다 rm · rmdir · git rm 이고, 낱말이 글자 그대로의 경로이며(변수 · 치환 · 글로브 · 따옴표 없음), cd 로 옮기지 않은 줄.
 * 저장소 밖 · .git 안 · 없는 경로는 뺀다. 무엇을 확실히 읽지 못하면 빈 목록이다
 */
const MAX_TARGETS = 20
const MAX_COUNT = 1000
export function heavyFacts(cmd: string, repo: string): AskTarget[] {
  if (/[|<>`$(){}*?[\]~\\!#\n"']/.test(cmd)) return []
  let root: string
  try { root = fs.realpathSync(repo) } catch { return [] }
  const out: AskTarget[] = []
  for (const seg of shellSegments(cmd).map((s) => s.trim()).filter(Boolean)) {
    const w = shellWords(seg)
    const args = w[0] === 'rm' || w[0] === 'rmdir' ? w.slice(1) : w[0] === 'git' && w[1] === 'rm' ? w.slice(2) : undefined
    if (!args) return []
    let ended = false
    for (const a of args) {
      if (!ended && a === '--') { ended = true; continue }
      if (!ended && a.startsWith('-')) continue
      const abs = path.resolve(root, a)
      const rel = path.relative(root, abs)
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).includes('.git')) return []
      // 이 목록만 보고 버튼 한 번으로 허락하므로(12/25), 저장소 밖으로 이어진 링크와 다 못 보이는 긴 목록은 읽지 않은 것으로 둔다
      if (!insideReal(root, abs)) return []
      const fact = factOf(abs, rel.split(path.sep).join('/'))
      if (fact === 'link') return []
      if (fact) out.push(fact)
      if (out.length > MAX_TARGETS) return []
    }
  }
  return out
}

/** 경로의 위 폴더가 링크를 따라가도 저장소 안인지 */
function insideReal(root: string, abs: string): boolean {
  let dir: string
  try { dir = fs.realpathSync(path.dirname(abs)) } catch { return true } // 없는 폴더: 지울 것도 없다
  const rel = path.relative(root, dir)
  return !rel.startsWith('..') && !path.isAbsolute(rel)
}

/** 지울 것 하나. 링크는 'link'(「rm -rf 링크/」는 링크 너머를 지운다) */
function factOf(abs: string, rel: string): AskTarget | 'link' | undefined {
  let st: fs.Stats
  try { st = fs.lstatSync(abs) } catch { return undefined }
  if (st.isSymbolicLink()) return 'link'
  if (st.isDirectory()) return { path: rel, dir: true, files: countFiles(abs) }
  const title = /\.md$/i.test(rel) && st.isFile() && st.size < 1_000_000 ? noteTitle(abs) : undefined
  return { path: rel, ...(title && { title }) }
}

/** 폴더 안 파일 수 (링크는 따라가지 않는다, MAX_COUNT에서 멈춘다) */
function countFiles(dir: string): number {
  let n = 0
  const stack = [dir]
  while (stack.length && n < MAX_COUNT) {
    let ents: fs.Dirent[]
    try { ents = fs.readdirSync(stack.pop()!, { withFileTypes: true }) } catch { continue }
    for (const e of ents) {
      if (e.isDirectory()) stack.push(path.join(e.parentPath, e.name))
      else if (++n >= MAX_COUNT) break
    }
  }
  return n
}

/** 머리말의 title, 없으면 첫 # 제목 */
function noteTitle(file: string): string | undefined {
  let text: string
  try { text = fs.readFileSync(file, 'utf8') } catch { return undefined }
  const fm = frontMatter(text)
  if (fm) {
    try {
      const y: unknown = YAML.parse(fm.yaml)
      const title = y && typeof y === 'object' && 'title' in y ? y.title : undefined
      if (typeof title === 'string' && title.trim()) return title.trim().slice(0, 300)
    } catch { /* 머리말이 깨졌으면 본문의 제목을 본다 */ }
  }
  const h = /^#\s+(.+)$/m.exec(fm ? fm.body : text)
  return h ? h[1]!.trim().slice(0, 300) : undefined
}

/** 무거운 카드에 덧붙여 보일 것: 지울 것의 사실과 에이전트가 적은 명령 설명 (Claude Bash 의 description). 없으면 빈 객체 */
export function heavyShown(input: Record<string, unknown>, repo: string): { targets?: AskTarget[]; told?: string } {
  const targets = typeof input.command === 'string' ? heavyFacts(input.command, repo) : []
  const told = typeof input.description === 'string' ? input.description.trim().slice(0, 400) : ''
  return { ...(targets.length && { targets }), ...(told && { told }) }
}
