// TeX 상태를 여러 화면이 함께 읽는 것과 묻는 줄 (명세 84, 12/12 고친 시안 「추천대로 승인」):
// 설정 › LaTeX 「TeX」 절(TexSection.tsx)은 설치된 패키지를 보이고, 누락은 서식을 만들거나 쓸 때 그 자리에서 묻는다(TexAsk · TexMissingAsk).
// 늘 묻는다: 「다음부터 묻지 않고 설치」는 두지 않는다 (정할 것 ② (가)).
import { texPackageOf } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { texApi, type TexInstallRequest, type TexStatus } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button, TextButton } from './parts/Button'
import { qk } from './queries'
import { href } from './router'
import { CopyCommandButton } from './CopyCommandButton'

export const DIST: Record<NonNullable<TexStatus['dist']>, string> = { tinytex: 'TinyTeX', mactex: 'MacTeX', texlive: 'TeX Live', miktex: 'MiKTeX' }

/** 설치하는 동안 1초마다 다시 읽는다 (설치는 서버가 이어서 하므로 다른 화면으로 가도 된다) */
export function useTex() {
  return useQuery({ queryKey: qk.tex, queryFn: texApi.get, refetchInterval: (q) => (q.state.data?.job?.state === 'running' ? 1000 : false) })
}

/** 설치된 꾸러미 목록 (설정 › LaTeX · 계정 › TeX 줄만 읽는다) */
export function useTexPackages(on = true) {
  const qc = useQueryClient()
  const running = useTex().data?.job?.state === 'running'
  // 설치하는 동안은 읽지 않고, 끝나면 다시 읽는다 (TinyTeX를 받는 도중에 읽으면 tlmgr가 아직 없다: 12/13 Mac 확인)
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current && !running) void qc.invalidateQueries({ queryKey: qk.texPackages })
    wasRunning.current = running
  }, [running, qc])
  return useQuery({ queryKey: qk.texPackages, queryFn: texApi.packages, enabled: on && !running, staleTime: 60_000 })
}

/** 한 줄 요약: 「TinyTeX 2025 · 설치된 패키지 172개」 (계정 › TeX 줄도 쓴다). 목록을 아직 못 읽었으면 이름만 */
export function texSummary(s: TexStatus, installed?: number | null): string {
  if (!s.found) return t('TeX 없음', 'No TeX')
  const name = [s.dist ? DIST[s.dist] : 'TeX', s.year].filter(Boolean).join(' ')
  if (s.job?.state === 'running' && s.job.target === 'tinytex') return t(`${name} · 설치하는 중`, `${name} · installing`)
  return installed == null ? name : t(`${name} · 설치된 패키지 ${installed}개`, `${name} · ${installed} packages installed`)
}

/** 설정 › LaTeX로 가는 링크 (계정 › TeX 줄, TeX가 없을 때의 묻는 줄) */
export function TexSettingsLink({ install }: { install?: boolean }) {
  return <TextButton className="solo nowrap" href={href({ page: 'settings', part: 'latex' })}>{install ? t('설정 › 문서에서 TinyTeX 설치 ›', 'Install TinyTeX in Settings › Documents ›') : t('설정 › 문서 ›', 'Settings › Documents ›')}</TextButton>
}

/**
 * 묻는 자리가 보일 일: 같은 자리(target)의 도는 일, 또는 이 자리에서 시작한 일(startedAt이 같음).
 * 서버에 남은 지난 일은 같은 target이어도 보이지 않는다: 보이면 한 번뿐인 「다시 컴파일」을 누르자마자 써 버린다 (12/13 Mac 확인)
 */
export function jobOfPlace(job: TexStatus['job'], target: string, startedAt: string | null): TexStatus['job'] {
  if (job?.target !== target) return null
  return job.state === 'running' || job.startedAt === startedAt ? job : null
}

