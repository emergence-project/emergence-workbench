/**
 * 노트의 출처 링크 (명세 109, 설계는 명세 102 절 9): 노트 본문의 글이 어느 작업의 어느 주장에서 왔는지 적는 보통 Markdown 링크다.
 *   [작업 제목 · C-05](../tasks/<작업 id>.md#claim=C-05&mark=<반영할 때 지문의 SHA-256>)
 * 「노트에 반영됨」 · 수정 검토의 「출처」 칸 · 노트의 주의 태그는 모두 이 링크에서 계산하고 따로 저장하지 않는다.
 * 경로는 읽지 않는다: 노트를 옮겨도 작업 id와 주장 id로 찾는다.
 */
import type { Claim, ClaimMark } from './contract/tasks.js'
import { frontMatterEnd } from './front-matter.js'
import { sha256Hex } from './sha256.js'
import type { MarkCompare } from './task-status.js'

export interface ClaimRef { task: string; claim: string; mark: string }
export interface ClaimLink extends ClaimRef {
  /** 링크 글 */
  text: string
  /** 글에서의 자리 [start, end)와 지문 해시가 시작하는 자리 */
  start: number; end: number; markAt: number
}

const TARGET = String.raw`(?:[^()\s<>:]*\/)?tasks\/(\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*)\.md#claim=(C-\d{2,})&mark=([0-9a-f]{64})`
const HREF = new RegExp(`^${TARGET}$`)
const LINK = new RegExp(String.raw`(?<![\\!])\[((?:[^\[\]\\]|\\.)*)\]\(${TARGET}\)`, 'g')

/** 링크 주소가 출처 링크면 그 작업 · 주장 · 지문 */
export function claimRefOf(href: string): ClaimRef | undefined {
  const m = HREF.exec(href)
  return m ? { task: m[1]!, claim: m[2]!, mark: m[3]! } : undefined
}

const blank = (s: string) => s.replace(/[^\r\n]/g, ' ')

