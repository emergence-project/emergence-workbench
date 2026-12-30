// 앱 비밀번호 (명세 140, 12/26 시안): 로그인 · 키 · 돈이 드는 설정을 바꾸는 창에 넣는 비밀번호 칸과, 정하기 · 바꾸기 · 잊었을 때의 창
import { useEffect, useState, type ReactNode } from 'react'
import { PASSWORD_MIN, type AppPasswordView, type SavedLogin } from '@rw/core/contract/appPassword'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { passwordApi } from './api/appPassword'
import { PasswordError } from './api/http'
import { useCloseOnNavigate, type AskConfirm } from './askText'
import { t } from './i18n'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { qk } from './queries'
import { HintBox, SetupRow as Row } from './parts/SetupRow'
import { passwordDialogs, type Shown, type Slot } from './passwordDialogs'

const useAppPassword = () => useQuery({ queryKey: qk.appPassword, queryFn: passwordApi.get })

// ---------- 창을 여는 말 ----------

/** 비밀번호를 묻는 확인 창: 확인 창만 있던 일과 창이 없던 일에 쓴다. kept = 틀렸을 때 덧붙일 말 (「계정은 그대로입니다.」) */
export interface AskPassword extends Omit<AskConfirm, 'no'> { kept: string; run(password: string): Promise<unknown> }
type Mode = 'set' | 'change' | 'forgot'
/** 창의 차례와 끝은 passwordDialogs.ts가 맡는다. AppPasswordHost가 있을 때만 있다 */
let dialogs: ReturnType<typeof passwordDialogs<AskPassword, Mode>> | null = null

const open = async (mode: Mode): Promise<boolean> => dialogs ? dialogs.mode(mode) : false

/** 비밀번호를 정해 두었는가. 아직이면 정하는 창을 먼저 띄우고, 정하면 true */
export async function passwordReady(): Promise<boolean> {
  const { state } = await passwordApi.get()
  return state === 'set' || open(state === 'none' ? 'set' : 'forgot')
}

/** 비밀번호를 넣고 그 일 하나를 한다. 끝났으면 true, 취소하면 false. 비밀번호가 틀리거나 일이 실패하면 창에 까닭을 보이고 남는다 */
export async function askPassword(o: AskPassword): Promise<boolean> {
  if (!await passwordReady()) return false
  return dialogs ? dialogs.ask(o) : false
}

// ---------- 창에 넣는 칸 ----------

export const waitText = (until: string, now: number): string => {
  const min = Math.max(1, Math.ceil((Date.parse(until) - now) / 60_000))
  return t(`여러 번 틀렸습니다. ${min}분 뒤에 다시 넣을 수 있습니다.`, `Too many wrong tries. You can try again in ${min} min.`)
}

export interface PasswordInput {
  value: string
  set(v: string): void
  /** 눌러도 되는가: 넣었고 기다리는 중이 아니다 */
  ready: boolean
  waiting: boolean
  /** 칸 아래의 붉은 글 */
  error: string | null
  /** 비밀번호 때문에 거절된 것이면 칸을 비우고 까닭을 보인다. 다른 오류면 그 글을 보인다 */
  failed(e: unknown): void
}

/** kept: 틀렸을 때 덧붙일 말. 넣은 다른 값은 창이 그대로 둔다 */
export function usePasswordInput(kept: string): PasswordInput {
  const client = useQueryClient()
  const saved = useAppPassword().data?.until
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [refused, setRefused] = useState<string | undefined>()
  const [now, setNow] = useState(() => Date.now())
  const until = refused ?? saved
  const waiting = !!until && Date.parse(until) > now
  useEffect(() => {
    if (!until || Date.parse(until) <= Date.now()) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [until])
  return {
    value, waiting, ready: !!value && !waiting,
    set: (v) => { setValue(v); setError(null) },
    error: waiting ? waitText(until, now) : error,
    failed: (e) => {
      if (!(e instanceof PasswordError)) { setError(e instanceof Error ? e.message : String(e)); return }
      setValue('')
      setNow(Date.now())
      setRefused(e.until)
      setError(e.why === 'wrong' ? `${t('비밀번호가 틀립니다.', 'Wrong password.')} ${kept}` : e.why === 'wait' ? null : e.message)
      void client.invalidateQueries({ queryKey: qk.appPassword })
      // 이 창을 연 뒤에 비밀번호가 없어졌으면 새로 정하는 창을 위에 띄운다
      if (e.why === 'unset' || e.why === 'lost') void open(e.why === 'unset' ? 'set' : 'forgot')
    },
  }
}

/** 「앱 비밀번호」 칸 하나. 새로 정하는 일은 앱이 도는 컴퓨터에서만 하므로 다른 화면에는 링크 대신 글 */
export function PasswordField({ input, label, autoFocus, onEnter }: { input: PasswordInput; label?: string; autoFocus?: boolean; onEnter?(): void }) {
  const here = useAppPassword().data?.here
  const name = label ?? t('앱 비밀번호', 'App password')
  return (<>
    <label className="field" data-ui="앱 비밀번호 칸"><span>{name}{here !== undefined && <> · {here
      ? <TextButton onClick={() => void open('forgot')}>{t('잊었을 때', 'Forgot it')}</TextButton>
      : t('잊었으면 컴퓨터에서 새로 정합니다', 'If forgotten, set a new one on the computer')}</>}</span>
      <input type="password" autoComplete="off" spellCheck={false} autoFocus={autoFocus} aria-label={name} disabled={input.waiting} value={input.value} onChange={(e) => input.set(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && input.ready) onEnter?.() }} />
    </label>
    {input.error && <p className="error-text" role="alert">{input.error}</p>}
  </>)
}