/** 묻는 자리의 설치: 누르면 시작하고, 이 자리에서 시작한 일의 진행 · 끝 · 실패를 돌려준다 */
function useTexInstall(req: TexInstallRequest, target: string) {
  const qc = useQueryClient()
  const tex = useTex()
  // 이 자리에서 시작한 일의 시작 시각: 서버에 남은 지난 일(같은 target)을 방금 누른 일로 읽지 않는다 (12/13 Mac 확인)
  const [startedAt, setStartedAt] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const job = tex.data?.job ?? null
  const mine = jobOfPlace(job, target, startedAt)
  const jobRunning = job?.state === 'running'
  const running = jobRunning || asking
  // 끝나면 쓰는 곳 · 목록을 다시 받는다 (같은 자리의 줄이 사라진다)
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !jobRunning) void qc.invalidateQueries({ queryKey: qk.tex })
    wasRunning.current = jobRunning
  }, [jobRunning, qc])
  const start = async () => {
    setAsking(true); setError('')
    try {
      const now = await texApi.install(req)
      setStartedAt(now.job?.startedAt ?? null)
      qc.setQueryData(qk.tex, now)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setAsking(false) }
  }
  return { s: tex.data, job, mine, running, error, start }
}

/** 설치 진행 · 결과 한 줄 (묻는 자리 · 설정의 TinyTeX 설치가 함께 쓴다) */
export function TexJobLine({ job }: { job: NonNullable<TexStatus['job']> }) {
  const [log, setLog] = useState(false)
  if (job.state === 'running') {
    return (
      <div className="tex-progress" data-ui="TeX 설치 진행">
        <div className="tex-progress-line">
          {job.stage === 'tinytex' ? t('TinyTeX 받는 중', 'Downloading TinyTeX')
            : job.stage === 'self-update' ? t('tlmgr 업데이트 중', 'Updating tlmgr')
            : job.stage === 'check' ? t('다시 찾는 중', 'Checking again')
            : t('설치하는 중', 'Installing')}
          {job.total > 0 && <span className="muted"> {job.done} / {job.total}</span>}
          {job.packages.length > 0 && <span className="muted"> · {job.packages.join(', ')}</span>}
        </div>
        <progress value={job.total ? job.done : undefined} max={job.total || undefined} />
        <p className="muted tex-note">{t('다른 화면으로 가도 설치는 이어집니다.', 'Installing continues if you leave this screen.')}</p>
      </div>
    )
  }
  if (job.state === 'done') return <p className="tex-result" data-ui="TeX 설치 끝">{job.message}</p>
  return (
    <>
      <Banner danger className="tex-result" data-ui="TeX 설치 실패">
        {job.message} <TextButton onClick={() => setLog((x) => !x)}>{log ? t('로그 닫기', 'Hide log') : t('로그 보기', 'Show log')}</TextButton>
      </Banner>
      {log && <pre className="tex-pre tex-log">{job.log.join('\n')}</pre>}
    </>
  )
}

/** 앱이 설치하지 못하는 TeX에서 묻는 줄 대신 보이는 것: 관리자 명령(MacTeX) 또는 안내 */
function TexManual({ s, packages, lead, onSaved }: { s: TexStatus; packages: string[]; lead: string; onSaved(m: string): void }) {
  if (s.install === 'admin') {
    const command = `sudo tlmgr install ${packages.join(' ')}`
    return (
      <Banner className="tex-ask" data-ui="TeX 관리자 명령">
        <p className="tex-note">{lead} {t(`${s.dist ? DIST[s.dist] : 'TeX'}는 관리자 권한으로 설치하니, 터미널에 아래 명령을 붙이고 Mac 비밀번호를 넣어 주세요.`, `${s.dist ? DIST[s.dist] : 'TeX'} installs with admin rights. Paste this command into Terminal and enter your Mac password.`)}</p>
        <div className="tex-command"><code>{command}</code><CopyCommandButton text={command} onSaved={onSaved} /></div>
      </Banner>
    )
  }
  return <Banner className="tex-ask" data-ui="TeX 설치 묻기">{lead} {t('TeX의 꾸러미 관리자로 설치한 뒤 다시 컴파일하세요.', 'Install them with your TeX package manager, then compile again.')}</Banner>
}

/**
 * 서식(쓰는 곳 하나)에 누락이 있으면 묻는 줄 (명세 84, 12/12 고친 시안): 서식 설정 맨 위(later: 「나중에」로 접기) · 컴파일 설정 · 내보내기의 서식 칸 아래.
 * 그림 화면(12/14 시안)은 use="tikz"로 그림 보기 · 작업물 목록 위 · 새 그림 수정 창에 둔다. dvisvgm은 프로그램이라 오류 글로는 잡히지 않아 쓰는 곳 목록을 본다.
 * 누락이 없거나 TeX 상태를 아직 모르면 아무것도 그리지 않는다. 설치하지 않아도 컴파일은 누를 수 있다.
 */
