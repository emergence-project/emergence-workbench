import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PROJECT_FIELD_NAME_MAX as NAME_MAX, PROJECT_FIELDS_MAX as COUNT_MAX } from '@rw/core/contract/research'
import type { ResearchListItem } from './api'
import { matchFields, type FieldOption } from './fields'
import { useFields } from './FieldTags'
import { plural, t } from './i18n'
import { IconButton } from './parts/Button'
import { PickChip } from './parts/PickChip'
import { Popover } from './parts/Popover'
import { Tag } from './parts/Tag'

/** 다른 프로젝트가 많이 쓴 분야 (분야 더하기 칸의 첫 제안) */
export function usedFields(all: Pick<ResearchListItem, 'fields'>[]): Map<string, number> {
  const used = new Map<string, number>()
  for (const r of all) for (const f of r.fields) used.set(f.toLowerCase(), (used.get(f.toLowerCase()) ?? 0) + 1)
  return used
}

/** 폭에 다 들어가지 않으면 앞의 것부터 숨긴다 (마지막에 더한 것이 늘 보이게). widths = 이름표의 폭, more = 「+n」의 폭 */
export function hiddenCount(widths: number[], room: number, gap: number, more: number): number {
  const sum = (from: number) => widths.slice(from).reduce((a, w) => a + w + gap, 0)
  if (sum(0) <= room) return 0
  let n = 1
  while (n < widths.length - 1 && more + gap + sum(n) > room) n++
  return Math.min(n, Math.max(0, widths.length - 1))
}

/**
 * 프로젝트의 분야 (명세 171): 한 줄에 이름표를 놓고, 넘치면 앞의 것을 「+n」으로 접는다. 「＋ 분야 추가」는 개념노트 분류에서 찾고,
 * 목록에 없으면 적은 이름을 그대로 더한다. 새 프로젝트 창과 프로젝트 수정 창이 함께 쓴다. 사람의 연구 분야는 목록에서만 고른다(FieldTags.tsx)
 */
