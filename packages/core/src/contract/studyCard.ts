/**
 * 공부 주제의 초안과 목차 조율 (명세 181 PR 2): 에이전트가 study_propose로 낸 안 하나가 카드 하나다. 사용자만 답한다.
 * 안은 대화에만 있고, 「이대로 만들기」나 「적용」을 눌러야 study/<id>.yaml에 쓴다 (C8). 서버는 apps/server/src/agentStudyCard.ts, 화면은 apps/web/src/StudyTalk.tsx.
 */
import { z } from 'zod'
import { STUDY_TEXT_MAX } from '../study.js'
import { AgentId } from './agentIds.js'
import { StudyAbout, StudyDue } from './study.js'

const text = (max: number) => z.string().trim().max(max)
export const STUDY_DRAFT_CHAPTERS = 200

/**
 * 장 하나. was = 있던 장의 번호(1부터, study_chapter가 보이는 번호). was가 있으면 적지 않은 칸은 그대로이고, 없으면 새 장이라 제목이 필요하다.
 * 빈 group은 과목에서 뺀다
 */
export const StudyDraftChapter = z.object({ was: z.number().int().min(1).optional(), title: text(300).optional(), group: text(80).optional(), goals: z.array(text(STUDY_TEXT_MAX).min(1)).max(20).optional() }).strict()
export const StudyDraftRef = z.object({ key: text(120).optional(), text: text(300).optional(), url: text(1000).optional(), use: text(40).optional() }).strict()
/** 바꿀 칸만 있다. chapters는 새 목차 전부다: 있던 장을 적지 않으면 그 장을 빼자는 뜻이다 */
export const StudyDraft = z.object({
  title: text(200).optional(), summary: text(300).optional(), due: StudyDue.optional(), about: StudyAbout.optional(),
  /** 더할 참고 자료 */
  refs: z.array(StudyDraftRef).max(50).optional(),
  chapters: z.array(StudyDraftChapter).max(STUDY_DRAFT_CHAPTERS).optional(),
}).strict()
export type StudyDraft = z.infer<typeof StudyDraft>
export type StudyDraftChapter = z.infer<typeof StudyDraftChapter>
export type StudyDraftRef = z.infer<typeof StudyDraftRef>

/** POST /api/agent-chats/:id/study (study_propose). topic = 있는 주제의 id. 없으면 그 대화가 조율하는 주제, 그것도 없으면 새 주제. fresh = 조율하는 대화에서 따로 만드는 새 주제 */
export const StudyAskBody = z.object({ topic: z.string().trim().min(1).max(100).optional(), fresh: z.boolean().optional(), draft: StudyDraft, why: text(300).min(1) }).strict()
export type StudyAskBody = z.infer<typeof StudyAskBody>
/** replaced = 답하지 않은 옛 안을 거둠 */
export const StudyAsked = z.object({ card: z.string(), title: z.string(), made: z.boolean(), replaced: z.boolean() }).strict()
export type StudyAsked = z.infer<typeof StudyAsked>

/** 안을 낼 때의 장: 그새 목차가 바뀌었는지 안다 */
export const StudyBase = z.object({ title: z.string(), group: z.string().optional() }).strict()
export type StudyBase = z.infer<typeof StudyBase>

/** 안을 낼 때의 칸들: 안이 바꾸는 칸을 그사이 사용자가 고쳤는지 안다. 옛 카드에는 없다 */
export const StudySaid = StudyDraft.pick({ title: true, summary: true, due: true, about: true })
export type StudySaid = z.infer<typeof StudySaid>

/** 지식에 넣을 노트 (명세 175 PR 4): id = 공부 노트. of = 사본이면 원래 개념노트의 id와, 사본을 보인 때 그 본문의 해시 */
export const StudyKeepNote = z.object({ id: z.string(), of: z.object({ id: z.string(), hash: z.string() }).strict().optional() }).strict()
export type StudyKeepNote = z.infer<typeof StudyKeepNote>

