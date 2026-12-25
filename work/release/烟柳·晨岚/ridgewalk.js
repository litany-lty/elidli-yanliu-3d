import {Uint8BufferAttribute,Vector4} from 'three'
import {lampHalos} from './atmosphere.js'
import {courts, galleriesOnRidge, deckLevel, rangeHeight} from './ranges.js'
import {overlook, pathX, pathY, trailEnd, teaIsle, ferry, ferryX, ferryY, pierEdge} from './ground.js'
import {Architecture, roof, lantern, bracket, stonePost, terraceRail, votiveStoneLamp, bench,
  ink, beamWood, teak, plaster, ashlar, brass, teapot, glazed, jug} from './town.js'
import {random} from './materials.js'

const sides = [-1, 1]
const timbers = [0x8f7052, 0x866747, 0x795c43, 0x8a6850, 0x856a52]
const slabs = [0x88877b, 0x979589, 0x929186, 0x98988e, 0x898b81]

function paving(g, width, depth) {
  const rows = Math.round(depth / .87)
  const cols = Math.round(width / 1.65)
  const w = width / cols, d = depth / rows
  const rng = random(Math.round(100 * width + depth))
  g.box('stone', 0x585851, 0, -.295, 0, width, .55, depth)
  for (let row = 0; row < rows; row++) {
    const z = -depth / 2 + (row + .5) * d
    const stagger = (row % 2) * .5
    for (let j = 0; j < cols + stagger; j++) {
      const a = Math.max(0, j - stagger), b = Math.min(cols, j + 1 - stagger)
      const left = (a - cols / 2) * w + .009, right = (b - cols / 2) * w - .009
      const near = z + d/2 - .008, far = z - d/2 + .008
      const stone = slabs[Math.floor(rng() * slabs.length)]
      const edge = Math.min(row, rows-row-1) === 0 || a === 0 || b === cols
      g.quad('stone', stone, [left, 0, near], [right, 0, near], [right, 0, far],
        [left, 0, far], (b-a)*w*.85, d*.85, edge ? .74 : .96)
    }
  }
}

// The last apron turns east to face the water. Its south railing leaves
// the entire last course of the path free for a diagonal approach.
function bankWalk(g) {
  const edge = (z, dx) => [pathX(z) + dx, pathY(z) + .048, z]
  g.frame(0, 0, 0)
  const length = (-trailEnd - 43.5) / 24
  for (let i = 0; i < 24; i++) {
    const a = -43.5 - i * length, b = a - length
    const split = .33 * Math.sin(i * 1.42)
    for (const side of sides) {
      const l = side < 0 ? -1.41 : split + .009
      const r = side < 0 ? split - .009 : 1.41
      g.quad('stone', slabs[(i * 3 + side + 1) % slabs.length],
        edge(a - .009, l), edge(a - .009, r), edge(b + .009, r), edge(b + .009, l), 1.28, .62)
      const [x, y] = edge(a, side * 1.51)
      const [u, v] = edge(b, side * 1.51)
      g.beam('stone', ashlar, [x, y - .044, a], [u, v - .044, b], .14, .18)
    }
  }
  for (const z of [-46, -50, -54, -57.7]) {
    g.frame(pathX(z), pathY(z), z)
    const side = z === -50 || z === -57.7 ? -1 : 1
    if (side < 0) votiveStoneLamp(g, side * 1.87, 0)
    else {
      stonePost(g, side * 1.57, .015, 0, .64, .26, false)
      g.block(side * 1.57, 0, 0, .32, .82, .32)
    }
  }
  const {x, y, z, w, d} = overlook
  g.frame(x, y + .048, z)
  paving(g, w, d)
  terraceRail(g, -5.16, -3.19, 5.16, -3.19)
  terraceRail(g, 5.16, -2.92, 5.16, 3.14)
  terraceRail(g, -1, 3.14, 4.89, 3.14)
  votiveStoneLamp(g, -4.56, -2.32)
  votiveStoneLamp(g, 4.28, 2.27)
  bench(g, 1.32, 2.42, 3.3, .55, .48)
  g.block(1.32, 0, 2.42, 3.3, .48, .55)
}