// ---------- 창 ----------

/** 창 하나가 받는 것. 처리 중(busy)에는 cancel이 아무 일도 하지 않는다 (passwordDialogs.ts): 취소 단추도 막는다 */
interface Turn { busy: boolean; setBusy(b: boolean): void; cancel(): void; done(): void }

/** App에 한 번 둔다 */
export function AppPasswordHost() {
  const [s, setS] = useState<Shown<AskPassword, Mode>>({})
  useEffect(() => { dialogs = passwordDialogs(setS); return () => { dialogs?.leave(); dialogs = null } }, [])
  useCloseOnNavigate(!!s.ask || !!s.mode, () => dialogs?.leave())
  const turn = (slot: Slot): Turn => ({
    busy: !!s[slot]?.busy, setBusy: (b) => dialogs?.busy(slot, b), cancel: () => dialogs?.cancel(slot), done: () => dialogs?.end(slot, true),
  })
  return (<>
    {s.ask && <AskPasswordDialog key={`ask-${s.ask.id}`} o={s.ask.what} {...turn('ask')} />}
    {s.mode && <ModeDialog key={`mode-${s.mode.id}`} first={s.mode.what} {...turn('mode')} />}
  </>)
}

function AskPasswordDialog({ o, busy, setBusy, cancel, done }: { o: AskPassword } & Turn) {
  const input = usePasswordInput(o.kept)
  const go = async () => {
    setBusy(true)
    try { await o.run(input.value) } catch (e) { input.failed(e); setBusy(false); return }
    done()
  }
  return (
    <Dialog title={o.title} ui="앱 비밀번호 확인" onClose={cancel} footer={<>
      <Button disabled={busy} onClick={cancel}>{t('취소', 'Cancel')}</Button>
      <Button primary={!o.danger} danger={o.danger} disabled={busy || !input.ready} onClick={() => void go()}>{o.ok}</Button>
    </>}>
      <Told o={o} />
      <PasswordField input={input} autoFocus onEnter={() => { if (!busy) void go() }} />
    </Dialog>
  )
}

/** 확인 창과 같은 목록과 설명 (askText.tsx ConfirmDialog) */
function Told({ o }: { o: Pick<AskConfirm, 'items' | 'lead' | 'hint'> }) {
  return (<>
    {o.items && o.items.length > 0 && <ul className="ask-items" data-ui="확인 목록">{o.items.map((it) => <li key={it.label}><span className="ask-item-label">{it.label}</span>{it.meta && <span className="ask-item-meta">{it.meta}</span>}</li>)}</ul>}
    {(o.lead || o.hint) && <p className="muted ask-hint">{o.lead && <b className="ask-lead">{o.lead}</b>}{o.lead && o.hint ? ' ' : ''}{o.hint}</p>}
  </>)
}

function ModeDialog({ first, ...turn }: { first: Mode } & Turn) {
  const { cancel, done } = turn
  const [mode, setMode] = useState(first)
  const client = useQueryClient()
  const v = useAppPassword().data
  const put = (n: AppPasswordView) => { client.setQueryData(qk.appPassword, n) }
  if (!v) return null
  if (mode === 'change') return <NewPassword change {...turn} onDone={(n) => { put(n); done() }} />
  if (!v.here) return <Elsewhere onClose={cancel} />
  if (mode === 'forgot') return <Forgot {...turn} onDone={(n) => { put(n); void client.invalidateQueries(); setMode('set') }} />
  return <NewPassword {...turn} onDone={(n) => { put(n); done() }} />
}
type Step = Omit<Turn, 'done'> & { onDone(v: AppPasswordView): void }

