// 홈 「한 일 달력」의 날짜별 모아 보기 (12/1 사용자 결정 「홈 한 일 달력에 모아 보기」, 계약 @rw/core/contract/days).
// 보이는 기간의 날마다 한 일(일지 · 합쳐진 업데이트) · 피드백 · 기록 · 메모 · 다시 볼 것을 한 목록으로 모은다. 읽기만 하고 아무것도 쓰지 않는다:
// 기록은 기록 파일 캐시(commentsRead.ts), 피드백은 피드백 읽기(listAllFeedback, app.ts가 넘김), 다시 볼 것은 규칙 목록(ruleRegistry.ts)에서 읽는다.
import path from 'node:path'
import { stripDue, type JournalEntry } from '@rw/core'
import type { DayDigest, DayItem } from '@rw/core/contract/days'
import type { Memo } from '@rw/core/contract/memos'
import type { RuleEntry } from '@rw/core/contract/rules'
import { parseSubject } from './appupdate.js'
import { t } from './i18n.js'
import { COMMENTS_DIR, cachedRecordFile, recordFileNames } from './commentsRead.js'
import { git } from './git.js'
import { ARCHIVE_DIR } from './recordArchive.js'
import type { RecordPlace } from './recordSearch.js'

/** 한 번에 모으는 날의 수 (달력 페이지의 한 달: 여섯 주까지. 홈은 한 주만 청한다) */
export const MAX_DAYS = 42

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
/** from부터 to까지의 날 (둘 다 넣는다). 날짜가 아니거나 거꾸로면 빈 목록, 길면 MAX_DAYS까지 */
export function daysBetween(from: string, to: string): string[] {
  if (!DAY_RE.test(from) || !DAY_RE.test(to) || from > to) return []
  const out: string[] = []
  const d = new Date(`${from}T00:00:00Z`)
  while (out.length < MAX_DAYS) {
    const iso = d.toISOString().slice(0, 10)
    if (iso > to) break
    out.push(iso)
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

/** 한 줄로 (목록에 보일 글) */
const oneLine = (s: string, width = 140) => {
  const line = s.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return line.length > width ? `${line.slice(0, width - 1)}…` : line
}

/** 한 일: 일지의 완료 · 메모 · 상태 (할 일 줄은 기록에서 센다. 홈 달력 doneByDay와 같은 것) */
export function workItems(entries: JournalEntry[], rid: string, project: string): DayItem[] {
  return entries.flatMap((e) => e.kind === 'todo' ? [] : [{ type: 'work' as const, time: e.time, rid, project, kind: e.kind, text: e.kind === 'done' ? stripDue(oneLine(e.text)) : oneLine(e.text) }])
}

/** 기록 id(c-YYYYMMDD-HHMM…)의 날짜와 시각 */
export function recordWhen(id: string): { date: string; time: string } | null {
  const m = /^c-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(id)
  return m ? { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` } : null
}

const RECORD_KINDS = new Set(['메모', '코멘트', '할 일', '질문', '지시'])

/** 기록: 그날 쓴 메모 · 할 일 · 질문 · 지시 (하이라이트는 노트 본문의 조각이라 빼고, 보관한 기록도 그날 쓴 것이면 넣는다) */
export function recordItems(place: RecordPlace, days: Set<string>): Map<string, DayItem[]> {
  const out = new Map<string, DayItem[]>()
  const dirs: [string, boolean][] = [[path.join(place.root, COMMENTS_DIR), false], [path.join(place.root, COMMENTS_DIR, ARCHIVE_DIR), true]]
  for (const [dir, archived] of dirs) {
    let names: string[]
    try { names = recordFileNames(dir) } catch { continue }
    for (const name of names) {
      let cached: ReturnType<typeof cachedRecordFile>
      try { cached = cachedRecordFile(path.join(dir, name)) } catch { continue } // 읽지 못한 파일 하나는 건너뛴다
      if (!cached) continue
      const file = cached.file
      for (const e of file.comments) {
        const when = recordWhen(e.id)
        if (!when || !days.has(when.date) || !RECORD_KINDS.has(e.kind)) continue
        const list = out.get(when.date) ?? []
        list.push({
          type: 'record', time: when.time,
          hit: {
            rid: place.rid, ...(place.project !== undefined && { project: place.project }), target: file.target, place: file.title,
            ...(file.source && { source: file.source }), id: e.id, kind: e.kind, state: e.state, text: oneLine(e.body || e.quote || ''), field: 'body',
            ...(e.page && { page: e.page }), ...(archived && { archived: true as const }),
          },
        })
        out.set(when.date, list)
      }
    }
  }
  return out
}

/** 피드백 하나에서 쓰는 칸 (피드백 읽기는 울타리 안이라 app.ts가 읽어 넘긴다: docs/rules/registry.json feedback-fence) */
export interface FeedbackRow { date: string; time: string; key: string; kind: string; target: string; text: string }

/** 피드백: 그날 남긴 것 (합친 피드백은 대표 항목 하나로) */
export function feedbackItems(all: FeedbackRow[], days: Set<string>): Map<string, DayItem[]> {
  const out = new Map<string, DayItem[]>()
  for (const f of all) {
    if (!days.has(f.date)) continue
    const list = out.get(f.date) ?? []
    list.push({ type: 'feedback', time: f.time, key: f.key, kind: f.kind, target: f.target, text: oneLine(f.text) })
    out.set(f.date, list)
  }
  return out
}

/** 메모: 그날 쓴 어디에도 속하지 않는 메모 (looseMemos.ts, 옮긴 것은 목록에 없다) */
export function memoItems(memos: Memo[], days: Set<string>): Map<string, DayItem[]> {
  const out = new Map<string, DayItem[]>()
  for (const m of memos) {
    if (!days.has(m.date)) continue
    out.set(m.date, [...(out.get(m.date) ?? []), { type: 'memo', time: m.time, id: m.id, text: oneLine(m.text), done: m.done }])
  }
  return out
}

/** 다시 볼 것: 그날이 다시 볼 날인 규칙 · 실험 줄 (되돌림 · 없앰처럼 이미 정한 줄도 날짜가 있으면 보인다: 읽기만 하는 모아 보기) */
export function reviewItems(rules: RuleEntry[], days: Set<string>): Map<string, DayItem[]> {
  const out = new Map<string, DayItem[]>()
  for (const r of rules) {
    if (!days.has(r.review)) continue
    const list = out.get(r.review) ?? []
    list.push({ type: 'review', time: '', id: r.id, rule: t(r.rule, r.en?.rule ?? r.rule), kind: r.kind })
    out.set(r.review, list)
  }
  return out
}

/** 업데이트 한 줄: git log의 「커밋\t날짜 시각\t제목」 */
export interface UpdateLine { commit: string; date: string; time: string; title: string; pr?: number }

/** 그 기간에 합쳐진 앱 업데이트 (설정 › 업데이트 이력과 같은 줄: 첫 부모만, 피드백 올리기 커밋은 뺀다) */
export async function mergedUpdates(root: string, running: string, from: string, to: string): Promise<UpdateLine[]> {
  const log = await git(root, ['log', '--first-parent', `--since=${from} 00:00`, `--until=${to} 23:59:59`, '--date=format-local:%Y-%m-%d %H:%M', '--format=%H%x09%cd%x09%s', running]).catch(() => '')
  return log.split('\n').filter(Boolean).flatMap((l) => {
    const [commit, when, ...rest] = l.split('\t')
    const subject = rest.join('\t')
    if (!commit || !when || /^Add app feedback\b/.test(subject)) return []
    const { title, pr } = parseSubject(subject)
    const [date, time] = when.split(' ')
    return [{ commit: commit.slice(0, 7), date: date!, time: time ?? '', title, ...(pr !== undefined && { pr }) }]
  })
}

/** 날마다 모은 것을 한 주로: 종류별 수와 시각 차례 목록 (다시 볼 것은 시각이 없어 맨 앞) */
export function digestDays(days: string[], parts: { work: Map<string, DayItem[]>; updates: UpdateLine[]; feedback: Map<string, DayItem[]>; records: Map<string, DayItem[]>; memos?: Map<string, DayItem[]>; review: Map<string, DayItem[]> }): DayDigest[] {
  return days.map((date) => {
    const work = parts.work.get(date) ?? []
    const updates: DayItem[] = parts.updates.filter((u) => u.date === date)
      .map((u) => ({ type: 'update', time: u.time, commit: u.commit, title: u.title, ...(u.pr !== undefined && { pr: u.pr }) }))
    const feedback = parts.feedback.get(date) ?? []
    const records = parts.records.get(date) ?? []
    const memos = parts.memos?.get(date) ?? []
    const review = parts.review.get(date) ?? []
    const items = [...work, ...updates, ...feedback, ...records, ...memos, ...review].sort((a, b) => a.time.localeCompare(b.time))
    return { date, counts: { work: work.length + updates.length, feedback: feedback.length, records: records.length, memos: memos.length, review: review.length }, items }
  })
}
