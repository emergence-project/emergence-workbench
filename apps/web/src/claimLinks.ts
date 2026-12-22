import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { refKey, type ClaimLinkState, type ClaimRef } from '@rw/core'
import type { ClaimNotes } from '@rw/core/contract/claimNotes'
import { tasksApi } from './api'
import { msKey, setSession } from './blockSession'
import { josa, t } from './i18n'
import type { RenderOptions } from './ObsidianMarkdown'
import { qk } from './queries'
import { go } from './router'

/** 노트의 출처 링크 (명세 109)를 화면이 읽는 곳: 주의 태그의 글, 링크가 있는 자리 열기, 노트를 그릴 때의 상태 */

/** 출처 링크의 주의 태그. 노트 글도 내 차례도 바꾸지 않는다 */
export function claimCaution(state: ClaimLinkState, by?: string): string | undefined {
  switch (state) {
    case 'ok': return undefined
    case 'recheck': return t('재확인 필요', 'Needs a recheck')
    case 'old': return t('이전 버전의 주장', 'Earlier version of the claim')
    case 'dropped': return t('폐기된 주장', 'Dropped claim')
    case 'replaced': return by ? t(`${by}${josa(by, '로')} 바꿈`, `Replaced by ${by}`) : t('다른 주장으로 바뀜', 'Replaced by another claim')
    case 'gone': return t('출처 확인 불가', 'Source not found')
    case 'unable': return t('근거를 비교하지 못함', 'Evidence not compared')
  }
}

/** 노트를 열어 그 링크가 있는 줄로 간다 */
export function openClaimInNote(rid: string, n: Pick<ClaimNotes['notes'][number], 'file' | 'line' | 'claim'>, key: string): void {
  setSession(msKey(rid, key), { reveal: { file: n.file, line: n.line, word: `· ${n.claim}`, nonce: Date.now() } })
  go({ page: 'part', rid, file: n.file })
}

/** 노트 본문을 그릴 때 출처 링크마다 붙일 주의 태그. 열 때마다 다시 견준다(근거 파일은 노트와 따로 바뀐다) */
export function useClaimCautions(rid: string, file: string | undefined, text: string): RenderOptions['claimCaution'] {
  const on = !!file && text.includes('#claim=')
  const links = useQuery({ queryKey: qk.noteClaims(rid, file ?? ''), queryFn: () => tasksApi(rid).noteClaims(file ?? ''), enabled: on, refetchOnMount: 'always' }).data
  return useMemo(() => {
    if (!on || !links) return undefined
    const by = new Map(links.map((l) => [refKey(l), claimCaution(l.state, l.by)]))
    return (r: ClaimRef) => by.get(refKey(r))
  }, [on, links])
}
