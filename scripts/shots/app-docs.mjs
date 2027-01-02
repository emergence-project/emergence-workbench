// 앱 문서 화면(명세 133)의 예제 글: 모두 지어낸 것이다. 화면이 읽는 규칙(core spec-doc.mjs)으로 상태와 완료 조건을 정하므로 실제 화면과 같은 길로 보인다.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import path from 'node:path'
import { buildDevStatus, devStatusText, openTodos, readTodo, TODO_FILE, todoAsks } from '../../packages/core/src/dev-status.mjs'
import { comparedSum, okKey, readSpecDoc } from '../../packages/core/src/spec-doc.mjs'
import { GOAL_CONDITIONS, GOAL_WHY, goalConditions, goalParts } from '../../packages/core/src/goal-parts.mjs'
import { joinJudged, JUDGE_SET, judgedIn, specJudgments, specProgress } from '../../packages/core/src/spec-progress.mjs'
import { revisitOf } from '../../packages/core/src/spec-revisit.mjs'
import { LIST_FILE, protectedPaths } from '../ci/protected.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const YAML = createRequire(path.join(root, 'apps/server/package.json'))('yaml')
const AT = '2026-12-24T09:30:00.000Z'
const FORMS = '.agents/forms/'
// 양식의 자물쇠는 저장소의 잠긴 글 목록에서 읽는다: 실제 화면과 같은 글이 잠겨 보인다
const LOCKS = ['.agents/rules/', '.agents/skills/', '.agents/goals/', '.agents/decisions.md', '.agents/reference/', 'apps/web/src/about/principles/', 'AGENTS.md', ...protectedPaths(fs.readFileSync(path.join(root, LIST_FILE), 'utf8')).filter((p) => p.startsWith(FORMS))]

