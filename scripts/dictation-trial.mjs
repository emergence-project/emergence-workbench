import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'

// Public references only. The scorer accepts text over stdin, never microphone access or files.
const prompts = [
  ['오늘 확인한 계산 결과를 정리하고 다음 연구 계획을 세우겠습니다.'],
  ['The fidelity of the two-qubit gate depends on laser detuning and atomic motion.', 'fidelity|two-qubit gate|laser detuning|atomic motion'],
  ['리드버그 블로케이드와 laser detuning을 비교하고, 게이트 충실도 98.5%, 시간 2.4 마이크로초를 기록해 주세요.', '리드버그 블로케이드|laser detuning', '98.5%|2.4 μs'],
  ['펄스 폭은 6.5 μs입니다.', '펄스 폭', '6.5 μs'],
  ['두 원자 사이 거리는 3.2 μm입니다.', '', '3.2 μm'],
  ['Set the frequency to 12 MHz.', 'frequency', '12 MHz'],
  ['첫 문장을 읽고 잠시 쉬었다가 다음 문장을 이어서 읽습니다.'],
  ['온도는 250 mK이고 자기장은 4 mT입니다.', '', '250 mK|4 mT'],
  ['Compare the ground state with the excited state.', 'ground state|excited state'],
  ['Rabi frequency를 바꾸면서 5 MHz에서 측정한 초기값과 8 MHz에서 얻은 결과를 같은 그래프에 그려 주세요.', 'Rabi frequency', '5 MHz|8 MHz'],
  ['위상 차이는 0.25 라디안입니다.', '', '0.25 라디안'],
  ['Read the pulse width in nanoseconds and the wavelength in nanometers. Keep both labels on the horizontal axis.', 'pulse width|nanoseconds|wavelength|nanometers'],
  ['공진 주파수를 확인한 다음 표준 편차와 평균을 구하고, 측정값의 순서가 바뀌지 않았는지 표의 첫 행과 마지막 행을 대조해 주세요.', '공진 주파수|표준 편차'],
  ['파장은 780 nm이고 시간 간격은 80 ns입니다.', '', '780 nm|80 ns'],
  ['마이너스 3.5 MHz에서 시작해 영점을 지나 플러스 3.5 MHz까지 detuning을 바꿉니다.', 'detuning', '마이너스 3.5 MHz|플러스 3.5 MHz'],
  ['Record 99.1% fidelity and a delay of 1.2 μs.', 'fidelity', '99.1%|1.2 μs'],
  ['같은 설정에서 측정을 반복하고, 처음에 기록한 기준값을 뺀 뒤 각 결과를 시간 순으로 정리합니다. 여기서 잠시 쉬겠습니다. 마지막으로 표에 빠진 값이 있는지 확인하고 다음 실험에서 바꿀 조건을 한 줄로 적어 주세요.'],
  ['Prepare two atoms in the ground state and turn on the drive. After a short pause, turn off the drive, measure the population of the excited state, and compare the result with the prediction for an isolated pair of atoms.', 'ground state|excited state'],
  ['처음에는 laser detuning을 고정하고 펄스 폭만 바꿉니다. 잠시 뒤에는 펄스 폭을 6.5 μs로 고정하고 주파수를 조절합니다. 두 조건을 비교할 때 시간과 길이의 단위가 섞이지 않도록 표의 제목을 확인해 주세요.', 'laser detuning|펄스 폭', '6.5 μs'],
  ['먼저 첫 번째 측정에서 얻은 평균을 기록해 주세요. 다음에는 양자 얽힘의 세기가 변할 때 상관 함수가 어떻게 달라지는지 살펴보고 잠시 멈춘 다음 오차 막대를 추가해 주세요. 끝으로 그래프 아래에 측정 조건과 기준 시각을 적어 주세요.', '양자 얽힘|상관 함수'],
]
const compact = s => s.normalize('NFC').replace(/\s/gu, '')
const units = s => s.normalize('NFC').replace(/\s+/gu, ' ').replaceAll('µ','μ').replaceAll('마이크로초','μs').replaceAll('마이크로미터','μm').replaceAll('메가헤르츠','MHz').replaceAll('퍼센트','%')
function distance(a, b) {
  const at = (row, index) => {
    const n = row[index]
    if (n === undefined) throw Error('Incomplete distance row')
    return n
  }
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (const ch of a) {
    const next = [at(row,0) + 1]
    for (let j = 1; j <= b.length; j++) next.push(Math.min(at(row,j)+1, at(next,j-1)+1, at(row,j-1)+Number(ch !== b[j-1])))
    row = next
  }
  return row.at(-1)
}
function score(id, text) {
  const item = prompts[id - 1]
  if (!item?.[0]) throw Error('Unknown sentence')
  const [ref, terms, values] = item
  const target = Array.from(compact(ref))
  const hits = (list, match) => {
    const items = list ? list.split('|') : []
    return [items.filter(match).length, items.length]
  }
  return {
    errors: distance(target, Array.from(compact(text))), chars: target.length,
    terms: hits(terms, term => compact(text).toLowerCase().includes(compact(term).toLowerCase())),
    values: hits(values, v => new RegExp('(?<![0-9.+−-])' + units(v).replaceAll('.', '\\.').replaceAll(' ', '\\s*') + '(?![a-zA-Z0-9])', 'u').test(units(text))),
  }
}
if (process.argv[2] === '--list') {
  prompts.forEach(([ref], i) => console.log(i+1, ref))
} else if (process.argv[2] === '--check') {
  assert.equal(prompts.length, 20)
  for (const [i,[ref]] of prompts.entries()) {
    const s = score(i+1, ref)
    assert.equal(s.errors, 0)
    for (const [ok,total] of [s.terms,s.values]) assert.equal(ok,total,String(i+1))
  }
  assert.deepEqual(score(4,'16.5 μs').values,[0,1])
  assert.deepEqual(score(4,'6.5 μm').values,[0,1])
  assert.deepEqual(score(4,'6.5 마이크로초').values,[1,1])
  assert.deepEqual(score(4,'6.5μs').values,[1,1])
  assert.deepEqual(score(4,'6.5 μsec').values,[0,1])
  assert.equal(distance(['가','나'],['가','다']),1)
  console.log('20 references and scorer checks passed')
} else {
  // No transcript, credentials, filenames or arbitrary fields in stdout or errors.
  for await (const line of createInterface({ input: process.stdin })) {
    try {
      const {id, arm, stage, text, firstMs, gapMs, finalMs, peakMiB, cold, prompt} = JSON.parse(line)
      if (!Number.isInteger(id) || id<1 || id>20 || !['A','B','C'].includes(arm)
        || !['raw','auto','choice'].includes(stage) || typeof text !== 'string' || text.length>4096
        || typeof cold !== 'boolean' || typeof prompt !== 'boolean'
        || ![firstMs,gapMs,finalMs,peakMiB].every(v => v === null || (Number.isFinite(v) && v>=0))) throw Error()
      console.log(JSON.stringify({id,arm,stage,cold,prompt,firstMs,gapMs,finalMs,peakMiB,...score(id,text)}))
    } catch { console.error('Invalid trial row'); process.exitCode = 1 }
  }
}