/** 폰 · 다른 컴퓨터의 화면: 정하는 일은 앱이 도는 컴퓨터에서만 */
function Elsewhere({ onClose }: { onClose(): void }) {
  return (
    <Dialog title={t('앱 비밀번호 정하기', 'Set the app password')} onClose={onClose} footer={<Button onClick={onClose}>{t('닫기', 'Close')}</Button>}>
      <p className="set-desc">{t('앱 비밀번호는 앱이 도는 컴퓨터에서만 정합니다. 그 컴퓨터에서 이 화면(설정 › 에이전트 › 계정)을 열어 정한 뒤 다시 누르세요.', 'The app password can be set only on the computer the app runs on. Open this screen (Settings › Agents › Accounts) there, set it, then try again.')}</p>
    </Dialog>
  )
}

/** 처음 정하기 · 바꾸기 */
function NewPassword({ change, busy, setBusy, cancel, onDone }: { change?: boolean } & Step) {
  const old = usePasswordInput(t('비밀번호는 바꾸지 않았습니다.', 'The password was not changed.'))
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const differ = b.length >= a.length && !!b && a !== b
  const ok = !busy && [...a].length >= PASSWORD_MIN && a === b && (!change || old.ready)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try { onDone(await (change ? passwordApi.change(old.value, a) : passwordApi.set(a))) } catch (e) {
      if (change) old.failed(e); else setErr(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  const field = (label: string, value: string, set: (v: string) => void, more: { placeholder?: string; autoFocus?: boolean } = {}) => (
    <label className="field"><span>{label}</span>
      <input type="password" autoComplete="off" spellCheck={false} {...more} value={value} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && ok) void go() }} />
    </label>
  )
  return (
    <Dialog title={change ? t('앱 비밀번호 바꾸기', 'Change the app password') : t('앱 비밀번호 정하기', 'Set the app password')} onClose={cancel} footer={<>
      <Button disabled={busy} onClick={cancel}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ok} onClick={() => void go()}>{change ? t('비밀번호 바꾸기', 'Change password') : t('비밀번호 정하기', 'Set password')}</Button>
    </>}>
      {change ? <PasswordField input={old} label={t('지금 비밀번호', 'Current password')} autoFocus />
        : <p className="set-desc">{t('이 컴퓨터에서 로그인 · 키 · 돈이 드는 설정을 바꿀 때 넣습니다. 컴퓨터 로그인 비밀번호와 다르게 정하세요.', 'You enter it to change sign-ins, keys and settings that cost money on this computer. Choose one that differs from your computer login password.')}</p>}
      {field(t('새 비밀번호', 'New password'), a, setA, { placeholder: t(`${PASSWORD_MIN}자 이상`, `At least ${PASSWORD_MIN} characters`), autoFocus: !change })}
      {field(t('한 번 더', 'Once more'), b, setB)}
      {(err || differ) && <p className="error-text" role="alert">{err ?? t('두 비밀번호가 다릅니다.', 'The two passwords differ.')}</p>}
      <HintBox>{t('비밀번호는 컴퓨터마다 따로 정합니다. 잊으면 이 컴퓨터에 저장한 로그인과 키를 지우고 새로 정해야 합니다.', 'Each computer has its own password. If you forget it, you have to remove the sign-ins and keys saved on this computer and set a new one.')}</HintBox>
    </Dialog>
  )
}

/** 잊었을 때 지우는 것의 이름 */
export function savedLabel(s: SavedLogin): { label: string; meta: string } {
  const n = s.count
  const label = s.kind === 'claude' ? t(`Claude 계정 ${n}개`, `Claude accounts: ${n}`)
    : s.kind === 'codex' ? t(`Codex 계정 ${n}개`, `Codex accounts: ${n}`)
    : s.kind === 'key' ? t(`API 키 ${n}개`, `API keys: ${n}`)
    : t('구글 로그인', 'Google sign-in')
  return { label, meta: s.names.join(' · ') }
}

