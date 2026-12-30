// 에이전트 규칙 모음: 연구 공통 규칙, 연구 저장소의 AGENTS.md · CLAUDE.md, 라이브러리 README의 개념노트 절
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { commonRules, conceptRules, projectRules } from './agentRules.js'
import { withLock } from './guideFiles.js'

let tmp: string
const dir = () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rules-')))
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); vi.unstubAllEnvs() })

describe('에이전트 규칙 모음', () => {
  it('연구 공통 규칙은 설정 폴더의 개인 저장소 사본 personal/rules/research.md에서, RW_COMMON_RULES가 있으면 그 파일에서 읽는다', () => {
    vi.stubEnv('RW_COMMON_RULES', '')
    const d = dir()
    expect(commonRules(d)).toBeNull()
    expect(commonRules(undefined)).toBeNull()
    fs.mkdirSync(path.join(d, 'personal/rules'), { recursive: true })
    fs.writeFileSync(path.join(d, 'personal/rules/research.md'), '  \n')
    expect(commonRules(d)).toBeNull()
    fs.writeFileSync(path.join(d, 'personal/rules/research.md'), '# 연구 공통 규칙\n\n1. 지어내지 않는다.\n')
    expect(commonRules(d)).toEqual({ file: path.join(d, 'personal/rules/research.md'), text: '# 연구 공통 규칙\n\n1. 지어내지 않는다.\n' })
    fs.writeFileSync(path.join(d, 'other.md'), '# 다른 사본\n')
    vi.stubEnv('RW_COMMON_RULES', path.join(d, 'other.md'))
    expect(commonRules(d)?.text).toBe('# 다른 사본\n')
  })

  it('AGENTS.md를 주고, @AGENTS.md만 가리키는 CLAUDE.md는 뺀다', () => {
    const d = dir()
    fs.writeFileSync(path.join(d, 'AGENTS.md'), '# AGENTS.md\n\n- Read STATUS.md first.\n')
    fs.writeFileSync(path.join(d, 'CLAUDE.md'), '@AGENTS.md\n')
    expect(projectRules(d)).toEqual([{ file: 'AGENTS.md', text: '# AGENTS.md\n\n- Read STATUS.md first.\n' }])
    fs.writeFileSync(path.join(d, 'CLAUDE.md'), '# CLAUDE.md\n\nPropose first.\n')
    expect(projectRules(d).map((r) => r.file)).toEqual(['AGENTS.md', 'CLAUDE.md'])
  })

  it('잠근 파일은 머리말을 떼고 준다: 잠근 CLAUDE.md(@AGENTS.md 한 줄)는 규칙에 따로 나오지 않는다', () => {
    const d = dir()
    const agents = '# AGENTS.md\n\n- Read STATUS.md first.\n'
    // 규칙 화면의 잠금이 쓰는 글 그대로 (guideFiles.ts withLock)
    fs.writeFileSync(path.join(d, 'AGENTS.md'), withLock(agents, true))
    fs.writeFileSync(path.join(d, 'CLAUDE.md'), withLock('@AGENTS.md\n', true))
    expect(fs.readFileSync(path.join(d, 'CLAUDE.md'), 'utf8')).toBe('---\nlocked: true\n---\n@AGENTS.md\n')
    expect(projectRules(d)).toEqual([{ file: 'AGENTS.md', text: agents }])
    // 머리말만 있고 본문이 빈 파일도 뺀다
    fs.writeFileSync(path.join(d, 'CLAUDE.md'), '---\nlocked: true\n---\n')
    expect(projectRules(d).map((r) => r.file)).toEqual(['AGENTS.md'])
  })

  it('규칙 파일이 없으면 빈 목록, 아주 길면 자른다', () => {
    const d = dir()
    expect(projectRules(d)).toEqual([])
    fs.writeFileSync(path.join(d, 'AGENTS.md'), 'x'.repeat(70 * 1024))
    const [r] = projectRules(d)
    expect(r!.truncated).toBe(true)
    expect(r!.text.length).toBe(64 * 1024)
  })

  it('README의 개념노트 절만, 절이나 README가 없으면 앱 틀의 기본 규칙, 라이브러리가 없으면 null (명세 55)', () => {
    const d = dir()
    expect(conceptRules(undefined)).toBeNull()
    // README가 없으면 앱에 실린 틀(templates/shared-library/README.md)의 concepts/ 절
    const none = conceptRules(d)!
    expect(none.text).toMatch(/^\(라이브러리 README\.md가 없어 앱의 기본 규칙을 줍니다\)\n\n## concepts\//)
    expect(none.text).toContain('정의는 한 곳에만')
    expect(none.text).toContain('출처를 적습니다')
    expect(none.text).not.toContain('## Definition')
    expect(none.text).not.toContain('preamble')
    // 노트의 구조와 성격에 따라 더할 절을 절차로 준다 (12/30 사용자, 명세 171)
    for (const w of ['**요약**', '**Definition**', '**Examples**', '**Applications**', '**Properties**', '**Derivation**', '**Steps**', '**Measurement**']) expect(none.text).toContain(w)
    fs.writeFileSync(path.join(d, 'README.md'), '# lib\n\n## concepts/ — notes\n\nRule.\n')
    expect(conceptRules(d)).toEqual({ file: 'README.md', text: '## concepts/ — notes\n\nRule.' })
    fs.writeFileSync(path.join(d, 'README.md'), '# lib\n\nNo sections.\n')
    expect(conceptRules(d)!.text).toMatch(/^\(라이브러리 README\.md에 `## concepts\/` 절이 없어 앱의 기본 규칙을 줍니다\)/)
    expect(conceptRules(d)!.text).not.toContain('No sections.')
    // 틀에도 절이 없으면 null
    const empty = dir()
    expect(conceptRules(d, empty)).toBeNull()
  })

  it('배운 것을 둘 세 자리의 기준은 앱 틀과 소개에서 같은 글이다 (명세 165 C1)', () => {
    const read = (f: string) => fs.readFileSync(path.join(import.meta.dirname, '../../..', f), 'utf8')
    const about = read('docs/about/knowledge/organizing-rules.md')
    const [ko, en] = [about.split('<!-- en -->')[0]!, about.split('<!-- en -->')[1]!]
    const places = (text: string) => text.split('\n').filter((l) => /^ {2}[123]\. \*\*/.test(l))
    expect(places(ko)).toHaveLength(3)
    expect(places(read('templates/shared-library/README.md'))).toEqual(places(ko))
    expect(places(en).map((l) => /\*\*(.+?)\*\*/.exec(l)![1])).toEqual(['General knowledge', 'Shared project knowledge', 'The project'])
  })
})
