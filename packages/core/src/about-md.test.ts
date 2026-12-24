import { describe, expect, it } from 'vitest'
import { ABOUT_DECISION_MAX, aboutCardProblems, aboutDecisionParts, aboutExtensionsOf, aboutFeaturesOf, aboutGlobMatch, aboutInline, aboutLineText, aboutWithSource, aboutYaml, parseAboutMd, type AboutMd } from './about-md.js'
import { aboutDecisions } from './about-decisions.js'

const SAMPLE = `---
id: edits
title: { ko: 수정 검토, en: Edit review }
summary:
  ko: 고친 곳을 문단마다 봅니다: 전과 후.
  en: "Review: before and after."
code:
  - apps/web/src/AgentEditsPage.tsx
  - apps/server/src/agentEdits*.ts
mcp: [edit_note, list_edit_reviews]
prs: [103, 137]
---
<!-- ko -->
- 첫 항목 **굵게** \`코드\` [링크](#/about/agents)
  이어지는 줄

- 둘째 \\\`그대로\\\`
### 지킬 것
- 깨면 안 됨
### 결정
- 2026-11-16 제안으로
<!-- en -->
- First **bold**
  more

- Second
### Keep
- Must hold
### Decisions
- 2026-11-16 suggestions
`

describe('소개 절 파일 (.md)', () => {
  it('머리말과 두 언어 본문을 읽는다', () => {
    const m = parseAboutMd(SAMPLE)
    expect(m).toMatchObject({ id: 'edits', title: { ko: '수정 검토', en: 'Edit review' }, mcp: ['edit_note', 'list_edit_reviews'], prs: [103, 137] })
    expect(m.summary).toEqual({ ko: '고친 곳을 문단마다 봅니다: 전과 후.', en: 'Review: before and after.' })
    expect(m.code).toEqual(['apps/web/src/AgentEditsPage.tsx', 'apps/server/src/agentEdits*.ts'])
    expect(m.ko.items.map(aboutLineText)).toEqual(['첫 항목 굵게 코드 링크 이어지는 줄', '둘째 `그대로`'])
    expect(m.ko.keep.map(aboutLineText)).toEqual(['깨면 안 됨'])
    expect(m.en.decisions.map(aboutLineText)).toEqual(['2026-11-16 suggestions'])
    expect(m.en.items).toHaveLength(m.ko.items.length)
  })

  it('하위 항목: 지금 동작의 항목 밑에 두 칸 들여 "- " (11/27 용어의 위계)', () => {
    const md = ['---', 'title: { ko: 용어, en: Terms }', '---', '- **프로젝트** 연구 하나', '  - **주제** 소주제', '    이어지는 줄', '  - **노트** 문서', '- **설정**', '<!-- en -->', '- Project', '  - Topic', '- Settings'].join('\n')
    const m = parseAboutMd(md)
    expect(m.ko.items.map(aboutLineText)).toEqual(['프로젝트 연구 하나', '설정'])
    expect(m.ko.sub.map((xs) => xs.map(aboutLineText))).toEqual([['주제 소주제 이어지는 줄', '노트 문서'], []])
    expect(m.en.sub.map((xs) => xs.length)).toEqual([1, 0])
    expect(() => parseAboutMd(md.replace('- **프로젝트** 연구 하나', '### 지킬 것\n- 하나'))).toThrow(/하위 항목/)
  })

  it('한 줄 안의 굵게 · 코드 · 링크', () => {
    expect(aboutInline('a **b `c`** [d](#/x) e')).toEqual(['a ', { b: ['b ', { code: 'c' }] }, ' ', { a: ['d'], href: '#/x' }, ' e'])
  })

  it('모르는 칸 · 머리말 없음은 오류', () => {
    expect(() => parseAboutMd('본문만')).toThrow()
    expect(() => parseAboutMd('---\ntitle: { ko: a, en: b }\n---\n### 기타\n- x\n<!-- en -->\n- y')).toThrow(/모르는 칸/)
    expect(() => aboutYaml('이상한 줄')).toThrow()
  })

  it('glob', () => {
    expect(aboutGlobMatch('apps/server/src/agentEdits*.ts', 'apps/server/src/agentEditsDiff.ts')).toBe(true)
    expect(aboutGlobMatch('apps/server/src/agentEdits*.ts', 'apps/server/src/x/agentEdits.ts')).toBe(false)
    expect(aboutGlobMatch('apps/web/src/styles/**', 'apps/web/src/styles/a/b.css')).toBe(true)
    expect(aboutGlobMatch('apps/**/Problem*.tsx', 'apps/web/src/ProblemChart.tsx')).toBe(true)
  })
})

