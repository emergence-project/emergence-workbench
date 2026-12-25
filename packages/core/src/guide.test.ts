import { describe, expect, it } from 'vitest'
import { demoteHeadings, dropFileHeading, GUIDE_FILES, inAppGuide, skillPath } from './guide.js'

const app = [
  { file: 'AGENTS.md', text: '# AGENTS.md\n\n- 짧은 원칙' },
  { file: '.agents/rules/working.md', text: '# 기본 원칙\n\n- 먼저 읽는다\n\n### 지킬 것\n\n- 원고를 잃지 않는다' },
]

describe('갈래마다 받는 정본 파일 (GUIDE_FILES, 12/7)', () => {
  it('앱을 개발하는 갈래는 AGENTS.md와 세 규칙, 앱을 쓰는 갈래는 기본 원칙만', () => {
    // 명세 133: 앱 안과 앱 밖이 같은 글을 받는다
    expect(GUIDE_FILES.inside).toEqual(GUIDE_FILES.outside)
    expect(GUIDE_FILES.outside).toEqual(['AGENTS.md', '.agents/rules/working.md', '.agents/rules/development.md', '.agents/rules/management.md'])
    expect(GUIDE_FILES.use).toEqual(['.agents/rules/working.md'])
    expect(skillPath('rw-pr')).toBe('.agents/skills/rw-pr/SKILL.md')
  })
})

describe('앱 안 대화의 지침 (inAppGuide)', () => {
  const user = [{ file: 'rules/research.md', text: '# 연구 공통 규칙\n\n- 두괄식' }]
  it('세 층의 제목 아래 앱 지침(파일의 제목을 층 제목으로) · 사용자 원칙(제목을 내림) · 저장소 규칙을 차례로 둔다', () => {
    const t = inAppGuide({ branch: 'use', app, user, repo: [{ file: 'AGENTS.md', text: '# 이 저장소\n\n- 계획 먼저' }] })
    const at = (s: string) => t.indexOf(s)
    for (const s of ['## 앱 지침', '### AGENTS.md', '### 기본 원칙 (.agents/rules/working.md)', '#### 지킬 것', '## 사용자 원칙', '### rules/research.md', '#### 연구 공통 규칙', '## 저장소 규칙', '### 이 저장소 (AGENTS.md)']) expect(at(s), s).toBeGreaterThan(-1)
    expect(at('## 앱 지침')).toBeLessThan(at('## 사용자 원칙'))
    expect(at('## 사용자 원칙')).toBeLessThan(at('## 저장소 규칙'))
    expect(t).not.toContain('# 기본 원칙\n')
  })
  it('중앙(repo 없음)은 저장소 규칙 층이 없고, 저장소에 규칙 파일이 없으면 그렇다고 적는다. 사용자 원칙이 없어도 적는다', () => {
    expect(inAppGuide({ branch: 'use', app, user })).not.toContain('## 저장소 규칙')
    expect(inAppGuide({ branch: 'use', app, user, repo: [] })).toContain('(이 저장소에는 AGENTS.md가 없다)')
    expect(inAppGuide({ branch: 'use', app, user: [] })).toContain('(아직 없다: 설정 › 공통 규칙)')
    // 공통 규칙은 앱을 쓰는 에이전트만 받는다: 앱을 개발하는 대화에 그 설정을 가리키지 않는다
    expect(inAppGuide({ branch: 'inside', app, user: [] })).not.toContain('공통 규칙')
    expect(inAppGuide({ branch: 'use', app: [], user })).toContain('(이 앱에는 지침 파일이 없다)')
  })
  it('에이전트가 스스로 읽는 글은 이름만 적고, 지침 파일이 없다고 하지 않는다 (명세 133 C6)', () => {
    const t = inAppGuide({ branch: 'use', app: [], user, repo: [], own: { app: ['AGENTS.md'], repo: ['AGENTS.md'] } })
    expect(t.match(/스스로 읽는 글이라 여기에 넣지 않았다: `AGENTS\.md`/g)).toHaveLength(2)
    expect(t).not.toContain('지침 파일이 없다')
    expect(t).not.toContain('AGENTS.md가 없다')
  })
  it('스킬은 이름과 설명을 더 읽을 것에 적는다', () => {
    const t = inAppGuide({ branch: 'inside', app, user, skills: [{ name: 'rw-pr', description: 'PR을 열 때' }] })
    expect(t).toContain('- 스킬 `rw-pr`: PR을 열 때')
    expect(t).toContain('`pnpm agent:about <파일>`')
    // 앱을 쓰는 대화는 `about`을 도구 안내로 받는다: 적을 것이 없으면 제목도 없다
    expect(inAppGuide({ branch: 'use', app, user })).not.toContain('## 더 읽을 것')
  })
  it('파일의 첫 제목이 파일 이름과 같으면 뺀다 (앞의 주석은 둔다, 12/5)', () => {
    expect(dropFileHeading('# AGENTS.md\n\n- 규칙', 'AGENTS.md')).toBe('- 규칙')
    expect(dropFileHeading('<!-- 주석 -->\n\n# AGENTS.md\n\n- 규칙', 'AGENTS.md')).toBe('<!-- 주석 -->\n\n\n- 규칙')
    expect(dropFileHeading('# 이 저장소\n\n- 규칙', 'AGENTS.md')).toBe('# 이 저장소\n\n- 규칙')
    const t = inAppGuide({ branch: 'use', app: [], user: [], repo: [{ file: 'AGENTS.md', text: '# AGENTS.md\n\n- 규칙' }] })
    expect(t.match(/AGENTS\.md/g)).toHaveLength(1)
  })
  it('제목 내리기는 코드 블록 안을 건드리지 않는다', () => {
    expect(demoteHeadings('# a\n```\n# b\n```\n## c', 2)).toBe('### a\n```\n# b\n```\n#### c')
    expect(demoteHeadings('#### d\n###### e', 3)).toBe('###### d\n###### e')
  })
})
