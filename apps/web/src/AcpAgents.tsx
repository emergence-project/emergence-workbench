// 맡길 에이전트 (12/14 사용자 결정 「에이전트 추가 · 삭제」, 시안 mockups/acp-agents): 설정 › 에이전트 › 계정과 기기관리의 기기별 계정 표 · API 키 아래 절.
// 대화 · 단체방에서 부를 수 있는 에이전트와 이 컴퓨터의 설치 · 연결을 부르기 전에 보이고, 사용자가 ACP 에이전트를 더하고 지운다(Zed의 사용자 정의 에이전트와 같은 모양).
// 기본 제공 셋(Claude · Codex · Gemini)은 지우지 못한다. 더한 것은 「연결 확인」(ACP 초기화 + 세션 열기)으로 로그인을 본다
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ChatAgents } from '@rw/core/contract/agentChats'
import { agentChatsApi } from './api'
import { useAgentKinds } from './AgentPick'
import { AgentLogo } from './agentLogos'
import { askConfirm } from './askText'
import { HintBox } from './AgentAccountAdd'
import { t, HERE } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { CopyCommandButton } from './SetupChecklist'
import { Dialog } from './parts/Dialog'
import { Tag } from './parts/Tag'
import { Button, IconButton } from './parts/Button'

type Row = ChatAgents['agents'][number]
const NAME_RE = /^[A-Za-z][A-Za-z0-9]{0,23}$/

const when = (iso: string) => { const d = new Date(iso); return d.toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }

function Install({ a, onSaved }: { a: Row; onSaved(m: string): void }) {
  if (a.installed) return <span><span className="g solved" aria-hidden /> {t('설치됨', 'Installed')}{a.version && <span className="muted"> {a.version}</span>}</span>
  return <span>
    <span className="g blocked" aria-hidden /> {a.custom ? t(`${HERE.ko}에서 명령을 찾지 못함`, `Command not found on ${HERE.en}`) : t(`${HERE.ko}에 없음`, `Not on ${HERE.en}`)}
    {a.install && <span className="ag-cell-sub"><code className="setup-cmd">{a.install}</code> <CopyCommandButton text={a.install} onSaved={onSaved} /></span>}
    {a.bundled && <span className="ag-cell-sub">{t('위 표 Codex 줄의 「ChatGPT로 연결」', '"Connect ChatGPT" in the Codex row above')}</span>}
  </span>
}

function Login({ a, checking, onCheck }: { a: Row; checking: boolean; onCheck(): void }) {
  const c = a.checked
  const state = !a.custom
    ? (!a.installed ? null : a.login === true ? 'ok' : a.login === false ? 'login' : null)
    : c?.state ?? null
  const label = state === 'ok' ? (a.custom ? t('연결됨', 'Connected') : t('로그인됨', 'Signed in'))
    : state === 'login' ? t('로그인 필요', 'Sign-in needed')
    : state === 'error' ? t('연결 실패', 'Could not connect')
    : a.custom && a.installed ? t('확인 안 함', 'Not checked') : '—'
  return <span>
    <span className={`g ${state === 'ok' ? 'solved' : state ? 'blocked' : 'none'}`} aria-hidden /> {label}
    {a.custom && c && <span className="muted"> · {when(c.at)}</span>}
    {a.custom && state === 'login' && <span className="ag-cell-sub">{t(`터미널에서 ${a.command?.split(' ')[0] ?? a.name}을 한 번 열어 로그인하세요`, `Open ${a.command?.split(' ')[0] ?? a.name} once in a terminal and sign in`)}</span>}
    {a.custom && state === 'error' && c?.error && <span className="ag-cell-sub">{c.error}</span>}
    {a.custom && a.installed && <span className="ag-cell-sub"><Button sm data-ui="에이전트 연결 확인" disabled={checking} onClick={onCheck}>{checking ? t('확인하는 중…', 'Checking…') : t('연결 확인', 'Check connection')}</Button></span>}
  </span>
}

