import { Fragment, useContext, useEffect, useState, type ReactNode } from 'react'
import { TODO_FILE, type AskOption, type SpecQuestion, type StatusAsk } from '@rw/core'
import { agentChatsApi } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { ComposeBox } from '../parts/Conversation'
import { cx } from '../parts/cx'
import { Facts } from '../parts/Facts'
import { FindBox } from '../parts/FindBox'
import { Icon } from '../icons'
import { go } from '../router'
import { like } from '../store'
import { keptDrafts, useUnsent } from '../unsent'
import { useAppChats, useDocTalk, useSpecClaims } from './claims'
import { useChats } from './docParts'
import type { DocsModel } from './model'
import { ItemSays, SayButton, SayPath } from './SayParts'
import { useSend } from './write'

/**
 * 한 글의 「정할 것」 모두 (피드백 2026-12-27 14:08, 명세 177): 물음마다 카드 하나이고 하나만 편다. 선택지를 누르면 골라지기만 하고,
 * 카드 아래의 「저장」이 그때까지 고른 것을 한 번에 저장한다: 맡은 대화는 결정을 모두 담은 말을 한 번 받는다. 저장한 물음은 답 한 줄로 접힌다.
 * 물음 한 장(StatusPages)과 명세의 「정할 것」이 함께 쓴다
 */
export type BoardAsk = Pick<StatusAsk, 'id' | 'title' | 'background' | 'options' | 'multi' | 'recommended' | 'talk' | 'from' | 'to'> & { /** 글에 적힌 답: 카드 대신 답 한 줄로 보인다. 「바꾸기」로 다시 고르면 이 답을 바꾼다 */ was?: string }

/** 물음의 번호와 그 물음이 든 글: 「<글>#Q1」이거나 「<할 일>#Q1」. 물음은 늘 답을 적을 글이 있다 (dev-status.d.mts AskTo): 대화 · 피드백의 물음은 여기 오지 않고 그 대화 · 피드백으로 간다 */
export function answerPlace(q: Pick<StatusAsk, 'id' | 'to' | 'from'>): { path: string; from?: string; id: string; todo?: string } {
  const id = q.id.slice(q.id.lastIndexOf('#') + 1)
  if (q.to.kind === 'todo') return { path: TODO_FILE, id, todo: q.to.id }
  const from = q.from ?? q.to.from
  return { path: q.to.path, ...(from && { from }), id }
}

/** 고른 것. own = 직접 쓴 글 (다른 선택지를 골라도 지우지 않는다) */
export interface Picked { names: string[]; ownOn: boolean; own: string }
const NOTHING: Picked = { names: [], ownOn: false, own: '' }
/** 저장하지 않은 것: 대화에 물어보고 돌아와도, 앱을 새로 열어도 남는다 */
const kept = keptDrafts<Picked>('board', like(NOTHING), { words: (p) => [...p.names, p.own].filter(Boolean).join('\n') })
const placeKey = (q: Pick<BoardAsk, 'id' | 'to' | 'from'>) => `${q.id.slice(0, q.id.lastIndexOf('#'))}\n${answerPlace(q).from ?? ''}\n`
/** 고른 것의 자리: 다른 초안의 같은 번호나, 그새 글이 바뀐 물음에 옮겨 붙지 않게 초안과 물음의 글까지 넣는다 */
export const pickKey = (q: Pick<BoardAsk, 'id' | 'to' | 'from' | 'title'>) => `${placeKey(q)}${q.id.slice(q.id.lastIndexOf('#') + 1)}\n${q.title}`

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
  const out = new Map<string, { ids: string[]; body: { path: string; from?: string; todo?: string; answers: { id: string; words: string; was?: string }[] } }>()
  for (const q of asks) {
    const words = said(q)
    if (!words) continue
    const { id, ...place } = answerPlace(q), key = JSON.stringify(place), g = out.get(key) ?? { ids: [], body: { ...place, answers: [] } }
    g.ids.push(q.id); g.body.answers.push({ id, words, ...(q.was && { was: q.was }) }); out.set(key, g)
  }
  return [...out.values()]
}
/**
 * 자리마다 한 요청씩 보내고, 실패하면 멈춘다 (실패는 write가 알린다). saved = 저장한 물음의 수, gone = 지울 고른 것의 자리,
 * failed = 저장하지 못한 답의 수, left = 남은 물음. 적지 못한 것이 앞이다: 주소에 남은 물음은 이미 답해 없어졌을 수 있다
 */
