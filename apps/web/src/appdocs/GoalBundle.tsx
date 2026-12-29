import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { appDocsApi, entrustApi, type AppDocBundle } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { qk } from '../queries'
import { go, href } from '../router'
import { Sec } from './docParts'
import { GOAL_NAMES, oneLine } from './GoalParts'
import { STATUS_TAB, type DocsModel } from './model'
import { useSend } from './write'

/** 묶어서 승인하기 (명세 143 PR 2): 목표와 그 명세들을 한 화면에서 보고 한 번에 승인한다. 보이는 것은 모두 서버의 답 하나(AppDocBundle)이고, 그 key로 승인한다 */
export function useBundle(path: string, on: boolean) {
  return useQuery({ queryKey: qk.appDocBundle(path), queryFn: () => appDocsApi.bundle(path), enabled: on, staleTime: 5_000, retry: false, refetchInterval: (q) => (q.state.data?.seen.state === 'running' ? 5_000 : false) })
}

/** 조건 옆의 단추. 승인할 수 없으면 누르지 못하고 이유를 보인다. 처음 누르면 다른 에이전트가 보기 시작한다 */
export function BundleButton({ path, onOpen }: { path: string; onOpen(): void }) {
  const { data: b } = useBundle(path, true), { busy, run } = useSend()
  if (!b) return null
  const open = () => { onOpen(); if (b.seen.state === 'none') void run(() => appDocsApi.check({ kind: 'bundle', path })) }
  return <Button sm primary={!b.why.length} data-ui="묶어서 승인하기" disabled={busy || b.why.length > 0} title={b.why.join(' · ') || t('목표와 명세를 한 화면에서 보고 한 번에 승인합니다', 'Read the goal and its specs on one screen and approve them at once')} onClick={open}>{t('묶어서 승인하기', 'Approve together')}</Button>
}

const Row = ({ ui, title, sub, onOpen }: { ui: string; title: ReactNode; sub?: ReactNode; onOpen?: () => void }) => {
  const body = <span className="now-text"><span className="ad-line-title">{title}</span>{sub && <span className="ad-line-sub">{sub}</span>}</span>
  return onOpen ? <li data-ui={ui}><button className="info-row" onClick={onOpen}>{body}<span className="muted info-row-meta">›</span></button></li> : <li className="info-row" data-ui={ui}>{body}</li>
}
/** words = 이름보다 글이 먼저인 줄 (배경과 이유) */
const Rows = ({ children, words }: { children: ReactNode; words?: boolean }) => <ul className={`info-list ag-plain ad-lines${words ? ' ad-words' : ''}`}>{children}</ul>
const joined = (...xs: (string | false | undefined)[]) => xs.filter(Boolean).join(' · ')

