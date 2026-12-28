import assert from 'node:assert/strict'
import test from 'node:test'
import { bareIcons, isBareIcon } from './icon-lines.mjs'

test('an icon without fill and stroke rules is bare', () => {
  assert.equal(isBareIcon({ fill: 'rgb(0, 0, 0)', stroke: 'none', ownFill: false }), true)
})

test('line icons and shapes with their own fill are not bare', () => {
  assert.equal(isBareIcon({ fill: 'none', stroke: 'rgb(71, 71, 68)', ownFill: false }), false)
  assert.equal(isBareIcon({ fill: 'rgb(71, 71, 68)', stroke: 'none', ownFill: false }), false)
  assert.equal(isBareIcon({ fill: 'rgb(0, 0, 0)', stroke: 'none', ownFill: true }), false)
})

test('each place is named once', async () => {
  const bad = { fill: 'rgb(0, 0, 0)', stroke: 'none', ownFill: false, at: 'div.record-part' }
  const page = { evaluate: async () => [bad, bad, { ...bad, stroke: 'rgb(1, 1, 1)', at: 'span.ico' }] }
  assert.deepEqual(await bareIcons(page), ['div.record-part'])
})
