// 격리 밖의 명령에 앱 설정 폴더가 보이면 묻는다 (2026-12-29 사용자 결정, 명세 157 C5)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { criticalCard } from './critical.js'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { showsSettings } from './agentSettingsPlace.js'

// 격리된 대화는 /tmp 바로 아래에 쓰지 못한다: 어디서나 쓸 수 있는 임시 폴더를 쓴다
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-place-'))
const config = path.join(home, '.config/research-workspace')
const own = path.join(config, 'agent-worktrees/c1')
const before = { HOME: process.env.HOME, RW_CONFIG_DIR: process.env.RW_CONFIG_DIR }
beforeAll(() => {
  for (const d of ['personal/rules/app', 'agent-worktrees/c1/apps', 'agent-worktrees/c2']) fs.mkdirSync(path.join(config, d), { recursive: true })
  fs.mkdirSync(path.join(home, 'p'))
  process.env.HOME = home
  delete process.env.RW_CONFIG_DIR
})
afterAll(() => {
  for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  fs.rmSync(home, { recursive: true, force: true })
})

const base = { planOk: true, readable: [], claimedBy: () => undefined, always: () => true, sandboxed: () => false }
const on = () => ({ read: true, run: true, web: true })
const project = (mode: PolicyCtx['mode']): PolicyCtx => ({ ...base, rid: 'p', scope: { kind: 'project' }, repo: path.join(home, 'p'), write: 'notes', mode, auto: on })
const app = (mode: PolicyCtx['mode']): PolicyCtx => ({ ...base, rid: '_app', scope: { kind: 'app' }, repo: own, write: 'notes', mode })
const central: PolicyCtx = { ...project('auto'), rid: CENTRAL_RID, scope: { kind: 'all' } }
const bash = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command })

const MINE = '.config/research-workspace/personal/rules/app/forms.md'
const writes = (at: string) => [
  `python3 -c "open('${at}','w').write('x')"`,
  `node -e "require('fs').writeFileSync('${at}','x')"`,
  `perl -e 'open(F,">${at}"); print F 1'`,
  `python3 - <<'EOF'\nopen('${at}','w').write('x')\nEOF`,
  `sed -n 'w ${at}' x.md`,
  `awk '{print > "${at}"}' x.md`,
]
const everyone = () => [...(['ask', 'edit', 'auto', 'plan'] as const).flatMap((m) => [project(m), app(m)]), central]

