import { describe, expect, it } from 'vitest'
import { appendJournalEntry, codeSpan, parseBlock, parseInline, parseJournal, parseMemo, setTodoDone, memoTableCells, editJournalEntry, updateBlockMeta, type MemoBlock, type MetaPatch } from './index.js'

const sample = [
  '% ---',
  '% id: kempe-chains',
  '% title: Kempe 사슬 이용',
  '% status: in-progress',
  '% 사람이 쓴 설명 줄',
  '% parent: five-color',
  '% alternatives: [discharging, other-try]',
  '% custom-key: 보존되어야 함',
  '% ---',
  '\\section{본문}',
  '수식 $x$와 한글. 끝 공백   ',
  '',
].join('\n')

const bodyOf = (s: string) => s.slice(parseBlock(s).bodyStart)

describe('parseBlock', () => {
  it('머리말의 값과 본문 시작 위치를 읽는다', () => {
    const p = parseBlock(sample)
    expect(p.hasHeader).toBe(true)
    expect(p.meta).toMatchObject({
      id: 'kempe-chains', title: 'Kempe 사슬 이용', status: 'in-progress', parent: 'five-color',
      alternatives: ['discharging', 'other-try'], extra: { 'custom-key': '보존되어야 함' },
    })
    expect(p.bodyStartLine).toBe(10)
    expect(bodyOf(sample).startsWith('\\section{본문}')).toBe(true)
  })

  it('머리말이 없거나 닫히지 않았으면 본문 전체로 본다', () => {
    expect(parseBlock('\\section{x}\n').hasHeader).toBe(false)
    expect(parseBlock('% ---\n% id: a\n\\section{x}\n').hasHeader).toBe(false)
  })
})

describe('updateBlockMeta — 본문 무손실', () => {
  const patches: MetaPatch[] = [
    { status: 'blocked', 'blocked-reason': '보조정리 없음', 'resume-condition': '부록 확인' },
    { status: null },
    { alternatives: ['a', 'b'] },
    { title: '새 제목\n두 줄', next: '다음 할 일' },
    { parent: null, 'custom-key': null } as MetaPatch,
  ]

  for (const [i, patch] of patches.entries()) {
    it(`고친 뒤에도 본문 바이트가 같다 (${i + 1})`, () => {
      const out = updateBlockMeta(sample, patch)
      expect(bodyOf(out)).toBe(bodyOf(sample))
    })
  }

  it('여러 번 연달아 고쳐도 본문이 같고, 고치지 않은 머리말 줄도 그대로다', () => {
    let s = sample
    for (const p of patches) s = updateBlockMeta(s, p)
    expect(bodyOf(s)).toBe(bodyOf(sample))
    expect(s).toContain('% 사람이 쓴 설명 줄\n')
    expect(s).toContain('% id: kempe-chains\n')
  })

  it('값을 바꾸면 그 줄 자리에서 바뀌고, 없던 키는 닫는 줄 앞에 추가된다', () => {
    const out = updateBlockMeta(sample, { status: 'solved', next: '정리하기' })
    const lines = out.split('\n')
    expect(lines[3]).toBe('% status: solved')
    expect(lines[lines.indexOf('% ---', 1) - 1]).toBe('% next: 정리하기')
    expect(parseBlock(out).meta.title).toBe('Kempe 사슬 이용')
  })

  it('null이면 줄을 지우고, 여러 줄 값은 한 줄로 만든다', () => {
    const out = updateBlockMeta(sample, { parent: null, title: '가\n나' })
    expect(parseBlock(out).meta.parent).toBeUndefined()
    expect(parseBlock(out).meta.title).toBe('가 나')
  })

  it('CRLF 파일과 끝 줄바꿈 없는 파일도 본문을 보존한다', () => {
    const crlf = sample.replace(/\n/g, '\r\n').replace(/\r\n$/, '')
    const out = updateBlockMeta(crlf, { status: 'solved', next: '새 줄' })
    expect(bodyOf(out)).toBe(bodyOf(crlf))
    expect(out.slice(0, parseBlock(out).bodyStart)).not.toMatch(/[^\r]\n/)
  })

  it('머리말이 없으면 맨 위에 새로 만들고 원래 내용은 그대로 뒤에 둔다', () => {
    const plain = '\\section{x}\n본문\n'
    const out = updateBlockMeta(plain, { id: 'x', title: '엑스', alternatives: [] })
    expect(out.endsWith(plain)).toBe(true)
    expect(parseBlock(out).meta).toMatchObject({ id: 'x', title: '엑스', alternatives: [] })
  })
})

