// 설정 › 에이전트 › 에이전트 도구와 연결 › 대화가 쓰는 도구 (12/2 시안 「에이전트 설정 탭 넷」 4절).
// 표 하나(MCP 서버 | 어디서 도나 | 쓰는 대화 | 관리): 맨 위는 고정 줄 「앱 도구 (이 앱)」, 그 아래는 대화가 도는 컴퓨터의 Claude Code 사용자 MCP 서버.
// 쓰는 대화는 고르면 바로 적용(다음 차례부터), 더하기는 창, 제거는 휴지통(확인). 서버를 쓰는 맥은 서버의 목록 (서버 routes/agentMcp.ts)
import { CONV_KINDS } from '@rw/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { agentMcpApi, type AgentMcpList, type AgentMcpServer, type McpUse } from './api'
import { askConfirm } from './askText'
import { ROLE } from './ClaudeAccountsSettings'
import { Dialog } from './dialogs'
import { HintBox } from './AgentAccountAdd'
import { t, HERE } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'

const USE_NAME = (u: McpUse): string => u === 'all' ? t('모든 대화', 'All conversations') : u === 'off' ? t('쓰지 않음', 'Not used') : ROLE[u]()[0]
const USES: McpUse[] = ['all', ...CONV_KINDS, 'off']