function waterWalk(g) {
  const rng = random(27109)
  const {start, end, half, berth} = ferry
  g.frame(0, 0, 0)
  // Each run begins at a change in width so the boat apron shares the
  // stair-free route to the tea house without overlapping the walking deck.
  const posts = [start,58.75,61,64,67,70,73,76,79,82,85,end]
  for (let i = 1; i < posts.length; i++) {
    const a = posts[i-1], b = posts[i]
    const wide = pierEdge((a+b)/2) === berth
    const bank = z => wide ? berth : ferryX(z) + half
    const n = Math.round((b-a) / .32)
    for (let j = 0; j < n; j++) {
      const z0 = a + (b-a)*j/n + .006, z1 = a + (b-a)*(j+1)/n - .006
      const l = ferryX(z0)-half, r = bank(z0), u = ferryX(z1)-half, v = bank(z1)
      const y = ferryY(z0), h = ferryY(z1)
      g.quad('wood', timbers[Math.floor(rng()*timbers.length)],
        [l,y,z0], [u,h,z1], [v,h,z1], [r,y,z0], .32, (r-l)*.57)
      g.quad('wood', ink, [u,h,z1], [u,h-.125,z1], [v,h-.125,z1], [v,h,z1])
      for(const pin of [(l+u)/2+.212,(r+v)/2-.212]){
        g.lathe('bronze',0x5a4736,pin,(y+h)/2-.003,(z0+z1)/2,[[0,.021],[.009,.02],[.012,.011]],6)
      }
    }
    for (const side of sides) {
      const edge = z => side < 0 ? ferryX(z)-half : bank(z)
      const along = (height, w, color, inset) => g.beam('wood',color,
        [edge(a)-side*inset,ferryY(a)+height,a], [edge(b)-side*inset,ferryY(b)+height,b], w)
      along(-.16, .301, beamWood, .14)
      if (side > 0 && wide) continue
      along(.37, .083, beamWood, .076)
      along(.817, .117, teak, .076)
    }
  }
  for (const z of posts) {
    const y = ferryY(z)
    g.box('wood', ink, ferryX(z), y-.31, z, 4.11, .23, .24)
    for (const side of sides) {
      const dock = side > 0 && z>=61 && z<=67
      const x = dock ? berth+.071 : ferryX(z)+side*(half-.076)
      const tall = side < 0 ? z===58.75||z===76 : z===67||z===82
      const top = tall ? 2.73 : dock ? .48 : .998
      g.lathe('wood', beamWood, x,-3.4,z, [[0,.15],[y+3.4,.132],[y+top+3.4,.098]], 8)
      g.lathe('bronze', 0x8d7352, x,y+top-.115,z, [[0,.113],[.14,.118],[.175,.046]], 8)
      g.lathe('wood',0x9a7044,x,y+.28,z,[[0,.147],[.026,.15],[.069,.137]],10,false)
      if(!dock)g.beam('wood',teak,[x,y+.32,z],[x,y+.81,z+side*.41],.052,.057)
      if (tall) {
        g.box('wood', teak,x+side*.28,y+2.56,z,.917,.095,.12)
        g.beam('wood',beamWood,[x,y+2.19,z],[x+side*.47,y+2.56,z],.086)
        lantern(g,x+side*.545,y+2.51,z,1.18)
      }
      if (dock) {
        g.box('wood', beamWood, x-.91,y-.247,z,2.24,.18,.274)
        for (let j=0;j<3;j++) g.lathe('wood', 0x97795a, x,y+.12+j*.044,z,[[0,.137],[.039,.14]],10)
        if (z!==64) g.beam('wood',0x836744,[x,y+.153,z],
          [ferry.boatX-.56,.33,ferry.boatZ+(z<64?-2.37:2.39)],.038)
      }
    }
  }
  for (const z of [61,67]) {
    g.box('wood', beamWood,-6.32,1.105,z,2.02,.22,.18)
    g.box('wood', beamWood,-7.41,1.64,z,.18,.963,.18)
  }
}

