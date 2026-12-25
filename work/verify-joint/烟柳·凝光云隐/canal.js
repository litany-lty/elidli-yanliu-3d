// Navigation follows the smooth arch. The stone mesh and shoes share its treads.
export const treadCount = 52
export const treadWidth = 20 / treadCount
export const archLevel = x => 1.2 + 3.15 * Math.cos(x * Math.PI / 20)
