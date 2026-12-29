// 목표 글의 칸 (명세 143 PR 1)
import { describe, expect, it } from 'vitest'
import { GOAL_CONDITIONS, goalConditions, goalIds, goalParts } from './goal-parts.mjs'
import { approvedParts, goalEndGaps, goalGaps, readSpecDoc } from './spec-doc.mjs'

const WHY = '**배경.** 느렸다.\n\n**이유.** 자주 연다.\n\n**고르지 않은 방향.** 없음.\n\n**다시 볼 때.** 만 장일 때.\n'
const goal = (o: { front?: string; parts?: string; end?: string; approval?: string } = {}) => `---\narea: 노트\ngoal: 없음\nshort: 가\n${o.front ?? ''}---\n# 목록\n\n**목표.** 바로 열린다.\n\n${o.parts ?? WHY}\n**하지 않을 것.** 모양.\n\n**승인.** ${o.approval ?? '승인 전.'}\n${o.end ? `\n끝: ${o.end}\n` : ''}`
const NEW = '.agents/goals/2026-12-29-lists.md', OLD = '.agents/goals/2026-12-01-lists.md', ASK = 'status: 승인 기다림\n'

describe('칸 나누기', () => {
  it('배경과 이유와 조건을 빼고 나머지 글은 앞뒤로 남긴다', () => {
    const p = goalParts(`# 가\n\n**목표.** 나\n\n**배경.** 다\n- 라\n\n**${GOAL_CONDITIONS}.**\n- G1. 마 (시험)\n\n**하지 않을 것.** 바\n\n끝: 2026-12-30 · 이룸`)
    expect(p.parts).toEqual({ 배경: '다\n- 라', [GOAL_CONDITIONS]: '- G1. 마 (시험)' })
    expect(p.before).toBe('# 가\n\n**목표.** 나')
    expect(p.after).toBe('**하지 않을 것.** 바\n\n끝: 2026-12-30 · 이룸')
  })
  it('옛 이름 「까닭」도 이유로 읽고, 제목으로 적은 칸도 읽고, 두 번 적은 칸은 잇고, 코드 상자 안은 읽지 않는다', () => {
    expect(goalParts('**까닭.** 가').parts).toEqual({ 이유: '가' })
    expect(goalParts('## 배경\n가\n\n## 다른 것\n나')).toMatchObject({ parts: { 배경: '가' }, after: '## 다른 것\n나' })
    expect(goalParts('**배경.** 가\n\n**목표.** 나\n\n**배경.** 다').parts.배경).toBe('가\n\n다')
    expect(goalParts('```\n**배경.** 가\n```').parts).toEqual({})
    // 머리의 괄호 말은 남고, 다른 꼴로 적은 머리와 구분선에서도 칸이 끝난다
    expect(goalParts('**배경 (사용자의 말).** 가').parts).toEqual({ 배경: '(사용자의 말) 가' })
    expect(goalParts('**배경**: 가\n**하지 않을 것**: 나')).toMatchObject({ parts: { 배경: '가' }, after: '**하지 않을 것**: 나' })
    expect(goalParts('**배경.**\n\n---\n나').parts).toEqual({ 배경: '' })
  })
  it('조건은 번호가 있는 줄이고, 끝의 괄호가 확인하는 방법이다', () => {
    expect(goalConditions('모두 되어야 한다.\n- G1. 1초(천 장) 안에 열린다 (측정)\n- **G2.** 표로 받는다\n- 번호 없음\n  - G3. 딸린 줄')).toEqual({
      list: [{ id: 'G1', text: '1초(천 장) 안에 열린다', how: '측정' }, { id: 'G2', text: '표로 받는다', how: null }], rest: '모두 되어야 한다.\n- 번호 없음\n  - G3. 딸린 줄' })
    expect(goalConditions(null)).toEqual({ list: [], rest: '' })
    expect(goalIds('G1, G3, G1')).toEqual(['G1', 'G3'])
    expect(goalIds('[G1, G12]')).toEqual(['G1', 'G12'])
  })
})