function sample(en) {
  const w = (ko, e) => (en ? e : ko)
  // 영역은 이름의 정본(docs/about/index.yaml)에서 차례로 고른다: 이름이 바뀌어도 예제가 따라간다
  const areas = YAML.parse(fs.readFileSync(path.join(root, 'docs/about/index.yaml'), 'utf8')).areas.flatMap((g) => g.areas.map((a) => a.name.ko))
  const pick = (...i) => `[${i.map((n) => areas[n % areas.length]).join(', ')}]`
  const goal = (o) => `---\narea: ${pick(...o.area)}\n${o.ok ? '' : 'status: 승인 기다림\n'}${o.short ? `short: ${o.short}\n` : ''}---\n# ${o.title}\n\n상태: ${o.state}\n\n**목표.** ${o.text}\n\n${(o.parts ?? []).map(([name, text]) => `**${name}.** ${text}\n\n`).join('')}**끝난 모습.** ${w('사용자가 이 글의 명세를 모두 확인했다.', 'The user has checked every spec of this goal.')}\n${o.ok ? `\n**승인.** ${o.ok}, 사용자\n` : ''}${o.end ? `\n끝: ${o.end}\n` : ''}`
  // 고위험 파일을 적은 예제는 견준 결과까지 있어야 「앱에서 승인」이 보인다
  const compared = (o, text) => (o.risk ? `${text}\n견줌: 2026-12-12 · abcdef1 · 글 \`${comparedSum(text)}\` · 맞음\n` : text)
  const spec = (o) => compared(o, `---\narea: ${pick(...o.area)}\n${o.ok ? '' : 'status: 승인 기다림\n'}goal: ${o.goal ?? '없음'}\n${o.meets ? `meets: ${o.meets}\n` : ''}summary: ${o.text}\n---\n# ${o.n} ${o.title}\n\n상위 목표: ${o.goal ? `[${o.goal}](../goals/${o.goal}.md)` : '없음'}\n\n**내가 읽을 것.**\n- **변경.** ${o.text}\n- **정할 것.** ${o.asks ? w('아래 「정할 것」.', 'See 「정할 것」 below.') : '없음.'}\n- **위험.** ${w('되돌릴 수 있다.', 'It can be undone.')}\n- **확인할 것.** ${w('목록의 그림 한 장.', 'One picture of the list.')}\n\n**목표.** ${o.text}\n\n${o.asks ? `**정할 것.**\n${o.asks}\n\n` : ''}**완료 조건.**\n${(o.conds ?? [[w('목록이 1초 안에 열린다(시험).', 'The list opens within a second (test).')], [w('빈 목록이 까닭을 보인다(그림).', 'An empty list says why (picture).')]]).map(([text, mark, lines = []], i) => `- ${mark ? '[x]' : '[ ]'} C${i + 1}. ${text}${lines.map((l) => `\n  ${l}`).join('')}`).join('\n')}\n\n**방법.** ${w('목록을 나눠 읽고, 화면에 보이는 만큼만 그린다. 자세한 자리는 [작업 규칙](../rules/working.md)을 따른다.', 'Read the list in parts and draw only what is on screen. Follow the [working rules](../rules/working.md).')}\n\n${o.units ? `${o.units.map((u, i) => `- PR ${i + 1}: ${u}`).join('\n')}\n\n` : ''}${o.judged ? `**판단.**\n${o.judged}\n\n` : ''}${o.risk ? `**건드릴 영역.**\n- 고위험: \`${o.risk}\`\n\n` : ''}**하지 않을 것.** ${w('저장 형식은 바꾸지 않는다.', 'The storage format stays the same.')}\n\n**승인.** ${o.ok ? `${o.ok}, 사용자${o.checked ?? ''}` : '승인 전.'}\n${o.ok ? '' : '\n견줌: 2026-12-24 · abcdef1 · 맞음\n'}`)
  // 선택 하나: [이름, 설명, 장점, 단점, 영향] (뒤의 셋은 없어도 된다)
  const ask = (n, q, why, options, multi = false) => `- Q${n}. ${q}\n  - 배경: ${why}\n${multi ? '  - 고르기: 여럿\n' : ''}${options.map(([name, text, ...facts]) => [`  - 선택: ${name} — ${text}`, ...facts.map((x, i) => `    - ${['장점', '단점', '영향'][i]}: ${x}`)].join('\n')).join('\n')}`
  const indent = (s) => s.split('\n').map((l) => `  ${l}`).join('\n')
  const later = w(['목록을 인쇄하기 좋게', '목록의 폭을 끌어서 바꾸기', '여러 줄을 한 번에 고르기', '목록의 열을 고르기', '빈 줄 숨기기', '목록 사이로 끌어 옮기기', '줄 높이를 셋 가운데 고르기'], ['Print lists neatly', 'Drag to change list width', 'Pick several rows at once', 'Choose list columns', 'Hide empty rows', 'Drag rows between lists', 'Pick one of three row heights'])
  const todo = `# ${w('할 일', 'To-dos')}\n\n## 내가 할 일\n\n- **${w('새 노트북에 앱을 한 번 깔아 보기', 'Install the app once on the new laptop')}.** ${w('설치 안내를 처음부터 따라 한다.', 'Follow the install guide from the start.')}\n- **${w('구글 연결을 한 번 켜 보기', 'Turn on the Google connection once')}.** ${w('설정에서 켠다.', 'Turn it on in Settings.')}\n\n## 다음\n\n- **21 ${w('목록의 순서를 손으로 바꾸기', 'Reorder a list by hand')}.** ${w('끌어서 줄을 옮긴다. 자세한 것은 [잰 값](notes/2026-12-20-list-speed.md)에 있다.', 'Drag a row. See [the measurements](notes/2026-12-20-list-speed.md).')}\n- **22 ${w('묶음을 접은 채로 두기', 'Keep groups folded')}.** ${w('다시 열어도 접혀 있다.', 'They stay folded after reopening.')}\n- **23 ${w('찾은 낱말에 색 입히기', 'Highlight the words found')}.** ${w('첫 낱말부터 한다.', 'Start with the first word.')}\n${indent(ask(1, w('색을 하나만 쓸까요?', 'Use only one color?'), w('색이 많으면 상태의 색과 섞인다.', 'Many colors blend with status colors.'), [[w('하나만', 'One'), w('지금 색에 맞는다.', 'Fits the current colors.')], [w('낱말마다', 'One per word'), w('낱말을 나눠 볼 수 있다.', 'Tells the words apart.')]]))}\n- **24 ${w('목록을 두 화면에 나누기', 'Split a list over two panes')}.** ${w('나란히 견준다.', 'Compare side by side.')}\n  - 기다림: ${w('명세 12', 'spec 12')}\n\n## 나중에\n\n${later.map((x) => `- **${x}.** ${w('아직 하지 않는다.', 'Not started.')}`).join('\n')}\n`
  const done = ['- 근거: `sample/list.test.ts`', '- 확인: 2026-12-20 · 맞음']
  const files = {
    'AGENTS.md': w('# 일하는 규칙\n\n에이전트가 일을 시작할 때 읽는 글입니다.\n\n## 차례\n\n1. 목표를 확인한다.\n2. 바꿀 것과 까닭을 말한다.\n3. 부탁받은 것만 바꾼다. 자세한 것은 [작업 규칙](.agents/rules/working.md)에 있다.', '# Working rules\n\nRead this before starting work.\n\n## Order\n\n1. Confirm the goal.\n2. Say what will change and why.\n3. Change only what was asked. See the [working rules](.agents/rules/working.md).'),
    '.agents/rules/working.md': '# Core principles\n\nWork toward a goal that can be checked.', '.agents/rules/development.md': '# Development principles\n\nWhat may be changed, and what needs approval.', '.agents/rules/management.md': '# Management policy\n\nHow requests become work.',
    // 스킬의 이름은 저장소의 것과 같다: 짝인 소개 글이 지침 글 하나로 보이는 것까지 실제 화면과 같게
    ...Object.fromEntries(fs.readdirSync(path.join(root, '.agents/skills')).map((id) => [`.agents/skills/${id}/SKILL.md`, `---\nname: ${id}\ndescription: ${w('이 일을 하기 전에 읽습니다.', 'Read this before this kind of work.')}\n---\n# ${w('일하는 차례', 'Steps')}\n\n${w('고친 줄을 먼저 본다.', 'Look at the changed lines first.')}`])),
    // 양식은 저장소의 글 그대로 보인다: 화면의 칸과 에이전트가 받는 칸이 같은지 그림으로 본다
    ...Object.fromEntries(fs.readdirSync(path.join(root, FORMS)).sort().map((f) => [FORMS + f, fs.readFileSync(path.join(root, FORMS + f), 'utf8')])),
    '.agents/reference/sample-release.md': `# ${w('릴리스 글 쓰는 법', 'Writing release notes')}\n`, '.agents/design/design-system.md': `# ${w('디자인 시스템', 'Design system')}\n`,
    '.agents/specs/README.md': `# ${w('명세를 쓰는 법', 'How to write a spec')}\n`,
    '.agents/decisions.md': w('# 결정 기록\n\n- 결정마다 까닭과 다시 볼 때를 적는다.\n\n## 결정\n\n- **D1.** 목록은 한 가지 모양으로 보인다. (2026-12-18)\n  - 까닭: 화면마다 다른 모양을 익히지 않는다.\n- **D2.** 상태의 색은 셋만 쓴다. (2026-12-20)\n  - 까닭: 내 차례가 먼저 보인다.', '# Decision log\n\n- Write why, and when to look again.\n\n## Decisions\n\n- **D1.** Lists share one shape. (2026-12-18)\n  - Why: nobody learns a new shape per screen.\n- **D2.** Only three status colors. (2026-12-20)\n  - Why: my turn stands out.'),
    '.agents/goals/2026-12-24-vision.md': `---\nstatus: 승인 기다림\n---\n# ${w('이 앱의 비전과 목적', 'Vision and purposes')}\n\n상태: 초안. 승인 전.\n\n**비전.** ${w('연구자가 생각하는 데 시간을 쓰고, 나머지는 앱이 맡는다.', 'The researcher spends time thinking; the app takes care of the rest.')}\n- 사용자의 말(12/24): ${w('「예제로 적은 말입니다」', '"An example sentence"')}\n\n**비전에 더할 것 (승인 전).**\n1. **${w('찾기보다 보이기', 'Show before search')}.** ${w('필요한 것이 먼저 보인다.', 'What is needed comes first.')}\n2. **${w('한 번 적으면 어디서나', 'Write once, use anywhere')}.** ${w('같은 글을 두 번 적지 않는다.', 'Nothing is written twice.')}\n\n**공통 목적.**\n1. **${w('읽기 쉽다', 'Easy to read')}.** ${w('한 줄에 한 생각.', 'One idea per line.')}\n2. **${w('되돌릴 수 있다', 'Can be undone')}.** ${w('모든 고침이 남는다.', 'Every change is kept.')}\n`,
    '.agents/goals/2026-12-01-fast-lists.md': goal({ area: [0, 3], short: w('빠른 목록', 'Fast lists'), title: w('목록이 많아도 빠르게 연다', 'Lists open fast however long they are'), state: '승인함', ok: '2026-12-01', text: w('노트가 천 장이어도 목록이 바로 열린다.', 'A list opens at once even with a thousand notes.'), parts: [
      ['배경', w('노트가 300장을 넘은 뒤로 목록이 4초 넘게 걸렸다. 사용자의 말: 「목록이 늦어서 찾기를 그만두게 돼.」', 'Lists took over 4 seconds once there were 300 notes. The user said: "They are so slow that I stop looking."')],
      ['이유', w('목록은 하루에 가장 많이 여는 화면이다. 여기가 늦으면 노트를 찾지 않고 새로 쓴다.', 'Lists are opened more than any other screen. When they are slow, people write a new note instead of finding the old one.')],
      ['고르지 않은 방향', w('[노트를 폴더로 나누기](archive/2026-11-10-note-folders.md): 나눈 뒤에도 폴더 하나가 다시 커진다.', '[Split notes into folders](archive/2026-11-10-note-folders.md): one folder grows large again.')],
      ['다시 볼 때', w('노트가 만 장을 넘을 때.', 'When there are more than ten thousand notes.')],
      ['이룬 것으로 볼 조건', `\n- G1. ${w('노트 천 장의 목록이 1초 안에 열린다 (측정)', 'A list of a thousand notes opens within a second (measured)')}\n- G2. ${w('보이는 목록을 표로 받는다 (시험)', 'The list on screen can be saved as a table (test)')}\n- G3. ${w('목록의 자리를 기억한다 (시험)', 'A list remembers where you were (test)')}`]] }),
    '.agents/goals/2026-12-29-quiet-notices.md': goal({ area: [5], short: w('조용한 알림', 'Quiet notices'), title: w('알림이 일을 끊지 않는다', 'Notices do not interrupt work'), state: '초안. 승인 전.', text: w('급하지 않은 알림은 한 번에 모아 온다.', 'Notices that can wait arrive together.'), parts: [['이유', w('알림마다 하던 일을 놓친다.', 'Each notice breaks the work at hand.')]] }),
    '.agents/goals/archive/2026-11-10-note-folders.md': goal({ area: [0], short: w('폴더 나누기', 'Folders'), title: w('노트를 폴더로 나눈다', 'Split notes into folders'), state: '승인함', ok: '2026-11-10', text: w('폴더마다 노트가 백 장을 넘지 않는다.', 'No folder holds more than a hundred notes.'), end: `2026-12-01 · 바뀜 · [${w('빠른 목록', 'Fast lists')}](../2026-12-01-fast-lists.md)`, parts: [
      ['배경', w('목록이 길어 노트를 찾기 어려웠다.', 'Lists were long and notes were hard to find.')], ['이유', w('폴더가 작으면 목록도 짧다.', 'Small folders make short lists.')],
      ['바꾼 이유', w('나눈 뒤에도 폴더 하나가 다시 300장이 되었다.', 'One folder grew back to 300 notes after the split.')],
      ['배운 것', w('느린 것은 노트의 수가 아니라 한꺼번에 읽는 방식이었다.', 'Reading everything at once was slow, not the number of notes.')],
      ['다시 하지 않을 것', w('목록이 느리다고 폴더를 더 나누지 않는다.', 'Do not split folders again because lists are slow.')]] }),
    '.agents/goals/2026-12-10-clear-turns.md': goal({ area: [5], short: w('내 차례', 'My turn'), title: w('내 차례를 놓치지 않는다', 'Never miss my turn'), state: '초안. 승인 전.', text: w('기다리는 일이 한곳에 모인다.', 'Everything waiting for me is in one place.') }),
    '.agents/specs/11-empty-states.md': spec({ n: 11, area: [2, 4], goal: '2026-12-01-fast-lists', ok: '2026-12-10', title: w('빈 화면마다 다음에 할 일을 적는다', 'Every empty screen says what to do next'), text: w('빈 화면에서 멈추지 않는다.', 'Nobody gets stuck on an empty screen.'), conds: [[w('빈 화면 여섯이 모두 다음 일을 적는다(그림).', 'All six empty screens name the next step (picture).'), true, done], [w('글이 읽기 쉽다(사용자 확인).', 'The text reads well (사용자 확인).'), false, [w('- 해 보기: 빈 목록을 열면 다음에 할 일이 한 문장으로 보인다 · 화면 `#/library`', '- 해 보기: Open an empty list. One sentence says what to do next · 화면 `#/library`'), '- 근거: #40 · `sample/empty.test.ts`']]] }),
    '.agents/specs/12-split-list.md': spec({ n: 12, meets: 'G1', risk: 'apps/server/src/gitsync.ts', area: [0, 3, 7], goal: '2026-12-01-fast-lists', ok: '2026-12-12', title: w('긴 목록을 나눠 읽고, 화면에 보이는 만큼만 그린다', 'Read long lists in parts and draw only what is on screen'), text: w('긴 목록을 여는 시간을 줄인다.', 'Long lists open faster.'),
      units: w(['목록을 나눠 읽기', '보이는 줄만 그리기', '빈 목록의 이유. 빈 화면마다 비어 있는 까닭과 다음에 할 일을 한 줄씩 적는다.', '영어 화면 맞추기'], ['Read the list in parts', 'Draw only the rows on screen', 'Why a list is empty. Each empty screen says why, and what to do next.', 'Match the English screen']),
      judged: `- J1. ${w('명세는 줄마다 높이가 다르다고 하고, 결정 D1은 목록을 한 가지 모양으로 보인다고 한다.', 'The spec lets row heights differ, but decision D1 says lists share one shape.')}\n  - 판단: ${w('줄 높이를 하나로 맞춘다.', 'Use one row height.')}\n  - 근거: [${w('결정 기록', 'Decision log')}](../decisions.md)\n- J2. ${w('명세의 색 넷이 결정 D2의 셋과 다르다.', 'The four colors of the spec differ from the three of decision D2.')}\n  - 판단: ${w('셋만 쓴다.', 'Use only three.')}\n  - 근거: [${w('결정 기록', 'Decision log')}](../decisions.md)\n  - 바꿈: 2026-12-31 · ${JUDGE_SET}\n  - 결과: ${w('멈춤에 회색을 더한다.', 'Add gray for stopped.')}`, conds: [[w('천 줄 목록이 1초 안에 열린다(시험).', 'A thousand rows open within a second (test).'), true, done], [w('스크롤이 끊기지 않는다(시험).', 'Scrolling is smooth (test).'), true, done], [w('빈 목록이 까닭을 보인다(그림).', 'An empty list says why (picture).')], [w('영어 화면에서도 같다(그림).', 'The English screen matches (picture).')]] }),
    // 맡은 이가 없는 승인한 명세와, 앱 밖 에이전트가 멈춘 명세 (PR 4)
    '.agents/specs/14-list-export.md': spec({ n: 14, area: [3], asks: [
      ask(1, w('표를 어떤 파일로 받을까요?', 'Which file type should the table use?'), w('「내보내기」를 눌렀을 때 받는 파일의 형식을 정한다. 받은 표를 다른 앱에서 바로 여는 사람이 많다.', 'Decides the file you get from Export. Most people open the table in another app.'), [
        ['CSV', w('글자만 담은 표로 받는다.', 'A table with text only.'), w('어느 앱에서나 열린다.', 'Opens in any app.'), w('굵은 글씨와 색이 빠진다.', 'Bold text and colors are lost.'), w('새 부품 없이 바로 만든다.', 'Can be built now without a new package.')],
        ['XLSX', w('글자 모양까지 담은 표로 받는다.', 'A table that keeps text styles.'), w('굵은 글씨와 색이 남는다.', 'Keeps bold text and colors.'), w('만드는 데 더 걸린다.', 'Takes longer to make.'), w('파일을 만드는 부품을 하나 더 들인다.', 'Adds one package that writes the file.')]]),
      ask(2, w('어느 줄까지 내보낼까요?', 'Which rows should be exported?'), w('표에 담을 줄의 범위를 정한다.', 'Decides which rows go into the table.'), [
        [w('보이는 줄만', 'Only the rows shown'), w('지금 화면에서 거른 줄만 담는다.', 'Only the rows left after filtering.'), w('본 것과 받은 것이 같다.', 'You get what you see.'), w('거른 것을 잊으면 줄이 빠진다.', 'Rows are missing if you forget the filter.')],
        [w('모든 줄', 'All rows'), w('거르기와 상관없이 다 담는다.', 'Every row, whatever the filter.'), w('빠지는 줄이 없다.', 'No row is missing.')],
        [w('고른 줄만', 'Only the rows picked'), w('표시한 줄만 담는다.', 'Only the rows you marked.')]]),
      ask(3, w('파일에 어떤 칸을 담을까요?', 'Which columns should the file have?'), w('표의 세로 칸에 담을 것을 정한다. 칸이 많으면 폰에서 읽기 어렵다.', 'Decides the columns. Many columns are hard to read on a phone.'), [
        [w('제목', 'Title'), w('줄의 이름을 담는다.', 'The name of the row.')],
        [w('상태', 'Status'), w('진행 중 · 완료 같은 상태를 담는다.', 'A status such as in progress or done.'), w('받은 표에서 상태로 거를 수 있다.', 'You can filter the table by status.'), w('받은 뒤에 바뀐 상태는 담기지 않는다.', 'Later changes are not in the file.')],
        [w('날짜', 'Date'), w('만든 날과 바뀐 날을 담는다.', 'The dates it was made and changed.')]], true),
    ].join('\n'), goal: '2026-12-01-fast-lists', meets: 'G2', ok: '2026-12-18', title: w('목록을 표로 내보낸다', 'Export a list as a table'), text: w('보이는 목록을 그대로 표로 받는다.', 'Get the list on screen as a table.'), conds: [[w('받은 표의 줄 수가 목록과 같다(시험).', 'The table has as many rows as the list (test).')]] }),
    '.agents/specs/15-list-keys.md': spec({ n: 15, area: [3, 5], goal: '2026-12-01-fast-lists', ok: '2026-12-15', title: w('자판으로 목록을 오르내린다', 'Move through lists with the keyboard'), text: w('마우스 없이 줄을 고른다.', 'Pick a row without the mouse.'), conds: [[w('화살표로 줄이 옮겨진다(시험).', 'Arrow keys move the row (test).')]] }),
    // 승인하기 전의 물음: 「4 정할 것」에서 바로 답한다
    '.agents/specs/10-one-counter.md': spec({ n: 10, area: [5], asks: [ask(1, w('끝난 일도 셀까요?', 'Count finished work too?'), w('끝난 일을 세면 수가 줄지 않는다.', 'The number would not go down.'), [[w('기다리는 일만', 'Waiting only'), w('할 일이 없으면 수가 없다.', 'No number when nothing waits.')], [w('모두', 'Everything'), w('한 일도 보인다.', 'Shows finished work too.')]]),
      // 답한 물음은 답 한 줄로, 선택지가 열셋을 넘는 물음은 찾기와 여덟만 보인다 (명세 177)
      `${ask(2, w('수를 어디에 보일까요?', 'Where should the number show?'), w('자리가 여럿이면 다시 어긋난다.', 'Two places can disagree again.'), [[w('왼쪽 레일', 'Left rail'), w('늘 보인다.', 'Always in view.')], [w('홈', 'Home'), w('열어야 보인다.', 'Shown when you open it.')]])}\n  - 답: 2026-12-24 · ${w('왼쪽 레일', 'Left rail')}`,
      ask(3, w('무엇을 셀까요?', 'What should be counted?'), w('고른 것만 수에 더한다.', 'Only what you pick is added.'), [['승인할 글', 'Docs to approve', '명세와 목표', 'Specs and goals'], ['정할 것', 'Decisions', '답을 기다리는 물음', 'Questions waiting for an answer'], ['확인할 것', 'Checks', '사용자가 볼 완료 조건', 'Conditions you check'], ['막힌 PR', 'Blocked PRs', '검사가 실패한 PR', 'PRs whose checks failed'], ['안 읽은 답', 'Unread replies', '대화가 끝낸 일', 'Work a conversation finished'], ['허락 카드', 'Permission cards', '에이전트가 멈춰 기다림', 'An agent is waiting'], ['다시 볼 명세', 'Specs to revisit', '때가 된 것만', 'Only those due'], ['내가 할 일', 'My tasks', '기한과 상관없이', 'Whatever the due date'], ['계획 승인', 'Plans to approve', '작업의 1절', 'Section 1 of a task'], ['주장 판정', 'Claims to judge', '근거가 붙은 주장', 'Claims with evidence'], ['노트 제안', 'Note suggestions', '아직 넣지 않은 고침', 'Edits not applied yet'], ['논문 받기', 'Papers to fetch', 'PDF가 없는 논문', 'Papers without a PDF'], ['피드백', 'Feedback', '확인을 기다리는 항목', 'Items waiting for a check'], ['업데이트', 'Updates', '새 버전이 있을 때', 'When a new version is out']].map(([k, e, kt, et]) => [w(k, e), w(kt, et)]), true).replace('  - 고르기: 여럿\n', `  - 고르기: 여럿\n  - 추천: ${w('승인할 글 · 정할 것 · 피드백', 'Docs to approve · Decisions · Feedback')}\n`)].join('\n'), goal: '2026-12-10-clear-turns', title: w('기다리는 수를 한 자리에서 센다', 'Count what is waiting in one place'), text: w('같은 수가 화면마다 다르게 보이지 않는다.', 'The same number is shown everywhere.') }),
    // 모두 정한 명세: 하단 띠에 「진행 승인」이 보인다
    '.agents/specs/18-row-height.md': spec({ n: 18, area: [3], asks: `${ask(1, w('줄 높이를 무엇에 맞출까요?', 'What should the row height follow?'), w('화면마다 높이가 달라 눈이 자꾸 멈춘다.', 'Heights differ, so the eye keeps stopping.'), [[w('글자 크기', 'Text size'), w('글자를 키우면 함께 커진다.', 'Grows with the text.')], [w('고정', 'Fixed'), w('늘 28px이다.', 'Always 28px.')]])}\n  - 답: 2026-12-24 · ${w('글자 크기', 'Text size')}`, title: w('목록의 줄 높이를 하나로 맞춘다', 'Give every list one row height'), text: w('어느 목록이든 줄 높이가 같다.', 'Rows are the same height in every list.') }),
    // 나중에 다시 볼 명세 (명세 142): 하나는 때가 되었고 하나는 기다린다
    ...Object.fromEntries([[16, w('목록을 인쇄하기 좋게 한다', 'Print lists neatly'), '2026-12-24'], [17, w('목록 사이로 끌어 옮긴다', 'Drag rows between lists'), w('목록이 셋을 넘어 옮기기 불편해지면', 'When there are more than three lists')]].map(([n, title, when]) => [`.agents/specs/${n}-later.md`,
      `---\nstatus: 작성 중\narea: ${pick(3)}\ngoal: 없음\nsummary: ${title}\n---\n# ${n} ${title}\n\n**하려는 것.** ${title}.\n\n**이유.** ${w('지금은 급하지 않다.', 'It is not urgent now.')}\n\n**다시 볼 때.** ${when}\n`])),
    '.agents/specs/archive/9-first-list.md': spec({ n: 9, area: [0], goal: '2026-12-01-fast-lists', ok: '2026-12-02', title: w('목록의 첫 모양을 정한다', 'Settle the first shape of lists'), text: w('목록이 한 모양이 된다.', 'Lists share one shape.'), conds: [[w('네 화면이 같은 부품을 쓴다(시험).', 'Four screens share one part (test).'), true, done]] }) + '\n끝: 2026-12-08, 이룸\n',
    '.agents/notes/README.md': `# ${w('작업 기록', 'Working notes')}\n`,
    '.agents/notes/2026-12-20-list-speed.md': `# ${w('목록이 열리는 시간을 잰 값', 'How long lists take to open')} (2026-12-20)\n\n| ${w('줄', 'Rows')} | ${w('시간', 'Time')} |\n|---|---|\n| 100 | 0.1 s |\n| 1000 | 0.8 s |\n`,
    '.agents/notes/2026-12-14-empty-screens.md': `# ${w('빈 화면을 모은 것', 'Every empty screen')} (${w('명세', 'spec')} 11, 2026-12-14)\n`, '.agents/notes/2026-11-28-list-shapes.md': `# ${w('목록 모양을 견준 것', 'List shapes compared')} (2026-11-28)\n`,
    [TODO_FILE]: todo,
    'docs/names.yaml': 'names: []\n', 'docs/file-format.md': `# ${w('파일 형식', 'File formats')}\n`, 'docs/install-macos.md': `# ${w('맥에 설치하기', 'Install on macOS')}\n`,
  }
  /** @type {import('../../packages/core/src/spec-doc.mjs').SpecPr[]} */
  const prs = [{ number: 41, branch: 'claude/app-1a2b3c4d', state: 'open', files: ['.agents/specs/12-split-list.md', 'apps/web/src/main.tsx'], claim: '.agents/specs/12-split-list.md', title: w('보이는 줄만 그리게 함', 'Draw only the rows on screen'), body: '명세: .agents/specs/12-split-list.md · PR 2', did: w(['화면에 보이는 줄과 앞뒤 스무 줄만 그린다.', '빠르게 넘겨도 빈 줄이 보이지 않게 자리를 미리 잡는다.'], ['Draw only the rows on screen and twenty on each side.', 'Keep room for rows so fast scrolling shows no gaps.']), trusted: true },
    { number: 39, branch: '', state: 'merged', files: ['apps/web/src/router.ts'], claim: '.agents/specs/12-split-list.md', title: w('목록을 나눠 읽게 함 (명세 12 PR 1) (#39)', 'Read lists in parts (명세 12 PR 1) (#39)'), did: w(['목록을 한 번에 100줄씩 읽는다.', '끝에 닿기 전에 다음 100줄을 미리 읽는다.', '1,000줄 목록이 열리는 시간이 0.8초에서 0.1초로 줄었다.'], ['Read a list 100 rows at a time.', 'Read the next 100 before the end is reached.', 'A list of 1,000 rows opens in 0.1 s instead of 0.8 s.']), date: '2026-12-22' },
    { number: 44, branch: 'codex/list-keys', state: 'open', files: [], claim: '.agents/specs/15-list-keys.md', title: '15', trusted: true }]
  // 맡은 대화가 물었지만 아직 합치지 않은 물음 (PR 7)
  /** @type {import('../../packages/core/src/contract/appDocs.js').AppDocCourse['branches']} */
  const branches = [{ source: { id: 'pr:41', kind: 'pr', name: 'claude/app-1a2b3c4d', pr: 41, url: 'https://github.com/example/example/pull/41' }, pr: 41, judgments: [], changed: ['완료 조건', '판단'],
    questions: [{ id: 'Q1', text: w('나눠 읽는 동안 줄 수를 어떻게 보일까요?', 'How should the row count show while the list loads?'), answer: null, background: w('명세에 줄 수의 자리가 없고, 앱 문서에도 답이 없다.', 'The spec does not say, and no app document answers it.'), options: [{ name: w('읽은 만큼', 'What is loaded'), text: w('바로 보인다. 수가 늘어난다.', 'Shows at once. The number grows.') }, { name: w('다 읽은 뒤', 'After loading'), text: w('수가 바뀌지 않는다. 늦게 보인다.', 'The number does not change. Shows later.') }] }] }]
  return { files, prs, branches }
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

/** GET /api/entrust의 답 (명세 137): 이름에 -entrust가 들면 시작하기 전의 목록, -run이 들면 도는 중, -report가 들면 끝난 뒤의 보고 */
export function entrustReply({ en = false, screen = '' } = {}) {
  const w = (ko, e) => (en ? e : ko), one = '.agents/specs/12-split-list.md', two = '.agents/specs/15-list-keys.md'
  const row = (path, title, o) => ({ path, title, state: 'ready', next: null, why: null, left: 1, open: [{ unit: 'PR 1', name: null }], risk: [], loose: [], overlaps: [], ...o })
  const files = ['apps/web/src/ListPage.tsx']
  const list = [
    row(one, w('목록을 나눠 읽게 함', 'Read lists in parts'), { next: { spec: one, unit: 'PR 3', name: w('빈 목록', 'Empty lists') }, open: [{ unit: 'PR 3', name: w('빈 목록', 'Empty lists') }, { unit: 'PR 4', name: w('줄 수', 'Row count') }], left: 2, risk: ['.github/workflows/ci.yml'], overlaps: [{ path: two, title: w('자판으로 목록을 오르내리게 함', 'Move through lists with the keyboard'), files }] }),
    row(two, w('자판으로 목록을 오르내리게 함', 'Move through lists with the keyboard'), { state: 'wait', why: w('앞의 「목록을 나눠 읽게 함」와 같은 파일을 고칩니다: apps/web/src/ListPage.tsx', 'It changes the same files as "Read lists in parts" before it: apps/web/src/ListPage.tsx'), overlaps: [{ path: one, title: w('목록을 나눠 읽게 함', 'Read lists in parts'), files }] }),
  ]
  const from = '2026-12-24T14:10:00.000Z', until = '2026-12-24T23:00:00.000Z', part = (spec, unit, name) => ({ spec, unit, name })
  const run = { from, until, merged: [{ ...part(one, 'PR 2', w('나눠 읽기', 'Read in parts')), chat: 'sample-chat', pr: 45, sha: '3f2a9c1d5e', at: '2026-12-24T16:20:00.000Z' }], left: [], judged: [], goals: [], pauses: [], usage: [{ id: 'default', name: w('기본 계정', 'Default account'), from: 22, to: 61 }] }
  const report = { ...run, to: until, why: w('2개를 남기고 끝남 · 정한 시각이 됨', 'Ended with 2 left · The end time was reached'), read: false,
    left: [{ ...part(one, 'PR 3', w('빈 목록', 'Empty lists')), chat: 'sample-chat', pr: 46, why: w('고위험 파일을 고쳐 합치기는 사용자가 함 · 독립 검토에서 지적 없음', 'It changes high-risk files, so you merge it · the independent review found nothing'), kind: 'merge', at: until }],
    checked: [{ spec: two, state: 'left', ok: 4, short: [{ id: 'C3', why: w('빈 목록에서 자판이 듣지 않음', 'The keyboard does nothing in an empty list') }], unread: [], unsure: [{ id: 'C5', why: w('실제 휴대폰의 자판이 필요함', 'It needs the keyboard of a real phone') }], user: 2, why: w('2번 고친 뒤에도 못 미침', 'Still short after 2 fixes') }],
    judged: [{ spec: one, id: 'J1', text: w('줄 수를 보일 자리가 명세에 없음', 'The spec does not say where the row count goes'), decided: w('머리줄에 둔다', 'Keep it in the header') }],
    pauses: [{ from: '2026-12-24T17:30:00.000Z', to: '2026-12-24T19:00:00.000Z', why: w('계정의 사용량 한도', 'The usage limit of an account') }] }
  // 목표의 쪽에 남는 보고 (명세 143 PR 3)
  if (screen.includes('goal-report')) {
    const goal = { path: '.agents/goals/2026-12-01-fast-lists.md', title: w('목록이 많아도 빠르게 연다', 'Lists open fast however long they are'), state: 'done', why: null, chat: 'sample-chat', conditions: [
      { id: 'G1', text: w('노트 천 장의 목록이 1초 안에 열린다', 'A list of a thousand notes opens within one second'), result: 'met', why: w('노트 천 장에서 0.6초. 측정 기록은 PR #41에 있다', '0.6 seconds with a thousand notes. The measurement is in PR #41') },
      { id: 'G2', text: w('보이는 목록을 표로 받는다', 'The list on screen can be saved as a table'), result: 'met', why: w('시험 `sample/list-export.test.ts`가 줄 수를 견준다. PR #46', 'The test `sample/list-export.test.ts` compares the rows. PR #46') },
      { id: 'G3', text: w('자판만으로 목록을 오르내린다', 'The keyboard alone moves through lists'), result: 'unsure', why: w('실제 휴대폰의 자판은 저장소에서 볼 수 없다. 휴대폰에서 목록을 열고 아래 화살표를 눌러 본다', 'The keyboard of a real phone cannot be checked here. Open a list on the phone and press the down arrow') },
    ], next: [w('표를 여러 장으로 나눠 받기', 'Save the table as several files')] }
    return { json: { list: [], run: null, report: { ...run, to: until, checked: [], goals: [goal], why: w('조각은 모두 합침 · 목표의 조건 1개는 사용자가 확인', 'All parts are merged · 1 conditions of the goal are for you to check'), read: false }, goals: [{ ...goal, from, to: until, merged: 4 }] } }
  }
  const hold = w('「목록을 나눠 읽게 함」 · PR 3의 PR #46을 직접 합치기를 기다립니다', '"Read lists in parts" · PR 3 waits for you to merge pull request #46')
  if (screen.includes('-entrust-wait')) return { json: { list: [{ ...list[0], state: 'stop', turn: 'merge', next: null, why: w('PR 3의 PR #46을 직접 합치기를 기다립니다', 'PR 3 waits for you to merge pull request #46'), open: [list[0].open[1]], left: 1 }, { ...list[1], state: 'stop', turn: 'merge' }], run: { from, merged: run.merged, left: report.left, checked: [], judged: [], goals: [], pauses: [{ from: until, why: hold }], usage: run.usage, now: null, hold }, report: null, goals: [] } }
  // 조각을 모두 합친 뒤 완료 조건을 확인하는 중
  if (screen.includes('-entrust-check')) { const why = w('다른 에이전트가 완료 조건을 확인하는 중입니다', 'Another agent is checking the conditions'), hold = w(`「목록을 나눠 읽게 함」 · ${why}`, `"Read lists in parts" · ${why}`); return { json: { list: [{ ...list[0], state: 'wait', next: null, why, open: [], left: 0, overlaps: [] }], run: { from, merged: run.merged, left: [], checked: [{ spec: one, state: 'wait', ok: 3, short: [], unread: ['C4', 'C5'], unsure: [], user: 1, why }], judged: [], goals: [], pauses: [{ from: until, why: hold }], usage: run.usage, now: null, hold }, report: null, goals: [] } } }
  return { json: screen.includes('-report') ? { list, run: null, report, goals: [] } : screen.includes('-run') ? { list, run: { ...run, checked: [], now: { ...part(one, 'PR 3', w('빈 목록', 'Empty lists')), chat: 'sample-chat', pr: 46 }, hold: null }, report: null, goals: [] } : { list: screen.includes('-entrust') ? list : [], run: null, report: null, goals: [] } }
}

const sha = (text) => createHash('sha256').update(text).digest('hex')
/** 고치고 승인한 것 (PR 5): 화면의 이름에 든 말로 고른다. -words-done = 말로 맡긴 답이 옴, -stuck = 막힌 PR과 브리핑, -lock- = 잠금을 푸는 PR, -merged = 합쳐 되돌릴 수 있음 */
function writesOf(screen, files, en) {
  const w = (ko, e) => (en ? e : ko), pr = (number) => ({ number, url: `https://github.com/example/example/pull/${number}` })
  const write = (id, path, o) => ({ id, path, files: [path], state: 'waiting', did: ['save'], locked: false, highRisk: false, pr: pr(46), error: null, chat: null, at: new Date().toISOString(), undo: false, ...o })
  const goal = '.agents/goals/2026-12-01-fast-lists.md', rules = 'AGENTS.md'
  return {
    writes: screen.includes('-lock-') ? [write('w3', '.agents/rules/development.md', { did: ['unlock'], locked: true, highRisk: true, pr: pr(48), lock: { on: false, paths: ['.agents/forms/answer.md'], landed: false }, ...(screen.includes('-wait') ? { state: 'briefing' } : { state: 'blocked', error: w('다른 PR과 부딪혀 합치지 못합니다', 'It conflicts with another pull request') }) })]
      : screen.includes('-stuck') ? [write('w1', goal, { state: 'blocked', error: w('검사 「check」가 떨어졌습니다.', 'The check "check" failed.') }), write('w2', '.agents/rules/development.md', { state: 'briefing', locked: true, highRisk: true, pr: pr(47) })]
      : screen.includes('-merged') ? [write('w1', goal, { state: 'merged', undo: true })]
      : screen === 'agent-guide-doc-done' ? [write('w4', '.agents/specs/12-split-list.md', {})] : [],
    checks: screen.includes('-words-done') ? [{ id: 'k1', kind: 'words', path: rules, state: 'done', chat: null, at: AT, words: w('답은 다섯 줄을 넘기지 않게 해 줘', 'Keep every answer within five lines'), hash: null, error: null,
      files: [{ path: rules, before: files[rules], after: files[rules].replace(/\n3\. .*/, (l) => `${l}\n4. ${w('답은 다섯 줄 안에 적는다.', 'Keep an answer within five lines.')}`) }], impact: w('함께 고칠 글은 없습니다. 부딪히는 결정도 없습니다.', 'No other doc needs a change. No decision conflicts with it.') }] : [],
  }
}

/** /api/app-history/*의 답 (지어낸 것). 글은 서버(appHistoryRead.ts)가 만드는 꼴과 같다 */
export function historyReply(url, { en = false } = {}) {
  if (url.pathname.endsWith('/activity')) {
    const w = (ko, e) => (en ? e : ko), act = (at, kind, text, more) => ({ at: `2026-12-${at}:00.000Z`, kind, text, ...more }), pr = (n) => ({ pr: n, url: `https://github.com/example/example/pull/${n}` })
    const all = [
      act('24T08:41', 'app', w('새 버전 5d6e7f8으로 다시 켬', 'Restarted into the new version 5d6e7f8')),
      act('24T08:26', 'git', w('목록이 빈 까닭을 보이게 함', 'Show why a list is empty'), pr(40)),
      act('24T07:10', 'setting', w('받는 간격: 5분 → 10분', 'Pull interval: 5 min → 10 min')),
      act('24T06:02', 'run', w('피드백 대화를 엶: 긴 목록을 나눠 읽기', 'Opened a feedback conversation: Read long lists in parts'), { chat: 'sample-chat' }),
      act('24T02:30', 'setting', w('AI 키: 바뀜', 'AI key: changed')),
      act('23T19:00', 'app', w('끝난 작업 폴더 3개를 정리함', 'Tidied 3 finished work folders')),
      act('23T13:00', 'run', w('검수 대화를 엶: 에이전트 제안 검수', 'Opened a screening conversation: Screen agent reports'), { chat: 'sample-screen' }),
      act('23T05:12', 'git', w('목록을 더 빨리 열게 함', 'Open lists faster'), pr(39)),
    ]
    const kind = url.searchParams.get('kind'), rows = all.filter((r) => !kind || r.kind === kind)
    return { json: { device: w('예제 컴퓨터', 'Sample computer'), rows, total: rows.length, text: '' } }
  }
  const device = en ? 'Sample computer' : '예제 컴퓨터', row = (id, kind, title, count, last, state, pr) => ({ id, kind, title, count, first: '2026-12-02T01:10:00.000Z', last, state, ...(pr && { pr }) })
  const rows = [
    row('e-3fa9c1', 'chat', 'Claude Code process exited with code 1 — Error: spawn EBADF', 7, '2026-12-24T08:41:00.000Z', 'again', 38),
    row('e-90b2d4', 'server', "500 GET /api/library/:id: Cannot read properties of undefined (reading 'title')", 4, '2026-12-24T02:15:00.000Z', 'candidate'),
    row('e-c07e15', 'job', en ? 'Backup: remote end hung up unexpectedly' : '백업: remote end hung up unexpectedly', 2, '2026-12-23T13:00:00.000Z', 'reported'),
    row('e-1d68fa', 'server', '500 POST /api/outputs/:id/build: <path> not found', 12, '2026-12-19T06:22:00.000Z', 'fixed', 35),
    row('e-e4470b', 'process', 'listen EADDRINUSE: address already in use', 1, '2026-12-11T00:05:00.000Z', 'open'),
  ]
  const id = url.searchParams.get('id'), found = rows.filter((r) => !id || r.id === id)
  const text = '7번 · 처음 12/2 10:10 (앱 1a2b3c4) · 마지막 12/24 17:41 (앱 5d6e7f8) · 컴퓨터: 예제 컴퓨터\n재발: #38로 고친 뒤 2번\n마지막 글:\nClaude Code process exited with code 1\nError: spawn EBADF\n    at ChildProcess.spawn (node:internal/child_process:421:11)'
  return { json: { device, rows: found, text: found.map((r) => `${r.id} ${r.title}`).join('\n') + (id ? `\n${text}` : '') } }
}

/** /api/app-docs*의 답. admin이 거짓이면 관리자 앱이 아닌 앱처럼 소개만 준다 */
export function appDocsReply(url, { en = false, admin = true, screen = '' } = {}) {
  const { files, prs, branches } = sample(en), paths = Object.keys(files)
  // 다른 에이전트가 「확인 못 함」으로 답해 확인할 것에 온 조건 (명세 137)
  if (screen.includes('-check-unsure')) { const p = '.agents/specs/11-empty-states.md'; files[p] = files[p].replace(/- 확인: 2026-12-20 · 맞음/, () => `- 확인: 2026-12-24 · 확인 못 함 · ${en ? 'It needs a look at the screens on a real phone' : '실제 휴대폰에서 화면을 눈으로 봐야 함'} · 앱이 연 확인 대화\n  - 해 보기 (초안): ${en ? 'Open an empty list on the phone. The next step fits in the screen' : '휴대폰에서 빈 목록을 열면 다음에 할 일이 화면 안에 다 보인다'} · 화면 \`#/library\``) }
  // 12는 앱에서 승인한 명세다. 이름에 -approve-again이 들면 대화의 말로만 승인해 「앱에서 승인」이 남았다 (명세 146)
  if (!screen.includes('-approve-again')) { const p = '.agents/specs/12-split-list.md'; files[p] = files[p].replace('**승인.** 2026-12-12, 사용자', '**승인.** 2026-12-12 앱에서 「승인」 단추를 누름 · 글 `abcdef123456`.') }
  // 이름에 -approved-changes가 들면 12는 승인한 뒤 완료 조건이 바뀐 명세다
  const approvedOf = (/** @type {string | null} */ p) => (screen.includes('-approved-changes') && p?.endsWith('/12-split-list.md') ? files[p].replace(/\((그림|picture)\)/g, en ? '(test)' : '(시험)') : null)
  // 이름에 -draft-link가 들면 10은 main에 없고 열린 PR에만 있는 초안이다
  const draft = screen.includes('-draft-link') ? '.agents/specs/10-one-counter.md' : null
  // 뒤에 -wait가 더 붙으면 이 컴퓨터의 대화가 쓰고 아직 견주지 않은 초안이다
  const own = screen.includes('-draft-link-wait')
  if (draft && own) files[draft] = files[draft].replace(/^견줌:.*\n/m, '')
  const at = url.pathname.replace(/^\/api\/app-docs\/?/, '')
  if (at === 'tree') return admin ? { json: { commit: 'a'.repeat(40), files: [...paths, ...others].sort() } } : { status: 404, json: { error: 'none' } }
  if (at === 'reach') return { json: { agents: 5, files: 7, names: ['.agents/rules/development.md', '.agents/rules/management.md', '.agents/specs/README.md', 'CLAUDE.md', 'docs/about/agents/agent-guides.md', 'docs/about/settings/app-docs.md', 'README.md'] } }
  if (at === 'bundle') {
    const p = url.searchParams.get('path') ?? '', { parts } = goalParts(files[p] ?? ''), { list } = goalConditions(parts[GOAL_CONDITIONS]), w = (/** @type {string} */ ko, /** @type {string} */ e) => (en ? e : ko)
    if (!list.length) return { status: 404, json: { error: 'none' } }
    // 이름에 -bundle이 들면 마지막 조건도 채워 승인할 수 있는 화면이다
    const full = screen.includes('-bundle'), open = ['.agents/specs/12-split-list.md', '.agents/specs/14-list-export.md', ...(full ? ['.agents/specs/15-list-keys.md'] : [])], specs = open.map((path) => ({ path, spec: readSpecDoc(files[path], { file: path }) }))
    return { json: {
      path: p, key: sha(files[p]), approved: false, why: full ? [] : [w('채우는 명세가 없는 조건: G3', 'Conditions with no spec: G3')], reasons: GOAL_WHY.map((name) => ({ name, text: parts[name] ?? '' })),
      conditions: list.map((c, i) => ({ ...c, by: specs.slice(i, i + 1).map((s) => ({ path: s.path, title: s.spec.title })) })),
      specs: specs.map((s, i) => ({ path: s.path, title: s.spec.title, units: i ? 1 : 2, left: true, area: s.spec.area, files: s.spec.paths.length, risk: i ? [] : ['apps/server/src/gitsync.ts'] })),
      not: [{ text: w('목록의 모양을 새로 바꾸지 않는다.', 'Do not change how lists look.'), from: p }],
      seen: { state: 'done', chat: 'sample-chat', error: null, missing: [], conflict: [], similar: [{ path: '.agents/goals/archive/2026-11-10-note-folders.md', text: w('「노트를 폴더로 나눈다」는 11월에 바꾸었다. 그때의 이유: 폴더 하나가 다시 커졌다. 이번 명세는 나누지 않는다.', '"Split notes into folders" was changed in November because one folder grew large again. These specs do not split notes.') }] },
    } }
  }
  if (at === 'file') {
    const p = url.searchParams.get('path'), text = p === draft && !url.searchParams.get('from') ? null : files[p] ?? (others.includes(p) ? '{\n  "sample": true\n}\n' : null)
    if (text === null) return { status: 404, json: { error: en ? 'No such doc' : '글을 찾지 못했습니다' } }
    return { json: { path: p, from: url.searchParams.get('from'), text, hash: sha(text), approved: approvedOf(p), size: text.length, updated: updatedOf(p), locked: LOCKS.some((l) => (l.endsWith('/') ? p.startsWith(l) : p === l)), fullPath: `/sample/app/${p}` } }
  }
  // 예제의 「맞음」은 모두 앱이 연 확인 대화가 적은 것이다
  const okOn = (p) => Object.fromEntries(readSpecDoc(files[p], { file: p }).conditions.list.flatMap((c) => (c.review?.claimed ? [[okKey(c.id), { sum: c.sum, date: c.review.text.slice(0, 10) }]] : [])))
  // 명세 14의 Q1은 원문을 개인 저장소에 둔 물음이다 (12/31, 서버 specTalks.ts)
  const kept = (p, d) => (p.endsWith('/14-list-export.md') ? { ...d, questions: d.questions.map((q) => (q.id === 'Q1' ? { ...q, talk: true } : q)) } : d)
  const specOf = (p) => (/^\.agents\/(goals|specs)\//.test(p) && !p.endsWith('README.md') ? kept(p, readSpecDoc(files[p], { file: p, approvedText: approvedOf(p), comparedText: files[p], prs, updated: updatedOf(p), pressed: okOn(p) })) : null)
  // 다르게 정한 말의 원문도 개인 저장소에 있다: 서버가 채운 것처럼 넣는다 (core spec-talk.ts withJudged)
  const judgedOf = (/** @type {string} */ p) => specJudgments(files[p], joinJudged(judgedIn('', files[p]))).map((j) => ({ ...j, changed: j.changed.map((c) => (c.words === JUDGE_SET ? { ...c, words: en ? 'Add gray for stopped only' : '멈춤만 회색으로 하나 더 쓴다' } : c)) }))
  const courseOf = (/** @type {string} */ p,/** @type {ReturnType<typeof specOf>} */ s) => (s?.kind === 'spec' && s.approved ? { units: specProgress(files[p], { file: p, prs, approvedOn: s.approvedOn, left: s.state !== '완료' && s.state !== '확인 기다림' }), judgments: judgedOf(p), lost: p.includes('/12-') ? ['J3'] : [], branches: p.includes('/12-') ? branches : [] } : null)
  const laterOf = (/** @type {string} */ p) => revisitOf(files[p], { file: p, today: AT.slice(0, 10), merged: new Set() })
  const fm = (p, k) => new RegExp(`^${k}: (.+)$`, 'm').exec(files[p])?.[1]
  if (admin && (at === 'status' || at === 'search')) {
    const recent = paths.filter((p) => p.endsWith('.md')).sort((a, b) => updatedOf(b).localeCompare(updatedOf(a)))
    if (at === 'search') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase()
      return { json: { hits: recent.filter((p) => files[p].toLowerCase().includes(q)).map((p) => ({ path: p, line: files[p].split('\n').find((l) => !l.startsWith('# ') && l.toLowerCase().includes(q)) ?? null })), more: 0 } }
    }
    const status = buildDevStatus({
      specs: paths.flatMap((p) => { const spec = specOf(p); return spec ? [{ spec, revisit: laterOf(p), ...(p.includes('/12-') && { branches }) }] : [] }), todo: readTodo(files[TODO_FILE]), feedback: 6, version: 'v0.4.0', repo: 'https://github.com/example/example', at: AT, mainAt: AT, prsAt: AT,
      prs: [...prs.filter((p) => p.state === 'open').map((p) => ({ number: p.number, branch: p.branch, files: p.files, title: p.number === 44 ? (en ? 'Move through lists with the keyboard' : '자판으로 목록을 오르내리게 함') : (en ? 'Read lists in parts' : '목록을 나눠 읽게 함'), trusted: true, url: `https://github.com/example/example/pull/${p.number}`, updatedAt: p.number === 44 ? '2026-12-19T09:30:00.000Z' : AT, draft: true, ci: /** @type {const} */ ('run') })), { number: 45, branch: 'claude/tidy', files: ['apps/web/src/main.tsx'], title: en ? 'Tidy the list code' : '목록 코드를 정돈함', trusted: true, url: 'https://github.com/example/example/pull/45', updatedAt: AT, ci: 'fail' }],
      merged: (en ? ['Show why a list is empty', 'Open lists faster', 'Use one row shape'] : ['목록이 빈 까닭을 보이게 함', '목록을 더 빨리 열게 함', '줄의 모양을 하나로 맞춤']).map((title, i) => ({ number: 40 - i, title, date: `2026-12-2${3 - i}` })),
      chats: [{ id: 'sample-chat', title: en ? 'Read long lists in parts' : '긴 목록을 나눠 읽기', branch: 'claude/app-1a2b3c4d', state: 'waiting', live: false, question: en ? 'Keep the old order?' : '예전 차례를 그대로 둘까요?' }],
    })
    return { json: { status, text: devStatusText(status), recent: recent.slice(0, 12) } }
  }
  const todos = openTodos(readTodo(files[TODO_FILE]), paths.flatMap((p) => specOf(p) ?? []))
  const docs = paths.filter((p) => p.endsWith('.md')).map((p) => {
    const spec = specOf(p), s = spec?.summary ?? fm(p, 'description'), title = spec?.title ?? /^# (.+)$/m.exec(files[p])?.[1] ?? p
    return { path: p, title: { ko: title, ...(en && { en: title }) }, summary: s ? { ko: s, ...(en && { en: s }) } : null, updated: updatedOf(p), locked: LOCKS.some((l) => (l.endsWith('/') ? p.startsWith(l) : p === l)), highRisk: p === '.agents/rules/development.md', spec, course: courseOf(p, spec), ...(laterOf(p) && { revisit: laterOf(p) }), risk: spec && p.includes('10-one-counter') ? ['apps/server/src/highRisk.ts'] : [], chars: files[p].length }
  })
  if (!admin) return { json: { source: 'bundle', admin, commit: null, fetchedAt: null, locks: null, docs: [], drafts: [], todo: { mine: [], asks: [] }, prs: { at: null, error: null }, editable: false, writes: [], checks: [] } }
  return { json: {
    source: 'main', admin, commit: 'a'.repeat(40), fetchedAt: AT, locks: LOCKS, docs: docs.filter((d) => d.path !== draft),
    drafts: [...docs.filter((d) => d.path === draft).map((d) => ({ path: d.path, title: d.spec?.title ?? d.path, trusted: true, updated: AT, spec: d.spec, risk: d.risk, sources: [...(own ? [{ id: 'chat:sample-chat', kind: 'chat', name: 'sample-chat', pr: null, url: null }] : []), { id: 'pr:47', kind: 'pr', name: 'sample/one-counter', pr: 47, url: 'https://github.com/example/example/pull/47' }] })), { path: '.agents/specs/13-outside.md', title: en ? 'A change from another account' : '다른 계정이 연 고침', trusted: false, updated: AT, spec: null, risk: [], sources: [{ id: 'pr:42', kind: 'pr', name: 'sample/outside', pr: 42, url: 'https://github.com/example/example/pull/42' }] }],
    todo: { mine: todos.mine.map(({ id, title }) => ({ id, title })), asks: todoAsks(todos).map(({ id, title, todo }) => ({ id, title, todo })) },
    prs: { at: AT, error: /** @type {string | null} */ (null) },
    editable: true, ...writesOf(screen, files, en),
  } }
}
