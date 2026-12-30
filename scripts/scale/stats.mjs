// What the scale scripts share: the middle and the slowest of a few runs
export const RUNS = 5
const round = (n) => +n.toFixed(n < 10 ? 2 : 1)
/** @param {number[]} times */
export function midMax(times) {
  const s = [...times].sort((a, b) => a - b)
  return { mid: round(s[Math.floor(s.length / 2)] ?? NaN), max: round(s[s.length - 1] ?? NaN) }
}
/** Runs `run` RUNS times and gives the middle and slowest time in ms */
export async function timed(run, runs = RUNS) {
  const times = []
  for (let i = 0; i < runs; i++) { const t = performance.now(); await run(i); times.push(performance.now() - t) }
  return midMax(times)
}

/** Watches how long the event loop stands still. Call the returned function to stop: the longest stop in ms */
export function loopLag() {
  let last = performance.now(), max = 0
  const see = () => { const now = performance.now(); max = Math.max(max, now - last - 5); last = now }
  const timer = setInterval(see, 5)
  return () => { see(); clearInterval(timer); return max }
}
