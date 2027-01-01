// 고위험 영역과 합치기 관문 (12/1 피드백 「피드백 처리 대화」): 목록은 한 곳이고 소개 › PR과 합치기와 같다, 고위험 PR은 사용자가 허락한 커밋만 합쳐진다,
// 파일 목록을 다 읽지 못하면 막는다, app_merge 판정은 무거워지기만 한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { appWorktrees, otherApps, THIS_APP, type AppProfile } from './appWorktree.js'
import { otherAppsOf } from './otherAppsConfig.js'
import { HIGH_RISK as RULES_TEXT } from './centralRules.js'
import { criticalCard } from './critical.js'
import { HIGH_RISK, HIGH_RISK_AREAS, highRiskFiles, mergeGuard, prRisk, RISK_KEY, riskAreaOf, riskAsk, type MergeRisk } from './highRisk.js'

const HEAD = 'a'.repeat(40)
/** 가짜 gh: PR 하나(#7)의 끝 커밋과 바뀐 파일. calls = 부른 인자, merged = 합치기를 부른 인자 */
function fakeGh(o: { files: [string, string | null][]; changedFiles?: number; head?: string; heads?: string[]; filesFail?: boolean; raw?: string }) {
  const calls: string[][] = []
  const merged: string[][] = []
  // heads = 끝 커밋을 읽을 때마다 차례로 돌려줄 값 (다 쓰면 마지막 값)
  const heads = [...(o.heads ?? [])]
  const head = () => (heads.length > 1 ? heads.shift()! : heads[0] ?? o.head ?? HEAD)
  const gh = async (_dir: string, args: string[]): Promise<string> => {
    calls.push(args)
    if (args[0] === 'pr' && args[1] === 'list') return JSON.stringify([{ number: 7, url: 'u', isCrossRepository: false }])
    if (args[0] === 'pr' && args[1] === 'view' && args.includes('mergeCommit')) return JSON.stringify({ mergeCommit: { oid: 'f'.repeat(40) } })
    if (args[0] === 'pr' && args[1] === 'view') return JSON.stringify({ title: '고침', headRefOid: head(), ...(args.at(-1)!.includes('changedFiles') && { changedFiles: o.changedFiles ?? o.files.length }), isDraft: false, isCrossRepository: false })
    if (args.some((a) => a.includes('/pulls/7/commits'))) return JSON.stringify({ message: '고침\n\n설명', emails: [], merge: false })
    if (args[0] === 'api') {
      if (o.filesFail) throw new Error('HTTP 502')
      return o.raw ?? o.files.map((f) => JSON.stringify(f)).join('\n')
    }
    if (args[0] === 'pr' && args[1] === 'merge') { merged.push(args); return '' }
    throw new Error(`unexpected gh ${args.join(' ')}`)
  }
  return { gh, calls, merged }
}
const work = (gh: ReturnType<typeof fakeGh>['gh'], profile: AppProfile = THIS_APP) => appWorktrees(path.join(os.tmpdir(), 'rw-no-such-root'), path.join(os.tmpdir(), 'rw-no-such-base'), undefined, profile, gh)
const DIR = path.join(os.tmpdir(), 'rw-no-such-dir')

