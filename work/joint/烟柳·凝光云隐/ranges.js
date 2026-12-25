import * as T from 'three'
import {shapeWatershed,wetGround,waterfallRocks,rockBatch} from './watersheds.js'
import {random,lerp,clamp,periodicNoise,smoothstep} from './materials.js'

const {max,min,sin,cos,hypot,abs,floor,PI}=Math
const edge=840,spacing=3,segments=70,size=edge*2/spacing+1
const heights=new Float32Array(size*size)
const shorelineBed=new Map()
const crowns=new Float32Array(size*size)
const cell=(x,z)=>Math.round((z+edge)/spacing)*size+Math.round((x+edge)/spacing)

// The eastern passes are linked by suspended galleries. The western cirque
// is open to the lake and the northern reach has much taller, broken ridges.
export const summits=[
  [210,91,312,1.56],[327,91,312,1.95],[399,124,171,1.78],
  [381,107,-108,1.8],[258,139,-276,1.77],[150,116,-378,1.51],
  [-129,125,-339,1.49],[-249,125,-339,1.84],[-366,111,-183,1.64],
  [-360,86,93,1.62],[-195,84,279,1.31],[-54,61,426,1.4]
]
export const cataracts=[[-306,99,72,21],[288,121,-249,18],[390,113,198,15],[-180,117,-360,17]]
// Site footprints are shared by the masonry and the walking surface.
const plans=[
  ['gate',0,18,9],['loft',0,18,10],['outlook',0,12,8],
  ['hall',3,15,11],['spire',0,13,16],['outlook',1,11,8],
  ['gate',0,18,9],['loft',0,18,10],['hall',1,15,11],
  ['outlook',1,13,8],['pavilion',2,13,11],['spire',2,14,16]
]
export const galleriesOnRidge=[[0,1],[7,6]].map(([a,b])=>{
  const [x,h,z]=summits[a]
  const start=x+9, end=summits[b][0]-9
  return {a,b,start,end,h,z,length:end-start}
})
export const courts=summits.map(([x,h,z],i)=>{
  const [kind,turn,w,d]=plans[i]
  const dx=(turn%2?d:w)/2,dz=(turn%2?w:d)/2
  const gate=galleriesOnRidge.find(span=>span.a===i||span.b===i)
  // Leave a clear strip beyond each roof where a sword can touch down.
  const forecourt=kind==='spire'?7.5:kind==='hall'?4.7:kind==='pavilion'?5.22:0
  const path=gate ? (gate.a===i?5.76:-5.76) : 0
  const dropX=x+path+Math.round(sin(turn*PI/2))*forecourt
  const dropZ=z+Math.round(cos(turn*PI/2))*forecourt
  return {x,y:h+.055,z,kind,turn,w,d,dx,dz,dropX,dropZ}
})
export function deckLevel(span,t){
  return span.h+.055-8.65*sin(PI*t)
}
export function galleryAt(x,z,margin=0){
  return galleriesOnRidge.find(s=>abs(z-s.z)<=1.83+margin && x>=s.start-margin && x<=s.end+margin)
}
export function bridgeDeck(x,z){
  const span=galleryAt(x,z)
  return span ? deckLevel(span,(x-span.start)/span.length) : -10
}

