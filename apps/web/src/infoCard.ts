// 프로젝트 정보 제안 카드(AgentInfoCard.tsx)의 읽기와 저장. 프로젝트 수정 창과 같은 길(setInfo · setProfile)로 쓴다
import type { InfoCard, InfoPatch } from '@rw/core/contract/projectInfoCard'
import { infoLeft, infoMoved, infoValues, type InfoField, type InfoValues } from '@rw/core/contract/projectInfoValues'
import type { ResearchApi, ResearchListItem } from './api'
import { readProjectEditSnapshot } from './projectEdit'
import type { ProfilePatch } from './ProjectProfileFields'
import { t } from './i18n'

export const INFO_LABEL: Record<InfoField, string> = {
  title: t('이름', 'Name'), question: t('설명', 'Description'), summary: t('짧은 설명', 'Short description'), kind: t('유형', 'Type'), fields: t('분야', 'Fields'),
  state: t('진행 상태', 'Status'), image: t('카드 그림', 'Card image'), color: t('색', 'Color'),
  folders: t('고유 폴더', 'Own folders'),
}

export interface InfoStore {
  rapi: Pick<ResearchApi, 'project' | 'summary' | 'setInfo'>
  /** 이 컴퓨터의 설정에 있는 그 프로젝트 (캐시가 아니라 새로 읽은 것) */
  listed(): Promise<ResearchListItem | undefined>
  setProfile(patch: ProfilePatch): Promise<unknown>
}

/** 지금 값과, research.yaml을 읽은 때의 해시 */
export async function readInfo(s: InfoStore): Promise<{ cur: InfoValues; hash: string }> {
  const [{ research, hash }, listed] = await Promise.all([readProjectEditSnapshot(s.rapi), s.listed()])
  if (!listed) throw new Error(t('이 컴퓨터의 프로젝트 목록에 없는 프로젝트입니다', 'This project is not on the project list of this computer'))
  return { cur: infoValues(research, listed), hash }
}

/** 카드가 열린 뒤 바뀐 칸이 있다는 글 */
export const movedText = (fields: readonly InfoField[]) => t(`카드가 열린 뒤 다른 곳에서 바뀐 칸이 있습니다: ${fields.map((f) => INFO_LABEL[f]).join(' · ')}`, `Changed elsewhere after this card opened: ${fields.map((f) => INFO_LABEL[f]).join(', ')}`)

/**
 * 「바꾸기」: 제안을 저장한다. 카드가 열린 뒤 다른 곳에서 바뀐 칸이 하나라도 있으면 아무것도 쓰지 않고 그 칸들을 돌려준다.
 * 이미 제안과 같은 칸은 다시 쓰지 않는다: 한쪽 저장만 되고 멈춘 카드를 다시 눌러도 나머지만 쓴다
 */
export async function applyInfo(it: Pick<InfoCard, 'now' | 'next'>, s: InfoStore): Promise<InfoField[]> {
  const { cur, hash } = await readInfo(s)
  const moved = infoMoved(it, cur)
  if (moved.length) return moved
  const left: InfoPatch = infoLeft(it.next, cur)
  const { title, question, summary, image, folders, ...profile } = left
  const info = { ...(title !== undefined && { title }), ...(question !== undefined && { question }), ...(summary !== undefined && { summary }), ...(image !== undefined && { image }), ...(folders !== undefined && { folders }) }
  if (Object.keys(info).length) await s.rapi.setInfo(info, hash)
  if (Object.keys(profile).length) await s.setProfile(profile)
  return []
}
