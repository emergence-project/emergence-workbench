// 양식의 정본 .agents/forms.md (명세 133 C36 · C37): 화면이 보이는 글과 대화가 받는 글이 같은 파일이고, 고치면 함께 바뀐다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AGENT_ENVS } from '@rw/core/contract/agentEnvironments'
import { ALWAYS_FORMS, fieldNames, FORMS_FILE, readForms, stripFrontMatter } from '@rw/core'
import { agentEnvironment, guideDocs } from './agentEnvironments.js'
import { chatForms, formFields, formsText } from './agentForms.js'
import { agentGuide, GUIDE_KINDS } from './agentGuide.js'
import { appFile } from './agentPaths.js'
import { reportBrief, reportNudge } from './agentPrompts.js'
import { formsDoc } from './mcpRuleDocs.js'
import { summaryLines } from './aboutChecks.js'
import { readNames } from './names.js'

let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-forms-'))
  fs.cpSync(appFile('.agents/rules'), path.join(root, '.agents/rules'), { recursive: true })
  for (const f of ['AGENTS.md', FORMS_FILE]) fs.copyFileSync(appFile(f), path.join(root, f))
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

const read = (file: string) => fs.readFileSync(appFile(file), 'utf8')
const IN_APP = GUIDE_KINDS.filter((k) => k !== 'outside')
const heads = (md: string) => readForms(md).map((f) => f.name)
/** 칸 이름 열여섯 밖의 칸: 뜻이 같은 이름이 없는 것만 */
const EXTRA = ['과정', '사용자 의견', '불편했던 점']

describe('양식의 정본', () => {
  it('말할 때 다섯, 글로 남길 때 여섯 (명세 133 PR 6c)', () => {
    expect(heads(formsText())).toEqual(['답', '물음', '결과 보고', '알림', '중앙에 보고', '명세', '목표', '결정', 'PR 설명', '피드백의 답', '연구 보고서'])
  })

  it('칸은 모아 둔 이름 열여섯만 쓰고, 이름 사전의 칸 이름과 같다', () => {
    const names = fieldNames(formsText())
    expect(names).toHaveLength(16)
    const known = [...names, ...EXTRA]
    for (const f of readForms(formsText())) expect(f.fields.map((x) => x.name).filter((n) => !known.includes(n)), f.name).toEqual([])
    expect(readNames(appFile(''))!.names.filter((n) => n.kind === 'field').map((n) => n.name)).toEqual(names)
  })

  it('GitHub PR 양식의 칸은 「PR 설명」의 칸과 같다', () => {
    const heads = [...read('.github/pull_request_template.md').split('\n## ')[0]!.matchAll(/^([^\s:<][^:\n]*):[ \t]*$/gm)].map((m) => m[1])
    expect(heads).toEqual(formFields('PR 설명').map((f) => f.name))
    // 업데이트 이력은 이 양식의 이유 · 변경을 읽는다
    expect(summaryLines('이유: 가\n\n변경: 나\n\n검증: 다')).toEqual(['전', '가', '후', '나'])
  })
})