// Survey lines for the water running out of the town. The side valleys
// meet the two lower falls at their pools. Widths are bank radii in metres.
const waterways=[
  [[0,68,7],[2,98,11],[-6,133,15],[-23,164,24],[-14,205,28],
    [11,237,38],[2,273,46],[-26,301,55],[-37,339,68],[-14,372,47],[5,420,33],[21,469,19]],
  [[-300,141,9],[-293,168,16],[-242,192,25],[-192,208,26],[-151,202,28],
    [-123,216,18],[-94,260,23],[-42,293,26]],
  [[326,221,9],[297,226,14],[266,248,20],[240,251,26],[193,234,18],
    [167,237,23],[124,265,32],[69,279,24],[18,264,30]],
  [[-41,329,36],[-95,363,32],[-112,397,25],[-105,431,17],[-71,461,19],[-17,474,26],[22,469,19]]
]
const reaches=[]
for(const course of waterways){
  for(let i=1;i<course.length;i++){
    const [a,b,r]=course[i-1], [x,z,w]=course[i]
    const dx=x-a,dz=z-b
    const bank=max(r,w)+39
    reaches.push({a,b,r,dx,dz,dw:w-r,inv:1/(dx*dx+dz*dz),
      x0:min(a,x)-bank,x1:max(a,x)+bank,z0:min(b,z)-bank,z1:max(b,z)+bank})
  }
}
export function bankDistance(x,z){
  let edge=60
  for(const k of reaches){
    if(z<k.z0||z>k.z1||x<k.x0||x>k.x1)continue
    const u=x-k.a,v=z-k.b
    const t=clamp((u*k.dx+v*k.dz)*k.inv,0,1)
    edge=min(edge,hypot(u-t*k.dx,v-t*k.dz)-k.r-k.dw*t)
  }
  return edge
}
export function lakeBed(x,z,h){
  if(z<62 || z>525 || x< -348 || x>373)return h
  const distance=bankDistance(x,z)
  if(distance>36)return h
  const meander=sin(x*.117+z*.041)+.63*sin(z*.139-x*.07)+.36*cos(x*.32+z*.15)
  const edge=distance+meander*(1.4+1.64*smoothstep(z,105,205))
  const shore=-5.1+1.04*meander+8.6*smoothstep(edge,-7,5)+6.7*smoothstep(edge,3,18)
  const reach=smoothstep(z,62,81)*(1-smoothstep(edge,4,28))
  let y=lerp(h,min(h,shore),reach)
  // Two wooded outcrops break the expanse without severing the low pass.
  if(z>280 && z<401){
    const islet=min(hypot((x+57)*.78,z-324),hypot(x+9,(z-363)*.62)+3)
    y=max(y,-5+(20+2.7*meander)*(1-smoothstep(islet+meander,.6,17)))
  }
  return y
}

// Water-worn shelves at the foot of the lake pagoda. Keep the dry
// landing space below the trees, just above the high water mark.
function pagodaShore(x,z,h,flute){
  // Split the tall island into buttresses and shelves. Sample the same
  // relief for planting, flight clearance and the rendered triangles.
  const dx=x+54,dz=z-426
  const radius=hypot(dx,dz)
  const face=smoothstep(radius,12,19)*(1-smoothstep(radius,29,33))
    *smoothstep(h,2,8)*(1-smoothstep(h,51,60))
  const angle=Math.atan2(dz,dx)
  const ribs=sin(angle*9+.26*flute)+.66*sin(angle*15+.74)
  const step=h+3.8*ribs*face
  h=step+face*(1.62*sin(step*.51+angle*2)+.86*sin(step*.28+1.8))
  const north=hypot((x+72)/8.1,(z-396)/5.1)
  const south=hypot((x+52)/10.6,(z-451.5)/3.68)
  const distance=min(north,south)
  const level=1.12+flute*.38+.18*sin(.4*x+.6*z)
  return lerp(level,h,smoothstep(distance,.76,1.34))
}

