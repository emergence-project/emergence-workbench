import { useQuery } from '@tanstack/react-query'
import { problemsApi, type FlowException, type ProblemRow } from './api/problems'
import { t } from './i18n'
import { EXCEPTION_NAME } from './problemNames'
import { qk } from './queries'
import { go } from './router'
import { agentName } from './taskView'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'

/**
 * 예외 기록 (11/11 사용자 결정 "해 보면서 판단": 2주 뒤 평가에 쓴다). 흐름의 규칙대로 되지 않은 일을 한 줄씩 모은다.
 * 흐름을 쓰던 때에 앱과 에이전트, 사용자가 적었고 지금은 읽기만 한다(명세 113). 파일은 workbench/problems/_exceptions/ (docs/repo-format.md §16).
 * 흐름 목록에서는 프로젝트 전체를, 흐름 하나에서는 그 흐름의 것만 접어서 보인다.
 */

const who = (name: string) => (name === 'user' ? t('사용자', 'You') : agentName(name))
const when = (s: string) => s.slice(5, 16).replace('-', '/').replace('T', ' ')
const errorOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function Exceptions({ rid, problem, flows }: { rid: string; problem?: string; flows?: ProblemRow[] }) {
  const q = useQuery({ queryKey: qk.problemExceptions(rid), queryFn: () => problemsApi(rid).exceptions() })
  const all = q.data ?? []
  const list = problem ? all.filter((e) => e.problem === problem) : all
  const question = (id: string) => flows?.find((p) => p.id === id)?.question ?? id
  const where = (e: FlowException) => (e.attempt ? e.attempt.toUpperCase() : '')
  return (
    <details className="pb-fold pb-exc" data-ui="예외 기록">
      <summary>{t('예외', 'Exceptions')} {list.length}<span className="pb-sum-hint">{t('규칙대로 되지 않은 일', 'Where the rules did not fit')}</span></summary>
      {list.length > 0 && <ul className="pb-exc-list">{list.map((e) => (
        <li key={e.id} data-ui="예외 줄" data-ui-item={e.what}>
          <Tag>{EXCEPTION_NAME[e.kind]}</Tag>
          <span className="pb-exc-what">{e.what}{e.instead && <span className="pb-exc-instead">{t(`대처: ${e.instead}`, `Instead: ${e.instead}`)}</span>}</span>
          <span className="pb-exc-meta">{who(e.by)} · {when(e.at)}{where(e) && (problem || !e.problem) && <> · {where(e)}</>}</span>
          {e.problem && !problem && <span className="pb-exc-meta">
            <TextButton muted onClick={() => go({ page: 'problems', rid, id: e.problem })}>{question(e.problem)}</TextButton>{where(e) && <> · {where(e)}</>}
          </span>}
        </li>
      ))}</ul>}
    </details>
  )
}