export function AgentMcpTable({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const q = useQuery({ queryKey: qk.agentMcp, queryFn: agentMcpApi.list })
  const [err, setErr] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const done = (v: AgentMcpList) => { setErr(null); client.setQueryData(qk.agentMcp, v) }
  const fail = (e: Error) => setErr(e.message)
  const use = useMutation({ mutationFn: ({ name, u }: { name: string; u: McpUse }) => agentMcpApi.setUse(name, u), onSuccess: done, onError: fail })
  const add = useMutation({ mutationFn: agentMcpApi.add, onSuccess: (v, b) => { done(v); setAdding(false); onSaved(t(`MCP 서버 「${b.name}」를 더했습니다. 다음 차례부터 붙습니다`, `Added the MCP server "${b.name}". It is attached from the next turn`)) }, onError: fail })
  const drop = useMutation({ mutationFn: agentMcpApi.remove, onSuccess: (v, name) => { done(v); onSaved(t(`MCP 서버 「${name}」를 제거했습니다`, `Removed the MCP server "${name}"`)) }, onError: fail })
  const remove = async (s: AgentMcpServer) => {
    if (!await askConfirm({ title: t(`MCP 서버 「${s.name}」를 제거할까요?`, `Remove the MCP server "${s.name}"?`), hint: t('Claude Code 설정에서 그 서버와 열쇠를 지웁니다. 터미널의 Claude Code에서도 빠집니다. 대화와 기록은 그대로입니다.', 'Deletes the server and its keys from the Claude Code settings, so terminal Claude Code loses it too. Conversations and records stay.'), ok: t('삭제', 'Delete') })) return
    drop.mutate(s.name)
  }
  const v = q.data
  const edit = !!v?.canEdit
  return (<>
    <h3 className="set-h3">{t('대화가 쓰는 도구', 'Tools conversations use')}</h3>
    <p className={q.error ? 'error-text' : 'set-desc'}>{q.error?.message ?? (v?.place
      ? t(`대화가 서버(${v.place.server})에서 돌아 서버의 MCP 서버입니다. Claude 대화에 붙고, 쓰는 대화를 바꾸면 다음 차례부터 먹습니다.`, `Conversations run on the server (${v.place.server}), so these are the server's MCP servers. They attach to Claude conversations; a change applies from the next turn.`)
      : t(`앱 안 Claude 대화가 쓰는 MCP 서버입니다. ${HERE.ko}의 Claude Code 설정에 등록된 것을 쓰고, 쓰는 대화를 바꾸면 다음 차례부터 먹습니다.`, `MCP servers that Claude conversations in the app use, as registered in Claude Code on ${HERE.en}. A change applies from the next turn.`))}</p>
    <div className="ag-table-box" data-ui="대화가 쓰는 도구">
      <table className="ag-table ag-mcp">
        <thead><tr><th>{t('MCP 서버', 'MCP server')}</th><th>{t('어디서 도나', 'Runs')}</th><th>{t('쓰는 대화', 'Used by')}</th><th className="ag-manage">{t('관리', 'Manage')}</th></tr></thead>
        <tbody>
          <tr data-ui="MCP 서버 줄" data-ui-item={t('앱 도구', 'App tools')}>
            <td><span className="set-name">{t('앱 도구 (이 앱)', 'App tools (this app)')}</span><span className="ag-cell-sub">{t('노트 · 기록 · 흐름 · 맡긴 일', 'Notes, records, flows, tasks')}</span></td>
            <td data-label={t('어디서 도나', 'Runs')}>{t('대화가 도는 컴퓨터', 'The computer the conversation runs on')}</td>
            <td data-label={t('쓰는 대화', 'Used by')}>{t('모든 대화', 'All conversations')}</td>
            <td className="ag-manage"><span className="muted">{t('고정', 'Fixed')}</span></td>
          </tr>
          {v?.servers.map((s) => (
            <tr key={s.name} data-ui="MCP 서버 줄" data-ui-item={s.name}>
              <td><span className="set-name">{s.name}</span>{s.keys.length > 0 && <div className="ag-cell-sub">{t(`열쇠 ${s.keys.join(' · ')}`, `Keys ${s.keys.join(', ')}`)}</div>}</td>
              <td data-label={t('어디서 도나', 'Runs')}>{s.where || '—'} · {s.type === 'stdio' ? t('명령', 'command') : t('주소', 'URL')}</td>
              <td data-label={t('쓰는 대화', 'Used by')}>
                <Select value={s.use} disabled={use.isPending} aria-label={t(`${s.name}를 쓰는 대화`, `Conversations using ${s.name}`)} onChange={(e) => { const u = USES.find((x) => x === e.target.value); if (u) use.mutate({ name: s.name, u }) }}>
                  {USES.map((u) => <option key={u} value={u}>{USE_NAME(u)}</option>)}
                </Select>
              </td>
              <td className="ag-manage">{edit && <button className="icon-btn" data-ui="MCP 서버 제거" data-tip={t('서버 제거', 'Remove server')} aria-label={t(`${s.name} 제거`, `Remove ${s.name}`)} disabled={drop.isPending} onClick={() => void remove(s)}>{Icon.trash}</button>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={4}>
          {edit ? <button className="btn" data-ui="MCP 서버 추가" onClick={() => setAdding(true)}>{t('＋ MCP 서버 추가', '＋ Add MCP server')}</button>
            : v && <span className="muted">{t('이 컴퓨터에 Claude Code가 없어 MCP 서버를 더하지 못합니다.', 'Claude Code is not on this computer, so MCP servers cannot be added.')}</span>}
          {err && <span className="error-text"> {err}</span>}
        </td></tr></tfoot>
      </table>
    </div>
    {adding && <AddMcpDialog busy={add.isPending} server={v?.place?.server} onClose={() => setAdding(false)} onAdd={(b) => add.mutate(b)} />}
  </>)
}

type Way = 'command' | 'url'
interface KeyRow { name: string; value: string }

/** 더하기 창: 이름 · 명령이나 주소 · 열쇠(명령이면 환경 변수, 주소면 머리) · 쓰는 대화 */
function AddMcpDialog({ busy, server, onAdd, onClose }: { busy: boolean; server?: string; onAdd(b: { name: string; command?: string; url?: string; keys: KeyRow[]; use: McpUse }): void; onClose(): void }) {
  const [name, setName] = useState('')
  const [way, setWay] = useState<Way>('command')
  const [target, setTarget] = useState('')
  const [keys, setKeys] = useState<KeyRow[]>([])
  const [use, setUse] = useState<McpUse>('all')
  const nameOk = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(name)
  const urlOk = way === 'command' || /^https?:\/\/\S+$/.test(target.trim())
  const keysOk = keys.every((k) => /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(k.name) && !!k.value)
  const ok = nameOk && !!target.trim() && urlOk && keysOk && !busy
  const setKey = (i: number, patch: Partial<KeyRow>) => setKeys(keys.map((k, j) => (j === i ? { ...k, ...patch } : k)))
  const add = () => { if (ok) onAdd({ name, ...(way === 'command' ? { command: target.trim() } : { url: target.trim() }), keys, use }) }
  return (
    <Dialog title={t('MCP 서버 추가', 'Add MCP server')} ui="MCP 서버 추가" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t('취소', 'Cancel')}</button>
      <button className="btn primary" disabled={!ok} onClick={add}>{t('추가', 'Add')}</button>
    </>}>
      <p className="set-desc">{server ? t(`서버(${server})의 Claude Code 설정에 더합니다.`, `Adds it to Claude Code's settings on the server (${server}).`) : t(`${HERE.ko}의 Claude Code 설정에 더합니다. 터미널의 Claude Code에서도 보입니다.`, `Adds it to Claude Code's settings on ${HERE.en}. Terminal Claude Code sees it too.`)}</p>
      <label className="field"><span>{t('이름', 'Name')}</span>
        <input autoFocus value={name} maxLength={40} placeholder="github" aria-label={t('서버 이름', 'Server name')} onChange={(e) => setName(e.target.value.trim())} />
      </label>
      <Segmented small role="radiogroup" aria-label={t('도는 방식', 'How it runs')} data-ui="도는 방식">
        {(['command', 'url'] as const).map((w) => <button key={w} type="button" role="radio" aria-checked={way === w} className={way === w ? 'on' : ''} onClick={() => setWay(w)}>{w === 'command' ? t('명령', 'Command') : t('주소', 'URL')}</button>)}
      </Segmented>
      <label className="field"><span>{way === 'command' ? t('명령 (이 컴퓨터에서 띄움)', 'Command (started on this computer)') : t('주소 (HTTP)', 'URL (HTTP)')}</span>
        <input value={target} placeholder={way === 'command' ? 'npx -y @modelcontextprotocol/server-github' : 'https://example.com/mcp'} aria-label={way === 'command' ? t('명령', 'Command') : t('주소', 'URL')} onChange={(e) => setTarget(e.target.value)} />
      </label>
      {keys.map((k, i) => (
        <div key={i} className="field ag-mcp-key">
          <span>{way === 'command' ? t('열쇠 (환경 변수)', 'Key (environment variable)') : t('열쇠 (머리)', 'Key (header)')}</span>
          <input value={k.name} placeholder={way === 'command' ? 'GITHUB_TOKEN' : 'Authorization'} aria-label={t('열쇠 이름', 'Key name')} onChange={(e) => setKey(i, { name: e.target.value.trim() })} />
          <input type="password" value={k.value} autoComplete="off" aria-label={t('열쇠 값', 'Key value')} onChange={(e) => setKey(i, { value: e.target.value })} />
          <button type="button" className="icon-btn" aria-label={t('열쇠 제거', 'Remove key')} data-tip={t('열쇠 제거', 'Remove key')} onClick={() => setKeys(keys.filter((_, j) => j !== i))}>{Icon.x}</button>
        </div>
      ))}
      {keys.length < 10 && <button type="button" className="a" data-ui="열쇠 더하기" onClick={() => setKeys([...keys, { name: '', value: '' }])}>{t('＋ 열쇠', '＋ Key')}</button>}
      <label className="field"><span>{t('쓰는 대화', 'Used by')}</span>
        <Select value={use} onChange={(e) => { const u = USES.find((x) => x === e.target.value); if (u) setUse(u) }}>
          {USES.map((u) => <option key={u} value={u}>{USE_NAME(u)}</option>)}
        </Select>
      </label>
      <HintBox>{t('열쇠는 Claude Code 설정에 남고(이 컴퓨터에만) 화면에는 이름만 보입니다. 서버의 도구는 어느 권한 단계에서든 처음 쓸 때 묻고, 대화에서 「늘 허락」하면 그 대화에서는 묻지 않습니다.', 'Keys stay in Claude Code\'s settings (on this computer only); the screen shows their names only. At any permission level the server\'s tools ask on first use; "Always" in a conversation stops asking there.')}</HintBox>
    </Dialog>
  )
}
