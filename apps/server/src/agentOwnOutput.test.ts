// 대화 자신의 도구 출력 읽기 (12/2 피드백 「허락 카드」 ②, agentOwnOutput.ts). 판정 함수만 부른다 (명령을 돌리지 않는다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { APP_RID } from '@rw/core/contract/agentChats'
import { judge, type PolicyCtx, type Verdict } from './agentPolicy.js'
import { isOwnOutput, ownOutputs, withoutOwnOutputs, type OwnLog } from './agentOwnOutput.js'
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

  it('제 세션의 tool-results 읽기는 묻지 않는다 (셸 · 읽기 도구, 앱 고치기 · 연구 대화). 전에는 「돈 · 계정」으로 사용자에게 물었다', () => {
    const f = path.join(out, 'toolu_01.txt')
    const research = ctxOf({ rid: 'p', scope: { kind: 'project' }, repo: '/w/p' })
    for (const ctx of [ctxOf(), research]) {
      for (const c of [`grep -n foo ${f}`, `head -50 ${f}`, `sed -n '1,40p' ${f}`, `cat "${f}"`, `grep -rn foo ${out}`, `grep -rn foo ${out}/`, `wc -l ${f}`, `jq . '${f}'`]) expect(bash(ctx, c), c).toEqual({ kind: 'allow' })
      expect(judge(ctx, 'Read', { file_path: f })).toEqual({ kind: 'allow' })
      expect(judge(ctx, 'Grep', { pattern: 'foo', path: out })).toEqual({ kind: 'allow' })
      expect(judge(ctx, 'Glob', { pattern: '*.txt', path: out })).toEqual({ kind: 'allow' })
      // own 이 없으면(옛 판정) 비밀로 묻는다
      expect(money(bash({ ...ctx, own: undefined }, `grep -n foo ${f}`)), 'main').toBe(true)
      expect(money(judge({ ...ctx, own: undefined }, 'Read', { file_path: f }), 'Read'), 'main Read').toBe(true)
    }
  })

  it('다른 세션의 기록 · 로그인 파일 · 계정 폴더의 다른 곳은 그대로 비밀이다', () => {
    const f0 = path.join(out, 'toolu_01.txt')
    const cases = [
      `cat ${path.join(otherOut, 'toolu_02.txt')}`,
      `cat ${path.join(acct, '.credentials.json')}`,
      `cat ${path.join(acct, '.claude.json')}`,
      `ls ${path.join(acct, 'projects', slug)}`,
      `cat ${path.join(acct, 'projects', slug, `${OTHER}.jsonl`)}`,
      `cat ${path.join(acct, 'projects', slug, `${SID}.jsonl`)}`,
      `grep foo ${path.join(out, 'toolu_01.txt')} ${path.join(acct, '.credentials.json')}`,
      `grep foo ${path.join(out, 'toolu_01.txt')} ${path.join(otherOut, 'toolu_02.txt')}`,
      // .. · 무늬 · 변수로 벗어나기
      `cat ${out}/../../${OTHER}/tool-results/toolu_02.txt`,
      `cat ${out}/../../../../.credentials.json`,
      `grep -r foo ${out}/.*/.*`,
      `cat ${out}/*/../../../../.claude.json`,
      `cat ${out}/$X`,
      `cat ${out}/\`echo a\``,
      `cat ${path.join(acct, 'projects', '*', SID, 'tool-results', 'x')}`,
      `cat ${acct}/projects/../projects/${slug}/${SID}/tool-results/x`,
      `cat ${acct}/projects/${slug}/${SID}/tool-results/../../${OTHER}.jsonl`,
      `cat ${acct}//projects/${slug}/${SID}/tool-results/toolu_01.txt ${acct}/.credentials.json`,
      // 그 폴더로 옮겨 간 뒤 상대 경로로
      `cd ${out} && cat ../../../../.claude.json`,
      `cd ${out} && cat .*/.*`,
      `cd ${out}; cat x.txt`,
      `git -C ${out} log`,
      // 경로 글자를 바꿔 다른 파일을 만드는 꼴 (12/2 자체 점검): 단순 명령 하나가 아니면 빼지 않는다
      `cat $(dirname $(dirname ${out}))/${OTHER}.jsonl`,
      `echo ${out} | sed 's#[^/]*/tool-results#${OTHER}.jsonl#' | xargs cat`,
      `python3 -c "import os; print(open(os.path.dirname(os.path.dirname('${out}')) + '/${OTHER}.jsonl').read())"`,
      `cat ${f0} | tail -5`,
      `wc -l ${f0} && head ${f0}`,
      `cat ${f0} 2>/dev/null`,
      // 낱말 가운데에서 시작하는 꼴
      `cat /x/..${out}/toolu_01.txt`,
      `cat x${out}/toolu_01.txt`,
      // 제 폴더 안의 링크가 로그인 파일을 가리킴
      `cat ${path.join(out, 'link.txt')}`,
    ]
    for (const c of cases) expect(money(bash(ctxOf(), c)), c).toBe(true)
    for (const p of [path.join(otherOut, 'toolu_02.txt'), path.join(acct, '.credentials.json'), path.join(out, 'link.txt'), `${out}/../../${OTHER}/tool-results/toolu_02.txt`]) {
      expect(money(judge(ctxOf(), 'Read', { file_path: p }), 'Read'), p).toBe(true)
    }
    // Glob 무늬가 그 폴더를 벗어나면 그대로
    expect(money(judge(ctxOf(), 'Glob', { pattern: '../../*/tool-results/*', path: out }), 'Glob')).toBe(true)
    expect(money(judge(ctxOf(), 'Glob', { pattern: `${acct}/**`, path: out }), 'Glob')).toBe(true)
  })

  it('세션을 모르거나 꼴이 다르면 빼지 않는다', () => {
    const f = path.join(out, 'toolu_01.txt')
    expect(isOwnOutput(f, own)).toBe(true)
    expect(isOwnOutput(f, undefined)).toBe(false)
    expect(isOwnOutput(f, { configDir: acct, session: OTHER })).toBe(false)
    expect(isOwnOutput(f, { configDir: acct, session: '../x' })).toBe(false)
    expect(isOwnOutput(path.join(acct, 'projects', slug, SID), own)).toBe(false)
    expect(isOwnOutput(path.join(acct, 'projects', slug, SID, 'tool-results2', 'a'), own)).toBe(false)
    expect(isOwnOutput(`${out}/./toolu_01.txt`, own)).toBe(false)
    expect(withoutOwnOutputs(`cat ${f}`, own)).toBe('cat OWN_TOOL_OUTPUT')
    expect(withoutOwnOutputs(`cat ${f}`, undefined)).toBe(`cat ${f}`)
    // 판정의 다른 부분은 줄 그대로 본다: 제 출력을 폴더 밖(/tmp 말고)에 옮겨 적는 줄은 전처럼 묻는다
    expect(bash(ctxOf(), `cp ${f} /etc/x`).kind).toBe('ask')
    // 폴더 밖 쓰기는 전처럼 「외부」(돈 · 계정) 카드로 묻는다: 이 PR은 읽기만 가볍게 한다
    expect(money(bash(ctxOf(), `cat ${f} > /Users/x/a.txt`))).toBe(true)
  })

  it('읽기 토글을 끈 자동 · 수동 대화는 전처럼 묻는다 (비밀이 아닐 뿐, 읽기 허락은 토글이 정한다)', () => {
    const f = path.join(out, 'toolu_01.txt')
    const noRead = ctxOf({ rid: 'p', scope: { kind: 'project' }, repo: '/w/p', auto: () => ({ read: false, run: true, web: true }) })
    expect(bash(noRead, `cat ${f}`)).toMatchObject({ kind: 'ask', key: 'read' })
    expect(judge(noRead, 'Read', { file_path: f })).toMatchObject({ kind: 'ask' })
  })
})