describe('승인하기 전에 채울 칸 (C12)', () => {
  const state = (text: string, file = NEW) => { const d = readSpecDoc(text, { file }); return [d.state, d.gaps] }
  it('새 목표는 네 칸이 모두 있어야 승인을 기다린다', () => {
    expect(state(goal({ front: ASK }))).toEqual(['승인 기다림', []])
    expect(state(goal({ front: ASK, parts: '**이유.** 가.\n' }))).toEqual(['작성 중', ['배경', '고르지 않은 방향', '다시 볼 때']])
    // 「없음」은 고르지 않은 방향에만 적을 수 있고, 머리만 있는 칸은 빈 칸이다
    expect(state(goal({ front: ASK, parts: WHY.replace('느렸다.', '없음.') }))).toEqual(['작성 중', ['배경']])
    expect(state(goal({ front: ASK, parts: WHY.replace(' 만 장일 때.', '') }))).toEqual(['작성 중', ['다시 볼 때']])
    for (const x of ['모름', '(없음)', '**해당 없음**', 'TBD', '<!-- 나중에 -->']) expect(state(goal({ front: ASK, parts: WHY.replace('느렸다', x) })), x).toEqual(['작성 중', ['배경']])
    expect(state(goal({ front: ASK, parts: WHY.replace('**이유.** 자주 연다.', '<!--\n**이유.** 나중에 적음\n-->') }))).toEqual(['작성 중', ['이유']])
    // 날짜로 시작하지 않는 이름은 새 목표로 본다
    expect(state(goal({ front: ASK, parts: '' }), '.agents/goals/1-lists.md')[0]).toBe('작성 중')
  })
  it('승인한 뒤 칸을 비우고 다른 칸을 고치면 다시 승인받지 못한다', () => {
    const ok = goal({ approval: '2026-12-29, 사용자' }), read = (text: string) => readSpecDoc(text, { file: NEW, approvedText: ok })
    expect(read(ok).state).toBe('승인함')
    expect(read(ok.replace('느렸다.', '')).state).toBe('작성 중')
    expect(read(ok.replace('모양.', '색.')).state).toBe('승인 기다림')
    expect(read(ok.replace('모양.', '색.').replace('느렸다.', ''))).toMatchObject({ state: '작성 중', gaps: ['배경'] })
  })
  it('옛 목표는 그대로다. 조건을 적어 묶어 맡기려 하면 그때 본다', () => {
    expect(state(goal({ front: ASK, parts: '' }), OLD)).toEqual(['승인 기다림', []])
    expect(state(goal({ parts: '', approval: '2026-12-01, 사용자' }), OLD)).toEqual(['승인함', []])
    expect(goalGaps(`**${GOAL_CONDITIONS}.**\n- G1. 가`, '2026-12-01-lists.md')).toHaveLength(4)
  })
})

it('바뀌었거나 그만둔 목표는 이유와 배운 것과 다시 하지 않을 것이 있어야 한다 (C13)', () => {
  expect(goalEndGaps('')).toEqual(['바꾼 이유', '배운 것', '다시 하지 않을 것'])
  expect(goalEndGaps('**바꾼 이유.** 가')).toEqual(['배운 것', '다시 하지 않을 것'])
  expect(goalEndGaps('**바꾼 이유.** 가\n\n**배운 것.** 나\n\n**다시 하지 않을 것.** 다')).toEqual([])
})

it('명세의 meets를 읽고, 승인한 칸의 해시는 그것 때문에 바뀌지 않는다', () => {
  const spec = (front = '') => `---\narea: 노트\ngoal: 2026-12-29-lists\n${front}---\n# 1 가\n\n**목표.** 나\n`
  const file = '.agents/specs/1-a.md'
  expect(readSpecDoc(spec('meets: G1, G3\n'), { file }).meets).toEqual(['G1', 'G3'])
  expect(readSpecDoc(spec(), { file }).meets).toEqual([])
  expect(approvedParts(spec('meets: G1\n'))).toEqual(approvedParts(spec()))
})
