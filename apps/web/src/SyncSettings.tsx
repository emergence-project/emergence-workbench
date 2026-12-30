import { RESTART_EVERY, SYNC_LIMITS, SYNC_PRESETS, syncEveryLabel, type RestartEvery, type SyncChoice, type SyncKind } from '@rw/core'
import type { SyncSettingsBody, SyncSettingsView } from '@rw/core/contract/settings'
import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { lang, t } from './i18n'
import { useAdmin } from './admin'
import { Switch, SetRow } from './parts/SetRow'
import { Segmented } from './parts/Segmented'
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

/**
 * 설정 › 동기화 (10/19 결정 "동기화 주기", 시안 10/18 6절): 칸마다 자동 스위치(끄면 수동, 11/29), 자동이면 간격 셋과 직접.
 * 바꾸면 앱을 다시 켜지 않아도 바로 적용된다(서버 syncTiming.ts).
 */
export function SyncSettings() {
  const admin = useAdmin()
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
  if (!s) return <p className="muted">{err ?? t('설정을 읽는 중…', 'Reading settings…')}</p>
  return (
    <div className="set-rows" data-ui="동기화">
      {err && <div className="error-text">{err}</div>}
      {/* 앱 사본이 아닌 설치판에서는 앱 업데이트 줄을 감춘다(릴리스로 받는다). 관리자 앱은 예제 모드에서도 보인다 (admin.ts) */}
      {ROWS.filter((row) => admin || row.kind !== 'update' || s.available.update).map((row) => {
        const c = s[row.kind]
        const on = s.available[row.kind]
        const warn = on ? row.warn(c) : null
        return <SetRow key={row.kind} ui={row.ui} name={row.name(admin)} desc={row.desc(admin)}
          note={<>{!on && <div className="set-desc muted">{t('이 앱에서는 하지 않습니다(개발용 예제 모드이거나 앱 사본이 아님).', 'This app does not do this (sample mode, or not an app checkout).')}</div>}
            {warn && <div className="sync-warn">{warn}</div>}</>}>
          <SyncPick kind={row.kind} name={row.name(admin)} c={c} disabled={!on} onSave={(p) => save({ [row.kind]: p })} />
        </SetRow>
      })}
      {(admin || s.available.update) && <RestartRow every={s.restart} disabled={!s.available.update || s.update.mode !== 'auto'} onSave={(restart) => save({ restart })} />}
    </div>
  )
}

const everyText = (x: RestartEvery) => x === 0 ? t('준비되면 바로', 'As soon as ready') : x === 'idle' ? t('쉴 때만', 'Only when idle')
  : t(`${syncEveryLabel(x)}마다`, `Every ${syncEveryLabel(x, false)}`)

/** 일하는 중에 새 버전으로 바꾸는 간격 (12/30, 명세 162). 새 버전을 받지 않으면(앱 업데이트 확인을 끔) 고를 수 없다 */
function RestartRow({ every, disabled, onSave }: { every: RestartEvery; disabled: boolean; onSave(x: RestartEvery): void }) {
  const name = t('일하는 중에 새 버전으로 바꾸기', 'Switch to a new version while working')
  return <SetRow ui="새 버전으로 바꾸는 간격" name={name} desc={t('쉬고 있으면 바로, 일하는 중이면 고른 간격마다 바꿉니다.', 'Switches at once when idle, and at the chosen interval while working.')}
    note={every === 'idle' && !disabled && <div className="sync-warn">{t('대화가 계속 돌면 새 버전이 오래 늦어질 수 있습니다.', 'If conversations keep running, new versions may come much later.')}</div>}>
    <Select className="set-select" value={every} disabled={disabled} aria-label={name} onChange={(e) => { const x = RESTART_EVERY.find((v) => String(v) === e.target.value); if (x !== undefined) onSave(x) }}>
      {RESTART_EVERY.map((x) => <option key={x} value={x}>{everyText(x)}</option>)}
    </Select>
  </SetRow>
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
  const ko = lang === 'ko'
  const after = kind === 'publish' ? t(' 뒤', '') : ''
  return <div className="sync-pick">
    {/* 수동 | 자동은 누르면 바로 적용되는 켬 · 끔이라 스위치 「자동」 (11/29 결정 안 A). 끄면 수동 */}
    <Switch on={auto} text={t('자동', 'Auto')} label={t(`${name} 자동`, `${name}: auto`)} disabled={disabled} ui="수동 자동" onChange={(on) => onSave({ mode: on ? 'auto' : 'manual' })} />
    <Segmented small className={auto ? '' : 'off'} role="radiogroup" aria-label={t('간격', 'Interval')} data-ui="간격">
      {presets.map((p) => <button key={p} role="radio" aria-checked={auto && !own && c.every === p} className={!own && c.every === p ? 'on' : ''} disabled={disabled || !auto}
        onClick={() => { setOwn(false); onSave({ every: p }) }}>{syncEveryLabel(p, ko)}{after}</button>)}
      <button role="radio" aria-checked={own || custom} className={own || custom ? 'on' : ''} disabled={disabled || !auto} onClick={() => setOwn(true)}>{t('직접', 'Custom')}</button>
    </Segmented>
    {auto && (own || custom) && <div className="sync-own" data-ui="간격 직접">
      <input type="number" min={1} value={n} disabled={disabled} aria-label={t('간격', 'Interval')} onChange={(e) => setN(e.target.value)} onBlur={() => commit()} onKeyDown={(e) => { if (e.key === 'Enter') commit() }} />
      <Select value={u} disabled={disabled} aria-label={t('단위', 'Unit')} onChange={(e) => { const per = Number(e.target.value); setU(per); commit(n, per) }}>
        {units.map((x) => <option key={x.sec} value={x.sec}>{x.label()}</option>)}
      </Select>
      <span className="muted">{kind === 'publish' ? t('뒤', 'later') : t('마다', 'each')}</span>
    </div>}
  </div>
}
