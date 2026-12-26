import { LINK_ADDR } from './memo-markdown.js'

/**
 * 카드 글(주제 이름 · 설명 · 미리보기 · 프로젝트 이름)의 글자 수. 화면과 서버가 같은 기준을 쓴다.
 * 줄바꿈은 세지 않는다. $…$ 수식 안에서는 보이는 글자만 센다: \alpha 같은 명령은 한 글자,
 * 중괄호 · ^ · _ · 빈칸과 $ 자체는 세지 않는다 (10/7 17:40 "수식 명령어의 단어 하나하나가 수에 잡힌다").
 */
export function charCount(s: string): number {
  let n = 0
  const parts = s.replace(/\r?\n/g, '').split(/(\$[^$]+\$)/)
  for (const part of parts) {
    if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) {
      const tex = part.slice(1, -1).replace(/\\(?:[a-zA-Z]+|.)/g, '#').replace(/[{}^_\s]/g, '')
      n += [...tex].length
    } else n += [...part].length
  }
  return n
}

/** 프로젝트 설명(기본 소개)의 글자 수 한도 (12/23 피드백 09:12: 300 → 600, 12/25 피드백 19:01: 1,000). 에이전트가 읽는 프로젝트 현황에 전문이 들어가므로 한도를 둔다 */
export const PROJECT_DESCRIPTION_MAX = 1000
/** 주제 설명의 글자 수 한도: 프로젝트 설명과 같다 (12/25 피드백 19:01, 전에는 300) */
export const TOPIC_DESCRIPTION_MAX = PROJECT_DESCRIPTION_MAX

const LINK_NAME = new RegExp(String.raw`\[([^\]\n]+)\]\(${LINK_ADDR}\)`, 'g')

/**
 * 프로젝트 설명의 글자 수: charCount와 같되 [이름](주소) 링크는 이름만 센다 (고른 노트의 경로가 한도를 먹지 않게).
 * 주소의 식은 화면이 링크로 그리는 식(parseInline)과 같은 하나(LINK_ADDR)다: 그리는 것과 세는 것이 어긋나지 않게
 */
export const descriptionCount = (s: string): number => charCount(s.replace(LINK_NAME, '$1'))