describe('소개 절 파일: 말없이 글이 바뀌지 않는다 (검토 11/27)', () => {
  const head = (y: string) => `---\ntitle: { ko: a, en: b }\n${y}\n---\n- x\n<!-- en -->\n- y\n`
  it('값 안의 # · 따옴표 · 숫자 모양 글은 그대로', () => {
    expect(parseAboutMd(head('summary:\n  ko: 이슈 #12 참조\n  en: "Flow" and "x"\nid: 007')).summary).toEqual({ ko: '이슈 #12 참조', en: '"Flow" and "x"' })
    expect(parseAboutMd(head('id: 007')).id).toBe('007')
    expect(parseAboutMd(head('title2: a #b')).title.ko).toBe('a')
  })
  it('{ } 안에 쉼표가 든 값은 오류', () => {
    expect(() => parseAboutMd('---\ntitle: { ko: 쓰기, 읽기, en: Write }\n---\n- x\n<!-- en -->\n- y\n')).toThrow(/쉼표/)
  })
  it('항목이 아닌 줄 · en 줄 개수는 오류', () => {
    const t = (b: string) => () => parseAboutMd(`---\ntitle: { ko: a, en: b }\n---\n${b}`)
    expect(t('- x\n이어짐\n<!-- en -->\n- y')).toThrow(/항목/)
    expect(t('- x\n\n  떨어진 줄\n<!-- en -->\n- y')).toThrow(/항목/)
    expect(t('- x\n---\n<!-- en -->\n- y')).toThrow(/항목/)
    expect(t('- x\n<!-- en -->\n- y\n<!-- en -->\n- z')).toThrow(/하나/)
  })
})

describe('소개 절 파일: 스킬과 정본 파일 (skill · source, 12/7)', () => {
  const head = (y: string) => `---\ntitle: { ko: a, en: b }\nsummary: { ko: 요약, en: Summary }\n${y}\n---\n- x\n<!-- en -->\n- y\n`
  it('skill 이름과 source 경로를 읽는다 (없으면 없음)', () => {
    expect(parseAboutMd(head('skill: rw-pr\nsource: .agents/skills/rw-pr/SKILL.md'))).toMatchObject({ skill: 'rw-pr', source: '.agents/skills/rw-pr/SKILL.md' })
    const none = parseAboutMd(head('id: x'))
    expect('skill' in none).toBe(false)
    expect('source' in none).toBe(false)
  })
  it('kebab-case가 아닌 스킬 · 요약 없는 스킬은 오류', () => {
    expect(() => parseAboutMd(head('skill: RW_pr'))).toThrow(/kebab-case/)
    expect(() => parseAboutMd(head('skill: rw-'))).toThrow(/kebab-case/)
    expect(() => parseAboutMd('---\ntitle: { ko: a, en: b }\nskill: rw-pr\n---\n- x\n<!-- en -->\n- y\n')).toThrow(/summary/)
  })
  it('aboutWithSource: 정본 파일의 본문(첫 제목을 뺀)을 한국어 본문 앞에, description을 summary.ko로 넣는다', () => {
    const md = '---\ntitle: { ko: PR, en: PR }\nsummary:\n  en: Opening a PR\nskill: rw-pr\nsource: .agents/skills/rw-pr/SKILL.md\n---\n<!-- ko -->\n### 결정\n- 2026-12-07 정본을 옮김\n<!-- en -->\n- English\n'
    const files: Record<string, string> = { '.agents/skills/rw-pr/SKILL.md': '---\nname: rw-pr\ndescription: "PR을 열 때: 검사"\n---\n\n# PR\n\n- `pnpm test`를 돌린다\n' }
    const m = parseAboutMd(aboutWithSource(md, (f) => files[f]))
    expect(m.summary).toEqual({ ko: 'PR을 열 때: 검사', en: 'Opening a PR' })
    expect(m.ko.items).toEqual([[{ code: 'pnpm test' }, '를 돌린다']])
    expect(m.ko.decisions).toHaveLength(1)
    // 정본의 작은 제목은 굵은 항목이 된다
    const sub = parseAboutMd(aboutWithSource(md, () => '---\ndescription: "d"\n---\n# PR\n- a\n\n## 부품\n\n- b\n'))
    expect(sub.ko.items).toEqual([['a'], [{ b: ['부품'] }], ['b']])
    expect(aboutWithSource(head('id: x'), () => undefined)).toBe(head('id: x'))
    expect(() => aboutWithSource(md, () => undefined)).toThrow(/source/)
    expect(() => aboutWithSource(md.replace('summary:\n', 'summary:\n  ko: 둘\n'), (f) => files[f])).toThrow(/summary\.ko/)
  })
  it('규칙(.agents/rules/)의 정본은 영어다: 영어 본문에 넣고 한국어 번역은 그대로 둔다 (명세 133)', () => {
    const md = '---\ntitle: { ko: 원칙, en: Rules }\nsource: .agents/rules/working.md\n---\n<!-- ko -->\n- 번역\n### 결정\n- 정함\n<!-- en -->\n### Decisions\n- Decided\n'
    const m = parseAboutMd(aboutWithSource(md, () => '---\nsummary: { ko: a, en: b }\n---\n# Rules\n\n- Canon $& text\n'))
    expect(m.ko.items).toEqual([['번역']])
    expect(m.en.items).toEqual([['Canon $& text']])
    expect([m.ko.decisions.length, m.en.decisions.length]).toEqual([1, 1])
    expect(() => aboutWithSource(md.replace('<!-- en -->', ''), () => 'x')).toThrow(/<!-- en -->/)
  })
})

