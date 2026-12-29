import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { specAsks } from '@rw/core'
import { appDocsApi, entrustApi, type AppDocBundle } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { DecideBar } from '../parts/DecideBar'
import { qk } from '../queries'
import { go, href } from '../router'
import { Fold, Sec, docLinks } from './docParts'
import { STATUS_TAB, type DocsModel } from './model'
import { SayLayer, SayPath } from './SayParts'
import { SpecBrief } from './SpecParts'
import { docText, specReport, withoutRepeats } from './text'
import { useSend } from './write'

/** 목표와 그 명세들을 한 번에 승인하기 (명세 143 PR 2, 자리는 명세 177): 목표의 글 안에 할 명세와 다른 에이전트가 본 것이 보이고, 승인은 하단 띠에 있다. 서버의 답 하나(AppDocBundle)의 key로 승인한다 */
export const useBundle = (path: string, enabled = true) => useQuery({ enabled, queryKey: qk.appDocBundle(path), queryFn: () => appDocsApi.bundle(path), staleTime: 5_000, retry: false, refetchInterval: (x) => (x.state.data?.seen.state === 'running' ? 5_000 : false) })

const Row = ({ ui, title, sub, onOpen }: { ui: string; title: ReactNode; sub?: ReactNode; onOpen?: () => void }) => {
  const body = <span className="now-text"><span className="ad-line-title">{title}</span>{sub && <span className="ad-line-sub">{sub}</span>}</span>
  return onOpen ? <li data-ui={ui}><button className="info-row" onClick={onOpen}>{body}<span className="muted info-row-meta">›</span></button></li> : <li className="info-row" data-ui={ui}>{body}</li>
}
const Rows = ({ children }: { children: ReactNode }) => <ul className="info-list ag-plain ad-lines">{children}</ul>
const joined = (...xs: (string | false | undefined)[]) => xs.filter(Boolean).join(' · ')

