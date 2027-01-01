// ---------- 작업물 (서버 routes/outputs.ts, 12/2 「작업물 · Outputs」) ----------
import type { OutputDrawing, OutputInbox, OutputList, OutputOk, OutputOne, OutputStored } from '@rw/core/contract/outputs'
import type { FileSaved } from '@rw/core/contract/history'
import { enc, json, req, send } from './http'
import { t } from '../i18n'

export type { OutputGroup, OutputInbox, OutputKind, OutputList, OutputRow, OutputState, OutputStored, OutputUse, OutputVersion } from '@rw/core/contract/outputs'

/**
 * 이 창에서 이름 · 상태를 바꿔 달라진 hash (전 → 후, 12/28). 열어 둔 편집은 바꾸기 전 hash를 들고 있어 저장이 409를 한 번 받았다.
 * 서버가 앞 hash를 확인하고 바꾼 것만 잇는다: 다른 곳에서 바뀐 것은 여전히 409로 막힌다
 */
const passed = new Map<string, string>()
const pass = (at: string, from: string, to: string) => { passed.delete(`${at} ${to}`); if (from !== to) passed.set(`${at} ${from}`, to) }
const latest = (at: string, hash: string): string => { for (let next = passed.get(`${at} ${hash}`); next; next = passed.get(`${at} ${hash}`)) hash = next; return hash }

export function outputsApi(rid: string) {
  const base = `/api/researches/${enc(rid)}/outputs`
  return {
    list: () => req(base).then((r) => json<OutputList>(r)),
    saved: (id: string) => req(`${base}/${enc(id)}/saved`).then((r) => json<FileSaved>(r)),
    /** 판 하나의 파일 주소 (없으면 지금 판). at: 캐시 깨기 (판의 시각) */
    fileUrl: (id: string, v?: number, at?: string) => `${base}/${enc(id)}/file${v || at ? `?${[v && `v=${v}`, at && `t=${enc(at)}`].filter(Boolean).join('&')}` : ''}`,
    /** 웹 쪽을 가둔 틀로 볼 때의 주소 (서버 outputFrame.ts: 스크립트는 돌고 바깥 연결은 막힌다). iframe에도 sandbox="allow-scripts"를 함께 쓴다 */
    frameUrl: (id: string, at: string, v?: number) => `${base}/${enc(id)}/file?view=frame${v ? `&v=${v}` : ''}&t=${enc(at)}`,
    /** 슬라이드를 장마다 한 쪽으로 펼쳐 인쇄 창을 여는 쪽 (서버 slidePrint.ts, 명세 169) */
    printUrl: (id: string, at: string, v?: number) => `${base}/${enc(id)}/file?view=print${v ? `&v=${v}` : ''}&t=${enc(at)}`,
    /** 같은 쪽을 이 컴퓨터의 기본 브라우저로 (맥 앱 창) */
    print: (id: string, v?: number) => req(`${base}/${enc(id)}/open`, send('POST', { ...(v && { v }), print: true })).then((r) => json<OutputOk>(r)),
    /** HTML 슬라이드의 글을 고치는 가둔 틀 (서버 slideFrame.ts) */
    slideFrameUrl: '/api/outputs/slide-frame',
    /** 이전 · 이후 슬라이드의 줄을 그리는 가둔 틀 */
    slideStripUrl: '/api/outputs/slide-strip',
    /** 새 HTML 슬라이드. from = 사본을 만들 슬라이드 */
    newSlides: (from?: string) => req(`${base}/slides`, send('POST', from ? { from } : {})).then((r) => json<OutputOne>(r)),
    /** svg의 레전드 · 글을 끄는 가둔 틀 */
    svgFrameUrl: '/api/outputs/svg-frame',
    /** 상태(확인함 · 보관 · 되돌리기)와 설명, 앱에서 만든 작업물의 이름 */
    patch: (id: string, baseHash: string, patch: { state?: OutputStored; description?: string; name?: string }) => req(`${base}/${enc(id)}`, send('PATCH', { baseHash, ...patch })).then((r) => json<OutputOne>(r)).then((r) => { pass(`${base}/${id}`, baseHash, r.output.hash); return r }),
    /** 앱 안 편집기로 지금 판 고치기: 「나」의 새 판 (명세 92) */
    editText: (id: string, baseHash: string, text: string, note?: string) => req(`${base}/${enc(id)}/text`, send('PUT', { baseHash: latest(`${base}/${id}`, baseHash), text, ...(note && { note }) })).then((r) => json<OutputOne>(r)),
    /** 판 하나의 글 (없으면 지금 판) */
    text: (id: string, v?: number) => req(`${base}/${enc(id)}/file${v ? `?v=${v}` : ''}`).then(async (r) => { if (!r.ok) throw new Error(t(`파일을 읽지 못함 (${r.status})`, `Could not read the file (${r.status})`)); return r.text() }),
    /** tikz를 그린다: text는 저장하기 전의 글, v는 앞 판 */
    drawing: (id: string, of: { text?: string; v?: number } = {}) => req(`${base}/${enc(id)}/drawing`, send('POST', of)).then((r) => json<OutputDrawing>(r)),
    /** 삭제 (확인 창에서만) */
    remove: (id: string, baseHash: string) => req(`${base}/${enc(id)}`, send('DELETE', { baseHash })).then((r) => json<OutputOk>(r)),
    reveal: (id: string) => req(`${base}/${enc(id)}/reveal`, send('POST', {})).then((r) => json<OutputOk>(r)),
    open: (id: string, v?: number) => req(`${base}/${enc(id)}/open`, send('POST', v ? { v } : {})).then((r) => json<OutputOk>(r)),
  }
}

/** 에이전트 › 작업물 받은편지함 (12/8): 모든 프로젝트의 기다림 작업물과 곳마다의 수 · 크기 */
export const outputsInboxApi = { list: () => req('/api/outputs/inbox').then((r) => json<OutputInbox>(r)) }
