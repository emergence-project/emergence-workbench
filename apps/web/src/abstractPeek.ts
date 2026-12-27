import { useEffect, useState } from 'react'
import { papersApi, type PaperRow } from './api'

/**
 * 고른 논문의 초록 (명세 153): 넣기 전 논문과 같은 길(papersApi.peek)로 arXiv나 Crossref에서 받는다.
 * 앱을 켠 동안만 기억하고 파일로 두지 않는다. 목록을 훑을 때마다 번호를 보내지 않게 고른 채 WAIT이 지난 뒤에 받는다
 */
type Ids = Pick<PaperRow, 'eprint' | 'doi'>
type Peek = (id: string) => Promise<{ abstract?: string; offline?: boolean }>
export const WAIT = 500

/** 받은 초록 ('' = 찾아보았으나 없음). 인터넷이 끊겨 못 받은 것은 적지 않아 다시 고르면 다시 받는다 */
const known = new Map<string, string>()
export const abstractKey = (p: Ids) => (p.eprint || p.doi ? `${p.eprint ?? ''}|${p.doi ?? ''}` : '')

/** arXiv 번호로 먼저, 초록이 없으면 DOI로 한 번 더. 받지 못하면 '' */
export async function loadAbstract(p: Ids, peek: Peek = papersApi.peek): Promise<string> {
  const key = abstractKey(p)
  const had = known.get(key)
  if (had !== undefined) return had
  let sure = true
  for (const id of [p.eprint, p.doi]) {
    if (!id) continue
    try {
      const r = await peek(id)
      if (r.abstract) { known.set(key, r.abstract); return r.abstract }
      if (r.offline) sure = false
    } catch { sure = false }
  }
  if (key && sure) known.set(key, '')
  return ''
}

/** 고른 채 WAIT이 지나면 받아 알린다. 돌려주는 함수로 그만두면(다른 논문을 고름) 늦게 온 초록도 알리지 않는다 */
export function watchAbstract(p: Ids, onText: (text: string) => void, peek?: Peek): () => void {
  let live = true
  const timer = setTimeout(() => { void loadAbstract(p, peek).then((text) => { if (live) onText(text) }) }, WAIT)
  return () => { live = false; clearTimeout(timer) }
}

/** 이 논문의 초록. 받기 전이거나 없으면 '' */
export function useAbstract({ eprint, doi }: Ids): string {
  const key = abstractKey({ eprint, doi })
  const [got, setGot] = useState({ key: '', text: '' })
  useEffect(() => {
    if (!key || known.has(key)) return
    return watchAbstract({ eprint, doi }, (text) => setGot({ key, text }))
  }, [key, eprint, doi])
  return known.get(key) ?? (got.key === key ? got.text : '')
}
