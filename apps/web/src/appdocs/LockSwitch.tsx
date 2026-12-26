import { useEffect, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { appDocsApi } from '../api'
import { InfoActs } from '../DocInfo'
import { t } from '../i18n'
import { TextButton } from '../parts/Button'
import { Switch } from '../parts/SetRow'
import { qk } from '../queries'
import type { DocLockState } from './model'
import { useSend } from './write'

/**
 * 「정보」의 「잠금」 스위치 (12/25 사용자 결정): 켜고 끄면 앱이 그 글을 잠긴 글 목록에 넣거나 빼는 PR을 연다 (서버 appDocsWrite.ts lock).
 * 스위치는 지금의 잠금을 보인다: PR이 합쳐져 목록이 바뀔 때까지 옮기지 않고 「바뀌는 중」이다. 누를 수 없는 글이면 까닭을 보인다.
 */
export function LockSwitch({ path, lock, tip }: { path: string; lock: DocLockState; /** 이 글을 누가 어떻게 고치는지 (12/26: 「정보」의 줄 대신 스위치의 툴팁으로) */ tip?: string }) {
  const { busy, write } = useSend()
  return <InfoActs>
    <Switch ui="잠금 스위치" on={lock.on} disabled={busy || !!lock.why || !!lock.write} label={t('잠금', 'Lock')} tip={tip} onChange={(on) => void write({ op: 'lock', path, on })} />
    {lock.write ? <LockSteps lock={lock} /> : <span className={tip ? 'muted tip-wrap' : 'muted'} data-tip={tip}>{lockWords(lock)}</span>}
    {!lock.write && lock.later && <span role="status">{lock.on ? t('목록은 바뀌었고, 앱이 새 버전을 받으면 앱 안 에이전트에게도 잠깁니다', 'The list has changed. Agents in the app follow it after the app gets the new version') : t('목록은 바뀌었고, 앱이 새 버전을 받을 때까지 앱 안 에이전트는 계속 승인을 받습니다', 'The list has changed. Until the app gets the new version, agents in the app still need your approval')}</span>}
  </InfoActs>
}

/** 스위치 옆의 한 줄: 누를 수 없는 까닭이나, 누르면 생기는 일 */
export const lockWords = (l: DocLockState): string => l.why === 'folder' ? t(`${l.folder} 폴더째 잠겨 있어 이 글만 풀 수 없습니다`, `The whole folder ${l.folder} is locked, so this doc cannot be unlocked alone`)
  : l.why === 'fixed' ? t('앱의 코드에 고정된 잠긴 글이라 바꿀 수 없습니다', 'This lock is fixed in the code of the app, so it cannot be changed')
  : l.why === 'name' ? t('파일 이름에 특수한 글자가 있어 이 글 하나만 잠그거나 풀 수 없습니다', 'The file name has a special character, so this doc cannot be locked or unlocked alone')
  : l.why ? t('잠긴 글 목록을 읽지 못해 모든 글을 잠긴 것으로 봅니다', 'The list of locked docs could not be read, so every doc counts as locked')
  : l.on ? t('끄면 PR이 열리고, GitHub에서 직접 합쳐야 풀립니다', 'Turning it off opens a pull request. The doc is unlocked after you merge it on GitHub')
  : t('켜면 PR이 열리고, 검사가 통과하면 자동으로 합쳐집니다', 'Turning it on opens a pull request that is merged when the checks pass')

/** 바뀌는 중이거나 막힌 잠금: 어디까지 왔는지와 할 수 있는 것 */
export function LockSteps({ lock: { write: w } }: { lock: DocLockState }): ReactNode {
  const { busy, run } = useSend(), client = useQueryClient(), waits = w?.state === 'briefing' ? w.id : undefined
  // GitHub에서 합쳤는지 글을 열 때와 창으로 돌아올 때 한 번 본다. 너무 잦으면 서버가 묻지 않는다 (appDocsWrite.ts choose)
  useEffect(() => {
    if (!waits) return
    const look = () => void appDocsApi.act(waits, 'retry').then(() => client.invalidateQueries({ queryKey: qk.appDocs }), () => undefined)
    look()
    window.addEventListener('focus', look)
    return () => window.removeEventListener('focus', look)
  }, [waits, client])
  if (!w?.lock) return null
  const { on } = w.lock, moving = t('바뀌는 중', 'Changing'), byHand = w.state === 'briefing', stuck = w.state === 'blocked'
  const says = stuck ? `${t('잠금을 바꾸지 못했습니다', 'The lock was not changed')}: ${w.error}`
    : w.state === 'queued' ? t('GitHub에 닿지 못해 이 컴퓨터에 두었습니다. 연결되면 보냅니다', 'GitHub cannot be reached, so it is kept on this computer and sent when the connection is back')
    : w.state === 'merged' ? t('PR을 합쳤고, 새 목록을 받는 중입니다', 'The pull request is merged. The new list is on its way')
    : byHand ? on ? t('GitHub에서 PR을 합치면 잠깁니다', 'Merge the pull request on GitHub to lock it') : t('GitHub에서 PR을 합치면 풀립니다', 'Merge the pull request on GitHub to unlock it')
    : on ? t('검사가 통과하면 자동으로 합쳐집니다', 'It is merged when the checks pass') : t('검사가 통과하면 GitHub에서 직접 합칩니다', 'When the checks pass, merge it on GitHub')
  return <>
    <span role="status">{stuck ? says : <><b>{moving}</b> · {says}</>}</span>
    {w.pr && <TextButton data-ui="잠금 PR" href={w.pr.url} target="_blank" rel="noreferrer">{byHand ? t('GitHub에서 합치기 ›', 'Merge on GitHub ›') : t('PR 보기 ›', 'View the PR ›')}</TextButton>}
    {stuck && <TextButton data-ui="다시 보내기" disabled={busy} onClick={() => void run(() => appDocsApi.act(w.id, 'retry'))}>{t('다시 시도', 'Try again')}</TextButton>}
    {w.state !== 'merged' && <TextButton data-ui="버리기" disabled={busy} title={w.lock.paths.length > 1 ? t(`함께 누른 글 ${w.lock.paths.length}개의 잠금을 모두 버립니다`, `Discards the lock change of all ${w.lock.paths.length} docs in this pull request`) : undefined} onClick={() => void run(() => appDocsApi.act(w.id, 'drop'))}>{t('버리기', 'Discard')}</TextButton>}
  </>
}
