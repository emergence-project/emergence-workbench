/**
 * 작업 설명(명세 127 PR 2)을 두고 에이전트가 읽는 글: 대화를 열 때의 안내 한 줄, work_note 도구의 설명, 다음에 보내는 말 뒤에 붙는 알림의 머리.
 * 한곳에 둔다: 차례마다 드는 토큰이 이 글의 길이에서 나오므로 잴 수 있게 (agentWork.test.ts가 길이를 잰다: 12/24 도구 설명 771자 · 입력 모양 2,087자 · 안내 469자).
 */

/** 다음에 보내는 말 뒤에 붙는 알림의 머리: 앱이 보낸 글이고 사용자의 말이 아니다 */
export const WORK_TELL_HEAD = '[App note on the work list, not from the user]'

/** 대화를 열 때의 안내 (도구가 없는 대화는 따르지 않아도 되게 「when you have it」) */
export const WORK_BRIEF = 'Keep this conversation\'s work list current with the workbench MCP tool work_note, when you have it. In every turn that starts with a new message, call it once: add or update the work item the message belongs to with from ["new"], or pass skip ["new"] when the message is not work (like "yes"). When you answered or changed files and the list stays the same, call it with unchanged true. The user reads it in the work status to see how you understood the request.'

/** 앱이 출처를 붙여 연 대화의 첫 말 뒤 (명세 133 PR 4, agentTake.ts) */
export const SOURCE_HEAD = '[App note on where this work started, not from the user]'

/** work_note 도구의 설명과 칸 설명 (mcpWork.ts) */
export const WORK_TOOL = {
  title: 'Keep the work list',
  description: 'Keep the list of work this conversation does itself or handed over. The user reads it in the work status (작업 현황 › 작업 목록) next to their own words. items adds a work item (no id: title and stage) or updates one (id: only the fields you send change, an empty string clears one). When another conversation does an item, link it in chats (chat_open does it with work): the app shows its real state, and you set done once nothing is left. When an item has a spec file, task note, feedback item or pull request, pass it in links and keep only the summary here. The order of the items is the user\'s; you cannot change it. Write in the user\'s language.',
  items: 'Work items to add or update',
  itemTitle: 'Short title',
  id: 'Id of the item to update (w1, w2 …). Leave out to add one',
  stage: 'todo = not started, doing = in progress or handed over (with chats), done = finished. handed is old: do not use it',
  brief: 'The request in one or two sentences, as you understood it',
  now: 'What you are doing on it now, one line',
  change: 'What will change',
  done: 'When it is done: conditions that can be checked',
  areas: 'Files or areas you will touch',
  place: 'Where the work is: branch, folder',
  from: 'Messages it came from: "new" = every message not yet in an item, or the m-… marks the app gave you',
  links: 'Its source, when there is one: spec = file path in this conversation\'s folder, task = task note id of this project, feedback = feedback key, pr = pull request number, todo = the to-do line it came from',
  chats: 'Ids of all conversations that do it (replaces the list)',
  skip: 'Messages that are not work: "new" or m-… marks',
  unchanged: 'true = nothing in the list changed in this turn',
  asks: 'true = you end this turn waiting for the user\'s answer to a question in your text (no card)',
} as const
