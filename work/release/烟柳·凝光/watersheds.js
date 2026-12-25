import * as T from 'three'
import {lerp,random,smoothstep} from './materials.js'

const {abs,cos,hypot,max,min,sin}=Math

// Local distances are in metres from each lip. The shelves sit on rows of
// the three-metre terrain grid. Each outlet follows the low side of its valley.
export const courses={
  [-306]:{run:33,bend:-12,shelf:57,ledge:12,shift:3,throw:11,outlet:[6,69]},
  288:{run:28,bend:-5,shelf:39,ledge:9,shift:-3,throw:9,outlet:[-43,37]},
  390:{run:24,bend:-17,shelf:0,ledge:0,shift:0,throw:14,outlet:[-64,23]},
  [-180]:{run:32,bend:6,shelf:74,ledge:9,shift:-3,throw:12,outlet:[4,65]}
}

export function headwater(course,width,v){
  const t=min(1,max(0,-v/course.run))
  const center=course.bend*smoothstep(t,.02,.95)+1.35*sin(t*6.28)
  const radius=width*(.44-.26*t+.092*sin(t*5.3)**2)*(1-.57*smoothstep(t,.76,1.02))
  return {center,radius,rise:.021*max(0,-v)}
}

// On the upstream side the water intersects both banks and disappears
// into the source rock. The same bend is used for the mesh and footprints.
function sourceHeight(course,w,h,u,v,y,flute,crack){
  const {center,radius,rise}=headwater(course,w,v)
  const side=abs(u-center)-radius
  const back=-v-course.run
  const rim=max(side,back)+flute*1.4+crack*.87
  const bed=h+rise-.29+.08*crack
  const bank=bed+(1.38+.43*flute)*smoothstep(rim,-1,2.4)
    +(6.4+6*flute+3*crack)*smoothstep(rim,1,8)
    +(9+flute*7)*smoothstep(back,-1,6)
  return lerp(bank,y,smoothstep(rim,5,16))
}

function poolDistance(course,w,u,v){
  const depth=course.ledge+course.throw
  const dx=u-course.shift,dz=v-depth
  const length=course.outlet[1]-depth
  const across=course.outlet[0]-course.shift
  const t=max(0,min(1,(dx*across+dz*length)/(across*across+length*length)))
  const bow=sin(t*6.28)*3.6
  const creek=hypot(dx-across*t+bow,dz-length*t-bow*.65)-lerp(w*.59,6.6,t)
  const pool=hypot(dx,dz*.89)-w*.93
  return min(pool,creek)
}

export function shapeWatershed(x,z,y,cataracts,flute,crack){
  for(const [cx,h,cz,w] of cataracts){
    const u=x-cx,v=z-cz
    if(abs(u)>99||v< -58||v>102)continue
    const c=courses[cx]
    if(v<=0){
      const bank=sourceHeight(c,w,h,u,v,y,flute,crack)
      // The eastern springs emerge beside the existing pavilion terraces.
      if(cx===390)return lerp(y,bank,smoothstep(hypot(u-9,v+27),16,20))
      if(cx===288)return lerp(y,bank,smoothstep(hypot(u+30,v+27),16,20))
      return bank
    }
    const side=abs(u-c.shift*smoothstep(v,0,6))
    const ribs=flute*3.4+crack*2.3+sin(u*.71+v*.34)*1.1
    const edge=side-w*(.49+.14*smoothstep(v,0,6))+ribs*.4
    const ledge=c.shelf-.23+.11*crack+(6+ribs)*smoothstep(edge,-1,5)
    const upper=lerp(h-.28,ledge,smoothstep(v,0,5.5+crack*.62))
    const drop=smoothstep(v,c.ledge,c.ledge+5.8+crack*.68)
    const margin=poolDistance(c,w,u,v)
    const shore=margin+ribs*.83*smoothstep(margin,-5.8,1)
    const foot=-5+1.37*crack+6.8*smoothstep(shore,-4.8,1.6)
      +(3.4+flute*2)*smoothstep(shore,4,10)
    // Preserve the lower bed where the southern outlets meet the main lake.
    const gorge=lerp(upper,min(y,foot),drop)
    const wall=1-smoothstep(edge,1,14+flute*6)
    const apron=1-smoothstep(shore,5,23+flute*6)
    return lerp(y,gorge,lerp(wall,apron,drop))
  }
  return y
}

