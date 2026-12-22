import type { ClaimRef } from '@rw/core'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { useTaskScan } from './projectQueries'
import { go } from './router'

/** 출처 링크들의 이름 「작업 제목 · C-05」 (명세 109): 수정 검토의 「출처」 칸 · 절 줄 · 오른쪽 칸이 함께 쓴다. 누르면 그 작업의 그 주장으로 간다. max를 넘으면 수만 */
export function ClaimSources({ rid, refs, max = Infinity }: { rid: string; refs: readonly ClaimRef[]; max?: number }) {
  const tasks = useTaskScan(rid).data?.tasks ?? []
  const all = [...new Map(refs.map((r) => [`${r.task}#${r.claim}`, r])).values()]
  const name = (r: ClaimRef) => `${tasks.find((x) => x.id === r.task)?.title ?? r.task} · ${r.claim}`
  return <span data-ui="출처 이름" title={all.map(name).join('\n')}>
    {all.slice(0, max).map((r, i) => <span key={`${r.task}#${r.claim}`}>{i > 0 && ', '}<TextButton inherit type="button" onClick={() => go({ page: 'task', rid, task: r.task, claim: r.claim })}>{name(r)}</TextButton></span>)}
    {all.length > max && <span className="muted"> {t(`외 ${all.length - max}`, `+${all.length - max}`)}</span>}
  </span>
}
