import { useCallback, useEffect, useState } from 'react'
import { TRASH_DAYS, type TrashedNote } from '@rw/core/contract/research'
import { studyApi, type StudyBook, type StudyBookRow } from './api'
import { flash } from './flash'
import { isoDay, monthDay } from './format'
import { eulReul, t } from './i18n'
import { TextButton } from './parts/Button'
import { cx } from './parts/cx'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { GoOn } from './StudyParts'
import { TopicDialog } from './StudyDialogs'
import { studyChanged, useStudyChanged } from './studyData'

/** 공부 주제에 하는 일 (12/31 피드백 「보관 삭제 기능이 전혀 없어」): 수정 · 보관 · 삭제. 현황의 카드 · 목록의 블럭 · 주제 머리가 함께 쓴다 */

/** 되면 true. 되지 않으면 까닭을 알린다. 어느 쪽이든 목록과 열린 주제를 다시 읽는다 */
async function run(job: () => Promise<unknown>): Promise<boolean> {
  try { await job(); return true } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }); return false } finally { studyChanged() }
}
const undo = (job: () => Promise<unknown>) => ({ label: t('되돌리기', 'Undo'), run: () => void run(async () => { await job(); flash(t('되돌렸습니다', 'Undone')) }) })

type Named = Pick<StudyBookRow, 'id' | 'title' | 'archived'>
const setArchived = ({ id, title }: Named, on: boolean) => run(async () => {
  await studyApi.archive(id, on)
  flash(on ? t(`「${title}」${eulReul(title)} 보관했습니다`, `Archived "${title}"`) : t(`「${title}」${eulReul(title)} 보관에서 꺼냈습니다`, `Took "${title}" out of the archive`), undo(() => studyApi.archive(id, !on)))
})
const remove = ({ id, title }: Named) => run(async () => {
  const gone = await studyApi.trash(id)
  flash(t(`「${title}」${eulReul(title)} 휴지통으로 옮겼습니다`, `Moved "${title}" to the trash`), undo(() => studyApi.restore(gone.id)))
})

/** ⋯의 보관 · 삭제. 삭제는 되돌릴 수 있어 묻지 않는다 (화면 규칙 「삭제는 휴지통」) */
export const topicItems = (b: Named, onGone?: () => void): MoreItem[] => [
  b.archived
    ? { label: t('보관에서 꺼내기', 'Unarchive'), ui: '공부 주제 꺼내기', onClick: () => void setArchived(b, false) }
    : { label: t('보관', 'Archive'), ui: '공부 주제 보관', tip: t('공부 현황에서 빼고 목록의 「보관」에 둡니다. 진도는 그대로입니다', 'Leaves the overview and goes to Archived in the list. Progress stays'), onClick: () => void setArchived(b, true) },
  { label: t('삭제', 'Delete'), ui: '공부 주제 지우기', danger: true, divider: true, tip: t(`${TRASH_DAYS}일 보관 뒤 지웁니다. 노트와 올린 파일은 남고, 공부 노트는 지식에 보입니다`, `Kept for ${TRASH_DAYS} days, then deleted. Notes and uploaded files stay, and study notes show in Knowledge`), onClick: () => void remove(b).then((ok) => { if (ok) onGone?.() }) },
]

/** 카드와 블럭의 오른쪽 위: 이어서 하기와 ⋯. 여기를 눌러도 카드는 열리지 않는다 */
export function TopicActions({ b, className }: { b: StudyBookRow; className?: string }) {
  const [book, setBook] = useState<StudyBook | null>(null)
  const edit: MoreItem = { label: t('수정', 'Edit'), ui: '공부 주제 고치기', tip: t('이름 · 설명 · 끝낼 날', 'Name, description and finish date'), onClick: () => void studyApi.get(b.id).then(setBook, (e: Error) => flash(e.message, undefined, { error: true })) }
  return (
    <span className={cx('st-acts', className)} onClick={(e) => e.stopPropagation()}>
      <GoOn b={b} />
      <MoreMenu small ui="공부 주제 메뉴" tip={t('수정 · 보관 · 삭제', 'Edit, archive, delete')} items={[edit, ...topicItems(b)]} />
      {book && <TopicDialog book={book} onClose={() => setBook(null)} onDone={() => { setBook(null); studyChanged(); flash(t('저장했습니다', 'Saved')) }} />}
    </span>
  )
}

/** 지운 주제: 휴지통에 있는 동안 되살린다. 없으면 보이지 않는다 */
export function TopicTrash() {
  const [list, setList] = useState<TrashedNote[]>([]), [open, setOpen] = useState(false)
  const load = useCallback(() => { studyApi.trashed().then(setList, () => undefined) }, [])
  useEffect(load, [load])
  useStudyChanged(load)
  if (!list.length) return null
  return (
    <section className="ts-fold note-trash" data-ui="지운 주제">
      <button type="button" className="ts-fold-h" aria-expanded={open} onClick={() => setOpen(!open)}><span className={cx('ts-chev', open && 'open')} aria-hidden>›</span>{t('지운 주제', 'Deleted topics')} {list.length}<span className="muted"> · {t(`${TRASH_DAYS}일 보관`, `kept ${TRASH_DAYS} days`)}</span></button>
      {open && <ul>{list.map((x) => { const day = monthDay(isoDay(new Date(x.until)))
        return <li key={x.id}><span>{x.name}</span><span className="muted">{t(`${day}까지 보관`, `Kept until ${day}`)}</span>
          <TextButton data-ui="공부 주제 되살리기" onClick={() => void run(async () => { await studyApi.restore(x.id); flash(t(`「${x.name}」${eulReul(x.name)} 되살렸습니다`, `Restored "${x.name}"`)) })}>{t('복원', 'Restore')}</TextButton></li> })}</ul>}
    </section>
  )
}