describe('영어가 없는 절 (명세 133)', () => {
  it('제목 · 요약 · 본문의 영어 자리에 한국어를 넣고 untranslated를 단다', () => {
    const m = parseAboutMd('---\ntitle: 새 글\nsummary: 한 줄, 요약입니다.\ncode: [a.ts]\n---\n- 본문\n### 결정\n- 정함\n')
    expect(m).toMatchObject({ title: { ko: '새 글', en: '새 글' }, summary: { ko: '한 줄, 요약입니다.', en: '한 줄, 요약입니다.' }, untranslated: true })
    expect(m.en).toEqual(m.ko)
    expect(m.ko.items.map(aboutLineText)).toEqual(['본문'])
  })
  it('일부만 영어여도 untranslated, 다 있으면 달지 않는다', () => {
    expect(parseAboutMd('---\ntitle: { ko: 가, en: A }\nsummary: 요약\n---\n- 본문\n<!-- en -->\n- Body\n')).toMatchObject({ title: { en: 'A' }, summary: { en: '요약' }, untranslated: true })
    expect(parseAboutMd(SAMPLE).untranslated).toBeUndefined()
  })
  it('한국어 제목이 없거나 <!-- en -->이 둘이면 던진다', () => {
    expect(() => parseAboutMd('---\ntitle: { en: A }\n---\n- 본문\n')).toThrow('title')
    expect(() => parseAboutMd('---\ntitle: 가\n---\n- 본문\n<!-- en -->\n- a\n<!-- en -->\n- b\n')).toThrow('하나만')
  })
})

