/** How long each step of starting the server took, for one line in the log (server.ts). The first step counts from the start of the process */
export function startSteps(now: () => number = () => performance.now()) {
  const steps: { name: string; ms: number }[] = []
  let last = 0
  return {
    /** The step that ends now */
    done(name: string): void { const at = now(); steps.push({ name, ms: at - last }); last = at },
    line: (): string => `켜는 데 ${Math.round(last)}ms: ${steps.map((s) => `${s.name} ${Math.round(s.ms)}`).join(' · ')}`,
  }
}