describe('일지', () => {
  it('덧붙이고 다시 읽으면 같은 기록이 나온다', () => {
    let md = ''
    md = appendJournalEntry(md, { date: '2026-09-30', time: '09:40', kind: 'status', target: 'low', text: '진행 중 → 막힘' })
    md = appendJournalEntry(md, { date: '2026-09-30', time: '11:20', kind: 'todo', target: 'kempe', text: '유일성 조건 적기' })
    md = appendJournalEntry(md, { date: '2026-09-30', time: '15:02', kind: 'memo', target: '연구', text: '첫 줄\n둘째 줄 $x$' })
    expect(md.startsWith('# 2026-09-30\n')).toBe(true)
    expect(parseJournal(md, '2026-09-30')).toEqual([
      { date: '2026-09-30', time: '09:40', kind: 'status', target: 'low', text: '진행 중 → 막힘', index: 0 },
      { date: '2026-09-30', time: '11:20', kind: 'todo', target: 'kempe', text: '유일성 조건 적기', done: false, index: 1 },
      { date: '2026-09-30', time: '15:02', kind: 'memo', target: '연구', text: '첫 줄\n둘째 줄 $x$', index: 2 },
    ])
  })

  it('할 일 완료 표시는 그 줄의 [ ]만 바꾼다', () => {
    const md = appendJournalEntry(appendJournalEntry('', { date: 'd', time: '10:00', kind: 'memo', target: '연구', text: '- [ ] 메모 속 체크 모양' }),
      { date: 'd', time: '11:00', kind: 'todo', target: 'b', text: '할 일' })
    const done = setTodoDone(md, 1, true)
    expect(done).toBe(md.replace('- [ ] 할 일', '- [x] 할 일'))
    expect(parseJournal(done, 'd')[1]!.done).toBe(true)
    expect(() => setTodoDone(md, 0, true)).toThrow()
  })

  it('메모·할 일의 글만 고치거나 기록째 지운다', () => {
    let md = appendJournalEntry('', { date: 'd', time: '09:00', kind: 'status', target: 'a', text: '진행 → 막힘' })
    md = appendJournalEntry(md, { date: 'd', time: '10:00', kind: 'todo', target: '연구', text: '할 일' })
    md = appendJournalEntry(md, { date: 'd', time: '11:00', kind: 'memo', target: '연구', text: '메모\n둘째 줄' })
    const done = setTodoDone(md, 1, true)
    const e1 = editJournalEntry(done, 1, '고친 할 일')
    expect(parseJournal(e1, 'd').map((e) => [e.text, e.done])).toEqual([['진행 → 막힘', undefined], ['고친 할 일', true], ['메모\n둘째 줄', undefined]])
    expect(editJournalEntry(md, 2, '새 메모')).toBe(md.replace('메모\n둘째 줄', '새 메모'))
    expect(editJournalEntry(md, 1, null)).toBe(md.replace('\n## 10:00 · 할 일 · 연구\n- [ ] 할 일\n', ''))
    expect(editJournalEntry(md, 2, null)).toBe(md.replace('\n## 11:00 · 메모 · 연구\n메모\n둘째 줄\n', ''))
    expect(() => editJournalEntry(md, 0, 'x')).toThrow()
    expect(() => editJournalEntry(md, 1, '  ')).toThrow()
  })

  it('완료 기록을 읽고 쓴다', () => {
    const md = appendJournalEntry('', { date: '2026-10-01', time: '16:05', kind: 'done', target: 'kempe', text: '유일성 조건 적기' })
    expect(md).toBe('# 2026-10-01\n\n## 16:05 · 완료 · kempe\n유일성 조건 적기\n')
    expect(parseJournal(md, '2026-10-01')).toEqual([
      { date: '2026-10-01', time: '16:05', kind: 'done', target: 'kempe', text: '유일성 조건 적기', index: 0 },
    ])
  })

  it.each(['\n', '\r\n'])('완료 기록만 지우고 원래 할 일과 다른 기록의 바이트를 보존한다 (%j)', (eol) => {
    const before = ['# 2026-10-01', '', '## 10:00 · 할 일 · kempe', '- [x] 유일성 조건 적기  ', '', ''].join(eol)
    const completed = ['## 16:05 · 완료 · kempe', '유일성 조건 적기', '', ''].join(eol)
    const after = ['## 17:00 · 메모 · 연구', '에이전트가 덧붙인 메모  ', '두 번째 줄', ''].join(eol)
    const md = before + completed + after
    expect(editJournalEntry(md, 1, null)).toBe(before + after)
    expect(parseJournal(editJournalEntry(md, 1, null), '2026-10-01')[0]).toMatchObject({ kind: 'todo', done: true })
    expect(() => editJournalEntry(md, 1, '바꾼 완료 기록')).toThrow('완료 기록은 고칠 수 없음')
  })

  it('마지막 완료 기록은 지울 수 있지만 상태 기록은 고치거나 지울 수 없다', () => {
    const original = appendJournalEntry('', { date: '2026-10-01', time: '10:00', kind: 'status', target: 'kempe', text: '진행 → 해결' })
    const completed = appendJournalEntry(original, { date: '2026-10-01', time: '16:05', kind: 'done', target: 'kempe', text: '유일성 조건 적기' })
    expect(editJournalEntry(completed, 1, null)).toBe(original)
    expect(() => editJournalEntry(completed, 0, null)).toThrow('상태 기록은 고치거나 지울 수 없음')
    expect(() => editJournalEntry(completed, 0, '다른 상태')).toThrow('상태 기록은 고치거나 지울 수 없음')
  })

  it('사람이 손으로 쓴 형식도 읽는다', () => {
    const md = '# 2026-10-01\n\n## 9:05 · 메모 · 연구\n손으로 쓴 메모\n\n## 메모 아닌 제목\n무시\n'
    expect(parseJournal(md, '2026-10-01')).toEqual([
      { date: '2026-10-01', time: '09:05', kind: 'memo', target: '연구', text: '손으로 쓴 메모', index: 0 },
    ])
  })
})

