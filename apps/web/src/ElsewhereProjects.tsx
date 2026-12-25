import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { setupApi, type ProjectState, type SetupView } from './api'
import { useMachineName, type ElsewhereItem as Item } from './elsewhereNews'
import { t } from './i18n'
import { PROJECT_STATE_DOT, PROJECT_STATE_LABEL } from './projectProfile'
import { useMultiDevice } from './multiDevice'
import { qk } from './queries'
import { href } from './router'
import { StatusDot } from './parts/StatusDot'
import { Button } from './parts/Button'
import { SecHead } from './parts/PageHead'

/**
 * 다른 컴퓨터의 프로젝트 (10/21 사용자 "새 컴퓨터에 원래 프로젝트가 나와야, 최소한 받을지 물어야" → 결정 "목록을 보이고 묻기").
 * 개인 저장소에 올린 다른 컴퓨터의 목록 중 이 컴퓨터에 없는 것. 프로젝트마다 받기(이미 받을 곳에 있으면 등록), 모두 받기.
 * 계정 › 시작 준비에 늘. 새로 생긴 것은 홈 카드 대신 알림 종의 소식으로 알린다 (12/23, elsewhereNews.ts).
 * 여러 기기로 쓰기가 꺼진 맥(12/2, 새 설치의 기본)에는 둘 다 보이지 않는다.
 */
export function useElsewhere() {
  const client = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  // 하나가 안 돼도 나머지는 계속 받고, 안 된 것은 그 줄에 이유를 둔다 (10/22 맥미니: 모두 받기가 첫 오류에서 멈춤)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const fetchOne = async (p: Item) => {
    if (!p.remote) return
    const v = await setupApi.fetchProject({ remote: p.remote, folder: p.folder, tags: p.tags })
    client.setQueryData(qk.setup, v)
    void client.invalidateQueries({ queryKey: qk.researches })
  }
  const run = async (key: string, items: Item[]) => {
    setBusy(key)
    setErrors((old) => { const next = { ...old }; for (const p of items) delete next[p.folder]; return next })
    for (const p of items) {
      try { await fetchOne(p) } catch (e) { setErrors((old) => ({ ...old, [p.folder]: (e as Error).message })) }
    }
    setBusy(null)
  }
  return { busy, errors, fetch: (p: Item) => run(p.folder, [p]), fetchAll: (items: Item[]) => run('*', items.filter((p) => p.remote)) }
}

/** 이미 받아 둔 것은 등록만, 없는 것은 받기: 버튼과 머리 글을 이 수로 쓴다 */
const countOf = (items: Item[]) => ({ register: items.filter((p) => p.remote && p.local).length, download: items.filter((p) => p.remote && !p.local).length })
/** 모두 받기 단추의 이름. 받거나 등록할 것이 없으면 null (단추를 두지 않는다, 12/23 「왜 모두 받기 (0)인데 남아 있어」) */
export const allLabel = (items: Item[]): string | null => {
  const { register, download } = countOf(items)
  if (!register && !download) return null
  return register && download ? t(`모두 등록 · 받기 (${register + download})`, `Register and download all (${register + download})`)
    : register ? t(`모두 등록 (${register})`, `Register all (${register})`) : t(`모두 받기 (${download})`, `Download all (${download})`)
}
/** 몇 개를 등록 · 받을지 한 문장. 없으면 빈 글 (마침표만 남지 않게) */
export const summary = (items: Item[]): string => {
  const { register, download } = countOf(items)
  const parts = [register && t(`${register}개는 이 컴퓨터에 받아 둔 폴더가 있어 등록만 하면 됩니다`, `${register} already have a folder on this computer and only need registering`),
    download && t(`${download}개는 받아야 합니다`, `${download} to download`)].filter(Boolean)
  return parts.length ? `${parts.join(', ')}.` : ''
}

function ProjectRow({ p, machine, busy, error, onFetch }: { p: Item; machine: string; busy: string | null; error?: string; onFetch(): void }) {
  const state = p.state as ProjectState | undefined
  return (
    <div className="setup-row elsewhere-row">
      {state && PROJECT_STATE_DOT[state] ? <StatusDot s={PROJECT_STATE_DOT[state]} /> : <span />}
      <div className="setup-main">
        <div className="set-name">{p.title}{state && PROJECT_STATE_LABEL[state] && <small className="setup-sub">{PROJECT_STATE_LABEL[state]}</small>}</div>
        <div className="setup-desc">{!p.remote ? t(`${machine}에만 있음. 그 컴퓨터에서 GitHub에 올리면 받을 수 있습니다.`, `Only on ${machine}. Put it on GitHub from that computer to download it here.`)
          : p.local ? t(`이 컴퓨터에 이미 있음: ${p.local}`, `Already on this computer: ${p.local}`) : p.remote}</div>
        {error && <div className="error-text" role="alert">{error}</div>}
      </div>
      {p.remote && <div className="setup-act">
        <Button disabled={!!busy} onClick={onFetch}>{busy === p.folder ? t('받는 중…', 'Downloading…') : p.local ? t('등록', 'Register') : t('받기', 'Download')}</Button>
      </div>}
    </div>
  )
}

/** 계정 › 시작 준비의 절. 알림 종의 소식을 누르면 이 절로 온다 (#/account/elsewhere) */
export function ElsewhereSection({ setup }: { setup?: SetupView }) {
  const { busy, errors, fetch, fetchAll } = useElsewhere()
  const multi = useMultiDevice()
  const items = setup?.elsewhere ?? []
  const shown = multi && items.length > 0
  const nameOf = useMachineName(shown)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!shown) return
    const reveal = () => {
      if (location.hash !== href({ page: 'account', part: 'elsewhere' })) return
      box.current?.scrollIntoView({ block: 'center' })
      // 한 번만: 새로 고침해도 다시 내려가지 않게 주소를 계정으로 되돌린다 (구글 캘린더 줄과 같은 길)
      history.replaceState(history.state, '', href({ page: 'account' }))
    }
    reveal()
    window.addEventListener('hashchange', reveal)
    return () => window.removeEventListener('hashchange', reveal)
  }, [shown])
  if (!shown) return null
  const machines = [...new Set(items.map((p) => nameOf(p.machine)))].join(' · ')
  const all = allLabel(items)
  const intro = [t('개인 저장소에 올라온 목록 중 이 컴퓨터에 등록하지 않은 것입니다.', 'Projects listed in your personal repository that are not registered on this computer.'),
    summary(items), all && t(`받을 곳: ${setup!.cloneDir}`, `Downloaded to ${setup!.cloneDir}`)].filter(Boolean).join(' ')
  return (
    <>
      <SecHead className="elsewhere-head">
        <h3 className="set-h3" data-toc="2">{t('다른 컴퓨터의 프로젝트', 'Projects on your other computers')} <small className="setup-sub" data-toc-skip>{machines}</small></h3>
        {all && <Button primary disabled={!!busy} onClick={() => void fetchAll(items)}>{busy === '*' ? t('받는 중…', 'Downloading…') : all}</Button>}
      </SecHead>
      <p className="setup-desc elsewhere-note">{intro}</p>
      <div className="set-rows" data-ui="다른 컴퓨터의 프로젝트" ref={box}>
        {items.map((p) => <ProjectRow key={p.folder} p={p} machine={nameOf(p.machine)} busy={busy} error={errors[p.folder]} onFetch={() => void fetch(p)} />)}
      </div>
    </>
  )
}