describe('소개 카드 (12/7 소개 기준)', () => {
  const md = (head: string[], ko: string[], en: string[]) => ['---', 'id: x', 'title: { ko: 가, en: A }', 'summary: { ko: 요약, en: Summary }', ...head, '---', ...ko, '<!-- en -->', ...en].join('\n')
  const sec = (ko: string, en: string, ...xs: string[]) => [[`### ${ko}`, ...xs], [`### ${en}`, ...xs.map((x) => x.replace('실제로 쓴다', 'actually use'))]] as const
  const body = (...groups: (readonly [readonly string[], readonly string[]])[]) => [groups.flatMap((g) => g[0]), groups.flatMap((g) => g[1])] as const
  const defBody = body(sec('목적', 'Purpose', '- p'), sec('의도', 'Intent', '- i'), sec('구성요소', 'Components', '- **노트** n'), sec('지킬 것', 'Keep', '- k'), sec('결정', 'Decisions', '- d'))
  const featBody = body(sec('목적', 'Purpose', '- p'), sec('의도', 'Intent', '- i'), sec('완료 조건', 'Done condition', '- 사용자가 실제로 쓴다'), sec('범위 밖', 'Out of scope', '- o'), sec('중단 조건', 'Stop when', '- s'), sec('지킬 것', 'Keep', '- k'), sec('결정', 'Decisions', '- d'))
  const extBody = body(sec('목적', 'Purpose', '- p'), sec('끄면 달라지는 것', 'When off', '- w'))
  const def = md(['card: definition', 'tier: core'], [...defBody[0]], [...defBody[1]])
  const feat = (extra: string[] = []) => md(['card: feature', 'tier: core', 'status: active', 'goal: { ko: 목표, en: Goal }', 'definition: library/notes', 'component: 노트', ...extra], [...featBody[0]], [...featBody[1]]).replace('id: x', 'id: f')
  const ext = md(['card: extension', 'tier: optional', 'attaches: [library/notes]'], [...extBody[0]], [...extBody[1]])

  it('세 카드의 머리말과 칸을 읽는다', () => {
    const d = parseAboutMd(def)
    expect(d).toMatchObject({ card: 'definition', tier: 'core', attaches: [], unmoved: false })
    expect(d.ko.components.map(aboutLineText)).toEqual(['노트 n'])
    const f = parseAboutMd(feat())
    expect(f).toMatchObject({ card: 'feature', status: 'active', goal: { ko: '목표', en: 'Goal' }, definition: 'library/notes', component: '노트' })
    expect(f.en.outOfScope.map(aboutLineText)).toEqual(['o'])
    expect(parseAboutMd(ext)).toMatchObject({ card: 'extension', tier: 'optional', attaches: ['library/notes'] })
  })

  it('전에 쓴 칸 이름(종결 조건)의 글도 같게 읽는다 (명세 133 C37)', () => {
    expect(parseAboutMd(feat().replace('### 완료 조건', '### 종결 조건').replace('### Done condition', '### Done when'))).toEqual(parseAboutMd(feat()))
  })

  it('카드 규칙을 어기면 오류', () => {
    expect(() => parseAboutMd(def.replace('tier: core', 'tier: optional'))).toThrow(/본체/)
    expect(() => parseAboutMd(feat().replace('status: active', 'status: maybe'))).toThrow(/status/)
    expect(() => parseAboutMd(feat().replace('goal: { ko: 목표, en: Goal }\n', ''))).toThrow(/goal/)
    expect(() => parseAboutMd(feat(['attaches: [library/notes]']))).toThrow(/attaches/)
    expect(() => parseAboutMd(feat().replace('### 범위 밖\n- o\n', ''))).toThrow(/범위 밖/)
    expect(() => parseAboutMd(feat().replace('- 사용자가 실제로 쓴다', '- 끝난다'))).toThrow(/완료 조건/)
    expect(() => parseAboutMd(ext.replace('### 목적', '### 의도\n- x\n### 목적'))).toThrow(/없는 칸/)
    expect(() => parseAboutMd(def.replace('### 목적', '### 끄면 달라지는 것\n- x\n### 목적'))).toThrow(/없는 칸/)
    expect(() => parseAboutMd(def.replace('- **노트** n', '- **노트** n\n- **기록** r'))).toThrow(/줄 수/)
    expect(() => parseAboutMd(def.replace('tier: core', 'tier: core\ngoal: 문자열'))).toThrow(/goal/)
    expect(() => parseAboutMd(def.replace('id: x\n', ''))).toThrow(/id/)
    expect(() => parseAboutMd(def.replace('tier: core', 'tier: core\nunmoved: yes'))).toThrow(/unmoved/)
    // 카드가 아닌 절은 카드 칸 · 키를 쓰지 않는다
    expect(() => parseAboutMd(md(['tier: core'], ['- x'], ['- y']))).toThrow(/카드/)
    expect(() => parseAboutMd(md([], ['### 목적', '- x'], ['### Purpose', '- y']))).toThrow(/카드/)
  })

  it('의도는 intent: confirmed가 없으면 초안이다 (12/7)', () => {
    expect(parseAboutMd(def).intentConfirmed).toBe(false)
    expect(parseAboutMd(feat(['intent: confirmed'])).intentConfirmed).toBe(true)
    expect(() => parseAboutMd(feat(['intent: yes']))).toThrow(/intent/)
    expect(() => parseAboutMd(ext.replace('tier: optional', 'tier: optional\nintent: confirmed'))).toThrow(/intent/)
    expect(() => parseAboutMd(md(['intent: confirmed'], ['- x'], ['- y']))).toThrow(/카드/)
  })

  it('옮기기 전(unmoved)은 칸 검사와 목표를 미룬다', () => {
    const m = parseAboutMd(md(['card: definition', 'tier: core', 'unmoved: true'], ['- 옛 항목'], ['- old']))
    expect(m).toMatchObject({ card: 'definition', unmoved: true })
    const f = parseAboutMd(md(['card: feature', 'tier: core', 'status: active', 'definition: library/notes', 'unmoved: true'], ['- 옛 항목'], ['- old']))
    expect(f.goal).toBeUndefined()
  })

  it('12/7 검토로 연 것: 첫 칸 위 동작, 확장의 지킬 것 · 결정, 완료 조건의 다른 말', () => {
    expect(parseAboutMd(def.replace('### 목적', '- 동작 한 줄\n### 목적')).ko.items.map(aboutLineText)).toEqual(['동작 한 줄'])
    expect(parseAboutMd(ext.replace('### 목적', '### 결정\n- 새 설치에서는 꺼짐\n### 목적')).ko.decisions).toHaveLength(1)
    expect(parseAboutMd(feat().replace('사용자가 실제로 쓴다', '사용자는 흐름을 실제 연구에 쓴다')).card).toBe('feature')
  })

  it('결정 번호: 날짜 · 절 키 · 차례로 세고, 날짜 없는 줄은 세지 않는다 (12/7 8단계)', () => {
    const dec = (ko: string[], en: string[]) => parseAboutMd(SAMPLE.replace('- 2026-11-16 제안으로', ko.join('\n')).replace('- 2026-11-16 suggestions', en.join('\n')))
    const all = new Map<string, AboutMd>([
      ['b/two', dec(['- 2026-12-01 나중', '- 2026-10-02 먼저'], ['- 2026-12-01 later', '- 2026-10-02 first'])],
      ['a/one', dec(['- 정한 것이 아직 없습니다', '- 2026-12-01 같은 날 앞 키'], ['- Nothing yet', '- 2026-12-01 same day'])],
    ])
    expect(aboutDecisions(all).map((d) => [d.n, d.key, d.index, d.date, aboutLineText(d.en)])).toEqual([
      [1, 'b/two', 1, '2026-10-02', '2026-10-02 first'],
      [2, 'a/one', 1, '2026-12-01', '2026-12-01 same day'],
      [3, 'b/two', 0, '2026-12-01', '2026-12-01 later'],
    ])
    // 옮긴 절은 처음 키로 세워 번호가 그대로다 (명세 133)
    const moved = new Map([['z/one', { ...all.get('a/one')!, was: ['a/one'] }], ['b/two', all.get('b/two')!]])
    expect(aboutDecisions(moved).map((d) => d.key)).toEqual(['b/two', 'z/one', 'b/two'])
  })

  it('카드끼리: 기능 표 · 붙는 확장을 모으고, 없는 곳을 가리키면 알린다', () => {
    const all = new Map<string, AboutMd>([['library/notes', parseAboutMd(def)], ['library/edit', parseAboutMd(feat())], ['ext/sync', parseAboutMd(ext)]])
    expect(aboutCardProblems(all)).toEqual([])
    expect(aboutFeaturesOf(all, 'library/notes').map((x) => x.key)).toEqual(['library/edit'])
    expect(aboutExtensionsOf(all, 'library/notes').map((x) => x.key)).toEqual(['ext/sync'])
    all.set('library/edit2', parseAboutMd(feat().replace('component: 노트', 'component: 노').replace('id: f', 'id: g')))
    expect(aboutCardProblems(all)).toEqual(['library/edit2: component 노은 library/notes의 구성요소에 없습니다'])
    all.set('library/edit2', parseAboutMd(feat()))
    expect(aboutCardProblems(all)).toEqual(['library/edit2: id f가 library/edit와 겹칩니다'])
    all.set('library/edit2', parseAboutMd(feat().replace('definition: library/notes', 'definition: ext/sync').replace('component: 노트\n', '').replace('id: f', 'id: g')))
    expect(aboutCardProblems(all)).toEqual(['library/edit2: 확장 카드 ext/sync 아래 기능은 본체(core)일 수 없습니다'])
    all.delete('library/edit2')
    all.delete('library/notes')
    expect(aboutCardProblems(all)).toHaveLength(2)
  })
})