export function seedRanges(){
  shorelineBed.clear()
  const rng=random(71465)
  const mass=periodicNoise(size,11,160)
  const flutes=periodicNoise(size,43,652)
  const fractures=periodicNoise(size,127,2013)
  const radii=new Float32Array(size*size)
  for(let i=0;i<heights.length;i++){
    const x=i%size*spacing-edge,z=floor(i/size)*spacing-edge
    const r=hypot(x,z)
    radii[i]=r
    const lake=smoothstep(z,50,267)
    heights[i]=-6+mass[i]*40+flutes[i]*16+fractures[i]*5+11*(1-lake)
  }
  function peak(cx,cz,w,d,h,angle){
    const c=cos(angle),s=sin(angle)
    const extent=1.75*max(w,d)
    const ix=max(0,floor((cx-extent+edge)/spacing)),iz=max(0,floor((cz-extent+edge)/spacing))
    const aspect=rng()
    for(let b=iz;b<size&&b*spacing-edge<cz+extent;b++){
      const dz=b*spacing-edge-cz
      for(let a=ix;a<size&&a*spacing-edge<cx+extent;a++){
        const dx=a*spacing-edge-cx
        const i=b*size+a
        const u=(dx*c+dz*s)/w,v=(dz*c-dx*s)/d
        const r=hypot(u,v)+flutes[i]*.204+fractures[i]*.132+.056*sin(dx*.58+dz*.33)
        const crest=1-smoothstep(r,.27,.79+.32*aspect)
        const talus=1-smoothstep(r,.31,1.7)
        const high=h*(.63*crest+.37*talus)
        const variation=flutes[i]*14+fractures[i]*11+mass[i]*21
        heights[i]=max(heights[i],high+variation-6)
      }
    }
  }
  for(let i=0;i<166;i++){
    const bearing=2*PI*rng(),r=229+543*rng()
    const x=cos(bearing)*r,z=sin(bearing)*r
    if(max(abs(x),abs(z))<218)continue
    const elevation=lerp(89,154,smoothstep(r,226,593))*(.62+.53*rng())
    const gap=1-.7*smoothstep(z,154,354)*(1-smoothstep(abs(x),87,202))
    const h=elevation*gap
    const w=33+43*rng(),d=w*(.61+.51*rng())
    peak(x,z,w,d,h,bearing)
    for(let j=0;j<6;j++){
      const a=rng()*6.28
      const side=(.43+.95*rng())*w
      const scale=15+23*rng()
      peak(x+side*sin(a),z+side*cos(a),scale,scale*(.7+.52*rng()),min(3.68*scale,h*(.46+.57*rng())),a)
    }
  }
  for(const [x,h,z] of summits)peak(x,z,43,38,h+1,.32)
  for(const [x,h,z] of cataracts)peak(x,z-10,56,41,h+10,.16)
  for(let i=0;i<heights.length;i++){
    const x=i%size*spacing-edge,z=floor(i/size)*spacing-edge
    let y=lakeBed(x,z,heights[i])
    // Open the low saddle west of the bell ridge to the morning sky.
    const pass=smoothstep(-z,168,206)*(1-smoothstep(-z,288,335))*
      (1-smoothstep(abs(x+26),32,72))
    y-=max(0,y-26)*.79*pass
    for(const [cx,h,cz,scale] of summits){
      if(abs(x-cx)>=40||abs(z-cz)>=40)continue
      const dist=hypot(x-cx,z-cz)
      const shoulder=smoothstep(dist,8+scale*2.2,32+flutes[i]*7)
      y=lerp(h,y,shoulder)
    }
    for(const span of galleriesOnRidge){
      const width=abs(z-span.z)
      const inset=min(x-span.start,span.end-x)
      if(inset<=0||width>35)continue
      const notch=1-smoothstep(width,5.8,34)
      const depth=2.25*min(inset/3,1)+(65-17*mass[i])*smoothstep(inset,3,30)
      y=lerp(y,min(y,span.h-depth),notch)
    }
    y=shapeWatershed(x,z,y,cataracts,flutes[i],fractures[i])
    const distant=smoothstep(radii[i],715,835)
    heights[i]=lerp(min(y,204),-12,distant)
    if(x> -85 && x< -36 && z>388 && z<457){
      shorelineBed.set(i,heights[i])
      heights[i]=pagodaShore(x,z,heights[i],flutes[i])
    }
  }
}

