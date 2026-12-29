// 다른 컴퓨터에 새로 생긴 프로젝트의 소식 (12/23 사용자 결정: 홈 카드 대신 알림 종의 새 소식).
// 눌러서 할 일이 있는 것(GitHub 주소가 있어 받거나 등록할 수 있는 것)만 알린다. 주소가 없는 것은 계정의 목록에만 있다.
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { setupApi, type SetupView } from './api'
import { devicesApi } from './api/devices'
import { plural, t } from './i18n'
import { useMultiDevice } from './multiDevice'
import type { Notice } from './NoticeBell'
import { qk } from './queries'
import { go } from './router'
import { obj, store, str } from './store'

export type ElsewhereItem = SetupView['elsewhere'][number]

/** 읽은 프로젝트의 GitHub 주소, 한 줄에 하나. 예전 홈 카드의 ×가 적던 자리와 양식 그대로라, 닫아 둔 프로젝트는 다시 알리지 않는다 */
const READ_KEY = 'rw-elsewhere-hidden'
const READ_EVENT = 'rw-elsewhere-read'
/** 이 소식을 처음 본 때: { key, at } */
const NEWS_KEY = 'rw-elsewhere-news'
/** 옛 맨 글이 수처럼 보이면(JSON으로 읽혀) 글로 되돌린다 */
export const readHidden = () => store.get(READ_KEY, '', (v) => (typeof v === 'number' ? String(v) : str(v)))
const readRemotes = () => readHidden().split('\n').filter(Boolean)
export function markElsewhereRead(remotes: string[]) {
  store.set(READ_KEY, [...new Set([...readRemotes(), ...remotes])].join('\n'))
  window.dispatchEvent(new Event(READ_EVENT))
}

/** 받거나 등록할 수 있고 아직 읽지 않은 것. 순수 함수: 테스트에서 부른다 */
export const newElsewhere = (items: ElsewhereItem[], read: readonly string[]) => items.filter((p) => p.remote && !read.includes(p.remote))

/** 소식 한 줄의 글: 하나면 컴퓨터와 프로젝트 이름, 여럿이면 수와 이름들. 순수 함수: 테스트에서 부른다 */
export function elsewhereNews(items: ElsewhereItem[], nameOf: (machine: string) => string): { id: string; text: string; sub: string } | null {
  const [first] = items
  if (!first) return null
  const id = items.map((p) => p.remote).sort().join('\n')
  if (items.length > 1) return { id, text: t(`다른 컴퓨터에 새 프로젝트 ${items.length}개`, `${plural(items.length, 'new project')} on your other computers`), sub: items.map((p) => p.title).join(' · ') }
  return {
    id, text: t(`${nameOf(first.machine)}에 새 프로젝트 「${first.title}」`, `New project "${first.title}" on ${nameOf(first.machine)}`),
    sub: first.local ? t('받아 둔 폴더가 있어 등록만 하면 됨', 'Its folder is already here and only needs registering') : t('이 컴퓨터로 받을 수 있음', 'Can be downloaded to this computer'),
  }
}

/** 컴퓨터의 보일 이름 (기기 목록의 이름, 없으면 폴더 이름) */
export function useMachineName(on: boolean): (machine: string) => string {
  const devices = useQuery({ queryKey: qk.devices, queryFn: devicesApi.get, enabled: on, staleTime: 60_000 }).data?.devices
  return useMemo(() => (machine: string) => devices?.find((d) => d.name === machine)?.label ?? machine, [devices])
}

const firstSeen = (key: string) => {
  const r = store.get(NEWS_KEY, null, obj)
  if (r?.key === key && typeof r.at === 'string' && r.at) return r.at
  const at = new Date().toISOString()
  store.set(NEWS_KEY, { key, at })
  return at
}

/** 알림 종에 넣을 소식 (없으면 null). 여러 기기로 쓰기가 꺼진 맥에는 없다 */
export function useElsewhereNews(): Omit<Notice, 'key'> | null {
  const multi = useMultiDevice()
  const items = useQuery({ queryKey: qk.setup, queryFn: setupApi.get, enabled: multi, staleTime: 60_000, refetchInterval: 5 * 60_000, retry: false }).data?.elsewhere
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const on = () => setTick((n) => n + 1)
    window.addEventListener(READ_EVENT, on)
    return () => window.removeEventListener(READ_EVENT, on)
  }, [])
  const fresh = useMemo(() => (multi && items ? newElsewhere(items, readRemotes()) : []), [multi, items, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = useMachineName(fresh.length > 0)
  return useMemo(() => {
    const news = elsewhereNews(fresh, nameOf)
    return news && {
      kind: 'elsewhere', need: false, n: fresh.length, at: firstSeen(news.id), ...news,
      open: () => go({ page: 'settings', part: 'elsewhere' }), read: () => markElsewhereRead(fresh.flatMap((p) => p.remote ?? [])),
    }
  }, [fresh, nameOf])
}