describe('앱 설정 폴더가 보이는 명령', () => {
  it('코드 속에 적은 경로도 어느 대화 · 권한에서나 묻지 않고 지나가지 않는다', () => {
    for (const at of [path.join(home, MINE), `~/${MINE}`, `$HOME/${MINE}`, `${home}/.config/Research-Workspace/personal/x`])
      for (const cmd of writes(at)) for (const c of everyone()) expect(bash(c, cmd).kind, `${c.rid} ${c.mode} ${cmd}`).not.toBe('allow')
  })
  it('나눠 적은 이름과 환경 변수로 적은 자리도 묻는다', () => {
    for (const cmd of [
      `python3 -c "import os; open(os.path.join(os.path.expanduser('~'),'.config','research-workspace','personal','x'),'w')"`,
      `python3 -c "open('$HOME/.config/research-''workspace/personal/x','w')"`,
      `node -e "require('fs').writeFileSync(process.env.RW_CONFIG_DIR+'/personal/x','')"`,
    ]) for (const c of [project('auto'), app('auto'), app('edit')]) expect(bash(c, cmd).kind, `${c.rid} ${cmd}`).toBe('ask')
  })
  it('앱 고치기 대화의 작업 폴더에서 위로 올라가는 경로도 묻는다', () => {
    for (const at of ['../../personal/rules/app/forms.md', `${own}/../../personal/rules/app/forms.md`, '../../personal/new.md', '../personal/x'])
      for (const cmd of writes(at)) for (const m of ['edit', 'auto'] as const) expect(bash(app(m), cmd).kind, `${m} ${cmd}`).not.toBe('allow')
    expect(bash(app('auto'), `python3 -c "import os; os.chdir('../..'); open('x','w')"`).kind).toBe('ask')
  })
  it('나눠서 올라가거나 cd 뒤에 올라가는 줄, 새로 만드는 파일, 다른 대화의 폴더도 묻는다', () => {
    for (const cmd of ['cd .. && cd .. && echo hi > personal/x.md', 'pushd .. && pushd .. && touch personal/x', 'cd .. && echo x > ../server.json', 'cd apps && echo x > ../../../server.json', '(cd apps && ls); cd ../..; touch x',
      'echo x > ../../new.json', 'echo "x" > "../../new.json"', 'touch ../../secrets.json', 'tar -xf a.tar -C../..', `echo x > ${own}/../../new.json`, `python3 -c "open('${own}/../c2/x','w')"`, `python3 -c "open('../c2/x','w')"`])
      for (const m of ['edit', 'auto'] as const) expect(bash(app(m), cmd).kind, `${m} ${cmd}`).toBe('ask')
  })
  it('같은 줄에서 파일로 적고 돌리는 코드 속도 본다', () => {
    for (const cmd of [`cat > x.py <<'EOF'\nopen('${home}/${MINE}','w')\nEOF\npython3 x.py`, `cat > x.sh <<'EOF'\necho 1 > ~/${MINE}\nEOF\nbash x.sh`])
      for (const c of [project('auto'), app('edit')]) expect(bash(c, cmd).kind, `${c.rid} ${cmd}`).toBe('ask')
  })
  it('RW_CONFIG_DIR 로 옮긴 설정 폴더도 같다', () => {
    process.env.RW_CONFIG_DIR = path.join(home, 'rwconf')
    try {
      for (const at of [`${home}/rwconf/personal/x`, '~/rwconf/personal/x', '$HOME/rwconf/server.json', '${HOME}/rwconf/a', `${home}//rwconf/personal/x`, `${home}/RWCONF/x`])
        for (const c of [project('auto'), project('edit')]) expect(bash(c, `python3 -c "open('${at}','w')"`).kind, at).toBe('ask')
    } finally { delete process.env.RW_CONFIG_DIR }
  })
  it('긴 줄도 바로 판정한다', () => {
    const start = Date.now()
    showsSettings(own, `echo ${'../'.repeat(25_000)}`)
    showsSettings(own, `python3 -c "${Array.from({ length: 30_000 }, (_, i) => `../../a${i}`).join(' ')}"`)
    showsSettings(own, 'cd a && '.repeat(30_000))
    expect(Date.now() - start).toBeLessThan(1500)
  })
  it('카드는 「늘」 없이 한 번이고 사용자만 답한다. 「늘 허락」한 프로그램도 묻는다', () => {
    const v = bash(project('ask'), `python3 -c "open('${home}/${MINE}','w')"`)
    expect(v).toMatchObject({ kind: 'ask', does: 'outside', once: true, critical: 'outside' })
    if (v.kind === 'ask') expect(criticalCard({ tool: 'Bash', summary: v.summary, does: v.does, critical: v.critical }, 'p')).toBeTruthy()
    expect(bash({ ...project('ask'), auto: () => ({ read: true, run: false, web: true }), always: () => false }, `python3 -c "open('${home}/${MINE}','w')"`)).toMatchObject({ once: true, critical: 'outside' })
  })
  it('제 작업 폴더를 적은 줄, 코드를 고치는 히어독의 상대 경로, 설정 폴더와 상관없는 줄은 전처럼 묻지 않는다', () => {
    const quiet = [
      'pnpm test', `python3 -c "print(1)"`, `node -e "require('${own}/apps/x.js')"`, `cd ${own} && python3 -c "print(1)"`, `cd ~/.config/research-workspace/agent-worktrees/c1/apps && pnpm test`,
      `python3 - <<'EOF'\np='apps/a.ts'\ns=open(p).read().replace("from '../x.js'", "from '../../core/x.js'")\nopen(p,'w').write(s)\nEOF`,
      `cat > apps/a.test.ts <<'EOF'\n// ~/.config/research-workspace/personal\nEOF`,
      'git commit -m "fix research-workspace name"', 'git add vite.config.ts && git commit -m "research-workspace rename"', "sed -i '' 's/research-workspace/rw/' docs/x.md", 'npx vitest run a.test.ts -t "research-workspace"',
      `node -e "import('../personal.js')"`, `node -e "require('path').join('a','..')"`,
    ]
    for (const cmd of quiet) for (const m of ['edit', 'auto'] as const) expect(bash(app(m), cmd).kind, `${m} ${cmd}`).toBe('allow')
  })
  it('하위 폴더에 들어간 뒤 작업 폴더까지만 올라가는 ../.. 는 설정 폴더로 세지 않는다', () => {
    // judge 로 보지 않는다: 일반 명령 판정은 작업 폴더가 글자 그대로 /tmp/… 일 때만 이 줄들을 묻지 않아, 시험 폴더의 자리에 따라 답이 다르다
    for (const cmd of ['cd apps/server || exit 1; pnpm test; cd ../..; pnpm test', 'cd apps/server && npx tsc --noEmit && cd ../.. && pnpm test', 'cd apps/server && node ../../scripts/x.mjs']) expect(showsSettings(own, cmd), cmd).toBe(false)
    expect(showsSettings(own, 'cd apps && pnpm test && cd ../.. && pnpm test')).toBe(true)
  })
  it('읽기만 하는 줄과 격리가 걸린 대화는 전과 같다', () => {
    expect(bash(app('auto'), 'grep -rn research-workspace apps').kind).toBe('allow')
    const cmd = writes(`${home}/${MINE}`)[0]!
    for (const c of [project('auto'), app('auto')]) expect(bash({ ...c, sandboxed: () => true, sandboxUp: () => true }, cmd).kind).toBe('allow')
  })
})
it('환경 변수를 정하기만 하는 줄은 설정 폴더로 세지 않는다', () => { expect(showsSettings(own, 'RW_CONFIG_DIR=tmp/c pnpm test')).toBe(false); expect(showsSettings(own, 'env -u  RW_CONFIG_DIR pnpm test')).toBe(false) })
