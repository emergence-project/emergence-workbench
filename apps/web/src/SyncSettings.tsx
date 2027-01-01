import { RESTART_EVERY, SYNC_LIMITS, SYNC_PRESETS, syncEveryLabel, type RestartEvery, type SyncChoice, type SyncKind } from '@rw/core'
import type { SyncSettingsBody, SyncSettingsView } from '@rw/core/contract/settings'
import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { t } from './i18n'
import { useAdmin } from './admin'
import { MoreMenu } from './parts/MoreMenu'
import { Switch, SetRow } from './parts/SetRow'
import { Select } from './parts/Select'

const ROWS: { kind: SyncKind; ui: string; name: (admin: boolean) => string; desc: (admin: boolean) => string; warn(c: SyncChoice): string | null }[] = [
  {
    kind: 'publish', ui: '기록 올리기 주기',
    name: (admin) => admin ? t('기록 · 피드백 올리기', 'Push records and feedback') : t('기록 올리기', 'Push records'),
    // 설명은 한 줄 (11/29 결정 안 A). 수동일 때 · 「지금 올리기」 · 피드백이 관리자에게 가는 길은 소개 › 설정 › 동기화에
    desc: (admin) => admin
      ? t('기록 · 피드백을 쓰고 고른 시간 뒤에 GitHub에 올립니다.', 'Pushes records and feedback to GitHub after the chosen time.')
      : t('기록을 쓰고 고른 시간 뒤에 GitHub에 올립니다.', 'Pushes records to GitHub after the chosen time.'),
    warn: (c) => (c.mode === 'manual' || c.every > 300 ? t('클라우드 에이전트가 기록을 늦게 봅니다.', 'Cloud agents see your records later.') : null),
  },
  {
    kind: 'pull', ui: '받기 주기',
    name: () => t('연구 저장소 · 라이브러리 받기', 'Pull research repositories and the library'),
    desc: () => t('GitHub의 변경을 고른 간격마다 받습니다.', 'Pulls changes from GitHub at the chosen interval.'),
    warn: (c) => (c.mode === 'manual' ? t('이 컴퓨터와 GitHub가 갈라지면 받을 때 합쳐야 할 수 있습니다.', 'If this computer and GitHub diverge, you may need to merge when pulling.') : null),
  },
  {
    kind: 'update', ui: '업데이트 주기',
    name: () => t('앱 업데이트 확인', 'Check for app updates'),
    // 언제 바꾸는지는 아래 줄(RestartRow)이 말한다. 끄면 알림만 (12/2 공개 배포 결정): 새 버전이 있으면 레일의 새 버전 버튼으로 알리고, 받기는 그 버튼을 누를 때. 새 설치는 처음에 꺼져 있다
    desc: () => t('자동이면 새 버전을 받아 둡니다. 끄면 알리기만 합니다.', 'When on, new versions are downloaded. When off, you are only notified.'),
    warn: () => null,
  },
]

/** 직접 적을 때의 단위: 올리기는 초부터, 받기 · 업데이트는 분부터 */
const UNITS: Record<SyncKind, { sec: number; label: () => string }[]> = {
  publish: [{ sec: 1, label: () => t('초', 's') }, { sec: 60, label: () => t('분', 'min') }, { sec: 3600, label: () => t('시간', 'h') }],
  pull: [{ sec: 60, label: () => t('분', 'min') }, { sec: 3600, label: () => t('시간', 'h') }],
  update: [{ sec: 60, label: () => t('분', 'min') }, { sec: 3600, label: () => t('시간', 'h') }],
}

/** 지금 값을 읽고 바꾼다. 동기화 쪽과 앱 기본정보의 업데이트 카드가 함께 쓴다 */
function useSyncSettings() {
  const [s, setS] = useState<SyncSettingsView | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { api.syncSettings().then(setS).catch((e: Error) => setErr(e.message)) }, [])
  // 빠르게 여러 번 바꿀 때 늦게 온 앞 응답이 뒤 값을 덮지 않게 마지막 요청의 응답만 쓴다
  const seq = useRef(0)
  const save = (patch: SyncSettingsBody) => {
    setErr(null)
    const n = ++seq.current
    api.saveSyncSettings(patch).then((v) => { if (n === seq.current) setS(v) }).catch((e: Error) => setErr(e.message))
  }
  return { s, err, save }
}

type Save = (patch: SyncSettingsBody) => void

/**
 * 설정 › 동기화 (10/19 결정 "동기화 주기", 시안 10/18 6절): 칸마다 자동 스위치(끄면 수동, 11/29), 자동이면 알약에서 간격 셋이나 직접 정하기를 고른다.
 * 바꾸면 앱을 다시 켜지 않아도 바로 적용된다(서버 syncTiming.ts). 앱 업데이트의 줄은 앱 기본정보에 있다 (UpdateSettings, 1/1 결정)
 */
