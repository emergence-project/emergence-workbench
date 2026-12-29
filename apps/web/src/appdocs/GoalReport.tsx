import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { entrustApi } from '../api'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { qk } from '../queries'
import { href } from '../router'
import { evidenceLinks } from './CheckList'
import { Sec } from './docParts'
import { atTime } from './docTime'
import { useEntrust } from './Entrust'
import { goalNote } from './goalNote'
import type { DocsModel } from './model'

const RESULT = { met: t('채워짐', 'Met'), short: t('모자람', 'Not met'), unsure: t('확인할 차례', 'You check'), none: t('확인 전', 'Not checked') }

/** 목표의 쪽 맨 위: 맡긴 명세를 모두 한 뒤 다른 에이전트가 조건마다 본 결과와 근거 (명세 143 PR 3). 마지막 보고가 남는다 */
export function GoalReport({ model, path, opts, repo }: { model: DocsModel; path: string; opts: RenderOptions; repo: string | null | undefined }) {
  const q = useQuery({ queryKey: qk.entrust, queryFn: entrustApi.get, enabled: model.editable, staleTime: 30_000, retry: false }), { busy, run } = useEntrust(false)
  const now = q.data?.run?.goals.find((g) => g.path === path), last = q.data?.goals.find((g) => g.path === path), g = now ?? last
  if (!g) return null
  const report = q.data?.report, unread = !now && !!report && !report.read && report.to === last?.to
  // 근거의 파일과 PR 번호는 명세의 근거 줄처럼 눌러 열 수 있다
  const line = (text: string) => <ObsidianMarkdown text={evidenceLinks(`  근거: ${text}`, model, repo).slice('  근거: '.length)} options={opts} />
  const row = (key: string, ui: string, title: ReactNode, sub: ReactNode, end?: ReactNode) => <li key={key} className="info-row" data-ui={ui}><div className="now-text"><div className="ad-line-title">{title}</div>{sub && <div className="ad-line-sub">{sub}</div>}</div>{end}</li>
  return <div className="ad-goal"><Sec ui="목표의 보고" name={t('목표의 보고', 'Report on the goal')} act={unread && <Button sm data-ui="보고를 읽음" disabled={busy} onClick={() => void run({ act: 'read' }).catch(() => undefined)}>{t('읽음', 'Mark as read')}</Button>}>
    <p className="h-sub">{[!now && last && `${atTime(last.from)} – ${atTime(last.to)}`, goalNote(g)].filter(Boolean).join(' · ')}</p>
    <div className="ad-group"><h3 className="side-label">{t('조건의 결과', 'Result of each condition')} {g.conditions.length}</h3>
    <ul className="info-list ag-plain ad-lines">{g.conditions.map((c) => row(c.id, '조건의 결과', line(`${c.id} ${c.text}`), c.why && line(c.why),
      g.chat && c.result !== 'none' ? <span className={c.result === 'met' ? 'muted' : 'ad-turn'}><TextButton inherit title={t('확인한 대화를 엽니다', 'Opens the conversation that checked it')} href={href({ page: 'agent', id: g.chat })}>{RESULT[c.result]} ›</TextButton></span> : <span className="muted info-row-meta">{RESULT[c.result]}</span>))}</ul></div>
    {g.next.length > 0 && <div className="ad-group"><h3 className="side-label">{t('다음에 할 것', 'For later')} {g.next.length}</h3>
      <ul className="info-list ag-plain ad-lines">{g.next.map((x, i) => row(String(i), '다음에 할 것', line(x), t('조건에 없어 하지 않음', 'Not done, because no condition asks for it')))}</ul></div>}
  </Sec></div>
}
