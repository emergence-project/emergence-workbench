import { describe, expect, it, vi } from 'vitest'
import { parseInline } from '@rw/core'
import { noteLink, noteLinkPicks } from './noteLink'
import { linkedPath, looksLikeRepoPath } from './repoPaths'

const names = { note: '노트', file: '파일' }
const notes = [{ title: 'Kempe 사슬', file: 'workbench/topics/kempe/chain/note.md' }, { title: '빈칸 노트', file: 'notes/my note (1).md' }]

describe('설명 칸의 노트 링크', () => {
  it('넣은 링크를 글이 그대로 링크로 읽고, 빈칸 · 괄호가 든 경로도 되돌아온다', () => {
    for (const path of ['notes/a.md', 'notes/my note (1).md', 'notes/100%.md']) {
      const [link] = parseInline(noteLink('이름 [1]', path))
      expect(link).toMatchObject({ kind: 'link', text: '이름 (1)' })
      const to = link!.kind === 'link' ? link!.href : ''
      expect(looksLikeRepoPath(to)).toBe(true)
      expect(linkedPath(to)).toBe(path)
    }
  })
  it('노트를 이름 · 경로로 찾고, 고르면 링크를 넣는다', () => {
    const insert = vi.fn()
    const picks = noteLinkPicks('kem', notes, [], insert, names)
    expect(picks.map((p) => p.label)).toEqual(['Kempe 사슬'])
    picks[0]!.run()
    expect(insert).toHaveBeenCalledWith('[Kempe 사슬](workbench/topics/kempe/chain/note.md)')
  })
  it('파일은 두 글자부터, 노트의 파일과 저장소 맨 위 파일은 빼고', () => {
    const files = [{ path: notes[0]!.file }, { path: 'README.md' }, { path: 'code/check_kempe.py' }]
    expect(noteLinkPicks('k', notes, files, vi.fn(), names).map((p) => p.meta)).toEqual(['노트'])
    expect(noteLinkPicks('kempe', notes, files, vi.fn(), names).map((p) => p.label)).toEqual(['Kempe 사슬', 'code/check_kempe.py'])
    expect(noteLinkPicks('readme', notes, files, vi.fn(), names)).toEqual([])
  })
})