// The moon window looks straight through the screen. Both banks see
// the same mountains and passing clouds through the opening.
function moonScreen(g) {
  const z = -2.44, radius = 1.35
  const at = (i, r, depth) => {
    const angle = i*Math.PI/24
    const a = Math.cos(angle), b = Math.sin(angle)
    const scale = r || 1.86/Math.max(Math.abs(a),Math.abs(b))
    return [a*scale,1.93 + b*scale,depth]
  }
  for (const side of sides) {
    const face = z + side*.1
    const panel = points => g.face('wall', plaster, points,
      points.flatMap(([x,y])=>[x*.137+.5, .174+.169*y]), .91)
    for (let i = 0; i < 48; i++) {
      panel([at(i,radius,face), at(i,0,face), at(i+1,0,face), at(i+1,radius,face)])
      g.beam('wood', ink, at(i,radius,face), at(i+1,radius,face), .14,.135,1,false)
      g.beam('wood', teak, at(i,radius+.119,face), at(i+1,radius+.119,face), .043,.045,1,false)
    }
    for (const s of sides) {
      const x = s*3.46, u = s*1.86
      panel([[x,.07,face],[u,.07,face],[u,3.79,face],[x,3.79,face]])
      g.box('wood', beamWood,s*3.46,1.9,z,.17,3.8,.265)
    }
  }
  for(let i=0;i<48;i++)g.beam('wood',beamWood,at(i,radius,z),at(i+1,radius,z),.107,.21,1,false)
  g.box('wood',ink,0,.17,z,7.05,.34,.29)
  g.box('wood',teak,0,3.73,z,7.05,.25,.29)
  g.block(0,0,z,7.05,3.81,.27)
}

function teaCourt(g) {
  const {x,y,z} = teaIsle
  const floor = y+.052
  g.frame(x+1.5, floor, z)
  paving(g, 17, 14)
  terraceRail(g,8.16,-4.24,8.16,6.64)
  terraceRail(g,-8.12,6.64,7.88,6.64)
  terraceRail(g,-8.12,-6.66,2.48,-6.66)
  votiveStoneLamp(g,-4.92,-5.67)
  votiveStoneLamp(g,7.31,5.48)
  g.frame(x, floor, z)
  pavilion(g, false, true)
  moonScreen(g)
  bench(g,-1.35,.43,1.61,.81,.742)
  g.block(-1.35,0,.43,1.61,.74,.81)
  g.box('wood',0x375450,-1.33,.747,.43,1.41,.012,.59)
  for(const z of [.162,.695])g.box('wood',0xbaa77a,-1.33,.755,z,1.41,.006,.017)
  g.box('wood',ink,-1.31,.769,.43,1.031,.031,.475)
  for(let i=0;i<19;i++)g.box('wood',i%2?teak:0x976942,-1.761+i*.05,.787,.43,.044,.016,.438)
  teapot(g,-1.37,.797,.373,0xa45231)
  jug(g,-1.923,.753,.358,.091,0x609388)
  const stem=[-1.92,.927,.36]
  for(const [dx,dy,dz] of [[-.19,.35,-.05],[-.095,.48,.012],[.124,.31,.058],[.057,.43,-.032]]) {
    const tip=[stem[0]+dx,stem[1]+dy,stem[2]+dz]
    g.beam('wood',0x4e5429,stem,tip,.012,.012,.51)
    for(const side of sides) {
      const [x,y,z]=[stem[0]+dx*.65,stem[1]+dy*.65,stem[2]+dz*.65]
      g.quad('solid',side===1?0x789248:0x91ab66,[x,y,z],[x+side*.075,y+.076,z-.042],
        [x+side*.156,y+.091,z],[x+side*.074,y+.018,z+.04])
    }
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      const petal=(w,d)=>[tip[0]+Math.cos(a)*d-Math.sin(a)*w,tip[1]+d*(.76+.49*Math.sin(a)),tip[2]+Math.sin(a)*d+Math.cos(a)*w]
      g.quad('solid',i%2 ? 0xffb199 : 0xffe4da,tip,petal(.04,.055),petal(0,.088),petal(-.04,.055))
    }
    g.lathe('solid',0xe7b364,tip[0],tip[1],tip[2],[[0,.012],[.023,.009]],7)
  }
  for (const side of sides) {
    const cx = -1.3+side*.31
    glazed(g,cx,.795,.547,0x659082,[[0,.062],[.012,.069],[.024,.108],[.031,.108],[.017,.064],[.017,0]])
    glazed(g,cx,.812,.547,0xc3d6ba,[[0,.04],[.018,.041],[.062,.069],[.084,.074],[.072,.061]])
    glazed(g,cx,.812,.547,0x964f24,[[.072,.061],[.072,0]])
    bench(g,-1.35+side*1.24,.43,.42,.42,.45)
    g.block(-1.35+side*1.24,0,.43,.42,.45,.42)
  }
}

