import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aboutReminders, checkAbout, guardOf, fragmentPr, isAboutText, isScreenFile, sectionOf, sectionsByCode, sectionsFor } from './check-about.mjs'

test('화면 파일을 가른다', () => {
  assert.ok(isScreenFile('apps/web/src/FlowView.tsx'))
  assert.ok(isScreenFile('apps/web/src/styles/flow.css'))
  assert.ok(!isScreenFile('apps/web/src/aboutContent.tsx'))
  assert.ok(!isScreenFile('apps/web/src/about/project.tsx'))
  assert.ok(!isScreenFile('apps/web/src/about/project/flow.tsx'))
  assert.ok(!isScreenFile('apps/web/src/router.test.tsx'))
  assert.ok(!isScreenFile('apps/server/src/app.ts'))
  assert.ok(!isAboutText('apps/web/src/about/prs/12.json'))
  assert.equal(fragmentPr('apps/web/src/about/prs/12.json'), 12)
  assert.equal(fragmentPr('apps/web/src/about/project/flow.tsx'), undefined)
})

test('절 파일은 docs/about/에 있고, 원칙 쪽만 apps/web/src/about/에 남았다 (12/12 명세 26 PR 4)', () => {
  assert.ok(isAboutText('docs/about/project/flow.md'))
  assert.ok(isAboutText('apps/web/src/about/principles/working-principles.md'))
  assert.ok(!isAboutText('docs/repo-format.md'))
  assert.ok(!isScreenFile('docs/about/project/flow.md'))
  assert.equal(sectionOf('docs/about/project/flow.md'), 'project/flow')
  assert.equal(sectionOf('apps/web/src/about/principles/working-principles.md'), 'principles/working-principles')
  assert.equal(sectionOf('docs/repo-format.md'), undefined)
  // 옮기기 전 이력의 옛 자리와 새 자리가 같은 절로 모인다
  const history = [
    { files: ['apps/web/src/FlowView.tsx', 'apps/web/src/about/project/flow.md'] },
    { files: ['apps/web/src/FlowView.tsx', 'docs/about/project/flow.md'] },
  ]
  assert.deepEqual(sectionsFor(['apps/web/src/FlowView.tsx'], history), ['project/flow'])
  const [r] = aboutReminders({ files: ['apps/web/src/FlowView.tsx'], messages: '', history, ext: (s) => (s === 'project/flow' ? '.md' : '.tsx') })
  assert.match(r ?? '', /함께 고쳐 온 소개 절: docs\/about\/project\/flow\.md/)
  assert.deepEqual(aboutReminders({ files: ['apps/web/src/FlowView.tsx', 'docs/about/project/flow.md'], messages: '', history }), [])
})

test('화면만 바꾼 PR은 막지 않고, 함께 고쳐 온 소개 절을 짚어 알린다 (11/27)', () => {
  const files = ['apps/web/src/FlowView.tsx']
  assert.deepEqual(checkAbout({ files, messages: '흐름 고침', aboutSource: '', pr: 5 }), [])
  const history = [
    { files: ['apps/web/src/FlowView.tsx', 'apps/web/src/about/project/flow.tsx'] },
    { files: ['apps/web/src/FlowView.tsx', 'apps/web/src/about/project/flow.tsx', 'apps/web/src/about/project.tsx'] },
    { files: ['apps/web/src/FlowView.tsx', 'apps/web/src/about/agents/app.tsx'] },
    { files: ['apps/web/src/Other.tsx', 'apps/web/src/about/agents/other.tsx'] },
  ]
  assert.deepEqual(sectionsFor(files, history), ['project/flow', 'agents/app'])
  assert.equal(sectionOf('apps/web/src/about/project.tsx'), undefined)
  const [r] = aboutReminders({ files, messages: '흐름 고침', history })
  assert.match(r ?? '', /about\/project\/flow\.tsx, apps\/web\/src\/about\/agents\/app\.tsx/)
  assert.match(aboutReminders({ files, messages: '', history: [] })[0] ?? '', /함께 고쳐 온 소개 절이 없습니다/)
  // 소개를 고쳤거나, 그대로인 이유를 적었거나, 화면이 아니면 알리지 않는다
  assert.deepEqual(aboutReminders({ files: [...files, 'apps/web/src/about/project/flow.tsx'], messages: '', history }), [])
  assert.deepEqual(aboutReminders({ files, messages: '흐름 고침\n\n소개: 그대로 — 여백만', history }), [])
  assert.deepEqual(aboutReminders({ files: ['apps/server/src/app.ts'], messages: '', history }), [])
})

