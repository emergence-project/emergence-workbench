/**
 * 피드백 대화에 가는 피드백 그림의 경로를, 그 대화가 읽는 사본의 경로로 바꾼다 (12/28 피드백 「붙인 그림」).
 * 피드백 폴더는 앱 설정 폴더 안이라 격리된 대화에서는 Claude Code의 읽기 거절 규칙(agentSandbox.ts readRules)이 막는다:
 * 앱의 판정(feedbackPlaces)이 열어도 그 규칙이 앞선다. 벽을 넓히지 않고, 올린 파일처럼 이 대화의 폴더에 그 그림만 복사한다 (chatUploads.ts).
 */
import path from 'node:path'
import type { Attach } from '@rw/core/contract/agentChats'
import type { ChatUploads } from './chatUploads.js'
import { MOCKUP_FILE } from './feedbackMockups.js'
import { assertRealInside } from './workbench.js'

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 첨부와, 앱이 쓴 첫 지시(text가 참일 때)에서 피드백 그림의 절대 경로를 사본의 경로로. 없거나 폴더 밖을 가리키는 링크면 적힌 그대로 둔다 */
export function readablePictures<T extends { text: string; attach?: Attach[] }>(uploads: ChatUploads, chat: string, feedbackDir: string, m: T, o: { text?: boolean } = {}): T {
  const dir = path.join(feedbackDir, 'pictures')
  const picture = new RegExp(`${escaped(dir + path.sep)}${MOCKUP_FILE}`, 'gu')
  const copy = (file: string): string => {
    try { return uploads.keep(chat, path.basename(file), assertRealInside(dir, file, 'No picture')) } catch (e) { console.warn(`[feedback-pictures] ${chat}: 그림의 사본을 만들지 못함`, e); return file }
  }
  const swap = (s: string) => s.replace(picture, copy)
  return { ...m, ...(o.text && { text: swap(m.text) }), ...(m.attach && { attach: m.attach.map((a) => (a.kind === 'file' ? { ...a, ref: swap(a.ref) } : a)) }) }
}
