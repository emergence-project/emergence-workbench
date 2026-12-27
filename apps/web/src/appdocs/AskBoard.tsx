import { useEffect, useState, type ReactNode } from 'react'
import { TODO_FILE, type AskOption, type SpecQuestion, type StatusAsk } from '@rw/core'
import { agentChatsApi } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { cardClass } from '../parts/Card'
import { ComposeBox } from '../parts/Conversation'
import { cx } from '../parts/cx'
import { Facts } from '../parts/Facts'
import { Tag } from '../parts/Tag'
import { go } from '../router'
import { draftMap } from '../unsent'
import { useAppChats, useDocTalk, useSpecClaims } from './claims'
import { useChats } from './docParts'
import type { DocsModel } from './model'
import { useSend } from './write'

/**
 * 한 글의 「정할 것」 모두 (피드백 2026-12-27 14:08): 물음은 줄로 모두 보이고 하나만 편다. 선택지를 누르면 골라지기만 하고,
 * 맨 아래 단추 하나가 고른 것을 한 번에 저장한다: 맡은 대화는 결정을 모두 담은 말을 한 번 받는다.
 * 물음 한 장(StatusPages)과 명세의 「정할 것」이 함께 쓴다
 */
export type BoardAsk = Pick<StatusAsk, 'id' | 'title' | 'background' | 'options' | 'multi' | 'from' | 'to'>

/** 물음의 번호와 그 물음이 든 글: 「<글>#Q1」이거나 「<할 일>#Q1」 */
export function answerPlace(q: Pick<StatusAsk, 'id' | 'to' | 'from'>): { path: string; from?: string; id: string; todo?: string } | null {
  const at = q.id.lastIndexOf('#'), id = q.id.slice(at + 1), from = q.from ?? (q.to.kind === 'doc' ? q.to.from : undefined)
  if (q.to.kind === 'doc') return { path: q.to.path, ...(from && { from }), id }
  return q.to.kind === 'todo' ? { path: TODO_FILE, id, todo: q.to.id } : null
}

/** 고른 것. own = 직접 쓴 글 (다른 선택지를 골라도 지우지 않는다) */
export interface Picked { names: string[]; ownOn: boolean; own: string }
const NOTHING: Picked = { names: [], ownOn: false, own: '' }
/** 저장하지 않은 것: 대화에 물어보고 돌아와도 남는다 (화면을 새로 열면 없어진다) */
const kept = draftMap<Picked>()

/** 선택지를 누름. 하나 고르기는 바꾸고, 고른 것을 다시 누르면 고르기 전으로 돌아간다. name이 null이면 「직접 쓰기」 */
export function press(p: Picked, name: string | null, multi: boolean): Picked {
  if (name === null) return { ...p, names: multi ? p.names : [], ownOn: !p.ownOn }
  const had = p.names.includes(name), rest = multi ? p.names.filter((x) => x !== name) : []
  return { ...p, names: had ? rest : [...rest, name], ownOn: multi && p.ownOn }
}
/** 답으로 적힐 말. 여럿이면 선택지의 차례대로 잇는다. 고르지 않았으면 빈 글 */
export const saidOf = (q: Pick<BoardAsk, 'options'>, p: Picked): string =>
  [...q.options.flatMap((o) => (p.names.includes(o.name) ? [o.name] : [])), ...(p.ownOn || !q.options.length ? [p.own.trim()] : [])].filter(Boolean).join(' · ')

/** 한 번에 저장할 것: 같은 자리(글 · 초안 · 할 일)의 답은 한 요청에 모은다 */
export function answerGroups(asks: readonly BoardAsk[], said: (q: BoardAsk) => string) {
  const out = new Map<string, { ids: string[]; body: { path: string; from?: string; todo?: string; answers: { id: string; words: string }[] } }>()
  for (const q of asks) {
    const at = answerPlace(q), words = said(q)
    if (!at || !words) continue
    const { id, ...place } = at, key = JSON.stringify(place), g = out.get(key) ?? { ids: [], body: { ...place, answers: [] } }
    g.ids.push(q.id); g.body.answers.push({ id, words }); out.set(key, g)
  }
  return [...out.values()]
}

/** 맡은 대화가 받는 질문. 답으로 읽히지 않게 결정이 아니라고 적는다 */
export const questionText = (doc: string, q: Pick<BoardAsk, 'title'>, words: string) => t(
  `「${doc}」의 정할 것 「${q.title}」에 대한 질문입니다. 아직 결정한 것이 아닙니다.\n\n${words.trim()}`,
  `A question about “${q.title}” in “${doc}”. This is not a decision yet.\n\n${words.trim()}`)

