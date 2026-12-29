import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { changedPlaces, coAuthors, fileChange, fileHistory, fileVersions, isAgent, lastChange, noteLastChange } from './fileHistory.js'

let dir: string
const g = (name: string, email: string, ...args: string[]) => execFileSync('git', ['-c', `user.name=${name}`, '-c', `user.email=${email}`, '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' })
const save = (file: string, text: string, msg: string, who: [string, string] = ['홍길동', 'me@example.com'], body?: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
  fs.writeFileSync(path.join(dir, file), text)
  g(...who, 'add', '-A')
  g(...who, 'commit', '-qm', msg, ...(body ? ['-m', body] : []))
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-history-'))
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir })
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('노트 이력 (11/16 시안 N7ik 2절 ③′)', () => {
  it('블록 하나의 이력: 그 블록을 고친 커밋만, 그 블록에서 바뀐 것과 함께 (명세 123)', async () => {
    const f = 'workbench/notes/a/note.md'
    const lemma = (x: string) => `> [!lemma] Local\n> ${x}\n`
    const thm = (title: string, x: string, label = '') => `> [!theorem] ${title}\n> ${x}\n${label}`
    save(f, `글\n\n${lemma('L.')}`, '보조정리만')
    save(f, `글\n\n${lemma('L.')}\n${thm('Markov', 'Let A.')}`, '정리를 만듦')
    save(f, `글 고침\n\n${lemma('L2.')}\n${thm('Markov', 'Let A.')}`, '다른 곳만')
    save(f, `글 고침\n\n${lemma('L2.')}\n${thm('Markov states', 'Let A.', '<!-- rw-claim: aa111 -->\n')}`, '제목', ['Claude', 'claude@agents.emergence-workbench'])
    g('홍길동', 'me@example.com', 'mv', f, 'workbench/notes/a/b.md'); g('홍길동', 'me@example.com', 'commit', '-qm', '옮김')
    save('workbench/notes/a/b.md', `글 고침\n\n더함\n\n${lemma('L2.')}\n${thm('Markov states', 'Let A and B.', '<!-- rw-claim: aa111 -->\n')}`, '조건')
    const h = await fileHistory(dir, 'workbench/notes/a/b.md', { n: 1, kind: 'theorem', title: 'Markov states', label: 'aa111' })
    expect(h.commits.map((c) => c.subject)).toEqual(['조건', '제목', '정리를 만듦'])
    expect(h.commits.map((c) => c.path)).toEqual(['workbench/notes/a/b.md', f, f])
    expect(h.commits[0]!.change).toEqual({ added: 1, removed: 1, places: [{ where: 'section', section: 'Theorem', kind: 'edit', text: 'Let A and B.' }], more: 0 })
    expect(h.commits[1]!.change!.places[0]).toMatchObject({ kind: 'edit', text: 'Markov states' })
    expect(h.commits[2]!.change!.places[0]).toMatchObject({ kind: 'add', text: 'Let A.' })
    // 커밋하지 않은 새 블록에는 이력이 없다. 다른 블록의 이력을 대신 보이지 않는다
    expect(await fileHistory(dir, 'workbench/notes/a/b.md', { n: 1, kind: 'lemma', title: 'New' })).toEqual({ commits: [] })
  })

  it('에이전트 이름 · 메일과 Co-Authored-By를 읽는다', () => {
    expect(isAgent('Claude')).toBe(true)
    expect(isAgent('누구', 'x@agents.emergence-workbench')).toBe(true)
    expect(isAgent('홍길동', 'me@example.com')).toBe(false)
    expect(coAuthors('본문\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n')).toEqual([{ name: 'Claude', email: 'noreply@anthropic.com' }])
  })

  it('그 파일을 고친 커밋만, 최근이 위, 고친 이와 이름 바꾼 이력까지', async () => {
    save('workbench/notes/a/note.md', '하나\n', '처음 씀')
    save('workbench/other.md', '딴 파일\n', '다른 파일')
    save('workbench/notes/a/note.md', '하나 둘\n', 'Claude: 고침', ['Claude', 'claude@agents.emergence-workbench'])
    g('홍길동', 'me@example.com', 'mv', 'workbench/notes/a/note.md', 'workbench/notes/a/b.md')
    g('홍길동', 'me@example.com', 'commit', '-qm', '옮김')
    save('workbench/notes/a/b.md', '하나 둘 셋\n', '셋 더함', undefined, 'Co-Authored-By: Codex <codex@agents.emergence-workbench>')
    const h = await fileHistory(dir, 'workbench/notes/a/b.md')
    expect(h.commits.map((c) => c.subject)).toEqual(['셋 더함', '옮김', 'Claude: 고침', '처음 씀'])
    expect(h.commits[0]!.authors).toEqual([{ name: '홍길동', agent: false }, { name: 'Codex', agent: true }])
    expect(h.commits[2]!.authors).toEqual([{ name: 'Claude', agent: true }])
    expect(h.commits[3]!.path).toBe('workbench/notes/a/note.md')

    const one = await fileVersions(dir, 'workbench/notes/a/b.md', h.commits[2]!.hash)
    expect(one).toEqual({ before: '하나\n', after: '하나 둘\n', found: true })
    const all = await fileVersions(dir, 'workbench/notes/a/b.md', h.commits[0]!.short, h.commits[3]!.hash)
    expect(all).toEqual({ before: '', after: '하나 둘 셋\n', found: true })
    expect((await fileVersions(dir, 'workbench/notes/a/b.md', 'abcdef0')).found).toBe(false)
  })

  it('git이 아니면 빈 목록', async () => {
    fs.rmSync(path.join(dir, '.git'), { recursive: true })
    expect(await fileHistory(dir, 'x.md')).toEqual({ commits: [] })
    expect(await lastChange(dir, 'x.md')).toEqual({ commit: null, uncommitted: false })
  })
})