/** 다른 에이전트가 본 것. 본 뒤에만 승인할 수 있어, 보는 중이거나 실패했으면 그 까닭과 할 수 있는 것을 보인다 */
function Seen({ b, busy, onAsk }: { b: AppDocBundle; busy: boolean; onAsk(): void }) {
  const s = b.seen, chat = s.chat && <TextButton sm onClick={() => go({ page: 'agent', id: s.chat! })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>
  const who = t('이 글들을 쓰지 않은 에이전트가 봄', 'Checked by an agent that did not write these')
  if (s.state === 'running') return <p className="muted" role="status">{t('다른 에이전트가 빠진 조건과 어긋나는 명세, 지난 목표를 보는 중입니다. 다 보면 승인할 수 있습니다.', 'Another agent is looking for missing conditions, conflicting specs and past goals. You can approve when it is done.')} {chat}</p>
  if (s.state !== 'done') return <p className="muted">{s.state === 'failed' ? `${t('다 보지 못했습니다', 'The check did not finish')}: ${s.error ?? ''}` : t('이 글들을 아직 다른 에이전트가 보지 않았습니다.', 'No other agent has checked these yet.')} {chat} <TextButton data-ui="다른 에이전트에게 보이기" disabled={busy} onClick={onAsk}>{t('보게 하기', 'Ask for a check')}</TextButton></p>
  const found = (ui: string, none: string, some: string, list: readonly string[]) => (list.length ? <Row ui={ui} title={<span className="ad-turn">{some} {list.length}</span>} sub={list.join(' · ')} /> : <Row ui={ui} title={none} />)
  return <><p className="ad-line-sub">{who} {chat}</p><Rows>
    {found('빠진 조건', t('빠진 조건 없음', 'No missing conditions'), t('빠진 조건', 'Missing conditions'), s.missing)}
    {found('어긋나는 명세', t('서로 어긋나는 명세 없음', 'No conflicting specs'), t('서로 어긋나는 명세', 'Conflicting specs'), s.conflict)}
    {s.similar.length ? s.similar.map((x, i) => <Row key={i} ui="지난 목표와 닮은 것" title={t('지난 목표와 닮은 것', 'Like a past goal')} sub={x.text} {...(x.path && { onOpen: () => go({ page: 'docs', view: 'doc', id: x.path! }) })} />)
      : <Row ui="지난 목표와 닮은 것" title={t('지난 목표와 닮은 것 없음', 'Nothing like a past goal')} />}
  </Rows></>
}

export function GoalBundle({ model, path, opts, onClose, onWords }: { model: DocsModel; path: string; opts: RenderOptions; onClose(): void; /** 고칠 것을 말로 맡긴다. 고칠 수 없는 글이면 없다 */ onWords?: () => void }) {
  const q = useBundle(path, true), { busy, run, write } = useSend(), client = useQueryClient(), b = q.data, [going, setGoing] = useState(false)
  const entrust = useQuery({ queryKey: qk.entrust, queryFn: entrustApi.get, retry: false })
  const back = <Button sm data-ui="닫기" onClick={onClose}>{t('글로 돌아가기', 'Back to the doc')}</Button>
  if (!b) return <><p className="muted">{q.isError ? `${t('읽지 못했습니다', 'Could not read it')}: ${q.error.message}` : t('읽는 중…', 'Reading…')}</p>{back}</>
  const running = !!entrust.data?.run, listed = entrust.data?.list.map((x) => x.path) ?? [], others = listed.filter((p) => !b.specs.some((s) => s.path === p))
  const ask = () => void run(() => appDocsApi.check({ kind: 'bundle', path }))
  const start = async () => {
    setGoing(true)
    try { await send() } finally { setGoing(false) }
  }
  const send = async () => {
    const r = await write({ op: 'bundle', path, key: b.key })
    // 승인은 되었고 시작만 못 했을 수 있다: 무엇이 되고 무엇이 안 됐는지 나누어 알린다
    if (r) try {
      // 화면을 연 뒤 목록이 바뀌었을 수 있어 지금의 목록에 더한다. 조각이 남지 않은 명세는 넣지 않는다
      const now = (await entrustApi.get()).list.map((x) => x.path), state = await entrustApi.set([...now, ...b.specs.filter((s) => s.left && !now.includes(s.path)).map((s) => s.path)])
      client.setQueryData(qk.entrust, state.run ? state : await entrustApi.act('start'))
      flash(t('승인하고 시작했습니다', 'Approved and started'))
      go({ page: 'docs', view: STATUS_TAB })
    } catch (e) { flash(t(`승인했지만 시작하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`, `Approved, but it could not start: ${e instanceof Error ? e.message : String(e)}`), undefined, { error: true }) }
    void q.refetch()
  }
  const md = (text: string) => <ObsidianMarkdown text={text} options={opts} />, titleOf = (p: string) => (p === path ? t('목표에 적힌 것', 'From the goal') : model.row(p)?.title ?? p)
  const ready = !b.why.length && b.seen.state === 'done' && entrust.isSuccess
  return <div className="ad-goal ad-bundle" data-ui="묶어서 승인하는 화면">
    <h2>{t('묶어서 승인하기', 'Approve together')}</h2>
    <p className="h-sub">{t('한 번 승인하면 명세를 모두 하고 조건을 확인할 때까지 묻지 않고 합니다.', 'After one approval, agents build every spec and check the conditions without asking.')}</p>
    {b.why.length > 0 && <p className="ad-turn" data-ui="승인할 수 없는 까닭">{t('아직 승인할 수 없습니다', 'You cannot approve yet')}: {b.why.join(' · ')}</p>}
    <Sec ui="배경과 이유" name={t('배경과 이유', 'Background and reason')}><Rows words>{b.reasons.filter((x) => x.text).map((x) => <Row key={x.name} ui={x.name} title={GOAL_NAMES[x.name]} sub={md(oneLine(x.text))} />)}</Rows></Sec>
    <Sec ui="조건" name={t('조건', 'Conditions')} n={b.conditions.length}><Rows>{b.conditions.map((c) => <Row key={c.id} ui="목표의 조건" title={md(`${c.id} ${c.text}`)} sub={joined(c.by.map((s) => s.title).join(' · ') || t('채우는 명세 없음', 'No spec fills it'), !!c.how && `${t('확인하는 방법', 'How to check')}: ${c.how}`)} />)}</Rows></Sec>
    <Sec ui="할 명세" name={t('할 명세', 'Specs to build')} n={b.specs.length}><Rows>{b.specs.map((s) => <Row key={s.path} ui="할 명세" title={<TextButton inherit href={href(model.routeOf(s.path))}>{s.title}</TextButton>}
      sub={joined(t(`조각 ${s.units}개`, `${s.units} parts`), !s.left && t('조각을 모두 합쳐 시작할 것 없음', 'All parts are merged, so nothing starts'), `${t('건드릴 영역', 'Areas')}: ${s.area.join(', ') || t('적지 않음', 'not written')} (${s.files ? t(`파일 ${s.files}개`, `${s.files} files`) : t('파일을 적지 않음', 'no files listed')})`, s.risk.length > 0 && t(`고위험 · 잠긴 파일 ${s.risk.length}개: 고치는 조각은 직접 합침`, `${s.risk.length} high-risk or locked files: you merge the parts that change them`))} />)}</Rows></Sec>
    <Sec ui="하지 않을 것" name={t('하지 않을 것', 'Not to be done')} n={b.not.length}>{b.not.length ? <Rows>{b.not.map((x, i) => <Row key={i} ui="하지 않을 것" title={md(x.text)} sub={titleOf(x.from)} />)}</Rows> : <Empty>{t('적은 것이 없습니다', 'Nothing is written')}</Empty>}</Sec>
    <Sec ui="다른 에이전트가 본 것" name={t('다른 에이전트가 본 것', 'What another agent found')}><Seen b={b} busy={busy || b.why.length > 0} onAsk={ask} /></Sec>
    {entrust.isError && <p className="ad-turn">{t('맡긴 명세를 읽지 못해 시작할 수 없습니다', 'It cannot start, because the entrusted specs could not be read')}: {entrust.error.message}</p>}
    {others.length > 0 && !running && <p className="muted" data-ui="함께 시작할 명세">{t(`맡긴 명세에 이미 넣어 둔 것 ${others.length}개도 함께 시작합니다`, `${others.length} specs already in the entrusted list start too`)}: {others.map(titleOf).join(' · ')}</p>}
    <div className="ad-bundle-acts">{back}{onWords && <Button sm data-ui="고칠 것 말하기" onClick={onWords}>{t('고칠 것 말하기', 'Say what to change')}</Button>}
      <Button sm primary data-ui="승인하고 시작" disabled={busy || going || !ready} onClick={() => void start()}>{b.approved ? t('시작', 'Start') : t('승인하고 시작', 'Approve and start')}</Button></div>
  </div>
}
