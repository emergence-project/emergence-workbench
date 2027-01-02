// 폰의 답할 것과 확인할 것 (2027-01-02 사용자 승인 시안 phone-home-turns): 홈에는 최근 것 몇 줄만, 나머지는 「내 차례」 한 페이지에.
// 줄을 누르면 그 자리나 시트에서 답한다. 맥 폭의 #/turns와 관리 › 피드백은 카드 목록(PhoneTurns.tsx)이다
import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, tasksApi } from '../api'
import { relativeTime } from '../format'
import { eulReul, t } from '../i18n'
import { placeNameOf } from '../NoticeBell'
import { Banner } from '../parts/Banner'
import { Button } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { Segmented } from '../parts/Segmented'
import { Select } from '../parts/Select'
import { usePhone } from '../phoneLayout'
import { qk } from '../queries'
import { go, href, type Route } from '../router'
import { ApproveConfirmAll } from '../TurnGroup'
import { sendJudgment } from '../WorkTasks'
import { HomeTurnLine } from './HomeTurn'
import { PhoneLine } from './lines'
import { PhoneTurns, TurnSheet } from './PhoneTurns'
import { goTurn } from './TurnFold'
import { asksFirst, emptyTurns, failedIn, homeTurns, isConfirm, judgedInDoc, researchTurns, stoppedChats, turnPlace, turnPlaces, turnSum, turnTime, useTurns, type TurnItem } from './turns'

type Turns = Extract<Route, { page: 'turns' }>
type TaskTurn = Extract<TurnItem, { kind: 'task' }>

/** #/turns: 폰은 두 보기의 페이지, 맥 폭은 카드 목록 */
export function TurnsScreen({ route, onSaved }: { route: Turns; onSaved(m: string): void }) {
  return usePhone() ? <PhoneTurnPage route={route} onSaved={onSaved} /> : <PhoneTurns place={route.place} onSaved={onSaved} />
}

/** 연구의 차례와, 누른 줄의 시트 */
function useTurnList(onSaved: (m: string) => void) {
  const { items: all, loading, failed: unread } = useTurns(), items = researchTurns(all), failed = failedIn(unread, 'research')
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const [open, setOpen] = useState<string | null>(null)
  const x = open ? items.find((i) => i.key === open) : undefined
  return {
    items, loading, projects,
    // 대화와 수로만 아는 것(수정 검토 · 흐름)은 시트가 없어 그 화면으로 간다. 형식 2 작업은 작업 문서에서 판정한다
    show: (i: TurnItem) => (i.kind === 'notice' || i.kind === 'edits' || i.kind === 'flow' || judgedInDoc(i) ? goTurn(i) : setOpen(i.key)),
    sheet: x && <TurnSheet x={x} onClose={() => setOpen(null)} onSaved={onSaved} />,
    alert: failed.length > 0 && <Banner danger>{t(`${failed.join(' · ')}${eulReul(failed[failed.length - 1]!)} 읽지 못해 그 차례가 빠져 있습니다. 잠시 뒤 다시 열어 보세요.`, `Could not read ${failed.join(', ')}, so those turns are missing. Open this again in a moment.`)}</Banner>,
  }
}

/** 홈의 「최근 답할 것」: 줄 max개와 「모두 보기」. above는 바로 위 「허락을 기다림」에 이미 있는 대화 (수는 그대로 센다) */
export function HomeTurns({ max, above, onSaved }: { max: number; above: readonly string[]; onSaved(m: string): void }) {
  const { items, loading, projects, show, sheet, alert } = useTurnList(onSaved)
  const { shown, old } = homeTurns(items), lines = [...shown, ...old].filter((x) => x.kind !== 'notice' || !x.notice.chat || !above.includes(x.notice.chat)).slice(0, max)
  const count = turnSum(items), confirm = items.filter(isConfirm).length
  return (
    <section className="ph-lines" data-ui="홈의 답할 것">
      <div className="ph-lines-head"><h2>{t('최근 답할 것', 'Recent to answer')}</h2></div>
      {alert}
      {items.length > 0 ? <div className="ph-lines-box">
        {lines.map((x) => <HomeTurnLine key={x.key} ui="홈의 답할 것 줄" x={x} projects={projects} onOpen={() => show(x)} />)}
        <PhoneLine ui="답할 것 모두" title={t('모두 보기', 'See all')} pale onClick={() => go({ page: 'turns', ...(!count && { confirm: true }) })}
          end={[count > 0 && t(`답할 것 ${count}`, `${count} to answer`), confirm > 0 && t(`확인할 것 ${confirm}`, `${confirm} to confirm`)].filter(Boolean).join(' · ')} />
      </div> : <p className="ph-none">{loading ? t('불러오는 중…', 'Loading…') : t('지금 답할 것이 없습니다', 'Nothing to answer right now')}</p>}
      {sheet}
    </section>
  )
}

