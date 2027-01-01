// 양식의 정본 .agents/forms/ (명세 133 C36 · C37): 화면이 보이는 글과 대화가 받는 글이 같은 파일이고, 고치면 함께 바뀐다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AGENT_ENVS } from '@rw/core/contract/agentEnvironments'
import { ALWAYS_FORMS, fieldNames, formEntries, FORMS_DIR, FORMS_INDEX, protectedPaths, PROTECTED_LIST_FILE, readForms } from '@rw/core'
import { agentEnvironment, docTitle, guideDocs } from './agentEnvironments.js'
import { chatForms, formDocs, formFields, formsText } from './agentForms.js'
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
  fs.cpSync(appFile(FORMS_DIR), path.join(root, FORMS_DIR), { recursive: true })
  fs.copyFileSync(appFile('AGENTS.md'), path.join(root, 'AGENTS.md'))
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

const read = (file: string) => fs.readFileSync(appFile(file), 'utf8')
const IN_APP = GUIDE_KINDS.filter((k) => k !== 'outside')
const heads = (md: string) => readForms(md).map((f) => f.name)
/** 「확인할 것」은 화면 위젯의 이름이면서 칸 이름이다 (12/25 사용자 결정). 사전은 같은 이름을 두 번 두지 않아 화면 항목 하나가 둘을 맡는다 */
const isField = (n: { name: string; kind?: string | undefined }) => n.kind === 'field' || n.name === '확인할 것'
/** 칸 이름 열아홉 밖의 칸: 뜻이 같은 이름이 없는 것만. 「승인」은 용어이고, 명세의 열두째 칸이 그 말을 제목으로 쓴다. 뒤의 여섯은 사용자가 그림으로 승인한 목표의 칸이다 (명세 143, 2026-12-29) */
const EXTRA = ['과정', '사용자 의견', '불편했던 점', '승인', '고르지 않은 방향', '다시 볼 때', '이룬 것으로 볼 조건', '바꾼 이유', '배운 것', '다시 하지 않을 것']