function suspendedWalk(g, span) {
  const {start, length, z} = span
  const level = t => deckLevel(span, t)
  g.frame(start, 0, z)
  const planks = 224
  const rng = random(start + 810)
  for (let i = 0; i < planks; i++) {
    const a = (i + .021) / planks, b = (i + .979) / planks
    const tint = timbers[Math.floor(rng() * timbers.length)]
    g.beam('wood', tint, [a * length, level(a) - .072, 0], [b * length, level(b) - .072, 0], .14, 3.69 + rng() * .07)
  }
  const cable = t => 1.34 + 2.67 * (2 * t - 1) ** 2
  for (let i = 0; i <= 32; i++) {
    const t = i / 32, x = t * length, y = level(t)
    const anchor = i === 0 || i === 32
    const lamp = i % 4 === 0
    const post = anchor ? .35 : lamp ? .18 : .12
    const top = Math.max(lamp ? 2.61 : 1.21, cable(t) + .11)
    g.box('wood', ink, x, y - .26, 0, .22, .24, 4.28)
    for (const side of sides) {
      const s = 1.67 * side
      if (i > 0) {
        const a = (i - 1) / 32, prev = level(a)
        const chord = (color, u, v, w, d = w) =>
          g.beam('wood', color, [a * length, prev + u, s], [x, y + v, s], w, d, 1, false)
        chord(ink, -.23, -.23, .25, .29)
        chord(beamWood, .43, .43, .058)
        chord(teak, 1.01, 1.01, .108, .135)
        chord(0x594a36, cable(a), cable(t), .088)
      }
      g.box('wood', anchor ? 0x663d29 : beamWood, x, y + top / 2 - .07, s, post, top + .14, post, .56, 1)
      for (const height of [.17, top - .14]) g.box('bronze', brass, x, y + height, s, post + .035, .072, post + .035)
      if (lamp) {
        g.box('wood', teak, x, y + 2.48, side * 1.93, .133, .107, .89)
        g.beam('wood', beamWood, [x, y + 2.17, s], [x, y + 2.46, side * 2.06], .076)
        lantern(g, x, y + 2.45, side * 2.13, 1)
      }
      if (anchor) {
        const heel = x + (i ? 2.34 : -2.34)
        g.box('stone', ashlar, x, y + .19, s, .62, .49, .62, .62, 1)
        g.lathe('bronze', brass, x, y + top, s, [[0,.29],[.09,.23],[.19,.12],[.33,.04]], 8)
        g.beam('wood', beamWood, [heel, y + .19, s], [x, y + top - .32, s], .119)
        stonePost(g, heel, y, s, .52, .33, false)
        g.block((heel + x) / 2, y, s, 2.67, top, .42)
      }
    }
  }
}

