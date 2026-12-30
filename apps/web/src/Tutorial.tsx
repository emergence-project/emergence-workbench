// 시작하기 쪽 (#/start, 12/2 공개 배포 준비 PR C, 사용자 결정 「안 A + 안 B」 시안 C-tutorial after-a-1 · 2 · 4).
// 세 단계를 늘 줄 카드로 보이고 지금 위치를 표시한다(지금 단계 주황 점 · 마친 단계 청록 「됨」). 단계 버튼은 실제 화면으로 데려가고,
// 그 화면의 안내 카드(tutorialGuide.tsx)가 누를 곳을 짚는다. 마치면 이 쪽으로 돌아와 그 줄이 「됨」이 된다. 셋을 마치면 「준비됐습니다」
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, tutorialApi, type TutorialView } from './api'
import { rememberAgent } from './AgentPick'
import { ChatGptConnect } from './ChatGptConnect'
import { flash } from './flash'
import { t } from './i18n'
import { qk } from './queries'
import { go } from './router'
import { replayTutorial, skipTutorial, startTutorialStep, useTutorialLogin, useTutorial, type TutorialStep } from './tutorialGuide'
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

export function TutorialPage() {
  const client = useQueryClient()
  const tut = useTutorial(true).data
  const connected = useTutorialLogin()
  const [picked, setPicked] = useState(false)
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<TutorialView | void>) => {
    setBusy(true)
    try { const v = await f(); if (v) client.setQueryData(qk.tutorial, v) } catch (e) { flash(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const login = !!connected
  const folder = !!tut?.folder
  const asked = !!tut?.ask?.answer
  const now: TutorialStep | null = !login ? 'login' : !folder ? 'folder' : !asked ? 'ask' : null
  const state = (s: TutorialStep) => (s === now ? 'now' : (s === 'login' ? login : s === 'folder' ? folder : asked) ? 'done' : 'later')
  const ended = tut?.state === 'done' || (!!tut && now === null)
  const skipped = tut?.state === 'skipped'
  const step = (s: TutorialStep, label: string) => s === now && !skipped
    ? <Button primary data-ui="시작하기 단계 버튼" data-ui-item={s} disabled={busy || !tut} onClick={() => void run(() => startTutorialStep(s, tut))}>{label}</Button>
    : undefined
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
                ? t('로그인 · 폴더 · 첫 질문까지 마쳤습니다. 중앙이 프로젝트의 지침과 라이브러리를 이어서 정하게 도와줍니다.', 'Sign-in, folder and first question are done. Central helps you set up the project guidance and the library next.')
                : skipped ? t('건너뛴 안내입니다. 처음부터 다시 볼 수 있습니다.', 'You skipped this guide. You can start it again from the beginning.')
                : t('세 단계로 에이전트와 함께 쓰는 법을 봅니다. 몇 분이면 됩니다.', 'Three steps show how to work with the agent. It takes a few minutes.')}</p>
            </div>
            <div className="set-rows tut-steps" data-ui="시작하기 단계">
              <StepRow n={1} name={t('AI 연결', 'Connect AI')} state={state('login')} ui="AI 연결 단계" action={step('login', t('계정 설정', 'Account settings'))}>
                {connected
                  ? <>{[connected.id === 'codex' ? 'ChatGPT · Codex' : 'Claude', connected.email, connected.plan].filter(Boolean).join(' · ')}
                    {connected.id === 'codex' && !ended && !skipped && <div><Button sm disabled={busy || picked} onClick={() => void run(async () => {
                      const prefs = await api.saveAgentSettings({ agent: 'codex' })
                      client.setQueryData(qk.agentSettings, prefs)
                      rememberAgent('codex')
                      client.setQueryData(qk.aiKey, await api.useAi('chatgpt'))
                      setPicked(true)
                      flash(t('새 대화와 노트 질문에 Codex를 사용합니다.', 'Codex will handle new conversations and note questions.'))
                    })}>{picked ? t('Codex 사용 중', 'Using Codex') : t('새 대화와 노트 질문에 Codex 사용', 'Use Codex for new chats and note questions')}</Button></div>}</>
                  : <>{t('ChatGPT는 별도 API 키 없이 브라우저에서 로그인하세요. Claude는 계정 설정에서 연결하세요.', 'Sign in to ChatGPT in the browser without an API key. For Claude, open Account settings.')}
                    {!skipped && !ended && <div><ChatGptConnect onDone={() => {
                      void client.invalidateQueries({ queryKey: qk.agentKinds })
                      void client.invalidateQueries({ queryKey: qk.codexAccounts })
                    }} /></div>}</>}
              </StepRow>
              <StepRow n={2} name={t('폴더 고르기', 'Choose a folder')} state={state('folder')} ui="폴더 고르기 단계" action={step('folder', t('폴더 고르기', 'Choose a folder'))}>
                {tut?.folder
                  ? <>{tut.folder.title} · {t(`노트 ${tut.folder.notes}개`, `${tut.folder.notes} ${tut.folder.notes === 1 ? 'note' : 'notes'}`)}{tut.folder.example && t(' · 예제 노트를 만들었습니다', ' · a sample note was made')}</>
                  : t('연구 파일이 있는 폴더 하나를 고릅니다. 파일은 옮기지 않고 그 안에 workbench/ 폴더 하나만 더합니다.', 'Pick one folder with your research files. Nothing is moved; only a workbench/ folder is added inside.')}
              </StepRow>
              <StepRow n={3} name={t('질문 남기기', 'Leave a question')} state={state('ask')} ui="질문 남기기 단계" action={step('ask', tut?.ask ? t('노트 열기', 'Open the note') : t('질문 남기기', 'Leave a question'))}>
                {asked && tut?.ask
                  ? t(`에이전트가 「${tut.note?.title ?? tut.ask.title}」의 질문에 답했습니다.`, `The agent answered your question in "${tut.note?.title ?? tut.ask.title}".`)
                  : tut?.ask ? t('남긴 질문에 에이전트가 답을 쓰는 중입니다.', 'The agent is writing an answer to your question.')
                  : t('노트의 한 곳에 질문을 남기면 에이전트가 읽고 그 옆에 답합니다.', 'Leave a question on a spot in a note; the agent reads it and answers beside it.')}
              </StepRow>
            </div>
            {skipped && <div><Button primary data-ui="시작하기 다시 보기" disabled={busy} onClick={() => void run(replayTutorial)}>{t('처음부터 다시 보기', 'Start over')}</Button></div>}
            {ended && <>
              <div className="tut-acts">
                <Button primary data-ui="중앙과 이어서 정하기" disabled={busy} onClick={() => void run(async () => { const { chat } = await tutorialApi.central(); void client.invalidateQueries({ queryKey: qk.agentChats }); go({ page: 'agent', id: chat.id }) })}>{t('중앙과 이어서 정하기', 'Continue with Central')}</Button>
                {tut?.folder && <Button data-ui="시작하기 프로젝트 열기" onClick={() => go({ page: 'overview', rid: tut.folder!.rid })}>{t(`${tut.folder.title} 열기`, `Open ${tut.folder.title}`)}</Button>}
                <Button data-ui="시작하기 홈으로" onClick={() => go({ page: 'home' })}>{t('홈으로', 'Go to Home')}</Button>
              </div>
              <div className="tut-next">
                <h2 className="set-h3">{t('다음에 해 볼 것', 'Try next')}</h2>
                <ul>
                  <li>{t('노트 맡기기: 오른쪽 레일의 ✦ 에이전트 대화에 할 일을 적습니다', 'Hand off a note: write the task in the ✦ agent conversation on the right rail')}</li>
                  <li>{t('앱 알아보기: 레일 › 앱 문서 › ', 'Learn the app: Rail › App docs › ')}<TextButton className="in-text" onClick={() => go({ page: 'about' })}>{t('앱 소개', 'About this app')}</TextButton></li>
                </ul>
              </div>
            </>}
            <p className="muted tut-foot">{t('이 안내는 설정 › 앱 기본정보 › 시작하기에서 다시 볼 수 있습니다.', 'You can see this guide again in Settings › About this app › First steps.')}</p>
          </div>
        </div>
      </section>
    </main>
  )
}
