// 본문 찾기 (명세 87 PR 3, 87-4): 모든 프로젝트의 노트 · 계산 노트 · 원고(md · tex)와 일지(log/) 본문을 줄 단위로 찾는다.
// 기록 찾기(recordSearch.ts)와 같은 방식이다: 파일 캐시(fileCache)로 메모리에 찾는 글을 만들고, 바뀐 파일만 다시 만들며,
// 저장소에는 아무것도 쓰지 않는다. 디스크에 남는 색인은 두지 않는다(명세 87 「하지 않을 것」). 대소문자 · 악센트는 가리지 않는다(fold).
import fs from 'node:fs'
import path from 'node:path'
import type { TextHit, TextSearch } from '@rw/core/contract/search'
import { allManuscripts } from './manuscript.js'
import { fileCache } from './readCache.js'
import { fold } from './recordSearch.js'
import type { Workbench } from './workbench.js'

/** 찾을 곳 하나: 프로젝트 하나 */
export interface TextPlace { rid: string; project: string; wb: Workbench }

/** 파일 하나의 줄과 접은 줄. 파일이 바뀌면 다시 만든다 (기억하는 파일 수에 상한을 둔다) */
const LINE_MAX = 160
const linesOf = fileCache((text) => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  return { lines, folded: lines.map(fold) }
}, { max: 4000 })

/** 길면 찾는 말 둘레만 (앞뒤를 …로 자른다). word는 소문자로 바꾼 찾는 말 */
function clip(line: string, word: string): string {
  const s = line.trim()
  if (s.length <= LINE_MAX) return s
  const at = Math.max(0, s.toLowerCase().indexOf(word))
  const from = Math.max(0, Math.min(at - 40, s.length - LINE_MAX))
  return `${from > 0 ? '…' : ''}${s.slice(from, from + LINE_MAX).trim()}${from + LINE_MAX < s.length ? '…' : ''}`
}

/** 한 프로젝트에서 찾을 파일: 메인 노트와 그 장(같은 파일은 한 번), 그리고 일지 */
function filesOf(wb: Workbench): Omit<TextHit, 'rid' | 'project' | 'line' | 'text' | 'before' | 'after'>[] {
  const out: Omit<TextHit, 'rid' | 'project' | 'line' | 'text' | 'before' | 'after'>[] = []
  const seen = new Set<string>()
  for (const m of allManuscripts(wb)) {
    for (const file of [m.main, ...m.parts.map((p) => p.file)]) {
      if (seen.has(file)) continue
      seen.add(file)
      out.push({ file, name: m.name, kind: m.kind, ...(m.key && { key: m.key }) })
    }
  }
  for (const date of wb.journalDates()) out.push({ file: path.relative(wb.repo, path.join(wb.logDir, `${date}.md`)), name: date, kind: 'log' })
  return out
}

/**
 * 찾는 말을 띄어쓰기로 나눠 모두 든 줄만. 점수: 줄에 찾는 말이 통째로 있으면 0, 낱말만 다 있으면 1.
 * 순서: 점수, 노트가 일지보다 먼저, 프로젝트 목록 순서, 줄 번호. 읽지 못한 프로젝트 · 파일은 건너뛴다
 */
export function searchText(places: TextPlace[], q: string, opts: { limit?: number } = {}): TextSearch {
  const words = fold(q).split(/\s+/).filter(Boolean)
  const whole = fold(q).trim()
  const limit = opts.limit ?? 8
  if (!words.length) return { items: [], total: 0 }
  const word = q.trim().split(/\s+/)[0]!.toLowerCase()
  const found: { hit: TextHit; score: number; order: number }[] = []
  let order = 0
  for (const place of places) {
    let files: ReturnType<typeof filesOf>
    try { files = filesOf(place.wb) } catch { continue }
    for (const f of files) {
      let read: ReturnType<typeof linesOf>
      const abs = path.join(place.wb.repo, f.file)
      try { if (!fs.statSync(abs).isFile()) continue; read = linesOf(abs) } catch { continue }
      const fileOrder = order++ + (f.kind === 'log' ? 1e6 : 0)
      read.folded.forEach((line, i) => {
        if (!words.every((w) => line.includes(w))) return
        const before = read.lines[i - 1]?.trim(), after = read.lines[i + 1]?.trim()
        found.push({
          score: line.includes(whole) ? 0 : 1, order: fileOrder,
          hit: { rid: place.rid, project: place.project, ...f, line: i + 1, text: clip(read.lines[i]!, word), ...(before && { before: clip(before, word) }), ...(after && { after: clip(after, word) }) },
        })
      })
    }
  }
  found.sort((a, b) => a.score - b.score || a.order - b.order || a.hit.line - b.hit.line)
  return { items: found.slice(0, limit).map((f) => f.hit), total: found.length }
}

/** 지금 찾을 곳에 없는 파일은 캐시에서 잊는다 (프로젝트를 빼면 그 파일을 붙잡지 않게) */
export function forgetTextOutside(places: TextPlace[]): void {
  const roots = places.map((p) => p.wb.repo + path.sep)
  linesOf.forget((file) => roots.some((r) => file.startsWith(r)))
}
