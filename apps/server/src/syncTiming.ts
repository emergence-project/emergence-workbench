import type { SyncKind, SyncMode } from '@rw/core'
import type { Registry } from './registry.js'
import { RECHECK_MS } from './scheduler.js'

/**
 * 저장하지 않은 칸의 모드. 앱 업데이트는 새 설치(firstRun)면 수동 = 알림만 (12/2 공개 배포 결정 「알림만」):
 * 새 버전이 있으면 레일 · 앱 기본정보에 알리고, 받기 · 빌드 · 다시 켜기는 사용자가 버튼을 누를 때만 한다.
 * 그 전부터 쓰던 설치는 지금까지처럼 자동이고, 파일은 바꾸지 않는다. 저장한 칸은 늘 그 값을 따른다
 */
export function syncDefaultMode(registry: Pick<Registry, 'newInstall'>, kind: SyncKind): SyncMode {
  return kind === 'update' && registry.newInstall ? 'manual' : 'auto'
}

/**
 * 지금 쓸 동기화 간격 (ms, 설정 › 동기화 10/19). base = 앱을 켤 때 정한 값(없으면 이 앱은 그 일을 하지 않음).
 * 사용자가 그 칸을 저장했으면 그 값(저장하지 않았으면 syncDefaultMode), 수동이면 null(저절로 하지 않음). 타이머는 돌 때마다 이것을 다시 읽어 바로 적용한다.
 */
export function syncDelayMs(registry: Registry, kind: SyncKind, base: number | undefined): number | null {
  if (base === undefined) return null
  const c = registry.sync[kind]
  if (!c) return syncDefaultMode(registry, kind) === 'manual' ? null : base
  return c.mode === 'manual' ? null : c.every * 1000
}

/** 수동인 동안 설정이 바뀌었는지 다시 볼 간격 */
export const SYNC_RECHECK_MS = RECHECK_MS
