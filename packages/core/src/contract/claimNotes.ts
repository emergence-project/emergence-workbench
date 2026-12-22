/**
 * 「노트에 반영」 API의 계약 (명세 109, 서버 routes/claimNotes.ts). 쓰는 요청은 사용자만 한다: 에이전트 이름표가 붙으면 403.
 * 반영 표시는 저장하지 않는다: 노트 본문의 출처 링크(claim-link.ts)에서 그때그때 계산한다.
 */
import { z } from 'zod'
import { CLAIM_LINK_STATES } from '../claim-link.js'
import { CLAIM_ID } from './tasks.js'

const Hash = z.string().regex(/^[0-9a-f]{64}$/)
export const ClaimRef = z.object({ task: z.string(), claim: z.string(), mark: Hash }).strict()

/** 반영할 노트의 절: at = 글에서 몇째 제목인지 (같은 제목은 상위 절 경로 path로 가른다). hash = 이 절 목록을 뽑은 노트의 판 */
export const NoteSections = z.object({ hash: z.string(), sections: z.array(z.object({ at: z.number(), path: z.string() }).strict()), refs: z.array(ClaimRef) }).strict()

/** 노트의 출처 링크마다 주장의 지금 상태. by = 바뀐 주장이면 새 주장 id */
export const ClaimLinkStates = z.object({ links: z.array(ClaimRef.extend({ state: z.enum(CLAIM_LINK_STATES), by: z.string().optional() }).strict()) }).strict()

/** 한 작업의 주장이 든 노트. again은 노트의 판이 지금 승인한 판과 다를 때만: paragraph = 「넣기」로 넣은 그대로라 문단째 바꿈, link = 손댄 글이라 출처만 바꿈 */
export const ClaimNotes = z.object({ notes: z.array(z.object({
  claim: z.string(), file: z.string(), title: z.string(), mark: Hash,
  /** 노트의 판(다시 반영의 baseHash)과 링크가 있는 줄(1부터) */
  hash: z.string(), line: z.number(),
  /** 이 컴퓨터의 수정 검토에 이 링크가 든 문단이 남아 있다 */
  reviewing: z.boolean(),
  again: z.enum(['paragraph', 'link']).optional(),
}).strict()) }).strict()

/** 넣거나 다시 반영한 뒤: 노트의 새 hash와 수정 검토의 key */
export const NotePut = z.object({ hash: z.string(), key: z.string() }).strict()

// ---------- 요청 ----------
/** 주장마다 화면이 본 판(mark)을 싣는다. baseHash = 화면이 본 노트의 판, section = 절의 차례(없으면 노트 끝) */
const Seen = z.object({ id: z.string().regex(CLAIM_ID), mark: Hash })
export const PutInNoteBody = z.object({ file: z.string(), baseHash: z.string(), section: z.number().int().min(0).optional(), claims: z.array(Seen).min(1).max(100) })
export const PutAgainBody = z.object({ file: z.string(), baseHash: z.string(), claim: Seen })

export type ClaimLinkStates = z.infer<typeof ClaimLinkStates>
export type ClaimNotes = z.infer<typeof ClaimNotes>
export type NoteSections = z.infer<typeof NoteSections>
export type NotePut = z.infer<typeof NotePut>
export type PutInNoteBody = z.input<typeof PutInNoteBody>
export type PutAgainBody = z.input<typeof PutAgainBody>