export async function saveAnswers(asks: readonly BoardAsk[], said: (q: BoardAsk) => string, write: (b: { op: 'answers' } & ReturnType<typeof answerGroups>[number]['body']) => Promise<unknown>) {
  const done = new Set<string>()
  for (const g of answerGroups(asks, said)) {
    if (!await write({ op: 'answers', ...g.body })) break
    for (const id of g.ids) done.add(id)
  }
  const left = asks.filter((q) => !done.has(q.id)), failed = left.filter((q) => said(q))
  return { saved: done.size, gone: new Set(asks.filter((q) => done.has(q.id)).map(pickKey)), failed: failed.length, left: [...failed, ...left.filter((q) => !failed.includes(q))] }
}

/** 맡은 대화가 받는 질문. 답으로 읽히지 않게 결정이 아니라고 적는다 */
export const questionText = (doc: string, q: Pick<BoardAsk, 'title'>, words: string) => t(
  `「${doc}」의 정할 것 「${q.title}」에 대한 의견이나 질문입니다. 아직 결정한 것이 아닙니다.\n\n${words.trim()}`,
  `A comment or question about “${q.title}” in “${doc}”. This is not a decision yet.\n\n${words.trim()}`)

const Details = ({ o }: { o: AskOption }) => (o.pros || o.cons || o.effect) && <Facts className="ask-facts">
  {o.pros && <><dt>{t('장점', 'Pros')}</dt><dd>{o.pros}</dd></>}
  {o.cons && <><dt>{t('단점', 'Cons')}</dt><dd>{o.cons}</dd></>}
  {o.effect && <><dt>{t('영향', 'Effect')}</dt><dd>{o.effect}</dd></>}
</Facts>

/** 다섯까지는 이름 아래에 설명, 여섯부터는 한 줄에 이름과 설명. 열둘까지는 모두 보이고, 열셋부터는 찾기를 두고 여덟만 먼저 보인다 */
const STACK = 5, ALL = 12, FIRST = 8
/** 추천: 하나를 고르는 물음은 첫 선택, 여럿을 고르는 물음은 「추천」 줄에 적힌 것 */
export const recommends = (q: Pick<BoardAsk, 'options' | 'multi' | 'recommended'>, name: string) => (q.multi ? !!q.recommended?.includes(name) : q.options[0]?.name === name)
/** 보일 선택지: 찾는 말이 있으면 맞는 것 모두, 없으면 추천과 고른 것을 접지 않고 여덟까지. 차례는 글의 차례 그대로다 */
export function shownOptions(q: Pick<BoardAsk, 'options' | 'multi' | 'recommended'>, picked: readonly string[], find: string, all: boolean): AskOption[] {
  const word = find.trim().toLowerCase()
  if (word) return q.options.filter((o) => `${o.name} ${o.text ?? ''}`.toLowerCase().includes(word))
  if (all || q.options.length <= ALL) return q.options
  const keep = new Set(q.options.filter((o) => picked.includes(o.name) || recommends(q, o.name)))
  for (const o of q.options) if (keep.size < FIRST) keep.add(o)
  return q.options.filter((o) => keep.has(o))
}

function Options({ q, p, can, set }: { q: BoardAsk; p: Picked; can: boolean; set(p: Picked): void }) {
  const [find, setFind] = useState(''), [all, setAll] = useState(false), multi = !!q.multi, n = q.options.length
  const shown = shownOptions(q, p.names, find, all || !can), left = n - shown.length
  const row = (name: string | null, on: boolean, text: ReactNode) => <label key={name ?? '\0own'} className={cx('ask-opt', on && 'on', name === null && 'is-own')} data-ui={name === null ? '직접 쓰기' : '선택지 고르기'} data-ui-item={name ?? undefined}>
    {can && <input type={multi ? 'checkbox' : 'radio'} name={q.id} checked={on} onChange={() => { if (!on || multi) set(press(p, name, multi)) }} onClick={() => { if (on && !multi) set(press(p, name, multi)) }} />}
    <span className="ask-opt-text">{text}</span>
  </label>
  return <>
    {n > ALL && can && <FindBox slash={false} className="ask-find" data-ui="선택지 찾기" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t(`선택지 ${n}개에서 찾기`, `Search ${n} options`)} aria-label={t('선택지 찾기', 'Search options')} />}
    <div className={cx('ask-opts', n > STACK && 'is-line')} role={multi ? 'group' : 'radiogroup'} aria-label={q.title}>
      {shown.map((o) => { const on = p.names.includes(o.name); return row(o.name, on, <><span className="ask-opt-name">{o.name}{recommends(q, o.name) && <span className="muted ask-rec">{t('추천', 'Recommended')}</span>}</span>{o.text && <span className="ask-opt-sub">{o.text}</span>}{(on || !can) && <Details o={o} />}</>) })}
      {find.trim() && !shown.length && <p className="muted ask-none">{t('맞는 선택지가 없습니다', 'No option matches')}</p>}
      {!find.trim() && n > ALL && can && (left > 0 || all) && <TextButton sm muted className="ask-more" data-ui="나머지 선택지" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('접기 ▴', 'Show fewer ▴') : t(`나머지 ${left}개 보기 ▾`, `Show ${left} more ▾`)}</TextButton>}
      {can && row(null, p.ownOn, t('직접 쓰기', 'Write my own'))}
    </div>
  </>
}