const Details = ({ o }: { o: AskOption }) => (o.pros || o.cons || o.effect) && <Facts className="ad-pick-facts">
  {o.pros && <><dt>{t('장점', 'Pros')}</dt><dd>{o.pros}</dd></>}
  {o.cons && <><dt>{t('단점', 'Cons')}</dt><dd>{o.cons}</dd></>}
  {o.effect && <><dt>{t('영향', 'Effect')}</dt><dd>{o.effect}</dd></>}
</Facts>

/** 선택지들. 둘까지는 나란히 견주고, 셋부터는 한 줄씩 놓아 고른 것만 자세히 편다 */
function Options({ q, p, can, set }: { q: BoardAsk; p: Picked; can: boolean; set(p: Picked): void }) {
  const multi = !!q.multi, side = q.options.length <= 2 && !multi
  const row = (name: string | null, on: boolean, title: ReactNode, more?: ReactNode) => <label key={name ?? '\0own'} className={side ? cardClass({ on, className: 'ad-pick' }) : cx('ad-pick', on && 'on')} data-ui={name === null ? '직접 쓰기' : '선택지 고르기'} data-ui-item={name ?? undefined}>
    {can && <input type={multi ? 'checkbox' : 'radio'} name={q.id} checked={on} onChange={() => { if (!on || multi) set(press(p, name, multi)) }} onClick={() => { if (on && !multi) set(press(p, name, multi)) }} />}
    <span className="ad-pick-text"><span className="ad-line-title">{title}</span>{more}</span>
  </label>
  return <div className={cx('ad-picks', side && 'is-side')} role={multi ? 'group' : 'radiogroup'} aria-label={q.title}>
    {q.options.map((o, i) => {
      const on = p.names.includes(o.name), last = p.names.at(-1) === o.name
      return row(o.name, on, <>{o.name}{i === 0 && !multi && <> <Tag line>{t('추천', 'Recommended')}</Tag></>}</>, <>{o.text && <span className="ad-pick-sub">{o.text}</span>}{(side || last || !can) && <Details o={o} />}</>)
    })}
    {can && row(null, p.ownOn, t('직접 쓰기', 'Write my own'))}
  </div>
}

