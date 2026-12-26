import { expect, it } from 'vitest'
import { fileSize } from './fileSize'

it('바이트를 단위에 맞춰 적는다', () => {
  expect([0, 1023, 1536, 5 * 1024 ** 2, 3 * 1024 ** 3, 2048 * 1024 ** 3].map(fileSize)).toEqual(['0 B', '1023 B', '1.5 KB', '5.0 MB', '3.0 GB', '2048.0 GB'])
})
