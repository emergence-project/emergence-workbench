// 쓰기 도구가 덮어쓰기 전에 남기는 사본 (명세 136 C6): git에 없는 글만 남기고, 되살리면 앞의 글이 된다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { COPY_DAYS, copyStore, inGit, keepCopy, listCopies, restoreCopy } from './agentWriteCopies.js'

describe.skipIf(process.platform === 'win32')('쓰기 전의 사본', () => {
  let tmp = '', repo = '', store = ''
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { stdio: 'pipe' })
  const put = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text) }
  const get = (f: string) => fs.readFileSync(path.join(repo, f), 'utf8')

  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-copies-')))
    repo = path.join(tmp, 'repo'); store = copyStore(path.join(tmp, 'chats'), 'p')
    fs.mkdirSync(repo)
    git('init', '-q')
    put('.gitignore', 'data-space/\n'); put('code/run.py', 'committed\n'); put('workbench/notes/a/note.md', 'note\n')
    git('add', '.'); git('commit', '-qm', 'x')
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('git에 있는 글과 새 파일은 남기지 않는다', async () => {
    expect(await inGit(repo, 'code/run.py')).toBe(true)
    expect(await keepCopy({ store, repo, file: 'code/run.py' })).toBeUndefined()
    expect(await keepCopy({ store, repo, file: 'code/new.py' })).toBeUndefined()
    expect(listCopies(store)).toEqual([])
  })

  // 검토 (12/25): 색인의 글은 다시 add하면 이름 없이 떠돌다 git gc에 사라진다. 파일 이름으로 되살릴 수 있는 것은 커밋한 글뿐이다
  it('색인에만 올리고 커밋하지 않은 글은 남긴다', async () => {
    const s = copyStore(path.join(tmp, 'chats'), 'staged')
    put('code/staged.py', 'staged\n'); git('add', 'code/staged.py')
    expect(await inGit(repo, 'code/staged.py')).toBe(false)
    expect(await keepCopy({ store: s, repo, file: 'code/staged.py' })).toMatchObject({ file: 'code/staged.py' })
    // 커밋한 파일을 고쳐 색인에만 올린 것도 같다
    put('code/kept.py', 'v1\n'); git('add', 'code/kept.py'); git('commit', '-qm', 'kept')
    put('code/kept.py', 'v2, staged\n'); git('add', 'code/kept.py')
    expect(await keepCopy({ store: s, repo, file: 'code/kept.py' })).toMatchObject({ file: 'code/kept.py' })
    git('commit', '-qm', 'kept 2')
    expect(await keepCopy({ store: s, repo, file: 'code/kept.py' })).toBeUndefined()
  })

  it('추적하지 않는 파일 · 무시하는 자료 · 커밋하지 않은 고침은 남기고, 되살리면 앞의 글이 된다', async () => {
    put('code/draft.py', 'my draft\n'); put('data-space/out.csv', 'a,b\n1,2\n'); put('code/run.py', 'edited, not committed\n')
    for (const [file, text] of [['code/draft.py', 'my draft\n'], ['data-space/out.csv', 'a,b\n1,2\n'], ['code/run.py', 'edited, not committed\n']] as const) {
      const copy = await keepCopy({ store, repo, file, chat: 'c1' })
      expect(copy).toMatchObject({ file, chat: 'c1', size: text.length })
      put(file, 'overwritten by the tool\n')
      const back = await restoreCopy({ store, repo, id: copy!.id })
      expect(back.file).toBe(file)
      expect(get(file)).toBe(text)
      // 되살리기 전의 글(git에 없던 것)도 사본으로 남아, 되살리기를 되돌릴 수 있다
      expect(back.kept && fs.readFileSync(path.join(store, back.kept.id, 'copy'), 'utf8')).toBe('overwritten by the tool\n')
    }
    expect(listCopies(store).map((c) => c.file).sort()).toEqual(['code/draft.py', 'code/draft.py', 'code/run.py', 'code/run.py', 'data-space/out.csv', 'data-space/out.csv'])
  })

  it('git 저장소가 아니면 있는 파일은 늘 남긴다', async () => {
    const bare = path.join(tmp, 'plain'), s = copyStore(path.join(tmp, 'chats'), 'plain')
    fs.mkdirSync(bare); fs.writeFileSync(path.join(bare, 'a.txt'), 'x')
    expect(await keepCopy({ store: s, repo: bare, file: 'a.txt' })).toMatchObject({ file: 'a.txt' })
  })

  it('없는 사본 · 자리가 닫힌 곳으로 바뀐 사본은 되살리지 않는다', async () => {
    await expect(restoreCopy({ store, repo, id: '20260101T000000-00000000' })).rejects.toThrow()
    await expect(restoreCopy({ store, repo, id: '../x' })).rejects.toThrow()
    put('code/moved.py', 'v1\n')
    const copy = await keepCopy({ store, repo, file: 'code/moved.py' })
    fs.rmSync(path.join(repo, 'code/moved.py'))
    fs.symlinkSync('../workbench/notes/a/note.md', path.join(repo, 'code/moved.py'))
    await expect(restoreCopy({ store, repo, id: copy!.id })).rejects.toThrow()
    expect(get('workbench/notes/a/note.md')).toBe('note\n')
  })

  it('기한이 지난 사본은 다음 사본을 남길 때 치운다', async () => {
    const s = copyStore(path.join(tmp, 'chats'), 'old')
    put('code/old.py', 'old\n')
    const old = await keepCopy({ store: s, repo, file: 'code/old.py', now: new Date(Date.now() - (COPY_DAYS + 1) * 24 * 60 * 60_000) })
    expect(fs.existsSync(path.join(s, old!.id, 'copy'))).toBe(true)
    const fresh = await keepCopy({ store: s, repo, file: 'code/old.py' })
    expect(listCopies(s).map((c) => c.id)).toEqual([fresh!.id])
    expect(fs.existsSync(path.join(s, old!.id))).toBe(false)
  })

  // 검토 (12/25): 되살리기가 지금 글의 사본을 남기면서 기한 지난 사본을 치울 때, 되살리려던 바로 그 사본을 지웠다
  it('기한이 지난 사본도 남아 있으면 되살린다: 되살리는 사본은 치우지 않는다', async () => {
    const s = copyStore(path.join(tmp, 'chats'), 'late'), day = 24 * 60 * 60_000, then = new Date(Date.now() - (COPY_DAYS + 40) * day)
    put('code/late.py', 'first\n')
    const old = await keepCopy({ store: s, repo, file: 'code/late.py', now: then })
    put('code/late.py', 'second, not in git\n')
    const back = await restoreCopy({ store: s, repo, id: old!.id })
    expect(get('code/late.py')).toBe('first\n')
    expect(back.kept && fs.readFileSync(path.join(s, back.kept.id, 'copy'), 'utf8')).toBe('second, not in git\n')
  })

  it('목록은 기한이 지난 사본을 보이지 않는다 (치우는 기준과 같다)', async () => {
    const s = copyStore(path.join(tmp, 'chats'), 'listed'), day = 24 * 60 * 60_000, now = new Date()
    put('code/listed.py', 'a\n')
    const old = await keepCopy({ store: s, repo, file: 'code/listed.py', now: new Date(now.getTime() - (COPY_DAYS + 1) * day) })
    const edge = await keepCopy({ store: s, repo, file: 'code/listed.py', now: new Date(now.getTime() - (COPY_DAYS - 1) * day) })
    expect(fs.existsSync(path.join(s, old!.id))).toBe(true)
    expect(listCopies(s, now).map((c) => c.id)).toEqual([edge!.id])
    expect(listCopies(s, new Date(now.getTime() + 2 * day))).toEqual([])
  })

  it('깨진 기록의 사본은 목록에 넣지 않는다', async () => {
    const s = copyStore(path.join(tmp, 'chats'), 'broken')
    put('code/broken.py', 'a\n')
    const copy = await keepCopy({ store: s, repo, file: 'code/broken.py' })
    expect(listCopies(s)).toEqual([copy])
    fs.writeFileSync(path.join(s, copy!.id, 'info.json'), '{"file": 3}')
    expect(listCopies(s)).toEqual([])
  })
})

