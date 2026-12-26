import { parseAboutIndex } from '@rw/core/contract/aboutIndex'
import indexData from '../../../../docs/about/index.yaml'

/** 소개의 목차(이름 · 차례 · 설명). 여러 글에 걸친 값이라 첫 화면도 쓴다: 소개 글을 읽는 pages.ts와 나눠 둔다. .yaml은 vite.config.ts의 yamlData가 읽어 준다 */
export const ABOUT_INDEX = parseAboutIndex(indexData)
