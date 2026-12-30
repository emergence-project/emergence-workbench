// 제안에 보낸 의견을 그 제안을 만든 에이전트 대화로 (12/1 사용자 결정 「다시 제안은 그 제안을 만든 에이전트 대화로 보내게」).
// 그 전(#925)에는 읽기만 하는 한 번짜리 실행이 새 글을 썼다: 제안을 만든 에이전트(예: Codex)와 그 맥락에 닿지 않고 쓴 이가 바뀌었다.
// 이제 의견은 그 대화의 새 지시로 가고(입력란으로 보낸 것과 같은 길: 일하는 중이면 다음 차례에 읽는다), 그 에이전트가 같은 도구(note_edit · concept_edit)로
// 같은 문단을 다시 쓰면 같은 제안(id)이 새 글로 바뀐다 (agentEdits.ts agentWrite). 대화가 없으면 한 번짜리 실행이 그대로 맡는다 (routes/agentEdits.ts)
import type { Chat } from '@rw/core/contract/agentChats'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { LIVE, type AgentChats } from './agentChats.js'
import { noteToolsOff } from './agentNoteTools.js'
import type { Suggestion } from './agentSuggest.js'
import { t } from './i18n.js'
import { howToAnswer } from './noteComments.js'

/** 의견을 받을 대화: 제안에 적힌 대화가 이 컴퓨터에 있고, 보관하지 않았고, 노트를 고칠 수 있을 때만(「읽기만」 대화는 아니다). 아니면 null (한 번짜리 실행으로) */
export function opinionChat(chats: AgentChats | undefined, s: Pick<Suggestion, 'chat'>): { id: string; rid: string } | null {
  if (!s.chat || !chats) return null
  const c = chats.list().find((x) => x.id === s.chat)
  return c && !c.archived && !noteToolsOff(c).notesOff ? { id: c.id, rid: c.rid } : null
}

/**
 * 대화에 보일 글(shown)과 에이전트에게 넘길 글(prompt). 넘기는 글은 도구 안내처럼 영어다.
 * to = 사용자가 고른 대화로 보낼 때 (12/28): 그 제안을 만든 대화가 아닐 수 있고(mine), 이 노트를 고치지 못하는 대화면(edits: false) 답만 한다. 보일 글은 댓글 그대로다 (말풍선 머리가 어디의 댓글인지 말한다)
 */
