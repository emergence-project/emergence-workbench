// 글 속 [[링크]]가 가리키는 개념노트: 문헌노트와 작업 문서의 링크 칸이 함께 쓴다 (연구노트 · 개념노트의 링크는 서버가 센다)
import { useEffect, useState } from 'react'
import { conceptsApi, type LibraryInfo } from './api'
import type { NoteLink } from './LinkPane'
import { go } from './router'

/** 본문의 [[링크]] 이름, 처음 나온 차례 (수식 · 코드 · 그림은 뺀다) */
export function wikiNames(text: string): string[] {
  const plain = text.replace(/```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$|\$[^$\n]*\$|!\[\[[^\]\n]*\]\]/g, ' ')
  return [...new Set([...plain.matchAll(/\[\[([^\]|#\n]+)/g)].map((m) => m[1]!.split('/').pop()!.trim()).filter(Boolean))]
}

/** 본문의 [[링크]]가 가리키는 개념노트와 아직 없는 이름. info가 바뀌면 다시 찾는다 */
export function useWikiLinks(rid: string, body: string, info: LibraryInfo | null): { out: NoteLink[]; missing: NoteLink[] } {
  const names = wikiNames(body), key = names.join('\n')
  const [found, setFound] = useState<{ name: string; note: { id: string; title: string } | null }[]>([])
  useEffect(() => {
    let live = true
    void Promise.all((key ? key.split('\n') : []).map((name) => conceptsApi.resolve(name).then((note) => ({ name, note: note ?? null })).catch(() => null)))
      .then((all) => { if (live) setFound(all.filter((x) => x !== null)) })
    return () => { live = false }
  }, [key, info])
  const link = (id: string, title: string, missing?: true): NoteLink => ({ key: id, title, kind: 'concept', missing, onClick: () => go({ page: 'concept', rid, id }) })
  const notes = new Map(found.flatMap((x) => (x.note ? [[x.note.id, x.note.title] as const] : [])))
  return { out: [...notes].map(([id, title]) => link(id, title)), missing: found.filter((x) => !x.note).map((x) => link(x.name, x.name, true)) }
}
