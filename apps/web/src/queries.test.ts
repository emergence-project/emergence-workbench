import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { batchInvalidation, CHAT_BUMP_MS, fileNotice, invalidationKeys, qk, rareCall, slowInvalidationKeys } from './queries'

describe('파일 알림 → 다시 받을 자료', () => {
  it('알림이 바꾸는 자료만 고른다 (일지 한 줄에 프로젝트 자료 전체를 다시 받지 않는다)', () => {
    expect(invalidationKeys({ type: 'journal', research: 'p', date: '2026-10-16' })).toEqual([['project', 'p', 'journal'], qk.recordsUnpublished('p'), qk.days, qk.status('p'), qk.changes('p')])
    expect(invalidationKeys({ type: 'comments', research: 'p', target: 'project' })).toEqual([qk.summary('p'), qk.records('p'), qk.recordsUnpublished('p'), ['network', 'person'], qk.researchIssues, qk.days, qk.status('p'), qk.changes('p')])
    expect(invalidationKeys({ type: 'note', research: 'p', file: 'workbench/notes/a/note.md', hash: null })).toEqual([qk.notes('p'), qk.noteLeansAll, qk.canonCards('p'), qk.blocks('p'), qk.verification('p'), qk.verification('_library'), qk.verificationAll, qk.topics('p'), qk.manuscripts('p'), qk.library, qk.agentEdits('p'), qk.records('p'), qk.repoFiles('p'), qk.researchIssues, qk.outputs('p'), qk.outputsInbox, qk.claimLinks('p'), qk.status('p'), qk.changes('p')])
    expect(invalidationKeys({ type: 'library', research: null, part: 'concepts', file: 'concepts/x.md' })).toEqual([qk.library, qk.noteLeansAll, qk.agentEdits('library'), qk.blocks('_library'), qk.verification('_library'), qk.verificationAll])
    expect(invalidationKeys({ type: 'library', research: null, part: 'papers', file: 'papers.yaml' })).toEqual([qk.library, qk.papers])
    expect(invalidationKeys({ type: 'research', research: 'p' })).toEqual([qk.project('p'), qk.noteLeans('p'), qk.canonCards('p'), qk.verificationAll, qk.researches, qk.agentEdits('p'), qk.researchIssues, qk.outputsInbox])
    expect(invalidationKeys({ type: 'sources', research: 'p' })).toEqual([qk.manuscripts('p'), qk.materials('p'), qk.info('p'), qk.repoFiles('p'), qk.peopleSuggestions, ['network', 'person'], qk.researchIssues, qk.status('p'), qk.changes('p')])
    // 기록 글 속 경로 하나의 키는 경로 전부의 키 아래라 함께 다시 받는다
    expect(qk.repoFile('p', 'a.md', true).slice(0, 3)).toEqual([...qk.repoFiles('p')])
    // 주제 현황 · 지운 노트는 주제 · 노트 키 아래라 함께 다시 받는다
    expect(qk.topicsOverview('p').slice(0, 3)).toEqual([...qk.topics('p')])
    expect(qk.noteTrash('p').slice(0, 3)).toEqual([...qk.notes('p')])
    // 피드백은 프로젝트 알림에 들지 않는다
    expect(['note', 'journal', 'comments'].flatMap((type) => invalidationKeys({ type, research: 'p', id: 'x', file: 'f', hash: null, date: 'd', target: 't' } as never))).not.toContainEqual(qk.feedback)
    // 작업 파일은 작업 · 그 작업이 가리키는 작업물 · 확인할 것의 수 · 현황만
    expect(invalidationKeys({ type: 'tasks', research: 'p', id: 'x' })).toEqual([qk.tasks('p'), qk.outputs('p'), qk.outputsInbox, qk.verification('p'), qk.verificationAll, qk.researchIssues, qk.claimLinks('p'), qk.status('p'), qk.changes('p')])
    // 확인할 것의 수(레일 · 홈 · 폰 내 차례)는 일지처럼 세는 데 들지 않는 알림에는 다시 받지 않는다
    for (const type of ['journal', 'statement']) expect(invalidationKeys({ type, research: 'p', date: 'd' } as never)).not.toContainEqual(qk.researchIssues)
    // 피드백 전부는 피드백 키 아래라 피드백을 남기거나 고치면 함께 다시 받는다
    expect(qk.feedbackAll.slice(0, 1)).toEqual([...qk.feedback])
    // 현황(STATUS.md와 같은 글)은 그 프로젝트의 어느 파일에서나 뽑으므로 모든 알림에 든다. research는 프로젝트 키 전체라 따로 넣지 않는다
    expect(invalidationKeys({ type: 'preamble', research: 'p' })).toEqual([qk.status('p'), qk.changes('p')])
    // 기록 올리기 결과가 바뀌면(실패가 생기거나 풀림) 그 결과와 안 올린 기록 (기록 탭 맨 위 줄 · 실패 알림 · 맥락 칸 올리기)
    expect(invalidationKeys({ type: 'records-publish', research: 'p' })).toEqual([qk.recordsPublish('p'), qk.status('p'), qk.changes('p')])
    expect(invalidationKeys({ type: 'agent-chat', research: 'p', id: 'c1' })).toEqual([qk.agentChatLists, qk.agentChat('c1'), qk.agentWork, qk.studyTalks, qk.canonCards('p')])
    // 앱 고치기 대화의 알림은 피드백을 바로 다시 받지 않고 느린 쪽(15초 모음)으로: 대화 열기가 큰 피드백 요청 뒤에 줄 서지 않게
    expect(invalidationKeys({ type: 'agent-chat', research: '_app', id: 'c1' })).toEqual([qk.agentChatLists, qk.agentChat('c1'), qk.agentWork])
    expect(slowInvalidationKeys({ type: 'agent-chat', research: '_app', id: 'c1' })).toEqual([qk.feedback])
    expect(slowInvalidationKeys({ type: 'agent-chat', research: 'p', id: 'c1' })).toEqual([])
    expect(qk.recordsUnpublished('p').slice(0, 3)).toEqual([...qk.recordsPublish('p')])
    expect(qk.status('p').slice(0, 2)).toEqual([...qk.project('p')])
    expect(qk.tasks('p').slice(0, 2)).toEqual([...qk.project('p')])
  })

  it('네트워킹: 사람 목록 · 추천 · 사람 페이지는 한 키 아래, 새 논문은 그 밖에', () => {
    // 사람 목록을 저장하면(announce) qk.network 하나로 사이드바 · 첫 화면 · 추천 · 사람 페이지를 다시 받는다
    for (const key of [qk.people, qk.peopleSuggestions, qk.person('a-b')]) expect(key.slice(0, 1)).toEqual([...qk.network])
    // 새 논문은 사람 목록을 저장해도 다시 찾지 않는다(본 것으로 적기 → 사람 목록 다시 받기가 되풀이되지 않게)
    expect(qk.personNewPapers('a-b', '', 'A B')[0]).not.toEqual(qk.network[0])
    // 프로젝트 bib(sources)는 추천과 사람 페이지를, 기록(comments)은 사람 페이지의 "나오는 곳"만 다시 받는다. 사람 목록은 설정 폴더라 프로젝트 알림과 상관없다
    const sources = invalidationKeys({ type: 'sources', research: 'p' })
    const comments = invalidationKeys({ type: 'comments', research: 'p', target: 'project' })
    expect(qk.person('a-b').slice(0, 2)).toEqual(['network', 'person'])
    for (const keys of [sources, comments]) expect(keys).not.toContainEqual(qk.people)
    expect(comments).not.toContainEqual(qk.peopleSuggestions)
    // 노트 · 블록 · 일지 알림은 네트워킹 자료를 건드리지 않는다
    for (const type of ['note', 'journal', 'tasks', 'problems'] as const) {
      const keys = invalidationKeys({ type, research: 'p', id: 'x', file: 'f', hash: null, date: 'd' } as never)
      expect(keys.some((k) => k[0] === 'network')).toBe(false)
    }
  })
})