test('소개를 고치면 고친 절의 prs에 PR 번호가 있다', () => {
  const files = ['apps/web/src/FlowView.tsx', 'apps/web/src/aboutContent.tsx']
  assert.equal(checkAbout({ files, messages: '', aboutSource: "title: '흐름', prs: [90, 91]", pr: 102 }).length, 1)
  assert.deepEqual(checkAbout({ files, messages: '', aboutSource: "title: '흐름', prs: [90, 102]", pr: 102 }), [])
  assert.deepEqual(checkAbout({ files, messages: '', aboutSource: '', pr: undefined }), [])
  // 절 파일 (about/<쪽>/<절>.tsx)
  const sec = ['apps/web/src/FlowView.tsx', 'apps/web/src/about/project/flow.tsx']
  assert.deepEqual(checkAbout({ files: sec, messages: '', aboutSource: '', pr: 102 }).length, 1)
  assert.deepEqual(checkAbout({ files: sec, messages: '', aboutSource: "title: '흐름', id: 'flow', prs: [90, 102],", pr: 102 }), [])
  // 번호 조각 about/prs/<번호>.json (11/20): 이 PR 번호의 조각이 있으면 통과, 조각만으로는 소개를 고친 것이 아니다
  assert.deepEqual(checkAbout({ files: [...sec, 'apps/web/src/about/prs/102.json'], messages: '', aboutSource: '', pr: 102 }), [])
  assert.equal(checkAbout({ files: [...sec, 'apps/web/src/about/prs/101.json'], messages: '', aboutSource: '', pr: 102 }).length, 1)
  // 조각만 있고 소개 글을 고치지 않은 PR은 막지 않는다(화면 변경은 알림만, 11/27)
  assert.deepEqual(checkAbout({ files: ['apps/web/src/FlowView.tsx', 'apps/web/src/about/prs/102.json'], messages: '', aboutSource: '', pr: 102 }), [])
  // 글을 옮기기만 한 정리는 "소개: 그대로"로 번호 없이 통과
  assert.deepEqual(checkAbout({ files: sec, messages: '정리\n\n소개: 그대로 — 옮김', aboutSource: '', pr: 102 }), [])
})

test('구현(code:)으로 적은 절을 먼저 짚는다 (11/27)', () => {
  const code = { 'project/edits': ['apps/server/src/agentEdits*.ts'], 'project/flow': ['apps/web/src/Problems.tsx'] }
  const match = (g, f) => new RegExp(`^${g.replace(/\./g, '\\.').replace(/\*/g, '[^/]*')}$`).test(f)
  assert.deepEqual(sectionsByCode(['apps/server/src/agentEditsDiff.ts'], code, match), ['project/edits'])
  const ext = (s) => (s === 'project/edits' ? '.md' : '.tsx')
  const [r] = aboutReminders({ files: ['apps/server/src/agentEditsDiff.ts'], messages: '', code, match, ext })
  assert.match(r ?? '', /구현으로 적은 소개 절: docs\/about\/project\/edits\.md/)
  assert.deepEqual(aboutReminders({ files: ['apps/server/src/agentEditsDiff.ts', 'docs/about/project/edits.md'], messages: '', code, match, ext }), [])
  assert.deepEqual(aboutReminders({ files: ['apps/server/src/agentEdits.test.ts'], messages: '', code, match, ext }), [])
})

