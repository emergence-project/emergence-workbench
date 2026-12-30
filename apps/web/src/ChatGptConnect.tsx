import type { CodexStatus } from '@rw/core/contract/settings'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { askPassword } from './appPassword'
import { AgentLogo } from './agentLogos'
import { t } from './i18n'
import { qk } from './queries'
import { Button } from './parts/Button'

const mb = (n: number) => `${Math.round(n / 1024 / 1024)}MB`

/** 단계 글: 받는 중 n% · 로그인 기다리는 중 · 준비됨 */
function codexLine(s: CodexStatus | undefined): string {
  if (!s) return t('확인하는 중…', 'Checking…')
  if (s.busy?.step === 'install') return s.busy.total
    ? t(`Codex 받는 중 ${Math.floor(s.busy.received / s.busy.total * 100)}% (${mb(s.busy.received)} / ${mb(s.busy.total)})`, `Downloading Codex ${Math.floor(s.busy.received / s.busy.total * 100)}% (${mb(s.busy.received)} / ${mb(s.busy.total)})`)
    : t('Codex 받는 중…', 'Downloading Codex…')
  if (s.busy?.step === 'login') return t('브라우저에서 ChatGPT 계정으로 로그인해 주세요. 로그인하면 여기로 돌아옵니다.', 'Sign in with your ChatGPT account in the browser. This continues once you are signed in.')
  if (s.installed && s.login) return t(`준비됨 (${s.version ?? 'Codex'}, ChatGPT 로그인됨)`, `Ready (${s.version ?? 'Codex'}, signed in to ChatGPT)`)
  if (s.installed) return t(`Codex 있음 (${s.version ?? '버전 모름'}). ChatGPT 로그인이 남았습니다.`, `Codex installed (${s.version ?? 'unknown version'}). ChatGPT sign-in remains.`)
  return t('처음 한 번 Codex(OpenAI가 내는 프로그램, 약 180MB)를 받습니다.', 'The first time, Codex (a program from OpenAI, about 180 MB) is downloaded.')
}

/**
 * "ChatGPT로 연결" 하나로 (11/8): Codex가 없으면 받고 → 로그인이 안 됐으면 브라우저 로그인.
 * 설정 › 에이전트 › 계정 Codex 「이 컴퓨터」 줄에 있다 (11/20 사용자 "옮기자": 같은 ~/.codex 로그인이라 옛 설정 › 에이전트의 연결과 한 줄로).
 * 서버는 시작만 하고 바로 돌려주므로 진행 중에는 상태를 1.5초마다 다시 읽는다.
 */
export function ChatGptConnect({ onDone }: { onDone(): void }) {
  const [going, setGoing] = useState(false)
  const tried = useRef<{ install?: boolean; login?: boolean }>({})
  const status = useQuery({
    queryKey: qk.codex, queryFn: api.codexStatus,
    refetchInterval: (q) => (going || q.state.data?.busy ? 1500 : false),
  })
  const client = useQueryClient()
  const start = useMutation({
    // 받기에는 묻지 않고, 로그인을 시작할 때 앱 비밀번호를 묻는다. 취소하면 거기서 멈춘다
    mutationFn: async (step: 'install' | 'login') => {
      if (step === 'install') return api.installCodex()
      let s: CodexStatus | undefined
      await askPassword({
        title: t('ChatGPT로 로그인할까요?', 'Sign in with ChatGPT?'), ok: t('로그인', 'Sign in'), kept: t('로그인하지 않았습니다.', 'You were not signed in.'),
        hint: t('브라우저가 열리면 ChatGPT 계정으로 로그인합니다.', 'When the browser opens, sign in with your ChatGPT account.'),
        run: async (password) => { s = await api.loginCodex(password) },
      })
      return s
    },
    onSuccess: (s) => { if (s) client.setQueryData(qk.codex, s); else setGoing(false) },
    onError: () => setGoing(false),
  })
  const s = status.data
  useEffect(() => {
    if (!going || start.isPending) return
    if (status.isError) { setGoing(false); return }
    if (!s || s.busy) return
    if (s.installed && s.login) { setGoing(false); onDone(); return }
    if (!s.installed) {
      if (tried.current.install) { setGoing(false); return }
      tried.current.install = true
      start.mutate('install')
      return
    }
    if (tried.current.login) { setGoing(false); return }
    tried.current.login = true
    start.mutate('login')
  }, [going, s, start, onDone, status.isError])
  return (<span className="chatgpt-connect" data-ui="ChatGPT로 연결">
    <span>{t('ChatGPT 무료 계정으로도 Codex에 연결할 수 있습니다. 사용량 한도는 요금제마다 다릅니다. ', 'You can connect to Codex with a free ChatGPT account. Usage limits vary by plan. ')}{codexLine(s)}</span>
    {(s?.error || start.error || status.error) && <span className="error-text">{s?.error ?? start.error?.message ?? status.error?.message}</span>}
    <span className="g-actions">
      <Button primary disabled={going || !!s?.busy} onClick={() => { tried.current = {}; if (status.isError) void status.refetch().then(r => { if (r.isSuccess) setGoing(true) }); else setGoing(true) }}>
        <AgentLogo agent="codex" />{status.isError ? t('다시 확인', 'Retry') : going || s?.busy ? t('연결하는 중…', 'Connecting…') : t('ChatGPT로 연결', 'Connect ChatGPT')}
      </Button>
    </span>
  </span>)
}