describe('문서 정보 칸 「고친 때」 (11/30 8e)', () => {
  it('마지막 커밋의 쓴 날짜 · 고친 이, 커밋하지 않은 고침', async () => {
    save('workbench/notes/a/note.md', '하나\n', '처음 씀')
    save('workbench/notes/a/note.md', '하나 둘\n', '고침', ['Claude', 'claude@agents.emergence-workbench'], 'Co-Authored-By: 홍길동 <me@example.com>')
    save('workbench/other.md', '딴 파일\n', '다른 파일')
    const last = await lastChange(dir, 'workbench/notes/a/note.md')
    expect(last.uncommitted).toBe(false)
    expect(last.commit?.authors).toEqual([{ name: 'Claude', agent: true }, { name: '홍길동', agent: false }])
    expect(last.commit?.at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    fs.writeFileSync(path.join(dir, 'workbench/notes/a/note.md'), '하나 둘 셋\n')
    expect((await lastChange(dir, 'workbench/notes/a/note.md')).uncommitted).toBe(true)
    // 새 파일: 커밋은 없고 커밋하지 않은 고침만
    fs.writeFileSync(path.join(dir, 'workbench/new.md'), '새 글\n')
    expect(await lastChange(dir, 'workbench/new.md')).toEqual({ commit: null, uncommitted: true })
  })
  it('노트의 「쓴 이」: 고친 모두를 먼저 쓴 이부터 한 번씩, 옮기기 전의 이력까지 (명세 156)', async () => {
    const CLAUDE: [string, string] = ['Claude', 'claude@agents.emergence-workbench']
    const text = '# 제목\n\n하나\n\n둘\n\n셋\n'
    save('workbench/notes/a/note.md', text, '처음 씀', CLAUDE)
    fs.mkdirSync(path.join(dir, 'workbench/topics/t'), { recursive: true })
    fs.renameSync(path.join(dir, 'workbench/notes/a'), path.join(dir, 'workbench/topics/t/a'))
    save('workbench/topics/t/a/note.md', `${text}\n넷\n`, '옮기고 고침')
    save('workbench/topics/t/a/note.md', `${text}\n다섯\n`, '또 고침', CLAUDE)
    const last = await noteLastChange(dir, 'workbench/topics/t/a/note.md')
    expect(last.writers).toEqual([{ name: 'Claude', agent: true }, { name: '홍길동', agent: false }])
    expect(last.commit?.authors).toEqual([{ name: 'Claude', agent: true }])
    fs.writeFileSync(path.join(dir, 'workbench/new.md'), '새 글\n')
    expect(await noteLastChange(dir, 'workbench/new.md')).toEqual({ commit: null, uncommitted: true })
  })
})

describe('커밋 하나가 바꾼 곳 (12/1 이력 카드 본문줄)', () => {
  const NOTE = '---\ntitle: 예제\n---\n머리 글\n\n## 목표\n\n첫 문단\n\n## 근거\n\n- 하나\n- 둘\n\n```\n# 코드 안의 줄\n```\n'

  it('늘고 준 줄 수와 바뀐 절: 절마다 한 줄, 더함 · 지움 · 고침', async () => {
    save('n/note.md', NOTE, '처음')
    save('n/note.md', NOTE.replace('첫 문단', '첫 문단을 고쳐 씀').replace('- 둘\n', '- 둘\n- 셋\n- 넷\n'), '고침')
    const { commits } = await fileHistory(dir, 'n/note.md')
    expect(await fileChange(dir, 'n/note.md', commits[0]!.hash)).toEqual({
      added: 3, removed: 1, more: 0,
      places: [{ where: 'section', section: '목표', kind: 'edit', text: '첫 문단을 고쳐 씀' }, { where: 'section', section: '근거', kind: 'add', text: '셋' }],
    })
    // 처음 만든 커밋: 모두 더한 줄이고, 덩어리 하나라 첫 글 줄이 놓인 곳(속성) 한 줄
    const first = await fileChange(dir, 'n/note.md', commits[1]!.hash)
    expect([first.added, first.removed, first.places]).toEqual([NOTE.split('\n').length - 1, 0, [{ where: 'meta', section: '', kind: 'add', text: '---' }]])
  })

  it('새 절 · 지운 절 · 속성, 넷째부터는 수만', async () => {
    save('n/note.md', NOTE, '처음')
    const next = NOTE.replace('title: 예제', 'title: 새 이름').replace('## 목표\n\n첫 문단\n\n', '').replace('- 하나', '- 하나 고침') + '\n## 결과\n\n성립한다.\n'
    save('n/note.md', next, '여러 곳')
    const c = await fileChange(dir, 'n/note.md', (await fileHistory(dir, 'n/note.md')).commits[0]!.hash)
    expect(c.places).toEqual([
      { where: 'meta', section: '', kind: 'edit', text: 'title: 새 이름' },
      { where: 'section', section: '목표', kind: 'del', text: '첫 문단' },
      { where: 'section', section: '근거', kind: 'edit', text: '하나 고침' },
    ])
    expect(c.more).toBe(1)
  })

  it('코드 울타리 안의 #은 절 제목이 아니고, 이름을 바꾼 뒤에도 그때의 경로로 읽는다', async () => {
    save('n/note.md', NOTE, '처음')
    save('n/note.md', NOTE.replace('# 코드 안의 줄', '# 코드를 고침'), '코드')
    g('홍길동', 'me@example.com', 'mv', 'n/note.md', 'n/b.md')
    g('홍길동', 'me@example.com', 'commit', '-qm', '옮김')
    const { commits } = await fileHistory(dir, 'n/b.md')
    const code = commits.find((c) => c.subject === '코드')!
    expect((await fileChange(dir, code.path, code.hash)).places).toEqual([{ where: 'section', section: '근거', kind: 'edit', text: '# 코드를 고침' }])
    // 없는 커밋 · git이 아닌 폴더는 빈 값
    expect(await fileChange(dir, 'n/b.md', '0'.repeat(40))).toEqual({ added: 0, removed: 0, places: [], more: 0 })
  })

  it('LaTeX는 \\section이 절이다', () => {
    const after = '\\section{서론}\n글\n\\subsection{가정}\n새 글\n'
    expect(changedPlaces('@@ -3,0 +4 @@\n+새 글\n', after, true).places).toEqual([{ where: 'section', section: '가정', kind: 'add', text: '새 글' }])
  })
})
