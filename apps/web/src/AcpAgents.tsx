// 고른 기기의 에이전트 (12/14 사용자 결정 「에이전트 추가 · 삭제」, 12/30 이름 「{기기}의 에이전트」, 옛 이름 「맡길 에이전트」): 설정 › 에이전트 › 에이전트 계정에서 계정 표 바로 아래, 같은 기기를 본다.
// 대화 · 단체방 · 검토를 하는 에이전트와 그 기기의 설치 · 연결을 보이고, 사용자가 앱이 아는 ACP 에이전트를 그 기기에서 찾아 더하고 지운다(12/17: 직접 입력 칸 없이).
// 기본 제공(Claude · Codex · Antigravity)과 선택(Gemini CLI, API 키가 있을 때만 새 대화에)은 지우지 못한다 (12/30). 더한 것은 「연결 확인」(ACP 초기화 + 세션 열기)으로 로그인을 보고, Antigravity는 Google 줄(GoogleConnect.tsx)에서 본다
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ChatAgents } from '@rw/core/contract/agentChats'
import { agentChatsApi } from './api'
import { ANTIGRAVITY, useAgentKinds } from './AgentPick'
import { AgentLogo } from './agentLogos'
import { SetRow } from './parts/SetRow'
import { t } from './i18n'
import { qk } from './queries'
import { CopyCommandButton } from './CopyCommandButton'
import { Dialog } from './parts/Dialog'
import { Tag } from './parts/Tag'
import { Button } from './parts/Button'

type Row = ChatAgents['agents'][number]

const when = (iso: string) => { const d = new Date(iso); return d.toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }

/** 어느 기기의 표인가: here = 이 컴퓨터, server = 서버, other = 앱이 목록을 읽지 못하는 다른 기기. nameEn = 영어 문장 속의 이름 */
interface Device { at: 'here' | 'server' | 'other'; name: string; nameEn: string }

function Install({ a, d, onSaved }: { a: Row; d: Device; onSaved(m: string): void }) {
  if (a.installed) return <span><span className="g solved" aria-hidden /> {t('설치됨', 'Installed')}{a.version && <span className="muted"> {a.version}</span>}</span>
  const google = a.id === ANTIGRAVITY
  return <span>
    <span className="g blocked" aria-hidden /> {t(`${d.name}에 없음`, `Not on ${d.nameEn}`)}
    {d.at === 'here' && a.install && !google && <span className="ag-cell-sub"><code className="setup-cmd">{a.install}</code> <CopyCommandButton text={a.install} onSaved={onSaved} /></span>}
    {d.at === 'here' && (a.bundled || google) && <span className="ag-cell-sub">{google ? t('위 표의 「Google로 연결」', '"Connect Google" in the table above') : t('위 표 Codex 줄의 「ChatGPT로 연결」', '"Connect ChatGPT" in the Codex row above')}</span>}
  </span>
}

function Login({ a, checking, onCheck }: { a: Row; checking: boolean; onCheck(): void }) {
  const c = a.checked, gemini = a.id === 'gemini', added = a.custom && !a.builtin
  const state = !a.installed ? null : a.custom ? c?.state ?? null : gemini ? (a.existingOnly ? 'login' : 'ok') : a.login === true ? 'ok' : a.login === false ? 'login' : null
  const label = gemini && state ? (state === 'ok' ? t('API 키', 'API key') : t('API 키 없음', 'No API key'))
    : state === 'ok' ? (a.custom ? t('연결됨', 'Connected') : t('로그인됨', 'Signed in'))
    : state === 'login' ? t('로그인 필요', 'Sign-in needed')
    : state === 'error' ? t('연결 실패', 'Could not connect')
    : a.custom && a.installed ? t('확인 안 함', 'Not checked') : '—'
  return <span>
    {(state || a.installed) && <span className={`g ${state === 'ok' ? 'solved' : state ? 'blocked' : 'none'}`} aria-hidden />} {label}
    {gemini && state === 'login' && <span className="ag-cell-sub">{t('이미 있는 대화만 잇습니다. 새 대화에는 Gemini API 키가 필요합니다', 'Only existing conversations continue. New ones need a Gemini API key')}</span>}
    {added && c && <span className="muted"> · {when(c.at)}</span>}
    {added && state === 'login' && <span className="ag-cell-sub">{t(`터미널에서 ${a.command?.split(' ')[0] ?? a.name} 명령을 한 번 열어 로그인하세요`, `Open ${a.command?.split(' ')[0] ?? a.name} once in a terminal and sign in`)}</span>}
    {added && state === 'error' && c?.error && <span className="ag-cell-sub">{c.error}</span>}
    {added && a.installed && <span className="ag-cell-sub"><Button sm data-ui="에이전트 연결 확인" disabled={checking} onClick={onCheck}>{checking ? t('확인하는 중…', 'Checking…') : t('연결 확인', 'Check connection')}</Button></span>}
  </span>
}