describe('메모 마크다운', () => {
  it('메모의 수식: $…$ · \\(…\\)는 글 안에, $$…$$ · \\[…\\]는 가운데 한 줄 (여러 줄도)', () => {
    expect(parseInline('a \\(x^2\\) b $y$')).toEqual([{ kind: 'text', text: 'a ' }, { kind: 'math', tex: 'x^2' }, { kind: 'text', text: ' b ' }, { kind: 'math', tex: 'y' }])
    expect(parseInline('식 $$E=mc^2$$ 끝')[1]).toEqual({ kind: 'math', tex: 'E=mc^2', display: true })
    const blocks = parseMemo('앞 문단\n$$\nM = \\frac{1}{3}\n$$\n\\[ h_c \\]\n$$a$$ 와 $$b$$\n뒤')
    expect(blocks[0]!.kind).toBe('para')
    expect(blocks[1]).toEqual({ kind: 'math', tex: 'M = \\frac{1}{3}' })
    expect(blocks[2]).toEqual({ kind: 'math', tex: 'h_c' })
    expect(blocks[3]!.kind).toBe('para')
    expect(parseMemo('$$ 닫지 않음')).toEqual([{ kind: 'para', lines: [[{ kind: 'text', text: '$$ 닫지 않음' }]] }])
  })
  it('링크 주소 안의 짝 맞는 괄호는 주소의 것이다 (옛 DOI · 위키 제목)', () => {
    expect(parseInline('[Heawood](https://doi.org/10.1016/S0021-9800(69)80083-X) 참고')).toEqual([
      { kind: 'link', text: 'Heawood', href: 'https://doi.org/10.1016/S0021-9800(69)80083-X' }, { kind: 'text', text: ' 참고' },
    ])
    expect(parseInline('([위키](https://en.wikipedia.org/wiki/A_(b)))')).toEqual([
      { kind: 'text', text: '(' }, { kind: 'link', text: '위키', href: 'https://en.wikipedia.org/wiki/A_(b)' }, { kind: 'text', text: ')' },
    ])
    // An address without brackets reads as before
    expect(parseInline('([a](notes/a.md))')[1]).toEqual({ kind: 'link', text: 'a', href: 'notes/a.md' })
  })
  it('글머리·번호 목록과 들여쓰기, 문단을 나눈다', () => {
    const blocks = parseMemo('확인할 것\n- 첫째 $x$\n  - 하위 **중요**\n- 둘째\n\n1. 번호 하나\n2. 번호 둘\n다음 문단')
    expect(blocks.map((b) => b.kind)).toEqual(['para', 'list', 'list', 'para'])
    const bullets = blocks[1] as Extract<MemoBlock, { kind: 'list' }>
    expect(bullets.ordered).toBe(false)
    expect(bullets.items.map((i) => i.depth)).toEqual([0, 1, 0])
    expect(bullets.items[0]!.inline).toEqual([{ kind: 'text', text: '첫째 ' }, { kind: 'math', tex: 'x' }])
    expect(bullets.items[1]!.inline).toContainEqual({ kind: 'bold', text: '중요' })
    expect((blocks[2] as Extract<MemoBlock, { kind: 'list' }>).ordered).toBe(true)
  })

  it('번호 목록은 하위 항목 · 빈 줄 · 들여쓴 이어진 줄을 건너 이어지고, 번호는 첫 항목부터 하나씩', () => {
    const blocks = parseMemo('1. 하나\n   - 하위\n   이어서\n\n1. 둘\n   1. 안쪽\n   1. 안쪽 둘\n1. 셋\n\n문단\n\n4. 넷')
    expect(blocks.map((b) => b.kind)).toEqual(['list', 'para', 'list'])
    const list = blocks[0] as Extract<MemoBlock, { kind: 'list' }>
    expect(list.items.map((i) => [i.depth, i.ordered, i.num])).toEqual([[0, true, 1], [1, false, undefined], [0, true, 2], [1, true, 1], [1, true, 2], [0, true, 3]])
    expect(list.items[1]!.inline).toEqual([{ kind: 'text', text: '하위' }, { kind: 'text', text: ' ' }, { kind: 'text', text: '이어서' }])
    expect((blocks[2] as Extract<MemoBlock, { kind: 'list' }>).items[0]!.num).toBe(4)
  })

  it('수식 안의 *나 -는 목록·굵게로 읽지 않는다', () => {
    expect(parseInline('$a*b - c$ 와 `x**2`')).toEqual([
      { kind: 'math', tex: 'a*b - c' }, { kind: 'text', text: ' 와 ' }, { kind: 'code', text: 'x**2' },
    ])
    expect(parseMemo('$-x$ 는 음수').map((b) => b.kind)).toEqual(['para'])
  })

  it('``` 코드 블록은 줄을 그대로 두고 언어를 적는다 (닫지 않았으면 끝까지)', () => {
    expect(parseMemo('설치:\n```bash\npnpm install --frozen-lockfile\n  ls -a\n```\n끝')).toEqual([
      { kind: 'para', lines: [[{ kind: 'text', text: '설치:' }]] },
      { kind: 'pre', lang: 'bash', text: 'pnpm install --frozen-lockfile\n  ls -a' },
      { kind: 'para', lines: [[{ kind: 'text', text: '끝' }]] },
    ])
    expect(parseMemo('- 목록\n  ```\n  ls -a\n  ```')[1]).toEqual({ kind: 'pre', lang: '', text: 'ls -a' })
    expect(parseMemo('````\n```\n$x$\n````')).toEqual([{ kind: 'pre', lang: '', text: '```\n$x$' }])
    expect(parseMemo('```sh\necho 오는 중')).toEqual([{ kind: 'pre', lang: 'sh', text: 'echo 오는 중' }])
  })

  it('표: 머리 줄 다음 구분 줄이 있으면 표로 읽고, 정렬과 칸 속 수식 · 코드를 지킨다', () => {
    const blocks = parseMemo('결과\n| 경우 | 값 | 비고 |\n|:--|--:|:-:|\n| $|x|$ | `a|b` | x \\| y |\n| 둘 | 2 |\n\n뒤 문단')
    expect(blocks.map((b) => b.kind)).toEqual(['para', 'table', 'para'])
    const table = blocks[1] as Extract<MemoBlock, { kind: 'table' }>
    expect(table.align).toEqual(['left', 'right', 'center'])
    expect(table.head).toEqual([[{ kind: 'text', text: '경우' }], [{ kind: 'text', text: '값' }], [{ kind: 'text', text: '비고' }]])
    expect(table.rows[0]).toEqual([[{ kind: 'math', tex: '|x|' }], [{ kind: 'code', text: 'a|b' }], [{ kind: 'text', text: 'x | y' }]])
    // 모자란 칸은 빈 칸으로 채운다
    expect(table.rows[1]![2]).toEqual([])
  })

  it('표가 아닌 것: 구분 줄이 없거나 칸 수가 다르면 문단, 돈 표시는 칸을 나눈다', () => {
    expect(parseMemo('a | b\nc | d').map((b) => b.kind)).toEqual(['para'])
    expect(parseMemo('| a | b |\n|---|').map((b) => b.kind)).toEqual(['para'])
    expect(memoTableCells('| $5 | $6 |')).toEqual(['$5', '$6'])
    expect(memoTableCells('a | b')).toEqual(['a', 'b'])
    expect(memoTableCells('| $5 | $x$ |')).toEqual(['$5', '$x$'])
  })

  it('수식이 아닌 달러 기호: 안쪽이 공백이거나 닫는 기호 뒤가 숫자면 글 그대로 둔다', () => {
    for (const s of ["작은따옴표 안의 $에는 변수가 들지 않아 따로 넘겨서, $1을 값으로 읽는다", '$5 와 $6', '$5,$6', '값은 $ x $ 이다', '**$5 와 $6**']) {
      const [only, ...rest] = parseInline(s)
      expect(rest, s).toEqual([])
      expect(only!.kind, s).toBe(s.startsWith('**') ? 'bold' : 'text')
    }
    // 돈 뒤에 온 수식은 수식으로 읽는다
    expect(parseInline('$5 일 때 $x_1$이다')).toEqual([{ kind: 'text', text: '$5 일 때 ' }, { kind: 'math', tex: 'x_1' }, { kind: 'text', text: '이다' }])
    expect(parseInline('**세기 $T^*$ 값**')).toEqual([{ kind: 'bold', text: '세기 $T^*$ 값' }])
  })

  it('제목: # 뒤에 빈칸이 있으면 제목 (닫는 #은 뗀다), 문단을 끊고 안의 코드를 읽는다', () => {
    expect(parseMemo('앞 문단\n## 보고 ##\n- 바꾼 것: `a.ts`\n### 셋째')).toEqual([
      { kind: 'para', lines: [[{ kind: 'text', text: '앞 문단' }]] },
      { kind: 'heading', level: 2, inline: [{ kind: 'text', text: '보고' }] },
      { kind: 'list', ordered: false, items: [{ depth: 0, ordered: false, inline: [{ kind: 'text', text: '바꾼 것: ' }, { kind: 'code', text: 'a.ts' }] }] },
      { kind: 'heading', level: 3, inline: [{ kind: 'text', text: '셋째' }] },
    ])
    expect(parseMemo('#1 이슈\n####### 일곱').map((b) => b.kind)).toEqual(['para'])
    expect(parseInline('`` a`b `` 와 `c`')).toEqual([{ kind: 'code', text: 'a`b' }, { kind: 'text', text: ' 와 ' }, { kind: 'code', text: 'c' }])
  })
  it('codeSpan: 명령은 $ · 백틱 · 링크 모양이 들어 있어도 원문 그대로 코드 하나로 읽힌다 (12/27 피드백 01:44)', () => {
    for (const cmd of ['ls -a', 'cat ${TMPDIR:-/tmp}/x "$f/tc"', 'echo `date`', '`pwd`', 'printf "``a``" `b`', "cat <<'E' ```sh ls ``` E", 'echo **a** [b](#/c) \\(x\\)'])
      expect(parseInline(`앞 ${codeSpan(cmd)} → 허락`)).toEqual([{ kind: 'text', text: '앞 ' }, { kind: 'code', text: cmd }, { kind: 'text', text: ' → 허락' }])
    expect(codeSpan('a \\\n  b\n')).toBe('`a \\ b`')
    expect(codeSpan(' \n')).toBe('')
  })
  it('인용: 이어진 > 줄을 한 덩어리로 읽고 안은 다시 읽는다 (12/2 피드백)', () => {
    expect(parseMemo('앞\n> 차수 5인 꼭짓점\n> - 목록\n뒤')).toEqual([
      { kind: 'para', lines: [[{ kind: 'text', text: '앞' }]] },
      { kind: 'quote', blocks: [{ kind: 'para', lines: [[{ kind: 'text', text: '차수 5인 꼭짓점' }]] }, { kind: 'list', ordered: false, items: [{ depth: 0, ordered: false, inline: [{ kind: 'text', text: '목록' }] }] }] },
      { kind: 'para', lines: [[{ kind: 'text', text: '뒤' }]] },
    ])
    expect(parseMemo('```\n> 코드 안\n```')).toEqual([{ kind: 'pre', lang: '', text: '> 코드 안' }])
  })
  it('굵은 글 안의 코드 · 수식에 든 *는 굵은 글을 끊지 않는다 (12/27 피드백 01:02)', () => {
    for (const inside of ['파일 `*.ts` 모두', '온도 $T^*$ 값', '온도 \\(T^*\\) 값', '`a*b` 와 $x*y$'])
      expect(parseInline(`앞 **${inside}** 뒤`)).toEqual([{ kind: 'text', text: '앞 ' }, { kind: 'bold', text: inside }, { kind: 'text', text: ' 뒤' }])
    // Two bold parts on one line stay two, also with code, money or an unpaired mark in them
    for (const [a, b] of [['`a`', '`b`'], ['$5', '$6'], ['$x$', '$y$'], ['a \\(', 'b \\)']])
      expect(parseInline(`**${a}** 와 **${b}**`)).toEqual([{ kind: 'bold', text: a }, { kind: 'text', text: ' 와 ' }, { kind: 'bold', text: b }])
    expect(parseInline('2 * 3 * 4')).toEqual([{ kind: 'text', text: '2 * 3 * 4' }])
  })
  it('닫지 않은 굵은 글이 길어도 읽기가 멈추지 않는다', () => {
    const start = performance.now()
    parseInline('**' + '`a` $x$ \\(y\\) '.repeat(400))
    expect(performance.now() - start).toBeLessThan(1000)
  })
  it('링크: [이름](#/…) · 웹 주소 · 상대 경로만, 그 밖은 글 그대로 (12/2 피드백)', () => {
    expect(parseInline('정리표: [이동표](#/r/demo/task/x) 끝')).toEqual([{ kind: 'text', text: '정리표: ' }, { kind: 'link', text: '이동표', href: '#/r/demo/task/x' }, { kind: 'text', text: ' 끝' }])
    expect(parseInline('[`a.md`](workbench/a.md)')).toEqual([{ kind: 'link', text: '`a.md`', href: 'workbench/a.md' }])
    expect(parseInline('[x](https://example.com/a)')).toEqual([{ kind: 'link', text: 'x', href: 'https://example.com/a' }])
    expect(parseInline('[x](javascript:alert)')).toEqual([{ kind: 'text', text: 'x' }])
    expect(parseInline('([노트의 정의](/Users/a/lib/concepts/x.md:25))')).toEqual([{ kind: 'text', text: '(' }, { kind: 'text', text: '노트의 정의' }, { kind: 'text', text: ')' }])
  })
})

