import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { entrustApi, type EntrustReport, type EntrustRow, type EntrustRun, type EntrustState } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { Icon } from '../icons'
import { Button, IconButton, TextButton } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { Select } from '../parts/Select'
import { SetRow } from '../parts/SetRow'
import { moveId } from '../projectProfile'
import { qk } from '../queries'
import { go, href } from '../router'
import { Sec } from './docParts'
import { STATUS_TAB, type DocsModel, type SpecRow } from './model'
import { atTime } from './docTime'

/** 맡긴 명세 (명세 137 PR 2): 명세 머리의 「끝까지 맡기기」와, 개발 현황의 목록 · 시작 · 모두 멈추기 · 지금까지와 끝난 뒤의 보고. 조각을 고르고 여는 것은 서버다 (entrust.ts) */
function useEntrust(on: boolean) {
  const client = useQueryClient()
  const q = useQuery({ queryKey: qk.entrust, queryFn: entrustApi.get, enabled: on, staleTime: 30_000, refetchInterval: 60_000, retry: false })
  const run = useMutation({
    mutationFn: (x: { list: string[] } | { act: 'start' | 'stop' | 'read'; until?: string }) => ('list' in x ? entrustApi.set(x.list) : entrustApi.act(x.act, x.until)),
    onSuccess: (v: EntrustState, x) => { client.setQueryData(qk.entrust, v); if ('act' in x && x.act !== 'start') void client.invalidateQueries({ queryKey: qk.appDocs }) },
    onError: (e: Error) => flash(e.message, undefined, { error: true }),
  })
  return { v: q.data, error: q.error, busy: run.isPending, run: run.mutateAsync }
}

/** 명세 머리의 단추: 「맡긴 명세」의 맨 끝에 넣는다. 맡길 조각이 없으면 누르지 못하고 이유를 보인다 */
export function EntrustButton({ model, row }: { model: DocsModel; row: SpecRow | undefined }) {
  const s = row?.spec, can = model.editable && !!row && row.sources.length === 0 && s?.kind === 'spec' && s.approved && !s.design && !s.archived && row.state !== '확인 기다림' && row.state !== '완료'
  const { v, busy, run } = useEntrust(can)
  if (!can || !v) return null
  if (v.list.some((x) => x.path === row.path)) return <TextButton sm data-ui="맡긴 명세로 가기" href={href({ page: 'docs', view: STATUS_TAB })}>{t('맡긴 명세에 있음 ›', 'In entrusted specs ›')}</TextButton>
  const units = model.course(row.path)?.units ?? []
  const no = s.changedSections.length ? t('승인한 뒤 바뀌어 다시 승인을 기다립니다', 'It changed after approval and waits for approval again')
    : !units.some((u) => u.units.length) ? t('명세에 조각이 적혀 있지 않습니다 (「- PR 1: 이름」)', 'The spec lists no parts ("- PR 1: name")')
      : units.every((u) => u.state === 'merged') ? t('남은 조각이 없습니다', 'No parts are left') : undefined
  const add = () => void run({ list: [...v.list.map((x) => x.path), row.path] }).then(() => flash(t('맡긴 명세에 넣었습니다', 'Added to entrusted specs')), () => undefined)
  return <Button sm data-ui="끝까지 맡기기" disabled={busy || !!no} onClick={add} title={no ?? t('개발 현황의 「맡긴 명세」에 넣습니다. 거기서 시작하면 앞 조각이 합쳐진 뒤 다음 조각을 맡습니다', 'Adds it to "Entrusted specs" in the development status. When you start it there, each part begins after the one before it is merged')}>{t('끝까지 맡기기', 'Entrust to the end')}</Button>
}

