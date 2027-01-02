/**
 * 앱 밖 에이전트의 이력 (명세 195 PR 2): 도구를 한 번 부른 것과 사용자가 권한을 바꾼 것. 설정 폴더의 outside-log.jsonl에만 둔다.
 * 한 번 부른 것의 요청이 여럿이면 줄도 여럿일 수 있다. 읽을 때 id로 합친다. 글의 내용과 찾은 말은 적지 않는다.
 * 커지면 앞 파일(.1) 하나만 남기고 지운다
 */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { OutsideLogRow, type OutsideCompany, type OutsideLog } from '@rw/core/contract/outside'

const FILE = 'outside-log.jsonl'
const MAX = 2_000_000
const PAGE = 20

export function noteOutside(configDir: string, row: Omit<OutsideLogRow, 'id' | 'at'> & { id?: string }): void {
  const file = path.join(configDir, FILE)
  try {
    fs.mkdirSync(configDir, { recursive: true })
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX) fs.renameSync(file, `${file}.1`)
    fs.appendFileSync(file, `${JSON.stringify({ ...row, id: row.id ?? randomUUID(), at: new Date().toISOString() })}\n`, { mode: 0o600 })
  } catch (e) { console.error(`outside-log: ${e instanceof Error ? e.message : String(e)}`) }
}

function rows(configDir: string): OutsideLogRow[] {
  const by = new Map<string, OutsideLogRow>()
  for (const f of [`${FILE}.1`, FILE]) {
    let raw: string
    try { raw = fs.readFileSync(path.join(configDir, f), 'utf8') } catch { continue }
    for (const line of raw.split('\n')) {
      if (!line) continue
      let v: unknown
      try { v = JSON.parse(line) } catch { continue } // 쓰다 끊긴 줄
      const r = OutsideLogRow.safeParse(v)
      if (!r.success) continue
      const was = by.get(r.data.id)
      // 막힌 것 · 고친 것은 뒤의 요청이 지우지 않는다. 사용법을 함께 읽은 것보다 프로젝트 · 라이브러리 · 대화가 먼저
      // 읽는 도구는 한 자리에 없으면 다른 자리를 본다: 하나라도 되었으면 된 것이다
      if (was?.result === 'failed' && !r.data.result) delete was.result
      if (was && r.data.result === 'failed' && !r.data.write) delete r.data.result
      by.set(r.data.id, was ? { ...r.data, ...was, ...(was.area === 'app' && r.data.area && { area: r.data.area }), ...(r.data.write && { write: true, ...(r.data.what && { what: r.data.what }) }), ...(r.data.result === 'refused' && { result: 'refused' }) } : r.data)
    }
  }
  return [...by.values()].reverse()
}

/** 한 회사의 이력, 최근 것부터. 전체 스위치를 바꾼 것(company null)은 모든 회사에 보인다 */
export function outsideLog(configDir: string, company: OutsideCompany, kind: 'all' | 'changed' = 'all', offset = 0): OutsideLog {
  const all = rows(configDir).filter((r) => (r.company === null || r.company === company) && (kind === 'all' || r.write || r.set || r.result === 'refused'))
  return { rows: all.slice(offset, offset + PAGE), more: all.length > offset + PAGE }
}