describe('알림 모으기', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('첫 알림은 바로, 뒤따르는 알림은 잠깐 모아 겹침 없이 한 번에 다시 받는다', () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries').mockResolvedValue()
    const keys = () => spy.mock.calls.map(([f]) => f?.queryKey)
    const batch = batchInvalidation(client, 400)
    batch.add([qk.summary('p')])
    expect(keys()).toEqual([qk.summary('p')])
    batch.add([qk.summary('p'), qk.notes('p')])
    batch.add([qk.notes('p')])
    batch.add([])
    expect(spy).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(400)
    expect(keys()).toEqual([qk.summary('p'), qk.summary('p'), qk.notes('p')])
    // 조용해진 뒤의 알림은 다시 바로
    vi.advanceTimersByTime(400)
    batch.add([qk.library])
    expect(keys().at(-1)).toEqual(qk.library)
    batch.add([qk.papers])
    batch.cancel()
    vi.advanceTimersByTime(800)
    expect(spy).toHaveBeenCalledTimes(4)
  })

  it('받는 중인 자료는 겹쳐 요청하지 않고, 받기가 끝난 뒤 한 번만 다시 받는다', async () => {
    const client = new QueryClient(), answers: ((v: string) => void)[] = []
    const slow = vi.fn(() => new Promise<string>((resolve) => { answers.push(resolve) })), quick = vi.fn(() => Promise.resolve('one'))
    // 느린 목록의 키는 빠른 목록의 키의 앞부분이다: 느린 것을 기다리는 동안 빠른 것까지 거듭 받으면 안 된다
    const stops = [{ queryKey: qk.agentChatList(), queryFn: slow }, { queryKey: qk.agentChatList(undefined, true), queryFn: quick }]
      .map((o) => new QueryObserver(client, { ...o, staleTime: Infinity }).subscribe(() => undefined))
    answers[0]!('first')
    await vi.advanceTimersByTimeAsync(0)
    const batch = batchInvalidation(client, 400)
    for (let i = 0; i < 30; i++) { batch.add([qk.agentChatLists, qk.agentWork]); await vi.advanceTimersByTimeAsync(200) }
    expect(slow).toHaveBeenCalledTimes(2)
    // 알림이 멎은 뒤에는, 기다리는 자료가 아닌 것은 더 받지 않는다
    await vi.advanceTimersByTimeAsync(400)
    const quickCalls = quick.mock.calls.length
    expect(quickCalls).toBeGreaterThan(10)
    await vi.advanceTimersByTimeAsync(4000)
    expect(quick).toHaveBeenCalledTimes(quickCalls)
    expect(slow).toHaveBeenCalledTimes(2)
    // 받는 동안 온 변경을 잃지 않는다: 끝나면 한 번 더 받고, 그 뒤에는 조용하다
    answers[1]!('second')
    await vi.advanceTimersByTimeAsync(400)
    expect(slow).toHaveBeenCalledTimes(3)
    answers[2]!('third')
    await vi.advanceTimersByTimeAsync(4000)
    expect(slow).toHaveBeenCalledTimes(3)
    expect(client.getQueryData(qk.agentChatList())).toBe('third')
    batch.cancel()
    for (const stop of stops) stop()
    client.clear()
  })

  it('받는 중에 화면을 떠나도 그새 온 변경을 잃지 않는다: 돌아오면 다시 받는다', async () => {
    const client = new QueryClient(), answers: ((v: string) => void)[] = []
    const slow = vi.fn(() => new Promise<string>((resolve) => { answers.push(resolve) }))
    const open = () => new QueryObserver(client, { queryKey: qk.agentChatList(), queryFn: slow, staleTime: Infinity }).subscribe(() => undefined)
    const leave = open(), batch = batchInvalidation(client, 400)
    batch.add([qk.agentChatLists])
    leave()
    await vi.advanceTimersByTimeAsync(1000)
    answers[0]!('옛 목록')
    await vi.advanceTimersByTimeAsync(1000)
    expect(slow).toHaveBeenCalledTimes(1)
    const again = open()
    expect(slow).toHaveBeenCalledTimes(2)
    batch.cancel(); again(); client.clear()
  })
})