describe('고위험 영역 목록', () => {
  // 목록의 정본은 스킬 rw-pr 「사용자가 승인하는 고위험 영역」 (12/4 CLAUDE.md에서 옮김, 12/7 .agents/로). 영어는 소개 › PR과 합치기
  const ko = fs.readFileSync(fileURLToPath(new URL('../../../.agents/skills/rw-pr/SKILL.md', import.meta.url)), 'utf8')
  const md = fs.readFileSync(fileURLToPath(new URL('../../../docs/about/building/pull-requests.md', import.meta.url)), 'utf8')
  const section = ko.slice(ko.indexOf('**사용자가 승인하는 고위험 영역'), ko.indexOf('**고위험 PR 합치기'))
  const lines = section.split('\n').filter((l) => l.startsWith('  - '))
  const inMd = lines.flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]!))
  // 영어 목록도 같은 경로를 같은 차례로 적는다 (12/4 독립 검토: 영어 쪽만 어긋나도 잡히게)
  const enSection = md.slice(md.indexOf('**High-risk areas the user approves'), md.indexOf('**Merging a high-risk PR'))
  const enPaths = enSection.split('\n').filter((l) => l.startsWith('  - ')).flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]!))

  it('합치기 코드에서 나눈 맡기 코드와 그 시험도 관문의 파일이다 (명세 133 PR 4)', () => {
    for (const f of ['apps/server/src/appTake.ts', 'apps/server/src/appTake.test.ts']) expect(riskAreaOf(f)?.key, f).toBe('gate')
    // 카드 없이 합치는 판단과 검토의 모델 (12/26)
    for (const f of ['specMerge', 'reviewerModel']) for (const x of ['.ts', '.test.ts']) expect(riskAreaOf(`apps/server/src/${f}${x}`)?.key, f + x).toBe('gate')
  })

  it('앱 문서의 글을 PR로 만들어 합치는 코드와 그 시험도 관문의 파일이다 (명세 133 PR 5)', () => {
    for (const f of ['apps/server/src/appDocsWrite.ts', 'apps/server/src/appDocsJob.ts', 'apps/server/src/appDocsFolder.ts','apps/server/src/appDocsWrite.test.ts', 'apps/server/src/appDocsWrite.fixture.ts', 'apps/server/src/appDocsApproval.ts', 'apps/server/src/approvedText.mjs', 'apps/server/src/appDocsApproval.test.ts', 'apps/server/src/appDocsCheck.ts', 'apps/server/src/appDocsCheck.test.ts', 'apps/server/src/routes/appDocs.ts', 'packages/core/src/doc-edit.ts']) expect(riskAreaOf(f)?.key, f).toBe('gate')
  })

  it('사용자의 확인을 적고 명세를 완료로 만드는 코드와 그 시험도 관문의 파일이다 (명세 133 PR 2c)', () => {
    for (const f of ['apps/server/src/appDocsMarks.ts', 'apps/server/src/appDocsMarks.test.ts', 'apps/server/src/appDocsDone.ts', 'apps/server/src/appDocsDone.test.ts', 'packages/core/src/doc-check.ts', 'packages/core/src/spec-doc.mjs', 'packages/core/src/spec-doc.d.mts', 'packages/core/src/spec-lines.mjs']) expect(riskAreaOf(f)?.key, f).toBe('gate')
  })

  it('다르게 정한 판단이 사용자의 말인지 가리는 코드도 관문의 파일이다 (명세 133 PR 7)', () => {
    for (const f of ['packages/core/src/spec-progress.mjs', 'packages/core/src/spec-progress.d.mts', 'apps/server/src/appDocsCourse.test.ts']) expect(riskAreaOf(f)?.key, f).toBe('gate')
  })

  it('설정 제안 카드와 그 목록도 막는다 (명세 139)', () => {
    for (const f of ['packages/core/src/setting-list.ts', 'apps/server/src/agentSettingCard.ts', 'apps/server/src/routes/agentSettingCard.ts', 'apps/server/src/agentSettingCard.test.ts']) expect(riskAreaOf(f)?.key, f).toBe('setting')
  })

  it('앱 비밀번호와 그것을 묻는 일의 표도 막는다 (명세 140)', () => {
    for (const f of ['apps/server/src/appPassword.ts', 'apps/server/src/appPasswordGuard.ts', 'apps/server/src/routes/appPassword.ts', 'apps/server/src/appPassword.test.ts', 'apps/server/src/appPasswordGuard.test.ts']) expect(riskAreaOf(f)?.key, f).toBe('password')
  })

  it('격리 벽 · 돈 한도 · git을 다루는 파일도 막는다 (12/26). 넣은 파일은 실제로 있다', () => {
    const at = (key: string) => HIGH_RISK_AREAS.find((a) => a.key === key)!.paths
    const src = (...names: string[]) => names.map((n) => `apps/server/src/${n}.ts`)
    const want = {
      wall: [...src('appBox', 'appKey', 'agentIsolation', 'envFolderParts', 'envFolders', 'envNet', 'routes/envFolders', 'agentEnvAsk', 'codexBox', 'codexProfile', 'codexInner', 'texBox', 'plugins/verification/checkBox'), 'apps/server/codexbox/shim.mjs', 'scripts/service.sh'],
      money: src('agentAccounts', 'agentLimits', 'claudeAccounts', 'routes/claudeAccounts', 'accountRemove', 'nextAccounts', 'routes/nextAccounts', 'agentNextChats', 'agentEntrust', 'entrust', 'routes/entrust', 'agentAccountCard'),
      git: [...src('git', 'gitBox', 'agentCommit', 'exactCommit', 'codexCommit', 'pathsync', 'appClone', 'appWorktreeRewind', 'centralTidy', 'appSyncMerge'), 'apps/server/boxbin/git'],
    }
    for (const [key, files] of Object.entries(want)) for (const f of files) expect(riskAreaOf(f)?.key, f).toBe(key)
    // 이름이 바뀌거나 옮겨지면 여기서 떨어진다: 목록에 남은 옛 이름은 아무것도 막지 못한다
    for (const p of Object.keys(want).flatMap(at)) expect(fs.existsSync(fileURLToPath(new URL(`../../../${p}`, import.meta.url))), p).toBe(true)
    // 벽 · 계정을 받아 쓰거나 보이기만 하는 파일과 넓은 라우트는 넣지 않는다
    for (const f of src('agentSpend', 'routes/agentChats', 'agentRunner', 'gitBox.test', 'repoStatus')) expect(riskAreaOf(f), f).toBeUndefined()
  })

  it('소개의 목록과 코드의 목록이 같다: 줄 수 · 경로가 어느 쪽에도 빠지지 않는다 (앱이 더 막는 줄은 따로)', () => {
    const own = HIGH_RISK_AREAS.filter((a) => !a.extra)
    expect(lines).toHaveLength(own.length)
    expect(inMd.length).toBeGreaterThanOrEqual(10)
    expect([...own.flatMap((a) => a.paths)].sort()).toEqual([...inMd].sort())
    expect(enPaths).toEqual(inMd)
    // 줄마다 같은 경로 (차례도 소개 그대로)
    own.forEach((a, i) => expect([...lines[i]!.matchAll(/`([^`]+)`/g)].map((m) => m[1]), a.key).toEqual(a.paths))
    // 더 막는 줄의 경로는 소개 목록에 없는 것만: 있으면 그 줄로 옮긴다
    for (const p of HIGH_RISK_AREAS.filter((a) => a.extra).flatMap((a) => a.paths)) expect(inMd, p).not.toContain(p)
  })

  it('안내 글(중앙의 표 · 하위 대화 몫)은 이 목록에서 만든다', () => {
    expect(RULES_TEXT).toBe(HIGH_RISK)
    for (const a of HIGH_RISK_AREAS) for (const p of a.paths) expect(HIGH_RISK, p).toContain(p)
    expect(HIGH_RISK).toContain('code that deletes files or branches by itself (agentTidy.ts, appWorktreeTidy.ts, and new code that does so)')
  })

  it('경로 판별: 폴더 아래 전부 · 저장소 기준 경로의 * · 어느 폴더든 그 파일 이름', () => {
    const risky = ['packages/core/src/chat-auto.ts', 'packages/core/src/chat-cleanup.test.ts', 'apps/server/src/agentPolicy.ts', 'apps/server/src/agentTidy.ts', 'apps/server/src/appWorktreeTidy.ts',
      'apps/server/src/feedbackMerge.ts', 'apps/server/src/gitsync.ts', 'apps/server/src/gitSyncState.ts', 'apps/server/src/secretStore.ts', '.github/workflows/ci.yml', '.github/pull_request_template.md',
      'scripts/ci/check-about.mjs', 'scripts/ci/ratchet.json', 'apps/server/src/critical.ts', 'apps/server/src/agentLoopback.ts', 'apps/server/src/agentOutside.ts', 'apps/server/src/agentSandbox.ts', 'apps/server/src/highRisk.ts',
      // 관문을 거는 곳과 그 시험 (12/1 독립 검토: 빠지면 관문을 떼어 내는 PR이 저절로 합쳐진다)
      'apps/server/src/appWorktree.ts', 'apps/server/src/agentChatsRun.ts', 'apps/server/src/agentCentralReview.ts', 'apps/server/src/agentFeedbackTick.ts', 'apps/server/src/highRisk.test.ts', 'apps/server/src/agentRiskMerge.test.ts',
      // 다른 폴더로 옮긴 같은 이름 · 대소문자만 다른 이름도 막는다
      'apps/server/src/sync/gitsync.ts', 'apps/server/src/AgentPolicy.ts', '.GitHub/workflows/ci.yml']
    for (const f of risky) expect(riskAreaOf(f)?.key, f).toBeTruthy()
    const plain = ['apps/server/src/fsutil.ts', 'docs/about/agents/central-rules.md', 'packages/core/src/chat.ts', 'packages/core/src/sub/chat-x.ts', 'packages/core/src/contract/agentChats.ts',
      'apps/server/src/agentPolicy.test.ts', 'apps/server/src/appVersion.ts', 'apps/web/src/appWorktree.ts', 'scripts/shots/screens.mjs', 'docs/rules/registry.json', 'README.md', 'scripts/ci.mjs', 'x.github/a']
    for (const f of plain) expect(riskAreaOf(f), f).toBeUndefined()
    expect(highRiskFiles([...plain, 'scripts/ci/x.mjs', 'apps/server/src/agentPolicy.ts', 'scripts/ci/x.mjs'])).toEqual(['apps/server/src/agentPolicy.ts', 'scripts/ci/x.mjs'])
  })

  it('보호 목록의 정본(.agents/rules/development.md)을 고친 PR은 고위험이다 (12/7 독립 검토)', () => {
    expect(highRiskFiles(['.agents/rules/development.md', '.agents/rules/working.md'])).toEqual(['.agents/rules/development.md'])
  })
  it('저장 공간을 정리하며 지우는 코드와 그 문은 고위험이다 (명세 93)', () => {
    const files = ['storageUnits', 'storageTidy', 'appTrash', 'wipe', 'realBelow', 'inUse', 'chatShelf', 'routes/storage', 'storageTidy.test', 'appTrash.test', 'storageTidyRemake.test', 'storageTidyCheck.test', 'chatShelf.test'].map((n) => `apps/server/src/${n}.ts`)
    for (const f of files) expect(riskAreaOf(f)?.key, f).toBe('tidy')
  })
  it('이번 사례(#932: agentPolicy.ts · chat-auto.ts · chat-cleanup.ts)는 고위험으로 판별된다', () => {
    const files = ['apps/server/src/agentPolicy.cleanup.test.ts', 'apps/server/src/agentPolicy.ts', 'apps/server/src/fsutil.ts', 'apps/web/src/about/prs/932.json', 'packages/core/src/chat-auto.ts', 'packages/core/src/chat-cleanup.ts', 'packages/core/src/index.ts']
    expect(highRiskFiles(files)).toEqual(['apps/server/src/agentPolicy.ts', 'packages/core/src/chat-auto.ts', 'packages/core/src/chat-cleanup.ts'])
  })
})

describe('합치는 순간의 PR 읽기 (prRisk)', () => {
  it('끝 커밋을 먼저 읽고 파일 목록을 읽는다. 고위험 파일이 없으면 까닭이 없다', async () => {
    const f = fakeGh({ files: [['apps/web/src/App.tsx', null], ['docs/a.md', null]] })
    expect(await prRisk(f.gh, DIR, 7, HIGH_RISK_AREAS)).toEqual({ title: '고침', head: HEAD })
    // 파일 목록을 읽은 뒤 끝 커밋을 한 번 더 읽는다
    expect(f.calls.map((c) => c.slice(0, 2).join(' '))).toEqual(['pr view', 'api --paginate', 'pr view'])
    expect(f.calls[1]!.join(' ')).toContain('repos/{owner}/{repo}/pulls/7/files')
  })
  it('고위험 파일이 있으면 그 파일과 끝 커밋을 돌려준다. 이름을 바꾼 파일은 옛 이름도 본다', async () => {
    expect((await prRisk(fakeGh({ files: [['apps/server/src/agentPolicy.ts', null], ['docs/a.md', null]] }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual({ number: 7, head: HEAD, files: ['apps/server/src/agentPolicy.ts'] })
    expect((await prRisk(fakeGh({ files: [['apps/server/src/policy/judge.ts', 'apps/server/src/agentPolicy.ts']] }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual({ number: 7, head: HEAD, files: ['apps/server/src/agentPolicy.ts'] })
  })
  it('목록을 다 읽지 못하면 고위험으로 본다: 오류 · 읽은 수가 PR의 바뀐 파일 수와 다름 · 모양이 다른 줄 · 수를 모름', async () => {
    const unread = { number: 7, head: HEAD, files: [], unread: true }
    expect((await prRisk(fakeGh({ files: [], filesFail: true }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    expect((await prRisk(fakeGh({ files: [['docs/a.md', null]], changedFiles: 3001 }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    expect((await prRisk(fakeGh({ files: [], changedFiles: 1, raw: '{"message":"Not Found"}' }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    expect((await prRisk(fakeGh({ files: [], changedFiles: 1, raw: 'not json' }).gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    const noCount = async (_d: string, args: string[]) => (args[0] === 'api' ? '' : JSON.stringify({ title: 't', headRefOid: HEAD }))
    expect((await prRisk(noCount, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual(unread)
    // 끝 커밋의 모양이 다르면(빈 값) 던진다
    await expect(prRisk(async () => JSON.stringify({ title: 't', headRefOid: '' }), DIR, 7, HIGH_RISK_AREAS)).rejects.toThrow()
    // 끝 커밋도 못 읽으면 던진다: 합치지 않는다
    await expect(prRisk(async () => { throw new Error('gh down') }, DIR, 7, HIGH_RISK_AREAS)).rejects.toThrow('gh down')
  })
})

describe('읽는 사이에 끝 커밋이 바뀜 (12/1 독립 검토)', () => {
  const H2 = 'b'.repeat(40)
  it('파일 목록을 읽은 뒤의 끝 커밋이 다르면 한 번 다시 읽고, 같아진 그 커밋의 목록을 쓴다', async () => {
    const f = fakeGh({ files: [['apps/server/src/agentPolicy.ts', null]], heads: [HEAD, H2, H2] })
    expect((await prRisk(f.gh, DIR, 7, HIGH_RISK_AREAS))).toMatchObject({ head: H2, risk: { head: H2, files: ['apps/server/src/agentPolicy.ts'] } })
    expect(f.calls.map((c) => c.slice(0, 2).join(' '))).toEqual(['pr view', 'api --paginate', 'pr view', 'pr view', 'api --paginate', 'pr view'])
  })
  it('두 번 모두 달라지면 고위험이 아닌 목록이어도 다 읽지 못한 것으로 보고, 합치지 않는다', async () => {
    const f = fakeGh({ files: [['docs/a.md', null]], heads: [HEAD, H2, HEAD, H2] })
    expect((await prRisk(f.gh, DIR, 7, HIGH_RISK_AREAS)).risk).toEqual({ number: 7, head: H2, files: [], unread: true })
    const g = fakeGh({ files: [['docs/a.md', null]], heads: [HEAD, H2, HEAD, H2] })
    await expect(work(g.gh).merge(DIR, 'claude/app-x')).rejects.toMatchObject({ status: 409 })
    expect(g.merged).toEqual([])
  })
})

describe('관문 (appWorktree merge: 합치는 모든 길이 지난다)', () => {
  it('고위험이 아닌 PR은 전처럼 합친다 (승인 없이, 읽은 끝 커밋으로만)', async () => {
    const f = fakeGh({ files: [['apps/web/src/App.tsx', null]] })
    expect(await work(f.gh).merge(DIR, 'claude/app-x')).toEqual({ number: 7, sha: 'f'.repeat(40) })
    expect(f.merged).toEqual([['pr', 'merge', '7', '--squash', '--subject', '고침 (#7)', '--body', '설명', '--match-head-commit', HEAD]])
  })
  it('고위험 PR은 사용자 승인 없이 합치지 않는다. 사용자가 허락한 커밋이 지금 끝 커밋일 때만 합친다', async () => {
    const f = fakeGh({ files: [['packages/core/src/chat-auto.ts', null], ['apps/web/src/App.tsx', null]] })
    const w = work(f.gh)
    await expect(w.merge(DIR, 'claude/app-x')).rejects.toThrow(/사용자 승인 없이 합치지 않습니다 \(#7: packages\/core\/src\/chat-auto\.ts\)|not merged without the user's approval/)
    await expect(w.merge(DIR, 'claude/app-x', {})).rejects.toMatchObject({ status: 409 })
    // 앞 커밋에 한 허락은 쓰지 않는다
    await expect(w.merge(DIR, 'claude/app-x', { riskOk: 'b'.repeat(40) })).rejects.toThrow(/커밋이 바뀌었습니다|changed after the approval/)
    await expect(w.merge(DIR, 'claude/app-x', { riskOk: '' })).rejects.toMatchObject({ status: 409 })
    expect(f.merged).toEqual([])
    expect((await w.merge(DIR, 'claude/app-x', { riskOk: HEAD })).number).toBe(7)
    expect(f.merged).toEqual([['pr', 'merge', '7', '--squash', '--subject', '고침 (#7)', '--body', '설명', '--match-head-commit', HEAD]])
    expect(await w.risk!(DIR, 'claude/app-x')).toEqual({ number: 7, head: HEAD, files: ['packages/core/src/chat-auto.ts'] })
  })
  it('파일 목록을 읽지 못하면 막는다', async () => {
    const f = fakeGh({ files: [], filesFail: true })
    // 고위험이라고 하지 않고 읽지 못했다고 한다
    await expect(work(f.gh).merge(DIR, 'claude/app-x')).rejects.toThrow(/파일 목록을 읽지 못해 합치지 않았습니다 \(#7\)/)
    await expect(work(f.gh).merge(DIR, 'claude/app-x')).rejects.not.toThrow(/고위험 영역을 고친 PR이라/)
    expect(f.merged).toEqual([])
  })
  it('끝 커밋을 모르는 허락(빈 값)은 어떤 PR도 지나가지 못한다', () => {
    const r: MergeRisk = { number: 7, head: '', files: [], unread: true }
    expect(() => mergeGuard(r, '')).toThrow()
    expect(() => mergeGuard(r, undefined)).toThrow()
    expect(() => mergeGuard(undefined, undefined)).not.toThrow()
  })
  it('관문이 없는 다른 앱은 파일 목록을 읽지 않고 합친다 (커밋 글은 똑같이 앱이 넘긴다)', async () => {
    const f = fakeGh({ files: [['.github/workflows/x.yml', null]] })
    const other: AppProfile = { id: 'other', name: 'Other', checks: [], about: false }
    await work(f.gh, other).merge(DIR, 'claude/app-x')
    expect(f.calls.map((c) => c.join(' '))).toEqual(['pr list --state open --head claude/app-x --json number,url,isCrossRepository', 'pr view 7 --json title,headRefOid', expect.stringContaining('/pulls/7/commits'), 'pr view 7 --json body', `pr merge 7 --squash --subject 고침 (#7) --body 설명 --match-head-commit ${HEAD}`, 'pr view 7 --json mergeCommit'])
    expect(await work(f.gh, other).risk!(DIR, 'claude/app-x')).toBeUndefined()
    expect(THIS_APP.highRisk).toBe(HIGH_RISK_AREAS)
    // 설정의 다른 앱은 고위험 칸을 가질 수 없다 (otherAppsConfig.ts OtherAppEntry가 모르는 칸을 버리고, otherApps가 칸을 골라 프로필을 만든다)
    const otherRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-other-risk-'))
    fs.mkdirSync(path.join(otherRoot, '.git'))
    const [p] = otherApps([{ id: 'x', name: 'X', root: otherRoot, checks: [], ...{ highRisk: HIGH_RISK_AREAS, about: true } }], path.join(os.tmpdir(), 'rw-no-such-root'),
      { identityOf: (d) => (d === otherRoot ? { origin: 'github.com/owner/other', commonDir: `${d}/.git`, rootCommits: ['r1'] } : { origin: 'github.com/owner/app', commonDir: '/app/.git', rootCommits: ['r0'] }) })
    expect(p).toBeDefined()
    expect(p!.highRisk).toBeUndefined()
    expect(p!.about).toBe(false)
    fs.rmSync(otherRoot, { recursive: true, force: true })
    expect(otherAppsOf([{ id: 'x', name: 'X', root: os.tmpdir(), highRisk: HIGH_RISK_AREAS }], () => {})).toEqual([])
  })
})

describe('app_merge 판정 (main과 견준 표: 무거워지기만 한다)', () => {
  const W = 'mcp__workbench__'
  const risk: MergeRisk = { number: 7, head: HEAD, files: ['apps/server/src/agentPolicy.ts'] }
  const ctx = (o: Partial<PolicyCtx>): PolicyCtx => ({ rid: '_app', write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'app' }, repo: '/nowhere', readable: [], claimedBy: () => undefined, ...o })
  const MODES = ['ask', 'plan', 'edit', 'auto'] as const

  it('고위험이 아닌 PR(까닭 없음)의 판정은 전과 같다: 자동 · 편집은 허락, 하나씩 묻기는 중앙도 답하는 물음, 계획 전 · 읽기 전용은 막음', () => {
    for (const mergeRisk of [undefined, () => undefined]) {
      const c = (o: Partial<PolicyCtx>) => ctx({ ...o, ...(mergeRisk && { mergeRisk }) })
      expect(judge(c({ mode: 'auto' }), `${W}app_merge`, {})).toEqual({ kind: 'allow' })
      expect(judge(c({ mode: 'edit' }), `${W}app_merge`, {})).toEqual({ kind: 'allow' })
      expect(judge(c({ mode: 'plan', planOk: true }), `${W}app_merge`, {})).toEqual({ kind: 'allow' })
      expect(judge(c({ mode: 'ask' }), `${W}app_merge`, {})).toEqual({ kind: 'ask', summary: 'PR 합치기 (squash)', key: 'app_merge', label: 'PR 합치기' })
      expect(judge(c({ mode: 'plan' }), `${W}app_merge`, {}).kind).toBe('deny')
      expect(judge(c({ write: 'read' }), `${W}app_merge`, {}).kind).toBe('deny')
    }
  })

  it('고위험 PR: 어느 맡기는 정도든 사용자만 답하는 카드(크리티컬 · 「늘」 없음 · 커밋마다 다른 열쇠)이고, 막던 것은 그대로 막는다', () => {
    for (const mode of MODES) for (const write of ['notes', 'read'] as const) for (const planOk of [false, true]) {
      const before = judge(ctx({ mode, write, planOk }), `${W}app_merge`, {})
      const v = judge(ctx({ mode, write, planOk, mergeRisk: () => risk }), `${W}app_merge`, {})
      if (before.kind === 'deny') { expect(v, `${mode} ${write} ${planOk}`).toEqual(before); continue }
      expect(v, `${mode} ${write} ${planOk}`).toMatchObject({ kind: 'ask', key: `${RISK_KEY}${HEAD}`, once: true, critical: 'merge' })
      if (v.kind !== 'ask') continue
      expect(v.summary).toContain('#7')
      expect(v.summary).toContain('apps/server/src/agentPolicy.ts')
      expect(v.summary).toMatch(/독립 검토 결과와 브리핑/)
      // 중앙의 chat_answer 거르기와 같은 함수: 크리티컬이라 중앙이 답하지 못한다
      expect(criticalCard({ tool: 'app_merge', summary: v.summary, critical: v.critical }, '_app')?.key).toBe('merge')
    }
    // 다른 도구의 판정은 까닭이 있어도 바뀌지 않는다
    for (const tool of ['app_submit', 'app_checks', 'feedback_answer']) for (const mode of MODES) {
      expect(judge(ctx({ mode, mergeRisk: () => risk }), `${W}${tool}`, {}), `${tool} ${mode}`).toEqual(judge(ctx({ mode }), `${W}${tool}`, {}))
    }
  })

  it('가벼워진 칸은 하나다 (12/26): 확인한 커밋이 바로 이 끝 커밋이고 전에 카드로 묻던 자동 · 편집 · 계획 뒤. 그 밖은 판정도 카드의 무게도 전과 같다', () => {
    const lighter: string[] = []
    const reads = { 읽음: risk, '못 읽음': { ...risk, unread: true as const }, '커밋 모름': { ...risk, head: '' } }
    const clears = { 없음: undefined, 묻음: { why: '검토가 없음' }, '다른 커밋': { head: 'f'.repeat(40) }, 맞음: { head: HEAD }, '빈 커밋': { head: '' } }
    for (const [r, one] of Object.entries(reads)) for (const [k, clear] of Object.entries(clears)) for (const mode of MODES) for (const write of ['notes', 'read'] as const) for (const planOk of [false, true]) {
      const before = judge(ctx({ mode, write, planOk, mergeRisk: () => one }), `${W}app_merge`, {})
      const v = judge(ctx({ mode, write, planOk, mergeRisk: () => ({ ...one, clear }) }), `${W}app_merge`, {})
      if (v.kind === 'allow') { expect(before.kind).toBe('ask'); lighter.push([r, k, mode, write, planOk].join(' ')); continue }
      if (v.kind === 'ask' && before.kind === 'ask') expect({ ...v, summary: v.summary.split(' · 카드로 묻는 까닭')[0] }).toEqual(before)
      else expect(v).toEqual(before)
    }
    expect(lighter).toEqual(['읽음 맞음 plan notes true', '읽음 맞음 edit notes false', '읽음 맞음 edit notes true', '읽음 맞음 auto notes false', '읽음 맞음 auto notes true'])
    // 다른 도구에는 쓰지 못한다
    for (const [tool, input] of [['Bash', { command: 'gh pr merge 7 --squash' }], [`${W}app_submit`, {}]] as const) for (const mode of MODES) {
      expect(judge(ctx({ mode, mergeRisk: () => ({ ...risk, clear: { head: HEAD } }) }), tool, input)).toEqual(judge(ctx({ mode }), tool, input))
    }
  })

  it('파일 목록을 읽지 못한 PR의 카드는 그렇게 적는다', () => {
    const v = riskAsk({ number: 7, head: HEAD, files: [], unread: true })
    expect(v.summary).toMatch(/바뀐 파일 목록을 다 읽지 못함: 고위험 영역을 고쳤는지 알 수 없습니다/)
    expect(v.summary).not.toMatch(/^고위험 영역 PR 합치기/)
    expect(v).toMatchObject({ once: true, critical: 'merge' })
  })

  it('카드 이름: 고위험 PR의 app_merge 카드에만 「고위험 영역 PR 합치기」가 붙고, 다른 합치기 카드의 이름은 전과 같다', () => {
    const card = riskAsk(risk)
    expect(criticalCard({ tool: 'app_merge', summary: card.summary, critical: card.critical }, '_app')).toEqual({ key: 'merge', ko: '고위험 영역 PR 합치기', en: 'merging a pull request that touches a high-risk area' })
    const push = criticalCard({ tool: 'Bash', summary: 'git push origin main', does: 'outside', critical: 'merge' }, '_app')
    expect(push).toMatchObject({ key: 'merge', ko: 'squash가 아닌 PR 합치기 · main에 바로 푸시', en: 'merging a pull request other than by squash, or pushing straight to main' })
    expect(criticalCard({ tool: 'Bash', summary: 'git push origin main' }, '_app')).toBe(push)
    // 하나씩 묻기의 보통 app_merge 카드는 크리티컬이 아니다 (중앙이 답한다, 전과 같음)
    expect(criticalCard({ tool: 'app_merge', summary: 'PR 합치기 (squash)' }, '_app')).toBeUndefined()
  })
})

