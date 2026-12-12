// 소개 절 파일(docs/about/<쪽>/<절>.md, aboutFiles.ts)을 읽어 에이전트에게 건넨다 (2026-11-27 사용자 결정 "소개를 읽고 일을 시작하게").
// 계산은 core about-guide.ts. 여기는 파일 읽기만: API(routes/about.ts) · 앱 고치기 대화의 훅(agentRunner.ts)이 쓴다
import path from 'node:path'
import { aboutFind, aboutNorms, aboutText, GUIDE_FILES, type AboutEntry } from '@rw/core'
import { appFile } from './agentPaths.js'
import { ABOUT_MD_DIRS, readAboutEntries } from './aboutFiles.js'

// 절 파일 읽기는 실험 밖 aboutFiles.ts에 있다 (받는 지침 agentGuide.ts도 쓴다, 12/4 D1). 이 실험의 이음매는 그대로 여기서 가져간다
export { ABOUT_MD_DIRS, readAboutEntries } from './aboutFiles.js'

/**
 * 앱 고치기 대화의 훅: 에이전트가 읽거나 고친 파일을 구현으로 적은 절의 요약 · 지킬 것을 한 번씩 건넨다.
 * 규범 절(kind: norm, 기본 원칙 · 디자인 원칙)은 어느 파일에나 걸리므로 대화에서 처음 앱 파일을 다룰 때 한 번 건넨다.
 * 대화를 열 때 받는 지침에 이미 든 절(source가 앱 안 개발 갈래의 지침 파일인 절, agentGuide.ts)은 다시 건네지 않는다 (12/5: 약 7KB가 두 번 들어갔다).
 * 대화마다 하나 만들고(seen이 대화 동안 이어진다), 파일 경로(작업 폴더 기준 또는 절대)를 넘긴다
 */
export function aboutNotifier(root: string): (file: string) => string | undefined {
  const seen = new Set<string>()
  let cache: AboutEntry[] | undefined
  return (file) => {
    const rel = path.isAbsolute(file) ? path.relative(root, file) : file
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || ABOUT_MD_DIRS.some((d) => rel.startsWith(`${d}/`))) return undefined
    if (!cache) {
      cache = readAboutEntries(root).entries
      for (const e of cache) if (e.md.source && GUIDE_FILES.inside.includes(e.md.source)) seen.add(e.key)
    }
    const norms = aboutNorms(cache)
    const fresh = [...norms, ...aboutFind(cache, { file: rel.split(path.sep).join('/') })].filter((e) => !seen.has(e.key))
    if (!fresh.length) return undefined
    for (const e of fresh) seen.add(e.key)
    const about = fresh.filter((e) => !norms.includes(e))
    return [
      ...(about.length < fresh.length ? ['About (the app\'s source of truth) lists principles that apply to any change in this repository. Follow them throughout this conversation.'] : []),
      ...fresh.filter((e) => norms.includes(e)).map((e) => aboutText(e)),
      ...(about.length ? [`About describes ${rel} in the section(s) below. Keep the change consistent with it, and update the section in the same PR if the behavior changes. Full text: \`pnpm agent:about ${about[0]!.key}\`.`] : []),
      ...about.map((e) => aboutText(e)),
    ].join('\n\n')
  }
}
