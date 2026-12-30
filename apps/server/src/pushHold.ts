import { t } from './i18n.js'

/** 커밋은 하되 GitHub에 올리지 않을 저장소인가 (라이브러리의 노트와 기록을 「이 컴퓨터만」으로 정함, 명세 172). 앱마다 하나씩 더하고, 닫을 때 뺀다 */
const holds = new Set<(root: string) => boolean>()
export function holdPushes(held: (root: string) => boolean): () => void { holds.add(held); return () => { holds.delete(held) } }

/** 올리지 않는 저장소면 그 까닭의 글 (pathsync.ts의 올리기가 커밋한 뒤에 본다) */
export const heldNote = (root: string): string | undefined =>
  [...holds].some((held) => held(root)) ? t('이 컴퓨터에만 두기로 정해 GitHub에 올리지 않았습니다', 'Set to stay on this computer, so it was not pushed to GitHub') : undefined