// 대화를 거쳐: 허락한 쓰기 앞에 사본이 남고, 막은 쓰기 · 격리 밖의 대화는 사본도 쓰기도 없다
describe.skipIf(process.platform === 'win32')('프로젝트 대화의 쓰기 도구와 사본', () => {
  it('git에 없는 파일을 쓰기 도구로 덮어쓰면 앞의 글을 되살릴 수 있다 (C6)', async () => {
    const { AgentChats } = await import('./agentChats.js')
    const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-copies-chat-'))), repo = path.join(tmp, 'repo'), dir = path.join(tmp, 'chats')
    for (const d of ['code', 'workbench/notes/a']) fs.mkdirSync(path.join(repo, d), { recursive: true })
    execFileSync('git', ['-C', repo, 'init', '-q'])
    fs.writeFileSync(path.join(repo, 'code/draft.py'), 'my draft\n'); fs.writeFileSync(path.join(repo, 'workbench/notes/a/note.md'), 'note\n')
    const got: Record<string, boolean> = {}
    let held: string[] = []
    const runner = async function* (input: import('./agentRun.js').RunInput): AsyncIterable<import('./agentRun.js').RunEvent> {
      yield { type: 'session', id: 's' }
      if (input.prompt.includes('[boxed]')) input.onSandbox?.(true, true, undefined, [])
      for (const f of ['code/draft.py', 'code/new.py', 'workbench/notes/a/note.md']) {
        const d = await input.canUseTool('Write', { file_path: path.join(input.cwd, f), content: 'by the agent\n' })
        got[`${input.prompt} ${f}`] = d.allow
        // 쓰기 도구를 흉내 낸다: 허락한 것만 쓴다
        if (d.allow) fs.writeFileSync(path.join(input.cwd, f), 'by the agent\n')
      }
      if (input.prompt.includes('[boxed]') && input.chat) held = [...chats.get(input.chat).claims]
      yield { type: 'result', ok: true }
    }
    const chats = new AgentChats({ dir, runner, limit: 3, project: () => ({ repo, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    try {
      const store = copyStore(dir, 'p')
      const plain = chats.create({ rid: 'p', text: '[plain]', mode: 'edit' })
      await vi.waitFor(() => expect(chats.get(plain.id).state).toBe('idle'), { timeout: 10_000 })
      expect(got).toEqual({ '[plain] code/draft.py': false, '[plain] code/new.py': false, '[plain] workbench/notes/a/note.md': false })
      expect(listCopies(store)).toEqual([])
      const boxed = chats.create({ rid: 'p', text: '[boxed]', mode: 'edit' })
      await vi.waitFor(() => expect(chats.get(boxed.id).state).toBe('idle'), { timeout: 10_000 })
      expect(got).toMatchObject({ '[boxed] code/draft.py': true, '[boxed] code/new.py': true, '[boxed] workbench/notes/a/note.md': false })
      expect(fs.readFileSync(path.join(repo, 'workbench/notes/a/note.md'), 'utf8')).toBe('note\n')
      // 덮어쓴 파일 하나만 사본이 있고(새 파일은 없다), 되살리면 앞의 글이다
      const copies = listCopies(store)
      expect(copies).toMatchObject([{ file: 'code/draft.py', chat: boxed.id }])
      // 검토 (12/25): 코드 파일은 잡기만 하고 「고친 곳 검토」에 올리지 않는다: 그 파일은 수정 검토에 없다
      expect(held).toEqual(['code/draft.py', 'code/new.py'])
      expect(chats.get(boxed.id).changed).toEqual([])
      expect(fs.readFileSync(path.join(repo, 'code/draft.py'), 'utf8')).toBe('by the agent\n')
      await restoreCopy({ store, repo, id: copies[0]!.id })
      expect(fs.readFileSync(path.join(repo, 'code/draft.py'), 'utf8')).toBe('my draft\n')
    } finally { chats.drain(); fs.rmSync(tmp, { recursive: true, force: true }) }
  })
})
