import * as T from 'three'
import {ground,landings,lipX,lipZ,spring,pathX,overlook,trailEnd,ferryX,teaIsle,citadel} from './ground.js'
import {stalls} from './stalls.js'
import {crossing,lookout} from './cloudbridge.js'
import {banks} from './banks.js'
import {mountainForest} from './ranges.js'
import {instances, random, shadeCanopy} from './materials.js'
const {abs, sin, cos}=Math

function byWalk(x,z,r){
  if(z>53 && z<118 && x<6 && x> -50){
    if(z<89 && abs(x-ferryX(z))<2.6+r)return true
    if(z<75 && abs(x+5)<2.5+r)return true
    if(abs(x-teaIsle.x-1.5)<9.3+r && abs(z-teaIsle.z)<7.4+r)return true
    if(z>98 && abs(x+22)<6+r)return true
  }
  if(z>-40 || z< -91 || x>3 || x< -38)return false
  if(z>=trailEnd && abs(x-pathX(z))<2.3+r)return true
  return abs(x-overlook.x)<overlook.w*.5+1+r && abs(z-overlook.z)<overlook.d*.5+1+r
}

export function forest(scene,art,clock,planters) {
  const rng=random(9110)
  const batches=art.trees.map(()=>[])
  const stones=[]
  const tree=(type,x,y,z,size,aspect=1,turn=0,mirror=1,shade=0xffffff)=>{
    if(abs(x-citadel.x)<citadel.w+size*.38 && abs(z-citadel.z)<citadel.d+size*.38 && y+size>citadel.y-.3)return
    if(y<10 && byWalk(x,z,size*aspect*.42))return
    if(z>-116&&z< -92&&x>4&&x<lipX+10)return
    if(z< -91 && z> -175 && x> -27 && x<104 && y>26){
      if(y>67 || Math.sin(x*.7+z*.27)>.22)return
      size*=.64
    }
    if(z< -86&&z> -114&&x< -7&&x> -23)size*=.58
    if(Math.hypot(x-lookout.x,z-lookout.z)<5.4||crossing(x,z))return
    batches[type].push([x,y,z,aspect*size*mirror,size,size,turn,shade])
  }
  for(let i=0;i<6100;i++) {
    const x=(rng()-.5)*379,z=(rng()-.53)*380
    if(abs(x)<33 && z>-45 && z<58)continue
    if(z<-42 && z>trailEnd && abs(x-pathX(z))<3.6)continue
    const y=ground(x,z)
    if(y<.75||landings.some(([cx,h,cz,w,d])=>abs(x-cx)<w*.82&&abs(z-cz)<d*.85))continue
    const variation=abs(ground(x+1,z)-ground(x-1,z))+abs(ground(x,z+1)-ground(x,z-1))
    if(variation>8.5||rng()>.77)continue
    const scale=(4.4+rng()*8.7)*(y>37?.74:1)
    const type=rng()<(y>23?.63:.18)?1:3
    const tint=[0x97a285,0xb6aa89,0xb9ba85,0xa2ad89,0xb6bfaa,0xe0dcc7][Math.floor(rng()*6)]
    const offset=type===3?scale*.135:.25
    tree(type+(rng()>.5?1:0),x,y-offset,z,scale,.91+rng()*.53,rng()*Math.PI,rng()>.5?-1:1,tint)
    if (type===3)tree(4,x,y-offset,z,scale*.93,1.21,rng()*2.6,1,tint)
  }
  for(let i=0;i<144;i++){
    const x=(i%2?-1:1)*(23.65+rng()*1.1), z=-40+94*rng()
    const r=4+rng()*8
    tree(3+(i%3===1?1:0),x,.32,z,r,1.26,rng()*2.5,1,i%6===0?0xde9f5e:0x988d66)
  }
  for(let i=0;i<140;i++){
    const z=-46-rng()*47,x=(rng()-.5)*100
    const h=ground(x,z)
    if(h<.27 || byWalk(x,z,1))continue
    const r=3+rng()*7
    tree(3+i%2,x,h-.48,z,r,1.45,rng()*3,1,0xaca36e)
  }
  for(let i=0; i<200;i++) {
    const z=-46-rng()*47, a=rng()-.5
    const x=16+a*70, y=ground(x,z)
    if(y<.02||y>22||byWalk(x,z,1))continue
    const r=.9+rng()*3.5
    stones.push([x,y-.8,z,r,r*(.5+rng()),r*.86,rng()*3,0x9c9b8a,rng()*1.4])
  }
  for(const [x,y,z,w,d] of landings) {
    for (let i=0;i<9;i++){
      const angle=i*2.4+.6
      const tx=x+cos(angle)*(w+1),tz=z+sin(angle)*(d+1)
      if(x===13 && tz>z+7 && tx>2 && tx<23)continue
      const h=ground(tx,tz)
      if(h>0) tree(1+i%2,tx,h-.3,tz,4+rng()*6,1.2,angle)
    }
  }
  for(let i=0; i<260; i++){
    const x=(rng()-.5)*145,z=(rng()-.5)*171-15
    if((abs(x)<35&&z>-45&&z<59)||byWalk(x,z,.5))continue
    const y=ground(x,z)
    if(y<-.2||y>35)continue
    const r=.6+rng()*2.7
    stones.push([x,y-.25,z,r,r*(.5+rng()),r*.86,rng()*3,0xaaa889,rng()*1.4])
  }
  for(let i=0;i<140;i++) {
    const angle=rng()*6.28, r=rng()*1.65+.25
    const x=lipX+cos(angle)*(6+rng()*5),z=-97+sin(angle)*4
    stones.push([x,-.32,z,r,r*1.4,r*1.5,angle,0xa2a08e,rng()])
  }
  const shrubs=[]
  for (let i=0;i<48;i++) {
    const x=(i%2?1:-1)*(11.9+rng()*1.4),z=-37+rng()*86
    if(abs(z)<4||stalls.some(stall=>abs(z-stall.z)<2))continue
    const size=.86+rng()*.43
    if(shrubs.some(([px,pz])=>Math.hypot(px-x,pz-z)<1.58))continue
    shrubs.push([x,z,size])
  }
  banks(scene,art,clock,planters,shrubs)
  for(const [x,z,s,t] of [[-1.92,-109.25,5.63,1],[24.8,-108.4,8.9,2],[25.4,-106.7,4.2,1],[-.1,-93.7,6,1],[9.8,-90.7,3.8,2],[21.4,-100.2,3.8,2],[11.45,-96.9,2.9,1]]){
    tree(t,x,ground(x,z)-.3,z,s,1.12,.18,t===1?-1:1,0xb9b887)
  }
  for (let i=0;i<58;i++){
    const z=lipZ-7.6*rng(), dir=i%2===0?1:-1
    const {center,width}=spring(z)
    const size=.17+.61*rng()
    const x=center+(width*.46+size*.69)*dir
    stones.push([x,ground(x,z)-.08,z,size,size*(.36+rng()*.61),size*1.24,rng()*3.14,0xa9ab9a,rng()*.58])
  }
  for (const [x,z,s] of [[lipX-4,-108.7,1.62],[lipX-6,-109,1.14],[lipX+6,-108.2,1.29],[lipX-4.3,-102.5,1.6],[lipX+4.4,-102.8,2.16]]){
    stones.push([x,ground(x,z)-.2,z,s,.73*s,1.24*s,rng()*3,0xb2b09c,rng()*.61])
  }
  for (const side of [-1,1]) {
    for (let i=0;i<22;i++){
      const x=lipX+side*(3.56+rng()*4.15), z=-102.26-rng()*1.3
      const r=.54+rng()*1.15, y=ground(x,z)
      stones.push([x,y-r*.81,z+.65,r,1.07*r,1.28*r,rng()*3,0xa3aa91,rng()*.53])
      if(i%2===0) batches[3].push([x,y-.23,z,.73+rng()*1.49,.48+rng()*.69,1,.4,0xc5bb92])
    }
  }
  mountainForest(tree,stones)
  // The square at the bridge is framed by a pair of older trees. The
  // smaller ones continue the canopy back towards the covered gate.
  for(const [x,z,size,type] of [[-12.71,-1.72,9.53,4],
    [-6.44,-8,6.2,3],[-12.8,-9.72,10.4,3],[-13.59,11.4,5.68,4],
    [12.1,-1.12,13.47,3],[12.21,.85,9.85,4],[12.14,2.39,10.1,3]]){
    tree(type,x,.31,z,size,.68,.24,1,0xaaa574)
    tree(type,x,.35,z,size*.97,.67,1.77,-1,0x928d56)
  }
  const rockForm=new T.IcosahedronGeometry(1,1)
  const vertices=rockForm.attributes.position
  const cut=q=>Math.sign(q)*abs(q)**.71
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i)
    const fracture=.92+.095*sin(4*x+6*z+2*y)+.073*cos(7*y-5*x)
    vertices.setXYZ(i,cut(x)*fracture+.14*y,cut(y)*(.9+sin(3*z+x)*.084),cut(z)*fracture)
  }
  rockForm.computeVertexNormals()
  const embedded=stones.filter(([x,y,z,r])=>{
    if(byWalk(x,z,r))return false
    if(z< -42 && z> -87 && x> -21 && x<8 && r>1.2)return false
    if(y<=0)return true
    if(y>ground(x,z)+r*.33)return false
    if(crossing(x,z) || Math.hypot(x-lookout.x,z-lookout.z)<5.65)return false
    const falling=ground(x,z)-Math.min(ground(x+r,z),ground(x-r,z),ground(x,z+r),ground(x,z-r))
    return falling<1.5*r
  }).map(stone=>{
    const [x,y,z,r,h,d]=stone
    if(y>0&&r>1&&Math.hypot(x,z)<165){
      // Anchor the front as well as the centre on steep banks. This also
      // prevents the tips of tilted boulders protruding above low mist.
      const slope=Math.min(ground(x-r*.62,z),ground(x+r*.62,z),
        ground(x,z+d*.58),ground(x,z-d*.58))
      stone[1]=Math.min(y,slope-.23*h)
    }
    return stone
  })
  instances(scene,rockForm,new T.MeshStandardMaterial({map:art.cliff,roughness:.84,
    bumpMap:art.cliff,bumpScale:.035,flatShading:true}),embedded)
  const origins=[null,[.51,.04],[.58,.04],[.5,.10],[.5,.065]]
  for (let t=1; t<batches.length;t++) {
    const geometry=new T.PlaneGeometry(1,1,3,3)
    const p=geometry.attributes.position, norm=geometry.attributes.normal
    for(let i=0; i<p.count;i++) {
      const u=p.getX(i)+.5, v=p.getY(i)+.5
      p.setXYZ(i,u-origins[t][0],v-origins[t][1],(sin(6.28*u+v)*.095+.065*sin(15*u-8*v))*v)
      norm.setXYZ(i,(u-.5)*.62,.84,(v-.38)*.52)
    }
    const material=new T.MeshLambertMaterial({
      map:art.trees[t],side:T.DoubleSide,alphaTest:.469,emissive:0x020301,alphaToCoverage:true,
      // MSAA uses leaf alpha for coverage. Preserve frame alpha for the
      // cloud pass so a thin pine needle can't brighten the fog behind it.
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.ZeroFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
    })
    material.onBeforeCompile=shader=>{
      shadeCanopy(shader)
      shader.uniforms.riverTime=clock
      shader.vertexShader='uniform float riverTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float phase=instanceMatrix[3].x*.61+instanceMatrix[3].z;
        float range=length(cameraPosition-instanceMatrix[3].xyz);
        float wind=(1.-smoothstep(19.,84.,range))*uv.y*uv.y;
        transformed.x += sin(riverTime*1.18+phase+position.y*3.0)*.006*wind;
        vec3 eye=normalize(cameraPosition-instanceMatrix[3].xyz);
        vec3 screenX=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
        vec3 right=normalize(mix(vec3(eye.z,0.,-eye.x),screenX,smoothstep(.74,.965,abs(eye.y))));
        vec3 up=normalize(mix(vec3(0.,1.,0.),cross(eye,right),smoothstep(.38,.94,abs(eye.y))));
        mat3 basis=mat3(instanceMatrix);
        vec3 size=vec3(length(basis[0]),length(basis[1]),length(basis[2]));
        float variation=.27*cos(phase);
        right=right*cos(variation)+eye*sin(variation);
        vec3 shape=size*transformed;
        vec3 wanted=right*shape.x*sign(determinant(basis))+up*shape.y+eye*shape.z;
        transformed=transpose(basis)*wanted/(size*size);
      `)
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal *= faceDirection;
      `)
    }
    // Keep the planting order and wind phase. The reflection and the small
    // shadow camera no longer need to draw the entire mountain range.
    const stands=new Map()
    for(const tree of batches[t]){
      const [x,,z]=tree
      const key=Math.floor(x/330)+8*Math.floor(z/330)
      if(!stands.has(key))stands.set(key,[])
      stands.get(key).push(tree)
    }
    for(const trees of stands.values()){
      const layer=instances(scene,geometry,material,trees,t!==4)
      layer.name=['黄山松','山松','老樟','林冠'][t-1]
      // Enclose every possible swivel of a canopy around its root.
      const box=new T.Box3(),root=new T.Vector3()
      let reach=0
      for(const [x,y,z,w,h] of trees){
        box.expandByPoint(root.set(x,y,z))
        reach=Math.max(reach,Math.hypot(w*.68,h*1.13))
      }
      layer.boundingSphere=box.getBoundingSphere(new T.Sphere())
      layer.boundingSphere.radius+=reach
    }
  }
}