describe('대화 알림은 파일 변경이 아니다', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('대화 · 터미널 세션 · 피드백 · 로그인 알림은 파일 알림이 아니고, 노트 · 작업 · 라이브러리 알림은 파일 알림이다', () => {
    expect([
      fileNotice({ type: 'agent-chat', research: 'p', id: 'c1' }), fileNotice({ type: 'agent-hooks', research: null }),
      fileNotice({ type: 'feedback', research: null }), fileNotice({ type: 'account', research: null }),
    ]).toEqual([false, false, false, false])
    expect([
      fileNotice({ type: 'note', research: 'p', file: 'workbench/notes/a/note.md', hash: null }), fileNotice({ type: 'tasks', research: 'p', id: 't' }),
      fileNotice({ type: 'library', research: null, part: 'figures', file: 'figures/a.svg' }), fileNotice({ type: 'sources', research: 'p' }),
    ]).toEqual([true, true, true, true])
  })

  it('대화 알림 20개가 2초 안에 와도 한 번만 부르고, 그 뒤 알림은 10초가 찰 때 한 번 더 부른다', () => {
    const run = vi.fn(), call = rareCall(run)
    for (let i = 0; i < 20; i++) { call(); vi.advanceTimersByTime(100) }
    expect(run).toHaveBeenCalledTimes(1)
    // the notices after the first run are not lost: one more run when 10 seconds have passed since it
    vi.advanceTimersByTime(CHAT_BUMP_MS - 2000)
    expect(run).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(500)
    expect(run).toHaveBeenCalledTimes(2)
    // nothing pending: no further runs
    vi.advanceTimersByTime(3 * CHAT_BUMP_MS)
    expect(run).toHaveBeenCalledTimes(2)
    // after a quiet time one notice runs after the short wait again
    call()
    vi.advanceTimersByTime(399)
    expect(run).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledTimes(3)
    // cancel drops the pending run
    call(); call.cancel()
    vi.advanceTimersByTime(3 * CHAT_BUMP_MS)
    expect(run).toHaveBeenCalledTimes(3)
  })
})

describe('피드백 받기 알림 (11/4)', () => {
  it('개인 저장소에서 새 처리 기록을 받으면 피드백 자료를 모두 다시 받는다', () => {
    expect(invalidationKeys({ type: 'feedback', research: null })).toEqual([qk.feedback, qk.days])
  })
})
