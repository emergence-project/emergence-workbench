/** 시안에만 쓰는 값: 옛 제목 → 짧은 제목 · 한 줄 설명 · 범위 칩 · 제외 칩 */
export interface TaskScope { title: string; line: string; scope: string[]; not?: string[] }
const M: Record<string, TaskScope> = {
  '작은 그래프의 다섯 색': { title: '작은 그래프의 다섯 색', line: '다섯 색으로 칠할 수 없는 작은 평면 그래프가 있는가', scope: ['평면 그래프', '꼭짓점 12개까지', '전수 계산'], not: ['비연결'] },
  '목록 색칠의 하한': { title: '목록 색칠의 하한', line: '모든 평면 그래프를 칠하려면 목록이 얼마나 커야 하는가', scope: ['평면 그래프', '반례', '문헌'] },
  'Kempe 바꾸기 횟수 수치 확인': { title: 'Kempe 바꾸기 횟수', line: '증명한 한계가 실제 횟수보다 얼마나 큰가', scope: ['무작위 그래프', '꼭짓점 12개까지'] },
  '평균 차수의 표': { title: '평균 차수', line: '평균 차수가 가장 큰 평면 그래프는 무엇인가', scope: ['삼각분할', '꼭짓점 12개까지'] },
  '차수 5 꼭짓점의 이웃 세기': { title: '차수 5의 이웃', line: '차수 5 꼭짓점 둘레에는 어떤 차수가 오는가', scope: ['차수 5', '꼭짓점 12개까지'] },
  '방전 규칙의 형식 증명': { title: '방전 규칙의 형식 증명', line: '방전 규칙 하나를 Lean으로 증명할 수 있는가', scope: ['규칙 1개', 'Lean 4'] },
  '색칠 코드의 빌드 정리': { title: '색칠 코드 빌드', line: '색칠 코드가 새 파이썬에서 그대로 도는가', scope: ['Python 3.13', '시험 24개'] },
  '5색 정리 증명 초안 대조': { title: '증명 초안 대조', line: '초안의 증명에 빠진 가정이 있는가', scope: ['2장', 'Tester 2016'] },
  'Kempe 사슬의 평균 길이': { title: 'Kempe 사슬의 길이', line: '꼭짓점이 늘면 사슬은 얼마나 길어지는가', scope: ['꼭짓점 8 · 12개', '평균값'] },
  '색칠 순서를 바꿔 보기': { title: '색칠 순서', line: '순서를 바꾸면 사슬을 덜 바꾸는가', scope: ['꼭짓점 9개까지'] },
  '네 색 Kempe 논증의 반례 찾기': { title: '네 색의 반례', line: 'Kempe 논증은 네 색에서 어디가 깨지는가', scope: ['평면 그래프', '네 색'] },
  'Kempe 바꾸기 계산 스크립트 정리': { title: '바꾸기 계산 코드', line: '흩어진 계산을 코드 하나로 돌릴 수 있는가', scope: ['scripts 폴더'] },
}
export const scopeOf = (title: string): TaskScope => M[title] ?? { title, line: '', scope: [] }
