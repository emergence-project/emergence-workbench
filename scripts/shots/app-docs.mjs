// 앱 문서 화면(명세 133)의 예제 글: 모두 지어낸 것이다. 화면이 읽는 규칙(core spec-doc.mjs)으로 상태와 완료 조건을 정하므로 실제 화면과 같은 길로 보인다.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { readSpecDoc } from '../../packages/core/src/spec-doc.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const YAML = createRequire(path.join(root, 'apps/server/package.json'))('yaml')
const AT = '2026-12-24T09:30:00.000Z'
const LOCKS = ['.agents/rules/', '.agents/skills/', '.agents/goals/', '.agents/decisions.md', '.agents/reference/', 'apps/web/src/about/principles/', 'AGENTS.md']

function sample(en) {
  const w = (ko, e) => (en ? e : ko)
  // 영역은 이름의 정본(docs/about/index.yaml)에서 차례로 고른다: 이름이 바뀌어도 예제가 따라간다
  const areas = YAML.parse(fs.readFileSync(path.join(root, 'docs/about/index.yaml'), 'utf8')).areas.flatMap((g) => g.areas.map((a) => a.name.ko))
  const pick = (...i) => `[${i.map((n) => areas[n % areas.length]).join(', ')}]`
  const goal = (o) => `---\narea: ${pick(...o.area)}\n${o.ok ? '' : 'status: 승인 기다림\n'}${o.short ? `short: ${o.short}\n` : ''}---\n# ${o.title}\n\n상태: ${o.state}\n\n**목표.** ${o.text}\n\n**끝난 모습.** ${w('사용자가 이 글의 명세를 모두 확인했다.', 'The user has checked every spec of this goal.')}\n${o.ok ? `\n**승인.** ${o.ok}, 사용자\n` : ''}`
  const spec = (o) => `---\narea: ${pick(...o.area)}\n${o.ok ? '' : 'status: 승인 기다림\n'}goal: ${o.goal ?? '없음'}\nsummary: ${o.text}\n---\n# ${o.n} ${o.title}\n\n상위 목표: ${o.goal ? `[${o.goal}](../goals/${o.goal}.md)` : '없음'}\n\n**내가 읽을 것.**\n- **변경.** ${o.text}\n- **정할 것.** 없음.\n- **위험.** ${w('되돌릴 수 있다.', 'It can be undone.')}\n- **확인할 것.** ${w('목록의 그림 한 장.', 'One picture of the list.')}\n\n**목표.** ${o.text}\n\n**완료 조건.**\n${(o.conds ?? [[w('목록이 1초 안에 열린다(시험).', 'The list opens within a second (test).')], [w('빈 목록이 까닭을 보인다(그림).', 'An empty list says why (picture).')]]).map(([text, mark, lines = []], i) => `- ${mark ? '[x]' : '[ ]'} C${i + 1}. ${text}${lines.map((l) => `\n  ${l}`).join('')}`).join('\n')}\n\n**방법.** ${w('목록을 나눠 읽고, 화면에 보이는 만큼만 그린다. 자세한 자리는 [작업 규칙](../rules/working.md)을 따른다.', 'Read the list in parts and draw only what is on screen. Follow the [working rules](../rules/working.md).')}\n\n**하지 않을 것.** ${w('저장 형식은 바꾸지 않는다.', 'The storage format stays the same.')}\n\n**승인.** ${o.ok ? `${o.ok}, 사용자${o.checked ?? ''}` : ''}\n`
  const done = ['- 근거: `sample/list.test.ts`', '- 확인: 2026-12-20 · 맞음']
  const files = {
    'AGENTS.md': w('# 일하는 규칙\n\n에이전트가 일을 시작할 때 읽는 글입니다.\n\n## 차례\n\n1. 목표를 확인한다.\n2. 바꿀 것과 까닭을 말한다.\n3. 부탁받은 것만 바꾼다. 자세한 것은 [작업 규칙](.agents/rules/working.md)에 있다.', '# Working rules\n\nRead this before starting work.\n\n## Order\n\n1. Confirm the goal.\n2. Say what will change and why.\n3. Change only what was asked. See the [working rules](.agents/rules/working.md).'),
    '.agents/rules/working.md': '# Core principles\n\nWork toward a goal that can be checked.', '.agents/rules/development.md': '# Development principles\n\nWhat may be changed, and what needs approval.', '.agents/rules/management.md': '# Management policy\n\nHow requests become work.',
    // 스킬의 이름은 저장소의 것과 같다: 짝인 소개 글이 지침 글 하나로 보이는 것까지 실제 화면과 같게
    ...Object.fromEntries(fs.readdirSync(path.join(root, '.agents/skills')).map((id) => [`.agents/skills/${id}/SKILL.md`, `---\nname: ${id}\ndescription: ${w('이 일을 하기 전에 읽습니다.', 'Read this before this kind of work.')}\n---\n# ${w('일하는 차례', 'Steps')}\n\n${w('고친 줄을 먼저 본다.', 'Look at the changed lines first.')}`])),
    '.agents/reference/sample-release.md': `# ${w('릴리스 글 쓰는 법', 'Writing release notes')}\n`, '.agents/design/design-system.md': `# ${w('디자인 시스템', 'Design system')}\n`,
    '.agents/specs/README.md': `# ${w('명세를 쓰는 법', 'How to write a spec')}\n`,
    '.agents/decisions.md': w('# 결정 기록\n\n- 결정마다 까닭과 다시 볼 때를 적는다.\n\n## 결정\n\n- **D1.** 목록은 한 가지 모양으로 보인다. (2026-12-18)\n  - 까닭: 화면마다 다른 모양을 익히지 않는다.\n- **D2.** 상태의 색은 셋만 쓴다. (2026-12-20)\n  - 까닭: 내 차례가 먼저 보인다.', '# Decision log\n\n- Write why, and when to look again.\n\n## Decisions\n\n- **D1.** Lists share one shape. (2026-12-18)\n  - Why: nobody learns a new shape per screen.\n- **D2.** Only three status colors. (2026-12-20)\n  - Why: my turn stands out.'),
    '.agents/goals/2026-12-24-vision.md': `---\nstatus: 승인 기다림\n---\n# ${w('이 앱의 비전과 목적', 'Vision and purposes')}\n\n상태: 초안. 승인 전.\n\n**비전.** ${w('연구자가 생각하는 데 시간을 쓰고, 나머지는 앱이 맡는다.', 'The researcher spends time thinking; the app takes care of the rest.')}\n- 사용자의 말(12/24): ${w('「예제로 적은 말입니다」', '"An example sentence"')}\n\n**비전에 더할 것 (승인 전).**\n1. **${w('찾기보다 보이기', 'Show before search')}.** ${w('필요한 것이 먼저 보인다.', 'What is needed comes first.')}\n2. **${w('한 번 적으면 어디서나', 'Write once, use anywhere')}.** ${w('같은 글을 두 번 적지 않는다.', 'Nothing is written twice.')}\n\n**공통 목적.**\n1. **${w('읽기 쉽다', 'Easy to read')}.** ${w('한 줄에 한 생각.', 'One idea per line.')}\n2. **${w('되돌릴 수 있다', 'Can be undone')}.** ${w('모든 고침이 남는다.', 'Every change is kept.')}\n`,
    '.agents/goals/2026-12-01-fast-lists.md': goal({ area: [0, 3], short: w('빠른 목록', 'Fast lists'), title: w('목록이 많아도 빠르게 연다', 'Lists open fast however long they are'), state: '승인함', ok: '2026-12-01', text: w('노트가 천 장이어도 목록이 바로 열린다.', 'A list opens at once even with a thousand notes.') }),
    '.agents/goals/2026-12-10-clear-turns.md': goal({ area: [5], short: w('내 차례', 'My turn'), title: w('내 차례를 놓치지 않는다', 'Never miss my turn'), state: '초안. 승인 전.', text: w('기다리는 일이 한곳에 모인다.', 'Everything waiting for me is in one place.') }),
    '.agents/specs/12-split-list.md': spec({ n: 12, area: [0, 3, 7], goal: '2026-12-01-fast-lists', ok: '2026-12-12', title: w('긴 목록을 나눠 읽고, 화면에 보이는 만큼만 그린다', 'Read long lists in parts and draw only what is on screen'), text: w('긴 목록을 여는 시간을 줄인다.', 'Long lists open faster.'), conds: [[w('천 줄 목록이 1초 안에 열린다(시험).', 'A thousand rows open within a second (test).'), true, done], [w('스크롤이 끊기지 않는다(시험).', 'Scrolling is smooth (test).'), true, done], [w('빈 목록이 까닭을 보인다(그림).', 'An empty list says why (picture).')], [w('영어 화면에서도 같다(그림).', 'The English screen matches (picture).')]] }),
    '.agents/specs/11-empty-states.md': spec({ n: 11, area: [2, 4], goal: '2026-12-01-fast-lists', ok: '2026-12-10', title: w('빈 화면마다 다음에 할 일을 적는다', 'Every empty screen says what to do next'), text: w('빈 화면에서 멈추지 않는다.', 'Nobody gets stuck on an empty screen.'), conds: [[w('빈 화면 여섯이 모두 다음 일을 적는다(그림).', 'All six empty screens name the next step (picture).'), true, done], [w('글이 읽기 쉽다(사용자 확인).', 'The text reads well (사용자 확인).'), true, [done[0]]]] }),
    // 맡은 이가 없는 승인한 명세와, 앱 밖 에이전트가 멈춘 명세 (PR 4)
    '.agents/specs/14-list-export.md': spec({ n: 14, area: [3], goal: '2026-12-01-fast-lists', ok: '2026-12-18', title: w('목록을 표로 내보낸다', 'Export a list as a table'), text: w('보이는 목록을 그대로 표로 받는다.', 'Get the list on screen as a table.'), conds: [[w('받은 표의 줄 수가 목록과 같다(시험).', 'The table has as many rows as the list (test).')]] }),
    '.agents/specs/15-list-keys.md': spec({ n: 15, area: [3, 5], goal: '2026-12-01-fast-lists', ok: '2026-12-15', title: w('자판으로 목록을 오르내린다', 'Move through lists with the keyboard'), text: w('마우스 없이 줄을 고른다.', 'Pick a row without the mouse.'), conds: [[w('화살표로 줄이 옮겨진다(시험).', 'Arrow keys move the row (test).')]] }),
    '.agents/specs/10-one-counter.md': spec({ n: 10, area: [5], goal: '2026-12-10-clear-turns', title: w('기다리는 수를 한 자리에서 센다', 'Count what is waiting in one place'), text: w('같은 수가 화면마다 다르게 보이지 않는다.', 'The same number is shown everywhere.') }),
    '.agents/specs/archive/9-first-list.md': spec({ n: 9, area: [0], goal: '2026-12-01-fast-lists', ok: '2026-12-02', title: w('목록의 첫 모양을 정한다', 'Settle the first shape of lists'), text: w('목록이 한 모양이 된다.', 'Lists share one shape.'), conds: [[w('네 화면이 같은 부품을 쓴다(시험).', 'Four screens share one part (test).'), true, done]] }) + '\n끝: 2026-12-08, 이룸\n',
    '.agents/notes/README.md': `# ${w('작업 기록', 'Working notes')}\n`,
    '.agents/notes/2026-12-20-list-speed.md': `# ${w('목록이 열리는 시간을 잰 값', 'How long lists take to open')} (2026-12-20)\n\n| ${w('줄', 'Rows')} | ${w('시간', 'Time')} |\n|---|---|\n| 100 | 0.1 s |\n| 1000 | 0.8 s |\n`,
    '.agents/notes/2026-12-14-empty-screens.md': `# ${w('빈 화면을 모은 것', 'Every empty screen')} (${w('명세', 'spec')} 11, 2026-12-14)\n`, '.agents/notes/2026-11-28-list-shapes.md': `# ${w('목록 모양을 견준 것', 'List shapes compared')} (2026-11-28)\n`,
    'docs/names.yaml': 'names: []\n', 'docs/file-format.md': `# ${w('파일 형식', 'File formats')}\n`, 'docs/install-macos.md': `# ${w('맥에 설치하기', 'Install on macOS')}\n`,
  }
  /** @type {import('../../packages/core/src/spec-doc.mjs').SpecPr[]} */
  const prs = [{ number: 41, branch: 'claude/app-1a2b3c4d', state: 'open', files: ['.agents/specs/12-split-list.md', 'apps/web/src/main.tsx'], claim: '.agents/specs/12-split-list.md', title: '12', trusted: true },
    { number: 44, branch: 'codex/list-keys', state: 'open', files: [], claim: '.agents/specs/15-list-keys.md', title: '15', trusted: true }]
  return { files, prs }
}

