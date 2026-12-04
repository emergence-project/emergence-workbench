import { describe, expect, it } from 'vitest'
import { aboutEntries } from './about-guide.js'
import { GUIDE_BLOCK_BEGIN, GUIDE_BLOCK_END, GUIDE_NOTICE, aboutOrder, assembleGuide, demoteHeadings, dropFileHeading, guideSections, inAboutOrder, inAppGuide, replaceBlock, skillFile, USER_SKILL_NOTICE, userBlock, userSkillFile } from './guide.js'

const sec = (front: string, ko: string) => `---\n${front}\n---\n<!-- ko -->\n${ko}\n<!-- en -->\n- English only\n### Decisions\n- 2026-01-01 english decision\n`

const FILES = [
  {
    key: 'principles/working',
    text: sec('title: { ko: 작업 원칙, en: Working }\nguide: [outside, inside, use]',
      '- 먼저 **읽는다** `pnpm agent:about` [소개](#/about/rules)\n  이어지는 줄\n  - 하위 [문서](https://example.com/doc)\n- 둘째\n### 지킬 것\n- 원고를 잃지 않는다\n### 결정\n- 2026-11-27 비밀 결정'),
  },
  { key: 'agents/dev', text: sec('title: { ko: 개발 규칙, en: Dev }\nguide: [outside, inside]', '- 브랜치는 `claude/…`') },
  { key: 'agents/use', text: sec('title: { ko: 쓰는 규칙, en: Use }\nguide: [use]', '- 기록으로 답한다') },
  {
    key: 'building/pr',
    text: sec('title: { ko: PR 올리기, en: Opening a PR }\nskill: rw-pr\nsummary:\n  ko: "PR을 올릴 때: 검사 · 설명"\n  en: Opening a PR',
      '- `pnpm test`를 돌린다\n### 지킬 것\n- CI 초록\n### 결정\n- 2026-12-01 스킬로'),
  },
  { key: 'building/inside-skill', text: sec('title: { ko: 앱 안 스킬, en: Inside skill }\nguide: [inside]\nskill: rw-inside\nsummary: { ko: 앱 안에서만, en: Inside only }', '- 안에서') },
  { key: 'home/plain', text: sec('title: { ko: 평범한 절, en: Plain }', '- 지침에 들지 않는다') },
]
const { entries, errors } = aboutEntries(FILES)
const order = ['principles/working', 'agents/dev', 'agents/use', 'building/pr', 'building/inside-skill', 'home/plain']
const sections = inAboutOrder(entries, order)

describe('지침 조립 (assembleGuide)', () => {
  it('outside: 알림 줄 · AGENTS.md 제목 · 갈래 절의 본문과 지킬 것 · 더 읽을 것', () => {
    expect(errors).toEqual([])
    const g = assembleGuide({ sections, branch: 'outside' })
    expect(g.split('\n')[0]).toBe(GUIDE_NOTICE)
    expect(g).toContain('\n# AGENTS.md\n')
    expect(g).toContain([
      '## 작업 원칙', '',
      '- 먼저 **읽는다** `pnpm agent:about` 소개 이어지는 줄',
      '  - 하위 [문서](https://example.com/doc)',
      '- 둘째', '',
      '### 지킬 것', '',
      '- 원고를 잃지 않는다',
    ].join('\n'))
    expect(g.indexOf('## 작업 원칙')).toBeLessThan(g.indexOf('## 개발 규칙'))
    expect(g).not.toContain('## 쓰는 규칙')
    expect(g).not.toContain('평범한 절')
    expect(g.endsWith([
      '## 더 읽을 것', '',
      '- 고칠 파일의 소개 절: `pnpm agent:about <파일>`',
      '- 스킬 `rw-pr`: PR을 올릴 때: 검사 · 설명', '',
    ].join('\n'))).toBe(true)
  })

  it('세 갈래가 서로 다른 글을 만든다', () => {
    const [out, inside, use] = (['outside', 'inside', 'use'] as const).map((branch) => assembleGuide({ sections, branch }))
    expect(new Set([out, inside, use]).size).toBe(3)
    expect(inside).toContain('## 개발 규칙')
    expect(inside).toContain('## 앱 안 스킬')
    expect(inside).toContain('- 스킬 `rw-inside`: 앱 안에서만')
    expect(out).not.toContain('rw-inside')
    expect(use).toContain('## 쓰는 규칙')
    expect(use).not.toContain('## 개발 규칙')
    expect(use).not.toContain('# AGENTS.md')
  })

  it('결정은 어느 갈래에도 들지 않고, 링크는 글만 남는다', () => {
    for (const branch of ['outside', 'inside', 'use'] as const) {
      const g = assembleGuide({ sections, branch })
      expect(g).not.toMatch(/결정|Decisions|비밀 결정|English/)
      expect(g).not.toContain('#/about')
      expect(g).not.toContain('](#')
    }
  })
})