function pavilion(g, loft, lake) {
  const w = lake ? 3.51 : 3.17, d = lake ? 2.07 : 2.65
  const h = loft ? 5.14 : 4.43
  const tint = loft ? 0x78452e : 0x654b36
  g.contact(0, 0, 2*w + 6, 2*d + 4)
  for (const side of sides) {
    g.box('wood', ink, 0, h - .44, side * d, 2*w + 1.79, .34, .32)
    g.box('wood', beamWood, side * w, h - .17, 0, .32, .33, d*2 + 1.8)
    g.box('wood', teak, 0, h - .16, side * (d + .5), 2*w + 1.83, .17, .2)
    for (const end of sides) {
      const x = end * w, z = side * d
      g.contact(x, z, 2.2, 2.2)
      g.lathe('stone', ashlar, x, 0, z, [[0,.47],[.17,.47],[.27,.34],[.44,.35],[.55,.25]], 8)
      g.lathe('wood', tint, x, .51, z, [[0,.239],[h-.71,.207]], 12)
      bracket(g, x, h - .62, z, side, 1.49)
      g.beam('wood', teak, [x, h - 1.42, z], [x - end * 1.07, h - .5, z], .163)
      g.lathe('bronze', brass, x, .56, z, [[0,.246],[.105,.246]], 12)
      lantern(g, x - end * .84, h - .23, z + side * .49, 1.3)
      g.block(x, 0, z, .78, h, .78)
    }
  }
  for (let i = -3; i <= 3; i++) g.box('wood', beamWood, i * .87, h - .09, 0, .135, .16, d * 2 + 1.96)
  g.box('wood', beamWood, 0, h + .03, 0, w * 2 + .45, .19, d * 2 + .51)
  roof(g, {y:h, z:0, w:w*2+3.57, d:d*2+3.56, rise:loft ? 1.84 : 2.49, wing:1.17, hip:1.99})
  if (loft) {
    g.box('wood', beamWood, 0, h + 1.77, 0, 4.85, 2.52, 4.24)
    for (const side of sides) {
      g.box('lattice', 0xe2b576, 0, h + 2.25, side*2.13, 4.4, 1.04, .03)
      g.box('wood', ink, 0, h + 2.88, side*2.16, 5.46, .21, .24)
    }
    roof(g, {y:h+3.02, z:0, w:7.95, d:7.3, rise:2.77, wing:1.05, hip:2.42})
    g.lathe('bronze', brass, 0, h + 5.73, 0, [[0,.29],[.43,.16],[.55,.21],[1.55,.014]], 8)
  }
  g.block(0, h - .65, 0, w*2 + 3.08, loft ? 7.9 : 3.8, d*2 + 3.07)
  if (lake) {
    bench(g, 0, -d, 4.58, .53, .52)
    g.block(0, 0, -d, 4.58, .52, .53)
  }
}

function pagoda(g, levels) {
  g.contact(0, 0, 15, 15)
  g.box('stone', ashlar, 0, .52, 0, 8.45, 1.04, 8.45, .45, 1)
  g.box('stone',0xb4afa0,0,.94,0,8.64,.17,8.64)
  g.box('stone',0x847e6c,0,.21,0,8.69,.36,8.69)
  let y = 1
  for (let i = 0; i < levels; i++) {
    const h = i ? 3.23 - .137*i : 4.17
    const w = 7.39 - .66*i, span = w + 3.54
    g.box('wall', i % 2 ? 0xc09f75 : plaster, 0, y + h/2, 0, w, h, w, .62, 1)
    for (const s of sides) {
      const a = s * (w/2 + .036)
      const eave=y+h
      const ledge=y+h*.19
      g.box('wood', ink, 0, y + h - .14, a, w + 1.42, .37, .37)
      g.box('wood', ink, a, y + h - .14, 0, .37, .37, w + 1.42)
      for(const axis of sides){
        const plank=(u,height,depth,width,rise,thick,tint)=>{
          if(axis<0)g.box('wood',tint,u,height,s*depth,width,rise,thick)
          else g.box('wood',tint,s*depth,height,u,thick,rise,width)
        }
        plank(0,y+.1,w/2+.12,w+.63,.24,.33,ink)
        plank(0,eave-.42,w/2+.17,w+.59,.12,.16,0x96673b)
        plank(0,ledge,w/2+.13,w+.57,.19,.29,beamWood)
        for(const k of [-1.5,-.5,.5,1.5]){
          plank(k*w*.294,y+h*.52,w/2+.085,.139,h*.66,.21,teak)
        }
        for(const k of [-1,0,1]){
          const u=k*w*.294
          plank(u,eave-.62,w/2+.18,w*.237,.13,.27,beamWood)
          plank(u,eave-.31,w/2+.28,.19,.41,.47,teak)
          plank(u,eave-.2,w/2+.39,.64,.14,.64,beamWood)
        }
        if(i>0){
          plank(0,ledge-.28,w/2+.51,w+1.32,.13,.31,ink)
          plank(0,ledge+.21,w/2+.56,w+1.32,.085,.13,teak)
          for(let j=-5;j<=5;j++)plank(j*(w+1.13)/10,ledge-.04,w/2+.56,.086,.55,.094,beamWood)
        }
      }
      for (const j of [-1,0,1]) {
        const c = j*w*.294
        g.box('lattice', 0xb9915c, c, y + h*.54, a, w*.198, h*.6, .11)
        g.box('lattice', 0xb9915c, a, y + h*.54, c, .11, h*.6, w*.198)
      }
      for (const j of [-1,1]) g.box('wood', beamWood, a, y + h/2, j*w/2, .38, h, .38)
    }
    roof(g, {y:y+h, z:0, w:span, d:span, rise:i===levels-1 ? 2.58 : 1.76, wing:1.04, hip:2.61, distant:true, hall:true})
    y += h + 1.12
  }
  g.lathe('bronze', brass, 0, y + 1.18, 0, [[0,.38],[.8,.3],[1,.47],[1.62,.13],[1.72,.23],[3.4,.02]], 10)
  for(let i=0;i<6;i++){
    const r=.47-.048*i
    g.lathe('bronze',i%2?brass:0xb58040,0,y+2.45+.24*i,0,[[0,r*.54],[.046,r],[.119,r*.92],[.192,r*.39]],12)
  }
  g.lathe('bronze',brass,0,y+3.8,0,[[0,.11],[.21,.18],[.32,.11],[.72,.014]],10)
  g.box('wood', ink, 0, 2.05, 3.89, 3.05, 4.1, .27)
  for (const side of sides) {
    g.box('wood', teak, side*.66, 1.85, 4.08, 1.25, 3.57, .13)
    g.box('carving', 0xb68f5e, side*.66, 2.51, 4.16, 1.08, 1.69, .06)
    g.lathe('bronze', brass, side*.23, 1.36, 4.22, [[0,.085],[.17,.085]], 8)
    lantern(g, side*1.73, 4.63, 4.27, 1.25)
  }
  g.box('wood', beamWood, 0, 4.21, 4.03, 4.07, .31, 1.19)
  g.box('wood', ink, 0, 4.53, 4.03, 3.94, .33, 1.13)
  for (let i = 0; i < 6; i++) {
    const height = (6-i) * 1.04 / 6
    g.box('stone', i%2 ? ashlar : 0xa8a492, 0, height/2, 4.38 + .327*i, 3.55, height, .32, .54, 1)
  }
  g.block(0, 0, 5.19, 3.55, 1.04, 1.97)
  g.block(0, 0, 0, 8.45, y + 4.6, 8.45)
  g.block(0, 4.55, 0, 10.9, y - 3, 10.9)
}