const updatedOf = (p) => /(\d{4}-\d{2}-\d{2})/.exec(p)?.[1] ?? '2026-12-2' + (p.length % 4)
const others = ['.agents/notes/2026-12-20-list-speed.json', 'package.json', 'apps/web/src/main.tsx', 'apps/web/src/router.ts', 'scripts/sample.mjs']

/** GET /api/agent-work/specs의 답: 앱 안 대화(chat이 있으면 그 대화)가 12를, 앱 밖 에이전트가 15를 맡았다. 15는 사흘 넘게 멈췄다 */
export function specClaimsReply({ en = false, chat = '' } = {}) {
  const claim = (n, file, title, o) => ({ spec: `.agents/specs/${file}.md`, by: 'line', pr: n, url: `https://github.com/example/example/pull/${n}`, title, draft: true, empty: false, updated: AT, stalled: false, holder: { kind: 'outside' }, ...o })
  return { json: { at: AT, error: null, claims: [
    claim(41, '12-split-list', en ? 'Read lists in parts' : '목록을 나눠 읽게 함', { unit: 'PR 2', branch: 'claude/app-1a2b3c4d', holder: chat ? { kind: 'chat', id: chat, title: en ? 'Read long lists in parts' : '긴 목록을 나눠 읽기', state: 'idle', live: false } : { kind: 'outside' } }),
    claim(44, '15-list-keys', en ? 'Move through lists with the keyboard' : '자판으로 목록을 오르내리게 함', { branch: 'codex/list-keys', empty: true, stalled: true, updated: '2026-12-19T09:30:00.000Z' }),
  ] } }
}