/** 한 페이지의 두 보기. 보기 · 곳 · 펼친 것은 주소에 두되 이력을 늘리지 않는다: 뒤로는 온 화면으로 간다 */
function PhoneTurnPage({ route, onSaved }: { route: Turns; onSaved(m: string): void }) {
  const { items: all, loading, projects, show, sheet, alert } = useTurnList(onSaved), client = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const set = (r: Partial<Turns>) => location.replace(href({ page: 'turns', ...(route.place && { place: route.place }), ...(route.old && { old: true }), ...(route.confirm && { confirm: true }), ...r }))
  const places = turnPlaces(all), place = places.some((p) => p.id === route.place) ? route.place : undefined
  const items = place ? all.filter((x) => turnPlace(x) === place) : all
  const confirm = items.filter((x): x is TaskTurn => x.kind === 'task' && isConfirm(x)), count = turnSum(items), view = route.confirm ? 'confirm' : 'answer'
  const { shown, old } = homeTurns(items), stopped = asksFirst(stoppedChats(shown)), week = shown.filter((x) => !stopped.includes(x))
  const reload = (rid: string) => client.invalidateQueries({ queryKey: qk.tasks(rid) })
  const approve = (x: TaskTurn) => { setBusy(x.key); void sendJudgment(x.rid, x.task, 'approve', {}, onSaved, () => reload(x.rid)).finally(() => setBusy(null)) }
  const approveAll = async () => {
    let failed = 0
    for (const x of confirm) { try { await tasksApi(x.rid).judge(x.task.id, { verdict: 'approve', baseHash: x.task.hash }) } catch { failed++ } }
    await Promise.all([...new Set(confirm.map((x) => x.rid))].map(reload))
    onSaved(failed ? t(`${failed}개는 승인하지 못했습니다. 남은 줄을 눌러 확인하세요`, `Could not approve ${failed}. Open the rows that are left`) : t('모두 승인했습니다', 'Approved all'))
  }
  const tab = (v: 'answer' | 'confirm', name: string, n: number) => (
    <button role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => set({ confirm: v === 'confirm' ? true : undefined })}>{n ? `${name} ${n}` : name}</button>
  )
  const lines = (xs: TurnItem[]) => <div className="ph-lines-box">{xs.map((x) => <HomeTurnLine key={x.key} ui="내 차례 줄" x={x} projects={projects} onOpen={() => show(x)} />)}</div>
  const group = (name: string, xs: TurnItem[], fold?: { open: boolean; flip(): void }): ReactNode => xs.length > 0 && (
    <section className="ph-lines" data-ui="내 차례 묶음" data-ui-item={name}>
      <div className="ph-lines-head"><h2>{name} {turnSum(xs)}</h2>{fold && <button type="button" className="ph-all" data-ui="오래된 답할 것 펼치기" aria-expanded={fold.open} onClick={fold.flip}>{fold.open ? t('접기', 'Fold') : t('펼치기', 'Show')}</button>}</div>
      {(!fold || fold.open) && lines(xs)}
    </section>
  )
  const empty = view === 'confirm' ? !confirm.length : !count
  return (
    <main className="stage full ph-turns ph-turn-page" data-ui="내 차례">
      <div className="ph-lines">
        <Segmented className="ph-seg" role="tablist" aria-label={t('보기', 'View')} data-ui="내 차례 보기">
          {tab('answer', t('답할 것', 'To answer'), count)}{tab('confirm', t('확인할 것', 'To confirm'), confirm.length)}
        </Segmented>
        {(places.length > 1 || (view === 'confirm' && confirm.length > 1)) && <div className="ph-turn-pick">
          {places.length > 1 && <Select data-ui="내 차례 곳 고르기" aria-label={t('내 차례를 볼 곳', 'Where to show your turn from')} value={place ?? ''} onChange={(e) => set({ place: e.target.value || undefined })}>
            <option value="">{t('모든 프로젝트', 'All projects')}</option>
            {places.map((p) => <option key={p.id} value={p.id}>{placeNameOf(p.id, projects)}</option>)}
          </Select>}
          {view === 'confirm' && confirm.length > 1 && <ApproveConfirmAll label={t('모두 승인', 'Approve all')} count={confirm.length} onApprove={approveAll} />}
        </div>}
      </div>
      {alert}
      {empty ? <Empty className="ph-empty">{loading ? t('불러오는 중…', 'Loading…') : view === 'confirm' ? t('지금 확인할 것이 없습니다. 완료 조건을 통과해 승인만 남은 작업이 여기에 보입니다.', 'Nothing to confirm right now. Tasks that passed their done conditions and only need your approval show up here.') : emptyTurns('research')}</Empty>
        : view === 'confirm' ? <section className="ph-lines" data-ui="내 차례 묶음">
          <div className="ph-lines-head"><h2>{t('완료 조건을 통과한 작업', 'Tasks that passed their done conditions')}</h2></div>
          <div className="ph-lines-box">{confirm.map((x) => {
            const at = turnTime(x)
            return <div key={x.key} className="ph-tab-row">
              <PhoneLine plain ui="확인할 것 줄" item={x.key} title={x.task.title} sub={[x.project, at !== undefined && relativeTime(at)].filter(Boolean).join(' · ')} onClick={() => show(x)} />
              <Button data-ui="승인" aria-label={t(`${x.task.title} 승인`, `Approve ${x.task.title}`)} disabled={busy !== null} onClick={() => approve(x)}>{t('승인', 'Approve')}</Button>
            </div>
          })}</div>
        </section> : <>
          {group(t('나를 기다리며 멈춘 대화', 'Conversations waiting for you'), stopped)}
          {group(t('이번 주', 'This week'), week)}
          {group(t('일주일 넘은 것', 'Over a week old'), old, { open: !!route.old, flip: () => set({ old: route.old ? undefined : true }) })}
        </>}
      {sheet}
    </main>
  )
}
