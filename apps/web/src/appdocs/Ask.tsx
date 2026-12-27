import { useState, type ReactNode } from 'react'
import { TODO_FILE, type StatusAsk } from '@rw/core'
import { flash } from '../flash'
import { eulReul, t } from '../i18n'
import { Button } from '../parts/Button'
import { Tag } from '../parts/Tag'
import { useAppChats, useDocTalk, useSpecClaims } from './claims'
import { useChats } from './docParts'
import type { DocsModel } from './model'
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

/** 선택지를 물어보는 글. 물은 것이 답으로 읽히지 않게 아직 고르지 않았다고 적는다 */
export const optionQuestion = (question: string, option: string) => t(
  `「${question}」의 선택지 「${option}」${eulReul(option)} 자세히 설명해 주세요. 고르면 무엇이 달라지나요? 아직 고른 것은 아닙니다.`,
  `Please explain the option “${option}” for “${question}”. What changes if I choose it? I have not chosen yet.`)

/** 선택지를 대화로 물어보기: 그 글의 대화(없으면 새 대화)의 입력란에 물음을 적어 둔다. 보내는 것은 사용자다 */
export function useOptionTalk(model: DocsModel, file: string, title: string, question: string): { ask: ((option: string) => void) | undefined; sheet: ReactNode } {
  const talks = useAppChats(model.admin), talk = useDocTalk({ file, title, kind: 'file' }, useSpecClaims(), useChats(true))
  return { ask: talks ? (option) => talk.start(optionQuestion(question, option)) : undefined, sheet: talk.sheet }
}

/** 선택지의 줄: 첫째가 추천. 줄을 누르면 펴지기만 하고, 답은 펴진 곳의 단추로만 보낸다 (피드백 2026-12-27 14:08) */
export function AskOptions({ options, can, busy, onPick, onAsk, opened }: { options: StatusAsk['options']; can: boolean; busy: boolean; onPick(name: string): void; /** 없으면 대화로 물을 수 없는 앱 */ onAsk?: ((name: string) => void) | undefined; /** 처음부터 펼 선택지 */ opened?: string }) {
  const [open, setOpen] = useState<string | null>(opened ?? null)
  return <ul className="info-list ag-plain ad-lines">{options.map((o, i) => {
    const text = <span className="now-text"><span className="ad-line-title">{o.name}{i === 0 && <> <Tag line>{t('추천', 'Recommended')}</Tag></>}</span>{o.text && <span className="ad-line-sub">{o.text}</span>}</span>
    if (!can) return <li key={o.name}><div className="info-row">{text}</div></li>
    const on = open === o.name
    return <li key={o.name}>
      <button className="info-row" data-ui="선택지 줄" data-ui-item={o.name} aria-expanded={on} onClick={() => setOpen(on ? null : o.name)}>{text}<span className="muted info-row-meta" aria-hidden>{on ? '▴' : '▾'}</span></button>
      {on && <div className="ad-todo"><div className="ad-btns">
        {onAsk && <Button sm data-ui="선택지 물어보기" onClick={() => onAsk(o.name)}>{t('대화로 물어보기', 'Ask in a chat')}</Button>}
        <Button sm primary data-ui="선택지 고르기" data-ui-item={o.name} disabled={busy} onClick={() => onPick(o.name)}>{t('이 선택지로 답하기', 'Answer with this option')}</Button>
      </div></div>}
    </li>
  })}</ul>
}