function retreat(g) {
  g.contact(0, -.67, 15, 11)
  g.box('stone', ashlar, 0, .24, -1, 10.72, .48, 6.48)
  g.box('wall', plaster, 0, 2.32, -1, 10.4, 3.88, 6.2, .68, 1)
  for (const side of sides) {
    g.box('wood', beamWood, 0, 3.92, -1 + 3.17 * side, 11.5, .45, .32)
    for (const dx of [-4.98,-1.38,1.38,4.98]) g.box('wood', beamWood, dx, 2.13, -1 + side * 3.14, .24, 4.07, .25)
    g.box('carving', 0xb6976f, side * 3.19, 2.18, 2.13, 2.68, 2.09, .12)
    g.box('wood', teak, side * .65, 1.95, 2.13, 1.27, 3.22, .16)
    g.box('lattice', 0xba9b72, side * .65, 2.64, 2.24, 1.03, 1.43, .11)
    lantern(g, side * 1.42, 3.89, 2.55, 1.17)
    g.box('carving', 0xc1aa87, side * 5.24, 2.18, -1, .12, 1.56, 2.36)
    g.box('wood', beamWood, side * 5.29, 1.35, -1, .23, .14, 2.75)
    for (const end of sides) g.box('wood', beamWood, side * 5.26, 2.19, -1 + end * 1.25, .17, 1.78, .14)
  }
  roof(g, {y:4.11,z:-1,w:12.97,d:8.77,rise:2.62,wing:.77,hip:0,gable:plaster})
  g.block(0, 0, -1, 10.7, 6.83, 6.57)
  g.block(0, 3.74, -1, 12.97, 2.98, 8.77)
}

const falloff = d2 => (1 - d2/36)**2 / (1 + .42*d2)

