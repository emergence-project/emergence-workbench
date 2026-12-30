// 맡길 에이전트 (12/14 사용자 결정 「에이전트 추가 · 삭제」, 시안 mockups/acp-agents): 설정 › 에이전트 › 계정과 기기관리의 기기별 계정 표 · API 키 아래 절.
// 대화 · 단체방에서 부를 수 있는 에이전트와 이 컴퓨터의 설치 · 연결을 부르기 전에 보이고, 사용자가 앱이 아는 ACP 에이전트를 이 컴퓨터에서 찾아 더하고 지운다(12/17: 직접 입력 칸 없이).
// 기본 제공(Claude · Codex · Antigravity)과 선택(Gemini CLI, API 키가 있을 때만 새 대화에)은 지우지 못한다 (12/30). 더한 것은 「연결 확인」(ACP 초기화 + 세션 열기)으로 로그인을 본다
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ChatAgents } from '@rw/core/contract/agentChats'
import { agentChatsApi } from './api'
import { useAgentKinds } from './AgentPick'
import { AgentLogo } from './agentLogos'
import { SetRow } from './parts/SetRow'
import { t, HERE } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { CopyCommandButton } from './CopyCommandButton'
import { Dialog } from './parts/Dialog'
import { Tag } from './parts/Tag'
import { Button, IconButton } from './parts/Button'

type Row = ChatAgents['agents'][number]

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
    {a.custom && state === 'login' && <span className="ag-cell-sub">{t(`터미널에서 ${a.command?.split(' ')[0] ?? a.name} 명령을 한 번 열어 로그인하세요`, `Open ${a.command?.split(' ')[0] ?? a.name} once in a terminal and sign in`)}</span>}
    {a.custom && state === 'error' && c?.error && <span className="ag-cell-sub">{c.error}</span>}
    {a.custom && a.installed && <span className="ag-cell-sub"><Button sm data-ui="에이전트 연결 확인" disabled={checking} onClick={onCheck}>{checking ? t('확인하는 중…', 'Checking…') : t('연결 확인', 'Check connection')}</Button></span>}
  </span>
}

