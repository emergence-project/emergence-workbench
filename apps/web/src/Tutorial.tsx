import { ExampleProject } from './AgentTour'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, api, tutorialApi, type AgentKind, type TutorialView } from './api'
import { rememberRecordAgent } from './RecordComposer'
import { agentName, rememberAgent, useAgentPrefs } from './AgentPick'
import { AgentLogo } from './agentLogos'
import { ChatGptConnect } from './ChatGptConnect'
import { flash } from './flash'
import { t } from './i18n'
import { qk } from './queries'
import { go } from './router'
import { openAgentLogin, replayTutorial, skipTutorial, startTour, useTutorialAgents, useTutorial, useTutorialStep } from './tutorialGuide'
import { Button, TextButton } from './parts/Button'
import { PaneHead } from './parts/PageHead'

/** 줄 하나: 점(마침 청록 · 지금 주황 · 남음 회색) · 번호와 이름 · 설명 · 오른쪽 행동 (설정 › 계정 「시작 준비」 줄과 같은 부품) */
function StepRow({ n, name, state, children, action, ui }: { n: number; name: string; state: 'done' | 'now' | 'later'; children: ReactNode; action?: ReactNode; ui: string }) {
  const label = state === 'done' ? t('됨', 'Done') : state === 'now' ? t('지금 단계', 'Current step') : t('남은 단계', 'Later')
  return (
    <div className={`setup-row tut-row is-${state}`} data-ui={ui}>
      <span className={`g ${state === 'done' ? 'solved' : state === 'now' ? 'blocked' : 'none'}`} role="img" aria-label={label} title={label} />
      <div className="setup-main">
        <div className="set-name"><span className="tut-n">{n}</span>{name}</div>
        <div className="setup-desc">{children}</div>
      </div>
      {action && <div className="setup-act">{action}</div>}
    </div>
  )
}

const provider = (id: AgentKind) => id === 'codex' ? 'chatgpt' : null