export function opinionMessage(s: Suggestion, text: string, to?: { mine: boolean; edits: boolean }): { shown: string; prompt: string } {
  const where = s.target.kind === 'concept' ? `concept note ${s.target.id} (concept_read, then concept_edit)` : s.target.kind === 'task' ? `task ${s.target.id} in project ${s.target.rid} (task_read, then task_report)` : `note ${s.target.file} in project ${s.target.rid} (note_read, then note_edit)`
  // 정보 제안은 본문에 없는 글이라 edits로는 다시 쓸 수 없다: info로 그 칸을 다시 보낸다 (12/23)
  const how = isInfo(s.before)
    ? 'read the note again (keep the hash) and call concept_edit with info = only the changed field with its full new list, and a one-line infoReason. The app replaces this same suggestion; the file is still not changed until the user approves. Change only that field.'
    : s.target.kind === 'task' ? 'read the task again and call task_report with that whole section, in which only this paragraph has your revised text (baseHash = v2.reportHash). The app replaces this same suggestion with the new text; the file is still not changed until the user approves.'
    : 'read the note again (keep the hash) and call the edit tool with old = that paragraph exactly as it is in the file and new = your revised text, with a one-line reason. The app replaces this same suggestion with the new text; the file is still not changed until the user approves. Change only this paragraph.'
  const mine = to?.mine ?? true, earlier = to ? (s.talk ?? []).slice(1).slice(-12) : []
  const prompt = [
    mine ? 'The user left a comment on a suggestion you made in this conversation (the app\'s edit review). The paragraph is the user\'s own, so the file is unchanged: your text waits as a suggestion until the user approves it.'
      : 'The user left a comment on a suggestion an agent made (the app\'s edit review). The paragraph is the user\'s own, so the file is unchanged: the text waits as a suggestion until the user approves it.',
    `Suggestion ${s.id} on ${where}, in "${s.title}"${s.section ? ` › ${s.section}` : ''}.`,
    `Paragraph in the file now:\n${s.before}`,
    `${mine ? 'Text you suggested' : 'Suggested text'}:\n${s.after || (mine ? '(none: you suggested deleting the paragraph)' : '(none: the suggestion is to delete the paragraph)')}`,
    ...(s.reason ? [`Reason ${mine ? 'you gave' : 'given'}: ${s.reason}`] : []),
    ...(earlier.length ? [`Earlier comments on it:\n${earlier.map((x) => `- ${x.me ? 'user' : x.by ?? 'agent'}: ${x.text}`).join('\n')}`] : []),
    `The user's comment:\n${text}`,
    to ? howToAnswer(s.id, s.target, to.edits, `${how} If you think the suggestion should stay as it is, say why.`)
      : `Revise the suggestion to reflect the comment: ${how} If you think the suggestion should stay as it is, do not call the tool: say why in one or two lines.`,
  ].join('\n\n')
  if (to) return { shown: text.slice(0, 20000), prompt }
  const at = `${s.title}${s.section ? ` › ${s.section}` : ''}`
  return { shown: t(`제안에 대한 의견 (${at}): ${text}`, `Comment on a suggestion (${at}): ${text}`).slice(0, 20000), prompt }
}

/**
 * 대화로 보낸 의견을 기록에도 남기는 메모의 글 (12/8 사용자 결정 #928 「원래 대화로 보내고, 프로젝트 기록에도 메모 종류로 남긴다」).
 * 메모는 답을 기다리지 않아 다른 에이전트가 답하지 않는다. 어느 노트 · 제안에 대한 의견인지 적는다. 기록 파일에 쓰는 글은 한국어 그대로다
 */
export function opinionMemo(s: Suggestion, text: string, to = '제안을 만든 대화'): string {
  const at = `${s.title}${s.section ? ` › ${s.section}` : ''}`
  // 기록 한 칸은 2만 자까지라(comments.ts) 제안 글은 앞부분만 붙이고, 전체를 잘라 메모가 빠지지 않게 한다
  const after = s.after && s.after.length > 2000 ? `${s.after.slice(0, 2000)}…` : s.after
  const what = after ? `이 문단을 다음 글로 바꾸자는 제안\n${after}` : '이 문단을 지우자는 제안'
  return `${text}\n\n(수정 검토에서 「${at}」의 에이전트 제안에 남긴 의견입니다. ${to}에 보냈습니다. 제안: ${what})`.slice(0, 20_000)
}

/** 의견을 받은 차례에서 에이전트가 마지막에 한 말: 제안을 바꾸지 않은 까닭이 여기 있다. 말이 없으면 undefined */
export function lastSaid(c: Pick<Chat, 'items'>): string | undefined {
  for (const it of [...c.items].reverse()) {
    if (it.kind === 'user') return undefined
    if (it.kind === 'text' && !it.sub && it.text.trim()) return it.text.trim()
  }
  return undefined
}

/** 대화가 이만큼 잠잠하고 쉬는 중이면 차례가 끝난 것으로 본다 (차례 사이의 짧은 쉼을 끝으로 잘못 보지 않게) */
export const OPINION_QUIET_MS = 1500

/** 그 대화가 받은 지시를 다 읽고 쉬는가: 일하는 중 · 허락을 기다림 · 줄 선 것이 아니고, 다음 차례에 읽을 지시도 없다 */
export function turnOver(c: Pick<Chat, 'state' | 'items'>): boolean {
  return !LIVE.has(c.state) && !c.items.some((it) => it.kind === 'user' && it.queued)
}
