// 화면 요소 첨부의 「그 요소를 그리는 소스 파일:줄」 (11/30 댓글 「그림과 내용 그리고 관련 스크립트 파일의 주소를 하나로, 입력은 concise하게」).
// 요소의 경로는 data-ui 이름들(바깥 → 안)이라, 앱 저장소의 화면 코드에서 data-ui="이름"이 적힌 자리를 안쪽 이름부터 찾는다
import fs from 'node:fs'
import path from 'node:path'

let root: string | undefined
let index: { at: number; map: Map<string, string[]> } | undefined
/** 다시 읽는 간격: 앱 고치기 대화가 파일을 고쳐도 잠시 뒤 새 자리를 찾는다 */
const FRESH_MS = 60_000
const SRC = path.join('apps', 'web', 'src')

/** 앱 저장소 뿌리를 알린다 (app.ts). 없으면 파일 줄을 붙이지 않는다 */
export function setUiSource(repo: string | undefined): void {
  root = repo
  index = undefined
}

function build(dir: string): Map<string, string[]> {
  const map = new Map<string, string[]>()
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(p); continue }
      if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) continue
      const lines = fs.readFileSync(p, 'utf8').split('\n')
      lines.forEach((l, i) => {
        for (const m of l.matchAll(/data-ui="([^"{}]+)"/g)) {
          const at = `${path.relative(dir, p).split(path.sep).join('/')}:${i + 1}`
          map.set(m[1]!, [...(map.get(m[1]!) ?? []), at])
        }
      })
    }
  }
  walk(path.join(dir, SRC))
  return map
}

/**
 * 요소 경로(「계정 › 구글 계정 묶음 › … › 구글 연결」, 줄 이름 “…” 붙은 것도)에서 안쪽 이름부터 찾아 첫 자리 하나를 돌려준다.
 * 같은 이름이 여러 곳이면 「외 n곳」을 붙인다. 앱 저장소를 모르거나 찾지 못하면 undefined
 */
export function uiFileOf(uiPath: string): string | undefined {
  if (!root) return undefined
  try {
    if (!index || Date.now() - index.at > FRESH_MS) index = { at: Date.now(), map: build(root) }
  } catch { return undefined }
  const names = uiPath.split(' › ').map((x) => x.replace(/\s*[“"].*$/, '').trim()).filter(Boolean)
  for (const name of names.reverse()) {
    const hits = index.map.get(name)
    if (hits?.length) return `${hits[0]}${hits.length > 1 ? ` (+${hits.length - 1})` : ''}`
  }
  return undefined
}