/** 「답」 줄에서 날짜를 뺀 말 */
export const answerWords = (was: string) => was.replace(/^\d{4}-\d{2}-\d{2} · /, '')
/** 적힌 답에서 고른 것을 되살린다: 선택지의 이름이 아닌 말은 직접 쓴 글이다 */
export function pickedFrom(q: Pick<BoardAsk, 'options' | 'multi' | 'was'>): Picked {
  const parts = answerWords(q.was ?? '').split(' · '), names = q.options.filter((o) => parts.includes(o.name)).map((o) => o.name).slice(0, q.multi ? undefined : 1)
  const own = parts.filter((x) => !names.includes(x)).join(' · ')
  return { names, ownOn: !names.length || (!!q.multi && !!own), own }
}

/** opened = 처음에 펼 물음 (문서 홈에서 누른 것). onSaved는 저장한 뒤 남은 물음을 받는다 */
export function AskBoard({ model, file, title, asks, opened, opts, onSaved }: { model: DocsModel; file: string; /** 물음이 든 글의 이름 */ title: string; asks: readonly BoardAsk[]; opened?: string | undefined; opts: RenderOptions; onSaved?: ((left: BoardAsk[]) => void) | undefined }) {
  const { busy, run, write } = useSend(), [picks, setPicks] = useState<Record<string, Picked>>({})
  // 저장한 답: 글을 새로 읽을 때까지 답 한 줄로 보인다. redo = 「바꾸기」를 누른 물음
  const [fresh, setFresh] = useState<Record<string, { now: string; was: string | undefined }>>({}), [redo, setRedo] = useState<Record<string, true>>({})
  // 말은 물음마다 둔다: 다른 물음을 폈다 돌아와도 적던 글이 남는다
  const [open, setOpen] = useState<string | null>(opened ?? asks.find((q) => !q.was)?.id ?? null), [asking, setAsking] = useState<string | null>(null), [words, setWords] = useState<Record<string, string>>({})
  useUnsent(Object.values(words).some((x) => x.trim()))
  const talks = useAppChats(model.admin), talk = useDocTalk({ file, title, kind: 'file' }, useSpecClaims(), useChats(true))
  // 글 안의 물음이면 「의견 · 질문」은 그 글의 의견이 되어 하단 띠에서 함께 보낸다 (SayParts.tsx). 맡은 브랜치의 물음은 main의 글에 없어 그 대화에 바로 묻는다
  const sayPath = useContext(SayPath), inDoc = (q: BoardAsk) => sayPath !== null && !q.from, itemOf = (q: BoardAsk) => q.id.slice(q.id.lastIndexOf('#') + 1)
  const can = model.editable, of = (q: BoardAsk) => picks[pickKey(q)] ?? kept.get(pickKey(q)) ?? NOTHING, said = (q: BoardAsk) => saidOf(q, of(q))
  const just = (q: BoardAsk) => { const f = fresh[pickKey(q)]; return f && f.was === q.was ? f.now : undefined }
  const answered = (q: BoardAsk) => (redo[pickKey(q)] ? undefined : just(q) ?? (q.was && answerWords(q.was)))
  // 고른 것이 없으면 지운다: 남은 것이 있는 동안 앱은 저절로 새로 고치지 않는다 (unsent.ts)
  const set = (q: BoardAsk, p: Picked) => { const key = pickKey(q); if (p.names.length || p.own.trim()) kept.set(key, p); else kept.delete(key); setPicks((all) => ({ ...all, [key]: p })) }
  const drop = (q: BoardAsk) => { const key = pickKey(q); kept.delete(key); setPicks(({ [key]: _, ...rest }) => rest); setRedo(({ [key]: _, ...rest }) => rest) }
  // 같은 자리의 물음 가운데 다른 곳에서 답했거나 글이 바뀐 것에 고른 것은 버린다
  useEffect(() => { const now = new Set(asks.map(pickKey)), places = [...new Set(asks.map(placeKey))]; for (const key of [...kept.keys()]) if (!now.has(key) && places.some((x) => key.startsWith(x))) kept.delete(key) }, [asks])
  useEffect(() => { if (opened) setOpen(opened) }, [opened])
  const live = asks.filter((q) => !answered(q)), picked = live.filter((q) => said(q))
  const save = async () => {
    const { saved, gone, failed, left } = await saveAnswers(live, said, write)
    // 하나도 저장하지 못했으면 write가 이미 까닭을 알렸다: 고른 것을 그대로 둔다
    if (!saved) return
    const put = Object.fromEntries(live.flatMap((q) => (gone.has(pickKey(q)) ? [[pickKey(q), { now: said(q), was: q.was }]] : [])))
    for (const key of gone) kept.delete(key)
    const rest = <T,>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone.has(key)))
    setPicks(rest); setRedo(rest); setFresh((all) => ({ ...all, ...put }))
    setOpen(left[0]?.id ?? null)
    if (failed) flash(t(`결정 ${saved}개는 저장했고 ${failed}개는 저장하지 못했습니다`, `${saved} saved, ${failed} not saved`), undefined, { error: true })
    else flash(t(`결정 ${saved}개를 저장했습니다`, saved === 1 ? 'Decision saved' : `${saved} decisions saved`))
    onSaved?.(left)
  }
  const word = (q: BoardAsk) => words[pickKey(q)] ?? '', setWord = (q: BoardAsk, x: string) => setWords((all) => ({ ...all, [pickKey(q)]: x }))
  const ask = async (q: BoardAsk) => {
    if (!word(q).trim() || busy) return
    const text = questionText(title, q, word(q)), to = talk.held
    if (!to) talk.start(text)
    else {
      if (!await run(() => agentChatsApi.send(to, { text }))) return
      flash(t('맡은 대화에 보냈습니다', 'Sent to the conversation'), { label: t('대화 보기', 'Open'), run: () => go({ page: 'agent', id: to }) })
    }
    setAsking(null); setWord(q, '')
  }
  const card = (q: BoardAsk) => {
    const on = open === q.id, p = of(q), now = said(q), many = q.multi && p.names.length + (p.ownOn && p.own.trim() ? 1 : 0), saying = asking === q.id || !!word(q)
    return <li className={cx('ask-card', q.multi && 'is-multi')} data-say-item={itemOf(q)} data-ui="물음 카드" data-ui-item={q.title}>
      <button className="ask-head" data-ui="물음 줄" data-ui-item={q.title} aria-expanded={on} onClick={() => setOpen(on ? null : q.id)}>
        <span className="ask-q">{q.title}{q.multi && <span className="muted ask-any">{t('여럿 고를 수 있음', 'Pick any')}</span>}</span>
        {!on && can && <span className="muted ask-now">{now ? t(`${now} · 저장 전`, `${now} · not saved`) : t('고르기', 'Choose')}</span>}
        <span className="muted" aria-hidden>{on ? '▴' : '▾'}</span></button>
      {on && <div className="ask-body" data-ui="펼친 물음">
        {q.background && <div className="ask-why"><ObsidianMarkdown text={q.background} options={opts} /></div>}
        {q.options.length > 0 && <Options q={q} p={p} can={can} set={(x) => set(q, x)} />}
        {can && (p.ownOn || !q.options.length) && <div className="ask-own"><ComposeBox fieldUi="답 쓰기" focus={p.ownOn} value={p.own} onChange={(own) => set(q, { ...p, own })} placeholder={t('답 쓰기', 'Write an answer')} />
          <p className="muted ad-public">{q.talk ? t('이 글은 공개되지 않습니다. 공개 명세에는 정한 결과만 적힙니다.', 'These words are not made public. The public spec shows only what was decided.') : t('공개 저장소의 글에 적힙니다. 개인적인 내용은 적지 않습니다.', 'This is written to a public repository. Do not write anything private.')}</p></div>}
        {can && talks && !inDoc(q) && saying && <div className="ask-own"><ComposeBox fieldUi="질문 쓰기" focus value={word(q)} onChange={(x) => setWord(q, x)} placeholder={t('에이전트에게 할 말', 'What to tell the agent')} onCancel={() => { setAsking(null); setWord(q, '') }} send={{ onSend: () => void ask(q), disabled: busy || !word(q).trim(), ui: '질문 보내기', tip: t('보내기 (⌘↵)', 'Send (⌘↵)') }} />
          <p className="muted ad-public">{talk.held ? t('이 글을 맡은 대화로 보냅니다. 결정으로 저장되지 않습니다.', 'Sent to the conversation that has this doc. It is not saved as a decision.') : t('새 대화의 입력란에 적어 둡니다. 결정으로 저장되지 않습니다.', 'Put into the box of a new conversation. It is not saved as a decision.')}</p></div>}
        {can && <div className="ask-foot" data-ui="결정 저장 줄">
          {inDoc(q) ? <SayButton path={sayPath!} at={{ item: itemOf(q), part: t('정할 것', 'To decide'), quote: q.title }} /> : talks && !saying && <TextButton sm className="ask-say" data-ui="에이전트에게 질문" onClick={() => setAsking(q.id)}>{Icon.comment}{t('의견 · 질문', 'Comment or question')}</TextButton>}
          <span className="sp" />
          {!!many && <span className="ask-sum" title={now}><b>{t(`${many}개`, `${many}`)}</b> {t('고름', 'chosen')}<span className="ask-sum-names"> · {now.split(' · ').join(', ')}</span></span>}
          {(redo[pickKey(q)]) && <Button data-ui="바꾸지 않기" onClick={() => drop(q)}>{t('취소', 'Cancel')}</Button>}
          <Button primary={picked.length > 0} data-ui="결정 저장" disabled={busy || !picked.length} onClick={() => void save()}>{picked.length > 1 ? t(`${picked.length}개 저장`, `Save ${picked.length}`) : t('저장', 'Save')}</Button>
        </div>}
      </div>}
    </li>
  }
  return <div className="ask-board" data-ui="정할 것들">
    <ul>{asks.map((q) => {
      const now = answered(q)
      return <Fragment key={q.id}>{!now ? card(q) : <li className="ask-card is-done" data-say-item={itemOf(q)} data-ui="답한 물음" data-ui-item={q.title}>
        <span className="ask-ok" aria-hidden>✓</span><span className="ask-done"><span className="muted">{q.title}</span><b>{now}</b></span>
        {can && q.was && !just(q) && !q.from?.startsWith('pr:') && <TextButton data-ui="답 바꾸기" onClick={() => { set(q, pickedFrom(q)); setRedo((all) => ({ ...all, [pickKey(q)]: true })); setOpen(q.id) }}>{t('바꾸기', 'Change')}</TextButton>}</li>}{inDoc(q) && <ItemSays as="li" item={itemOf(q)} />}</Fragment>
    })}</ul>
    {talk.sheet}
  </div>
}

/** 명세 안의 「정할 것」. 물음마다 from이 있으면 맡은 브랜치의 것이고, 없으면 이 글(from)의 것이다 */
export function SpecAsks({ model, path, from, asks, opts }: { model: DocsModel; path: string; from?: string | undefined; asks: readonly { id: string; q: SpecQuestion; from?: string; /** 답한 물음을 답 한 줄로 보이고 바꿀 수 있게 한다 */ was?: string }[]; opts: RenderOptions }) {
  const list = asks.map(({ id, q, was, from: own = from }): BoardAsk => ({ id, title: q.text, background: q.background, options: q.options, multi: q.multi, recommended: q.recommended, talk: q.talk, to: { kind: 'doc', path }, ...(was && { was }), ...(own && { from: own }) }))
  return <AskBoard model={model} file={path} title={model.card(path)?.title ?? path} asks={list} opts={opts} />
}

/** 물음이 든 글: 같은 글(할 일이면 같은 할 일)의 물음을 한 화면에 모은다 */
export const askDoc = (q: Pick<StatusAsk, 'to'>) => (q.to.kind === 'doc' ? q.to.path : `${TODO_FILE}#${q.to.id}`)
