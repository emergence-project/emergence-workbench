/**
 * 새 프로젝트를 만들 때 함께 정한 것 (명세 171): 짧은 설명 · 그림 · PDF 서식 · 결과물 형식 · 개념노트는 workbench/research.yaml에,
 * 「에이전트가 지킬 것」은 workbench/rules/project.md에, 유형 · 색 · 새 대화의 시작 값은 이 컴퓨터의 설정에 쓴다.
 * 방금 만든 프로젝트에만 쓴다. 이미 프로젝트가 있던 폴더는 원래 내용 그대로 연다.
 */
import { isConceptId, parseCardFigureRef } from '@rw/core'
import type { FoundProject, RegisterBody } from '@rw/core/contract/register'
import type { ResearchListItem } from '@rw/core/contract/research'
import { cardFigureRef } from './figures.js'
import { createGuide } from './guideFiles.js'
import { t } from './i18n.js'
import { projectSummary, setResearchInfo } from './projectInfo.js'
import type { Registry } from './registry.js'
import { editResearchYaml, researchHash } from './researchYaml.js'
import { WorkbenchError, type Workbench } from './workbench.js'

export type Setup = Pick<RegisterBody, 'summary' | 'color' | 'kindName' | 'image' | 'latexTemplate' | 'outputFormats' | 'rules' | 'concepts' | 'chat'>

/** 폴더를 만들거나 받기 전에 본다: 받지 않을 값이면 아무것도 만들지 않고 까닭을 알린다 */
export function checkSetup(registry: Registry, b: Setup): void {
  if (b.summary !== undefined) projectSummary(b.summary)
  // 새 프로젝트의 그림은 라이브러리의 그림만: 컴퓨터에서 고른 파일은 만든 뒤에 올린다
  if (b.image && !parseCardFigureRef(b.image)) throw new WorkbenchError(400, t('카드 그림은 라이브러리의 그림만 고를 수 있습니다', 'The card image must be a figure of the library'))
  if (b.kindName !== undefined && !registry.kinds().some((k) => k.id === b.kindName)) throw new WorkbenchError(400, t(`없는 유형입니다: ${b.kindName}`, `No such type: ${b.kindName}`))
  if (b.latexTemplate !== undefined && !registry.latexTemplates.some((x) => x.id === b.latexTemplate)) throw new WorkbenchError(400, t(`없는 PDF 서식입니다: ${b.latexTemplate}`, `No such PDF template: ${b.latexTemplate}`))
  const bad = b.concepts?.find((c) => !isConceptId(c))
  if (bad !== undefined) throw new WorkbenchError(400, t(`개념노트 id가 올바르지 않음: ${bad}`, `Invalid concept note id: ${bad}`))
}

/** 「에이전트가 지킬 것」을 규칙 파일의 글로: 제목이 없으면 붙인다. 사용자가 적은 글은 바꾸지 않는다 */
const rulesBody = (text: string): string => (/^#\s+\S/m.test(text) ? text : `# ${t('이 프로젝트에서 지킬 것', 'Rules for this project')}\n\n${text}`).trimEnd() + '\n'

export function applySetup(registry: Registry, item: ResearchListItem, b: Setup): ResearchListItem {
  const wb = registry.get(item.id)
  if (b.image) cardFigureRef(registry, item.id, b.image)
  const info = { ...(b.summary?.trim() && { summary: b.summary }), ...(b.image && { image: b.image }), ...(b.outputFormats && Object.keys(b.outputFormats).length && { outputFormats: b.outputFormats }) }
  if (Object.keys(info).length) setResearchInfo(wb, info, researchHash(wb))
  const { latexTemplate, concepts } = b
  if (latexTemplate || concepts?.length) editResearchYaml(wb, (doc) => {
    if (latexTemplate) doc.set('latex-template', latexTemplate)
    if (concepts?.length) doc.set('concepts', doc.createNode([...new Set(concepts)], { flow: true }))
  })
  if (b.rules?.trim()) createGuide(wb, 'workbench/rules/project.md', rulesBody(b.rules.trim()))
  if (b.chat && Object.keys(b.chat).length) registry.setProfile(item.id, { chat: b.chat })
  return b.color || b.kindName ? registry.setProfile(item.id, { ...(b.color && { color: b.color }), ...(b.kindName && { kindName: b.kindName }) }) : registry.list().find((r) => r.id === item.id) ?? item
}

/** 이미 있는 프로젝트의 원래 내용 (등록 창이 고칠 수 없게 보인다) */
export function foundIn(wb: Workbench): FoundProject {
  const r = wb.readResearch()
  return { title: r.title, question: r.question, ...(r.summary && { summary: r.summary }) }
}
