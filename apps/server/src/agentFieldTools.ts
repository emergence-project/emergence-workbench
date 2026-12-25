/**
 * 연구 대화에 주는 도구 가운데 특정 유형의 것 (명세 136 Q2): 쓰는 프로젝트의 대화에만 준다.
 * - 플러그인마다 쓰는 프로젝트인지를 제 `usedIn`으로 정한다: 기계 검증은 Lean 코드 · 검사 설정 · 맡긴 블록이 있을 때, 옛 흐름을 읽는 도구는 주지 않는다
 * - 공부 계획(study_chapter)은 라이브러리에 계획이 있을 때
 * 중앙 · 토론 · 앱 고치기 대화와 앱 밖 입구에는 쓰지 않는다: 전과 같은 목록을 받는다.
 */
import type { McpOptions } from './mcpOptions.js'
import { installedPlugins } from './plugins/index.js'
import { listStudy } from './study.js'
import type { Workbench } from './workbench.js'

/** wbs = 그 대화가 고치는 프로젝트들 (라이브러리의 블록을 맡은 대화는 짝 저장소와 라이브러리 둘), lib = 지식 라이브러리 */
export function fieldTools(wbs: readonly Workbench[], lib: string | undefined): Required<Pick<McpOptions, 'plugins' | 'studyOff'>> {
  return {
    plugins: installedPlugins().filter(({ mcp }) => !mcp?.usedIn || wbs.some(mcp.usedIn)),
    studyOff: !hasStudy(lib),
  }
}

/** 읽지 못하는 계획도 있는 것으로 본다: 도구가 까닭을 말한다 */
const hasStudy = (lib: string | undefined): boolean => { try { return listStudy(lib).books.length > 0 } catch { return true } }

/** Codex · Gemini의 입구는 도구를 부를 때마다 서버를 다시 만든다: 같은 대화의 답을 잠깐 그대로 쓴다 */
const KEEP_MS = 60_000
export function keepFor<T>(ms = KEEP_MS, clock = Date.now): (key: string, make: () => T) => T {
  const kept = new Map<string, { at: number; value: T }>()
  return (key, make) => {
    const now = clock()
    for (const [k, v] of kept) if (now - v.at >= ms) kept.delete(k)
    const hit = kept.get(key)
    if (hit) return hit.value
    const value = make()
    kept.set(key, { at: now, value })
    return value
  }
}