export function TexAsk({ use, later, onDone, onSaved = flash }: { use: string; later?: boolean; onDone?(): void; onSaved?(m: string): void }) {
  const target = `use:${use}`
  const { s, mine, running, error, start } = useTexInstall({ use }, target)
  const [hidden, setHidden] = useState(false)
  // 이 자리에서 시작한 설치가 끝나면 한 번 알린다 (그림 화면: tikz 그림을 다시 그린다)
  const told = useRef(false)
  useEffect(() => {
    if (mine?.state === 'done' && !told.current) { told.current = true; onDone?.() }
  }, [mine?.state, onDone])
  if (!s) return null
  if (mine) return <div className="tex-ask-place"><TexJobLine job={mine} /></div>
  const u = s.uses.find((x) => x.key === use)
  if (!u || !u.packages.length || hidden) return null
  if (!s.found) {
    const lead = use === 'tikz' ? t('TeX가 없어 tikz 그림을 그릴 수 없습니다.', 'No TeX, so TikZ figures cannot be drawn.') : t('TeX가 없어 이 서식으로 PDF를 만들 수 없습니다.', 'No TeX, so this template cannot make a PDF.')
    return <Banner className="tex-ask" data-ui="TeX 설치 묻기">{lead} <TexSettingsLink install /></Banner>
  }
  const names = <span className="tex-missing">{u.packages.map((p) => <code key={p}>{p}</code>)}</span>
  const lead = t(`${u.label}에 필요한 패키지 ${u.packages.length}개가 없습니다:`, `${u.label} needs ${u.packages.length} missing package${u.packages.length > 1 ? 's' : ''}:`)
  if (s.install !== 'app') return <TexManual s={s} packages={u.packages} lead={`${lead} ${u.packages.join(', ')}.`} onSaved={onSaved} />
  return (
    <Banner className="tex-ask" data-ui="TeX 설치 묻기" data-ui-item={use}>
      <span className="tex-ask-text">{lead} {names} {t('지금 설치할까요?', 'Install now?')}</span>
      <Button primary sm disabled={running} title={running ? t('다른 설치가 도는 중입니다', 'Another install is running') : undefined} onClick={() => void start()}>{t('설치', 'Install')}</Button>
      {later && <Button sm onClick={() => setHidden(true)}>{t('나중에', 'Later')}</Button>}
      {error && <span className="tex-ask-error">{error}</span>}
    </Banner>
  )
}