export function TutorialPage() {
  const client = useQueryClient()
  const tut = useTutorial(true).data
  const kinds = useTutorialAgents()
  const agents = kinds?.filter(k => !k.existingOnly && k.installed && k.login)
  const catalog = useQuery({ queryKey: ['acp-found'], queryFn: () => agentChatsApi.acpFound() })
  const [target, setTarget] = useState<AgentKind>()
  const available: AgentKind[] = ['claude-code', 'codex', 'gemini', ...(catalog.data?.supported ?? []).map((name): AgentKind => `x-${name}`)]
  const found = (id: AgentKind) => catalog.data?.found.find(a => a.name === agentName(id))
  const current = kinds?.find(a => a.id === target)
  const prefs = useAgentPrefs()
  const ai = useQuery({ queryKey: qk.aiKey, queryFn: api.aiKey }).data
  const [error, setError] = useState('')
  const tried = useRef<AgentKind | null>(null)
  const [choosing, setChoosing] = useState(false)
  const selected = agents?.find(a => a.id === prefs?.agent)
  const connected = !choosing && selected && ai && (ai.key?.provider ?? null) === provider(selected.id) ? selected : undefined
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<TutorialView | void>) => {
    setBusy(true)
    try { const v = await f(); if (v) client.setQueryData(qk.tutorial, v) } catch (e) { flash(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const choose = useCallback(async (id: AgentKind) => {
    if (busy || !prefs || !ai) return
    setBusy(true)
    setError('')
    try {
      if ((ai.key?.provider ?? null) !== provider(id)) client.setQueryData(qk.aiKey, await api.useAi(provider(id)))
      if (prefs.agent !== id) {
        const saved = await api.saveAgentSettings({ agent: id })
        client.setQueryData(qk.agentSettings, saved)
        if (saved.agent !== id) throw new Error(t('기본 에이전트를 저장하지 못했습니다.', 'Could not save the default agent.'))
      }
      rememberAgent(id)
      rememberRecordAgent(id)
      setChoosing(false)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }, [ai, busy, client, prefs])
  const connectAdded = async (id: AgentKind) => {
    setBusy(true)
    setError('')
    try {
      if (!current) {
        const refreshed = await catalog.refetch()
        if (!refreshed.data?.found.some(a => a.name === agentName(id))) throw new Error(t('먼저 이 컴퓨터에 설치하세요.', 'Install the agent on this computer first.'))
        await agentChatsApi.acpAdd({ name: agentName(id) })
      }
      const result = await agentChatsApi.acpCheck(id)
      if (result.state === 'ok') await choose(id)
      else setError(result.error || t('터미널에서 로그인한 뒤 다시 확인하세요.', 'Sign in in a terminal and check again.'))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally {
      await client.invalidateQueries({ queryKey: qk.agentKindsHere })
      void catalog.refetch()
      setBusy(false)
    }
  }
  const only = agents?.length === 1 ? agents[0]?.id : undefined
  useEffect(() => {
    if (choosing || target || !only || !tut?.auto || tut.folder || !prefs || prefs.agent || !ai || ai.key || busy || tried.current === only) return
    tried.current = only
    void choose(only)
  }, [only, tut, prefs, ai, busy, choose, choosing, target])
  const login = !!connected
  const ended = tut?.state === 'done'
  const skipped = tut?.state === 'skipped'
  const step = useTutorialStep()
  useEffect(() => {
    if (login && tut?.state === 'open' && location.hash === '#/start?tour=1') startTour()
  }, [login, tut?.state])
  if (step === 'tour') return <ExampleProject />
  return (
    <main className="stage full" data-ui="시작하기">
      <section className="pane">
        <PaneHead ui="머리줄">
          <span className="crumb"><b>{t('시작하기', 'First steps')}</b></span>
          <span className="sp" />
          {tut?.state === 'open' && !ended && <TextButton data-ui="시작하기 건너뛰기" disabled={busy} onClick={() => void run(async () => { const v = await skipTutorial(); go({ page: 'home' }); return v })}>{t('건너뛰기', 'Skip')}</TextButton>}
        </PaneHead>
        <div className="scroll">
          <div className="page-body tut-page">
            <div>
              <h1 className="h-title">{ended ? t('준비됐습니다', 'You are ready') : t('시작하기', 'First steps')}</h1>
              <p className="h-sub">{ended
                ? t('이제 프로젝트를 만들거나 자유롭게 둘러보세요.', 'Create a project or explore on your own.')
                : t('에이전트를 고르고 대화하면서 앱을 둘러보세요. 프로젝트는 나중에 만들어도 됩니다.', 'Choose an agent to explore the app in conversation. Create a project when ready.')}</p>
            </div>
            <div className="set-rows tut-steps" data-ui="시작하기 단계">
              <StepRow n={1} name={t('에이전트 로그인', 'Agent sign-in')} state={login ? 'done' : 'now'} ui="AI 연결 단계">
                {connected
                  ? <>{[connected.id === 'codex' ? 'ChatGPT · Codex' : connected.name, connected.email, connected.plan].filter(Boolean).join(' · ')}
                    {!ended && !skipped && <TextButton disabled={busy} onClick={() => { setTarget(undefined); setChoosing(true) }}>{t('변경', 'Change')}</TextButton>}</>
                  : !ended && !skipped && <>
                    {t('새 대화와 노트 질문을 맡길 에이전트를 하나 고르세요.', 'Choose an agent for new conversations and note questions.')}
                    <div className="tut-agents">
                      {available.map(id => {
                        const a = kinds?.find(k => k.id === id)
                        const installed = a?.installed || !!found(id)
                        const ready = installed && a?.login
                        const status = ready ? t('연결됨', 'Connected') : !kinds || catalog.isLoading ? t('확인 중', 'Checking') : !installed ? t('설치 필요', 'Install first') : a?.custom || found(id) ? t('연결 확인', 'Check connection') : t('로그인 필요', 'Sign in')
                        return <Button lg key={id} disabled={busy || !prefs || !ai} on={target === id} aria-pressed={target === id} onClick={() => {
                          setTarget(id)
                          setError('')
                          if (ready) void choose(id)
                        }}>
                          <AgentLogo agent={id} /><span><span>{id === 'codex' ? 'ChatGPT · Codex' : agentName(id)}</span><small>{status}</small></span>
                        </Button>
                      })}
                    </div>
                    {catalog.isError && <TextButton onClick={() => void catalog.refetch()}>{t('추가 에이전트 다시 확인', 'Check additional agents again')}</TextButton>}
                    {target === 'codex' && !current?.login && <ChatGptConnect onDone={() => {
                      void client.invalidateQueries({ queryKey: qk.codexAccounts })
                      void client.invalidateQueries({ queryKey: qk.agentKindsHere })
                      void choose('codex')
                    }} />}
                    {(target === 'claude-code' || target === 'gemini') && !current?.login && <Button primary data-ui="시작하기 단계 버튼" data-ui-item="login" onClick={() => openAgentLogin(target)}>{t(`${agentName(target)} 로그인`, `Sign in to ${agentName(target)}`)}</Button>}
                    {target?.startsWith('x-') && !current?.login && <div>
                      {t(`${agentName(target)} CLI를 설치하고 터미널에서 로그인한 뒤 연결을 확인하세요.`, `Install the ${agentName(target)} CLI, sign in in a terminal and check the connection.`)}
                      <div><Button primary disabled={busy} onClick={() => void connectAdded(target)}>{t('연결 확인', 'Check connection')}</Button></div>
                    </div>}
                  </>}
                {error && <span className="error-text">{error}</span>}
              </StepRow>
              <StepRow n={2} name={t('함께 둘러보기', 'Guided tour')} state={ended ? 'done' : login ? 'now' : 'later'} ui="둘러보기 단계"
                action={connected && !ended && !skipped && <Button primary onClick={startTour}>{t('둘러보기 시작', 'Start tour')}</Button>}>
                {t('궁금한 점을 물으면 에이전트가 관련 화면을 열어 설명합니다.', 'Ask a question and your agent will open the relevant screen and explain it.')}
              </StepRow>
            </div>
            {(skipped || ended) && <Button data-ui="시작하기 다시 보기" disabled={busy} onClick={() => void run(replayTutorial)}>{t('처음부터 다시 보기', 'Start over')}</Button>}
            {ended && <Button data-ui="중앙과 이어서 정하기" onClick={() => void run(async () => { const { chat } = await tutorialApi.central(); void client.invalidateQueries({ queryKey: qk.agentChats }); go({ page: 'agent', id: chat.id }) })}>{t('중앙과 이어서 정하기', 'Continue with Central')}</Button>}
            {ended && <Button data-ui="시작하기 홈으로" onClick={() => go({ page: 'home' })}>{t('홈으로', 'Go home')}</Button>}
          </div>
        </div>
      </section>
    </main>
  )
}
