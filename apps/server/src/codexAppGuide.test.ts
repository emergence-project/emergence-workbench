// 앱 저장소의 Codex가 로컬 개발 지침을 읽지 않게 하는 설정 (12/9 「떼어 두기」, codexCli.ts codexAppGuideConfig)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { codexAppGuideArgs, codexAppGuideConfig } from './codexCli.js'

let tmp: string
beforeEach(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-codex-guide-')) })
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))
const put = (f: string, t = 'x') => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), t) }

describe('codexAppGuideConfig', () => {
  it('앱 저장소면 AGENTS.md를 끄고 로컬 .agents/skills를 하나씩 끈다', () => {
    for (const f of ['app-guide/AGENTS.md', '.agents/rules/working.md', 'packages/core/src/guide.ts', '.agents/skills/rw-pr/SKILL.md', '.agents/skills/rw-feedback/SKILL.md']) put(f)
    const c = codexAppGuideConfig(tmp)
    expect(c?.project_doc_max_bytes).toBe(0)
    expect(c?.skills.config).toEqual(['rw-feedback', 'rw-pr'].map((n) => ({ path: path.join(tmp, '.agents/skills', n, 'SKILL.md'), enabled: false })))
    const args = codexAppGuideArgs(tmp)
    expect(args.slice(0, 2)).toEqual(['-c', 'project_doc_max_bytes=0'])
    expect(args[3]).toBe(`skills.config=[{path=${JSON.stringify(path.join(tmp, '.agents/skills/rw-feedback/SKILL.md'))},enabled=false},{path=${JSON.stringify(path.join(tmp, '.agents/skills/rw-pr/SKILL.md'))},enabled=false}]`)
  })

  it('다른 저장소(연구 저장소)는 그대로 둔다', () => {
    put('AGENTS.md'); put('.agents/skills/mine/SKILL.md')
    expect(codexAppGuideConfig(tmp)).toBeUndefined()
    expect(codexAppGuideArgs(tmp)).toEqual([])
  })
})