/**
 * 카드. book이 없으면 새 주제의 초안이다. from = 시작한 프로젝트. base = 있는 주제의 안을 낼 때의 목차.
 * note가 있으면 주제의 안이 아니라 지식에 넣을 노트다 (명세 175 PR 4): book의 공부 노트이고 draft는 비어 있다. 답은 그 노트 화면의 하단 띠에서 한다.
 * answer: created 만듦(made = 주제 id) · changed 적용함 · moved 지식에 넣음 · dropped 버림(노트면 넣지 않음) · withdrawn 새 안이나 그만두기로 닫음(노트면 확인 없이 공부를 떠남). 없으면 기다리는 중이고 아무것도 쓰지 않았다. told = 답을 대화에 전함
 */
export const StudyCard = z.object({
  kind: z.literal('study'), at: z.string(), id: z.string(), book: z.string().optional(), title: z.string(), from: z.string().optional(),
  draft: StudyDraft, base: z.array(StudyBase).optional(), said: StudySaid.optional(), note: StudyKeepNote.optional(), why: z.string(),
  answer: z.enum(['created', 'changed', 'moved', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(), made: z.string().optional(), told: z.literal(true).optional(),
}).strict()
export type StudyCard = z.infer<typeof StudyCard>

/** POST /api/agent-chats/:id/study-note (study_note_ready). chapter = study_chapter가 보이는 번호(1부터). 장의 목록에 이미 있는 개념이면 없어도 된다 */
export const StudyNoteAskBody = z.object({ topic: z.string().trim().min(1).max(100), chapter: z.number().int().min(1).optional(), title: text(200).min(1), why: text(300).min(1) }).strict()
export type StudyNoteAskBody = z.infer<typeof StudyNoteAskBody>
/** made: new 새 공부 노트 · note 있던 공부 노트 · copy 지식에 있는 개념노트의 사본. hash = 노트를 고칠 때의 baseHash */
export const StudyNoteAsked = z.object({ card: z.string(), id: z.string(), hash: z.string(), title: z.string(), made: z.enum(['new', 'note', 'copy']) }).strict()
export type StudyNoteAsked = z.infer<typeof StudyNoteAsked>
/** POST /api/agent-chats/:id/study-card. 사용자만 */
export const StudyCardAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['apply', 'drop']) }).strict()
export type StudyCardAnswerBody = z.infer<typeof StudyCardAnswerBody>

/** POST /api/library/study-talks: 사용자가 「에이전트와 정하기」나 「에이전트와 목차 조율」을 누름. concept = 이 주제가 시작된 개념노트 id */
export const StudyTalkBody = z.union([
  z.object({ title: text(200).min(1), concept: z.string().max(300).optional(), agent: AgentId.optional() }).strict(),
  z.object({ book: z.string().min(1).max(100), agent: AgentId.optional() }).strict(),
])
export type StudyTalkBody = z.infer<typeof StudyTalkBody>
/** 주제를 정하거나 조율하는 중인 대화 하나. card = 답을 기다리는 안. busy = 에이전트가 일하는 중, asks = 사용자의 답을 기다리는 물음이 있다 */
export const StudyTalk = z.object({ chat: z.string(), rid: z.string(), book: z.string().optional(), title: z.string(), busy: z.boolean(), asks: z.boolean(), card: StudyCard.optional() }).strict()
export type StudyTalk = z.infer<typeof StudyTalk>
/** 사용자가 읽고 지식에 넣을지 정할 노트와 그 대화 (명세 175 PR 4) */
export const StudyKeep = z.object({ chat: z.string(), card: StudyCard }).strict()
export type StudyKeep = z.infer<typeof StudyKeep>
/** keeps가 없으면 그것을 모르는 옛 서버다 */
export const StudyTalks = z.object({ talks: z.array(StudyTalk), keeps: z.array(StudyKeep).optional() }).strict()
export type StudyTalks = z.infer<typeof StudyTalks>