test('구현으로 적은 절과 함께 고쳐 온 절을 함께 짚는다', () => {
  const code = { 'project/flow': ['apps/web/src/Problems.tsx'] }
  const match = (g, f) => g === f
  const history = [{ files: ['apps/web/src/Sidebar.tsx', 'apps/web/src/about/project/screen-layout.tsx'] }]
  const [r] = aboutReminders({ files: ['apps/web/src/Problems.tsx', 'apps/web/src/Sidebar.tsx'], messages: '', history, code, match, ext: () => '.md' })
  assert.match(r ?? '', /구현으로 적은 소개 절: docs\/about\/project\/flow\.md\. 이 화면 파일과 함께 고쳐 온 소개 절: docs\/about\/project\/screen-layout\.md/)
})

test('새 양식 절은 지킬 것 · 범위 밖 줄만 보인다 (12/7)', () => {
  const code = { 'project/flow': ['apps/web/src/Problems.tsx'], 'project/edits': ['apps/web/src/Edits.tsx'] }
  const match = (g, f) => g === f
  const guards = { 'project/flow': { keep: ['주장의 상태는 앱이 셈한다', 'x'.repeat(150)], outOfScope: ['흐름을 에이전트가 닫기'] } }
  const ext = () => '.md'
  // 새 양식 절만 걸리면 알림 하나: 절 전체가 아니라 그 줄들을 보인다
  const only = aboutReminders({ files: ['apps/web/src/Problems.tsx'], messages: '', code, match, ext, guards })
  assert.equal(only.length, 1)
  const [o = ''] = only
  assert.match(o, /「지킬 것」 · 「범위 밖」에 닿는 변경만/)
  assert.match(o, /project\/flow\.md — 지킬 것: 주장의 상태는 앱이 셈한다 \/ x{99}…; 범위 밖: 흐름을 에이전트가 닫기/)
  assert.doesNotMatch(o, /설명이 달라졌으면/)
  // 옛 절과 함께 걸리면 둘을 따로 알린다
  const both = aboutReminders({ files: ['apps/web/src/Problems.tsx', 'apps/web/src/Edits.tsx'], messages: '', code, match, ext, guards })
  assert.equal(both.length, 2)
  const [b0 = ''] = both
  assert.match(b0, /구현으로 적은 소개 절: docs\/about\/project\/edits\.md\. 설명이 달라졌으면/)
  assert.doesNotMatch(b0, /flow\.md/)
  // 함께 고쳐 온 절이 새 양식이어도 줄만 보인다
  const history = [{ files: ['apps/web/src/Sidebar.tsx', 'apps/web/src/about/project/flow.md'] }]
  const [h] = aboutReminders({ files: ['apps/web/src/Sidebar.tsx'], messages: '', history, code, match, ext, guards })
  assert.match(h ?? '', /project\/flow\.md \(함께 고쳐 온 절\) — 지킬 것/)
  // 소개를 고쳤거나 '그대로' 이유가 있으면 알리지 않는다
  assert.deepEqual(aboutReminders({ files: ['apps/web/src/Problems.tsx'], messages: '소개: 그대로 — 여백', code, match, ext, guards }), [])
})

test('지킬 것 · 범위 밖을 보일 절: 새 양식이고 옮겼고 줄이 있는 절만', () => {
  const text = (/** @type {string} */ l) => l
  const md = (/** @type {any} */ o) => ({ card: 'feature', unmoved: false, ko: { keep: ['k'], outOfScope: ['o'] }, ...o })
  assert.deepEqual(guardOf(md({}), text), { keep: ['k'], outOfScope: ['o'] })
  assert.equal(guardOf(md({ card: undefined }), text), undefined)
  assert.equal(guardOf(md({ unmoved: true }), text), undefined)
  assert.equal(guardOf(md({ ko: { keep: [], outOfScope: [] } }), text), undefined)
  assert.deepEqual(guardOf(md({ ko: { keep: ['k'], outOfScope: [] } }), text), { keep: ['k'], outOfScope: [] })
})