export function ProjectFields({ fields, all, disabled, onChange }: { fields: string[]; all: Pick<ResearchListItem, 'fields'>[]; disabled?: boolean; onChange(next: string[]): void }) {
  const options = useFields()
  const used = useMemo(() => usedFields(all), [all])
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const [hide, setHide] = useState(0)
  const line = useRef<HTMLDivElement>(null), adder = useRef<HTMLSpanElement>(null)
  const has = (name: string) => fields.some((f) => f.toLowerCase() === name.toLowerCase())
  // 개념노트 분류에 없어도 다른 프로젝트가 쓰는 이름은 찾힌다
  const known: FieldOption[] = useMemo(() => {
    const list = options ?? [], names = new Set(list.map((o) => o.name.toLowerCase()))
    const extra = [...new Set(all.flatMap((r) => r.fields))].filter((f) => !names.has(f.toLowerCase()))
    return [...list, ...extra.map((name) => ({ name, path: name, count: 0 }))]
  }, [options, all])
  const v = q.replace(/\s+/g, ' ').trim()
  const found = matchFields(q, known.filter((o) => !has(o.name)), used, 6)
  const fresh = !!v && !has(v) && !known.some((o) => o.name.toLowerCase() === v.toLowerCase())
  const rows = [...found.map((f) => ({ name: f.name, path: f.path === f.name ? '' : f.path.slice(0, -f.name.length - 3), fresh: false })), ...(fresh ? [{ name: v, path: t('목록에 없는 새 분야', 'A new field, not in the list'), fresh: true }] : [])]
  const full = fields.length >= COUNT_MAX
  const add = (name: string) => { if (!full) onChange([...fields, name]); setQ(''); setAt(0) }
  const remove = (name: string) => onChange(fields.filter((f) => f !== name))
  const close = () => { setOpen(false); setQ(''); setAt(0) }

  // 폭은 글꼴과 창에 따라 달라 그린 뒤 잰다. 숨은 것도 재려고 잠깐 보이게 했다가 되돌린다 (그리기 전이라 보이지 않는다)
  useLayoutEffect(() => {
    const el = line.current
    if (!el) return
    const fit = () => {
      const tags = [...el.querySelectorAll<HTMLElement>(':scope > .tag-x')]
      const was = tags.map((x) => x.hidden)
      for (const x of tags) x.hidden = false
      const widths = tags.map((x) => x.offsetWidth)
      tags.forEach((x, i) => { x.hidden = was[i]! })
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0
      setHide(hiddenCount(widths, el.clientWidth - (adder.current ? adder.current.offsetWidth + gap : 0), gap, 38))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fields, disabled])

  const tag = (f: string, hidden = false) => (
    <Tag label key={f} className="tag-x" title={f} hidden={hidden} data-ui-item={f}>
      <span className="pjf-tag">{f}</span>
      {!disabled && <IconButton type="button" aria-label={t(`${f} 제거`, `Remove ${f}`)} title={t('제거', 'Remove')} onClick={() => remove(f)}>×</IconButton>}
    </Tag>
  )
  return (
    <div className="pjf-line" ref={line} data-ui="분야 이름표">
      {hide > 0 && <PickChip small data-ui="숨은 분야" aria-label={t(`숨은 분야 ${hide}개 보기`, `Show ${plural(hide, 'hidden field')}`)} title={fields.slice(0, hide).join(', ')} disabled={disabled} onClick={() => setOpen(true)}>+{hide}</PickChip>}
      {fields.map((f, i) => tag(f, i < hide))}
      {disabled && !fields.length && <span className="muted">{t('없음', 'None')}</span>}
      {!disabled && <span className="pjf-add" ref={adder}>
        <PickChip data-ui="분야 추가" aria-haspopup="listbox" aria-expanded={open} aria-label={t('분야 추가', 'Add field')} onClick={() => (open ? close() : setOpen(true))}>＋ <span className="pjf-wide">{t('분야 ', '')}</span>{t('추가', 'Add field')}</PickChip>
        {open && <Popover anchor={adder} align="start" follow escape={false} onClose={close} className="net-pick-menu pjf-menu" data-ui="분야 목록">
          <input className="net-pick-input" autoFocus maxLength={NAME_MAX} value={q} placeholder={t('분야 이름 찾기 · 새로 적기', 'Search fields or type a new one')} aria-label={t('분야 이름 찾기 · 새로 적기', 'Search fields or type a new one')}
            onChange={(e) => { setQ(e.target.value); setAt(0) }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (q) { setQ(''); setAt(0) } else { close(); adder.current?.querySelector('button')?.focus() } }
              else if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, rows.length - 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)) }
              else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); const r = rows[at]; if (r && !full) add(r.name) }
            }} />
          {hide > 0 && <><div className="net-pick-h muted">{t(`추가한 분야 ${fields.length}`, `Added fields: ${fields.length}`)}</div><div className="pjf-all">{fields.map((f) => tag(f)).reverse()}</div></>}
          {full ? <div className="net-pick-h muted">{t(`분야는 ${COUNT_MAX}개까지 더할 수 있습니다`, `Up to ${COUNT_MAX} fields`)}</div> : <>
            {!v && rows.length > 0 && <div className="net-pick-h muted">{t('자주 쓰는 분야', 'Frequent fields')}</div>}
            {rows.map((r, i) => (
              <button key={r.name} type="button" role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onClick={() => add(r.name)}>
                <span className="net-pick-name">{r.fresh ? t(`＋ “${r.name}” 추가`, `＋ Add “${r.name}”`) : r.name}</span>
                {r.path && <span className="muted net-pick-path">{r.path}</span>}
              </button>
            ))}
            {!v && !rows.length && <div className="net-pick-h muted">{t('이름을 적고 Enter를 누르면 더해집니다', 'Type a name and press Enter to add it')}</div>}
          </>}
        </Popover>}
      </span>}
    </div>
  )
}
