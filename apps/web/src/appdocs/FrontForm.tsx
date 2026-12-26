import { useState } from 'react'
import { specFrontMatter, type FrontField, type SpecDoc } from '@rw/core'
import type { AppDocFile } from '../api'
import { InfoFacts, type InfoFact } from '../DocInfo'
import { flash } from '../flash'
import { t } from '../i18n'
import { Button } from '../parts/Button'
import { Select } from '../parts/Select'
import type { DocsModel } from './model'
import { useSend } from './write'

/** 「속성」의 연필: 그 글의 머리말만 고친다 (명세 133 PR 5). 본문은 편집기에서 고친다 */
export function FrontForm({ model, path, file, spec, onClose }: { model: DocsModel; path: string; file: AppDocFile; spec: SpecDoc; onClose(): void }) {
  const [was] = useState((): Partial<Record<string, string>> => { const f = specFrontMatter(file.text ?? '').fields; return { ...f, area: (f.area ?? '').replace(/^\[|\]$/g, '') } }), [v, setV] = useState<Partial<Record<FrontField, string>>>({})
  const { busy, write } = useSend()
  const all: [FrontField, string][] = [['short', t('짧은 이름', 'Short name')], ['area', t('영역', 'Areas')], ['goal', t('상위 목표', 'Goal')], ['summary', t('요약', 'Summary')]]
  const names = all.filter(([k]) => (k === 'goal' ? spec.kind === 'spec' : k !== 'short' || spec.kind === 'goal'))
  const changed = names.some(([k]) => v[k] !== undefined && v[k] !== (was[k] ?? ''))
  const save = async () => {
    const r = file.hash && await write({ op: 'front', path, hash: file.hash, fields: { ...v, ...(v.area !== undefined && { area: v.area.trim() && `[${v.area.trim()}]` }) } })
    if (!r) return
    if (r.changed) { flash(t('그새 글이 바뀌어 저장하지 않았습니다. 새 글을 보고 다시 고칩니다', 'The doc changed, so nothing was saved. Look at the new text and edit again'), undefined, { error: true }); return }
    flash(t('저장했습니다', 'Saved')); onClose()
  }
  const goals = model.rows('goals').filter((r) => !r.sources.length), goal = v.goal ?? was.goal ?? ''
  const field = (k: FrontField, name: string): InfoFact => [name, name, k === 'goal'
    ? <Select key={k} aria-label={name} value={goal} onChange={(e) => setV({ ...v, goal: e.target.value })}>{!goals.some((g) => g.path.endsWith(`/${goal}.md`)) && <option value={goal}>{goal || t('없음', 'None')}</option>}{goals.map((g) => { const id = g.path.slice(g.path.lastIndexOf('/') + 1, -3); return <option key={id} value={id}>{g.short}</option> })}</Select>
    : <input key={k} className="fg-rs-input" aria-label={name} value={v[k] ?? was[k] ?? ''} maxLength={500} onChange={(e) => setV({ ...v, [k]: e.target.value })} />]
  return <>
    <InfoFacts label={t('속성', 'Properties')} ui="속성" rows={names.map(([k, n]) => field(k, n))} wide={names.map(([, n]) => n)} />
    <div className="ad-btns"><Button sm data-ui="고치기 취소" disabled={busy} onClick={onClose}>{t('취소', 'Cancel')}</Button><Button sm primary data-ui="글 저장" disabled={busy || !changed} onClick={() => void save()}>{t('저장', 'Save')}</Button></div>
  </>
}
