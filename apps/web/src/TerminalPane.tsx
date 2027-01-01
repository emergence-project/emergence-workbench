// 오른쪽 사이드바 › 터미널: 이 컴퓨터의 셸 (서버 routes/terminal.ts). 사용자가 직접 치는 창이라 에이전트 권한과 상관없다.
// 폰 · 다른 기기에서 연 화면은 서버가 막으므로 탭을 보이지 않는다. 고른 출력은 「대화에 붙이기」로 이 프로젝트의 에이전트 입력란에 붙인다
import { createContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { api, devicesApi, TerminalOutput, terminalApi, type TerminalInput, type TerminalShell } from './api'
import { askConfirm } from './askText'
import { sendToAgent } from './ChatChips'
import { relativeTime } from './format'
import { HERE, t } from './i18n'
import { Icon } from './icons'
import { leaveTerminal, openRight } from './noteScreen'
import { qk } from './queries'
import { Button, IconButton } from './parts/Button'
import { PopButton } from './parts/PopButton'

/** 이 화면에서 터미널을 쓸 수 있는지 (모르는 동안은 false) */
export function useTerminalAvailable(): boolean {
  return useQuery({ queryKey: qk.terminal, queryFn: () => terminalApi.status(), staleTime: Infinity }).data?.available === true
}

/** 대화에 붙이는 출력의 끝 글자 수 (첨부 글 한도) */
const ATTACH_MAX = 4000

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
/** 앱 색(tokens.css)으로 그린다. 테마를 바꾸면 다시 읽는다 */
const themeOf = (): ITheme => ({ background: css('--bg-sunken'), foreground: css('--text'), cursor: css('--text'), cursorAccent: css('--bg-sunken'), selectionBackground: css('--select-bg') })

/** 대화의 코드 블록 「터미널에서 실행」(CodeBlock.tsx)이 넣을 글. 보이는 터미널이 받아 넣기만 하고, Enter는 사용자가 누른다 */
const TERMINAL_PUT = 'rw-terminal-put'
/** 답의 명령을 넣는 대화. 그 명령이 끝나면 이 대화가 결과를 읽고 이어서 한다 (1/1 피드백 13:38 안 A). 대화 밖이면 null */
export type TerminalChat = { chat: string; rid: string }
export const TerminalChatContext = createContext<TerminalChat | null>(null)
let waiting: string | null = null
let waitingFor: TerminalChat | null = null
export function putInTerminal(text: string, chat: TerminalChat | null = null) {
  waiting = text.replace(/\s+$/, '')
  waitingFor = chat
  openRight('terminal')
  window.dispatchEvent(new CustomEvent(TERMINAL_PUT))
}

/** 오른쪽 사이드바 터미널의 닫기: 터미널 갈래에는 갈래 아이콘 줄이 없어, 이 단추가 정보 · 기록 · 에이전트로 돌아가는 길이다 (셸은 그대로 둔다) */
export function SideTerminalClose() {
  return <IconButton sm data-ui="터미널 닫기" data-tip={t('닫기 (셸은 그대로)', 'Close (the shell keeps running)')} aria-label={t('닫기', 'Close')} onClick={leaveTerminal}>{Icon.x}</IconButton>
}

/** 이을 셸: open은 고른 셸의 id나 new(새 셸), 없으면 rid의 마지막 셸. device는 새 셸을 ssh로 열 다른 기기의 이름 */
type Pick = { open?: string | undefined; device?: string }

/** 터미널 머리줄 왼쪽: 지금 셸이 도는 곳. 누르면 열린 터미널의 목록 · 새 터미널 · 끝내기 (12/27 피드백: 돌렸던 터미널을 다시 찾는다).
 *  다른 프로젝트 · 다른 화면에서 연 것도 모두 있다 */
function ShellPick({ label, now, onPick }: { label: string; now?: string | undefined; onPick(pick: Pick): void }) {
  const client = useQueryClient()
  const others = useQuery({ queryKey: qk.devices, queryFn: devicesApi.get, staleTime: 60_000 }).data?.devices.filter((d) => !d.this) ?? []
  const shells = useQuery({ queryKey: qk.terminalShells, queryFn: terminalApi.shells }).data?.shells ?? []
  const end = async (s: TerminalShell) => {
    if (s.busy && !await askConfirm({ title: t('이 터미널을 끝낼까요?', 'End this terminal?'), lead: t(`돌고 있는 ${s.process}도 멈춥니다.`, `${s.process} is running and stops too.`), ok: t('끝내기', 'End'), danger: true })) return
    try { client.setQueryData(qk.terminalShells, await terminalApi.end(s.id)) } catch { void client.invalidateQueries({ queryKey: qk.terminalShells }) }
  }
  const current = shells.find((s) => s.id === now)
  return (
    <PopButton ui="열린 터미널" down start tip={t('열린 터미널 보기 · 새로 열기 · 끝내기', 'See open terminals, open a new one or end one')}
      label={<><span className="term-where mono">{label}</span>{shells.length > 1 && <span className="term-count">{t(`${shells.length}개`, `${shells.length} open`)}</span>} ▾</>}>
      {(close) => <>
        <ShellRefresh />
        {shells.length > 0 && <div className="ac-pop-h">{t('열린 터미널', 'Open terminals')}</div>}
        {shells.map((s) => (
          <button key={s.id} role="menuitemradio" aria-checked={s.id === now} title={s.device ? undefined : s.cwd} data-ui="열린 터미널 줄" onClick={() => { close(); if (s.id !== now) onPick({ open: s.id }) }}>
            <span className="ac-pop-check" aria-hidden>{s.id === now ? Icon.check : null}</span>
            <span className="ac-pop-what"><span>{s.device ?? `${t(HERE.ko, HERE.en)} · ${folderName(s.cwd)}`}</span><span className="muted">{s.device ? t('ssh로 접속 중', 'Over ssh') : s.busy ? t(`${s.process} 도는 중`, `Running ${s.process}`) : t('쉬는 중', 'Idle')} · {t(`${relativeTime(Date.parse(s.started))} 엶`, `opened ${relativeTime(Date.parse(s.started))}`)}</span></span>
          </button>
        ))}
        {/* 다른 기기가 있으면 어디서 열지 고른다 (12/27 사용자가 고른 시안). 꺼진 기기는 누를 수 없다 */}
        {!others.length ? <button role="menuitem" className="ac-add-item divided" data-ui="새 터미널" onClick={() => { close(); onPick({ open: 'new' }) }}><span className="ac-add-ico">{Icon.plus}</span>{t('새 터미널', 'New terminal')}</button> : <>
          <div className="ac-pop-h term-pick-h">{t('새 터미널을 열 기기', 'Open a new terminal on')}</div>
          <button role="menuitem" data-ui="새 터미널" onClick={() => { close(); onPick({ open: 'new' }) }}>
            <span className="ac-pop-check" aria-hidden />
            <span className="ac-pop-what"><span>{t(HERE.ko, HERE.en)}</span><span className="muted">{t('보고 있는 프로젝트 폴더', 'The folder of the project you are viewing')}</span></span>
          </button>
          {others.map((d) => (
            <button key={d.name} role="menuitem" data-ui="새 터미널 기기" disabled={!d.online} onClick={() => { close(); onPick({ open: 'new', device: d.name }) }}>
              <span className="ac-pop-check" aria-hidden />
              <span className="ac-pop-what"><span>{d.label ?? d.name}</span><span className="muted">{d.online ? t('켜짐 · ssh로 접속', 'On · over ssh') : t('꺼짐', 'Off')}</span></span>
            </button>
          ))}
        </>}
        {current && <button role="menuitem" className={`ac-add-item${others.length ? ' divided' : ''}`} data-ui="터미널 끝내기" onClick={() => { close(); void end(current) }}><span className="ac-add-ico">{Icon.x}</span>{t('이 터미널 끝내기', 'End this terminal')}</button>}
      </>}
    </PopButton>
  )
}
/** 목록을 펼칠 때 다시 받는다: 도는 프로그램은 알림 없이 바뀐다 */
function ShellRefresh() {
  const client = useQueryClient()
  useEffect(() => { void client.invalidateQueries({ queryKey: qk.terminalShells }) }, [client])
  return null
}

/** open의 rid: 셸을 연 프로젝트. 지금 보는 프로젝트와 다를 수 있고, 없으면 에이전트가 읽지 못한다 (서버 routes/terminal.ts의 logs) */
type State = { k: 'connecting' } | { k: 'open'; cwd: string; id: string; rid?: string | undefined; device?: string | undefined } | { k: 'exit'; code: number } | { k: 'error'; message: string } | { k: 'closed' }

/** 폴더 이름 (경로의 끝) */
const folderName = (cwd: string) => cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd

function parse(raw: unknown): TerminalOutput | null {
  try { const r = TerminalOutput.safeParse(JSON.parse(String(raw))); return r.success ? r.data : null } catch { return null }
}

/** 셸 하나를 보는 창. 셸은 서버가 가져서 이 창이 없어져도(다른 화면 · 새로 고침) 남고, 다시 열면 rid의 마지막 셸에 이어진다.
 *  없으면 rid 폴더에서 새로 연다: 프로젝트는 그 저장소, 중앙은 앱 저장소, 없거나 못 찾으면 홈 (서버 folderFor). 다른 셸은 머리줄에서 고른다(ShellPick).
 *  rid가 바뀌어도 열린 셸은 그대로 둔다(사용자가 cd한 것을 바꾸지 않는다). 그때 「터미널에서 실행」은 넣기만 하고 열린 폴더를 알린다.
 *  attach면 고른 출력을 그 프로젝트 대화에 붙인다 */
export function TerminalPane({ rid, attach: canAttach = false, tools }: { rid?: string; attach?: boolean; tools?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const ridRef = useRef(rid)
  ridRef.current = rid
  const termRef = useRef<Terminal | null>(null)
  const client = useQueryClient()
  /** 고를 때마다 새 객체라 같은 것을 다시 골라도 다시 잇는다 */
  const [session, setSession] = useState<Pick>({})
  const lastId = useRef<string | undefined>(undefined)
  const [state, setState] = useState<State>({ k: 'connecting' })
  const [picked, setPicked] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  /** 대화가 넣은 명령의 결과를 그 대화에 보내는지 (서버 terminalRun.ts) */
  const [run, setRun] = useState<Extract<TerminalOutput, { t: 'run' }> | null>(null)
  useEffect(() => {
    const host = box.current
    if (!host) return
    setState({ k: 'connecting' })
    setRun(null)
    const term = new Terminal({ fontFamily: css('--editor-font') || 'monospace', fontSize: 12, cursorBlink: true, scrollback: 5000, theme: themeOf() })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host)
    const refit = () => { if (host.clientWidth > 0 && host.clientHeight > 0) fit.fit() }
    refit()
    termRef.current = term
    // 넣을 글이 있으면: 셸이 뜨고 출력이 잠잠해진 뒤, 보이는 창(가려진 탭이 아닌)에 붙여 넣는다.
    // 여러 줄은 셸이 붙여 넣기 모드(bracketed paste)를 켰을 때만 넣는다. 아니면 줄마다 바로 돌아가니 복사만 한다
    let ready = false
    let where = ''
    let far = false
    let openedFor = ridRef.current
    // 지난 출력을 다시 그리는 동안: 그 안의 물음(커서 자리 등)에 xterm이 내는 답을 셸에 보내지 않는다. 셸에는 친 글자로 들어간다
    let replaying = false
    let settle: ReturnType<typeof setTimeout> | undefined
    const take = () => {
      if (!ready || waiting === null || host.getClientRects().length === 0) return
      const text = waiting
      waiting = null
      if (text.includes('\n') && !term.modes.bracketedPasteMode) {
        void navigator.clipboard?.writeText(text)
        setNote(t('이 셸은 여러 줄을 넣으면 바로 실행해서 복사만 했습니다', 'This shell runs pasted lines at once, so the block was only copied'))
      } else {
        send({ t: 'run', ...(waitingFor && { chat: waitingFor.chat, rid: waitingFor.rid }) })
        waitingFor = null
        term.paste(text)
        term.focus()
        if (far) setNote(t(`이 터미널은 ${where}에서 돕니다. 확인하고 Enter를 누르세요`, `This terminal runs on ${where}. Check it, then press Enter`))
        else if (ridRef.current !== openedFor) setNote(t(`이 셸은 ${where}에서 열렸습니다. 폴더를 확인하고 Enter를 누르세요`, `This shell was opened in ${where}. Check the folder, then press Enter`))
      }
    }
    const later = (ms: number) => { clearTimeout(settle); settle = setTimeout(take, ms) }
    const onPut = () => later(50)
    window.addEventListener(TERMINAL_PUT, onPut)
    const ws = terminalApi.socket(openedFor, term.cols, term.rows, session)
    const relist = () => void client.invalidateQueries({ queryKey: qk.terminalShells })
    const send = (m: TerminalInput) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)) }
    ws.onopen = () => send({ t: 'size', cols: term.cols, rows: term.rows })
    ws.onmessage = (e) => {
      const m = parse(e.data)
      if (!m) return
      if (m.t === 'out') { term.write(m.d); if (waiting !== null) later(300) }
      else if (m.t === 'start') {
        ready = true; far = !!m.device; where = m.device ?? folderName(m.cwd); openedFor = m.rid; lastId.current = m.id
        if (m.back) { replaying = true; term.write(m.back, () => { replaying = false }) }
        later(300); setState({ k: 'open', cwd: m.cwd, id: m.id, rid: m.rid, device: m.device }); relist(); term.focus()
      }
      else if (m.t === 'run') setRun(m.state === 'none' ? null : m)
      else if (m.t === 'exit') { setState({ k: 'exit', code: m.code }); setRun(null); relist() }
      else setState({ k: 'error', message: m.message })
    }
    ws.onclose = () => { ready = false; setState((s) => (s.k === 'open' || s.k === 'connecting' ? { k: 'closed' } : s)) }
    const subs = [term.onData((d) => { if (replaying) return; setNote(null); setRun((r) => (r?.state === 'wait' ? r : null)); send({ t: 'in', d }) }), term.onResize(({ cols, rows }) => send({ t: 'size', cols, rows })), term.onSelectionChange(() => setPicked(term.hasSelection()))]
    const ro = new ResizeObserver(() => { refit(); take() })
    ro.observe(host)
    const mo = new MutationObserver(() => { term.options.theme = themeOf() })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] })
    // 떠나는 연결의 늦은 알림(닫힘 · 남은 출력)이 새로 이은 셸의 상태를 바꾸지 않게 먼저 끊는다
    return () => { ws.onopen = ws.onmessage = ws.onclose = null; clearTimeout(settle); window.removeEventListener(TERMINAL_PUT, onPut); ro.disconnect(); mo.disconnect(); subs.forEach((s) => s.dispose()); ws.close(); term.dispose(); termRef.current = null; setPicked(false) }
  }, [session, client])

  const attach = () => {
    const text = termRef.current?.getSelection().replace(/\s+$/, '') ?? ''
    if (!rid || !canAttach || !text) return
    const shown = text.length > ATTACH_MAX ? text.slice(-ATTACH_MAX) : text
    const first = shown.split('\n').find((l) => l.trim())?.trim() ?? ''
    sendToAgent(rid, { kind: 'terminal', ref: (state.k === 'open' ? state.device ? `ssh ${state.device}` : state.cwd : '').slice(0, 400), label: first.slice(0, 200), text: shown })
  }
  const ended = state.k === 'exit' || state.k === 'error' || state.k === 'closed'
  // 어디서 도나 (12/13 피드백 19:34): 셸은 늘 이 컴퓨터에서 돈다. 대화가 서버에서 돌면 그 컴퓨터를 한 줄로 알린다. 에이전트는 이 터미널의 출력을 서버를 거쳐 읽는다 (12/31, 서버 terminalFar.ts)
  const settings = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 }).data
  const agentsOn = settings?.sync === 'on' && settings.place && !settings.place.error ? settings.place.server : null
  return (
    <div className="term" data-ui="터미널">
      <div className="term-bar">
        <ShellPick now={state.k === 'open' ? state.id : undefined} onPick={(pick) => { setNote(null); setSession(pick) }}
          label={state.k === 'open' ? state.device ? `${state.device} · ssh` : `${t(HERE.ko, HERE.en)} · ${folderName(state.cwd)}` : state.k === 'connecting' ? t('여는 중…', 'Starting…') : t('열린 터미널', 'Open terminals')} />
        {agentsOn && <span className="term-note" data-ui="터미널 다른 컴퓨터 안내" title={state.k === 'open' && state.device
          ? t(`대화의 에이전트는 서버(${agentsOn})에서 돌고, ssh로 들어간 이 터미널의 최근 출력도 기기 이름과 함께 읽을 수 있습니다`, `The conversation's agent runs on the server (${agentsOn}) and can also read the latest output of this terminal over ssh, with the device name`)
          : state.k !== 'open' ? t(`대화의 에이전트는 서버(${agentsOn})에서 돕니다`, `The conversation's agent runs on the server (${agentsOn})`)
          : !state.rid ? t(`대화의 에이전트는 서버(${agentsOn})에서 돌고, 프로젝트 없이 연 이 터미널의 출력은 읽지 못합니다`, `The conversation's agent runs on the server (${agentsOn}) and cannot read this terminal, which was opened without a project`)
          : t(`대화의 에이전트는 서버(${agentsOn})에서 돌고, 이 터미널의 최근 출력을 읽을 수 있습니다. 설정 › 에이전트 › 환경에서 끕니다`, `The conversation's agent runs on the server (${agentsOn}) and can read this terminal's latest output. Turn it off in Settings › Agents › Environments`)}>{t(`에이전트: ${agentsOn}`, `Agents: ${agentsOn}`)}</span>}
        {note && <span className="term-note">{note}</span>}
        {run && <span className="term-note term-run" data-ui="터미널 결과 보내기" title={run.why ?? t('「터미널에서 실행」으로 넣은 명령이 끝나면 그 대화가 결과를 읽고 이어서 합니다. 설정 › 에이전트 › 환경에서 끕니다', 'When a command put in with Run in terminal ends, its conversation reads the result and continues. Turn it off in Settings › Agents › Environments')}>{run.state === 'wait' ? t('끝나면 보냄', 'Sends when done') : run.state === 'sent' ? t('결과 보냄', 'Result sent') : t('결과 못 보냄', 'Result not sent')}</span>}
        <span className="sp" />
        {rid && canAttach && <Button sm data-ui="터미널 출력 대화에 붙이기" disabled={!picked} title={t('고른 출력을 이 프로젝트의 에이전트 입력란에 붙입니다', 'Attach the selected output to this project\'s agent input')} onClick={attach}>{t('대화에 붙이기', 'Attach to conversation')}</Button>}
        {tools}
      </div>
      <div className="term-screen" ref={box} hidden={ended} />
      {/* 셸이 끝나면 가운데에 >_ · 까닭 · 「새 세션」 (11/19, Claude Code 앱의 빈 터미널 모양) */}
      {ended && (
        <div className="term-empty" data-ui="터미널 끝남">
          <span className="term-empty-icon" aria-hidden>{Icon.terminal}</span>
          <b>{state.k === 'exit' ? t(`셸이 끝났습니다 (${state.code})`, `The shell exited (${state.code})`) : state.k === 'error' ? state.message : t('셸과 연결이 끊겼습니다', 'The shell was disconnected')}</b>
          <span className="muted">{state.k === 'closed' ? t('셸이 살아 있으면 이어지고, 끝났으면 새로 엽니다', 'Reconnects if the shell is still running, otherwise opens a new one') : t('새 세션은 지금 보는 프로젝트 폴더에서 엽니다', 'A new session opens in the folder of what you are viewing')}</span>
          <Button sm data-ui="터미널 다시 열기" onClick={() => setSession({ open: state.k === 'closed' ? lastId.current : 'new' })}>{state.k === 'closed' ? t('다시 잇기', 'Reconnect') : t('새 세션', 'New session')}</Button>
        </div>
      )}
    </div>
  )
}
