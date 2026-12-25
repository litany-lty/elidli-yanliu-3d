// The 100STYLE Dataset — Ian Mason, https://www.ianxmason.com/100style/
// CC BY 4.0 https://creativecommons.org/licenses/by/4.0/
// Neutral_FW, Neutral_FR and Neutral_ID were trimmed, retargeted, resampled
// and blended with this character's footing and performance animation.
import poses from './art/locomotion.json' with {type:'json'}

function sample(output, start, count, frame) {
  const index = Math.floor(frame)
  const first = poses[start + index % count]
  const next = poses[start + (index + 1) % count]
  const fraction = frame - index
  for (let i = 0; i < output.length; i++) {
    output[i] = (first[i] + fraction * (next[i] - first[i])) / 32000
  }
}

function limbs() {
  return {swing: 0, spread: 0, bend: 0, wrist: 0, pitch: 0, sole: 0, clearance: 0}
}

export function createLocomotion() {
  const walking = new Float32Array(24)
  const running = new Float32Array(24)
  const idle = new Float32Array(24)
  const pose = {left: limbs(), right: limbs()}

  // Two strides preserve asymmetry between successive steps. Phase follows
  // distance. Both speeds have the same heel strikes and alternating support.
  return function evaluate(time, cycle, strideWeight, run, stillness) {
    sample(walking, 0, 128, cycle * 64)
    sample(running, 128, 128, cycle * 64)
    sample(idle, 256, 512, time * 512 / 12)
    function stride(i) {
      return walking[i] + run * (running[i] - walking[i])
    }
    function mix(i) {
      return strideWeight * stride(i) + stillness * idle[i]
    }
    pose.shift = mix(0)
    pose.rise = mix(1)
    pose.twist = mix(2)
    pose.roll = mix(3)
    pose.chestPitch = mix(4)
    pose.chestYaw = mix(5)
    pose.chestRoll = mix(6)
    pose.nod = mix(7)
    pose.look = mix(8)
    pose.tilt = mix(9)
    function side(part, i) {
      part.swing = mix(i)
      part.spread = mix(i + 1)
      part.bend = mix(i + 2)
      part.wrist = mix(i + 3)
      part.pitch = strideWeight * stride(i + 4)
      part.sole = stride(i + 5)
      part.clearance = strideWeight * stride(i + 6)
    }
    side(pose.left, 10)
    side(pose.right, 17)
    return pose
  }
}
