import { findBlock } from '@rw/core'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { researchApi } from '../../api'
import type { VerificationBlock } from '../../api/verification'
import { paintHistory } from '../../historyPaint'
import { t } from '../../i18n'
import { useNoteLinks } from '../../noteLinks'
import { NoteMarkdown } from '../../NoteMarkdown'
import { followLink, useNoteRender } from '../../noteReading'
import { renderNote } from '../../noteRender'
import type { RenderOptions } from '../../ObsidianMarkdown'
import { Segmented } from '../../parts/Segmented'

type View = 'diff' | 'now' | 'old'
const VIEWS: [View, string][] = [['diff', t('변경사항', 'Changes')], ['now', t('지금 글', 'Now')], ['old', t('승인한 글', 'Approved')]]

/** 블록의 글. old를 주면 승인한 때의 글과 견주어 보인다 (body가 없으면 그 글을 찾지 못한 것). pick = 보기 셋을 고르는 단추 */
export function BlockText({ rid, b, blocks, old, pick }: { rid: string; b: VerificationBlock; blocks: readonly VerificationBlock[]; old?: { body?: string }; pick?: boolean }) {
  const rapi = useMemo(() => researchApi(rid), [rid])
  const before = old?.body
  const base = useNoteRender(before === undefined ? b.body : `${b.body}\n${before}`, rapi, rid)
  const link = useNoteLinks(rid, b.doc)
  const options = useMemo(() => ({ ...base, href: link, block: (ref: string) => { const to = findBlock(blocks, ref, b.doc); return to && { ...to, from: 0, to: 0 } } }), [base, link, blocks, b.doc])
  const asset = useMemo(() => (name: string) => rapi.noteAssetUrl(b.doc, name), [rapi, b.doc])
  const [view, setView] = useState<View>('diff')
  return <>
    {pick && before !== undefined && <Segmented small role="radiogroup" aria-label={t('견주어 보기', 'Compare')} data-ui="견주어 보기 고르기">
      {VIEWS.map(([v, name]) => <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{name}</button>)}
    </Segmented>}
    <div className="vf-text" data-ui="블록 글" onClick={(e) => followLink(rid, e)}>
      {before !== undefined && view === 'diff' ? <Changes before={before} after={b.body} options={options} asset={asset} /> : <NoteMarkdown text={before !== undefined && view === 'old' ? before : b.body} options={options} asset={asset} />}
    </div>
    {old && before === undefined && <p className="muted">{t('승인한 때의 글을 찾지 못함: 커밋한 적이 없는 글', 'The approved text was not found: it was never committed')}</p>}
  </>
}

/** 지금 글 위에 승인한 뒤 더한 말은 밑줄, 지운 말은 줄을 그어 겹친다. 버전 기록과 같은 칠하기다 */
function Changes({ before, after, options, asset }: { before: string; after: string; options: RenderOptions; asset(name: string): string }) {
  const beforeHtml = useMemo(() => renderNote(before, options, asset), [before, options, asset])
  const afterHtml = useMemo(() => renderNote(after, options, asset), [after, options, asset])
  const old = useRef<HTMLDivElement>(null), now = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!old.current || !now.current) return
    now.current.innerHTML = afterHtml
    // 칠하지 못해도 지금 글은 보인다
    try { paintHistory(old.current, now.current, 'nh-ins me', 'nh-del') } catch (e) { console.warn('견주어 칠하기', e); now.current.innerHTML = afterHtml }
  }, [beforeHtml, afterHtml])
  return <>
    <div ref={old} className="ob-md" hidden dangerouslySetInnerHTML={{ __html: beforeHtml }} />
    <div ref={now} className="ob-md" data-ui="견준 글" />
  </>
}
