// 이 폰에서 최근에 연 프로젝트 (2027-01-02 사용자 승인 시안 phone-home-turns): 홈의 「최근 프로젝트」가 읽는다
import { store, strings } from '../store'

const KEY = 'rw-phone-projects-recent', KEEP = 20

export const readRecentProjects = (): string[] => store.get<string[]>(KEY, [], strings)
/** 프로젝트의 화면을 열 때마다 맨 앞으로 */
export const pushRecentProject = (id: string): void => { store.set(KEY, [id, ...readRecentProjects().filter((x) => x !== id)].slice(0, KEEP)) }

/** 최근에 연 것부터 n개. 모자라면 아직 열지 않은 진행 중인 프로젝트로 채운다. 없어진 프로젝트는 빠진다 */
export function recentProjects<T extends { id: string; state: string }>(list: readonly T[], opened: readonly string[], n: number): T[] {
  const first = opened.flatMap((id) => list.find((r) => r.id === id) ?? [])
  return [...first, ...list.filter((r) => r.state === 'active' && !first.includes(r))].slice(0, n)
}