function sampleGrid(grid,x,z){
  const u=clamp((x+edge)/spacing,0,size-1.001),v=clamp((z+edge)/spacing,0,size-1.001)
  const a=floor(u),b=floor(v),i=b*size+a
  const dx=u-a,dz=v-b
  if(dx+dz<=1)return grid[i]+(grid[i+1]-grid[i])*dx+(grid[i+size]-grid[i])*dz
  return grid[i+size+1]+(grid[i+size]-grid[i+size+1])*(1-dx)+(grid[i+1]-grid[i+size+1])*(1-dz)
}

export const rangeHeight=(x,z)=>sampleGrid(heights,x,z)
export const canopyHeight=(x,z)=>max(abs(x),abs(z))>206 ? sampleGrid(crowns,x,z) : 0

export function buildRanges(scene,material){
  waterfallRocks(scene,material,cataracts,rangeHeight)
  const ledges=rockBatch(0,0,random(2702))
  for(const [type,x,y,z,size,,a] of islandTrees()){
    if(type>2)continue
    const w=size*.24
    ledges.rock(x-.46*cos(a),y-.16*w,z-.46*sin(a),w*1.28,.58*w,w)
    ledges.rock(x-.84*cos(a),y-1.56*w,z-.84*sin(a),w*.97,1.8*w,w*.84)
  }
  ledges.finish(scene,material)
  const rng=random(918)
  for(let a=-4;a<4;a++)for(let b=-4;b<4;b++){
    if((a===-1||a===0)&&(b===-1||b===0))continue
    const tile=new T.PlaneGeometry(210,210,segments,segments)
    tile.rotateX(-PI/2)
    tile.translate(a*210+105,0,b*210+105)
    const p=tile.attributes.position,colors=[]
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),h=heights[cell(x,z)]
      p.setY(i,h)
      const variation=.83+.22*sin(.085*x+1.8*sin(.033*z))+.085*cos(z*.18)+.13*rng()
      const tint=variation*(.49+.52*smoothstep(h,-2,6))
      colors.push(tint,tint*1.054,tint*1.024)
    }
    tile.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    tile.computeVertexNormals()
    // Share seam normals between adjacent terrain chunks.
    for(let i=0;i<p.count;i++){
      if(i%(segments+1)!==0&&i%(segments+1)!==segments&&i>segments&&i<p.count-segments-1)continue
      const x=p.getX(i),z=p.getZ(i)
      const n=new T.Vector3(rangeHeight(x-3,z)-rangeHeight(x+3,z),6,rangeHeight(x,z-3)-rangeHeight(x,z+3)).normalize()
      tile.attributes.normal.setXYZ(i,n.x,n.y,n.z)
    }
    const region=new T.Mesh(tile,material)
    region.receiveShadow=true
    scene.add(region)
  }
}

function clearSummit(x,z,y,radius){
  if(wetGround(x,z,cataracts))return false
  if(y<16 && (hypot(x+72,z-396)<7+radius || hypot(x+52,z-452)<8+radius))return false
  for(const [cx,h,cz] of summits){
    const dx=x-cx,dz=z-cz
    if(abs(dx)>43||abs(dz)>43)continue
    if(y>=h-19 && hypot(dx,dz)<11+radius*.78)return false
    if(y>=h-12 && (abs(dz)<5+radius*.58 || abs(dx)<5+radius*.64))return false
  }
  const span=galleryAt(x,z,radius+3.75)
  if(span && y+radius*2>span.h-10)return false
  return true
}

function* islandTrees(){
  // Pines cling to cracks between the ledges rather than ringing the summit.
  const ledges=random(682)
  for(const angle of [-3.06,-2.48,-1.96,-1.37,-.55,.83,1.38,2.57]){
    const reach=16.8+8.3*ledges()
    for(let i=0;i<22;i++){
      const a=angle+.38*(ledges()-.5)
      const r=reach+4.8*(ledges()-.5)
      const x=-54+cos(a)*r,z=426+sin(a)*r,h=rangeHeight(x,z)
      if(h<5.5||h>52)continue
      const pine=i%9===0
      const size=pine ? 4.2+3.7*ledges() : 1.6+1.93*ledges()
      yield [pine?1+i%2:3+i%2,x,h-size*(pine?.11:.29),z,size,
        1.33+.48*ledges(),a,i%2?1:-1,i%3 ? 0x9f9b71 : 0xc6af72]
    }
  }
}

