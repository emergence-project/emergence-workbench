import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { conceptsApi, notesApi } from './api'
import { WebLink } from './AppLinkText'
import { filePicture, useOpenFromChat, type OpenFromChat } from './chatOpen'
import { t } from './i18n'
import { Icon } from './icons'
import { TextButton } from './parts/Button'
import { LinkChip } from './parts/LinkChip'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { paperName, useRefMenu } from './RefMenu'
import { addRefs, readRef, refKindName, refString, webRef, type RefsValue } from './refText'
import { go } from './router'

/** 참고 자료 한 줄의 보일 이름: 노트는 제목, 문헌은 「저자 해」. 아는 꼴이 아니면 적은 글 그대로 */
function useRefName(text: string, rid: string): string {
  const r = readRef(text)
  const notes = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list(), enabled: r?.kind === 'note' }).data
  const papers = useQuery({ queryKey: ['ref-search', 'paper', rid, r?.key ?? ''], queryFn: () => conceptsApi.bib(r?.key ?? '', rid), enabled: r?.kind === 'paper', staleTime: 30_000, retry: false }).data
  const concept = useQuery({ queryKey: ['ref-search', 'resolve', r?.key ?? ''], queryFn: () => conceptsApi.resolve(r?.key ?? ''), enabled: r?.kind === 'concept', staleTime: 30_000, retry: false }).data
  if (!r) return text
  const paper = r.kind === 'paper' ? papers?.find((p) => p.key === r.key) : undefined
  const name = r.kind === 'note' ? notes?.find((n) => n.file === r.key)?.title ?? r.key : r.kind === 'file' ? r.key.split('/').pop() ?? r.key : paper ? paperName(paper) : r.kind === 'concept' ? concept?.title ?? r.key : r.key
  return `${refKindName(r.kind)} · ${name}`
}

/**
 * 그 자료를 연다. 개념노트의 이름은 서버가 찾는다(없는 이름이면 「아직 없는 노트」 화면).
 * beside: inside a conversation (the handed-task card), a note or file opens with the conversation beside it, the same way a path in the card's text does (chatOpen.tsx, spec 124)
 */
export function openRef(text: string, rid: string, beside?: { open: OpenFromChat; el: HTMLElement }): void {
  const r = readRef(text)
  if (r?.kind === 'concept') void conceptsApi.resolve(r.key).then((n) => go({ page: 'concept', rid, id: n?.id ?? r.key })).catch(() => {})
  else if (r?.kind === 'paper') go({ page: 'shelf', open: r.key })
  else if (r && beside) beside.open(filePicture(rid, r.key), beside.el)
  else if (r) go({ page: 'file', rid, path: r.key })
}

/** 참고 자료 칩 하나. onRemove가 없으면 읽기만 */
function RefChip({ text, rid, on, onOpen, onRemove }: { text: string; rid: string; on: boolean; onOpen(): void; onRemove?(): void }) {
  const name = useRefName(text, rid)
  const r = readRef(text)
  // 글 · 파일이면 링크 칩(파일은 흰 칩), 그냥 적은 글이나 웹 주소는 네모 (12/27 칩 규칙)
  if (r) return <LinkChip kind={r.kind === 'concept' || r.kind === 'paper' ? r.kind : 'manuscript'} path={r.kind === 'file' ? r.key : undefined} data-ui="첨부 칩" title={text} aria-expanded={on} onClick={onOpen} onRemove={onRemove} removeName={name}>{name}</LinkChip>
  return (
    <Tag className={`ac-chip ${on ? 'on' : ''}`} data-ui="첨부 칩">
      <button type="button" className="ac-chip-open" title={text} aria-expanded={on} onClick={onOpen}><span className="ac-chip-t">{name}</span></button>
      {onRemove && <button type="button" className="ac-chip-x" aria-label={t(`${name} 제거`, `Remove ${name}`)} onClick={onRemove}>{Icon.x}</button>}
    </Tag>
  )
}

/**
 * 누른 칩의 전문과 여는 단추.
 * A reference that is one http(s) address gets the app's web link (WebLink: inside a conversation a paper address opens in the app, anything else in a new window). No other scheme becomes a link (webRef)
 */
export function RefPeek({ text, rid }: { text: string; rid: string }) {
  const open = useOpenFromChat()
  const web = readRef(text) ? null : webRef(text)
  return <div className="rf-peek" data-ui="첨부 펼침"><span className="ac-chip-pop-path">{text}</span>
    {readRef(text) && <TextButton type="button" onClick={(e) => openRef(text, rid, open ? { open, el: e.currentTarget } : undefined)}>{t('열기 ›', 'Open ›')}</TextButton>}
    {web && <WebLink to={web} name={web}>{t('열기', 'Open')}</WebLink>}</div>
}

/** 읽기만 하는 참고 자료 칩들 */
export function RefChips({ list, rid }: { list: readonly string[]; rid: string }) {
  const [open, setOpen] = useState<string | null>(null)
  return <div className="rf-refs"><div className="ac-chips">{list.map((x) => <RefChip key={x} text={x} rid={rid} on={open === x} onOpen={() => setOpen(open === x ? null : x)} />)}</div>{open && list.includes(open) && <RefPeek text={open} rid={rid} />}</div>
}

/**
 * 참고 자료 칸 (12/23 사용자 결정 「@나 [[로 부르기」): @ · [[로 찾아 고르면 칩이 된다. 목록에 없는 것은 글이나 주소로 적고 Enter.
 * 적는 글(typed)도 값이라, Enter를 치지 않고 보내도 함께 간다(refsOf)
 */
export function RefsField({ value, onChange, rid, label }: { value: RefsValue; onChange(v: RefsValue): void; rid: string; label: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const menu = useRefMenu(input, (x, at) => {
    const v = input.current?.value ?? ''
    // 앞뒤에 적던 글은 칸에 남긴다
    onChange({ list: addRefs(value.list, refString(x)), typed: `${v.slice(0, at.start)}${v.slice(at.end)}`.trim() })
    input.current?.focus()
  }, rid)
  const add = (text: string) => onChange({ list: addRefs(value.list, text), typed: '' })
  return (
    <div className="rf-refs rf-box" data-ui="참고 자료 칸" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); input.current?.focus() } }}>
      {value.list.length > 0 && <div className="ac-chips">{value.list.map((x) => (
        <RefChip key={x} text={x} rid={rid} on={open === x} onOpen={() => setOpen(open === x ? null : x)} onRemove={() => onChange({ ...value, list: value.list.filter((y) => y !== x) })} />
      ))}</div>}
      {open && value.list.includes(open) && <RefPeek text={open} rid={rid} />}
      <input ref={input} value={value.typed} aria-label={label} placeholder={t('@ 또는 [[ 로 추가', 'Add with @ or [[')}
        onChange={(e) => { onChange({ ...value, typed: e.target.value }); menu.sync() }} onSelect={menu.sync} onBlur={menu.close}
        onPaste={(e) => { const text = e.clipboardData.getData('text'); if (/\n./.test(text.trim())) { e.preventDefault(); onChange({ ...value, list: addRefs(value.list, text) }) } }}
        onKeyDown={(e) => {
          if (menu.key(e) || e.key !== 'Enter' || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || !value.typed.trim()) return
          e.preventDefault(); add(value.typed)
        }} />
      {menu.menu}
    </div>
  )
}