describe('결정 양식 (할 일 17, 12/12)', () => {
  const sec = (ko: string, en: string) => `---\ntitle: { ko: 가, en: A }\n---\n<!-- ko -->\n- 동작\n### 결정\n${ko}\n<!-- en -->\n- Behavior\n### Decisions\n${en}\n`
  const full = (d: string, s = '문장') => `- **${s}** (${d})\n  - 까닭: 왜\n  - 다시 볼 때: 언제\n  - 출처: #1`
  const fullEn = (d: string) => `- **Sentence** (${d})\n  - Why: because\n  - Revisit when: later\n  - Source: #1`

  it('첫 줄은 굵은 문장과 끝의 날짜, 아래 줄은 칸 이름으로 읽는다', () => {
    const m = parseAboutMd(sec(full('2026-12-12'), fullEn('2026-12-12')))
    expect(aboutDecisionParts(m.ko.decisions[0]!)).toEqual({ form: 'new', date: '2026-12-12', text: ['문장'] })
    expect(m.ko.decisionNotes[0]!.map((n) => [n.field, aboutLineText(n.text)])).toEqual([['why', '왜'], ['revisit', '언제'], ['source', '#1']])
    expect(m.en.decisionNotes[0]!.map((n) => n.field)).toEqual(['why', 'revisit', 'source'])
    const [d] = aboutDecisions(new Map([['a/b', m]]))
    expect(d).toMatchObject({ n: 1, date: '2026-12-12', notes: { ko: [{ field: 'why' }, { field: 'revisit' }, { field: 'source' }] } })
  })

  it('옛 꼴(날짜로 시작)과 자리 채움도 읽는다', () => {
    expect(aboutDecisionParts([{ code: 'x' }])).toEqual({ form: 'other', text: [{ code: 'x' }] })
    expect(aboutDecisionParts(['2026-11-16 ', { code: 'gh' }, ' 묻기'])).toEqual({ form: 'old', date: '2026-11-16', text: [{ code: 'gh' }, ' 묻기'] })
  })

  it('꼴이 틀리면 실패한다: 모르는 칸 · 차례 · 옛 꼴 밑의 줄', () => {
    expect(() => parseAboutMd(sec('- **문장** (2026-11-01)\n  - 이유: 왜', '- **S** (2026-11-01)'))).toThrow(/결정 아래 줄/)
    expect(() => parseAboutMd(sec('- **문장** (2026-11-01)\n  - 출처: #1\n  - 까닭: 왜', '- **S** (2026-11-01)'))).toThrow(/차례/)
    expect(() => parseAboutMd(sec('- 2026-11-01 문장\n  - 까닭: 왜', '- 2026-11-01 S'))).toThrow(/첫 줄/)
  })

  it('12/12부터의 결정은 ko · en 모두 까닭 · 다시 볼 때 · 출처를 갖춘다 (그 전 결정은 빈 칸을 둔다)', () => {
    expect(() => parseAboutMd(sec('- **문장** (2026-12-11)', '- **S** (2026-12-11)'))).not.toThrow()
    expect(() => parseAboutMd(sec('- **문장** (2026-12-12)\n  - 까닭: 왜', fullEn('2026-12-12')))).toThrow(/다시 볼 때 · 출처/)
    expect(() => parseAboutMd(sec(full('2026-12-12'), '- **S** (2026-12-12)'))).toThrow(/다시 볼 때|까닭/)
    expect(() => parseAboutMd(sec('- 2026-12-12 문장', '- 2026-12-12 S'))).toThrow(/\*\*결정 문장\*\*/)
    expect(() => parseAboutMd(sec(full('2026-12-12'), fullEn('2026-12-13')))).toThrow(/날짜/)
  })

  it('12/12부터 결정을 더한 절은 결정이 10개까지다 (12/8 사용자 결정)', () => {
    const old = Array.from({ length: ABOUT_DECISION_MAX }, (_, i) => `- **옛 ${i}** (2026-11-0${i % 9 + 1})`).join('\n')
    const oldEn = Array.from({ length: ABOUT_DECISION_MAX }, (_, i) => `- **old ${i}** (2026-11-0${i % 9 + 1})`).join('\n')
    expect(() => parseAboutMd(sec(`${old}\n- **하나 더** (2026-11-30)`, `${oldEn}\n- **one more** (2026-11-30)`))).not.toThrow()
    expect(() => parseAboutMd(sec(`${old}\n${full('2026-12-12')}`, `${oldEn}\n${fullEn('2026-12-12')}`))).toThrow(/10개까지/)
  })
})
