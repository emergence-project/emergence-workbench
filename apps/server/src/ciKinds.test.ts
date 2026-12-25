import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { ciCovers, THIS_APP } from './appWorktree'

// ci.yml의 changes 작업이 적는 글을 가짜 gh로 그대로 돌려, 어떤 PR이 check · shots를 도는지 본다 (명세 133 C45)
const root = path.resolve(__dirname, '../../..')
const yml = parse(fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8'))
const script: string = yml.jobs.changes.steps.find((s: { id?: string }) => s.id === 'kind').run
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cikinds-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
fs.writeFileSync(path.join(tmp, 'gh'), '#!/bin/bash\ncase "$*" in */files*) printf \'%s\\n\' "$FILES" ;; *) echo "$COUNT" ;; esac\n', { mode: 0o755 })

function kinds(files: string[], o: { event?: string; count?: number } = {}) {
  const out = path.join(tmp, 'out')
  fs.writeFileSync(out, '')
  // GitHub의 기본 셸과 같이 -e로 돌린다
  execFileSync('bash', ['-e', '-c', script], { env: { PATH: `${tmp}:${process.env.PATH}`, GITHUB_OUTPUT: out, GITHUB_EVENT_NAME: o.event ?? 'pull_request', REPO: 'o/r', PR: '1', FILES: files.join('\n'), COUNT: String(o.count ?? files.length) } })
  return Object.fromEntries(fs.readFileSync(out, 'utf8').trim().split('\n').map((l) => l.split('=')))
}

describe('CI가 도는 PR (ci.yml changes)', () => {
  it('명세 · 목표 · 할 일 · 양식 · 사용 안내만 고친 PR은 check만 돌고 shots는 건너뛴다', () => {
    for (const f of ['.agents/specs/133-dev-docs-screen.md', '.agents/specs/archive/1-a.md', '.agents/goals/a.md', '.agents/todo.md', '.agents/forms/answer.md', 'docs/guides/install-mac.md', 'docs/guides/mac-setup.ko.md', 'docs/agent-mcp.md', 'docs/install-windows.ko.md']) {
      expect(kinds([f, 'README.md']), f).toEqual({ code: 'false', check: 'true' })
      expect(ciCovers(f, THIS_APP.ciPaths!), f).toBe(true)
    }
  })
  it('다른 글만 고친 PR은 전처럼 둘 다 건너뛴다', () => {
    for (const f of ['README.md', 'docs/note-proofread.md', '.agents/notes/a.md', '.agents/x/todo.md']) {
      expect(kinds([f]), f).toEqual({ code: 'false', check: 'false' })
      expect(ciCovers(f, THIS_APP.ciPaths!), f).toBe(false)
    }
  })
  it('에이전트가 받는 지침만 고친 PR은 둘 다 돌고, app_checks도 CI가 도는 PR로 본다 (명세 133 PR 6a)', () => {
    for (const f of ['AGENTS.md', 'CLAUDE.md', '.agents/README.md', '.agents/rules/working.md', '.agents/skills/rw-pr/SKILL.md', '.claude/skills/a/SKILL.md', 'docs/rules/registry.json', 'docs/ports/app-fix.md', 'docs/names.yaml', 'docs/guides/agent-mcp.md', 'docs/guides/agent-mcp.ko.md', 'docs/repo-format.md']) {
      expect(kinds([f]), f).toEqual({ code: 'true', check: 'true' })
      expect(ciCovers(f, THIS_APP.ciPaths!), f).toBe(true)
    }
  })
  it('코드나 화면의 글을 고친 PR, 파일이 3000개를 넘는 PR, 손으로 띄운 검사는 둘 다 돈다', () => {
    const both = { code: 'true', check: 'true' }
    expect(kinds(['apps/web/src/App.tsx', '.agents/specs/a.md'])).toEqual(both)
    expect(kinds(['docs/about/project/edits.md'])).toEqual(both)
    expect(kinds(['README.md'], { count: 3000 })).toEqual(both)
    expect(kinds([], { event: 'workflow_dispatch' })).toEqual(both)
  })
  it('파일 목록을 받지 못하면 실패한다 (결과가 비어 check · shots가 돈다)', () => {
    expect(() => kinds([])).toThrow()
    expect(yml.jobs.check.if).toBe("${{ !cancelled() && needs.changes.outputs.check != 'false' }}")
    expect(yml.jobs.shots.if).toBe("${{ !cancelled() && needs.changes.outputs.code != 'false' }}")
    expect(yml.jobs.changes.outputs).toEqual({ code: '${{ steps.kind.outputs.code }}', check: '${{ steps.kind.outputs.check }}' })
  })
})