// Plant on the flanks of the courts, beyond the paths. Overlook plants sit
// behind the bench to keep the downhill view open at a traveller's eye level.
function gardens(tree,stones){
  for(const plant of islandTrees())tree(...plant)
  // Small clusters root the marker lamps at the base of the pagoda.
  // Leave the middle of each landing clear for walking and turning.
  const moss=random(526)
  for(const [x,z] of [[-66,398.5],[-75,398.1],[-77.4,394.7],[-56.4,450.3],[-44.4,450.2]]){
    for(let i=0;i<14;i++){
      const a=x+3.6*(moss()-.5),b=z+1.4*(moss()-.5),y=rangeHeight(a,b)
      const size=.35+.81*moss()
      if(i%3===1)stones.push([a,y-.18,b,size,.53*size,.81*size,moss()*3,0x9c9982,moss()*.42])
      else tree(3+i%2,a,y-size*.36,b,1.07*size,1.54,moss()*3,1,i%3?0x9ca471:0xb7bc78)
    }
  }
  const rng=random(32473)
  for(const {x,z,w,d,kind,turn} of courts){
    const sx=Math.round(sin(turn*PI/2)),sz=Math.round(cos(turn*PI/2))
    const autumn=x>150&&z>0
    const side=rng()>.5?1:-1
    for(let i=0;i<4;i++){
      const a=i%2===0?side:-side,b=i<2?-1:1
      const u=a*(w*.5+.9+rng()*2.62)
      const v=b*(d*.5+1.22+rng()*2.35)
      const px=x+u*sz+v*sx,pz=z+v*sz-u*sx
      const h=rangeHeight(px,pz)
      const pine=i===0 || i===3&&kind!=='outlook' || i===1&&kind==='spire'
      if(pine){
        const size=(i===0?7.7:4.2)+2.9*rng()
        const tint=autumn&&i===0?0xf19a49:0xb9b993
        tree(i===0?1:2,px,h-.25,pz,size,1.2,rng()*3,side,tint)
      }
      for(let j=0;j<10;j++){
        const offset=j*.56-2.3
        const a=px+sz*offset+sx*(rng()-.5)*2.2
        const b=pz-sx*offset+sz*(rng()-.5)*2.2
        const y=rangeHeight(a,b)
        const r=(.72+1.1*rng())*(pine?1:.74)
        if(j%3===0)stones.push([a,y-.22,b,r,r*.68,r*.78,rng()*3,0x938d7a,rng()*.56])
        else tree(3+j%2,a,y-r*.47,b,1.39*r,1.68,rng()*3,1,autumn&&j===4?0xf19e49:0xb9bf79)
      }
    }
    // Ground cover hugs the broken rim, with gaps on the walking axes.
    for(let i=0;i<54;i++){
      const angle=rng()*2*PI,r=11+rng()*6
      const u=cos(angle)*r,v=sin(angle)*r
      if(abs(u)<3.6 || abs(v)<3.6)continue
      if(abs(u)<w*.5+1 && abs(v)<d*.5+1)continue
      const px=x+u*sz+v*sx,pz=z+v*sz-u*sx
      const h=rangeHeight(px,pz)
      if(h<1 || wetGround(px,pz,cataracts))continue
      const m=.46+1.34*rng()
      tree(3+i%2,px,h-m*.39,pz,m,1.81,rng()*3,side,autumn&&rng()<.24?0xc18b53:0xafb87b)
    }
  }
}