describe('Markdown 보조 노트 머리말', () => {
  const md = ['---', 'id: lemma-a', 'title: "보조정리: A"', 'status: in-progress', 'alternatives: [b, c]', 'custom: 남김', '---', '', '## 본문', '', '$x$', ''].join('\n')
  it('"---" 머리말을 읽고 본문은 그 아래부터', () => {
    const p = parseBlock(md)
    expect(p.hasHeader).toBe(true)
    expect(p.meta).toMatchObject({ id: 'lemma-a', title: '보조정리: A', status: 'in-progress', alternatives: ['b', 'c'], extra: { custom: '남김' } })
    expect(bodyOf(md)).toBe('\n## 본문\n\n$x$\n')
  })
  it('고쳐도 본문 바이트와 형식이 그대로', () => {
    const out = updateBlockMeta(md, { status: 'blocked', 'blocked-reason': '반례: n=3', title: null })
    expect(bodyOf(out)).toBe(bodyOf(md))
    expect(out).toContain('status: blocked\n')
    expect(out).toContain('blocked-reason: "반례: n=3"\n')
    expect(out).not.toContain('title:')
    expect(parseBlock(out).meta.blockedReason).toBe('반례: n=3')
  })
  it('머리말이 없으면 format에 맞게 새로 만든다', () => {
    expect(updateBlockMeta('본문\n', { id: 'x', alternatives: ['a, b'] }, 'md')).toBe('---\nid: x\nalternatives: ["a, b"]\n---\n본문\n')
    expect(updateBlockMeta('본문\n', { id: 'x' })).toBe('% ---\n% id: x\n% ---\n본문\n')
  })
})
