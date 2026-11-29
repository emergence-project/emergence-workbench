// 전역 검색의 기록 찾기 (11/29 사용자 결정 「기록이 많아져도」): 기록(메모 · 할 일 · 질문 · 지시)의 글 · 인용 · 답을 찾는다.
// 정본은 기록 파일(workbench/comments/<대상>.md, 보관은 comments/archive/)이고, 찾는 글은 그 파일의 캐시(commentsRead.ts)에서
// 메모리에 만든다. 파일이 바뀌면 그 파일만 다시 만들고, 저장소에는 아무것도 쓰지 않는다(앱을 다시 켜면 처음부터 다시 만든다).
import path from 'node:path'
import type { CommentEntry, CommentFile } from '@rw/core/contract/comments'
import type { RecordHit, RecordSearch } from '@rw/core/contract/search'
import { COMMENTS_DIR, cachedRecordFile, recordFileNames } from './commentsRead.js'
import { ARCHIVE_DIR } from './recordArchive.js'

/** 찾을 곳 하나: 프로젝트(이름과 함께) 또는 지식 라이브러리(project 없음) */
export interface RecordPlace { rid: string; project?: string; root: string }

/** 대소문자 · 악센트를 가리지 않는다 (화면 searchMatch.ts의 fold와 같은 규칙) */
export const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** 기록 하나의 찾는 글. 접은 글(fold)은 파일 캐시 값마다 한 번 만든다 */
interface Doc { entry: CommentEntry; body: string; quote: string; answers: string[] }
const docs = new WeakMap<CommentFile, Doc[]>()
function docsOf(file: CommentFile): Doc[] {
  let list = docs.get(file)
  if (!list) {
    // 하이라이트는 노트 본문의 조각일 뿐이라 찾지 않는다 (노트 본문도 검색이 찾지 않는다)
    list = file.comments.map((entry) => ({ entry, body: fold(entry.body), quote: fold(entry.quote ?? ''), answers: entry.answers.map((a) => fold(a.body)) }))
    docs.set(file, list)
  }
  return list
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
/** 맞은 글 둘레 한 줄 (앞뒤를 …로 자른다). word는 소문자로 바꾼 찾는 말: 접은 글은 한글 자모가 풀려 길이가 달라 자리를 거기서 재지 않는다 */
function snippet(text: string, word: string, width = 120): string {
  const line = oneLine(text)
  if (line.length <= width) return line
  const at = Math.max(0, line.toLowerCase().indexOf(word))
  const from = Math.max(0, Math.min(at - 30, line.length - width))
  return `${from > 0 ? '…' : ''}${line.slice(from, from + width).trim()}${from + width < line.length ? '…' : ''}`
}

/**
 * 찾는 말을 띄어쓰기로 나눠 모두 들어 있는 기록만 (글 · 인용 · 답을 합쳐서). 점수: 글에 찾는 말이 통째로 있으면 0, 글에 낱말이 모두 있으면 1, 인용 · 답까지 합쳐야 맞으면 2.
 * 순서: 보관하지 않은 것, 점수, 최근 기록. archived가 false면 보관한 기록은 세기만 한다(화면이 「보관 포함」을 권할 때).
 */
export function searchRecords(places: RecordPlace[], q: string, opts: { archived?: boolean; limit?: number } = {}): RecordSearch {
  const words = fold(q).split(/\s+/).filter(Boolean)
  const whole = fold(q).trim()
  const limit = opts.limit ?? 8
  if (!words.length) return { items: [], total: 0, archived: 0 }
  const found: { hit: RecordHit; score: number }[] = []
  let archivedCount = 0
  for (const place of places) {
    const dirs: [string, boolean][] = [[path.join(place.root, COMMENTS_DIR), false], [path.join(place.root, COMMENTS_DIR, ARCHIVE_DIR), true]]
    for (const [dir, archived] of dirs) {
      let names: string[]
      try { names = recordFileNames(dir) } catch { continue }
      for (const name of names) {
        let cached: ReturnType<typeof cachedRecordFile>
        try { cached = cachedRecordFile(path.join(dir, name)) } catch { continue } // 읽지 못한 파일 하나는 건너뛴다
        if (!cached) continue
        for (const d of docsOf(cached.file)) {
          const all = `${d.body}\n${d.quote}\n${d.answers.join('\n')}`
          if (!words.every((w) => all.includes(w))) continue
          if (archived && !opts.archived) { archivedCount++; continue }
          const score = d.body.includes(whole) ? 0 : words.every((w) => d.body.includes(w)) ? 1 : 2
          // 한 줄로 보일 글: 글에 맞았으면 글, 아니면 처음 맞은 인용 · 답 (글이 비었으면 인용)
          const e = d.entry
          const first = words[0]!
          const answer = e.answers.find((_a, i) => d.answers[i]!.includes(first))
          const field: RecordHit['field'] = score < 2 || d.body.includes(first) ? 'body' : d.quote.includes(first) ? 'quote' : answer ? 'answer' : 'body'
          const text = field === 'quote' ? e.quote! : field === 'answer' ? answer!.body : e.body || e.quote || ''
          found.push({
            score: (archived ? 10 : 0) + score,
            hit: {
              rid: place.rid, ...(place.project !== undefined && { project: place.project }), target: cached.file.target, place: cached.file.title,
              ...(cached.file.source && { source: cached.file.source }), id: e.id, kind: e.kind, state: e.state, text: snippet(text, q.trim().split(/\s+/)[0]!.toLowerCase()), field,
              ...(e.page && { page: e.page }), ...(archived && { archived: true as const }),
            },
          })
        }
      }
    }
  }
  found.sort((a, b) => a.score - b.score || b.hit.id.localeCompare(a.hit.id))
  return { items: pick(found.map((f) => f.hit), limit), total: found.length, archived: archivedCount }
}

/**
 * 보일 것 고르기: 보관한 기록은 늘 뒤에 서므로, 「보관 포함」을 켜고도 보관에서 맞은 것이 하나도 안 보이지 않게
 * 보관 몫(보일 수의 1/3, 적어도 하나)을 남긴다. 한쪽이 모자라면 남은 자리는 다른 쪽이 쓴다. 순서는 보관 안 한 것, 보관한 것
 */
export function pick(hits: RecordHit[], limit: number): RecordHit[] {
  const live = hits.filter((h) => !h.archived), old = hits.filter((h) => h.archived)
  const oldRoom = Math.min(old.length, Math.max(1, Math.floor(limit / 3)), limit)
  const liveShown = live.slice(0, limit - oldRoom)
  return [...liveShown, ...old.slice(0, limit - liveShown.length)]
}
