// 설정 › 에이전트 › 환경 › 도구 (명세 138 「바꿀 것」 2의 표): 이 환경의 대화가 쓰는 앱 도구 · 터미널 읽기 · MCP 서버.
// 누르면 바로 저장한다. 터미널 읽기는 이 컴퓨터의 설정(terminalOff), MCP 서버는 대화가 도는 컴퓨터의 값이다 (서버 agentMcp.ts · routes/agentMcp.ts)
import { readsTerminal, type ChatEnv } from '@rw/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { agentMcpApi, api } from './api'
import { byName } from './EnvNetwork'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { FindBox } from './parts/FindBox'
import { LowSetRow, Switch } from './parts/SetRow'
import { qk } from './queries'
import { href } from './router'

/** 터미널 읽기의 이름. MCP 서버의 이름에는 빈칸이 없어 겹치지 않는다 */
const TERMINAL = 'app terminal'
/** 이보다 많으면 찾기 입력란을 둔다 (폴더 목록과 같은 수) */
const FIND_FROM = 8

export function EnvTools({ env }: { env: ChatEnv }) {
  const client = useQueryClient()
  // 켜진 것이 앞. 누를 때 줄이 움직이지 않게 차례는 창을 열 때의 값으로 정한다. undefined = 닫힘
  const [first, setFirst] = useState<string[]>(), [find, setFind] = useState('')
  const mcp = useQuery({ queryKey: qk.agentMcp, queryFn: agentMcpApi.list })
  const settings = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const set = useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => {
      if (id === TERMINAL) client.setQueryData(qk.agentSettings, await api.saveAgentSettings({ terminalOff: { [env]: !on } }))
      else client.setQueryData(qk.agentMcp, await agentMcpApi.setEnv(id, env, on))
    },
    // 입력란의 / 메뉴도 이 환경의 서버만 보인다 (ChatComposer.tsx)
    onSuccess: () => client.invalidateQueries({ queryKey: ['agent-extras'] }),
  })
  const used = (mcp.data?.servers ?? []).filter((s) => s.envs?.includes(env)).map((s) => s.name)
  const servers = [...(mcp.data?.servers ?? [])].sort((a, b) => Number(first?.includes(b.name)) - Number(first?.includes(a.name)) || byName(a.name, b.name))
  const terminal = !!settings.data && readsTerminal(settings.data, env)
  const rows = [
    { name: t('앱 도구', 'App tools'), desc: t('노트 · 기록 · 작업', 'Notes, records, tasks'), icon: Icon.outputs, value: t('늘 켜짐', 'Always on'), on: true },
    ...(settings.data ? [{ id: TERMINAL, name: t('터미널 출력 읽기', 'Read the terminal'), desc: t('프로젝트 터미널의 최근 출력', "Latest output of the project's terminal"), icon: Icon.terminal, on: terminal }] : []),
    ...servers.map((s) => ({ id: s.name, name: s.name, desc: [s.where, s.type === 'stdio' ? t('명령', 'command') : t('주소', 'URL')].filter(Boolean).join(' · '), icon: Icon.link, value: 'MCP', on: used.includes(s.name) })),
  ]
  const shown = rows.filter((r) => `${r.name} ${r.desc}`.toLowerCase().includes(find.trim().toLowerCase()))
  const failed = (mcp.error ?? settings.error)?.message
  const summary = [t('앱 도구', 'App tools'), terminal && t('터미널 출력 읽기', 'Read the terminal'), used.length > 0 && t(`MCP 서버 ${used.length}`, `MCP servers ${used.length}`)].filter(Boolean).join(' · ')
  const server = mcp.data?.place?.server
  return <>
    <h3 className="set-h3">{t('도구', 'Tools')}</h3>
    <div className="set-rows ap-list env-list">
      <button type="button" className="ap-row" data-ui="도구 줄" onClick={() => { setFind(''); set.reset(); setFirst(used) }}>
        <span className="ap-main">
          <span className="set-name">{t('대화가 쓰는 도구', 'Tools conversations use')}</span>
          <span className="muted ap-sub">{failed ?? (mcp.data && settings.data ? summary : t('읽는 중…', 'Loading…'))}</span>
        </span>
        <span className="ico ap-go" aria-hidden>{Icon.forward}</span>
      </button>
    </div>
    {first && <Dialog title={t('도구', 'Tools')} ui="도구" onClose={() => setFirst(undefined)} footer={<>
      <span className="env-extra"><TextButton href={href({ page: 'settings', part: 'agents', sub: 'tools' })}>{t('MCP 서버 관리 ›', 'Manage MCP servers ›')}</TextButton></span>
      <Button onClick={() => setFirst(undefined)}>{t('닫기', 'Close')}</Button>
    </>}>
      <div className="env-net"><p className="set-desc">{t('다음 지시부터 바뀝니다. MCP 서버는 Claude 대화에만 붙습니다.', 'Applies from your next message. MCP servers attach to Claude conversations only.')}{server && ` ${t(`대화가 서버(${server})에서 돌아 서버의 MCP 서버입니다.`, `Conversations run on the server (${server}), so these are its MCP servers.`)}`}</p>
      {(set.error?.message ?? failed) && <p className="error-text" role="alert">{set.error?.message ?? failed}</p>}
      <div className="set-rows low env-list" data-ui="도구 목록">
        {rows.length > FIND_FROM && <div className="set-find"><FindBox slash={false} className="set-find-box" value={find} placeholder={t('도구 찾기', 'Find a tool')} aria-label={t('도구 찾기', 'Find a tool')} data-ui="도구 찾기" onChange={(e) => setFind(e.target.value)} /></div>}
        <div className="set-scroll">
          {shown.map((r) => <LowSetRow key={r.name} ui="환경의 도구" item={r.name} icon={<span className="ico" aria-hidden>{r.icon}</span>} name={r.name} desc={r.desc} value={'value' in r ? r.value : ''}>
            {'id' in r && r.id && <Switch on={r.on} label={r.name} disabled={set.isPending} onChange={(on) => set.mutate({ id: r.id, on })} />}
          </LowSetRow>)}
          {!shown.length && <p className="muted set-low-none">{t('맞는 도구가 없습니다', 'No matching tools')}</p>}
        </div>
      </div></div>
    </Dialog>}
  </>
}
