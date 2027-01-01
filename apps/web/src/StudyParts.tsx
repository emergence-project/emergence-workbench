import { useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { LIBRARY_RID, STUDY_TEXT_MAX } from '@rw/core'
import type { StudyPart } from '@rw/core/contract/study'
import type { StudyBook, StudyBookRow, StudyState } from './api'
import { oneLineText } from './docPreviewText'
import { projectColor, shareColors } from './format'
import { Icon } from './icons'
import { t } from './i18n'
import { Button, IconButton } from './parts/Button'
import { TitleText } from './parts/cardParts'
import { cx } from './parts/cx'
import { ListArea } from './parts/ListArea'
import { Select } from './parts/Select'
import { go } from './router'
import { chapterTag, groupsOf, inBlock, nowIndex } from './studyModel'

/** 공부의 여러 화면이 함께 쓰는 작은 것들 */

export function Bar({ value }: { value: number }) {
  return <span className="st-bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${value}%` }} /></span>
}
export const percent = (done: number, all: number) => (all ? Math.round((100 * done) / all) : 0)

/** 장의 표시: 아직은 빈 동그라미, 읽는 중은 진행 점, 끝은 체크 */
export const Mark = ({ state }: { state: StudyState }) => <i className={cx('st-mark', state === '읽는 중' && 'reading', state === '끝' && 'done')} aria-hidden>{state === '끝' && Icon.check}</i>

/** 장마다 한 칸: 끝낸 장은 진하게, 읽는 장은 반만. 칸이 너무 잘아지는 만큼 많으면 막대 하나로 */
export const Steps = ({ parts, max }: { parts: StudyPart[]; max: number }) => parts.length > max ? <Bar value={percent(parts.filter((p) => p.state === '끝').length, parts.length)} />
  : <span className="st-steps" aria-hidden>{parts.map((p, i) => <i key={i} className={p.state === '끝' ? 'done' : p.state === '읽는 중' ? 'reading' : ''} />)}</span>
export const countOf = (b: StudyBookRow) => t(`${b.done}/${b.chapters}장`, `${b.done}/${b.chapters} ch.`)

/** 주제의 첫 글자. 색은 주제들이 나눠 갖는다 (monoColors) */
export const Mono = ({ b, colors }: { b: StudyBookRow; colors: ReturnType<typeof monoColors> }) => <span className="st-mono" style={{ ['--pc' as string]: projectColor('', colors.get(b.id)) }} aria-hidden>{[...b.title][0]}</span>
export const monoColors = (books: StudyBookRow[]) => shareColors(books.map((b) => ({ id: b.id })))

export function GoOn({ b, className }: { b: StudyBookRow; className?: string }) {
  const at = nowIndex(b.parts)
  return at < 0 ? null : <IconButton className={cx('st-go', className)} data-ui="이어서 하기" data-ui-item={b.title} data-tip={t('이어서 하기', 'Continue')} aria-label={t(`${b.title} 이어서 하기`, `Continue ${b.title}`)}
    onClick={(e) => { e.stopPropagation(); go({ page: 'study', book: b.id, chapter: at + 1 }) }}>{Icon.play}</IconButton>
}

/** 절 하나: 이름 · 수 · 오른쪽 끝의 ＋. ＋를 누르면 아래에 더하는 줄이 열린다 */
export function Sec({ ui, name, n, add, adding, onAdd, act, box, children }: { ui: string; /** 이 절에 파일을 끌어 놓을 때 */ box?: Ref<HTMLElement>; name: string; n?: ReactNode; add?: string; adding?(close: () => void): ReactNode; /** ＋가 줄 대신 창을 열 때 */ onAdd?(): void; /** ＋ 대신 오른쪽 끝에 둘 단추 */ act?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="st-sec" data-ui={ui} ref={box}>
      <div className="st-sec-h"><h3>{name}</h3>{!!n && <span className="muted">{n}</span>}<span className="sp" />
        {act}
        {add && <IconButton sm on={open} aria-expanded={onAdd ? undefined : open} data-tip={add} aria-label={add} onClick={onAdd ?? (() => setOpen(!open))}>{Icon.plus}</IconButton>}</div>
      {children}
      {open && adding?.(() => setOpen(false))}
    </section>
  )
}

/** ChapterPick에서 「새 장」을 골랐을 때의 값 */
export const NEW_CHAPTER = 'new'
/** 딸릴 장 고르기: 빈 값은 장 없이 주제에 두는 것. loose = 「장 없이」를 둔다, fresh = 「새 장」을 둔다 */
export function ChapterPick({ book, value, onChange, loose = true, fresh }: { book: StudyBook; value: string; onChange(v: string): void; loose?: boolean; fresh?: boolean }) {
  const groups = groupsOf(book.chapters)
  return <Select aria-label={t('장', 'Chapter')} value={value} onChange={(e) => onChange(e.target.value)}>{loose && <option value="">{t('장 없이', 'No chapter')}</option>}
    {groups.flatMap((g) => g.chapters.map((x) => <option key={x.at} value={x.at}>{chapterTag(groups, x.at)} · {x.c.title}</option>))}
    {fresh && <option value={NEW_CHAPTER}>{t('새 장…', 'New chapter…')}</option>}</Select>
}

/** 줄 글을 한 줄로 줄여 보이는 칸(위 칸 · 목록 · 공부 현황): 수식만 그리고 나머지 마크다운 표시는 뗀다 */
export const LinePreview = ({ text }: { text: string }) => <TitleText text={oneLineText(text)} />

/** 항목 하나를 적는 칸의 Enter: 다음으로 넘어가면 참. Shift+Enter와 닫지 않은 코드 블록 · $$ 수식 안에서는 줄을 바꾼다 */
export const isNextKey = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !inBlock(e.currentTarget.value.slice(0, e.currentTarget.selectionStart ?? undefined))

/** 한 줄 적어 더하기. Enter는 더하고 다음 줄을 기다리고, Esc는 닫는다. onAdd가 거짓을 주면 글을 남긴다. rich = 마크다운을 여러 줄로 적을 수 있는 칸 */
export function AddLine({ label, placeholder, rich, onAdd, onClose, children, more }: { label: string; placeholder: string; rich?: boolean; onAdd(text: string): Promise<boolean>; onClose(): void; children?: ReactNode; /** 「추가」 뒤의 단추 */ more?: ReactNode }) {
  const [text, setText] = useState('')
  const submit = async () => { if (text.trim() && await onAdd(text.trim())) setText('') }
  const keys = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    if (isNextKey(e)) { e.preventDefault(); void submit() }
  }
  const field = { autoFocus: true, 'aria-label': label, placeholder, value: text, onKeyDown: keys }
  return (
    <div className="st-add">
      {rich ? <ListArea {...field} grow rows={1} maxLength={STUDY_TEXT_MAX} rid={LIBRARY_RID} onText={setText} /> : <input {...field} onChange={(e) => setText(e.target.value)} />}
      {children}
      <Button sm disabled={!text.trim()} onClick={() => void submit()}>{t('추가', 'Add')}</Button>
      {more}
    </div>
  )
}
