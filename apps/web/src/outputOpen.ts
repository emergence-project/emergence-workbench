// 작업물을 누르면 열리는 곳 (명세 163, 설정 › 작업물): 형식의 묶음마다 앱의 탭이거나 이 컴퓨터의 다른 앱이다.
// 다른 앱은 서버가 도는 컴퓨터에서 열리므로, 이 화면을 연 기기가 그 컴퓨터일 때만 듣는다. 폰과 다른 기기에서는 늘 앱에서 연다
import { openGroupOf } from '@rw/core'
import type { OutputRow } from './api'
import { isLocalHost } from './api/http'
import { currentUi } from './ui'

/** 다른 앱으로 여는 길이 있는 컴퓨터인지: 서버(materials.ts openWithSystem)는 맥과 윈도우에서만 연다 */
export const opensOtherApps = (): boolean => typeof navigator !== 'undefined' && /Mac|Windows/.test(navigator.userAgent) && !/iPhone|iPad/.test(navigator.userAgent)

/** 이 화면이 서버와 같은 컴퓨터에서 열렸는지 */
const here = (): boolean => typeof window !== 'undefined' && !!window.location && isLocalHost(window.location.hostname)

/** 이 작업물을 누르면 다른 앱으로 여는지. 파일이 없으면 탭이 그 까닭을 보인다 */
export function opensOutside(o: Pick<OutputRow, 'ext' | 'missing'>): boolean {
  const group = openGroupOf(o.ext)
  return !!group && !o.missing && opensOtherApps() && here() && currentUi()[group] === 'system'
}
