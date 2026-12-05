import { FeedbackTagsTable } from '../../aboutFigures'
import type { AboutSection } from '../types'

// 소개 › symbols › 대화 태그. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '대화 태그', id: 'tags', prs: [94, 103, 114],
  figure: <FeedbackTagsTable />,
  items: [
    { text: <>피드백 화면에서 펼친 항목의 내 글 머리에 붙는 태그입니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Conversation tags', id: 'tags',
  figure: <FeedbackTagsTable />,
  items: [
    { text: <>The tags at the head of your messages in an opened item on the feedback screen.</> },
  ],
}
