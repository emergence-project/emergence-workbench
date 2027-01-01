// 명세의 토의를 개인 저장소에 두기와, 답할 때 공개되는 곳에 원문이 없는지 (2026-12-31 사용자 결정)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { TALK_FROM } from '@rw/core'
import { COMPARED, DAY, fixture, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'
import { feedbackMergeFor } from './feedbackMerge.js'
import { publishPaths } from './pathsync.js'
import { refuseRawAsks } from './specAskGuard.js'
import { specTalks } from './specTalks.js'

vi.setConfig({ testTimeout: 30_000 })
/** 토의를 떼어 둔 첫날 (core TALK_FROM). 예제의 시계(DAY)는 그 앞이라 여기까지 옮긴다 */
const TODAY = TALK_FROM
const ASK = { path: SPEC, id: 'Q1', question: '무엇으로 할까요?', background: '숨길 배경', options: [{ name: '가', text: '숨길 설명' }, { name: '나' }] }
const g = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

describe('개인 저장소', () => {
  let tmp: string
  beforeEach(() => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'spec-talks-'))) })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const publish = (root: string) => publishPaths(root, ['spec-talks'], { message: 'talks', merge: true, mergeText: feedbackMergeFor })
  const saved = (root: string) => YAML.parse(fs.readFileSync(path.join(root, 'spec-talks/status.yaml'), 'utf8')) as Record<string, { answers: { words: string }[] }>

  it('두 컴퓨터가 같은 명세의 다른 물음에 답하면 둘 다 남는다', async () => {
    const origin = path.join(tmp, 'o.git'), dirs = ['a', 'b'].map((x) => path.join(tmp, x))
    g(tmp, 'init', '-q', '--bare', '-b', 'main', origin)
    const make = (dir: string) => { g(tmp, 'clone', '-q', origin, dir); g(dir, 'config', 'user.name', 't'); g(dir, 'config', 'user.email', 't@t'); return specTalks({ configDir: tmp, personal: dir, publish, warn: () => undefined }) }
    const a = make(dirs[0]!)
    fs.writeFileSync(path.join(dirs[0]!, 'README.md'), 'x\n'); g(dirs[0]!, 'checkout', '-q', '-B', 'main'); g(dirs[0]!, 'add', '-A'); g(dirs[0]!, 'commit', '-qm', 'x'); g(dirs[0]!, 'push', '-q', '-u', 'origin', 'main')
    a.ask(ASK); await a.push(); a.ask({ ...ASK, id: 'Q2' }); await a.push(); await a.push()
    const b = make(dirs[1]!)
    a.answer(SPEC, 'Q1', '첫 답', DAY); await a.push(); await a.push()
    b.answer(SPEC, 'Q2', '둘째 답', DAY); await b.push(); await b.push()
    const all = saved(dirs[1]!)
    expect(all['specs/5-main#Q1']!.answers.map((x) => x.words)).toEqual(['첫 답'])
    expect(all['specs/5-main#Q2']!.answers.map((x) => x.words)).toEqual(['둘째 답'])
    expect(g(origin, 'show', 'main:spec-talks/status.yaml')).toContain('첫 답')
  })
  it('올리지 못하면 남겨 두고 다음에 다시 올린다', async () => {
    let fail = true, sent = 0
    const t = specTalks({ configDir: tmp, personal: tmp, publish: async () => { if (fail) throw new Error('offline'); sent++ }, warn: () => undefined })
    t.ask(ASK); await t.push()
    expect(sent).toBe(0)
    fail = false; await t.push(); await t.push()
    expect(sent).toBe(1)
  })
  it('읽지 못한 파일에는 덮어쓰지 않고, 답한 물음은 다시 쓰지 않는다', () => {
    const t = specTalks({ configDir: tmp, warn: () => undefined }), file = path.join(tmp, 'spec-talks/status.yaml')
    expect(t.ask(ASK)).toEqual({ line: '- Q1. 답 기다림', shared: false })
    t.answer(SPEC, 'Q1', '가', DAY)
    expect(() => t.ask({ ...ASK, question: '바꾼 물음' })).toThrow('이미 답한 물음')
    fs.writeFileSync(file, 'a: [\n')
    expect(() => t.ask({ ...ASK, id: 'Q2' })).toThrow('읽지 못해')
    expect(fs.readFileSync(file, 'utf8')).toBe('a: [\n')
  })
  it('답하기 전의 물음은 물은 대화만 고친다. 다른 대화는 새 번호로 묻는다', () => {
    const t = specTalks({ configDir: tmp, warn: () => undefined })
    t.ask(ASK, 'chat-a'); t.ask({ ...ASK, question: '고친 물음?' }, 'chat-a')
    expect(() => t.ask({ ...ASK, question: '남의 물음?' }, 'chat-b')).toThrow('새 번호')
    expect(t.entry(SPEC, 'Q1')!.text).toBe('고친 물음?')
    t.ask({ ...ASK, id: 'Q2' }, 'chat-b'); expect(t.entry(SPEC, 'Q2')!.by).toBe('chat-b')
  })
  it('개인 저장소를 연결한 뒤에도 그 전의 원문을 읽고, 개인 저장소의 것과 설정 폴더의 원본은 그대로 둔다', () => {
    const personal = path.join(tmp, 'personal'), old = specTalks({ configDir: tmp }), file = path.join(tmp, 'spec-talks/status.yaml')
    old.ask(ASK); old.ask({ ...ASK, id: 'Q2', question: '설정 폴더의 물음?' })
    const kept = fs.readFileSync(file, 'utf8'), open = () => specTalks({ configDir: tmp, personal, publish: async () => undefined })
    fs.mkdirSync(path.join(personal, 'spec-talks'), { recursive: true })
    fs.writeFileSync(path.join(personal, 'spec-talks/status.yaml'), YAML.stringify({ 'specs/5-main#Q2': { text: '개인 저장소의 물음?', options: [], answers: [] } }))
    const t = open()
    expect([t.entry(SPEC, 'Q1')!.text, t.entry(SPEC, 'Q2')!.text]).toEqual(['무엇으로 할까요?', '개인 저장소의 물음?'])
    t.answer(SPEC, 'Q1', '가', DAY)
    expect(open().entry(SPEC, 'Q1')!.answers.map((x) => x.words)).toEqual(['가'])
    expect(Object.keys(saved(personal)).sort()).toEqual(['specs/5-main#Q1', 'specs/5-main#Q2'])
    expect(fs.readFileSync(file, 'utf8')).toBe(kept)
  })
})

