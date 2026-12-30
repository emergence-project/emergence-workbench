// 아직 아무것도 정하지 않은 프로젝트인가 (명세 171): 주 대화가 인터뷰로 시작할지 기본 점검으로 시작할지 고르는 조건 가운데 파일로 아는 것
import { listGuides } from './guideFiles.js'
import { listNotes } from './noteList.js'
import { listTasks } from './tasks.js'
import type { TutorialSaved } from '@rw/core/contract/tutorial'
import type { Workbench } from './workbench.js'

/** 지침(AGENTS.md · CLAUDE.md · workbench/rules/), 노트, 작업이 모두 없다. 시작하기가 만든 예제 노트는 세지 않는다 */
export function isBareProject(wb: Workbench, tutorial: TutorialSaved = {}): boolean {
  const sample = tutorial.example ? tutorial.note : undefined
  return !listGuides(wb).length && !listTasks(wb).length && !listNotes(wb).some((n) => n.file !== sample)
}
