/**
 * 수정 검토가 견주는 개념노트의 「정보」 조각 (12/23): 머리말 다섯 칸(분류 · 다른 이름 · 관련 개념 · 출처 · 지식 종류)을 본문 앞에 붙는 글 한 조각으로 적는다.
 * 그래서 승인 · 되돌리기 · 묶음 · 제안이 본문 문단과 같은 길을 간다. 이 글은 검토 기록에만 있고 노트 파일에는 쓰지 않는다 (서버가 머리말로 옮긴다)
 */
/** scope(지식 종류, 명세 165)의 값은 [](일반지식) 또는 ['shared'](프로젝트 공통지식)이다. 머리말에는 글 하나로 적는다 (scope: shared) */
export const INFO_FIELDS = ['subjects', 'aliases', 'related', 'sources', 'scope'] as const
export type InfoField = (typeof INFO_FIELDS)[number]
export type ConceptInfo = Record<InfoField, string[]>

const MARK = '<!-- concept-info -->'

/** 칸들을 조각의 글로 (한 칸에 한 줄, 값은 JSON 목록). 일반지식이면 scope 줄을 적지 않는다: scope가 생기기 전의 기록과 글이 같아야 한다 */
export const infoText = (v: ConceptInfo): string => [MARK, ...INFO_FIELDS.filter((f) => f !== 'scope' || v.scope.length).map((f) => `${f}: ${JSON.stringify(v[f])}`)].join('\n')

export const isInfo = (text: string | undefined): boolean => !!text && text.startsWith(MARK)

/** 조각의 글을 칸들로. scope 줄은 없을 수 있다. 정보 조각이 아니거나 꼴이 깨졌으면 null */
export function parseInfo(text: string): ConceptInfo | null {
  const lines = text.trim().split('\n')
  if (lines[0] !== MARK || lines.length < INFO_FIELDS.length || lines.length > INFO_FIELDS.length + 1) return null
  const out: ConceptInfo = { subjects: [], aliases: [], related: [], sources: [], scope: [] }
  for (const [i, f] of INFO_FIELDS.slice(0, lines.length - 1).entries()) {
    const line = lines[i + 1]!
    if (!line.startsWith(`${f}: `)) return null
    let v: unknown
    try { v = JSON.parse(line.slice(f.length + 2)) } catch { return null }
    if (!Array.isArray(v) || !v.every((x): x is string => typeof x === 'string')) return null
    out[f] = v
  }
  return out
}

/** 정보 조각에서 표시 줄을 뺀 줄들 (기록과 에이전트에게 보일 글). 본문 문단이면 그대로 */
export const plainInfo = (text: string): string => (isInfo(text) ? text.slice(MARK.length).trimStart() : text)
/** 에이전트가 적은 줄들을 칸들로 (표시 줄은 있어도 없어도 된다). 꼴이 깨졌으면 null */
export const readPlainInfo = (text: string): ConceptInfo | null => parseInfo(isInfo(text.trim()) ? text : `${MARK}\n${text.trim()}`)

/** 앞의 정보 조각(뒤 빈 줄까지)과 나머지로 나눈다. 없으면 head가 '' */
export function splitInfo(text: string): { head: string; body: string } {
  if (!isInfo(text)) return { head: '', body: text }
  const end = text.indexOf('\n\n')
  return end < 0 ? { head: text, body: '' } : { head: text.slice(0, end + 2), body: text.slice(end + 2) }
}

export const sameValues = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])
export const changedFields = (a: ConceptInfo, b: ConceptInfo): InfoField[] => INFO_FIELDS.filter((f) => !sameValues(a[f], b[f]))
