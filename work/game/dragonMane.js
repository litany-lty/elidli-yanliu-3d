import {lerp,random,smoothstep} from './materials.js'

// Finer locks for the area seen from the seat. Each pair of vertices is
// bound to the two adjacent vertebrae so the locks flex through tight turns.
const rows=21
const locks=12
const hairs=14
const count=2*locks*hairs
export const maneVertices=count*rows*2
export const maneIndices=count*(rows-1)*6

export function combMane(g,start,index,indices,bind){
  const {position,normal,baseTone,detail,morph,visibility,joints,influence}=g.attributes
  const {sin,cos,PI,floor}=Math
  const spacing=-bind[4]
  const rng=random(9841)
  let v=start
  for(let j=0;j<locks;j++){
    const root=3.47+j*.91
    const height=.135+.116*rng()
    for(const side of [-1,1]){
      const reach=2.07+.72*rng()
      const fan=.68+.28*rng()
      const sweep=rng()*2*PI
      for(let i=0;i<hairs;i++){
        const gold=i<6
        const u=(i+rng())/hairs
        const origin=root+.46*rng()
        const length=reach*(.96+.24*rng())
        const arch=height*(1.22-.62*u)+.081*rng()
        const width=(gold?.042:.027)*(.5+.81*rng())
        const phase=sweep+.67*rng()
        for(let k=0;k<rows;k++){
          const t=k/(rows-1)
          const x=origin+length*t
          const parted=1-smoothstep(Math.abs(x-6.6),.86,2.6)
          const curve=.04+.19*u+fan*(.27+.68*u)*sin(1.35*t)+.097*t*sin(4.2*t+phase)
          const angle=lerp(curve,.48+.55*u,parted)
          const radius=1.39-.032*Math.abs(x-6.8)
          const rise=arch*sin(t*2.73)+.13*t*t-.17*(1-t)**4
          const r=radius+rise*(1-.87*parted)-.055*parted
          const half=width*(1-t*t)*(.67+.42*sin(PI*t))
          const joint=floor(x/spacing)
          const next=Math.round(255*(x/spacing-joint))
          for(const edge of [-1,1]){
            const a=angle+edge*half/r
            const y=side*sin(a),z=cos(a)
            position.setXYZ(v,-x,y*r,z*r)
            normal.setXYZ(v,.06,side*sin(a+edge*.36),cos(a+edge*.36))
            baseTone.setXYZ(v,.91,.74,.42)
            detail.setXYZ(v,12,gold?4:26,t)
            morph.setXYZ(v,0,0,1)
            visibility.setX(v,.31+.64*smoothstep(t,0,.76))
            joints.setXYZ(v,joint,joint+1,0)
            influence.setXYZ(v,(255-next)/255,next/255,0)
            v++
          }
          if(k){
            indices.set([v-4,v-2,v-1,v-4,v-1,v-3],index)
            index+=6
          }
        }
      }
    }
  }
}