describe('앱 문서에서 답하기', () => {
  let f: Fixture, a: ReturnType<Fixture['start']>
  beforeEach(() => {
    f = fixture({ [SPEC]: specText('승인 전.', { compare: COMPARED }).replace('- Q1. 무엇으로 할까요?\n  - 선택: 가 — 하나', '- Q1. 답 기다림') })
    f.st.later = Date.parse(TODAY) - Date.parse(DAY)
    a = f.start(); a.talks.ask(ASK)
  })
  afterEach(async () => { await a.writer.idle(); f.clean() })
  const settle = async () => { await a.writer.pump(); await a.writer.idle() }
  const asks = async () => (await a.docs.now(SPEC))!.doc!.spec!.questions
  /** 공개되는 모든 것: 앱이 GitHub에 보낸 말과 main의 글 · 커밋 */
  const shown = () => `${JSON.stringify(f.st.calls)}${JSON.stringify(f.st.prs)}${f.onMain(SPEC)}${f.g(f.origin, 'log', '--all', '--format=%B')}`

  it('화면은 원문을 보이고, 직접 쓴 답은 공개되는 곳 어디에도 없다. 맡은 대화는 원문을 받는다', async () => {
    expect(await asks()).toMatchObject([{ text: '무엇으로 할까요?', background: '숨길 배경', answer: null }])
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '비밀로 천천히' }); await settle(); await settle()
    expect(f.onMain(SPEC)).toContain(`\n- Q1. 정함 (${TODAY})\n`)
    for (const s of ['비밀로 천천히', '무엇으로 할까요', '숨길']) expect(shown()).not.toContain(s)
    expect((await asks())[0]!.answer).toBe(`${TODAY} · 비밀로 천천히`)
    expect(f.made[0]!.text).toContain('비밀로 천천히')
    expect(f.made[0]!.text).toContain('공개해도 되는 한 문장')
  })
  it('답을 전하는 말에 번호와 앱이 적는 줄이 있고, 그 줄을 그대로 넣으면 앱의 PR이 합쳐지기 전에도 올라간다', async () => {
    const two = specText('승인 전.', { compare: COMPARED }).replace('- Q1. 무엇으로 할까요?\n  - 선택: 가 — 하나', '- Q1. 답 기다림\n- Q2. 답 기다림')
    f.mainChanged(SPEC, two); f.g(f.root, 'fetch', '-q', 'origin'); f.g(f.root, 'merge', '-q', '--ff-only', 'origin/main')
    a.talks.ask({ ...ASK, id: 'Q2', question: '언제 할까요?' })
    await a.writer.do({ op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: '가' }, { id: 'Q2', words: '비밀로 천천히' }] }); await settle(); await settle()
    const told = f.made[0]!.text, lines = [`- Q1. 가 (${TODAY})`, `- Q2. 정함 (${TODAY})`]
    for (const s of ['물음 Q1: 무엇으로 할까요?\n답: 가', '물음 Q2: 언제 할까요?\n답: 비밀로 천천히', ...lines.map((x) => `+ ${x}`), '앱이 따로 여는 PR', 'app_sync']) expect(told).toContain(s)
    expect(told).not.toContain('그 글에 적었습니다')
    // 이 폴더는 아직 앱의 PR을 받지 않았다
    const file = path.join(f.root, SPEC), text = fs.readFileSync(file, 'utf8'), guard = () => refuseRawAsks(f.root, 'claude/none', a.talks)
    expect(text).toContain('- Q1. 답 기다림\n- Q2. 답 기다림')
    await guard()
    fs.writeFileSync(file, text.replace('- Q1. 답 기다림\n- Q2. 답 기다림', lines.join('\n'))); await guard()
    fs.writeFileSync(file, text.replace('- Q1. 답 기다림', `- Q1. 짐작한 문장 (${TODAY})`)); await expect(guard()).rejects.toThrow('Q1')
  })
  it('선택지를 고르면 그 이름이 결과로 적힌다', async () => {
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle(); await settle()
    expect(f.onMain(SPEC)).toContain(`\n- Q1. 가 (${TODAY})\n`)
    expect(shown()).not.toContain('숨길')
  })
  it('공개 글에 적지 못하면 개인 저장소의 답도 남지 않는다', async () => {
    await expect(a.writer.do({ op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: '가' }, { id: 'Q9', words: '나' }] })).rejects.toThrow()
    expect(a.talks.entry(SPEC, 'Q1')!.answers).toEqual([])
  })
  it('원문을 새로 적은 명세는 올리지도 제안하지도 못하고, 이미 공개된 물음은 지나간다', async () => {
    const dir = f.root, file = path.join(dir, SPEC), text = fs.readFileSync(file, 'utf8'), guard = () => refuseRawAsks(dir, 'claude/none', a.talks)
    await guard()
    const raw = text.replace('- Q1. 답 기다림', '- Q1. 답 기다림\n- Q2. 원문으로 적은 물음?')
    fs.writeFileSync(file, raw)
    await expect(guard()).rejects.toThrow('spec_ask')
    // 커밋한 뒤 지워도, 올리지 않은 커밋에 원문이 남아 있으면 거절한다
    const head = f.g(dir, 'rev-parse', 'HEAD').trim()
    f.g(dir, 'commit', '-qam', '원문'); fs.writeFileSync(file, text); f.g(dir, 'commit', '-qam', '지움')
    await expect(guard()).rejects.toThrow('올리지 않은 커밋')
    f.g(dir, 'reset', '-q', '--hard', head); await guard()
    // 한 줄만 공개된 번호를 원문으로 바꿔 적어도 거절한다
    fs.writeFileSync(file, text.replace('- Q1. 답 기다림', '- Q1. 원문으로 바꾼 물음?\n  - 선택: 가')); await expect(guard()).rejects.toThrow('Q1')
    fs.writeFileSync(file, text)
    const body = raw.replace(/^---[\s\S]*?\n---\n/, '')
    await expect(a.writer.proposed(SPEC, await f.hash(a.docs, SPEC), body, 'try')).rejects.toThrow('spec_ask')
    f.mainChanged(SPEC, raw); f.g(f.root, 'fetch', '-q', 'origin'); fs.writeFileSync(file, raw)
    await guard()
    // 이름을 바꿔도 이미 공개된 물음이다. 커밋한 뒤에도, main을 병합한 뒤에도 같다
    const moved = path.join(dir, '.agents/specs/6-moved.md')
    f.g(dir, 'checkout', '-q', '--', '.'); f.g(dir, 'merge', '-q', '--no-edit', 'origin/main'); await guard()
    // 보관함으로 옮긴 것도 지나가고, 보관함의 글에 새로 적은 원문은 막는다
    const kept = path.join(dir, '.agents/specs/archive', path.basename(file)); fs.mkdirSync(path.dirname(kept), { recursive: true })
    fs.renameSync(file, kept); await guard()
    fs.writeFileSync(kept, raw.replace('- Q2.', '- Q3. 새 원문?\n- Q2.')); await expect(guard()).rejects.toThrow('archive/5-main.md Q3')
    fs.writeFileSync(kept, raw)
    // 이름을 바꾸면 떼어 둔 물음은 앞의 이름에서 이어야 올라간다
    fs.renameSync(kept, moved); await expect(guard()).rejects.toThrow('moved_from')
    a.talks.ask({ path: '.agents/specs/6-moved.md', id: 'Q1', moved_from: SPEC }); await guard()
    f.g(dir, 'add', '-A'); f.g(dir, 'commit', '-qm', '이름'); await guard()
    fs.writeFileSync(moved, raw.replace('- Q2.', '- Q3. 새 원문?\n- Q2.')); await expect(guard()).rejects.toThrow('Q3')
    fs.writeFileSync(moved, raw.replace('- Q1. 답 기다림', '- Q1. 답 기다림\n  숨길 글')); await expect(guard()).rejects.toThrow('Q1')
    // 물음 줄이 공개된 것과 같아도, 아래에 새로 적은 줄이 있거나 줄의 일부만 같으면 새 원문이다
    fs.writeFileSync(moved, raw.replace('- Q2. 원문으로 적은 물음?', '- Q2. 원문으로 적은 물음?\n  - 배경: 새 글')); await expect(guard()).rejects.toThrow('Q2')
    fs.writeFileSync(moved, raw.replace('- Q2. 원문으로 적은 물음?', '- Q2. 원문으로')); await expect(guard()).rejects.toThrow('Q2')
  })
  it('사용자가 하지 않은 답을 결과로 적은 명세는 올리지도 제안하지도 못한다', async () => {
    const file = path.join(f.root, SPEC), text = fs.readFileSync(file, 'utf8'), guard = () => refuseRawAsks(f.root, 'claude/none', a.talks), as = (s: string) => text.replace('- Q1. 답 기다림', `- Q1. ${s} (${TODAY})`)
    fs.writeFileSync(file, as('지어낸 결과')); await expect(guard()).rejects.toThrow('앱에 있는 답과 달라')
    await expect(a.writer.proposed(SPEC, await f.hash(a.docs, SPEC), as('지어낸 결과').replace(/^---[\s\S]*?\n---\n/, ''), 'try')).rejects.toThrow('앱에 있는 답과 달라')
    a.talks.answer(SPEC, 'Q1', '비밀로 천천히', TODAY); fs.writeFileSync(file, as('천천히 한다.')); await guard()
    // main보다 뒤처진 브랜치: 「정함」일 때 갈라졌고 그 명세를 고치지 않았으면, main에 문장이 들어간 뒤에도 지나간다
    fs.writeFileSync(file, text); f.mainChanged(SPEC, as('정함')); f.g(f.root, 'fetch', '-q', 'origin'); f.g(f.root, 'merge', '-q', '--no-edit', 'origin/main')
    f.mainChanged(SPEC, as('천천히 한다.')); f.g(f.root, 'fetch', '-q', 'origin'); await guard()
    // main에 들어간 문장은 바꾸지 못한다
    fs.writeFileSync(file, as('빨리 한다.')); await expect(guard()).rejects.toThrow('앱에 있는 답과 달라')
  })
  it('이름을 바꾼 명세는 앞의 이름의 원문과 답을 잇고, 앞의 이름에서도 읽힌다', () => {
    const to = '.agents/specs/6-moved.md', open = { id: 'Q1', text: '답 기다림', answer: null, background: null, options: [], talk: true as const }
    expect(a.talks.fill(to, [open])[0]!.background).toContain('이어 달라')
    a.talks.answer(SPEC, 'Q1', '가', TODAY)
    expect(a.talks.ask({ path: to, id: 'Q1', moved_from: SPEC }).line).toBe(`- Q1. 가 (${TODAY})`)
    a.talks.answer(SPEC, 'Q1', '나', TODAY); a.talks.ask({ path: to, id: 'Q1', moved_from: SPEC })
    expect(a.talks.entry(to, 'Q1')).toEqual(a.talks.entry(SPEC, 'Q1'))
    expect(a.talks.entry(to, 'Q1')!.answers.map((x) => x.words)).toEqual(['가', '나'])
    expect(() => a.talks.ask({ path: to, id: 'Q9', moved_from: SPEC })).toThrow('원문이 없습니다')
    expect(() => a.talks.ask({ path: to, id: 'Q2' })).toThrow('question')
  })
})