/** 지우면 대화가 넘어가는 기기 기본 로그인에 돈이 들 수 있을 때의 줄. 확인하지 못했으면 그렇다고 적는다 */
export function nextLines(items: readonly SavedLogin[]): string[] {
  const of = (next: SavedLogin['next']) => items.filter((s) => s.next === next).map((s) => (s.kind === 'codex' ? 'Codex' : 'Claude')).join(' · ')
  const paid = of('paid'), unknown = of('unknown')
  return [
    ...(paid ? [t(`${paid} 대화는 기기 기본 로그인으로 넘어가고, 쓴 만큼 돈이 들 수 있습니다.`, `${paid} conversations move to the device's default sign-in, which may cost money for each use.`)] : []),
    ...(unknown ? [t(`${unknown} 대화는 기기 기본 로그인으로 넘어가고, 돈이 드는지는 확인하지 못했습니다.`, `${unknown} conversations move to the device's default sign-in. Could not confirm whether it costs money.`)] : []),
  ]
}

function Forgot({ busy, setBusy, cancel, onDone }: Step) {
  const saved = useQuery({ queryKey: qk.savedLogins, queryFn: passwordApi.saved, staleTime: 0, gcTime: 0 })
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    // 지운 뒤에는 같은 창이 정하기로 이어지므로, 되든 안 되든 처리 중을 푼다
    try { onDone(await passwordApi.forget()) } catch (e) { setErr(e instanceof Error ? e.message : String(e)); void saved.refetch() } finally { setBusy(false) }
  }
  return (
    <Dialog title={t('로그인과 키를 지우고 비밀번호를 새로 정할까요?', 'Remove the sign-ins and keys, and set a new password?')} ui="앱 비밀번호 잊었을 때" onClose={cancel} footer={<>
      <Button autoFocus disabled={busy} onClick={cancel}>{t('취소', 'Cancel')}</Button>
      <Button danger disabled={busy || !saved.data} onClick={() => void go()}>{t('지우고 새로 정하기', 'Remove and set a new one')}</Button>
    </>}>
      <Told o={{
        ...(saved.data && { items: saved.data.items.map(savedLabel) }),
        lead: t('이 컴퓨터에 저장한 로그인과 키를 지웁니다. 되돌릴 수 없습니다.', 'This removes the sign-ins and keys saved on this computer. It cannot be undone.'),
        hint: t('연구 파일은 그대로입니다.', 'Your research files stay.'),
      }} />
      {saved.data && nextLines(saved.data.items).map((s) => <p key={s} className="ask-hint" data-ui="넘어갈 로그인">{s}</p>)}
      {(err || saved.error) && <p className="error-text" role="alert">{err ?? saved.error?.message}</p>}
    </Dialog>
  )
}

/** 설정 › 에이전트 › 계정과 기기관리의 맨 위 줄 */
export function AppPasswordRow() {
  const q = useAppPassword()
  const v = q.data
  if (!v) return q.error ? <p className="error-text">{q.error.message}</p> : null
  return <PasswordRow v={v} onOpen={(m) => void open(m)} />
}

export function PasswordRow({ v, onOpen }: { v: AppPasswordView; onOpen(mode: Mode): void }): ReactNode {
  const [sub, act, mode]: [string, string, Mode] = v.state === 'set' ? [t('정함', 'Set'), t('비밀번호 바꾸기', 'Change password'), 'change']
    : v.state === 'none' ? [t('없음', 'None'), t('비밀번호 정하기', 'Set password'), 'set']
    : [t('확인할 수 없음', 'Cannot be checked'), t('새로 정하기', 'Set a new one'), 'forgot']
  const can = v.state === 'set' || v.here
  return (
    <div className="setup set-rows">
      <Row ok={v.state === 'set'} name={t('앱 비밀번호', 'App password')} sub={sub} ui="앱 비밀번호" action={can ? <Button onClick={() => onOpen(mode)}>{act}</Button> : undefined}>
        {v.state === 'lost'
          ? <>{t('비밀번호 파일이 깨졌거나 없습니다.', 'The password file is damaged or missing.')} {can
            ? t('새로 정하면 이 컴퓨터에 저장한 로그인과 키가 지워집니다.', 'Setting a new one removes the sign-ins and keys saved on this computer.')
            : t('앱이 도는 컴퓨터에서 새로 정하세요.', 'Set a new one on the computer the app runs on.')}</>
          : t('로그인 · 키 · 돈이 드는 설정을 바꿀 때 넣습니다.', 'You enter it to change sign-ins, keys and settings that cost money.')}
        {v.state === 'none' && ` ${can ? t('먼저 정해야 바꿀 수 있습니다.', 'Set it first.') : t('앱이 도는 컴퓨터에서 먼저 정해야 바꿀 수 있습니다.', 'Set it first on the computer the app runs on.')}`}
      </Row>
    </div>
  )
}