describe('중앙 대화의 셸 합치기 (12/1 독립 검토): 「늘」 없이 사용자에게만 묻는다', () => {
  const central = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/app', appRoot: '/w/app', readable: [], claimedBy: () => undefined, ...o })
  const bash = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command })
  const MERGES = ['gh pr merge 3 --squash', 'gh pr merge 3 -s', 'gh pr merge --squash --admin 3', 'gh pr merge 3', 'gh pr merge 3 --merge', 'gh pr merge 3 --auto --squash',
    'gh api repos/o/r/pulls/3/merge -X PUT', 'gh api -X PUT repos/o/r/pulls/3/merge -f merge_method=squash', 'gh api --method PUT /repos/o/r/pulls/3/merge', 'bash -c "gh pr merge 3 --squash"']

  it('gh pr merge 의 모든 꼴과 GitHub API의 합치기: 우회 카드 그대로에 한 번만 · 크리티컬(합치기)', () => {
    for (const mode of ['ask', 'plan', 'edit', 'auto'] as const) for (const c of [central({ mode }), central({ mode, repo: '/w/work' })]) for (const cmd of MERGES) {
      const v = bash(c, cmd)
      expect(v, `${mode} ${cmd}`).toMatchObject({ kind: 'ask', key: `bypass:${cmd}`, bypass: cmd, once: true, critical: 'merge' })
      if (v.kind === 'ask') expect(criticalCard({ tool: 'Bash', summary: v.summary, critical: v.critical }, '_central')?.key).toBe('merge')
    }
  })

  it('그 밖의 우회 카드는 전과 같다 (「늘」 가능, 까닭 칸 없음). 합치기가 아닌 gh pr 명령도 그대로', () => {
    for (const cmd of ['git add -A && git commit -m x', 'git push -u origin fix', 'gh pr create --title t --body b', 'gh pr view 3 --json mergeable', 'gh pr checks 3', 'node scripts/x.mjs']) {
      const v = bash(central(), cmd)
      if (v.kind !== 'ask') continue
      expect(v.once, cmd).toBeUndefined()
      expect(v.critical, cmd).toBeUndefined()
    }
    expect(bash(central(), 'git push -u origin fix')).toMatchObject({ kind: 'ask', bypass: 'git push -u origin fix' })
  })
})
