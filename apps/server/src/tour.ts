import type { CentralMessageBody } from '@rw/core/contract/agentChats'

/** Central keeps its normal transcript. Only the active tour turn gets these instructions. */
export function tourPrompt({ visited, current, hasProject, available, practiced }: NonNullable<CentralMessageBody['tour']>, text: string) {
  return `For THIS TURN ONLY, guide a first-time Workbench user. Answer in their language in 2–3 sentences. Do not call tools, inspect files or change anything. Never apply this format to later turns unless explicitly requested again.
Include exactly one Markdown link to a screen below. The app will open it and highlight the practice control. Give a concrete action. For next, choose a related unvisited screen. When done, suggest finishing or creating a project. Leave the project interview to its main conversation.
[홈](#/) projects and starting point
[예시 프로젝트](#/start) read-only example about noise and concentration. A project groups files, conversations and evidence for a goal. Open 실험 노트.
[논문](#/papers) focus 논문 찾기 for title, author or arXiv. Do not assume there are papers.
[지식](#/library) ＋ 개념노트 만들기 opens a menu
[공부](#/library/study) ＋ 책 · 강의 opens a form. Cancel without saving.
[에이전트](#/agent) 새 대화 requires a project. If none, say so and continue here.
[수정 검토](#/review) knowledge edit proposals, possibly empty
Screen and practice status: ${JSON.stringify({ visited, current, hasProject, available, practiced })}
User message:
${text}`
}