/** 머리말과 코드(울타리 · 들여쓴 블록 · 글 속 코드)를 같은 길이의 빈칸으로 가린다. 자리는 그대로다 */
export function withoutCode(text: string): string {
  const front = frontMatterEnd(text)
  let fence: string | undefined
  // 들여쓴 줄은 문단이나 목록이 이어지는 것일 수 있다: 빈 줄 뒤이고 목록 밖일 때만 코드다
  let afterBlank = true, inList = false, indented = false
  const masked = (text.slice(front).match(/[^\n]*\n|[^\n]+$/g) ?? []).map((line) => {
    const mark = /^[ \t]*(?:>[ \t]?)*[ \t]*(?:[-*+][ \t]+|\d+[.)][ \t]+)?(`{3,}|~{3,})(.*)/.exec(line)
    if (fence) {
      if (mark && mark[1]![0] === fence[0] && mark[1]!.length >= fence.length && !mark[2]!.trim()) fence = undefined
      return blank(line)
    }
    // 여는 울타리의 이름에는 `가 없다 (한 줄 코드 ```a```와 가른다)
    if (mark && !(mark[1]![0] === '`' && mark[2]!.includes('`'))) { fence = mark[1]!; afterBlank = false; indented = false; return blank(line) }
    if (!line.trim()) { afterBlank = true; return line }
    const deep = /^(?: {4}|\t)/.test(line)
    indented = deep && !inList && (afterBlank || indented)
    if (!deep) inList = /^\s*(?:[-*+]|\d+[.)])\s/.test(line) || (inList && (!afterBlank || /^\s/.test(line)))
    afterBlank = false
    return indented ? blank(line) : line
  }).join('')
  return blank(text.slice(0, front)) + masked.replace(/(?<!`)(`+)(?!`)((?:(?!\n[ \t]*\r?\n)[\s\S])*?)(?<!`)\1(?!`)/g, blank)
}

/** 글의 출처 링크들 (글의 차례대로). 코드 안의 것은 세지 않는다 */
export function claimLinks(text: string): ClaimLink[] {
  if (!text.includes('#claim=')) return []
  return [...withoutCode(text).matchAll(LINK)].map((m) => {
    const end = m.index + m[0].length
    return { task: m[2]!, claim: m[3]!, mark: m[4]!, text: m[1]!, start: m.index, end, markAt: end - 65 }
  })
}

export const refKey = (r: ClaimRef): string => `${r.task}#${r.claim}@${r.mark}`

/**
 * 지문 전체의 해시: 어느 판을 승인했는지 가린다. 적은 때(at)와 git이 추적했는지(git)는 넣지 않는다:
 * 근거가 그대로인데 다시 승인하거나 커밋했다고 다른 판이 되지 않게. 항목의 차례도 보지 않는다
 */
export function markHash(mark: ClaimMark): string {
  const rows = (list: readonly Record<string, unknown>[]) => list.map((i) => JSON.stringify([i.kind ?? null, i.ref ?? null, i.path ?? null, i.hash ?? null, i.skip ?? null])).sort()
  return sha256Hex(JSON.stringify([mark.version, rows(mark.items), mark.more ? rows(mark.more) : null]))
}

/** 노트에 반영할 수 있는 주장: 승인했고, 지문이 판정 때와 같고(재확인 필요 · 비교 못 함이 아님), 다른 주장으로 바뀌지 않았다. 근거의 사실 태그는 막지 않는다 */
export const canPutInNote = (c: Pick<Claim, 'verdict' | 'replacedBy' | 'mark'>, result: MarkCompare | undefined): boolean =>
  c.verdict === 'approve' && !c.replacedBy && !!c.mark && result === 'match'

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** 출처 링크 하나. 제목의 대괄호는 링크를 깨뜨려 소괄호로 바꾼다 */
export function claimLink(title: string, r: ClaimRef): string {
  const name = oneLine(title).replace(/\\/g, '').replace(/\[/g, '(').replace(/\]/g, ')').replace(/`/g, "'")
  return `[${name} · ${r.claim}](../tasks/${r.task}.md#claim=${r.claim}&mark=${r.mark})`
}

/**
 * 「넣기」가 넣는 글 (처음 꼴): 주장마다 문단 하나 = 주장 문장 + 조건 + 출처 링크. 글의 꼴을 정하는 곳은 여기 하나다.
 * 문장 맨 앞이 제목 · 목록 · 인용 · 코드 울타리로 읽히지 않게 막는다
 */
export function claimParagraph(title: string, c: Pick<Claim, 'statement' | 'condition'>, r: ClaimRef, lang: 'ko' | 'en'): string {
  const statement = oneLine(c.statement).replace(/^(#{1,6}(?=\s)|[-+*](?=\s)|>|`{3,}|~{3,}|\|)/, '\\$1').replace(/^(\d+)([.)])(?=\s)/, '$1\\$2')
  const condition = oneLine(c.condition ?? '')
  return [statement, condition && `(${lang === 'ko' ? '조건' : 'Condition'}: ${condition})`, claimLink(title, r)].filter(Boolean).join(' ')
}

/** 출처 링크가 가리키는 주장의 지금 상태. 다르면 노트의 링크에 주의 태그가 붙는다 */
export const CLAIM_LINK_STATES = ['ok', 'recheck', 'old', 'dropped', 'replaced', 'gone', 'unable'] as const
export type ClaimLinkState = (typeof CLAIM_LINK_STATES)[number]

/** claim이 없으면 출처 확인 불가. result = 승인한 주장의 지문을 지금과 견준 결과 */
export function claimLinkState(claim: Pick<Claim, 'verdict' | 'replacedBy' | 'mark'> | undefined, mark: string, result: MarkCompare | undefined): ClaimLinkState {
  if (!claim) return 'gone'
  if (claim.verdict === 'discard') return 'dropped'
  if (claim.replacedBy) return 'replaced'
  if (!claim.mark || markHash(claim.mark) !== mark) return 'old'
  // 같은 판이지만 승인을 거두었다 (의견 보내기 · 멈춤)
  if (claim.verdict !== 'approve' || result === 'changed') return 'recheck'
  return result === 'match' ? 'ok' : 'unable'
}
