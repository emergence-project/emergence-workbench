import { agentChatsApi, cropUrl, type Attach } from './api'
import type { UploadTo } from './api/agentChats'
import type { Area } from './markPage'
import { WEBKIT, WEBKIT_WAIT } from './screenCapture'

/**
 * 댓글로 고른 영역의 그림 (12/28 피드백): 댓글을 단 때의 그림에서 잘라 대화의 말풍선 · 입력란에 보인다. 볼 때 다시 자르면
 * 에이전트가 같은 이름으로 다시 그린 뒤 다른 모습이 보인다. 사용자가 볼 것이라 에이전트에게 가는 글에는 적지 않는다 (서버 promptOf).
 * 보내기 전에는 고른 곳(Spot)과 첨부(Attach) 옆에 이 화면이 열려 있는 동안만 들고 있고, 보낼 때 대화가 도는 컴퓨터로 올린다
 */
const held = new WeakMap<object, string>()
export const holdCrop = (of: object, src: string | undefined): void => { if (src) held.set(of, src) }
export const heldCrop = (of: object): string | undefined => held.get(of)
/** 첨부의 영역 그림 주소: 아직 보내지 않았으면 들고 있는 것, 보낸 말(다시 고치려고 빼 온 것도)이면 서버의 것 */
export const cropSrc = (a: Attach, chat?: string): string | undefined => heldCrop(a) ?? (a.crop && cropUrl(a.crop, chat))

/** 잘라 둔 그림의 긴 변 한도 (px) */
const MAX = 800
/** 그림(원래 크기 w × h)에서 자를 자리와 줄인 크기. 점은 자르지 않는다 */
export function cropBox(m: Area, w: number, h: number): { x: number; y: number; w: number; h: number; k: number } | undefined {
  if (!(m.w > 0 && m.h > 0 && w > 0 && h > 0)) return undefined
  const x = Math.floor(m.x * w), y = Math.floor(m.y * h)
  const cw = Math.min(w, Math.ceil((m.x + m.w) * w)) - x, ch = Math.min(h, Math.ceil((m.y + m.h) * h)) - y
  return cw > 0 && ch > 0 ? { x, y, w: cw, h: ch, k: Math.min(1, MAX / Math.max(cw, ch)) } : undefined
}

/** 화면의 그림에서 영역을 자른다. 자를 수 없으면 없음: 댓글은 위치 글만으로 간다 */
export function cropPicture(img: HTMLImageElement, m: Area): string | undefined {
  const b = cropBox(m, img.naturalWidth, img.naturalHeight)
  if (!b) return undefined
  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(b.w * b.k)); canvas.height = Math.max(1, Math.round(b.h * b.k))
    const g = canvas.getContext('2d')
    if (!g) return undefined
    // JPEG에는 투명이 없어 검게 나온다: 앱이 그림을 놓는 흰 종이를 먼저 칠한다
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(); g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch { return undefined }
}

/** 시안 html의 쪽과 그림 파일이 같은 모습인가: 가로세로 비율이 1% 안에서 같을 때만 같은 자리로 본다 */
export const sameShape = (a: { w: number; h: number }, b: { w: number; h: number }): boolean =>
  a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0 && Math.abs((a.w / a.h) / (b.w / b.h) - 1) <= 0.01

/** 시안 html은 출처 없는 틀이라 찍을 수 없다: 같은 이름의 그림 파일이 그 쪽과 비율이 같으면 거기서 자른다. m은 쪽 전체의 자리 */
export async function cropStill(src: string, m: Area, page: { w: number; h: number }): Promise<string | undefined> {
  if (!m.w || !m.h) return undefined
  // 주소를 그대로 열면 이 화면이 들고 있던, 다시 그리기 전의 그림이 나온다: 파일을 새로 받는다
  const file = await fetch(src, { cache: 'no-store' }).then((r) => (r.ok ? r.blob() : undefined), () => undefined)
  if (!file) return undefined
  const img = new Image(), url = URL.createObjectURL(file)
  img.src = url
  try {
    await img.decode()
    return sameShape(page, { w: img.naturalWidth, h: img.naturalHeight }) ? cropPicture(img, m) : undefined
  } catch { return undefined } finally { URL.revokeObjectURL(url) }
}

/** 시안 html의 쪽이 넘긴 지금 모습(svg 글, 서버 mockupPlace.ts)에서 자른다. m은 보이는 창 안의 자리. 그림으로 열어 스크립트는 돌지 않는다 */
export async function cropDrawn(svg: string, m: Area): Promise<string | undefined> {
  if (!m.w || !m.h) return undefined
  const img = new Image()
  // blob 주소로 열면 크롬이 canvas를 읽지 못하게 막는다
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  try {
    await img.decode()
    if (WEBKIT && /<image|<img|url\(/.test(svg)) await new Promise((r) => setTimeout(r, WEBKIT_WAIT))
    return cropPicture(img, m)
  } catch { return undefined }
}

const blobOf =(src: string): Blob => new Blob([Uint8Array.from(atob(src.split(',')[1] ?? ''), (c) => c.charCodeAt(0))], { type: 'image/jpeg' })

/** 보내기 직전: 들고 있는 영역 그림을 올려 첨부에 적는다. 올리지 못하면(이 길이 없는 앞 버전의 서버 등) 그림 없이 보낸다 */
export async function uploadCrop(a: Attach, to: UploadTo): Promise<Attach> {
  const src = heldCrop(a)
  if (!src) return a
  const crop = await agentChatsApi.uploadCrop(blobOf(src), to).then((r) => r.ref, () => undefined)
  return crop ? { ...a, crop } : a
}