export function SyncSettings() {
  const admin = useAdmin()
  const { s, err, save } = useSyncSettings()
  if (!s) return <p className="muted">{err ?? t('설정을 읽는 중…', 'Reading settings…')}</p>
  return (
    <div className="set-rows" data-ui="동기화">
      {err && <div className="error-text">{err}</div>}
      {ROWS.filter((row) => row.kind !== 'update').map((row) => <KindRow key={row.kind} row={row} s={s} admin={admin} onSave={save} />)}
    </div>
  )
}

/** 설정 › 앱 기본정보 › 업데이트 카드의 설정 줄 (명세 162, 1/1 시안 A 승인): 새 버전 확인 · 일하는 중에 바꾸는 간격 · 업데이트 중 작업 유지 */
export function UpdateSettings({ card = false }: { /** 업데이트 카드가 없는 앱(설치판 · 예제 모드): 줄만 든 카드를 따로 만든다 */ card?: boolean }) {
  const admin = useAdmin()
  const { s, err, save } = useSyncSettings()
  if (!s && !err) return null
  const rows = <>
    {err && <div className="error-text">{err}</div>}
    {s && <UpdateRows s={s} admin={admin} onSave={save} />}
  </>
  return card ? <div className="set-rows" data-ui="앱 업데이트">{rows}</div> : rows
}

export function UpdateRows({ s, admin, onSave }: { s: SyncSettingsView; admin: boolean; onSave: Save }) {
  const row = ROWS.find((r) => r.kind === 'update')!
  return <>
    {/* 앱 사본이 아닌 설치판에서는 앱 업데이트 줄을 감춘다(릴리스로 받는다). 관리자 앱은 예제 모드에서도 보인다 (admin.ts) */}
    {(admin || s.available.update) && <>
      <KindRow row={row} s={s} admin={admin} onSave={onSave} />
      <RestartRow every={s.restart} disabled={!s.available.update || s.update.mode !== 'auto'} onSave={(restart) => onSave({ restart })} />
    </>}
    <KeeperRow keeper={s.keeper} onSave={(keeper) => onSave({ keeper })} />
  </>
}

function KindRow({ row, s, admin, onSave }: { row: (typeof ROWS)[number]; s: SyncSettingsView; admin: boolean; onSave: Save }) {
  const c = s[row.kind], on = s.available[row.kind], warn = on ? row.warn(c) : null
  return <SetRow ui={row.ui} name={row.name(admin)} desc={row.desc(admin)}
    note={<>{!on && <div className="set-desc muted">{t('이 앱에서는 하지 않습니다(개발용 예제 모드이거나 앱 사본이 아님).', 'This app does not do this (sample mode, or not an app checkout).')}</div>}
      {warn && <div className="sync-warn">{warn}</div>}</>}>
    <SyncPick kind={row.kind} name={row.name(admin)} c={c} disabled={!on} onSave={(p) => onSave({ [row.kind]: p })} />
  </SetRow>
}

/** 쓸 수 없는 까닭 (agentKeeper.ts keeperNo) */
const KEEPER_NO: Record<NonNullable<SyncSettingsView['keeper']['no']>, () => string> = {
  windows: () => t('윈도우에서는 쓸 수 없습니다.', 'Not available on Windows.'),
  sample: () => t('개발용 예제 모드에서는 쓸 수 없습니다.', 'Not available in sample mode for development.'),
  dev: () => t('서비스로 도는 앱에서만 쓸 수 있습니다.', 'Available only when the app runs as a service.'),
  path: () => t('설정 폴더의 경로가 너무 길어 쓸 수 없습니다.', 'Not available: the path of the settings folder is too long.'),
}

/** 에이전트 백그라운드 실행기의 스위치 (명세 162). 손으로 업데이트해도 앱은 다시 켜지므로 자동 업데이트를 꺼도 고를 수 있다 */
function KeeperRow({ keeper, onSave }: { keeper: SyncSettingsView['keeper']; onSave(on: boolean): void }) {
  const name = t('업데이트 중 작업 유지', 'Keep agents working through updates')
  return <SetRow ui="업데이트 중 작업 유지" name={name} desc={t('앱을 업데이트하거나 다시 시작해도 에이전트가 하던 일을 계속합니다. 켜면 그 뒤에 여는 대화부터, 끄면 하던 차례를 마친 뒤부터 적용됩니다.', 'Agents carry on with what they were doing when you update or restart the app. Turning on applies to conversations opened afterwards. Turning off applies after the current turn.')}
    note={keeper.no && <div className="set-desc muted">{KEEPER_NO[keeper.no]()}</div>}>
    <Switch on={keeper.on} label={name} disabled={!!keeper.no} ui="업데이트 중 작업 유지 스위치" onChange={onSave} />
  </SetRow>
}