// Lamp positions and masonry are static. Bake the diffuse spill once so
// the light stays on the rail and deck as the camera moves past each post.
function lightSurfaces({material,geometry}, lamps, night) {
  if (!['wood','stone','bronze','wall'].includes(material.name)) return
  const {position,normal} = geometry.attributes
  const warmth = new Uint8BufferAttribute(position.count, 1, true)
  for (let i = 0; i < position.count; ++i) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    let energy = 0
    for (const lamp of lamps) {
      const dx = lamp[0] - x
      if (Math.abs(dx) > 6) continue
      const dy = lamp[1] - y, dz = lamp[2] - z
      const d2 = dx*dx + dy*dy + dz*dz
      if (d2 >= 36) continue
      const dot = dx*normal.getX(i) + dy*normal.getY(i) + dz*normal.getZ(i)
      const angle = .26 + .74 * Math.abs(dot) / Math.sqrt(.08 + d2)
      energy += lamp[3] * angle * falloff(d2)
    }
    warmth.setX(i, Math.min(energy,1))
  }
  geometry.setAttribute('lampEnergy', warmth)
  material.onBeforeCompile = shader => {
    shader.uniforms.lampNight = night
    shader.vertexShader = 'attribute float lampEnergy; varying float vLamp;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLamp = lampEnergy;')
    shader.fragmentShader = 'uniform float lampNight; varying float vLamp;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * vec3(2.02, .91, .274) * vLamp * lampNight;
        #include <opaque_fragment>
      `)
  }
}

export function buildPasses(scene,art,night) {
  const lamps = []
  const g = new Architecture(lamps)
  bankWalk(g)
  g.endSite()
  waterWalk(g)
  teaCourt(g)
  g.endSite()
  for (const [x,z] of [[-66.47,397.7],[-55.7,451.34]]) {
    g.frame(x,rangeHeight(x,z)-.055,z)
    votiveStoneLamp(g,0,0)
  }
  g.endSite()
  for (const span of galleriesOnRidge) {
    suspendedWalk(g, span)
    g.endSite()
  }
  for (const {kind,x,y,z,w,d,turn,dropX} of courts) {
    g.frame(x, y, z, turn)
    paving(g, w, d)
    if (kind === 'outlook') {
      terraceRail(g, -w/2 + .36, d/2 - .36, w/2 - .36, d/2 - .36)
      for (const side of sides) votiveStoneLamp(g, side * (w/2 - 1), d/2 - 1.24)
      bench(g, 0, -2, 3.6, .51, .5)
      g.block(0, 0, -2, 3.6, .5, .51)
    } else if (kind === 'spire') pagoda(g, z > 0 ? 5 : 4)
    else if (kind === 'hall') retreat(g)
    else if (kind === 'pavilion') {
      pavilion(g, false, true)
      for (const s of sides) votiveStoneLamp(g, s * 5.66, 4.3)
    } else {
      pavilion(g, kind === 'loft', false)
      // The rear of each bridge approach doubles as a shaded belvedere.
      const back = Math.sign(x - dropX)
      terraceRail(g, back*8.55, -3.65, back*8.55, 3.65)
      for (const side of sides) {
        const edge = (d/2 - .32) * side
        terraceRail(g, back*8.31, edge, back*3.45, edge)
        bench(g, 0, side*2.64, 4.74, .53, .48)
        g.block(0, 0, side*2.64, 4.74, .48, .53)
      }
    }
    g.endSite()
  }
  const glow = lamps.map(([x,y,z,size]) => [x,y,z,2.86*size,2.86*size,1])
  lampHalos(scene,art,glow,night,.137)
  const walk = g.finish(scene, '远山 · 水榭与悬桥', mesh => lightSurfaces(mesh,lamps,night))
  // Sum the light arriving at the traveller. Opposite lanterns add a soft
  // fill while a single bank lamp catches one side of the moving sleeves.
  const lantern = {value:new Vector4(0,0,0,0)}
  function lightTraveler(p) {
    const beam = lantern.value.set(0,0,0,0)
    if (night.value < .001) return
    for (const [x,y,z,power] of lamps) {
      const dx=x-p.x, dy=y-p.y-1.12, dz=z-p.z
      const d2 = dx*dx + dy*dy + dz*dz
      if (d2 >= 36) continue
      const energy = night.value * power * falloff(d2)
      const weight = energy / Math.sqrt(.08+d2)
      beam.x += weight * dx
      beam.y += weight * dy
      beam.z += weight * dz
      beam.w += energy
    }
  }
  return {...walk,lantern,lightTraveler}
}
