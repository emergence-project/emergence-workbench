// 대화 자신의 도구 출력 읽기 (12/2 피드백 「허락 카드」 ②, agentOwnOutput.ts). 판정 함수만 부른다 (명령을 돌리지 않는다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { APP_RID } from '@rw/core/contract/agentChats'
import { judge, type PolicyCtx, type Verdict } from './agentPolicy.js'
import { isOwnOutput, ownOutputs, type OwnLog } from './agentOwnOutput.js'
import { criticalCard } from './critical.js'

const SID = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0'
const OTHER = '11111111-2222-4333-8444-555555555555'

describe.skipIf(process.platform === 'win32')('대화 자신의 도구 출력', () => {
  let tmp = '', acct = '', own: OwnLog, out = '', otherOut = '', slug = ''
  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-own-')))
    // 더한 계정은 앱 설정 폴더의 claude-accounts/<id> 다 (이 이름이 비밀 판정에 걸려 제 출력도 「돈 · 계정」이 됐다)
    acct = path.join(tmp, '.config/research-workspace/claude-accounts/a1')
    slug = '-w-app-chat'
    out = path.join(acct, 'projects', slug, SID, 'tool-results')
    otherOut = path.join(acct, 'projects', slug, OTHER, 'tool-results')
    for (const d of [out, otherOut]) fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(out, 'toolu_01.txt'), 'x')
    fs.writeFileSync(path.join(otherOut, 'toolu_02.txt'), 'y')
    fs.writeFileSync(path.join(acct, '.credentials.json'), '{}')
    // 제 폴더 안의 링크가 로그인 파일을 가리키면 제 출력이 아니다
    fs.symlinkSync(path.join(acct, '.credentials.json'), path.join(out, 'link.txt'))
    own = { configDir: acct, session: SID }
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  const ctxOf = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({
    rid: APP_RID, write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'app' }, repo: '/w/app', readable: [], claimedBy: () => undefined,
    always: () => false, own: ownOutputs(() => own), ...o,
  })
  const bash = (ctx: PolicyCtx, command: string) => judge(ctx, 'Bash', { command })
  /** 사용자만 답하는 「돈 · 계정」 카드인가 (비밀 카드 · 크리티컬 까닭) */
  const money = (v: Verdict, tool = 'Bash') => v.kind === 'ask' && (v.key.startsWith('secret:') || v.critical === 'money' || criticalCard({ tool, summary: v.summary, does: v.does, once: v.once, critical: v.critical }, APP_RID)?.key === 'money')

  it('읽기 도구(Read · Grep · Glob)로 제 세션의 tool-results 를 읽으면 묻지 않는다 (앱 고치기 · 연구 대화). 전에는 「돈 · 계정」으로 사용자에게 물었다', () => {
    const f = path.join(out, 'toolu_01.txt')
    const research = ctxOf({ rid: 'p', scope: { kind: 'project' }, repo: '/w/p' })
    for (const ctx of [ctxOf(), research]) {
      expect(judge(ctx, 'Read', { file_path: f })).toEqual({ kind: 'allow' })
      expect(judge(ctx, 'Grep', { pattern: 'foo', path: out })).toEqual({ kind: 'allow' })
      expect(judge(ctx, 'Grep', { pattern: 'foo', path: path.join(acct, 'projects', slug, `${SID}.jsonl`) })).toEqual({ kind: 'allow' })
      expect(judge(ctx, 'Grep', { pattern: 'foo', path: f })).toEqual({ kind: 'allow' })
      for (const pattern of ['*.txt', '**/*.txt', 'toolu_0?.txt', 'a b/*.json']) expect(judge(ctx, 'Glob', { pattern, path: out }), pattern).toEqual({ kind: 'allow' })
      // own 이 없으면(옛 판정) 비밀로 묻는다
      expect(money(judge({ ...ctx, own: undefined }, 'Read', { file_path: f }), 'Read'), 'main Read').toBe(true)
    }
  })

  it('셸 명령은 제 출력이어도 전처럼 묻는다 (12/2 Opus 검토: 글자 예외가 따옴표 쪼개기 · 역슬래시 · 중괄호로 우회됐다. 셸로 읽기는 격리가 연다)', () => {
    const f = path.join(out, 'toolu_01.txt'), o = `"${out}"`
    const cases = [
      `grep -n foo ${f}`, `head -50 ${f}`, `sed -n '1,40p' ${f}`, `cat "${f}"`, `grep -rn foo ${out}`, `jq . '${f}'`,
      // 검토가 찾은 우회 (main 은 모두 「돈 · 계정」으로 물었고, 첫 판은 묻지 않았다)
      `cat ${o}/.\\./.\\./${OTHER}.jsonl`, `cat ${o}/'.'./'.'./x.jsonl`, `head -100 '${out}'/'.'./'.'./x.jsonl`,
      `ls ${o}/.\\./.\\.`, `grep -r . ${o}/.\\./.\\./`, `find ${o}/.\\./.\\. -name '*.jsonl'`,
      `cat ${o}/.\\./.\\./.\\./.\\./.credential\\s.json`, `cat ${o}/.\\./.\\./.\\./.\\./.claude.json`, `cat ${o}/.{.,}/x`,
      `jq --rawfile a ${o}/.\\./x.jsonl . ${f}`, `grep -f ${o}/'.'./x.jsonl ${f}`,
      // 경로 글자를 바꾸는 꼴
      `cat $(dirname $(dirname ${out}))/${OTHER}.jsonl`,
      `echo ${out} | sed 's#[^/]*/tool-results#${OTHER}.jsonl#' | xargs cat`,
      `python3 -c "import os; print(open(os.path.dirname(os.path.dirname('${out}')) + '/${OTHER}.jsonl').read())"`,
      // 다른 곳
      `cat ${path.join(otherOut, 'toolu_02.txt')}`, `cat ${path.join(acct, '.credentials.json')}`, `cat ${path.join(acct, 'projects', slug, `${OTHER}.jsonl`)}`,
      `cd ${out} && cat ../../../../.claude.json`, `cat ${path.join(out, 'link.txt')}`,
    ]
    for (const ctx of [ctxOf(), ctxOf({ rid: 'p', scope: { kind: 'project' }, repo: '/w/p' })]) for (const c of cases) expect(money(bash(ctx, c)), c).toBe(true)
  })

  it('읽기 도구도 다른 세션의 기록 · 로그인 파일 · 벗어나는 경로와 무늬는 그대로 비밀이다', () => {
    const reads = [
      path.join(otherOut, 'toolu_02.txt'), path.join(acct, '.credentials.json'), path.join(acct, '.claude.json'), path.join(acct, 'projects', slug, `${OTHER}.jsonl`),
      path.join(acct, 'projects', slug, `${SID}.jsonl.bak`), path.join(acct, 'projects', slug, `${SID}.jsonl`, 'x'), path.join(acct, 'projects', slug), path.join(out, 'link.txt'),
      `${out}/../../${OTHER}/tool-results/toolu_02.txt`, `${out}/../../../../.credentials.json`, `${out}/./toolu_01.txt`, `${out}/x..y`,
      `${acct}/projects/../projects/${slug}/${SID}/tool-results/x`, `${acct}//projects/${slug}/${SID}/tool-results/x`,
    ]
    for (const p of reads) {
      expect(money(judge(ctxOf(), 'Read', { file_path: p }), 'Read'), p).toBe(true)
      expect(money(judge(ctxOf(), 'Grep', { pattern: 'x', path: p }), 'Grep'), p).toBe(true)
    }
    // Glob 무늬가 그 폴더를 벗어날 수 있는 꼴이면 그대로 (중괄호 · .. · 대괄호 · 역슬래시 · 절대 무늬)
    for (const pattern of ['../../*/tool-results/*', '{..,a}/{..,a}/*.jsonl', '{.,a}/*', '[.][.]/*', '\\.\\./*', `${acct}/**`, '/etc/*', 'a/../../x']) {
      expect(money(judge(ctxOf(), 'Glob', { pattern, path: out }), 'Glob'), pattern).toBe(true)
    }
  })

  it('세션을 모르거나 꼴이 다르면 빼지 않는다', () => {
    const f = path.join(out, 'toolu_01.txt')
    expect(isOwnOutput(f, own)).toBe(true)
    expect(isOwnOutput(out, own)).toBe(true)
    expect(isOwnOutput(f, undefined)).toBe(false)
    expect(isOwnOutput(f, { configDir: acct, session: OTHER })).toBe(false)
    expect(isOwnOutput(f, { configDir: acct, session: '../x' })).toBe(false)
    // 12/26 피드백: 세션 폴더(하위 에이전트의 기록)와 요약이 가리키는 기록 파일도 이 대화의 것이다
    for (const p of [SID, `${SID}/subagents/a.jsonl`, `${SID}.jsonl`]) expect(isOwnOutput(path.join(acct, 'projects', slug, p), own), p).toBe(true)
    for (const p of [`${SID}x`, `${SID}.json`, `${SID}.jsonl.bak`, `${OTHER}.jsonl`]) expect(isOwnOutput(path.join(acct, 'projects', slug, p), own), p).toBe(false)
    expect(isOwnOutput(`${out}/./toolu_01.txt`, own)).toBe(false)
    expect(isOwnOutput(`${acct}/projects/*/${SID}/tool-results/x`, own)).toBe(false)
    expect(isOwnOutput(path.join(out, 'link.txt'), own)).toBe(false)
  })

  it('읽기 토글을 끈 자동 · 수동 대화는 전처럼 묻는다 (비밀이 아닐 뿐, 읽기 허락은 토글이 정한다)', () => {
    const f = path.join(out, 'toolu_01.txt')
    const noRead = ctxOf({ rid: 'p', scope: { kind: 'project' }, repo: '/w/p', auto: () => ({ read: false, run: true, web: true }) })
    expect(judge(noRead, 'Read', { file_path: f })).toMatchObject({ kind: 'ask' })
  })
})