const eachText = (sec: number) => t(`${syncEveryLabel(sec)}마다`, `Every ${syncEveryLabel(sec, false)}`)
const everyText = (x: RestartEvery) => x === 0 ? t('준비되면 바로', 'As soon as ready') : x === 'idle' ? t('쉴 때만', 'Only when idle') : eachText(x)

/** 일하는 중에 새 버전으로 바꾸는 간격 (12/30, 명세 162). 새 버전을 받지 않으면(앱 업데이트 확인을 끔) 고를 수 없다 */
function RestartRow({ every, disabled, onSave }: { every: RestartEvery; disabled: boolean; onSave(x: RestartEvery): void }) {
  const name = t('일하는 중에 새 버전으로 바꾸기', 'Switch to a new version while working')
  return <SetRow ui="새 버전으로 바꾸는 간격" name={name} desc={t('쉬고 있으면 바로, 일하는 중이면 고른 간격마다 바꿉니다.', 'Switches at once when idle, and at the chosen interval while working.')}
    note={every === 'idle' && !disabled && <div className="sync-warn">{t('대화가 계속 돌면 새 버전이 오래 늦어질 수 있습니다.', 'If conversations keep running, new versions may come much later.')}</div>}>
    <EveryPick name={name} now={everyText(every)} disabled={disabled} items={RESTART_EVERY.map((x) => ({ label: everyText(x), on: x === every, pick: () => onSave(x) }))} />
  </SetRow>
}

/** 간격을 고르는 알약 (1/1 시안 승인): 동기화와 업데이트의 간격이 모두 이 모양이다 */
function EveryPick({ name, now, disabled, items }: { name: string; /** 알약에 보이는 지금 값 */ now: string; disabled: boolean; items: { label: string; on: boolean; pick(): void }[] }) {
  return <MoreMenu pop ui="간격" menuUi="간격 목록" tip={`${name}: ${now}`} disabled={disabled} chip={{ label: now }}
    items={items.map((x) => ({ label: x.label, checked: x.on, radio: { group: t('간격', 'Interval') }, onClick: x.pick }))} />
}

function SyncPick({ kind, name, c, disabled, onSave }: { kind: SyncKind; name: string; c: SyncChoice; disabled: boolean; onSave(p: Partial<SyncChoice>): void }) {
  const presets = SYNC_PRESETS[kind]
  const custom = !presets.includes(c.every)
  const [own, setOwn] = useState(custom)
  const units = UNITS[kind]
  const unit = [...units].reverse().find((u) => c.every % u.sec === 0) ?? units[0]!
  const [n, setN] = useState(String(c.every / unit.sec))
  const [u, setU] = useState(unit.sec)
  useEffect(() => { setN(String(c.every / unit.sec)); setU(unit.sec) }, [c.every]) // eslint-disable-line react-hooks/exhaustive-deps
  const [lo, hi] = SYNC_LIMITS[kind]
  const commit = (value = n, per = u) => {
    const sec = Math.round(Number(value) * per)
    if (Number.isFinite(sec) && sec >= lo && sec <= hi && sec !== c.every) onSave({ every: sec })
    else { setN(String(c.every / unit.sec)); setU(unit.sec) }
  }
  const auto = c.mode === 'auto'
  const typed = own || custom
  const label = (p: number) => kind === 'publish' ? t(`${syncEveryLabel(p)} 뒤`, `After ${syncEveryLabel(p, false)}`) : eachText(p)
  return <div className="sync-pick">
    {/* 수동 | 자동은 누르면 바로 적용되는 켬 · 끔이라 스위치 「자동」 (11/29 결정 안 A). 끄면 수동 */}
    <Switch on={auto} text={t('자동', 'Auto')} label={t(`${name} 자동`, `${name}: auto`)} disabled={disabled} ui="수동 자동" onChange={(on) => onSave({ mode: on ? 'auto' : 'manual' })} />
    {auto && typed &&<div className="sync-own" data-ui="간격 직접">
      <input type="number" min={1} value={n} disabled={disabled} aria-label={t('간격', 'Interval')} onChange={(e) => setN(e.target.value)} onBlur={() => commit()} onKeyDown={(e) => { if (e.key === 'Enter') commit() }} />
      <Select value={u} disabled={disabled} aria-label={t('단위', 'Unit')} onChange={(e) => { const per = Number(e.target.value); setU(per); commit(n, per) }}>
        {units.map((x) => <option key={x.sec} value={x.sec}>{x.label()}</option>)}
      </Select>
      <span className="muted">{kind === 'publish' ? t('뒤', 'later') : t('마다', 'each')}</span>
    </div>}
    <EveryPick name={name} now={typed ? t('직접', 'Custom') : label(c.every)} disabled={disabled || !auto} items={[
      ...presets.map((p) => ({ label: label(p), on: !typed && c.every === p, pick: () => { setOwn(false); onSave({ every: p }) } })),
      { label: t('직접 정하기', 'Custom'), on: typed, pick: () => setOwn(true) }]} />
  </div>
}