/** 다른 에이전트가 본 것. 본 뒤에만 승인할 수 있어, 보는 중이거나 실패했으면 그 까닭을 보인다. 보게 하는 단추는 하단 띠에 있다 */
function Seen({ b }: { b: AppDocBundle }) {
  const s = b.seen, chat = s.chat && <TextButton sm onClick={() => go({ page: 'agent', id: s.chat! })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>
  const who = t('이 글들을 쓰지 않은 에이전트가 봄', 'Checked by an agent that did not write these')
  if (s.state === 'running') return <p className="muted" role="status">{t('다른 에이전트가 빠진 조건과 어긋나는 명세, 지난 목표를 보는 중입니다. 다 보면 승인할 수 있습니다.', 'Another agent is looking for missing conditions, conflicting specs and past goals. You can approve when it is done.')} {chat}</p>
  if (s.state !== 'done') return <p className="muted">{s.state === 'failed' ? `${t('다 보지 못했습니다', 'The check did not finish')}: ${s.error ?? ''}` : t('이 글들을 아직 다른 에이전트가 보지 않았습니다.', 'No other agent has checked these yet.')} {chat}</p>
  const found = (ui: string, none: string, some: string, list: readonly string[]) => (list.length ? <Row ui={ui} title={<span className="ad-turn">{some} {list.length}</span>} sub={list.join(' · ')} /> : <Row ui={ui} title={none} />)
  return <><p className="ad-line-sub">{who} {chat}</p><Rows>
    {found('빠진 조건', t('빠진 조건 없음', 'No missing conditions'), t('빠진 조건', 'Missing conditions'), s.missing)}
    {found('어긋나는 명세', t('서로 어긋나는 명세 없음', 'No conflicting specs'), t('서로 어긋나는 명세', 'Conflicting specs'), s.conflict)}
    {s.similar.length ? s.similar.map((x, i) => <Row key={i} ui="지난 목표와 닮은 것" title={t('지난 목표와 닮은 것', 'Like a past goal')} sub={x.text} {...(x.path && { onOpen: () => go({ page: 'docs', view: 'doc', id: x.path! }) })} />)
      : <Row ui="지난 목표와 닮은 것" title={t('지난 목표와 닮은 것 없음', 'Nothing like a past goal')} />}
  </Rows></>
}

/** 의견을 적어 보낼 수 있는 main의 글 */
export const canSay = (model: DocsModel, path: string) => { const row = model.row(path), way = model.way(path, row?.spec); return model.editable && !!way && way.way !== 'read' && row?.trusted !== false }

/** 펼친 명세: 「승인할 내용」 여섯 칸. 물음은 그 자리에서 답한다 */
function Unfolded({ model, path }: { model: DocsModel; path: string }) {
  const file = useQuery({ queryKey: qk.appDocFile(path), queryFn: () => appDocsApi.file(path), staleTime: 30_000 }), spec = model.row(path)?.spec, opts = useMemo<RenderOptions>(() => ({ href: docLinks(model, path), image: () => undefined }), [model, path])
  const report = useMemo(() => (spec && !spec.design && file.data?.text ? specReport(withoutRepeats(docText(file.data.text).body)) : null), [spec, file.data])
  const box = useRef<HTMLDivElement>(null), can = canSay(model, path)
  if (file.isPending) return <p className="muted">{t('읽는 중…', 'Reading…')}</p>
  return <SayPath.Provider value={can ? path : null}><div className="ad-unfold" data-ui="펼친 명세" ref={box} {...(can && { 'data-say-root': path })}>
    {file.isError ? <p className="muted">{t('읽지 못했습니다', 'Could not read it')}: {file.error.message}</p> : report && spec && <SpecBrief report={report} spec={spec} opts={opts} answer={{ model, path, from: undefined }} />}
    <TextButton sm muted data-ui="명세 글 열기" href={href(model.routeOf(path))}>{t('자세한 내용까지 명세로 보기 ›', 'Open the spec with its details ›')}</TextButton>
    {can && <SayLayer path={path} root={box} />}
  </div></SayPath.Provider>
}

function SpecRow({ model, s }: { model: DocsModel; s: AppDocBundle['specs'][number] }) {
  const [on, set] = useState(false), risk = s.risk.length
  return <li className={`info-row${on ? ' is-open' : ''}`} data-ui="할 명세" data-ui-item={s.path}>
    <button className="ad-unfold-row" data-ui="명세 펼치기" aria-expanded={on} onClick={() => set(!on)}><span className="now-text"><span className="ad-line-title">{s.title}</span>
      <span className="ad-line-sub">{joined(t(`조각 ${s.units}개`, `${s.units} parts`), s.area.join(', '), !s.left && t('조각을 모두 합쳐 시작할 것 없음', 'All parts are merged, so nothing starts'), risk > 0 && t(`고위험 · 잠긴 파일 ${risk}개: 고치는 조각은 직접 합침`, `${risk} high-risk or locked files: you merge the parts that change them`))}</span></span>
      <span className="muted info-row-meta" aria-hidden>{on ? t('접기 ▴', 'Collapse ▴') : t('펼치기 ▾', 'Expand ▾')}</span></button>
    {on && <Unfolded model={model} path={s.path} />}</li>
}

/** 목표의 조건 아래에 오는 것: 할 명세, 명세가 하지 않을 것, 다른 에이전트가 본 것 */
export function GoalSpecs({ model, path, opts }: { model: DocsModel; path: string; opts: RenderOptions }) {
  const { data: b } = useBundle(path), [more, setMore] = useState(false)
  if (!b?.specs.length) return null
  // 목표가 하지 않을 것은 목표의 글에 이미 있다
  const not = b.not.filter((x) => x.from !== path)
  return <>
    <Sec ui="할 명세들" name={t('할 명세', 'Specs to build')} n={b.specs.length}><Rows>{b.specs.map((s) => <SpecRow key={s.path} model={model} s={s} />)}</Rows></Sec>
    {not.length > 0 && <Sec ui="하지 않을 것" name={t('명세가 하지 않을 것', 'What the specs will not do')} n={not.length} act={<Fold on={more} set={setMore} />}>{more && <Rows>{not.map((x, i) => <Row key={i} ui="하지 않을 것" title={<ObsidianMarkdown text={x.text} options={opts} />} sub={model.row(x.from)?.title ?? x.from} />)}</Rows>}</Sec>}
    {!b.why.length && <Sec ui="다른 에이전트가 본 것" name={t('다른 에이전트가 본 것', 'What another agent found')}><Seen b={b} /></Sec>}
  </>
}

/** 하단 띠에 보일 것. plain = 목표 하나만 승인하는 띠, null = 결정할 것이 없다 */
export function goalStep(b: AppDocBundle, o: { approvable: boolean; /** 이미 맡겨 하는 중인 명세들 */ running: readonly string[] | null }): 'plain' | 'why' | 'look' | 'looking' | 'start' | null {
  const doing = !!o.running && b.specs.filter((s) => s.left).every((s) => o.running!.includes(s.path))
  if (b.approved && doing) return null
  if (b.why.length) return o.approvable ? 'plain' : b.conditions.every((c) => c.by.length) && !b.specs.some((s) => s.left) ? null : 'why'
  return b.seen.state === 'done' ? 'start' : b.seen.state === 'running' ? 'looking' : 'look'
}

/** 목표의 하단 띠 (명세 177): 조건을 모두 채우는 명세가 있으면 한 번에 승인하고 시작한다. 할 수 없으면 까닭과 갈 곳을 보인다 */
export function GoalBar({ model, path, approvable, say, sayNote, before, plain, find }: { /** 적은 의견이 있을 때의 안내 */ sayNote: string | null; /** 승인하기 전에 묻는 것 */ before: (go: () => void) => void; model: DocsModel; path: string; approvable: boolean; /** 「의견」 */ say: ReactNode; /** 목표만 승인하는 단추 */ plain: ReactNode; /** 답할 물음이 있는 명세로 간다 */ find(path: string): void }) {
  const q = useBundle(path), { busy, run, write } = useSend(), client = useQueryClient(), b = q.data, [going, setGoing] = useState(false)
  // 글이 바뀌면 key가 바뀐다: 화면의 목표와 펼친 명세를 새로 읽어, 읽은 글과 승인하는 글이 어긋나지 않게 한다
  const seen = useRef<string>(undefined)
  useEffect(() => {
    if (b && seen.current && seen.current !== b.key) for (const p of [path, ...b.specs.map((x) => x.path)]) void client.invalidateQueries({ queryKey: qk.appDocFile(p) })
    seen.current = b?.key
  }, [b, client, path])
  const entrust = useQuery({ queryKey: qk.entrust, queryFn: entrustApi.get, retry: false }), listed = entrust.data?.list.map((x) => x.path) ?? []
  const simple = plain && <DecideBar title={t('이 목표를 승인할 차례입니다', 'Ready for your approval')} note={sayNote ?? (b?.why.length ? `${t('명세까지 한 번에 시작하지 못하는 까닭', 'Why the specs cannot start with it')}: ${b.why.join(' · ')}` : t('승인하면 이 목표를 향해 명세를 씁니다', 'Approving means agents write specs toward this goal'))}>{say}{plain}</DecideBar>
  if (!b) return q.isPending ? null : simple
  const step = goalStep(b, { approvable, running: entrust.data?.run ? listed : null }), todo = b.specs.filter((s) => s.left)
  if (!step) return null
  if (step === 'plain') return simple
  if (step === 'why') {
    const ask = b.specs.find((s) => { const x = model.row(s.path)?.spec; return !!x && specAsks(x).length > 0 })
    return <DecideBar title={t('아직 시작할 수 없습니다', 'It cannot start yet')} note={sayNote ?? b.why.join(' · ')}>{say}{ask && <Button data-ui="정할 것 보기" onClick={() => find(ask.path)}>{t('정할 것 보기 ↓', 'Show what to decide ↓')}</Button>}</DecideBar>
  }
  if (step === 'looking') return <DecideBar title={t('다른 에이전트가 보는 중입니다', 'Another agent is checking')} note={sayNote ?? t('다 보면 여기서 승인합니다', 'You approve here when it is done')}>{say}</DecideBar>
  if (step === 'look') return <DecideBar title={b.seen.state === 'failed' ? t('다른 에이전트가 다 보지 못했습니다', 'The check did not finish') : t('승인하기 전에 다른 에이전트가 봅니다', 'Another agent checks before you approve')} note={sayNote ?? t('빠진 조건과 서로 어긋나는 명세를 찾습니다', 'It looks for missing conditions and conflicting specs')}>{say}
    <Button primary data-ui="다른 에이전트에게 보이기" disabled={busy} onClick={() => void run(() => appDocsApi.check({ kind: 'bundle', path }))}>{b.seen.state === 'failed' ? t('다시 보게 하기', 'Check again') : t('보게 하기', 'Ask for a check')}</Button></DecideBar>
  const send = async () => {
    const r = await write({ op: 'bundle', path, key: b.key })
    // 승인은 되었고 시작만 못 했을 수 있다: 무엇이 되고 무엇이 안 됐는지 나누어 알린다
    if (r) try {
      // 화면을 연 뒤 목록이 바뀌었을 수 있어 지금의 목록에 더한다. 조각이 남지 않은 명세는 넣지 않는다
      const now = (await entrustApi.get()).list.map((x) => x.path), state = await entrustApi.set([...now, ...todo.filter((s) => !now.includes(s.path)).map((s) => s.path)])
      client.setQueryData(qk.entrust, state.run ? state : await entrustApi.act('start'))
      flash(t('승인하고 시작했습니다', 'Approved and started'), { label: t('개발 현황 보기', 'Open Development status'), run: () => go({ page: 'docs', view: STATUS_TAB }) })
    } catch (e) { flash(t(`승인했지만 시작하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`, `Approved, but it could not start: ${e instanceof Error ? e.message : String(e)}`), undefined, { error: true }) }
    void q.refetch()
  }
  const start = async () => { setGoing(true); try { await send() } finally { setGoing(false) } }
  const others = entrust.data?.run ? 0 : listed.filter((p) => !b.specs.some((s) => s.path === p)).length, found = b.seen.missing.length + b.seen.conflict.length
  return <DecideBar title={b.approved ? t(`누르면 명세 ${todo.length}개를 차례로 만듭니다`, `Starting builds ${todo.length} specs in turn`) : t(`승인하면 명세 ${todo.length}개를 차례로 만듭니다`, `Approving builds ${todo.length} specs in turn`)}
    note={entrust.isError ? <span className="ad-turn">{t('맡긴 명세를 읽지 못해 시작할 수 없습니다', 'It cannot start, because the entrusted specs could not be read')}: {entrust.error.message}</span>
      : sayNote ?? joined(found > 0 ? t(`다른 에이전트가 찾은 것 ${found}개가 있습니다`, `Another agent found ${found} things`) : t(`조건 ${b.conditions.length}개를 모두 채우는 명세가 있습니다`, `Specs fill all ${b.conditions.length} conditions`), others > 0 && t(`맡긴 명세에 이미 넣어 둔 것 ${others}개도 함께 시작합니다`, `${others} specs already in the entrusted list start too`))}>{say}
    <Button primary data-ui="승인하고 시작" disabled={busy || going || !entrust.isSuccess} onClick={() => before(() => void start())}>{b.approved ? t('시작', 'Start') : t('승인하고 시작', 'Approve and start')}</Button></DecideBar>
}
