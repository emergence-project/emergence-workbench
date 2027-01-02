/** 긴 쪽의 끝. 폰의 화면 그림은 글자가 읽히고, 사진도 서버가 받는 크기(feedback.ts MAX_PICTURE 4MB) 안에 든다 */
const MAX = 1600

/** 줄인 크기: 긴 쪽이 MAX를 넘을 때만 */
export function smallSize(w: number, h: number, max = MAX): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** 고른 그림을 줄인 JPEG(data:image/jpeg;base64,…)로. 읽지 못하는 그림이면 던진다 */
export async function smallPicture(file: Blob): Promise<string> {
  const img = await createImageBitmap(file), { w, h } = smallSize(img.width, img.height)
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const g = canvas.getContext('2d')
  if (!g) throw new Error('canvas')
  // JPEG에는 투명이 없어 검게 나온다: 앱이 그림을 놓는 흰 종이를 먼저 칠한다
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(); g.fillRect(0, 0, w, h)
  g.drawImage(img, 0, 0, w, h)
  img.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}