describe('화면과 대화가 같은 글을 받는다 (명세 133 C36)', () => {
  it('앱 안의 모든 대화가 답과 물음의 칸을 받고, 나머지 양식은 이름과 읽는 길만 받는다', () => {
    const forms = readForms(formsText())
    for (const kind of IN_APP) for (const agent of ['claude', 'codex'] as const) {
      const text = agentGuide({ kind, agent })
      for (const f of forms.filter((x) => (ALWAYS_FORMS as readonly string[]).includes(x.name))) expect(text, `${kind} ${agent} ${f.name}`).toContain(f.text)
      expect(text).not.toContain(forms.find((f) => f.name === '연구 보고서')!.text)
      expect(text).toContain(FORMS_FILE)
    }
    expect(chatForms()!.text).toContain('연구 보고서')
  })

  it('「양식」 화면의 글은 정본 그대로이고, MCP rules도 같은 글을 준다', () => {
    expect(JSON.stringify(guideDocs())).toContain(FORMS_FILE)
    expect(guideDocs().forms).toMatchObject({ path: FORMS_FILE })
    expect(formsDoc()).toBe(stripFrontMatter(read(FORMS_FILE)))
  })

  it('글을 고치면 다음 대화의 지침 · 환경 화면 · 중앙에 보고가 함께 바뀐다', async () => {
    const file = path.join(root, FORMS_FILE)
    const edited = fs.readFileSync(file, 'utf8').replace('물은 것의 답을 첫 줄에 적는다.', '첫 줄에 답부터 적는다.').replace('- **위치.** PR 번호, 파일이나 화면의 주소, 피드백 기록을 적는다.', '- **위험.** 잘못되면 생기는 일을 적는다.')
    fs.writeFileSync(file, edited)
    for (const kind of IN_APP) {
      expect(agentGuide({ kind, root })).toContain('첫 줄에 답부터 적는다.')
      expect(agentGuide({ kind, root })).not.toContain('물은 것의 답을 첫 줄에 적는다.')
    }
    for (const id of AGENT_ENVS.filter((e) => e !== 'outside')) {
      const env = await agentEnvironment(id, { root, boxed: false, appBoxed: false })
      expect(env.files.find((f) => f.path === FORMS_FILE)?.text, id).toContain('첫 줄에 답부터 적는다.')
      expect(env.texts.map((x) => x.text).join('\n'), id).toContain('첫 줄에 답부터 적는다.')
    }
    for (const text of [reportBrief(root), reportNudge(root)]) {
      expect(text).toContain('위험:')
      expect(text).not.toContain('위치:')
    }
  })

  it('양식을 읽지 못해도 중앙에 보고는 기본 칸 하나를 준다', () => {
    const empty = path.join(root, 'empty')
    expect(formFields('중앙에 보고', empty)).toEqual([])
    expect(reportBrief(empty)).toContain('"- 결론:" ')
    expect(reportNudge(empty)).toMatch(/## 보고\n- 결론: …$/)
  })
})

describe('피할 칸 이름을 쓰지 않는다 (명세 133 C37)', () => {
  const NOT_FIELDS: Record<string, string> = {
    'apps/web/src/MarkdownNote.tsx 남은 문제': '노트에 넣는 글의 제목이다 (연구의 남은 문제)',
    'apps/server/src/agentPolicy.ts 까닭': '고위험 파일이라 6c에서 고치지 않았다 (명령이 묻는 까닭)',
    'apps/server/src/agentSample.ts 범위': '예제 질문 카드의 제목이다 (계산할 차수의 범위)',
    'apps/web/src/AgentReview.tsx 볼 것': '검토 에이전트가 적는 줄의 등급이다 (고칠 것 · 볼 것)',
    'apps/web/src/FeedbackMockups.tsx 처리': '글의 종류 태그다',
    'apps/web/src/feedbackTags.ts 처리': '글의 종류 태그다',
    'apps/web/src/ResearchTables.tsx 대상': '읽을 사람을 적는 표의 칸이다',
    'apps/web/src/aboutFigures.tsx 대상': '예시 표의 열이다',
    'apps/web/src/aboutFigures.tsx 처리': '흐름 그림의 단계다',
    'apps/web/src/plugins/verification/VerificationPage.tsx 범위': '보일 프로젝트를 고르는 거르개다',
  }
  const avoided = readNames(appFile(''))!.names.filter((n) => n.kind === 'field').flatMap((n) => (n.avoid?.ko ?? []).map((a) => a.replace('(칸 이름으로)', '')))
  const files = (dir: string, end: RegExp): string[] => fs.readdirSync(appFile(dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`, end) : end.test(e.name) && !/\.test\./.test(e.name) ? [`${dir}/${e.name}`] : []))

  it('양식 · 명세 규칙 · 스킬 · PR 양식 · 지시문', () => {
    expect(avoided).toContain('끝낼 조건')
    for (const f of [FORMS_FILE, '.agents/specs/README.md', '.github/pull_request_template.md', ...files('.agents/skills', /\.md$/), 'apps/server/src/centralBrief.ts', 'apps/server/src/agentPrompts.ts']) {
      const text = read(f)
      expect(avoided.filter((a) => text.includes(`**${a}.**`) || text.includes(`"- ${a}:"`) || new RegExp(`^(#+ ${a}|(- )?${a}:.*)$`, 'm').test(text)), f).toEqual([])
    }
    const said = [reportBrief(), reportNudge(), ...IN_APP.map((kind) => agentGuide({ kind }))].join('\n')
    expect(avoided.filter((a) => said.includes(`- ${a}:`) || said.includes(`**${a}.**`))).toEqual([])
  })

  it('화면의 이름표', () => {
    const hits = [...files('apps/web/src', /\.tsx?$/), ...files('apps/server/src', /\.ts$/)].flatMap((f) => {
      const text = read(f)
      return avoided.filter((a) => new RegExp(`\\b(t|tr|tl)\\('${a}', *['"]`).test(text)).map((a) => `${f} ${a}`)
    })
    expect(hits.sort()).toEqual(Object.keys(NOT_FIELDS).sort())
  })
})
