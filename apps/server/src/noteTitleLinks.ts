import { frontMatterEnd, linkName, nameMap, rewriteNoteLinks, topicKey } from '@rw/core'
import type { NoteRow } from '@rw/core/contract/notes'

/**
 * 프로젝트 노트의 제목을 바꿀 때 고칠 [[링크]] (2026-12-28 사용자 결정). 이 프로젝트의 노트만 본다: 다른 곳에서는 제목이 아니라 앱 주소로 잇는다.
 * - 지금 이 노트로 가는 옛 제목의 링크를 새 제목으로 바꾼다. 적어 둔 보이는 글과 #절은 그대로다.
 * - 새 제목이 다른 노트와 같으면 폴더 이름으로 잇고 새 제목을 보인다. 새 제목 때문에 다른 노트로 가던 링크가 이 노트로 오게 되면 그것도 그 노트의 폴더 이름으로 잇는다.
 * - 절이 없는 ![[이름]]은 같은 이름의 그림일 수 있어 그대로 둔다.
 */
export interface TitleNote { row: Pick<NoteRow, 'id' | 'type' | 'file' | 'title' | 'format' | 'locked'>; body: string }
export interface TitleLink { file: string; locked: boolean; raw: string; next: string }

/** 목록의 차례 (Workbench.ownNotes): 연구노트 다음 계산 노트, 그 안은 이름순, 이름이 같으면 폴더 차례 */
const listed = (a: TitleNote['row'], b: TitleNote['row']) => (a.type === b.type ? a.title.localeCompare(b.title) || (a.file < b.file ? -1 : 1) : a.type === 'note' ? -1 : 1)

export function titleLinks(notes: readonly TitleNote[], file: string, title: string): TitleLink[] {
  const before = notes.map((n) => n.row).sort(listed)
  const was = nameMap(before), me = before.find((r) => r.file === file)
  if (!me) return []
  const after = before.map((r) => (r === me ? { ...r, title } : r)).sort(listed)
  const now = nameMap(after), old = topicKey(me.title)
  /** 하나로 정해지는 이름. 없으면 null (링크를 그대로 둔다) */
  const nameFor = (note: TitleNote['row']): string | null => {
    const shared = after.filter((r) => topicKey(r.title) === topicKey(note.title)).length > 1
    return [...(shared ? [] : [note.title]), note.id].find((n) => !/[|#[\]\n/^]/.test(n) && now.get(topicKey(n))?.file === note.file) ?? null
  }
  return notes.filter((n) => n.row.format === 'md').flatMap(({ row, body }) => {
    const at = frontMatterEnd(body)
    const next = body.slice(0, at) + rewriteNoteLinks(body.slice(at), {
      wiki: ({ embed, name, section, alias }) => {
        const key = topicKey(linkName(name)), hit = was.get(key)
        if (!hit || (embed && !section)) return null
        const renamed = hit === me && key === old
        if (!renamed && now.get(key)?.file === hit.file) return null
        const target = after.find((r) => r.file === hit.file), to = target && nameFor(target)
        if (!target || !to) return null
        const shown = alias ?? (embed || to === target.title || /[[\]|\n]/.test(target.title) ? undefined : target.title)
        return `${embed ? '!' : ''}[[${to}${section}${shown === undefined ? '' : `|${shown}`}]]`
      },
      href: () => null,
    })
    return next === body ? [] : [{ file: row.file, locked: row.locked === true, raw: body, next }]
  })
}
