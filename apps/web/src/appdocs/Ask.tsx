import { TODO_FILE, type StatusAsk } from '@rw/core'
import { flash } from '../flash'
import { t } from '../i18n'
import { Tag } from '../parts/Tag'
import { useSend } from './write'

/** 「정할 것」 하나에 답하기 (명세 133): 물음 한 장(StatusPages)과 명세의 「정할 것」(Course)이 함께 쓴다 */

/** 물음의 번호와 그 물음이 든 글: 「<글>#Q1」이거나 「<할 일>#Q1」 */
export function answerPlace(q: Pick<StatusAsk, 'id' | 'to' | 'from'>): { path: string; from?: string; id: string; todo?: string } | null {
  const at = q.id.lastIndexOf('#'), id = q.id.slice(at + 1), from = q.from ?? (q.to.kind === 'doc' ? q.to.from : undefined)
  if (q.to.kind === 'doc') return { path: q.to.path, ...(from && { from }), id }
  return q.to.kind === 'todo' ? { path: TODO_FILE, id, todo: q.to.id } : null
}

/** 답은 앱이 그 글에 적고 맡은 대화에 한 번 전한다. 보냈으면 done */
export function useAnswer(q: Parameters<typeof answerPlace>[0], editable: boolean, done?: () => void) {
  const { busy, write } = useSend(), place = answerPlace(q), can = editable && !!place
  const send = async (said: string) => {
    if (!editable || !place || !said.trim() || busy) return
    if (await write({ op: 'answer', ...place, words: said })) { flash(t('답을 적었습니다', 'Answer written')); done?.() }
  }
  return { busy, can, send }
}

/** 선택지의 줄: 첫째가 추천. 누르면 그것으로 답한다 */
export function AskOptions({ options, can, busy, onPick }: { options: StatusAsk['options']; can: boolean; busy: boolean; onPick(name: string): void }) {
  return <ul className="info-list ag-plain ad-lines">{options.map((o, i) => {
    const text = <span className="now-text"><span className="ad-line-title">{o.name}{i === 0 && <> <Tag line>{t('추천', 'Recommended')}</Tag></>}</span>{o.text && <span className="ad-line-sub">{o.text}</span>}</span>
    return <li key={o.name}>{can
      ? <button className="info-row" data-ui="선택지 고르기" data-ui-item={o.name} disabled={busy} onClick={() => onPick(o.name)}>{text}<span className="muted info-row-meta">{t('고르기 ›', 'Choose ›')}</span></button>
      : <div className="info-row">{text}</div>}</li>
  })}</ul>
}