/** /api/app-docs*의 답. admin이 거짓이면 관리자 앱이 아닌 앱처럼 소개만 준다 */
export function appDocsReply(url, { en = false, admin = true } = {}) {
  const { files, prs } = sample(en), paths = Object.keys(files)
  const at = url.pathname.replace(/^\/api\/app-docs\/?/, '')
  if (at === 'tree') return admin ? { json: { commit: 'a'.repeat(40), files: [...paths, ...others].sort() } } : { status: 404, json: { error: 'none' } }
  if (at === 'file') {
    const p = url.searchParams.get('path'), text = files[p] ?? (others.includes(p) ? '{\n  "sample": true\n}\n' : null)
    if (text === null) return { status: 404, json: { error: en ? 'No such doc' : '글을 찾지 못했습니다' } }
    return { json: { path: p, from: url.searchParams.get('from'), text, size: text.length, updated: updatedOf(p), locked: LOCKS.some((l) => (l.endsWith('/') ? p.startsWith(l) : p === l)), fullPath: `/sample/app/${p}` } }
  }
  const specOf = (p) => (/^\.agents\/(goals|specs)\//.test(p) && !p.endsWith('README.md') ? readSpecDoc(files[p], { file: p, prs, updated: updatedOf(p) }) : null)
  const fm = (p, k) => new RegExp(`^${k}: (.+)$`, 'm').exec(files[p])?.[1]
  const docs = paths.filter((p) => p.endsWith('.md')).map((p) => {
    const spec = specOf(p), s = spec?.summary ?? fm(p, 'description'), title = spec?.title ?? /^# (.+)$/m.exec(files[p])?.[1] ?? p
    return { path: p, title: { ko: title, ...(en && { en: title }) }, summary: s ? { ko: s, ...(en && { en: s }) } : null, updated: updatedOf(p), locked: LOCKS.some((l) => (l.endsWith('/') ? p.startsWith(l) : p === l)), spec }
  })
  if (!admin) return { json: { source: 'bundle', admin, commit: null, fetchedAt: null, locks: null, docs: [], drafts: [], prs: { at: null, error: null } } }
  return { json: {
    source: 'main', admin, commit: 'a'.repeat(40), fetchedAt: AT, locks: LOCKS, docs,
    drafts: [{ path: '.agents/specs/13-outside.md', title: en ? 'A change from another account' : '다른 계정이 연 고침', trusted: false, updated: AT, spec: null, sources: [{ id: 'pr:42', kind: 'pr', name: 'sample/outside', pr: 42, url: 'https://github.com/example/example/pull/42' }] }],
    prs: { at: AT, error: /** @type {string | null} */ (null) },
  } }
}