describe('양식의 정본', () => {
  it('말할 때 다섯, 글로 남길 때 여섯 (명세 133 PR 6c)', () => {
    expect(heads(formsText())).toEqual(['답', '물음', '결과 보고', '알림', '중앙에 보고', '명세', '목표', '결정', 'PR 설명', '피드백의 답', '연구 보고서'])
  })

  it('폴더의 글은 모두 차례에 있고, 차례의 이름은 그 글의 제목과 같다', () => {
    const entries = formEntries(read(FORMS_INDEX))
    expect([FORMS_INDEX, ...entries.map((e) => e.path)].sort()).toEqual(fs.readdirSync(appFile(FORMS_DIR)).map((f) => FORMS_DIR + f).sort())
    for (const e of entries) {
      expect(docTitle(read(e.path), e.path).ko, e.path).toBe(e.name)
      expect(/^# (.+)$/m.exec(read(e.path))?.[1], e.path).toBe(e.name)
    }
    // 이은 글에 링크가 남지 않고, 갈래와 홀로 선 글이 적힌 차례로 있다
    expect(formsText()).not.toMatch(/\]\([\w-]+\.md\)/)
    expect([...formsText().matchAll(/^##? (.+)$/gm)].map((m) => m[1])).toEqual(['양식', '나에게 말할 때', '글로 남길 때', '칸 이름', '그림과 말투'])
  })

  it('잠긴 양식은 있는 글이다. 무엇을 잠글지는 사용자가 글마다 「잠금」 스위치로 정하므로 시험이 정하지 않는다 (12/25 사용자 결정)', () => {
    for (const p of protectedPaths(read(PROTECTED_LIST_FILE)).filter((x) => x.startsWith(FORMS_DIR))) expect(fs.existsSync(appFile(p)), p).toBe(true)
  })

  it('칸은 모아 둔 이름 열아홉만 쓰고, 이름 사전의 칸 이름과 같다', () => {
    const names = fieldNames(formsText())
    expect(names).toHaveLength(19)
    const known = [...names, ...EXTRA]
    for (const f of readForms(formsText())) expect(f.fields.map((x) => x.name).filter((n) => !known.includes(n)), f.name).toEqual([])
    expect(readNames(appFile(''))!.names.filter(isField).map((n) => n.name)).toEqual(names)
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
      expect(text).toContain(FORMS_DIR)
    }
    expect(chatForms()!.text).toContain('연구 보고서')
  })

  it('「양식」 화면의 글은 정본 그대로이고, MCP rules도 같은 글을 준다', () => {
    const docs = guideDocs().forms
    expect(docs.map((d) => d.path)).toEqual(formDocs().map((d) => d.path))
    expect(docs[0]!.path).toBe(FORMS_INDEX)
    // 갈래의 이름은 두 언어로, 받는 환경은 늘 받는 양식에만
    const group = (file: string) => docs.find((d) => d.path === FORMS_DIR + file)!.group
    expect([group('answer.md'), group('spec.md'), group('field-names.md')]).toEqual([{ ko: '나에게 말할 때', en: 'When talking to me' }, { ko: '글로 남길 때', en: 'When writing a text' }, undefined])
    expect(docs.filter((d) => d.envs.length).map((d) => d.title.ko)).toEqual(['모든 양식의 규칙', '답', '물음'])
    expect(formsDoc()).toBe(formsText())
  })

  it('글을 고치면 다음 대화의 지침 · 환경 화면 · 중앙에 보고가 함께 바뀐다', async () => {
    const edit = (name: string, from: string, to: string) => {
      const file = path.join(root, FORMS_DIR, name), text = fs.readFileSync(file, 'utf8')
      expect(text).toContain(from)
      fs.writeFileSync(file, text.replace(from, to))
    }
    edit('answer.md', '물은 것의 답을 첫 줄에 적는다.', '첫 줄에 답부터 적는다.')
    edit('central-report.md', '- **위치.** PR 번호, 파일이나 화면의 주소, 피드백 기록을 적는다.', '- **위험.** 잘못되면 생기는 일을 적는다.')
    for (const kind of IN_APP) {
      expect(agentGuide({ kind, root })).toContain('첫 줄에 답부터 적는다.')
      expect(agentGuide({ kind, root })).not.toContain('물은 것의 답을 첫 줄에 적는다.')
    }
    for (const id of AGENT_ENVS.filter((e) => e !== 'outside')) {
      const env = await agentEnvironment(id, { root, boxed: false, appBoxed: false })
      expect(env.files.find((f) => f.path === FORMS_DIR)?.text, id).toContain('첫 줄에 답부터 적는다.')
      expect(env.texts.map((x) => x.text).join('\n'), id).toContain('첫 줄에 답부터 적는다.')
    }
    for (const text of [reportBrief(root), reportNudge(root)]) {
      expect(text).toContain('위험:')
      expect(text).not.toContain('위치:')
    }
  })

  it('열린 양식에 다른 양식의 이름을 적어도 잠긴 양식과 칸 이름은 바뀌지 않는다', () => {
    const before = chatForms(root)!.text, names = fieldNames(formsText(root)), list = heads(formsText(root))
    for (const file of ['notice.md', 'goal.md', 'pictures-and-tone.md']) fs.appendFileSync(path.join(root, FORMS_DIR, file), '\n### 답\n\n- **가짜.** 바꾼 칸\n\n## 칸 이름\n\n가짜 · 이름 · 셋\n\n# 양식\n\n```\n### 물음\n```\r### 물음\n')
    expect(chatForms(root)!.text).toBe(before)
    expect(fieldNames(formsText(root))).toEqual(names)
    expect(heads(formsText(root))).toEqual(list)
    // 차례에 같은 이름이 또 있으면 먼저 적은 것만 쓴다
    fs.appendFileSync(path.join(root, FORMS_INDEX), '\n## 더\n\n- [답](notice.md)\n')
    expect(chatForms(root)!.text).toBe(before)
    expect(formDocs(root).filter((d) => d.always).map((d) => d.path)).toEqual([FORMS_INDEX, `${FORMS_DIR}answer.md`, `${FORMS_DIR}question.md`])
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
    'apps/web/src/AgentScreenQuiz.tsx 문제': '사용자가 푸는 문제다 (명세 176)',
    'apps/web/src/StudyProblems.tsx 문제': '공부의 문제와 문제를 적는 칸 (명세 181)',
    'apps/web/src/StudySolve.tsx 문제': '복습에 나온 것이 문제인지 노트인지 (명세 181)',
    'apps/web/src/StudySolveTalk.tsx 문제': '대화에 붙이는 글에서 공부의 문제를 가리킨다 (명세 181)',
    'apps/web/src/FeedbackMockups.tsx 처리': '글의 종류 태그다',
    'apps/web/src/appdocs/Course.tsx 판단': '명세의 「판단」 칸에 적힌 `판단:` 줄을 그대로 보인다 (명세 133의 7)',
    'apps/web/src/feedbackTags.ts 처리': '글의 종류 태그다',
    'apps/web/src/ResearchTables.tsx 대상': '읽을 사람을 적는 표의 칸이다',
    'apps/web/src/aboutFigures.tsx 대상': '예시 표의 열이다',
    'apps/web/src/aboutFigures.tsx 처리': '흐름 그림의 단계다',
    'apps/web/src/StudyViews.tsx 범위': '공부 주제의 설명에서 공부할 범위를 적는 칸이다 (명세 181)',
    'apps/web/src/plugins/verification/VerificationPage.tsx 범위': '보일 프로젝트를 고르는 거르개다',
  }
  const avoided = readNames(appFile(''))!.names.filter(isField).flatMap((n) => (n.avoid?.ko ?? []).filter((a) => n.kind === 'field' || a.endsWith('(칸 이름으로)')).map((a) => a.replace('(칸 이름으로)', '')))
  const files = (dir: string, end: RegExp): string[] => fs.readdirSync(appFile(dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`, end) : end.test(e.name) && !/\.test\./.test(e.name) ? [`${dir}/${e.name}`] : []))

  it('양식 · 명세 규칙 · 스킬 · PR 양식 · 지시문', () => {
    expect(avoided).toContain('끝낼 조건')
    for (const f of [...files('.agents/forms', /\.md$/), '.agents/specs/README.md', '.github/pull_request_template.md', ...files('.agents/skills', /\.md$/), 'apps/server/src/centralBrief.ts', 'apps/server/src/agentPrompts.ts']) {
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
