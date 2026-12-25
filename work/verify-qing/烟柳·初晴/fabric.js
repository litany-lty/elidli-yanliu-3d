// Damped motion of a strip of fabric in its attachment frame. Each row has
// one set of integration coefficients, shared by all folds across its width.
// Integrate the spring analytically so a slow frame cannot amplify motion.
export function fabricMotion(length) {
  const offset = new Float32Array(length)
  const velocity = new Float32Array(length)
  let keep, inertia, spring, damping

  function row(dt, frequency, drag) {
    if (dt === 0) {
      keep = inertia = spring = damping = 0
      return
    }
    const decay = Math.exp(-drag * frequency * dt)
    const rate = frequency * Math.sqrt(1 - drag * drag)
    const wave = decay * Math.sin(rate * dt) / rate
    const end = decay * Math.cos(rate * dt)
    keep = end + frequency * drag * wave
    inertia = wave
    spring = -frequency * frequency * wave
    damping = end - frequency * drag * wave
  }

  function follow(i, target) {
    const error = offset[i] - target
    const speed = velocity[i]
    velocity[i] = spring * error + damping * speed
    offset[i] = target + keep * error + inertia * speed
    return offset[i]
  }
  return {row, follow}
}
