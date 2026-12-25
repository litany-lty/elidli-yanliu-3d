// Storefront coordinates match the town's frame: +Z points to the canal,
// +X runs along the counter. The actor, speech and collision use one anchor.
export const stalls = [
  {id:'bao',    side:-1, z:25.21,  kind:'food',    front:11.05, offset:.34,  projection:1.03},
  {id:'tea',    side:-1, z:8.87,   kind:'tea',     front:10.99, offset:.25,  projection:.84},
  {id:'china',  side:1,  z:17.4,   kind:'pottery', front:11.03, offset:-.14, projection:.89},
  {id:'spring', side:1,  z:-17.7,  kind:'tea',     front:11.21, offset:.22,  projection:1},
  {id:'pot',    side:-1, z:-29.1,  kind:'pottery', front:11.22, offset:.08,  projection:.86},
  {id:'bun',    side:1,  z:38.24,  kind:'food',    front:11.15, offset:.29,  projection:.92},
].map(stall => ({
  ...stall,
  x: stall.side * (stall.front + .73),
  y: 1.205,
  actorZ: stall.z + stall.side * stall.offset,
  buyerX: stall.side * (stall.front - 1.04),
  buyerZ: stall.id==='bao' ? stall.z-1.02 : stall.z-stall.side*.78
}))

export const produceTables = [
  {side:-1, x:-11.05, z:17.92, top:.69, cloth:0x835031},
  {side:1, x:11.23, z:31.7, top:.76, cloth:0x486759}
]
