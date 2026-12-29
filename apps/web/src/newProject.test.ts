import { describe, expect, it, vi } from 'vitest'
import { FolderTaken, type Inspection } from './api'
import { projectStart } from './AgentPick'
import { projectColorChoices, projectColor, setProjectColors, PROJECT_COLOR_HEX } from './format'
import { cloneOnce, cloneTaken, draftValid, folderErrors, foundIn, freshDraft, repoAddress, touched } from './newProject'
import { hiddenCount } from './ProjectFields'

const folder = (x: Partial<Inspection> = {}): Inspection => ({ path: '/w/notes', exists: true, isDirectory: true, isGitRepo: true, hasWorkbench: false, repoPreambles: [], repoPreambleDetails: {}, alreadyRegistered: null, suggestedTitle: 'notes', warnings: [], errors: [], ...x })

describe('새 프로젝트 창 (명세 171)', () => {
  it('GitHub 저장소의 주소를 읽는다', () => {
    for (const s of ['https://github.com/sample/notes', 'https://github.com/sample/notes.git', 'github.com/sample/notes/', 'git@github.com:sample/notes.git', ' sample/notes ', 'http://www.github.com/sample/notes', 'https://github.com/sample/notes/tree/main/docs', 'https://github.com/sample/notes?tab=readme-ov-file#top'])
      expect(repoAddress(s)).toEqual({ owner: 'sample', name: 'notes' })
    for (const s of ['', 'notes', 'https://example.com/sample/notes', 'https://github.com/sample', '../a/b']) expect(repoAddress(s)).toBeNull()
  })
  it('받는 중인 저장소는 또 받지 않고, 실패했거나 넘겨받은 뒤에는 새로 받는다', async () => {
    let n = 0
    const answers = [() => Response.json({ path: '/w/a' }), () => Response.json({ error: '이미 있음' }, { status: 409 }), () => Response.json({ path: '/w/a' })]
    vi.stubGlobal('fetch', async () => answers[n++]!())
    try {
      const [a, b] = [cloneOnce('u', '/w'), cloneOnce('u', '/w')]
      expect(await a).toEqual(await b)
      expect(n).toBe(1)
      cloneTaken('u', '/w')
      await expect(cloneOnce('u', '/w')).rejects.toBeInstanceOf(FolderTaken)
      await cloneOnce('u', '/w')
      expect(n).toBe(3)
    } finally { cloneTaken('u', '/w'); vi.unstubAllGlobals() }
  })
  it('제목만 있으면 만들 수 있다', () => {
    const d = freshDraft()
    expect(draftValid(d)).toBe(false)
    expect(draftValid({ ...d, title: '  ' })).toBe(false)
    expect(draftValid({ ...d, title: '무역' })).toBe(true)
    expect(draftValid({ ...d, title: '무역', summary: '가'.repeat(80) })).toBe(true)
    expect(draftValid({ ...d, title: '무역', summary: '가'.repeat(81) })).toBe(false)
    expect(draftValid({ ...d, title: '무역', about: '가'.repeat(1001) })).toBe(false)
    expect(draftValid({ ...d, title: '무역', source: { kind: 'folder', ins: folder({ errors: ['쓸 수 없음'] }) } })).toBe(false)
  })
  it('고른 곳에 이미 프로젝트가 있으면 그 내용을 돌려준다', () => {
    const project = { title: '비단', question: '' }
    expect(foundIn({ kind: 'new' })).toBeUndefined()
    expect(foundIn({ kind: 'folder', ins: folder() })).toBeUndefined()
    expect(foundIn({ kind: 'folder', ins: folder({ hasWorkbench: true, project }) })).toEqual(project)
    expect(foundIn({ kind: 'repo', url: 'u', repo: 'a/b', parent: '/w' })).toBeUndefined()
    expect(foundIn({ kind: 'repo', url: 'u', repo: 'a/b', parent: '/w', found: project })).toEqual(project)
  })
  it('이미 등록한 폴더는 막지 않고 연다', () => {
    const ins = folder({ alreadyRegistered: 'silk', errors: ['이미 등록했습니다'] })
    expect(folderErrors({ kind: 'folder', ins })).toEqual([])
    expect(foundIn({ kind: 'folder', ins })?.title).toBe('notes')
  })
  it('화면만 넘긴 것은 적던 것으로 세지 않는다', () => {
    const d = freshDraft()
    expect(touched({ ...d, step: 2 }, d)).toBe(false)
    expect(touched({ ...d, title: '무역' }, d)).toBe(true)
    expect(touched({ ...d, materials: [{ kind: 'paper', id: 'k', name: '논문' }] }, d)).toBe(true)
  })
  it('자동 색은 지금 보이는 색과 겹치지 않아, 있던 프로젝트의 색이 바뀌지 않는다', () => {
    const list = [{ id: 'sample-research' }, { id: 'sample-work' }]
    setProjectColors(list)
    const before = list.map((r) => projectColor(r.id)), color = projectColorChoices(list)[0]!
    expect(before).not.toContain(PROJECT_COLOR_HEX[color])
    setProjectColors([...list, { id: 'a', color }])
    expect(list.map((r) => projectColor(r.id))).toEqual(before)
  })
})

describe('분야 한 줄', () => {
  it('다 들어가면 숨기지 않고, 넘치면 앞의 것부터 숨기고 마지막은 남긴다', () => {
    expect(hiddenCount([50, 50], 110, 4, 38)).toBe(0)
    expect(hiddenCount([50, 50, 50], 150, 4, 38)).toBe(1)
    expect(hiddenCount([50, 50, 50], 100, 4, 38)).toBe(2)
    expect(hiddenCount([500], 100, 4, 38)).toBe(0)
    expect(hiddenCount([], 100, 4, 38)).toBe(0)
  })
})

describe('프로젝트의 새 대화 값', () => {
  it('정한 칸만 앞선다', () => {
    expect(projectStart(undefined, 'claude-code', 'auto')).toEqual({})
    expect(projectStart({ trust: 'plan', effort: 'high' }, 'claude-code', 'auto')).toEqual({ trust: 'plan', effort: 'high' })
  })
  it('Codex · Gemini는 「계획 먼저」가 없고 앱의 권한보다 넓어지지 않는다', () => {
    expect(projectStart({ agent: 'codex', trust: 'plan' }, 'codex', 'auto')).toEqual({ trust: 'ask' })
    expect(projectStart({ agent: 'codex', trust: 'auto' }, 'codex', 'ask')).toEqual({})
  })
  it('다른 에이전트로 바꾸면 모델과 노력은 따라가지 않는다', () => {
    expect(projectStart({ agent: 'codex', model: 'm', effort: 'high' } as never, 'claude-code', 'auto')).toEqual({})
  })
})