export function AcpAgents({ onSaved, ...d }: Device & { onSaved(message: string): void }) {
  const client = useQueryClient()
  const kinds = useAgentKinds(d.at !== 'server')
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: qk.agentKinds })
  const check = async (id: string) => {
    setChecking(id); setErr(null)
    try { const r = await agentChatsApi.acpCheck(id, d.at === 'server'); await refresh(); if (r.state === 'ok') onSaved(t('연결을 확인했습니다', 'Connection checked')) }
    catch (e) { setErr(String(e instanceof Error ? e.message : e)) } finally { setChecking(null) }
  }
  const remove = async (a: Row) => {
    try { await agentChatsApi.acpRemove(a.id, d.at === 'server'); await refresh(); onSaved(t(`${a.name} 에이전트를 삭제했습니다. 다시 더하면 그 대화도 이어 갑니다`, `Removed ${a.name}. Add it again to continue its conversations`)) } catch (e) { setErr(String(e instanceof Error ? e.message : e)) }
  }
  return (<>
    <h3 className="set-h3">{t(`${d.name}의 에이전트`, `Agents on ${d.nameEn}`)}</h3>
    <p className="set-desc">{d.at === 'other' ? t(`${d.name}의 에이전트는 그 기기의 앱에서 보고 더합니다.`, `See and add the agents of ${d.nameEn} in the app on that device.`)
      : t(`${d.name}에서 대화 · 단체방 · 검토를 하는 AI 프로그램입니다. 설치와 로그인을 마치면 고를 수 있습니다.`, `AI programs that run conversations, the group room and reviews on ${d.nameEn}. Pick them once they are installed and signed in.`)}</p>
    {d.at !== 'other' && <div className="ag-table-box" data-ui="기기의 에이전트">
      <table className="ag-table">
        <thead><tr><th>{t('에이전트', 'Agent')}</th><th>{t('설치', 'Install')}</th><th>{t('연결', 'Connection')}</th><th className="ag-manage">{t('관리', 'Manage')}</th></tr></thead>
        <tbody>
          {!kinds ? <tr><td colSpan={4} className="muted">{t('읽는 중…', 'Reading…')}</td></tr> : kinds.map((a) => (
            <tr key={a.id} data-ui="에이전트 줄" data-ui-item={a.name}>
              <td>
                <span className="ag-name"><AgentLogo agent={a.id} /><b>{a.name}</b>{a.custom && !a.builtin ? <Tag line>{t('추가함', 'Added')}</Tag> : a.id === 'gemini' ? <Tag>{t('선택', 'Optional')}</Tag> : <Tag>{t('기본 제공', 'Built-in')}</Tag>}</span>
              </td>
              <td><Install a={a} d={d} onSaved={onSaved} /></td>
              <td className={a.installed || a.checked ? undefined : 'ag-nothing'}><Login a={a} checking={checking === a.id} onCheck={() => void check(a.id)} /></td>
              <td className="ag-manage">{a.custom && !a.builtin && <Button data-ui="에이전트 삭제" aria-label={t(`${a.name} 삭제`, `Delete ${a.name}`)} onClick={() => void remove(a)}>{t('삭제', 'Delete')}</Button>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={4}>
          <Button data-ui="에이전트 추가" onClick={() => setAdding(true)}>{t(`＋ ${d.name}에 에이전트 추가`, `＋ Add agent on ${d.nameEn}`)}</Button>
          {err && <span className="error-text"> {err}</span>}
        </td></tr></tfoot>
      </table>
    </div>}
    {adding && <AddAcpDialog d={d} onClose={() => setAdding(false)} onAdded={async (id, name) => {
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
function AddAcpDialog({ d, onClose, onAdded }: { d: Device; onClose(): void; onAdded(id: string, name: string): void }) {
  const q = useQuery({ queryKey: ['acp-found', d.at], queryFn: () => agentChatsApi.acpFound(d.at === 'server'), staleTime: 0 })
  const found = q.data?.found ?? []
  const add = useMutation({ mutationFn: (name: string) => agentChatsApi.acpAdd({ name }, d.at === 'server'), onSuccess: (_r, name) => onAdded(`x-${name}`, name) })
  return (
    <Dialog title={t('에이전트 추가', 'Add agent')} onClose={onClose} footer={<Button onClick={onClose}>{t('닫기', 'Close')}</Button>}>
      <p className="set-desc">{t(`${d.name}에 깔린 에이전트입니다. 로그인은 터미널에서 미리 해 둡니다. 앱은 키나 토큰을 받지 않습니다.`, `Agents installed on ${d.nameEn}. Sign in to them in a terminal beforehand. The app never receives keys or tokens.`)}</p>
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