export function mountainForest(plant,stones){
  crowns.set(heights)
  // Use the same tree positions for clearance and rendering. Rasterise the
  // main crowns once, so flight prediction never has to search the forest.
  function tree(type,x,y,z,h,aspect,turn,mirror,shade){
    plant(type,x,y,z,h,aspect,turn,mirror,shade)
    if(h<3.8 || hypot(x,z)>545)return
    const radius=h*aspect*.36
    for(let a=Math.floor((x-radius)/spacing);a<=Math.ceil((x+radius)/spacing);a++){
      const dx=a*spacing-x
      for(let b=Math.floor((z-radius)/spacing);b<=Math.ceil((z+radius)/spacing);b++){
        const dz=b*spacing-z
        const falloff=smoothstep(dx*dx+dz*dz,radius*radius*.18,(radius+2)**2)
        const index=cell(a*spacing,b*spacing)
        crowns[index]=max(crowns[index],lerp(y+h,heights[index],falloff))
      }
    }
  }
  gardens(tree,stones)
  // Preserve the seeded planting sequence beyond the two reshaped banks.
  // Choose species on the natural slopes, then place roots on the final mesh.
  const bed=heights.slice()
  for(const [i,h] of shorelineBed)bed[i]=h
  const slope=(x,z)=>sampleGrid(bed,x,z)
  const rng=random(2717)
  for(let i=0;i<33700;i++){
    const x=(rng()-.5)*1310,z=(rng()-.5)*1310
    if(max(abs(x),abs(z))<207||hypot(x,z)>655)continue
    const y=slope(x,z)
    if(y<1.6||summits.some(([a,,b])=>hypot(x-a,z-b)<9.8))continue
    const exposure=abs(slope(x+2,z)-slope(x-2,z))+abs(slope(x,z-2)-slope(x,z+2))
    if(exposure>16.5||rng()>.88)continue
    const pine=y>73||rng()<.36
    const type=(pine?1:3)+(rng()<.47?1:0)
    const scale=(pine?6.1:10.4)*(1+rng())*(1-.34*smoothstep(y,87,185))
    const shade=x>155&&z>140&&sin(x*.092+z*.021)>.48?
      [0xe7a059,0xd17440,0xeabd78]:[0x99a386,0xbec195,0x8d9974,0x9fb28f]
    const aspect=1+rng()*.69, angle=rng()*PI, mirror=rng()<.5?-1:1
    const tint=shade[floor(rng()*shade.length)]
    const root=rangeHeight(x,z)
    if(root<1.6||!clearSummit(x,z,root,scale*aspect*.53))continue
    tree(type,x,root-(pine?.55:scale*.15),z,scale,aspect,angle,mirror,tint)
  }
  for(let z=-669;z<670;z+=6)for(let x=-669;x<670;x+=6){
    if(max(abs(x),abs(z))<215||abs(x)+abs(z)>968)continue
    const h=rangeHeight(x,z)
    if(h<42||summits.some(([a,,b])=>hypot(x-a,z-b)<12))continue
    if(h<max(rangeHeight(x-6,z),rangeHeight(x+6,z),rangeHeight(x,z-6),rangeHeight(x,z+6)))continue
    if(!clearSummit(x,z,h,11))continue
    tree(rng()>.47?1:2,x,h-.8,z,7+7*rng(),1.1+rng()*.4,rng()*PI,1,0xadb290)
    tree(3,x,h-3,z,10+9*rng(),1.7,rng()*PI,1,0x729175)
  }
}

export function outerMist(banks){
  const rng=random(4921)
  for(let i=0;i<618;i++){
    const r=194+555*rng(),angle=rng()*2*PI
    const x=r*sin(angle),z=r*cos(angle)
    const y=23+44*rng()+14*sin(x*.032-z*.009)
    const width=52+115*rng(),height=13+32*rng()
    if(z>110&&bankDistance(x,z)<23)continue
    if(summits.some(([a,h,b])=>hypot(x-a,z-b)<width*.48 && y+height*.51>h-6))continue
    if(cataracts.some(([a,,b])=>abs(a-x)<width*.46&&abs(z-b-22)<63))continue
    banks.push([x,y,z,width,height,1])
  }
}