/** LaTeX 오류 글에서 없다고 한 클래스 · 패키지 파일 */
export const missingTexFiles = (message: string): string[] => [...new Set([...message.matchAll(/`([\w-]+\.(?:sty|cls))' not found/g)].map((m) => m[1]!))]

/**
 * 컴파일 오류 줄의 묻는 단추 (명세 84, 12/12 고친 시안): 「… .sty' not found」면 「설치하고 다시 컴파일」.
 * 설정으로 보내지 않고 그 자리에서 설치하고, 끝나면 onRetry로 다시 컴파일한다. 미리 셀 수 없는 누락(원고가 직접 부른 패키지)을 여기서 잡는다.
 * use(쓰는 곳, 노트 PDF는 note)를 주면 한 번에 묻는다 (12/14 시안 3): 오류가 없다고 한 파일이 그 쓰는 곳의 누락에 들면, 그 쓰는 곳의 빠진 패키지를 모두 묻고
 * 「모두 설치하고 다시 컴파일」로 한 번에 설치한다. 그 쓰는 곳에 없는 파일(원고가 직접 부른 것 · 다른 서식)은 지금처럼 하나씩 묻는다.
 */
export function TexMissingAsk(props: { message: string; use?: string; onRetry?(): void; onSaved?(m: string): void }) {
  // 누락이 바뀌면(다음 오류) 새로 묻는다: 지난 설치 결과 줄을 남기지 않는다 (12/12 Mac 확인)
  return <TexMissingAskAt key={missingTexFiles(props.message).join(',')} {...props} />
}

/** 원고 컴파일이 쓴 서식의 쓰는 곳 (texTools.ts texUses의 key). 자기 머리가 있는 원고는 서식을 쓰지 않아 없다 */
export const templateUse = (r: { template?: string } | null): string | undefined => (r?.template ? `template:${r.template}` : undefined)

/** 한 번에 물을 쓰는 곳: 오류의 누락 파일 하나라도 그 쓰는 곳의 누락에 들고, 그 쓰는 곳에 빠진 패키지가 있을 때 */
export function wholeUseOf(s: TexStatus | undefined, use: string | undefined, files: string[]): TexStatus['uses'][number] | null {
  const u = use ? s?.uses.find((x) => x.key === use) : undefined
  return u && u.packages.length && files.some((f) => u.missing.includes(f)) ? u : null
}

/** 한 번에 묻는 줄에 이름을 보일 패키지 수 (나머지는 「외 N개」) */
const SHOWN = 9

function TexMissingAskAt({ message, use, onRetry, onSaved = flash }: { message: string; use?: string; onRetry?(): void; onSaved?(m: string): void }) {
  const files = missingTexFiles(message)
  const s0 = useTex().data
  // 누른 뒤에는 고른 길을 지킨다: 설치가 끝나면 쓰는 곳의 누락이 비어 한 번에 묻는 조건이 풀리기 때문이다
  const [picked, setPicked] = useState<'use' | 'files' | null>(null)
  const whole = picked ? picked === 'use' : !!wholeUseOf(s0, use, files)
  const { s, mine, running, error, start } = useTexInstall(whole && use ? { use } : { files: files.length ? files : ['x.sty'] }, whole && use ? `use:${use}` : 'files')
  // 이 자리에서 시작한 설치가 끝나면 한 번 다시 컴파일한다
  const retried = useRef(false)
  useEffect(() => {
    if (mine?.state === 'done' && !retried.current) { retried.current = true; onRetry?.() }
  }, [mine?.state, onRetry])
  if (!files.length || !s) return null
  if (mine) return <div className="tex-ask-place"><TexJobLine job={mine} /></div>
  if (!s.found) return <div className="tex-ask-line" data-ui="TeX 설치 묻기"><TexSettingsLink install /></div>
  const u = whole ? wholeUseOf(s, use, files) : null
  const packages = u ? u.packages : [...new Set(files.map(texPackageOf))]
  const go = () => { setPicked(u ? 'use' : 'files'); void start() }
  if (s.install !== 'app') return <TexManual s={s} packages={packages} lead={t(`없는 패키지: ${packages.join(', ')}.`, `Missing: ${packages.join(', ')}.`)} onSaved={onSaved} />
  if (u) {
    const rest = u.packages.length - SHOWN
    return (
      <div className="tex-ask-line" data-ui="TeX 설치 묻기" data-ui-item={`use:${u.key}`}>
        <span className="tex-ask-text">
          {t(`${u.label}에 필요한 패키지 ${u.packages.length}개가 없습니다:`, `${u.label} needs ${u.packages.length} missing package${u.packages.length > 1 ? 's' : ''}:`)}{' '}
          <span className="tex-missing">{u.packages.slice(0, SHOWN).map((p) => <code key={p}>{p}</code>)}</span>
          {rest > 0 && <span className="muted"> {t(`외 ${rest}개`, `and ${rest} more`)}</span>}
        </span>
        <Button primary sm disabled={running} onClick={go}>{onRetry ? t('모두 설치하고 다시 컴파일', 'Install all and compile again') : t('모두 설치', 'Install all')}</Button>
        {error && <span className="tex-ask-error">{error}</span>}
      </div>
    )
  }
  return (
    <div className="tex-ask-line" data-ui="TeX 설치 묻기" data-ui-item="files">
      <span className="muted">{t(`${packages.join(', ')} 패키지를 설치하고 다시 컴파일할까요?`, `Install ${packages.join(', ')} and compile again?`)}</span>
      <Button primary sm disabled={running} onClick={go}>{onRetry ? t('설치하고 다시 컴파일', 'Install and compile again') : t('설치', 'Install')}</Button>
      {error && <span className="tex-ask-error">{error}</span>}
    </div>
  )
}