const Line = ({ title, sub, end, onOpen }: { title: ReactNode; sub?: ReactNode; end?: ReactNode; onOpen?: () => void }) => {
  const body = <span className="now-text"><span className="ad-line-title">{title}</span>{sub && <span className="ad-line-sub">{sub}</span>}</span>
  return onOpen ? <li><button className="info-row" onClick={onOpen}>{body}<span className="muted info-row-meta">{end} ›</span></button></li> : <li className="info-row">{body}{end && <span className="info-row-meta">{end}</span>}</li>
}
const nameOf = (u: { unit: string; name: string | null }) => [u.unit, u.name].filter(Boolean).join(' · ')
const STATE = { ready: t('맡길 수 있음', 'Ready'), wait: t('기다림', 'Waiting'), stop: t('사용자 차례', 'Your turn'), done: t('남은 조각 없음', 'No parts left') }

/** 명세 한 줄의 둘째 줄: 남은 조각의 수, 다음 조각이나 맡기지 못하는 이유, 겹치는 파일, 고위험 파일 */
export const rowNote = (r: EntrustRow): string => [
  r.state === 'done' ? STATE.done : t(`남은 조각 ${r.left}개`, `${r.left} parts left`),
  r.next ? t(`다음 ${nameOf(r.next)}`, `next ${nameOf(r.next)}`) : r.why,
  r.risk.length > 0 && t(`고위험 파일 ${r.risk.length}개: 고치는 조각은 직접 합침`, `${r.risk.length} high-risk files: you merge the parts that change them`),
  ...r.overlaps.map((o) => t(`「${o.title}」와 겹침: ${o.files.join(', ')}`, `Overlaps with "${o.title}": ${o.files.join(', ')}`)),
  r.loose.length > 0 && t(`조각을 적지 않은 PR ${r.loose.map((n) => `#${n}`).join(' · ')}: 남은 수가 틀릴 수 있음`, `Pull requests with no part named ${r.loose.map((n) => `#${n}`).join(' · ')}: the count may be wrong`),
].filter(Boolean).join(' · ')

export function EntrustSec({ model }: { model: DocsModel }) {
  const { v, error, busy, run } = useEntrust(model.editable), [end, setEnd] = useState<string | null>(null)
  if (!model.editable || (!v && !error)) return null
  if (!v) return <Sec ui="맡긴 명세" name={t('맡긴 명세', 'Entrusted specs')}><p className="h-sub">{t('맡긴 명세를 읽지 못했습니다', 'Could not read the entrusted specs')}: {error?.message}</p></Sec>
  const ids = v.list.map((r) => r.path), save = (list: string[]) => void run({ list }).catch(() => undefined), act = (x: 'start' | 'stop' | 'read', until?: string) => void run({ act: x, ...(until && { until }) }).catch(() => undefined)
  const move = (id: string, by: number) => { const to = ids[ids.indexOf(id) + by]; if (to) save(moveId(ids, id, to)) }
  return <>
    <Sec ui="맡긴 명세" name={t('맡긴 명세', 'Entrusted specs')} n={v.list.length} act={v.run
      ? <Button sm danger data-ui="모두 멈추기" disabled={busy} onClick={() => act('stop')}>{t('모두 멈추기', 'Stop everything')}</Button>
      : v.list.length > 0 && <Button sm primary data-ui="맡긴 명세 시작" disabled={busy || end === '' || !v.list.some((r) => r.state === 'ready' || r.state === 'wait')} onClick={() => act('start', end ? new Date(end).toISOString() : undefined)}>{t('시작', 'Start')}</Button>}>
      <p className="h-sub">{v.run ? <Now run={v.run} /> : [
        t('한 번에 조각 하나를 맡아 합칠 때까지 합니다. 다음은 위에서부터 보아 「맡길 수 있음」인 첫 명세의 조각입니다: 앞 명세가 기다리거나 사용자 차례면 그다음 명세로 갑니다. 시작한 뒤에 더해진 조각은 열지 않습니다.', 'One part is done at a time until it is merged. Next comes a part of the first spec from the top that is "Ready": when a spec above waits or needs you, the one after it is used. Parts added after the start are not opened.'),
        end === null ? t('고른 것을 모두 마치면 끝납니다. 막힌 조각은 남기고 나머지를 합니다. 직접 합치거나 답할 것만 남으면 멈춰 기다렸다가 이어 갑니다.', 'It ends when everything chosen is finished. A stuck part is left and the rest is done. When only your merge or answer is missing, it waits and then goes on.')
          : t('적은 시각이 지나면 새 조각을 열지 않고, 하던 조각은 마칩니다. 그 전에 모두 마치면 먼저 끝납니다.', 'After the time you enter, no new part is opened and the current one is finished. It ends earlier when everything is finished.'),
        t('고위험 조각은 검토까지 하고 합치기는 직접 합니다.', 'High-risk parts are reviewed, and you merge them.')].filter(Boolean).join(' ')}</p>
      {!v.run && v.list.length > 0 && <div className="set-rows"><SetRow ui="끝나는 때" name={t('끝나는 때', 'When to end')}>
        <Select className="set-select" aria-label={t('끝나는 때', 'When to end')} value={end === null ? 'all' : 'time'} onChange={(e) => setEnd(e.target.value === 'time' ? '' : null)}>
          <option value="all">{t('모두 마치면 끝', 'End when all is done')}</option>
          <option value="time">{t('시각까지', 'Until a time')}</option>
        </Select>
        {end !== null && <input type="datetime-local" className="set-select" data-ui="끝나는 시각" aria-label={t('끝나는 시각', 'End time')} value={end} onChange={(e) => setEnd(e.target.value)} />}
      </SetRow></div>}
      {v.list.length ? <ul className="info-list ad-lines">{v.list.map((r, i) => <li key={r.path} className="info-row" data-ui="맡긴 명세 줄" data-ui-item={r.path}>
        <span className="now-text"><TextButton inherit className="ad-line-title" href={href(model.routeOf(r.path))}>{i + 1}. {r.title}</TextButton><span className="ad-line-sub">{rowNote(r)}</span>{r.open.length > 0 && <span className="ad-line-sub" data-ui="이번에 열릴 조각">{t('이번에 열릴 조각', 'Parts to be opened')}: {r.open.map(nameOf).join(', ')}</span>}</span>
        <span className="muted info-row-meta">{r.turn === 'answer' ? STATE.stop : STATE[r.state]}</span>
        <IconButton sm disabled={busy || i === 0} data-tip={t('위로', 'Move up')} aria-label={t(`${r.title} 위로`, `Move ${r.title} up`)} onClick={() => move(r.path, -1)}>{Icon.up}</IconButton>
        <IconButton sm disabled={busy || i === ids.length - 1} data-tip={t('아래로', 'Move down')} aria-label={t(`${r.title} 아래로`, `Move ${r.title} down`)} onClick={() => move(r.path, 1)}>{Icon.down}</IconButton>
        <IconButton sm disabled={busy} data-tip={t('제거', 'Remove')} aria-label={t(`${r.title} 제거`, `Remove ${r.title}`)} onClick={() => save(ids.filter((x) => x !== r.path))}>{Icon.x}</IconButton>
      </li>)}</ul> : <Empty>{t('승인한 명세의 「끝까지 맡기기」로 넣습니다', 'Add an approved spec with "Entrust to the end"')}</Empty>}
    </Sec>
    {v.run && SOME.some((k) => v.run![k].length > 0) && <Report model={model} r={v.run} />}
    {v.report && (!v.run || !v.report.read) && <Report model={model} r={v.report} busy={busy} onRead={() => act('read')} />}
  </>
}

const Now = ({ run }: { run: NonNullable<EntrustState['run']> }) => <span data-ui="맡긴 명세 지금">
  {run.now ? <>{t('하는 중', 'Working on')}: <TextButton href={href({ page: 'agent', id: run.now.chat })}>{nameOf(run.now)} ›</TextButton></> : t('다음 조각을 고르는 중', 'Choosing the next part')}
  {run.hold && ` · ${t('멈춤', 'On hold')}: ${run.hold}`}
  {` · ${t(`합친 조각 ${run.merged.length}개 · 남긴 조각 ${run.left.length}개`, `${run.merged.length} merged · ${run.left.length} left`)}`}
  {` · ${run.until ? t(`${atTime(run.until)}까지 새 조각을 엶`, `opens new parts until ${atTime(run.until)}`) : t('모두 마치면 끝', 'ends when all is done')}`}
</span>

const SOME = ['merged', 'left', 'judged', 'pauses'] as const
/** 보고 한 장. 도는 중이면(to가 없음) 지금까지의 것 */
function Report({ model, r, busy = false, onRead }: { model: DocsModel; r: EntrustRun & Partial<EntrustReport>; busy?: boolean; onRead?(): void }) {
  const spec = (path: string) => model.row(path)?.title ?? path, chat = (id: string | null) => (id ? { onOpen: () => go({ page: 'agent', id }) } : {})
  const pr = (n: number | null) => (n === null ? '' : `#${n}`)
  const part = (name: string, rows: ReactNode[]) => rows.length > 0 && <div className="ad-group"><h3 className="side-label">{name} {rows.length}</h3><ul className="info-list ad-lines">{rows}</ul></div>
  return <Sec ui="맡긴 명세의 보고" name={t('맡긴 명세의 보고', 'Report on entrusted specs')} act={r.to && !r.read && <Button sm data-ui="보고를 읽음" disabled={busy} onClick={onRead}>{t('읽음', 'Mark as read')}</Button>}>
    <p className="h-sub">{r.to ? `${atTime(r.from)} – ${atTime(r.to)} · ${r.why}` : t(`${atTime(r.from)}부터 지금까지`, `From ${atTime(r.from)} until now`)}</p>
    {part(t('합친 조각', 'Merged parts'), r.merged.map((x) => <Line key={`${x.spec}${x.unit}`} title={`${spec(x.spec)} · ${nameOf(x)}`} end={pr(x.pr)} {...chat(x.chat)} sub={x.sha && t(`커밋 ${x.sha.slice(0, 8)}`, `Commit ${x.sha.slice(0, 8)}`)} />))}
    {r.merged.length > 0 && <p className="h-sub">{t('되돌리려면 GitHub에서 그 PR의 「Revert」를 눌러 되돌리는 PR을 만들고 합칩니다.', 'To undo one, press "Revert" on its pull request on GitHub and merge the new pull request.')}</p>}
    {part(t('남긴 조각', 'Parts left'), r.left.map((x) => <Line key={`${x.spec}${x.unit}`} title={`${spec(x.spec)} · ${nameOf(x)}`} end={pr(x.pr)} {...chat(x.chat)} sub={`${LEFT[x.kind]} · ${x.why}`} />))}
    {part(t('에이전트가 정한 것', 'Decided by agents'), r.judged.map((x) => <Line key={`${x.spec}${x.id}`} title={x.text} sub={`${spec(x.spec)} · ${x.decided ?? t('적히지 않음', 'Not written')}`} onOpen={() => go(model.routeOf(x.spec))} />))}
    {part(t('멈춘 때', 'Pauses'), pauses(r).map((x) => <Line key={x.key} title={x.when} sub={x.why} />))}
    {part(t('쓴 한도', 'Usage'), r.usage.map((x) => <Line key={x.id} title={x.name} end={`${x.from}% → ${x.to}%`} />))}
    {!r.merged.length && !r.left.length && <Empty>{t('맡은 조각이 없습니다', 'No part was taken')}</Empty>}
  </Sec>
}
const LEFT = { merge: t('합치기만 남음', 'Only merging is left'), stuck: t('막힘', 'Stuck'), user: t('멈춤', 'Stopped') }
const pauses = (r: Pick<EntrustRun, 'pauses'>) => r.pauses.map((p) => ({ key: p.from, when: `${atTime(p.from)} – ${p.to ? atTime(p.to) : ''}`, why: p.why }))
