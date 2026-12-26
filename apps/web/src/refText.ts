import { t } from './i18n'
import { looksLikeRepoPath } from './repoPaths'
import { href } from './router'

/**
 * 글 입력란의 @ · [[ 참조 (12/23 사용자 결정 「기본 설정으로」): 노트 · 개념노트 · 문헌 · 파일을 이름으로 찾아 넣는다.
 * 여기는 글을 읽고 만드는 것만, 찾기와 메뉴는 RefMenu.tsx.
 */
/** agent = 기록 입력란에서 @로 부르는 에이전트 */
export type RefKind = 'agent' | 'note' | 'concept' | 'paper' | 'file'
/** key = 노트 · 파일의 저장소 경로, 개념노트 id, 문헌의 bib 키, 에이전트를 부르는 이름. link = 개념노트의 [[이름]]에 쓸 이름 */
export interface RefItem { kind: RefKind; key: string; title: string; meta?: string; link?: string }
export interface RefAt { start: number; end: number; query: string }

export const refKindName = (k: RefKind): string => ({ agent: t('에이전트', 'Agent'), note: t('노트', 'Note'), concept: t('개념노트', 'Concept note'), paper: t('문헌', 'Paper'), file: t('파일', 'File') })[k]

/** 커서 앞의 @낱말 · [[이름. 메일 주소의 @(앞이 띄어 있지 않음)는 아니다. 닫는 ]]가 바로 뒤에 있으면 함께 바꾼다 */
export function refAt(text: string, caret: number): RefAt | null {
  const before = text.slice(0, caret)
  const wiki = /\[\[([^\]\n]*)$/.exec(before)
  if (wiki) return { start: wiki.index, end: caret + (text.startsWith(']]', caret) ? 2 : 0), query: wiki[1]!.trim() }
  const at = /(?:^|\s)@([^\s@]*)$/.exec(before)
  return at ? { start: caret - at[1]!.length - 1, end: caret, query: at[1]! } : null
}

/**
 * 기록 입력란에서 @ 뒤에 맞는 에이전트 (12/26: @는 에이전트를 부르는 글자이기도 한데 목록에는 노트만 떴다). [[ 는 참조만 찾는다.
 * 이름을 다 적었으면 고를 것이 없다: Enter는 줄을 바꾼다
 */
export function agentRefs(typed: string): RefItem[] {
  const q = /^@(.*)$/.exec(typed)?.[1]?.toLowerCase()
  return q === undefined ? [] : ['Claude', 'Codex', 'Gemini'].filter((n) => n.toLowerCase().startsWith(q) && n.length > q.length).map((n) => ({ kind: 'agent', key: n.toLowerCase(), title: `@${n}` }))
}

const label = (s: string) => s.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim()
/** encodeURIComponent가 두는 괄호까지: 마크다운 링크의 주소를 끊지 않게 */
const address = (s: string) => s.replace(/\(/g, '%28').replace(/\)/g, '%29')

/** A repository path with only the characters a link address cannot hold (blanks, brackets) escaped. repoPaths.tsx linkedPath undoes it */
export const linkPath = (path: string): string => path.replace(/%/g, '%25').replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')

/** The link to put in the text. A path with blanks or brackets is escaped in the address only. A path that cannot open as a link (a top-level file, no folder) goes in as code */
export function refLink(x: RefItem, rid?: string): string {
  if (x.kind === 'agent') return `@${x.key} `
  if (x.kind === 'concept') return `[${label(x.title)}](${address(href(rid ? { page: 'concept', rid, id: x.key } : { page: 'library', topic: x.key }))})`
  if (x.kind === 'paper') return `[${label(x.title)}](${address(href({ page: 'shelf', open: x.key }))})`
  const to = linkPath(x.key)
  return looksLikeRepoPath(to) ? `[${label(x.title)}](${to})` : `\`${x.key}\``
}

/** 작업의 참고 자료 한 줄로: 경로 · [[개념노트]] · [@문헌] */
export const refString = (x: RefItem): string => (x.kind === 'concept' ? `[[${x.link ?? x.title}]]` : x.kind === 'paper' ? `[@${x.key}]` : x.key)

/** 적힌 참고 자료 한 줄을 읽는다. 아는 꼴이 아니면(설명이 붙은 글 등) null이고 글 그대로 보인다 */
export function readRef(s: string): { kind: RefKind; key: string } | null {
  const concept = /^\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]$/.exec(s), paper = /^\[@([^\]\s;,]+)\]$/.exec(s)
  if (concept) return { kind: 'concept', key: concept[1]!.trim() }
  if (paper) return { kind: 'paper', key: paper[1]! }
  const path = s.replace(/^\.\//, '')
  return looksLikeRepoPath(path) ? { kind: /\/note\.(md|tex)$/.test(path) ? 'note' : 'file', key: path } : null
}

/**
 * A reference line that is one web address, or null. Only http and https open: any other scheme (javascript:, data:, file: …), an address with
 * a blank inside, or text around the address stays plain text. Returns the address as written.
 */
export function webRef(s: string): string | null {
  const text = s.trim()
  // a host must follow the two slashes: the URL parser would read `https:///c` as the host `c`
  if (!/^https?:\/\/[^\s/?#]\S*$/i.test(text)) return null
  try {
    const u = new URL(text)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname ? text : null
  } catch { return null }
}

/** 참고 자료 칸의 값: 칩이 된 것과 아직 적는 글. 적는 글도 보낼 때 함께 간다 */
export interface RefsValue { list: string[]; typed: string }
export const refsOf = ({ list, typed }: RefsValue): string[] => addRefs(list, /^\s*(@|\[\[)?\s*$/.test(typed) ? '' : typed)
/** 줄마다 하나씩 더한다. 이미 있는 것은 더하지 않는다 */
export function addRefs(list: readonly string[], text: string): string[] {
  const out = [...list]
  for (const x of text.split('\n').map((l) => l.trim())) if (x && !out.includes(x)) out.push(x)
  return out
}
