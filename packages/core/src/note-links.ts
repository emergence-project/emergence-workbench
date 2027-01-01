/**
 * 노트 글의 [이름](주소) 링크가 가리키는 것 (12/28). 규칙은 여기 하나다: 화면은 누를 때(web noteLinks.ts), 서버는 「링크」 칸의 목록을 모을 때(noteList.ts) 쓴다.
 * 상대 경로는 그 노트의 폴더에서 풀고, 앱 주소(#/r/…)는 노트 · 작업 · 개념노트의 것만 읽는다.
 */
import { sameNoteFile } from './comment-target.js'
import { topicKey } from './topic-key.js'

export type NoteLinkTarget =
  | { kind: 'note'; rid: string; file: string }
  | { kind: 'task'; rid: string; task: string }
  | { kind: 'concept'; id: string }
  | { kind: 'file'; rid: string; path: string }

/** 저장소 글(file) 속에 적힌 경로를 저장소 맨 위 기준으로: 그 글의 폴더에서 풀고, /로 시작하면 맨 위에서. 저장소 밖이면 없음 (서버의 repoRelative가 다시 막는다) */
export function repoPathFrom(file: string, src: string): string | undefined {
  let asked: string
  try { asked = decodeURIComponent(src.replace(/[?#].*$/, '')).replace(/\\/g, '/') } catch { return undefined }
  if (!asked) return undefined
  const out = asked.startsWith('/') ? [] : file.split('/').slice(0, -1)
  for (const part of asked.split('/')) {
    if (part === '..') { if (out.pop() === undefined) return undefined } else if (part && part !== '.') out.push(part)
  }
  return out.join('/') || undefined
}

const TASK = /^workbench\/tasks\/([^/]+)\.md$/

/**
 * file 노트에 적힌 경로 링크(to)가 가리키는 것. 웹 · 메일 주소와 #으로 시작하는 주소는 undefined, 저장소 밖이거나 풀 수 없는 경로는 null.
 * notes = 이 프로젝트의 노트 파일들. 주제 폴더를 옮긴 노트도 찾는다
 */
export function pathLinkTarget(rid: string, file: string, to: string, notes: readonly string[]): NoteLinkTarget | null | undefined {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(to)) return undefined
  const path = repoPathFrom(file, to)
  if (!path) return null
  const task = TASK.exec(path)?.[1]
  if (task) return { kind: 'task', rid, task }
  const note = notes.includes(path) ? path : notes.find((n) => sameNoteFile(n, path))
  return note ? { kind: 'note', rid, file: note } : { kind: 'file', rid, path }
}

/** 앱 주소(#/r/<프로젝트>/w · k · c/…, #/library/t/…)가 가리키는 노트 · 작업 · 개념노트. 그 밖의 주소는 undefined. 주소의 모양은 web router.ts의 href가 정한다 */
export function appLinkTarget(to: string): NoteLinkTarget | undefined {
  const hash = /^#(\/[^?#]*)/.exec(to)?.[1]
  if (!hash) return undefined
  let parts: string[]
  try { parts = hash.split('/').filter(Boolean).map(decodeURIComponent) } catch { return undefined }
  const [page, a, b, c] = parts
  if (page === 'library') return a === 't' && b ? { kind: 'concept', id: b } : undefined
  if (page !== 'r' || !a || !c) return undefined
  if (b === 'w') return { kind: 'note', rid: a, file: c }
  if (b === 'k') return { kind: 'task', rid: a, task: c }
  return b === 'c' ? { kind: 'concept', id: c } : undefined
}

const LINK = /(!?)\[(?:[^[\]\\]|\\.|\[[^[\]]*\])*\]\(\s*(?:<([^<>\n]*)>|((?:[^\s()\\]|\\.|\([^\s()]*\))+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g

/** [[폴더/이름.md]]의 이름 */
export const linkName = (name: string): string => (name.trim().split('/').pop() ?? '').replace(/\.md$/, '')
/** 프로젝트 안에서 [[이름]]이 가리키는 노트: 제목이 폴더 이름(id)보다 먼저, 같으면 목록의 앞 노트 (서버 noteList.ts noteLinks와 같다) */
export function nameMap<T extends { title: string; id: string }>(notes: readonly T[]): Map<string, T> {
  const out = new Map<string, T>()
  for (const key of [(n: T) => topicKey(n.title), (n: T) => topicKey(n.id)]) for (const n of notes) { const k = key(n); if (k && !out.has(k)) out.set(k, n) }
  return out
}
/** 그 프로젝트에서 이 노트에 닿는 이름. 제목이 다른 노트에 가려지거나 링크에 쓸 수 없는 글자가 있으면 폴더 이름, 그것도 안 되면 null */
export const nameOf = <T extends { title: string; id: string }>(names: Map<string, T>, note: T): string | null =>
  [note.title, note.id].find((n) => !/[|#[\]\n/^]/.test(n) && names.get(topicKey(n)) === note) ?? null

/** 링크로 읽지 않는 곳: 코드 블록 · 숨긴 메모 · `코드` */
const SKIP = /^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\2[`~]*[ \t]*$|(?![\s\S]))|<!--[\s\S]*?-->|(`+)(?!`)[^\n]*?[^`\n]\3(?!`)/gm
const WIKI = /(!?)\[\[([^\]|#\n]+)(#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g
const HREF = /(!?)(\[(?:[^[\]\\]|\\.|\[[^[\]]*\])*\]\(\s*)(?:<([^<>\n]*)>|((?:[^\s()\\]|\\.|\([^\s()]*\))+))/g

/** 노트에 적힌 [[이름#절|보이는 글]] 하나. embed면 ![[…]] */
export interface WikiLink { embed: boolean; name: string; section: string; alias?: string }
/** 링크 하나를 바꿀 글. null이면 그대로 둔다 */
export interface LinkRewrite {
  wiki(link: WikiLink): string | null
  /** 주소만 바꾼다. image면 ![설명](주소) */
  href(to: string, image: boolean): string | null
}

/** 앱 주소의 한 칸. 괄호도 바꿔 [이름](주소) 안에서 끊기지 않게 한다 */
const addressPart = (s: string) => encodeURIComponent(s).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))
/** 노트 · 작업 · 파일의 앱 주소 (모양은 web router.ts의 href, 읽기는 appLinkTarget) */
export const appAddressOf = (to: NoteLinkTarget): string => to.kind === 'concept' ? `#/library/t/${addressPart(to.id)}`
  : `#/r/${addressPart(to.rid)}/${to.kind === 'note' ? `w/${addressPart(to.file)}` : to.kind === 'task' ? `k/${addressPart(to.task)}` : `f/${addressPart(to.path)}`}`

/** Markdown 본문(머리말을 뺀 글)의 링크를 바꾼다. 나머지 글자는 그대로다. 코드와 숨긴 메모 안은 건드리지 않는다 */
export function rewriteNoteLinks(body: string, to: LinkRewrite): string {
  const part = (s: string) => s
    .replace(WIKI, (all, bang: string, name: string, section: string | undefined, alias: string | undefined) =>
      to.wiki({ embed: !!bang, name: name.trim(), section: section?.trim() ?? '', ...(alias?.trim() && { alias }) }) ?? all)
    .replace(HREF, (all, bang: string, head: string, angled: string | undefined, plain: string | undefined) => {
      const next = to.href(angled ?? plain ?? '', !!bang)
      return next === null ? all : `${bang}${head}${/[\s()]/.test(next) ? `<${next}>` : next}`
    })
  let out = '', at = 0
  for (const m of body.matchAll(SKIP)) { out += part(body.slice(at, m.index)) + m[0]; at = m.index + m[0].length }
  return out + part(body.slice(at))
}

/** 노트에 적힌 링크를 나온 순서로. 그림 주소와 코드 · 숨긴 메모 안의 것은 뺀다 */
export function linksInOrder(body: string): ({ name: string } | { href: string })[] {
  const seen = body.replace(SKIP, (m) => ' '.repeat(m.length))
  return [
    ...[...seen.matchAll(WIKI)].map((m) => ({ at: m.index, link: { name: linkName(m[2] ?? '') } })),
    ...[...seen.matchAll(LINK)].filter((m) => !m[1]).map((m) => ({ at: m.index, link: { href: m[2] ?? m[3] ?? '' } })),
  ].sort((a, b) => a.at - b.at).map((x) => x.link)
}

/** Markdown 글의 [이름](주소) 주소들, 나온 순서. 그림과 코드 · 숨긴 메모 안의 것은 뺀다 */
export function markdownHrefs(text: string): string[] {
  const seen = text.replace(/^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\2[`~]*[ \t]*$|(?![\s\S]))/gm, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(`+)(?!`)[^\n]*?[^`\n]\1(?!`)/g, '')
  return [...seen.matchAll(LINK)].filter((m) => !m[1]).map((m) => m[2] ?? m[3]!)
}
