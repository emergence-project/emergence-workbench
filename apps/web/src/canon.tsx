import { useQueryClient } from '@tanstack/react-query'
import { canonApi, ConflictError, type NoteRow } from './api'
import { errorOf } from './AgentChatParts'
import { t } from './i18n'
import { Select } from './parts/Select'
import { useTopicsOverview } from './projectQueries'
import { qk } from './queries'

/**
 * 정본으로 옮기기 (명세 156 PR 3)의 공통 조각. 창은 「노트 옮기기」 하나다 (12/29 사용자 결정 「하나로 합치기」): 노트 하나는 MoveNote.tsx, 여럿은 MoveNotes.tsx.
 * 옮기는 길은 노트 하나의 것이다. 노트마다 부르므로, 그새 본문이 바뀐 노트만 남고 나머지는 옮겨진다.
 */

export const CANON_MOVE = () => t('정본으로 옮기기', 'Move to canon')
export const MOVE_REVIEWED = () => t('옮기고 확인함', 'Move and mark reviewed')
/** 정본이 무엇인지: 옮기는 창의 오른쪽 칸 */
export const CANON_HINT = () => t('정본은 읽고 확인한 노트입니다. 「옮기고 확인함」을 누르면 ✓가 붙고, 그 뒤 에이전트의 고침은 제안으로 옵니다.', 'A canonical note is one you have read and reviewed. "Move and mark reviewed" adds ✓, and agents can then only suggest changes.')
/** 정본: 주제에 있고 확인함 (서버 canon.ts isCanon) */
export const isCanonRow = (n: Pick<NoteRow, 'topics' | 'review'>) => n.topics.length > 0 && n.review === 'ok'
/** 「정본으로 옮기기」를 둘 노트. LaTeX 노트에는 「확인함」이 없다 */
export const canMoveToCanon = (n: NoteRow) => n.format === 'md' && !isCanonRow(n)

/** 받을 주제 고르기 (후보 카드. 창은 「노트 옮기기」의 목록에서 고른다) */
export function TopicPick({ rid, value, onChange, disabled }: { rid: string; value: string; onChange(id: string): void; disabled?: boolean }) {
  const topics = useTopicsOverview(rid).data?.topics
  return (
    <label className="field"><span>{t('받을 주제', 'Topic')}</span>
      <Select value={value} disabled={disabled || !topics?.length} data-ui="받을 주제" onChange={(e) => onChange(e.target.value)}>
        <option value="">{topics && !topics.length ? t('주제가 없습니다. 왼쪽 목차의 ＋에서 먼저 만드세요', 'No topics yet. Create one with ＋ in the contents on the left') : t('주제 고르기', 'Pick a topic')}</option>
        {topics?.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
      </Select>
    </label>
  )
}

export interface CanonResult { moved: { file: string; title: string; undo: string }[]; left: { file: string; title: string; why: string }[] }
/** 고른 노트를 차례로 옮긴다. 하나가 막혀도 나머지는 옮긴다 */
export async function moveAll(rid: string, topic: string, picked: { file: string; title: string; body: string }[], move = canonApi.move): Promise<CanonResult> {
  const out: CanonResult = { moved: [], left: [] }
  for (const { file, title, body } of picked) {
    try { out.moved.push(await move(rid, { file, topic, body })) } catch (e) {
      out.left.push({ file, title, why: e instanceof ConflictError ? t('창을 연 뒤 본문이 바뀜', 'the text changed after this window opened') : errorOf(e) })
    }
  }
  return out
}

/** 앱이 다시 받을 것 */
export function useCanonRefresh(rid: string) {
  const client = useQueryClient()
  return () => { for (const queryKey of [qk.notes(rid), qk.topics(rid), qk.canonCards(rid)]) void client.invalidateQueries({ queryKey }) }
}