/** opened = 처음에 펼 물음 (문서 홈에서 누른 것). onSaved는 저장한 뒤 남은 물음을 받는다 */
export function AskBoard({ model, file, title, asks, opened, opts, onSaved }: { model: DocsModel; file: string; /** 물음이 든 글의 이름 */ title: string; asks: readonly BoardAsk[]; opened?: string | undefined; opts: RenderOptions; onSaved?: ((left: BoardAsk[]) => void) | undefined }) {
  const { busy, run, write } = useSend(), [picks, setPicks] = useState<Record<string, Picked>>(() => Object.fromEntries(asks.flatMap((q) => { const p = kept.get(q.id); return p ? [[q.id, p]] : [] })))
  const [open, setOpen] = useState<string | null>(opened ?? asks[0]?.id ?? null), [asking, setAsking] = useState<string | null>(null), [words, setWords] = useState('')
  const talks = useAppChats(model.admin), talk = useDocTalk({ file, title, kind: 'file' }, useSpecClaims(), useChats(true))
  const can = model.editable, of = (q: BoardAsk) => picks[q.id] ?? NOTHING, said = (q: BoardAsk) => saidOf(q, of(q))
  // 고른 것이 없으면 지운다: 남은 것이 있는 동안 앱은 저절로 새로 고치지 않는다 (unsent.ts)
  const set = (id: string, p: Picked) => { if (p.names.length || p.own.trim()) kept.set(id, p); else kept.delete(id); setPicks((all) => ({ ...all, [id]: p })) }
  // 다른 곳에서 답한 물음에 고른 것은 버린다
  const ids = asks.map((q) => q.id).join('\n')
  useEffect(() => { const now = new Set(ids.split('\n')); for (const id of Object.keys(picks)) if (!now.has(id)) kept.delete(id) }, [ids, picks])
  useEffect(() => { if (opened) setOpen(opened) }, [opened])
  const picked = asks.filter((q) => said(q))
  const save = async () => {
    const done = new Set<string>()
    for (const g of answerGroups(picked, said)) {
      if (!await write({ op: 'answers', ...g.body })) break
      for (const id of g.ids) { done.add(id); kept.delete(id) }
    }
    if (!done.size) return
    const left = asks.filter((q) => !done.has(q.id))
    setPicks((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !done.has(id))))
    setOpen(left[0]?.id ?? null)
    flash(t(`결정 ${done.size}개를 저장했습니다`, done.size === 1 ? 'Decision saved' : `${done.size} decisions saved`))
    onSaved?.(left)
  }
  const ask = async (q: BoardAsk) => {
    if (!words.trim() || busy) return
    const text = questionText(title, q, words), to = talk.held
    if (!to) talk.start(text)
    else {
      if (!await run(() => agentChatsApi.send(to, { text }))) return
      flash(t('맡은 대화에 질문을 보냈습니다', 'Question sent to the conversation'), { label: t('대화 보기', 'Open'), run: () => go({ page: 'agent', id: to }) })
    }
    setAsking(null); setWords('')
  }
  return <div className="ad-board" data-ui="정할 것들">
    <ul className="info-list ag-plain ad-lines">{asks.map((q, i) => {
      const on = open === q.id, p = of(q), now = said(q)
      return <li key={q.id}>
        <button className="info-row" data-ui="물음 줄" data-ui-item={q.title} aria-expanded={on} onClick={() => { setOpen(on ? null : q.id); setAsking(null); setWords('') }}>
          {asks.length > 1 && <span className="muted">{i + 1}</span>}
          <span className="now-text"><span className="ad-line-title">{q.title}{q.multi && <span className="ad-note"> {t('여럿 고르기', 'Pick any')}</span>}</span></span>
          {!on && can && <span className={cx('ad-board-now', !now && 'muted')}>{now || t('고르기 전', 'Not chosen')}</span>}
          <span className="muted info-row-meta" aria-hidden>{on ? '▴' : '▾'}</span></button>
        {on && <div className="ad-todo ad-board-open" data-ui="펼친 물음">
          {q.background && <div className="ad-board-why"><ObsidianMarkdown text={q.background} options={opts} /></div>}
          {q.options.length > 0 && <Options q={q} p={p} can={can} set={(x) => set(q.id, x)} />}
          {can && (p.ownOn || !q.options.length) && <ComposeBox fieldUi="답 쓰기" focus={p.ownOn} value={p.own} onChange={(own) => set(q.id, { ...p, own })} placeholder={t('답 쓰기', 'Write an answer')} />}
          {can && talks && (asking === q.id
            ? <div><ComposeBox fieldUi="질문 쓰기" focus value={words} onChange={setWords} placeholder={t('에이전트에게 물을 것', 'What to ask the agent')} onCancel={() => { setAsking(null); setWords('') }} send={{ onSend: () => void ask(q), disabled: busy || !words.trim(), ui: '질문 보내기', tip: t('질문 보내기 (⌘↵)', 'Send the question (⌘↵)') }} />
              <p className="muted ad-public">{talk.held ? t('이 글을 맡은 대화로 보냅니다. 결정으로 저장되지 않습니다.', 'Sent to the conversation that has this doc. It is not saved as a decision.') : t('새 대화의 입력란에 적어 둡니다. 결정으로 저장되지 않습니다.', 'Put into the box of a new conversation. It is not saved as a decision.')}</p></div>
            : <div><TextButton sm data-ui="에이전트에게 질문" onClick={() => setAsking(q.id)}>{t('에이전트에게 질문 ›', 'Ask the agent ›')}</TextButton></div>)}
        </div>}
      </li>
    })}</ul>
    {talk.sheet}
    {can && asks.length > 0 && <div className="ad-board-bar" data-ui="결정 저장 줄">
      <span className="now-text"><span className="ad-line-title">{asks.length === 1 ? (picked.length ? t('고름', 'Chosen') : t('고르기 전', 'Not chosen')) : picked.length === asks.length ? t(`${asks.length}개 모두 고름`, `All ${asks.length} chosen`) : t(`${asks.length}개 가운데 ${picked.length}개 고름`, `${picked.length} of ${asks.length} chosen`)}</span>
        <span className="ad-line-sub">{t('저장하면 공개 저장소의 글에 적힙니다. 개인적인 내용은 적지 않습니다.', 'Saving writes to a public repository. Do not write anything private.')}</span></span>
      <Button sm primary data-ui="결정 저장" disabled={busy || !picked.length} onClick={() => void save()}>{picked.length > 1 ? t(`결정 ${picked.length}개 저장`, `Save ${picked.length} decisions`) : t('결정 저장', 'Save decision')}</Button>
    </div>}
  </div>
}

/** 명세 안의 「정할 것」. 물음마다 from이 있으면 맡은 브랜치의 것이고, 없으면 이 글(from)의 것이다 */
export function SpecAsks({ model, path, from, asks, opts }: { model: DocsModel; path: string; from?: string | undefined; asks: readonly { id: string; q: SpecQuestion; from?: string }[]; opts: RenderOptions }) {
  const list = asks.map(({ id, q, from: own = from }): BoardAsk => ({ id, title: q.text, background: q.background, options: q.options, multi: q.multi, to: { kind: 'doc', path }, ...(own && { from: own }) }))
  return <AskBoard model={model} file={path} title={model.card(path)?.title ?? path} asks={list} opts={opts} />
}

/** 물음이 든 글: 같은 글(할 일이면 같은 할 일)의 물음을 한 화면에 모은다 */
export const askDoc = (q: Pick<StatusAsk, 'to'>) => (q.to.kind === 'doc' ? q.to.path : q.to.kind === 'todo' ? `${TODO_FILE}#${q.to.id}` : '')