describe('받는 절의 세 층 (guideSections)', () => {
  const keys = (branch: 'inside' | 'use', layers?: Parameters<typeof guideSections>[2]) => guideSections(sections, branch, layers).map((e) => e.key)
  it('층이 없으면 앱 기본값(guide:에 그 갈래를 적은 절)이다', () => {
    expect(keys('use')).toEqual(['principles/working', 'agents/use'])
  })
  it('층이 절을 더하고, 뒤의 층이 앞의 층이 더한 절을 뺄 수 있다. 소개의 차례를 지킨다', () => {
    expect(keys('use', [{ add: ['home/plain', 'agents/dev'] }])).toEqual(['principles/working', 'agents/dev', 'agents/use', 'home/plain'])
    expect(keys('use', [{ add: ['home/plain'] }, { remove: ['home/plain'] }])).toEqual(['principles/working', 'agents/use'])
  })
  it('앱 기본값은 어느 층도 빼지 못하고, 없는 키는 건너뛴다', () => {
    expect(keys('use', [{ remove: ['principles/working'] }, { add: ['no/such'] }])).toEqual(['principles/working', 'agents/use'])
  })
  it('fixed 층이 더한 절은 뒤 층이 빼지 못한다 (피드백 대화의 피드백 처리 규칙, 12/4 D2)', () => {
    expect(keys('use', [{ add: ['home/plain'], fixed: true }, { remove: ['home/plain'] }])).toEqual(['principles/working', 'agents/use', 'home/plain'])
  })
})

describe('앱 안 대화의 지침 (inAppGuide)', () => {
  const user = [{ file: 'rules/all.md', text: '# 모든 에이전트 원칙\n\n1. 두괄식\n```\n# 코드\n```' }]
  it('세 층의 제목 아래 앱 원칙 · 사용자 원칙(제목을 내림) · 저장소 규칙을 차례로 둔다', () => {
    const g = inAppGuide({ sections, branch: 'use', user, repo: [{ file: 'AGENTS.md', text: '# 저장소\n- 계획 먼저' }] })
    expect(g.startsWith('# 앱을 쓰는 에이전트의 지침\n')).toBe(true)
    expect(g).not.toContain(GUIDE_NOTICE)
    const at = (x: string) => { const i = g.indexOf(x); expect(i, x).toBeGreaterThan(-1); return i }
    expect(at('## 앱 원칙 (앱 소개)')).toBeLessThan(at('### 작업 원칙'))
    expect(at('#### 지킬 것')).toBeLessThan(at('## 사용자 원칙'))
    expect(at('### rules/all.md\n\n#### 모든 에이전트 원칙')).toBeLessThan(at('## 저장소 규칙'))
    expect(g).toContain('```\n# 코드\n```')
    expect(at('### AGENTS.md\n\n#### 저장소')).toBeLessThan(at('## 더 읽을 것'))
    expect(g).toContain('- 앱 소개의 다른 절: MCP `about`')
    expect(g).not.toContain('## 개발 규칙')
  })
  it('중앙(repo 없음)은 저장소 규칙 층이 없고, 저장소에 규칙 파일이 없으면 그렇다고 적는다. 사용자 원칙이 없어도 적는다', () => {
    expect(inAppGuide({ sections, branch: 'use', user: [] })).not.toContain('## 저장소 규칙')
    const g = inAppGuide({ sections, branch: 'inside', user: [], repo: [] })
    expect(g).toContain('(아직 없다: 설정 › 공통 규칙)')
    expect(g).toContain('(이 저장소에는 AGENTS.md가 없다)')
    expect(g).toContain('### 개발 규칙')
    expect(g).toContain('- 고칠 파일의 소개 절: `pnpm agent:about <파일>`')
  })
  it('종류별 · 프로젝트별 층을 겹친다', () => {
    expect(inAppGuide({ sections, branch: 'use', user: [], layers: [{ add: ['home/plain'] }] })).toContain('### 평범한 절')
  })
  it('앱을 쓰는 갈래에는 guide를 비운 스킬을 가리키지 않고, 앱을 개발하는 갈래에는 그대로 가리킨다 (12/5)', () => {
    const of = (branch: 'outside' | 'inside' | 'use') => assembleGuide({ sections, branch })
    expect(of('use')).not.toContain('스킬 `')
    expect(of('outside')).toContain('스킬 `rw-pr`')
    expect(of('inside')).toContain('스킬 `rw-pr`')
  })
  it('저장소 규칙 파일의 첫 제목이 파일 이름과 같으면 뺀다 (앞의 주석은 둔다, 12/5)', () => {
    expect(dropFileHeading('# AGENTS.md\n\n- 규칙', 'AGENTS.md')).toBe('- 규칙')
    expect(dropFileHeading('<!-- 생성 -->\n\n# AGENTS.md\n\n- 규칙', 'AGENTS.md')).toBe('<!-- 생성 -->\n\n\n- 규칙')
    expect(dropFileHeading('# 이 저장소\n\n- 규칙', 'AGENTS.md')).toBe('# 이 저장소\n\n- 규칙')
    const t = inAppGuide({ sections, branch: 'use', user: [], repo: [{ file: 'AGENTS.md', text: '# AGENTS.md\n\n- 규칙' }] })
    expect(t.match(/AGENTS\.md/g)).toHaveLength(1)
  })
  it('제목 내리기는 코드 블록 안을 건드리지 않는다', () => {
    expect(demoteHeadings('# a\n```\n# b\n```\n## c', 2)).toBe('### a\n```\n# b\n```\n#### c')
    expect(demoteHeadings('#### d\n###### e', 3)).toBe('###### d\n###### e')
  })
})

