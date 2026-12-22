// 작업물을 노트에 넣기 (명세 122): 옆에 열어 둔 노트 편집기의 커서 자리. 열어 둔 것이 없으면 고른 노트의 끝에 (OutputToNote.tsx)
import type { OutputRow } from './api'

const PICTURE = new Set(['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf'])

/** 노트 파일에서 작업물까지의 상대 경로. 둘 다 저장소 기준이다 */
function pathFrom(note: string, target: string): string {
  const from = note.split('/').slice(0, -1), to = target.split('/')
  let same = 0
  while (same < from.length && from[same] === to[same]) same++
  return [...from.slice(same).map(() => '..'), ...to.slice(same)].join('/')
}

export interface NoteInsert { text: string; /** 그림은 제 문단이다 */ block: boolean }
/** 노트에 적을 글: 그림 · PDF는 그림 문단, 나머지는 링크(노트에서 작업물 칩이 된다) */
export function outputInNote(note: string, o: Pick<OutputRow, 'folder' | 'name' | 'ext'>): NoteInsert {
  const path = pathFrom(note, `${o.folder}${o.name}`), url = /[\s()]/.test(path) ? `<${path}>` : path
  const block = PICTURE.has(o.ext), label = (block ? o.name.replace(/\.[^.]*$/, '') : o.name).replace(/[[\]]/g, '')
  return { text: `${block ? '!' : ''}[${label}](${url})`, block }
}

/** 글의 어디에 무엇을 넣을지. 그림은 커서가 있는 줄 뒤에 빈 줄을 두고 놓는다 */
export function placeInsert(doc: string, pos: number, { text, block }: NoteInsert): { at: number; insert: string } {
  if (!block) return { at: pos, insert: text }
  const end = doc.indexOf('\n', pos), at = end === -1 ? doc.length : end
  const before = doc.slice(0, at), after = doc.slice(at)
  const lead = !before.trim() ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  return { at, insert: lead + text + (!after ? '\n' : /^\n\s*(\n|$)/.test(after) ? '' : '\n') }
}

/** 고른 노트의 끝에 넣은 글 */
export function appendToNote(doc: string, item: NoteInsert): string {
  const nl = /\r\n/.test(doc) ? '\r\n' : '\n'
  const body = doc.replace(/\s+$/, '')
  return `${body}${body ? nl + nl : ''}${item.text}${nl}`
}

export interface OpenNote { rid: string; file: string; visible(): boolean; insert(item: NoteInsert): void }
const open: OpenNote[] = []
/** 노트 편집기가 열릴 때 알린다. 커서를 둘 때마다 use()로 맨 앞에 온다 */
export function openNote(n: OpenNote): { use(): void; close(): void } {
  open.unshift(n)
  const drop = () => { const i = open.indexOf(n); if (i !== -1) open.splice(i, 1) }
  return { use: () => { drop(); open.unshift(n) }, close: drop }
}
/** 지금 화면에 보이는 노트 편집기 (여럿이면 마지막에 쓴 것) */
export const noteBeside = (rid: string, file?: string): OpenNote | undefined => open.find((n) => n.rid === rid && (!file || n.file === file) && (file !== undefined || n.visible()))