export function inHeadwater(x,z,cataracts,margin=1.65){
  for(const [cx,,cz,w] of cataracts){
    const u=x-cx,v=z-cz
    if(abs(u)>40||v< -43||v>22)continue
    const c=courses[cx]
    if(v< -c.run-margin||v>c.ledge+margin)continue
    if(v>0)return abs(u-c.shift*smoothstep(v,0,6))<w*.6+margin
    const {center,radius}=headwater(c,w,v)
    return abs(u-center)<radius+margin
  }
  return false
}

export function wetGround(x,z,cataracts){
  if(inHeadwater(x,z,cataracts,8.8))return true
  for(const [cx,,cz,w] of cataracts){
    const u=x-cx,v=z-cz
    if(abs(u)>80||v<0||v>88)continue
    const c=courses[cx]
    if(v<c.ledge+9&&abs(u-c.shift)<w*.66+5)return true
    if(v>c.ledge+4&&poolDistance(c,w,u,v)<3.3)return true
  }
  return false
}

// Crags and shingle use the same world-space stone mapping as the mountains.
export function rockBatch(cx,cz,rng){
  const source=new T.IcosahedronGeometry(1,1).attributes.position
  const facet=n=>Math.sign(n)*abs(n)**.67
  const vertices=[],colors=[]
  function rock(x,y,z,width,height,depth){
    const phase=rng()*6.28,tilt=rng()*.34-.17
    const angle=rng()*.93-.465,light=.67+.31*rng()
    for(let i=0;i<source.count;i++){
      const u=facet(source.getX(i)),v=facet(source.getY(i)),s=facet(source.getZ(i))
      const gap=.09*sin(4*u+2*s+phase)+.073*cos(phase+v*5-u*2)
      const dx=width*(u*(.94+gap)+tilt*v)
      const dz=depth*(s*(.91+gap)+v*.11)
      vertices.push(cx+x+dx*cos(angle)-dz*sin(angle),y+height*v*(.92+gap),cz+z+dx*sin(angle)+dz*cos(angle))
      const shade=light*(.82+.26*v+gap)
      colors.push(shade,shade*1.04,shade*1.07)
    }
  }
  function finish(scene,material){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.computeVertexNormals()
    const cliffs=new T.Mesh(geometry,material)
    cliffs.receiveShadow=true
    scene.add(cliffs)
  }
  return {rock,finish}
}

// Bake a mesh per valley so that a distant, hidden fall costs no draw calls.
export function waterfallRocks(scene,material,cataracts,heightAt){
  for(const [cx,h,cz,w] of cataracts){
    const c=courses[cx],rng=random(cx*179+cz)
    const {rock,finish}=rockBatch(cx,cz,rng)
    function bluff(x,y,z,width){
      for(const side of [-1,1]){
        const ridge=x+side*width*(.45+.13*rng())
        rock(ridge,y-4,z+.32,2.2+1.5*rng(),4.5,2.7)
        rock(ridge+side*1.5,y-10,z+1.9,3.1,7.1,2.66)
        for(let i=0;i<5;i++){
          const size=.58+rng()*1.43
          rock(ridge+(rng()-.5)*3.6,y-.36,z-rng()*1.2,size,size*.81,size*1.33)
        }
      }
      const split=x+width*(rng()>.5?-.2:.185)
      rock(split,y-1.48,z-.01,1.1,1.95,1.45)
      rock(split+.37,y-4.21,z+.92,1.57,3.24,1.77)
      rock(x-.34*width,y-.53,z+.32,1.31,.98,1.74)
      rock(x+.31*width,y-.49,z-.31,1.05,.83,1.28)
      rock(x+.64,y-.6,z+.19,.82,.92,1.18)
    }
    for(const side of [-1,1])for(let i=0;i<19;i++){
      const v=-c.run*(i+rng())/19
      const {center,radius,rise}=headwater(c,w,v)
      const x=center+side*(radius+rng()*1.42-1.02)
      const size=.43+1.61*rng()**2
      const ground=heightAt(cx+x,cz+v)
      rock(x,min(ground+.15,h+rise+.26)-size*.29,v,size,size*(.51+rng()*.59),size*1.42)
    }
    for(let i=0;i<7;i++){
      const size=1.1+rng()*1.65
      rock(c.bend+i-3,h-.28,-c.run+.82*rng(),size,size*1.35,size)
    }
    bluff(0,h,0,w)
    if(c.ledge)bluff(c.shift,c.shelf,c.ledge,w*1.16)
    for(let i=0;i<15;i++){
      const side=i%2?1:-1
      const x=c.shift+side*w*(.39+.32*rng())
      const size=.52+1.87*rng()
      rock(x,-.46,c.ledge+c.throw-2+8*rng(),size,size*.78,size*1.24)
    }
    finish(scene,material)
  }
}
