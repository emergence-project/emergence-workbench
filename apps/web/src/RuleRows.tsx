import { useState, type ReactNode } from 'react'
import type { AgentRules } from './api'
import { t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { TextButton } from './parts/Button'
import { cx } from './parts/cx'
import { useRepoFile } from './repoPaths'
import { reviewStatusLabel } from './reviewStatus'
import { go } from './router'

/** 결정의 status가 끝난 것(뒤집힘·닫힘)이면 흐리게 */
const ENDED = new Set(['superseded', 'closed'])

/** 누르면 아래에 글을 펼치는 줄 (규칙 쪽의 결정 · 앱이 모은 글). 펼친 동안만 글을 그린다 */
export function FoldRow({ ui, title, meta, tip, ended, children }: { ui: string; title: string; meta: string; tip?: string; ended?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <li><details data-ui={ui} onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary className={cx('info-row', ended && 'ended')} title={tip}>
      <span className="info-row-title">{title}</span><span className="muted info-row-meta">{meta}</span>
    </summary>
    {open && <div className="info-decision-body">{children}</div>}
  </details></li>
}

/** 결정 줄 하나 (명세 59): 누르면 본문을 펼친다(읽기만). 고치려면 「파일로 열기」로 저장소 파일을 연다 (결정은 앱에서 고치지 않는다, 할 일 53) */
export function DecisionRow({ rid, d }: { rid: string; d: AgentRules['decisions'][number] }) {
  const date = /^(\d{4}-\d{2}-\d{2})-/.exec(d.file.split('/').pop() ?? '')?.[1]
  return <FoldRow ui="결정 줄" title={d.title} meta={[d.status && reviewStatusLabel(d.status), date].filter(Boolean).join(' · ')} tip={d.file} ended={ENDED.has(d.status)}><DecisionBody rid={rid} file={d.file} /></FoldRow>
}

function DecisionBody({ rid, file }: { rid: string; file: string }) {
  const q = useRepoFile(rid, file, true)
  const text = q.data?.text?.replace(/^---\n[\s\S]*?\n---\n/, '')
  return <div data-ui="결정 본문">
    {q.isLoading ? <p className="muted">{t('읽는 중…', 'Loading…')}</p>
      : q.error || q.data?.status !== 'here' ? <p className="error-text">{t('결정 파일을 읽지 못했습니다.', 'Could not read the decision file.')}</p>
      : <ObsidianMarkdown text={text ?? ''} />}
    {q.data?.truncated && <p className="muted">{t('길어서 앞부분만 보입니다.', 'Long file: only the beginning is shown.')}</p>}
    <TextButton className="info-decision-open" data-ui="결정 파일 열기" title={t('작업 화면 탭으로 엽니다', 'Opens in a workspace tab')} onClick={() => go({ page: 'file', rid, path: file })}>{t('파일로 열기 ›', 'Open the file ›')}</TextButton>
  </div>
}
