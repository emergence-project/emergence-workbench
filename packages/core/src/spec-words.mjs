// 명세의 글에서 화면에 보일 말만 고른다 (spec-doc.mjs에서 나눔, 명세 146). 승인 · 견줌 · 확인의 판정은 여기에 두지 않는다: 그것은 고위험 파일인 spec-doc.mjs에 있다. 설치 없이 도는 `pnpm agent:dev-status`도 쓴다

/** 꾸밈(링크 · 굵은 글씨 · 백틱)을 벗긴 글 */
export const plain = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]*)`/g, '$1').replace(/\s+/g, ' ').trim()

/** 머리말 area: 이름 하나나 `[이름, 이름]`(셋까지). 첫째가 주된 영역이다. 있는 이름인지와 수는 여기서 보지 않는다: 이름의 정본은 docs/about/index.yaml이고 시험(specFiles.test.ts)이 맞춘다 */
export function areaNames(v) {
  const list = /^\[(.*)\]$/.exec(v ?? '')?.[1].split(',') ?? [v ?? '']
  return [...new Set(list.map((x) => x.trim().replace(/^(["'])(.*)\1$/, '$2').trim()).filter(Boolean))]
}

/** 「해 보기: 무엇을 하면 어떻게 되는지 · 화면 `#/settings`」: 화면은 이 앱의 주소만 읽는다 */
export function readTry(words, draft) {
  const to = /`?(#\/[^\s`)\]]+)`?/.exec(words)
  return { text: plain(to ? words.replace(to[0], '').replace(/(?:^|[ \t]*·)[ \t]*화면:?[ \t]*(?=·|$)/, '').trim() : words), to: to?.[1] ?? null, draft }
}

/** 첫 문장 (한 줄 설명이 없는 글에) */
export function firstSentence(section) {
  const p = plain((section ?? '').split(/\n\s*\n/)[0]?.replace(/^[-*][ \t]+/, '').split(/\n[-*][ \t]/)[0] ?? '')
  return (/^.*?[.?!](?=\s|$)/.exec(p)?.[0] ?? p) || null
}

/** 브랜치 이름에서 맡은 에이전트: 앱 고치기 대화(claude/app-<id 뒤 8자>)인지, 앱 밖의 어느 에이전트인지 */
export function branchAgent(branch) {
  const app = /^claude\/app-([\w-]+)$/.exec(branch)
  if (app) return { where: 'app', chat: app[1], name: null }
  const who = /^(claude|codex|gemini|agy)\//i.exec(branch)?.[1].toLowerCase()
  return { where: 'outside', chat: null, name: who ? { claude: 'Claude', codex: 'Codex', gemini: 'Gemini', agy: 'Antigravity' }[who] : null }
}
