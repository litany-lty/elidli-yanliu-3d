import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp, random } from './materials.js'

// Share the longitudinal section between the stonework and the walking surface.
export const lookout={x:4.5, z:-91.5, y:43.5}
export const bridgeLanding=new T.Vector3(lookout.x-.22,lookout.y,lookout.z+.5)
const origin={x:5.35,z:-94.6}
const dx=6.28,dz=-15.27
const span=Math.hypot(dx,dz)
const width=1.6
const angle=Math.atan2(-dz,dx)
const height=t=>lookout.y+.038+3.5*t+.88*Math.sin(t*Math.PI)
const soffit=t=>height(t)-.65-6.1*(1-Math.sqrt(Math.max(0,1-(2*t-1)**2)))

export function crossing(x,z){
  const u=x-origin.x, v=z-origin.z
  const t=(u*dx+v*dz)/(span*span)
  const side=(v*dx-u*dz)/span
  if(t < -.015 || t > 1.015 || Math.abs(side)>width+.24) return null
  return {side,y:height(clamp(t,0,1))}
}

export function buildBridge(scene,art){
  const rng=random(705)
  const pieces=[]
  function stone(shape,color,shade=1) {
    const p=shape.attributes.position
    const c=new T.Color(color).multiplyScalar((.8+.26*rng())*shade)
    const colors=[]
    for(let i=0;i<p.count;i++){
      const light=.97+.06*rng()
      colors.push(c.r*light,c.g*light,c.b*light)
    }
    shape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    pieces.push(shape)
  }
  function course(start,end,low,high,z,w,color,shade){
    const s=new T.BoxGeometry(1,1,w)
    const {position:p,uv}=s.attributes
    for(let i=0;i<p.count;i++){
      const t=p.getX(i)>0?end:start
      const h=p.getY(i)>0?high(t):low(t)
      p.setXYZ(i,t*span,h,z+p.getZ(i))
      uv.setXY(i,(p.getX(i)+h*.23)*.3,(h*.16+p.getZ(i))*.26)
    }
    s.computeVertexNormals()
    stone(s,color,shade)
  }
  for(let i=0;i<40;i++){
    const left=i/40,right=(i+1)/40
    course(left,right,soffit,t=>height(t)-.17,0,3.17,0x7a7c6f,.69)
    const step=t=>height(t)+(t-left)*1.49-.021
    course(left+.00038,right-.00038,t=>height(t)-.21,step,0,3.54,0xa09d8d,1)
    for(const s of [-1,1]){
      course(left+.00012,right-.00012,t=>soffit(t)-.04,t=>soffit(t)+.38,s*1.603,.19,0x989781,.88)
    }
  }
  for(const side of [-1,1]){
    const z=side*width
    for(let i=0;i<=9;i++){
      const t=i/9,y=height(t)
      const post=(w,h,base,tint)=>stone(new T.BoxGeometry(w,h,w).translate(t*span,y+base+h*.5,z),tint)
      post(.32,.19,0,0x8f8a7c)
      post(.23,.95,.08,0x9e9b8c)
      post(.29,.09,.94,0xb4ad98)
      stone(new T.CylinderGeometry(.072,.181,.155,8).translate(t*span,y+1.107,z),0xb2ad9b)
      if(i===9)continue
      for(const [bottom,top,w] of [[-.03,.17,.21],[.26,.35,.105],[.62,.76,.19]]){
        course(t,t+1/9,a=>height(a)+bottom,a=>height(a)+top,z,w,top===.35?0x807f70:0xb8b199,1)
      }
      for(const j of [1,2,3]){
        const u=t+j/36
        stone(new T.BoxGeometry(.074,.56,.092).translate(u*span,height(u)+.4,z),0x928c7e)
      }
    }
  }
  const material=new T.MeshStandardMaterial({bumpMap:art.stone,bumpScale:.08,vertexColors:true,roughness:.65})
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float edge=texture2D(bumpMap,vBumpMapUv).r;
      float patina=texture2D(bumpMap,vBumpMapUv*.63+vec2(.76,.19)).g;
      diffuseColor.rgb*=vec3(.32,.358,.311)+edge*1.33+patina*.84;
    `)
  }
  const bridge=new T.Mesh(mergeGeometries(pieces),material)
  bridge.name='云门石栈'
  bridge.position.set(origin.x,0,origin.z)
  bridge.rotation.y=angle
  bridge.receiveShadow=bridge.castShadow=true
  scene.add(bridge)
}