export function AcpAgents({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const kinds = useAgentKinds(true)
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: qk.agentKinds })
  const check = async (id: string) => {
    setChecking(id); setErr(null)
    try { const r = await agentChatsApi.acpCheck(id); await refresh(); if (r.state === 'ok') onSaved(t('연결을 확인했습니다', 'Connection checked')) }
    catch (e) { setErr(String(e instanceof Error ? e.message : e)) } finally { setChecking(null) }
  }
  const remove = async (a: Row) => {
    try { await agentChatsApi.acpRemove(a.id); await refresh(); onSaved(t(`${a.name} 에이전트를 삭제했습니다. 다시 더하면 그 대화도 이어 갑니다`, `Removed ${a.name}. Add it again to continue its conversations`)) } catch (e) { setErr(String(e instanceof Error ? e.message : e)) }
  }
  return (<>
    <h3 className="set-h3">{t('맡길 에이전트', 'Agents to hand work to')}</h3>
    <p className="set-desc">{t(`대화 · 단체방에서 부를 수 있는 에이전트입니다. 설치와 연결은 ${HERE.ko} 기준입니다.`, `Agents you can call in conversations and the group room. Install and connection are for ${HERE.en}.`)}</p>
    <div className="ag-table-box" data-ui="맡길 에이전트">
      <table className="ag-table">
        <thead><tr><th>{t('에이전트', 'Agent')}</th><th>{t('설치', 'Install')}</th><th>{t('연결', 'Connection')}</th><th className="ag-manage">{t('관리', 'Manage')}</th></tr></thead>
        <tbody>
          {!kinds ? <tr><td colSpan={4} className="muted">{t('읽는 중…', 'Reading…')}</td></tr> : kinds.map((a) => (
            <tr key={a.id} data-ui="맡길 에이전트 줄" data-ui-item={a.name}>
              <td>
                <span className="ag-name"><AgentLogo agent={a.id} /><b>{a.name}</b>{a.custom && !a.builtin ? <Tag line>{t('추가함', 'Added')}</Tag> : a.id === 'gemini' ? <Tag line>{t('선택', 'Optional')}</Tag> : <Tag>{t('기본 제공', 'Built-in')}</Tag>}</span>
                {a.custom && <span className="ag-cell-sub"><code>{a.command}</code> · @{a.name}</span>}
              </td>
              <td><Install a={a} onSaved={onSaved} /></td>
              <td className={a.installed || a.checked ? undefined : 'ag-nothing'}><Login a={a} checking={checking === a.id} onCheck={() => void check(a.id)} /></td>
              <td className="ag-manage">{a.custom && !a.builtin && <IconButton data-ui="맡길 에이전트 삭제" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} onClick={() => void remove(a)}>{Icon.trash}</IconButton>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={4}>
          <Button data-ui="에이전트 추가" onClick={() => setAdding(true)}>{t('＋ 에이전트 추가', '＋ Add agent')}</Button>
          {err && <span className="error-text"> {err}</span>}
        </td></tr></tfoot>
      </table>
    </div>
    {adding && <AddAcpDialog onClose={() => setAdding(false)} onAdded={async (id, name) => {
      setAdding(false); await refresh(); onSaved(t(`${name} 에이전트를 더했습니다. 연결을 확인합니다`, `Added ${name}. Checking the connection`)); void check(id)
    }} />}
  </>)
}

/** 추가 창의 한 줄 설명 (에이전트 이름마다) */
const ABOUT: Record<string, () => string> = {
  OpenCode: () => t('DeepSeek 등 여러 회사의 모델을 골라 쓰는 오픈소스 에이전트', 'Open source agent for models of many companies, such as DeepSeek'),
  Grok: () => t('xAI의 에이전트 Grok Build', "Grok Build, xAI's agent"),
}

/** 앱이 아는 ACP CLI 가운데 이 컴퓨터에 깔린 것만 보이고, 누르면 더한다. 이름 · 명령 · 인자를 넣는 칸은 없다 (12/17 사용자) */
function AddAcpDialog({ onClose, onAdded }: { onClose(): void; onAdded(id: string, name: string): void }) {
  const q = useQuery({ queryKey: ['acp-found'], queryFn: agentChatsApi.acpFound, staleTime: 0 })
  const found = q.data ?? []
  const add = useMutation({ mutationFn: (name: string) => agentChatsApi.acpAdd({ name }), onSuccess: (_r, name) => onAdded(`x-${name}`, name) })
  return (
    <Dialog title={t('에이전트 추가', 'Add agent')} onClose={onClose} footer={<Button onClick={onClose}>{t('닫기', 'Close')}</Button>}>
      <p className="set-desc">{t(`${HERE.ko}에 깔린 에이전트입니다. 로그인은 터미널에서 미리 해 둡니다. 앱은 키나 토큰을 받지 않습니다.`, `Agents installed on ${HERE.en}. Sign in to them in a terminal beforehand. The app never receives keys or tokens.`)}</p>
      {q.isLoading ? <p className="muted">{t('찾는 중…', 'Looking…')}</p>
        : found.length === 0 ? <p className="muted" data-ui="찾은 에이전트 없음">{t('더할 에이전트를 찾지 못했습니다. OpenCode · Grok(맥 · 리눅스) 가운데 쓸 것을 먼저 까세요.', 'No agent to add was found. Install OpenCode or Grok (Mac and Linux) first.')}</p>
        : <div className="set-rows">{found.map((f) => (
          <SetRow key={f.name} ui="이 컴퓨터에서 찾음" item={f.name} name={<span className="ag-name"><AgentLogo agent={`x-${f.name}`} />{f.name}</span>} desc={ABOUT[f.name]?.()}>
            <Button sm data-ui="찾은 에이전트 추가" aria-label={t(`${f.name} 추가`, `Add ${f.name}`)} disabled={add.isPending} onClick={() => add.mutate(f.name)}>{add.isPending && add.variables === f.name ? t('더하는 중…', 'Adding…') : t('추가', 'Add')}</Button>
          </SetRow>
        ))}</div>}
      {add.error && <p className="error-text">{add.error.message}</p>}
    </Dialog>
  )
}