export function AcpAgents({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const kinds = useAgentKinds()
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: qk.agentKinds })
  const check = async (id: string) => {
    setChecking(id); setErr(null)
    try { const r = await agentChatsApi.acpCheck(id); await refresh(); if (r.state === 'ok') onSaved(t('연결을 확인했습니다', 'Connection checked')) }
    catch (e) { setErr((e as Error).message) } finally { setChecking(null) }
  }
  const remove = async (a: Row) => {
    if (!await askConfirm({ title: t(`「${a.name}」을 맡길 에이전트에서 삭제할까요?`, `Remove "${a.name}" from the agents?`), hint: t('목록에서만 뺍니다. 그 CLI와 로그인은 그대로이고, 그 에이전트로 연 대화는 다시 더할 때까지 이어 가지 못합니다.', 'Removes it from the list only. The CLI and its sign-in stay; conversations opened with it cannot continue until you add it again.'), ok: t('삭제', 'Delete') })) return
    try { await agentChatsApi.acpRemove(a.id); await refresh(); onSaved(t(`${a.name}을 삭제했습니다`, `Removed ${a.name}`)) } catch (e) { setErr((e as Error).message) }
  }
  return (<>
    <h3 className="set-h3">{t('맡길 에이전트', 'Agents to hand work to')}</h3>
    <p className="set-desc">{t(`대화 · 단체방에서 부를 수 있는 에이전트입니다. Claude 말고는 ${HERE.ko}에 깐 CLI를 공통 규약(ACP)으로 띄웁니다. 설치와 연결은 ${HERE.ko} 기준입니다.`, `Agents you can call in conversations and the group room. Except Claude, the app starts a CLI installed on ${HERE.en} over the common protocol (ACP). Install and connection are for ${HERE.en}.`)}</p>
    <div className="ag-table-box" data-ui="맡길 에이전트">
      <table className="ag-table">
        <thead><tr><th>{t('에이전트', 'Agent')}</th><th>{t('설치', 'Install')}</th><th>{t('연결', 'Connection')}</th><th className="ag-manage">{t('관리', 'Manage')}</th></tr></thead>
        <tbody>
          {!kinds ? <tr><td colSpan={4} className="muted">{t('읽는 중…', 'Reading…')}</td></tr> : kinds.map((a) => (
            <tr key={a.id} data-ui="맡길 에이전트 줄" data-ui-item={a.name}>
              <td>
                <span className="ag-name"><AgentLogo agent={a.id} /><b>{a.name}</b>{a.custom ? <Tag line>{t('추가함', 'Added')}</Tag> : <Tag>{t('기본 제공', 'Built-in')}</Tag>}</span>
                {a.custom && <span className="ag-cell-sub"><code>{a.command}</code> · @{a.name}</span>}
              </td>
              <td><Install a={a} onSaved={onSaved} /></td>
              <td><Login a={a} checking={checking === a.id} onCheck={() => void check(a.id)} /></td>
              <td className="ag-manage">{a.custom && <IconButton data-ui="맡길 에이전트 삭제" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} onClick={() => void remove(a)}>{Icon.trash}</IconButton>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={4}>
          <span className="ag-foot">
            <Button data-ui="에이전트 추가" onClick={() => setAdding(true)}>{t('＋ 에이전트 추가', '＋ Add agent')}</Button>
            <span className="muted">{t('ACP를 지원하는 CLI면 됩니다 (예: agy acp)', 'Any CLI that speaks ACP (e.g. agy acp)')}</span>
          </span>
          {err && <span className="error-text"> {err}</span>}
        </td></tr></tfoot>
      </table>
    </div>
    {adding && <AddAcpDialog taken={(kinds ?? []).map((k) => k.name.toLowerCase())} onClose={() => setAdding(false)} onAdded={async (id, name) => {
      setAdding(false); await refresh(); onSaved(t(`${name}을 더했습니다. 연결을 확인합니다`, `Added ${name}. Checking the connection`)); void check(id)
    }} />}
  </>)
}

function AddAcpDialog({ taken, onClose, onAdded }: { taken: string[]; onClose(): void; onAdded(id: string, name: string): void }) {
  const found = useQuery({ queryKey: ['acp-found'], queryFn: agentChatsApi.acpFound, staleTime: 0 }).data ?? []
  const [name, setName] = useState('')
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState('')
  const add = useMutation({
    mutationFn: () => agentChatsApi.acpAdd({ name: name.trim(), command: command.trim(), args: args.split(/\s+/).filter(Boolean) }),
    onSuccess: () => onAdded(`x-${name.trim()}`, name.trim()),
  })
  const bad = !!name.trim() && !NAME_RE.test(name.trim()) ? t('이름은 영문자로 시작하는 영문자 · 숫자만 (@부르기에 씁니다)', 'Name: letters and digits, starting with a letter (used for @mentions)')
    : taken.includes(name.trim().toLowerCase()) || ['all', 'everyone'].includes(name.trim().toLowerCase()) ? t('이미 쓰는 이름입니다', 'That name is taken') : undefined
  const ok = !!name.trim() && !!command.trim() && !bad && !add.isPending
  const go = () => { if (ok) add.mutate() }
  return (
    <Dialog title={t('에이전트 추가', 'Add agent')} onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ok} data-ui="에이전트 추가하기" onClick={go}>{add.isPending ? t('더하는 중…', 'Adding…') : t('추가하고 연결 확인', 'Add and check connection')}</Button>
    </>}>
      {found.map((f) => (
        <p key={f.name} className="notes ag-hint" data-ui="이 컴퓨터에서 찾음">
          <b>{t(`${HERE.ko}에서 찾음`, `Found on ${HERE.en}`)}</b> · {f.name} <code>{[f.command, ...f.args].join(' ')}</code>{' '}
          <Button sm data-ui="찾은 에이전트로 채우기" onClick={() => { setName(f.name); setCommand(f.command); setArgs(f.args.join(' ')) }}>{t('이것으로 채우기', 'Fill in')}</Button>
        </p>
      ))}
      <label className="field"><span>{t('이름 (화면과 @부르기에 씀)', 'Name (shown and used for @mentions)')}</span>
        <input autoFocus value={name} maxLength={24} placeholder="Antigravity" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go() }} />
      </label>
      {bad && <p className="error-text">{bad}</p>}
      <label className="field"><span>{t('실행 명령 (이름 또는 전체 경로)', 'Command (name or full path)')}</span>
        <input value={command} maxLength={500} placeholder="agy" spellCheck={false} onChange={(e) => setCommand(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go() }} />
      </label>
      <label className="field"><span>{t('인자 (빈칸으로 나눔)', 'Arguments (separated by spaces)')}</span>
        <input value={args} maxLength={500} placeholder="acp" spellCheck={false} onChange={(e) => setArgs(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go() }} />
      </label>
      {add.error && <p className="error-text">{(add.error as Error).message}</p>}
      <HintBox>{t('로그인은 그 CLI에서 미리 해 둡니다. 앱은 키나 토큰을 받지 않습니다. 더한 에이전트는 새 대화의 에이전트 메뉴 · 단체방 초대 · @부르기에 나옵니다.', 'Sign in with that CLI beforehand. The app never receives keys or tokens. An added agent shows in the agent menu of new conversations, room invites and @mentions.')}</HintBox>
    </Dialog>
  )
}
