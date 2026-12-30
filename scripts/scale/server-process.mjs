// The real server the scale scripts start: did it end, and how to end it
/** True once the process is gone, by itself (exit code) or by a signal @param {import('node:child_process').ChildProcess} child */
export const ended = (child) => child.exitCode !== null || child.signalCode !== null

/** Ends the process and waits for it. One that is already gone sends no second `exit`, so there is nothing to wait for @param {import('node:child_process').ChildProcess} child */
export async function stop(child) {
  if (ended(child)) return
  await new Promise((r) => { child.once('exit', r); child.kill('SIGKILL') })
}
