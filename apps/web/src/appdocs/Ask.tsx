import { useState, type ReactNode } from 'react'
import { TODO_FILE, type SpecQuestion, type StatusAsk } from '@rw/core'
import { flash } from '../flash'
import { eulReul, t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { ComposeBox } from '../parts/Conversation'
import { Tag } from '../parts/Tag'
import { go } from '../router'
import { useAppChats, useDocTalk, useSpecClaims } from './claims'
import { useChats } from './docParts'
import type { DocsModel } from './model'
import { PublicNote, useSend } from './write'

/** 「정할 것」 하나에 답하기 (명세 133): 물음 한 장(StatusPages)과 명세의 「정할 것」(Course · SpecParts)이 함께 쓴다 */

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

/** 내 말로 답하는 칸과, 답이 공개된다는 말 */
export function AnswerBox({ busy, send, focus, onCancel }: { busy: boolean; send(said: string): void; focus?: boolean; onCancel?(): void }) {
  const [words, setWords] = useState('')
  return <>
    <ComposeBox focus={focus} fieldUi="답 쓰기" value={words} onChange={setWords} placeholder={t('답 쓰기', 'Write an answer')} onCancel={onCancel} send={{ onSend: () => send(words), disabled: busy || !words.trim(), ui: '답하기', tip: t('답하기 (⌘↵)', 'Answer (⌘↵)') }} />
    <PublicNote>{t('답은 물음이 있는 글에 적혀 앱 밖 에이전트도 받습니다. 공개 저장소에 올라갑니다. 개인적인 내용은 적지 않습니다.', 'The answer is written in the doc with the question, so agents outside the app get it too. It goes to a public repository. Do not write anything private.')}</PublicNote>
  </>
}

/** 명세 안의 물음 하나: 배경을 읽고 그 자리에서 고르거나 내 말로 답한다 (통일안, 12/27) */
export function SpecAsk({ model, path, id, q, from, chat, opts }: { model: DocsModel; path: string; id: string; q: SpecQuestion; /** 물음이 적힌 초안 */ from: string | undefined; /** 맡은 대화 */ chat: string | undefined; opts: RenderOptions }) {
  const [open, setOpen] = useState(false), talk = useOptionTalk(model, path, model.card(path)?.title ?? path, q.text)
  const { busy, can, send } = useAnswer({ id, to: { kind: 'doc', path }, ...(from && { from }) }, model.editable, () => setOpen(false))
  return <li className="ad-ask" data-ui="명세의 물음" data-ui-item={q.text}>
    {/* 번호 없는 물음은 칸의 글이 곧 물음이라 글로 보인다 */ q.id !== null && <div className="ad-line-title">{q.text}</div>}
    {q.background && <div className="ad-sum"><ObsidianMarkdown text={q.background} options={opts} /></div>}
    {q.options.length > 0 && <AskOptions options={q.options} can={can} busy={busy} onPick={(name) => void send(name)} onAsk={talk.ask} />}
    {talk.sheet}
    {can && open ? <div className="ad-todo"><AnswerBox focus busy={busy} send={(said) => void send(said)} onCancel={() => setOpen(false)} /></div>
      : (can || chat) && <div className="ad-ask-more">
        {can && <TextButton sm data-ui="다르게 답하기" onClick={() => setOpen(true)}>{q.options.length > 0 ? t('다르게 답하기', 'Answer in your own words') : t('답하기', 'Answer')}</TextButton>}
        {chat && <TextButton sm data-ui="물음의 대화" onClick={() => go({ page: 'agent', id: chat })}>{t('대화에서 답하기 ›', 'Answer in the conversation ›')}</TextButton>}</div>}
  </li>
}