describe('스킬 파일 (skillFile)', () => {
  it('이름 · 설명 머리말, 알림 줄, 제목, 본문과 지킬 것 (결정은 없다)', () => {
    const pr = sections.find((e) => e.key === 'building/pr')!
    expect(skillFile(pr)).toBe([
      '---', 'name: rw-pr', 'description: "PR을 올릴 때: 검사 · 설명"', '---', GUIDE_NOTICE, '',
      '# PR 올리기', '', '- `pnpm test`를 돌린다', '', '## 지킬 것', '', '- CI 초록', '',
    ].join('\n'))
    expect(() => skillFile(sections.find((e) => e.key === 'home/plain')!)).toThrow(/스킬/)
  })
})

describe('사용자 파일의 관리 구역 (userBlock · replaceBlock)', () => {
  const block = userBlock('\n원칙 하나\n원칙 둘\n')
  it('구역은 표시 줄 두 개 사이의 글이다', () => {
    expect(block).toBe(`${GUIDE_BLOCK_BEGIN}\n원칙 하나\n원칙 둘\n${GUIDE_BLOCK_END}`)
    expect(() => userBlock(`x ${GUIDE_BLOCK_END}`)).toThrow()
  })
  it('없으면 빈 줄 하나를 두고 끝에 더하고, 두 번 불러도 같다', () => {
    expect(replaceBlock('', block)).toBe(`${block}\n`)
    const mine = '# 내 설정\n\n손으로 쓴 줄'
    const once = replaceBlock(mine, block)
    expect(once).toBe(`${mine}\n\n${block}\n`)
    expect(replaceBlock(once, block)).toBe(once)
    expect(replaceBlock(`${mine}\n`, block)).toBe(`${mine}\n\n${block}\n`)
  })
  it('있는 구역만 바꾸고 구역 밖의 글은 한 바이트도 바꾸지 않는다', () => {
    const before = '앞의 글\r\n  들여 쓴 줄\n\n'
    const after = '\n\n뒤의 글 (끝 줄바꿈 없음)'
    const old = `${before}${userBlock('옛 원칙')}${after}`
    const next = replaceBlock(old, block)
    expect(next).toBe(`${before}${block}${after}`)
    expect(replaceBlock(next, block)).toBe(next)
  })
})

describe('사용자 스킬 (userSkillFile)', () => {
  it('머리말의 skill · summary로 이름 · 설명을, 머리말 뒤 본문으로 스킬 본문을 만든다', () => {
    const src = '---\ntitle: 보고 양식\nskill: report\nsummary: 보고를 쓸 때 쓴다: 양식 # 말투\n---\n\n# 보고 양식\n\n본문\n'
    expect(userSkillFile(src)).toEqual({
      name: 'report',
      text: `---\nname: report\ndescription: "보고를 쓸 때 쓴다: 양식 # 말투"\n---\n${USER_SKILL_NOTICE}\n\n# 보고 양식\n\n본문\n`,
    })
  })
  it('skill이 없는 원칙 파일은 스킬이 아니다', () => {
    expect(userSkillFile('---\ntitle: 모든 에이전트 원칙\n---\n# 원칙\n')).toBeNull()
    expect(userSkillFile('# 머리말 없음\n')).toBeNull()
  })
  it('이름이 폴더 이름으로 안전하지 않거나 summary가 없으면 멈춘다', () => {
    expect(() => userSkillFile('---\nskill: ../x\nsummary: s\n---\nb')).toThrow()
    expect(() => userSkillFile('---\nskill: report\n---\nb')).toThrow()
  })
})

describe('소개의 절 차례 (aboutOrder)', () => {
  it('쪽 차례(PARTS)와 쪽 파일의 sections 차례를 따르고, 없는 절은 뒤에 키 차례로', () => {
    const content = "import * as b from './about/b'\nimport * as a from './about/a'\nconst PARTS = [b, a]\n"
    const pages = {
      a: "const one = mdSection('a/one')\nexport const ko = { sections: [one.ko] }\nexport const en = { sections: [one.en] }",
      b: "import * as tsx from './b/tsx-part'\nconst two = mdSection('b/two')\nconst one = mdSection('b/one')\nexport const ko = {\n  sections: [two.ko, tsx.ko, one.ko],\n}",
    }
    const keys = aboutOrder(content, pages)
    expect(keys).toEqual(['b/two', 'b/tsx-part', 'b/one', 'a/one'])
    const fake = (key: string) => ({ key, md: entries[0]!.md })
    expect(inAboutOrder(['z/z', 'a/one', 'b/one', 'c/c', 'b/two'].map(fake), keys).map((e) => e.key)).toEqual(['b/two', 'b/one', 'a/one', 'c/c', 'z/z'])
  })
})
