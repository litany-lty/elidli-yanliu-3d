import * as T from 'three'
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import mesh from './art/zhenguang-suishen.bin'
import enamel from './art/zhenguang-enamel.bin'
import animation from './art/zhenguang-ningmou-flight.bin'
import {lerp,clamp,smoothstep} from './materials.js'
import {dragonEnd,emergence,roarStart,terrace} from './ritual.js'
import {addDragonLight,dragonLens,scaleLight} from './dragonLight.js'
import {dragonScale} from './dragonRide.js'
import {dragonArms} from './dragonArms.js'
import {hindLeg} from './dragonHind.js'
import {
  fitTrunk,fitForeleg,armScale,shoulderStation,hipStation,hipDepth,hipWidth,hipJoint,sourceHip
} from './dragonProportions.js'
import {dragonGaze,eyeFrame,expressionVertex,expressionFragment} from './dragonExpression.js'
import {maneVertices,maneIndices,combMane} from './dragonMane.js'

// 臻光 · 至臻金 · 五爪随身 r4. Slot 37 is the dark slit pupil.
const shapeCount=22
const pigment=[
  0xe5b568,0xdaa044,0x9e5c28,0xf6c278,0xf5deb1,0xe3a047,0x1c100b,0xfdeac4,
  0xd5a65a,0xd9ad70,0x350b10,0x4baf9a,0xa94938,0xd2af7c,0xdeaa54,0x86603a,
  0x3d1910,0xd3912a,0xfff7d5,0xe1c497,0x84643e,0x548980,0xd7bd91,0xe2ae65,
  0xfff2dc,0xe5ad61,0xf2dfb6,0xe9b767,0xeec282,0x8b5028,0xe6dfd1,0xf6ecdb,
  0x723e23,0x210d06,0xe5b163,0xb77b3c,0xeacb93,0x241209
].map(c=>new T.Color(c))

async function unpack({bind,fitSection}){
  await MeshoptDecoder.ready
  const [count,length,bytes,faceBytes,changes]=new Uint32Array(mesh.buffer,mesh.byteOffset,5)
  const stride=24
  const data=new Uint8Array(count*stride)
  const indices=new Uint32Array(length+maneIndices)
  const faces=20+bytes
  MeshoptDecoder.decodeVertexBuffer(data,count,stride,mesh.subarray(20,faces))
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer,0,length*4),length,4,mesh.subarray(faces,faces+faceBytes))
  // Vertex-ordered, sparse Blender shape keys. Only the affected vertices
  // fetch deltas. The face, mane and whiskers share one draw call.
  const packed=new Int16Array(changes*4)
  MeshoptDecoder.decodeVertexBuffer(new Uint8Array(packed.buffer),changes,8,mesh.subarray(faces+faceBytes))
  const rows=Math.ceil(changes/1024)
  const offsets=new Float32Array(rows*1024*4)
  offsets.set(packed)
  const shapes=new T.DataTexture(offsets,1024,rows,T.RGBAFormat,T.FloatType)
  shapes.needsUpdate=true
  const size=count+maneVertices
  const positions=new Float32Array(size*3)
  const normals=new Float32Array(size*3)
  const colors=new Float32Array(size*3)
  const detail=new Float32Array(size*3)
  const morph=new Float32Array(size*3)
  const visibility=new Uint8Array(size)
  const decoration=new Int8Array(size*4)
  const joints=new Uint8Array(size*3)
  const influence=new Uint8Array(size*3)
  const words=new Uint16Array(data.buffer)
  let first=0
  for(let i=0;i<count;i++){
    const offset=i*stride
    const vertex=offset/2
    positions[i*3]=words[vertex]/1024-55
    positions[i*3+1]=words[vertex+1]/3072-9
    positions[i*3+2]=words[vertex+2]/3072-9
    decoration[i*4]=data[offset+20]-127
    decoration[i*4+1]=data[offset+21]>>1
    decoration[i*4+2]=data[offset+22]>>1
    decoration[i*4+3]=data[offset+23]-127
    for(let axis=0;axis<3;axis++)normals[i*3+axis]=(data[offset+6+axis]-127)/127
    const slot=data[offset+9]
    pigment[slot].toArray(colors,i*3)
    detail[3*i]=data[offset+10]
    detail[3*i+1]=slot
    detail[3*i+2]=data[offset+11]/255
    morph[3*i]=first
    morph[3*i+1]=data[offset+19]
    morph[3*i+2]=bind[data[offset+12]*4+3]
    const section=detail[3*i]
    const fit=fitSection[section]
    if(fit)fit(i,positions,normals,offsets,first,data[offset+19])
    first+=data[offset+19]
    for(let k=0;k<3;k++){
      const id=data[offset+12+k]
      joints[3*i+k]=(section===8||section===10)&&id===sourceHip?hipJoint:id
      influence[3*i+k]=data[offset+16+k]
    }
    visibility[i]=data[offset+15]
  }
  if(first!==changes)throw Error('臻光形态键计数不符')
  const g=new T.BufferGeometry()
  g.setAttribute('ornament',new T.BufferAttribute(decoration,4,true))
  g.setAttribute('position',new T.BufferAttribute(positions,3))
  g.setAttribute('normal',new T.BufferAttribute(normals,3))
  g.setAttribute('baseTone',new T.BufferAttribute(colors,3))
  g.setAttribute('visibility',new T.BufferAttribute(visibility,1,true))
  g.setAttribute('detail',new T.BufferAttribute(detail,3))
  g.setAttribute('morph',new T.BufferAttribute(morph,3))
  g.setAttribute('joints',new T.BufferAttribute(joints,3))
  g.setAttribute('influence',new T.BufferAttribute(influence,3,true))
  combMane(g,count,length,indices,bind)
  g.setIndex(new T.BufferAttribute(indices,1))
  return {geometry:g,shapes,stageCount:length}
}

// Open the lower loop on the call. Turn successive links in depth so
// the tuft sweeps past the raised paw instead of across it.
// Fit the private take once so the ten-frame wake follows the same arc.
function clearHocks(source,anchor,stride){
  const data=source.slice()
  const axis=new T.Vector3(.14,-1,0).normalize()
  const turn=new T.Quaternion(),joint=new T.Quaternion()
  const end=new T.Vector3(),link=new T.Vector3(),offset=new T.Vector3()
  const rot=new Float64Array(4)
  for(let f=0;f<data.length/stride;f++){
    const t=f/24
    const lift=smoothstep(t,13.46,14.7)-smoothstep(t,18.15,19.34)
    if(!lift)continue
    const swing=lift*(.65+.15*smoothstep(t,16.02,17.45))
      -.24*(smoothstep(t,15.18,16.02)-smoothstep(t,16.02,17.06))
    const base=f*stride
    const root=base+67*7
    end.fromArray(source,root)
    turn.identity()
    for(let i=68;i<anchor.length;i++){
      if(i>100&&anchor[i]!==100)continue
      const at=base+7*i
      const parent=base+7*Math.min(i-1,100)
      link.fromArray(source,at).sub(offset.fromArray(source,parent)).applyQuaternion(turn).add(end)
      if(i<=100){
        end.copy(link)
        turn.setFromAxisAngle(axis,swing*smoothstep(i,67,86))
      }
      joint.fromArray(source,at+3).normalize().premultiply(turn)
      link.round().toArray(data,at)
      joint.toArray(rot)
      for(let j=0;j<4;j++)data[at+3+j]=Math.round(rot[j]*32760)
    }
  }
  return data
}

// The armature and lens share the Blender shot's eye space. The hind legs
// use the refitted levers in both the shot and the steerable flight.
function flyingRig(spill){
  const bones=247,frames=576,stride=7*bones
  const sourceTake=new Int16Array(animation.buffer,animation.byteOffset,frames*stride)
  const lens=new Float32Array(animation.buffer,sourceTake.byteOffset+sourceTake.byteLength,frames)
  const curves=new Float32Array(animation.buffer,lens.byteOffset+lens.byteLength,frames*shapeCount)
  const sourceBind=new Float32Array(animation.buffer,curves.byteOffset+curves.byteLength,bones*4)
  const bind=sourceBind.slice()
  const pearlAt=sourceBind.byteOffset+sourceBind.byteLength
  const pearl=new Float32Array(animation.buffer,pearlAt,3).slice()
  const anchor=new Uint8Array(animation.buffer,pearlAt+pearl.byteLength,bones)
  if(anchor.byteOffset+anchor.byteLength!==animation.byteOffset+animation.byteLength)throw Error('臻光骨架长度不符')
  const data=clearHocks(sourceTake,anchor,stride)
  const foreL=fitForeleg(bind,true,pearl)
  const foreR=fitForeleg(bind,false,pearl)
  const arms=dragonArms(bind)
  const weights=new Float32Array(shapeCount)
  // Two texels hold the skin transform. A third carries the air displaced by
  // the spine over the preceding 10 frames of the source performance.
  const palette=new Float32Array(bones*12)
  const map=new T.DataTexture(palette,3,bones,T.RGBAFormat,T.FloatType)
  const rotation=new T.Quaternion(),dual=new T.Quaternion()
  const offset=new T.Vector3(),location=new T.Vector3(),pivot=new T.Vector3(),jaw=new T.Vector3()
  const pearlCentre=new T.Vector3(),head=new T.Quaternion()
  const call=new T.Quaternion()
  const tiltAxis=new T.Vector3(.74,-.67,0).normalize()
  const rollAxis=new T.Vector3(1,0,0),roll=new T.Quaternion()
  const spillStride=Math.floor(90/(spill.length-1))
  const view=new T.Quaternion()
  const wake=new T.Vector3()
  function skin(id,q,translation){
    dual.set(translation.x*.5,translation.y*.5,translation.z*.5,0).multiply(q)
    q.toArray(palette,id*12)
    dual.toArray(palette,id*12+4)
  }
  const hindL=hindLeg(1,bind,skin),hindR=hindLeg(-1,bind,skin)
  const fitSection={1:fitTrunk,2:fitTrunk,7:foreL,8:hindL.fitVertex,9:foreR,10:hindR.fitVertex}
  const flex=new T.Vector4(),sweep=new T.Vector4()
  const lever=(a,b)=>new T.Vector3().fromArray(bind,b*4)
    .sub(new T.Vector3().fromArray(bind,a*4)).normalize()
  const limbs=[[101,181,182],[103,188,189],[102,245,196],[104,246,190]].map(
    ([a,b,c])=>({a,b,upper:lever(a,b),lower:lever(b,c)}))
  function tension(){
    // Compare the actual upper and lower levers after steering, in the
    // same coordinates. Camera motion cancels in the dot product.
    limbs.forEach(({a,b,upper,lower},i)=>{
      offset.copy(upper).applyQuaternion(rotation.fromArray(palette,12*a))
      location.copy(lower).applyQuaternion(rotation.fromArray(palette,12*b))
      flex.setComponent(i,clamp((.94-offset.dot(location))*.72,0,1))
      const parent=i<2?18:hipJoint
      offset.applyQuaternion(rotation.fromArray(palette,12*parent).invert())
      sweep.setComponent(i,offset.x)
    })
  }
  const source=Array.from({length:101},()=>new T.Vector3())
  const change=Array.from({length:101},()=>new T.Quaternion())
  const next=new T.Quaternion()
  let frame=0
  function rotationAt(id,delay,out){
    const at=Math.max(0,frame-delay)
    const first=Math.floor(at)
    const k=first*stride+7*id+3
    next.fromArray(data,k+stride).normalize()
    return out.fromArray(data,k).normalize().slerp(next,at-first)
  }
  function sample(seconds,address,path,camera){
    if(path)view.copy(camera.quaternion).invert()
    frame=clamp(seconds*24,0,frames-1.001)
    const index=Math.floor(frame),part=frame-index
    const value=i=>lerp(data[i],data[i+stride],part)
    // As the coil settles the inside hip rises. Spread the twist down the
    // spine so both the belly plates and the two hip sockets follow it.
    const tuck=path?0:smoothstep(seconds,13.34,15.51)-smoothstep(seconds,17.36,18.72)
    const lag=10*stride
    for(let i=0;i<shapeCount;i++){
      const key=index*shapeCount+i
      weights[i]=lerp(curves[key],curves[key+shapeCount],part)
    }
    for(let i=0;i<bones;i++){
      // Both hind chains have already been placed from the moving pelvis.
      if(i>100&&anchor[i]===sourceHip)continue
      const at=index*stride+i*7
      const row=i*12
      location.set(value(at),value(at+1),value(at+2)).multiplyScalar(1/192)
      rotation.set(value(at+3),value(at+4),value(at+5),value(at+6)).normalize()
      if(i<=100){
        if(tuck){
          const influence=1-smoothstep(Math.abs(i-hipJoint),1,15)
          rotation.multiply(roll.setFromAxisAngle(rollAxis,-.27*tuck*influence))
        }
        // Sample from the original animation, independent of the display
        // frame rate. The current lens and the staging pan apply to both.
        if(path){
          const joint=path.spine[i]
          wake.subVectors(joint.wake,joint.position).applyQuaternion(view).divideScalar(dragonScale)
          wake.toArray(palette,row+8)
        }else{
          for(let j=0;j<3;j++){
            const before=index<10?data[i*7+j]:value(at+j-lag)
            palette[row+8+j]=(before-value(at+j))/192
          }
        }
      }
      if(path){
        // Move the recorded pose onto the player's spine before solving
        // the forelegs, so their pivots share the chest's coordinate frame.
        const root=anchor[i]
        const joint=path.spine[root]
        if(i<=100){
          source[i].copy(location)
          change[i].copy(rotation).invert().premultiply(joint.rotation)
        }
        location.sub(source[root]).applyQuaternion(change[root]).multiplyScalar(dragonScale)
        location.add(joint.position).sub(camera.position).applyQuaternion(view).divideScalar(dragonScale)
        rotation.premultiply(change[root]).premultiply(view)
      }
      if(i===18)arms.update(location,rotation,path)
      if(i>100&&anchor[i]===18)arms.apply(i,location,rotation,path)
      if(i===hipJoint){
        hindL.pose(location,rotation,path,rotationAt,frame/24)
        hindR.pose(location,rotation,path,rotationAt,frame/24)
      }
      if(i%spillStride===0&&i/spillStride<spill.length){
        spill[i/spillStride].set(location.x,location.y,location.z,0)
      }
      if(i===105){
        pivot.copy(location)
        call.setFromAxisAngle(tiltAxis,.105*address)
        head.copy(call).multiply(rotation)
        jaw.set(3.31,0,-.49).multiplyScalar(bind[i*4+3]).applyQuaternion(rotation)
        jaw.applyQuaternion(call).add(pivot)
      }
      offset.fromArray(bind,i*4).multiplyScalar(bind[i*4+3]).applyQuaternion(rotation)
      location.sub(offset)
      // The orb is rigidly weighted to wrist 189. Keep its reflected light
      // on the grasping fingers through the full rotation of the wrist.
      if(i===189)pearlCentre.fromArray(pearl).applyQuaternion(rotation).add(location)
      // Dual-quaternion skinning keeps the coiling neck and bent wrists full.
      skin(i,rotation,location)
    }
    tension()
    map.needsUpdate=true
    return lerp(lens[index],lens[index+1],part)
  }
  return {map,sample,weights,pivot,head,jaw,call,pearlCentre,bind,flex,sweep,hindL,hindR,fitSection}
}

// Leave the snout, antlers and brow hairs in the source rig's proportions.
const vertex=`
  ${eyeFrame}
  uniform sampler2D rig,shapes;
  uniform float weights[${shapeCount}];
  uniform float framing,recession,pupil,seconds,breath,convergence;
  uniform vec4 skull;
  uniform vec3 airflow;
  uniform vec3 hindKnee,hindAnkle;
  uniform vec4 lungs,flex,sweep;
  uniform vec4 expression;
  uniform vec2 aimOffset;
  uniform vec3 pivot;
  attribute vec3 baseTone;
  attribute vec3 detail,morph,joints,influence;
  attribute float visibility;
  attribute vec4 ornament;
  varying vec4 carving;
  centroid varying vec3 direction,contour;
  varying vec3 viewPoint,albedo;
  varying vec3 local;
  varying vec2 tooling;
  flat varying float slot,section;
  centroid varying float grain,exposure,junction;
  ${dragonLens}
  vec3 rotated(vec4 q,vec3 v){
    return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);
  }
  void blendBone(int i,float w,vec4 first,inout vec4 q,inout vec4 d){
    vec4 r=texelFetch(rig,ivec2(0,i),0);
    float weight=dot(first,r)<0.?-w:w;
    q+=weight*r;
    d+=weight*texelFetch(rig,ivec2(1,i),0);
  }
  // A sloping mass of muscle continues the flank over the joint. Its apex
  // follows the upper bone in the local spine frame. Return both the radial
  // lift and the correction to the surface normal for the two meeting skins.
  vec4 girdle(vec3 p,bool front){
    float side=sign(p.y);
    int limb=(front?0:2)+(side>0.?0:1);
    float lead=sweep[limb];
    float run=p.x+(front?${shoulderStation}:${hipStation.toFixed(6)});
    float radius=max(.001,length(p.yz));
    vec2 radial=p.yz/radius;
    vec2 tangent=front?vec2(side*.23,.973):vec2(side*.442,.897);
    float rise=dot(tangent,radial);
    float tilt=(front?-.51:.92)+.44*lead;
    vec2 uv=vec2((run+tilt*rise-.48*lead)*.48,rise*1.24);
    float pad=max(0.,1.-dot(uv,uv));
    float gain=(front?.18:.39)+.069*flex[limb];
    float dx=.48*uv.x;
    vec2 dy=(tangent-radial*rise)*(tilt*dx+1.24*uv.y)/radius;
    return vec4(vec3(dx,dy)*(4.*gain*pad),gain*pad*pad);
  }
  void main(){
    vec3 rest=position;
    int part=int(detail.x+.5);
    section=detail.x;
    slot=detail.y;
    grain=detail.z;
    exposure=visibility;
    junction=0.;
    carving=ornament;
    tooling=position.xy+position.z*vec2(.43,.79);
    albedo=baseTone;
    for(int i=0;i<int(morph.y);i++){
      int index=int(morph.x)+i;
      vec4 key=texelFetch(shapes,ivec2(index%1024,index/1024),0);
      rest+=key.xyz*(weights[int(key.w)]/4096.);
    }
    int id=int(slot+.5);
    ivec3 ids=ivec3(joints);
    vec3 skin=influence;
    vec3 volume=vec3(0.,position.yz);
    local=position;
    if(id==20)rest.yz*=.944;
    if(id==7&&part==3){
      float canine=smoothstep(.28,.59,abs(position.y));
      float reveal=smoothstep(.0,.73,grain)*smoothstep(3.04,3.61,position.x);
      rest.z-=weights[8]*reveal*(.264+.178*canine);
      rest.y*=1.-.09*reveal*weights[8];
    }
    if(part==2){
      float crest=smoothstep(.68,1.95,position.z)*smoothstep(.14,.95,grain);
      float breeze=sin(.81*position.x+seconds*2.22)+.44*sin(1.71*position.x+seconds*2.56);
      rest.x-=crest*(.53+.114*breeze);
      rest.y+=crest*.126*sin(position.x*.71+seconds*1.91);
      rest.z+=crest*(.092+.155*breeze);
      if(dragonScale<2.){
        // Tuck the broad plates of the distant model beneath the finer
        // locks around the seat. Keep the silhouette beyond the shoulders.
        float comb=1.-smoothstep(5.7,8.14,abs(rest.x+8.94));
        float radius=1.22-.032*abs(rest.x+6.8);
        float fold=comb*smoothstep(.46,.97,rest.z);
        rest.yz*=mix(1.,min(1.,radius/max(.01,length(rest.yz))),fold);
      }
    }
    ${expressionVertex}
    // Inflate the rib cage and both shoulder seams with the same breath.
    if(part==1||part==2||part==12||part==7||part==9){
      float ribs=smoothstep(1.1,6.7,-position.x)*(1.-smoothstep(10.,17.,-position.x));
      float attach=1.-smoothstep(.94,1.91,abs(position.y));
      float fill=lungs.x*(part==7||part==9?attach:ribs)*(1.-.57*airflow.x);
      rest.y*=1.+.052*fill;
      rest.z+=fill*mix(-.087,.037,smoothstep(-.67,.94,position.z));
    }
    if(dragonScale<2.){
      float stream=airflow.x;
      float drag=airflow.y;
      float gust=airflow.z;
      if(part==11){
        float free=smoothstep(.64,7.6,abs(position.y));
        float ripple=sin(seconds*2.12-3.77*free+sign(position.y))*(.36+.64*stream);
        rest.x-=free*(.59*stream+.22*ripple);
        rest.y+=free*(.74*drag+.226*gust+.394*lungs.z);
        rest.z+=free*(.27*ripple-.32*gust-.284*lungs.w-.14*lungs.y);
      }
      if(part==4&&(id==22||id==24||id==25||id==26||id==30||id==31)){
        float free=smoothstep(.11,.98,grain);
        float flow=sin(seconds*2.51+.98*position.x+.43*position.y)*(.37+.63*stream);
        rest.x-=free*(.46*stream+.085*flow);
        rest.y+=free*(.49*drag+.125*flow+.35*lungs.z);
        rest.z+=free*(.14*flow-.19*gust-.22*lungs.w+.126*lungs.y);
      }
      if(part==12){
        rest.y+=grain*grain*(.134*drag+.034*sin(seconds*2.1+position.x*1.4));
        rest.z+=grain*grain*(.043*stream-.065*gust);
      }
    }
    if(part==6){
      float plume=smoothstep(44.5,51.8,-position.x);
      rest.z+=plume*(.32+.21*sin(seconds*2.62+.84*position.x));
      rest.y*=1.+.21*plume;
    }
    vec3 slope=vec3(0.);
    if(part==1&&(abs(position.x+${shoulderStation})<3.7||abs(position.x+${hipStation.toFixed(6)})<3.7)){
      vec4 muscle=girdle(rest,position.x>-14.);
      rest.yz*=1.+muscle.w/max(length(rest.yz),.001);
      slope=muscle.xyz;
    }
    // Fan the proximal scales along the spine. Keep the underside free to
    // fold and fade before the knee, wrist, talons or pearl.
    float proximal=0.;
    if(part>=7&&part<=10){
      bool foreleg=part==7||part==9;
      float side=part<=8?1.:-1.;
      vec3 socket=foreleg?vec3(-${shoulderStation},side*.83,-.145)
                          :vec3(-${hipStation.toFixed(6)},side*${hipWidth},-${hipDepth});
      vec3 hinge=foreleg?(part==7?vec3(-8.189,3.433,-1.837):vec3(-6.739,-2.994,-1.212))
                          :hindKnee*vec3(1.,side,1.);
      vec3 endPoint=foreleg?(part==7?vec3(-5.265,4.594,-2.422):vec3(-3.628,-2.247,-1.267))
                            :hindAnkle*vec3(1.,side,1.);
      if(foreleg){
        hinge=mix(socket,hinge,${armScale.toFixed(5)});
        endPoint=mix(socket,endPoint,${armScale.toFixed(5)});
      }
      vec3 upper=hinge-socket;
      vec3 lower=endPoint-hinge;
      float u=clamp(dot(position-socket,upper)/dot(upper,upper),0.,1.);
      float f=clamp(dot(position-hinge,lower)/dot(lower,lower),0.,1.);
      proximal=1.-smoothstep(.52,.94,u+f);
      vec3 radius=mix(position-socket-u*upper,position-hinge-f*lower,smoothstep(-.33,.28,u+f-1.));
      float load=foreleg?(part==7?flex.x:flex.y):(part==8?flex.z:flex.w);
      float muscle=smoothstep(.04,.49,u)*(1.-smoothstep(.77,1.21,u+f));
      rest+=radius*(.084*load*muscle*(1.-smoothstep(.58,1.,length(radius))));
      volume=mix(volume,radius,smoothstep(.06,.51,u));
      float root;
      if(foreleg){
        // Slide the cut edge of the layered shoulder scales under the
        // rib cage. Give the outer arc of the joint room to unfold.
        float collar=1.-smoothstep(.03,.48,u);
        root=.88*collar;
        rest.yz*=1.-.217*collar*collar;
      }else{
        float collar=1.-smoothstep(.015,.58,u);
        root=.94*collar*(1.-smoothstep(1.,2.27,length(position.yz)));
        float flare=collar*smoothstep(-1.72,-.38,position.z);
        rest.x+=radius.x*flare*1.43;
        rest.yz*=1.-flare*(.055+.39*radius.x*radius.x);
      }
      // Match the packed weights' sum so root controls the actual blend.
      skin.z=(skin.x+skin.y)*root;
      skin.xy*=1.-root;
      ids.z=foreleg?18:${hipJoint};
    }
    vec4 first=texelFetch(rig,ivec2(0,ids.x),0);
    vec4 q=first*skin.x;
    vec4 d=texelFetch(rig,ivec2(1,ids.x),0)*skin.x;
    if(skin.y>0.)blendBone(ids.y,skin.y,first,q,d);
    if(skin.z>0.)blendBone(ids.z,skin.z,first,q,d);
    float inv=inversesqrt(dot(q,q));
    q*=inv;
    d*=inv;
    direction=rotated(q,normal+slope);
    if(part<7||part>10)volume.yz=rest.yz;
    if(part>=3&&part<=5)volume.x=max(.0,rest.x-2.6);
    volume+=slope*length(volume);
    contour=rotated(q,volume/max(length(volume),.001));
    vec3 shift=2.*(q.w*d.xyz-d.w*q.xyz+cross(q.xyz,d.xyz));
    vec3 p=rotated(q,rest*morph.z)+shift;
    if(proximal>0.){
      // At the join, the light must run off the ribs and over the
      // upper arm. Measure clearance after deformation, not in bind pose.
      vec4 trunk=texelFetch(rig,ivec2(0,ids.z),0);
      vec4 dual=texelFetch(rig,ivec2(1,ids.z),0);
      vec3 origin=2.*(trunk.w*dual.xyz-dual.w*trunk.xyz+cross(trunk.xyz,dual.xyz));
      vec3 at=rotated(vec4(-trunk.xyz,trunk.w),p-origin);
      bool front=ids.z==18;
      vec4 muscle=girdle(at,front);
      float r=max(.001,length(at.yz));
      vec2 radial=at.yz/r;
      float height=r-(front?1.34:1.25)-muscle.w;
      junction=proximal*(1.-smoothstep(.01,.77,height));
      vec3 facing=rotated(trunk,normalize(vec3(0.,radial)+muscle.xyz));
      contour=mix(contour,facing,junction);
      direction=mix(direction,facing,.86*junction);
      local=mix(local,at,junction);
      tooling=local.xy+local.z*vec2(.43,.79);
    }
    if(part==3||part==4||part==5||part==11){
      p=pivot+rotated(skull,p-pivot);
      direction=rotated(skull,direction);
      contour=rotated(skull,contour);
      if(id==17||id==37){
        vec3 eyeDir=normalize(vec3(0.,0.,recession)-p);
        vec3 tangent=vec3(across.x,across.y*sign(local.y),across.z);
        vec3 up=vec3(vertical.x,vertical.y*sign(local.y),vertical.z);
        tooling-=vec2(.046*dot(eyeDir,rotated(skull,rotated(q,tangent))),
                      .035*dot(eyeDir,rotated(skull,rotated(q,up))));
      }
    }
    p.z-=recession;
    viewPoint=p;
    gl_Position=projectDragon(p);
  }`

const fragment=`
  ${eyeFrame}
  varying vec4 carving;
  centroid varying vec3 direction,contour;
  varying vec3 viewPoint,albedo;
  varying vec3 local;
  varying vec2 tooling;
  flat varying float slot,section;
  centroid varying float grain,exposure,junction;
  uniform float breath,seconds,veil,moon,eclipse,dragonScale;
  uniform vec4 expression;
  uniform sampler2D hazeField,skinField;
  uniform vec3 valleyFog,pearlCentre;
  uniform float recession;

  // Clear jade, with a warm sky reflection along the lower rim.
  vec3 pearl(vec3 n,vec3 eye,vec3 key,float fresnel,float ao){
    vec3 ray=refract(-eye,n,1./1.485);
    vec3 farSide=normalize(n-2.*ray*dot(n,ray));
    vec3 light=refract(ray,-farSide,1.485);
    float caustic=pow(max(0.,dot(light,key)),12.);
    float glint=pow(max(0.,dot(n,normalize(key+eye))),68.);
    float tide=texture2D(hazeField,tooling*.9+vec2(.026*seconds,.18)).r;
    float jade=smoothstep(.09,.86,.39-.4*n.y+.56*(tide-.5));
    vec3 stone=mix(vec3(.011,.037,.043),vec3(.137,.336,.273),jade);
    float vein=1.-smoothstep(.0,.09,abs(tide-.46));
    stone+=vec3(.062,.083,.064)*vein;
    return stone*(.51+.74*ao)+vec3(.49,.628,.514)*fresnel*.46+
           vec3(1.35,1.08,.68)*(glint*2.1+caustic*.64);
  }
  // Derive relief from filtered, bind-space noise. Fade it before the grain
  // drops below a pixel so the highlight stays still on the receding coils.
  vec3 chase(vec3 n,float height){
    vec3 dx=dFdx(viewPoint),dy=dFdy(viewPoint);
    vec3 a=cross(dy,n),b=cross(n,dx);
    float determinant=dot(dx,a);
    vec3 slope=a*dFdx(height)+b*dFdy(height);
    float fade=1.-smoothstep(.012,.045,max(length(dx),length(dy)));
    return normalize(n-slope*sign(determinant)*fade/max(abs(determinant),.000001));
  }
  // The enamel follows the face through the turn. The second projection wraps
  // around the cheek, where the first would stretch into vertical streaks.
  vec2 skinMap(vec3 p){
    vec2 bridge=vec2(p.y,abs(p.z+.54)-.75*p.x);
    vec2 cheek=vec2(p.x-.17*abs(p.y),p.z);
    float side=smoothstep(.38,1.01,abs(p.y));
    return mix(texture2D(skinField,bridge*vec2(.374,.393)).rg,
               texture2D(skinField,cheek*vec2(.331,.39)).rg,side);
  }
  ${scaleLight}
  // Two broken washes run down the flanks in bind space. The mist can
  // travel along the spine, but it never slides across a bend in the body.
  float goldCurrent(float along,float latitude,float wash,float wave){
    vec2 uv=vec2(along*.034-.067*seconds,latitude*.185);
    float bend=texture2D(hazeField,uv).r-.5;
    float curl=texture2D(hazeField,uv*vec2(1.43,1.8)+vec2(.23,.51)).r-.5;
    float lane=latitude-.095-.61*bend-.127*curl-.13*sin(.84*along-1.76*seconds);
    float branch=lane-.21+.55*curl+.132*sin(.48*along-1.24*seconds);
    float aa=clamp(.64*fwidth(lane),.001,.32);
    float fleck=texture2D(hazeField,vec2(.21*along,1.88*latitude+.36*bend)).r;
    float leaf=smoothstep(.34,.79,fleck+.27*curl+.39*(wash-.5));
    float thread=pulse(lane,.016+aa)*.016/(.016+aa);
    float gleam=pulse(branch,.011+aa)*.011/(.011+aa);
    float stroke=1.37*along-4.17*seconds+1.62*bend;
    float arc=smoothstep(-.53,.79,sin(stroke)+.56*sin(.42*stroke+1.3));
    float silk=(.12+leaf)*(.21+.93*arc)*(.37*pulse(lane,.16)+2.53*thread);
    silk+=smoothstep(-.19,.19,curl-bend)*(.23*pulse(branch,.27)+1.47*gleam)*(1.-.79*arc);
    return silk*(.24+.99*wave+.31*breath)*smoothstep(.07,2.7,along)*(1.-smoothstep(40.,47.7,along));
  }
  void main(){
    vec3 n=normalize(direction);
    vec3 eye=normalize(-viewPoint);
    if(dot(n,eye)<0.)n=-n;
    vec3 key=normalize(vec3(-.526,.807,.136));
    vec3 back=normalize(vec3(-.44,.56,-.82));
    if(dragonScale<2.){
      key=mat3(viewMatrix)*normalize(vec3(-.192,.72,-1.));
      back=mat3(viewMatrix)*normalize(vec3(.39,.32,.88));
    }
    int id=int(slot+.5);
    bool body=section==1.;
    bool foreleg=section==7.||section==9.;
    bool head=section>=3.&&section<=5.;
    bool silk=id==22||id==24||id==26||id==30||id==31||id==4||(head&&id==25);
    bool scale=id<3||id==14||id==23||id==34||id==36;
    bool face=head&&(id<2||id==9||id==28||id==34||id==36);
    bool armor=body||(!head&&(scale||id==9));
    bool mouth=id==10||id==12||id==16||id==33||id==6;
    bool crest=id==3||id==5||id==25||id==27;
    float along=max(0.,-local.x);
    float wave=passingLight(along);
    float etch=texture2D(hazeField,tooling*vec2(2.8,3.8)).r;
    float wash=texture2D(hazeField,tooling*.54).r;
    vec2 cloudUV=viewPoint.xy*.013+viewPoint.z*.002;
    if(dragonScale<2.){
      // Hold cloud shadows in valley space while the camera orbits. The
      // close scales and their reflected skylight should turn with the rider.
      vec3 world=cameraPosition+viewPoint*mat3(viewMatrix)*dragonScale;
      cloudUV=world.xz*.0024+world.y*.0007;
    }
    float wind=texture2D(hazeField,cloudUV+vec2(.016*seconds,.003*seconds)).r;
    float mist=smoothstep(22.,83.,-viewPoint.z);
    float fine=smoothstep(.11,.74,length(fwidth(n)));
    vec2 enamel=vec2(.6);
    if(face)enamel=skinMap(local);
    float latitude=local.z/max(.001,length(local.yz));
    float mineral=.5;
    if(armor){
      vec2 uv=vec2(local.x,dot(local.yz,vec2(.78,.63)));
      mineral=texture2D(hazeField,uv*vec2(.39,2.31)).r;
      // Light the long curve first. Blend down the bevel normals as each
      // scale gets smaller, including the gaps over the continuous skin.
      if(body)n=normalize(mix(n,contour,.784+.118*mist+.05*fine));
      else if(dot(contour,eye)>0.)n=normalize(mix(n,contour,foreleg?.43:.22));
    }
    float relief=armor?.00063*etch+.00138*mineral:.00162*etch;
    vec3 chased=chase(n,face?.0061*enamel.r+.00087*etch:relief);
    if(scale||face||armor||id==28||id==35)n=chased;
    // Shape the whole volume before adding the finer highlights of each plate.
    vec3 zenith=dragonScale<2.?viewMatrix[1].xyz:vec3(0.,1.,0.);
    float sky=clamp(.5+.5*dot(mix(n,contour,.6),zenith),0.,1.);
    float edge=pow(clamp(1.-dot(n,eye),0.,1.),2.5);
    float slope=dot(contour,key);
    float facing=dot(n,key);
    float wrap=smoothstep(-.56,.85,slope);
    float lit=smoothstep(-.32,.94,facing);
    float flank=body?1.:junction;
    float diffuse=mix(lit,wrap,mix(silk?.57:(scale?.34:.17),.62,flank));
    float gleam=max(0.,dot(n,normalize(key+eye)));
    float rim=pow(max(0.,dot(n,normalize(back+eye))),8.);
    float ao=smoothstep(.035,.97,exposure);
    float opening=smoothstep(.17,.79,wind+.07*breath);
    // Warm sunlight and the green-blue light returned by the valley meet on
    // the same moving surface. Keep the reflected colour in the half-tones.
    vec3 light=mix(vec3(.156,.248,.286),vec3(.827,.722,.592),opening);
    float lower=(1.-wrap)*(.34+.66*(1.-sky));
    light*=mix(vec3(1.),vec3(.651,.931,1.035),lower);
    light*=mix(vec3(1.),vec3(.33,.443,.51),eclipse);
    light*=mix(vec3(1.),vec3(.67,.82,1.03),moon);
    vec3 honey=vec3(1.,.618,.196);
    vec3 gold=vec3(1.,.764,.384);
    vec3 ivory=vec3(1.,.888,.636);
    float brow=face?(1.-smoothstep(.33,.74,abs(local.y)))*
      smoothstep(.34,.81,local.z)*(1.-smoothstep(2.12,2.54,local.x)):0.;
    vec3 base=albedo;
    if(armor){
      float ochre=.41*wash+.42*mineral+.17*etch;
      vec3 gilt=mix(vec3(.363,.154,.041),vec3(.971,.611,.221),ochre);
      base=mix(gilt,albedo,foreleg?.12:mix(.34,.12,flank));
      if(flank>0.){
        float belly=1.-smoothstep(-.72,-.28,latitude+.084*(wash-.5));
        vec3 celadon=mix(vec3(.374,.337,.259),vec3(.71,.659,.493),ochre);
        base=mix(base,celadon,belly*flank);
        // Broad apricot-gold ridges give way to blue jade in the shade.
        // The long wash follows the bind surface through every spinal bend.
        float gilding=smoothstep(-.51,.43,latitude+.094*(mineral-.5));
        vec3 amber=mix(vec3(.59,.234,.043),vec3(1.,.656,.258),.3+.7*wash);
        base=mix(base,amber,.35*gilding*flank);
      }
      base*=.94+.083*grain;
    }
    vec3 cool=mix(vec3(.039,.062,.075),vec3(.151,.205,.25),sky);
    vec3 color=base*(cool+vec3(.9,.763,.552)*diffuse);
    color+=vec3(.011,.024,.026)*(1.-diffuse);
    float glaze=0.;
    if(face){
      // The paired gold shields share the bridge's soft tissue and shadow.
      // Keep a narrow warm reflection at each shoulder, with no dark outline.
      float plate=id==34?1.:0.;
      float lid=carving.z;
      float scroll=smoothstep(.018,.843,carving.x);
      float channel=smoothstep(.0,.49,-carving.x);
      float ridge=smoothstep(.02,.29,carving.w);
      float finish=clamp(.28*grain+.36*wash+.23*etch+.19*enamel.g,0.,1.);
      vec3 jade=mix(vec3(.465,.176,.053),vec3(.984,.658,.331),finish);
      jade*=.817+.306*enamel.g;
      jade*=mix(vec3(1.),vec3(1.008,.906,.786),plate);
      // Signed relief from the original brow. The scroll reflects the
      // sky along its raised edge, while tea gold stays in its channels.
      jade*=mix(vec3(1.),vec3(.62,.48,.34),channel);
      jade=mix(jade,vec3(1.,.789,.405),.76*scroll);
      jade*=mix(vec3(1.),vec3(.673,.403,.239),lid);
      float soft=mix(smoothstep(-.64,.97,facing),wrap,.21);
      float mottling=.17+.62*enamel.r+.27*etch;
      float halfLight=pow(gleam,23.)*mottling;
      vec3 window=normalize(eye+vec3(.16,.39,.02));
      float reflected=pow(max(0.,dot(n,window)),43.)*mottling;
      color=jade*(vec3(.107,.121,.145)+vec3(.732,.656,.54)*soft);
      color+=vec3(1.,.919,.767)*(.267*halfLight+.307*reflected)*(.86+.34*ridge-.27*lid);
      color+=gold*scroll*(.06+.38*reflected+.16*soft);
      color+=ivory*(.115*edge*sky+.28*rim+.03*brow);
      glaze=(.22*rim+.061*edge+.162*halfLight+.041*reflected)*(.26+.74*sky);
    }else if(silk){
      // Celadon in the roots, silk-white tips and a soft, continuous shine
      // through each lock instead of isolated metal glints on every strand.
      float soft=mix(wrap,sky,.34);
      float ends=smoothstep(.07,.91,grain);
      float silkLight=pulse(dot(contour,eye)-.34+.19*wash,.32);
      vec3 roots=mix(vec3(.035,.07,.086),vec3(.394,.422,.416),soft);
      color=mix(roots,vec3(.82,.866,.852)*(.27+.74*soft),.27+.61*ends);
      color*=.52+.51*lit+.121*etch;
      color+=ivory*(.13*silkLight+.27*rim+.084*edge)*(.54+.48*grain);
      glaze=(.105+.71*ends)*(.061+.65*rim+.16*edge);
      if(head){
        float fibre=id==24||id==25||id==31?1.:0.;
        float white=mix(.43,.86,ends)+.107*soft;
        float feather=.264+.448*soft+.148*lit+.116*wash+.054*etch;
        vec3 ivorySilk=mix(vec3(.506,.638,.664),vec3(.995,.966,.883),.42*ends+.58*soft);
        vec3 tint=id==25?vec3(.909,.451,.124):ivorySilk;
        float ribbon=pulse(grain-.58-.14*wash,.134);
        color=mix(color,tint*(white*feather+.106*rim+.165*ribbon),.41+.507*fibre);
        // Keep the brows rooted in the brow bone. The source mask ends
        // at the temple, leaving the loose hair to pick up mountain mist.
        vec3 spun=mix(vec3(.33,.157,.045),vec3(.992,.766,.404),ends);
        vec3 browSilk=mix(spun,ivory,smoothstep(.46,.974,grain)*.68);
        color=mix(color,browSilk*(.312+.651*feather+.137*ribbon),.68*carving.y);
        glaze*=.61-.33*fibre;
      }
      if(id==4){
        color*=mix(vec3(.79,.565,.286),ivory,smoothstep(.05,.57,grain));
        glaze+=.141+.109*sin(11.*grain-2.6*seconds);
      }
    }else if(armor){
      float sheen=pow(gleam,8.)*(.6+.62*mineral);
      color+=ivory*(mix(.108,.145,flank)*sheen+.065*edge*sky+.146*rim);
      color+=vec3(.061,.098,.093)*(1.-wrap)*(.67+.58*mineral);
      glaze=(.153*rim+.073*edge+.068*sheen)*(.33+.67*sky);
    }else if(!mouth){
      float sheen=pow(gleam,mix(scale?30.:19.,9.,fine))*(1.-.63*fine);
      color+=ivory*((scale?.388:.148)*sheen+.098*edge*sky+.36*rim);
      if(id==8||id==15){
        // Let the spurs and the fingers holding the pearl catch the same
        // broken light as the shoulder on the close underside pass.
        color*=.74+.39*wash+.126*etch;
        color+=vec3(.073,.116,.121)*(1.-wrap)*(.49+.68*wash);
        glaze=(.082+.21*edge+.245*rim)*(.26+.74*wash);
      }
      if(id==35){
        float tip=smoothstep(1.8,4.8,length(local.yz)-.24*local.x);
        float vein=1.-smoothstep(.017,.051,abs(wash+.091*etch-.605));
        vec3 antler=mix(vec3(.203,.084,.035),vec3(.744,.41,.154),tip);
        color=mix(color*.55,antler*(.23+.79*lit),.72)*(.777+.203*wash+.23*etch);
        color+=gold*(.027+.066*tip)*vein*tip;
        glaze=tip*(.021+.444*edge+.079*vein+.06*tip*tip);
      }
      if(crest)glaze=(.14+.83*grain)*(.21+.65*rim+.35*edge);
    }
    float shade=mix(silk?.154:.078,1.,ao);
    if(armor)shade=mix(body?.567:.349,.913,mix(ao,exposure,.71));
    if(face)shade=mix(.16+.411*brow,1.,mix(ao,exposure,.5));
    if(silk&&head)shade=mix(.207,1.,smoothstep(.043,.893,exposure));
    color*=light*shade;
    // Local sky bounce ties the unlit scales to the blue-green valley below.
    if(!mouth){
      float shadow=(1.-diffuse)*(.26+.74*ao);
      color+=vec3(.009,.018,.023)*shadow*(1.-.55*sky);
      color+=vec3(.019,.055,.054)*edge*(1.-wrap)*exposure;
      color+=gold*(.109+.175*breath+.49*eclipse)*rim*exposure;
    }
    float radiance=(.39+.86*wave+.35*breath+.19*eclipse)*(1.-.43*moon);
    // A brief hush before the mouth opens lets the crest catch the returning
    // light while the coils are still in the shade of the cloud bank.
    float hush=pulse(seconds-13.32,.58);
    color*=1.-hush*(head?.12:.32);
    color+=mix(honey,gold,.55*wrap)*glaze*radiance*(.19+.81*ao);
    // One luminous rim belongs to the entire coil. The underside receives
    // cooler reflected light from the cloud banks and the hills beneath it.
    vec3 amberLight=vec3(1.,.459,.083);
    float sunlight=(.093+.346*wave+.073*breath+.071*eclipse)*(.52+.91*wind);
    if(body){
      float rimLight=pow(1.-clamp(dot(contour,eye),0.,1.),2.25);
      float high=smoothstep(-.68,.77,latitude);
      float current=goldCurrent(along,latitude,wash,wave);
      float shine=rimLight*(.47+1.29*high)+.172*high*high;
      float glancing=dot(contour,normalize(key+eye));
      float satin=pulse(glancing-.78+.21*wind-.13*wash,.162);
      float metal=(.41+.59*mineral)*(.47+.53*ao);
      color*=mix(vec3(.96,.916,.872),vec3(1.08,1.02,.93),high);
      color+=amberLight*(shine*sunlight+.068*wave*high);
      color+=gold*metal*satin*(.014+.236*wave+.061*breath)*(.31+.72*wash);
      color+=mix(amberLight,gold,.45)*current*(.24+.77*ao);
      // A sweeping cloud border sits under the glaze. Its width is filtered
      // in screen space so the gold thread fades cleanly at flight distance.
      float curl=sin(along*.87+.34*sin(along*.54));
      float band=latitude+.185-.097*curl-.056*sin(along*1.94+curl);
      float trace=band-.148-.079*cos(1.34*along-.72*curl);
      float filterWidth=clamp(.73*fwidth(band),.001,.43);
      float seam=pulse(band,.019+filterWidth)*.019/(.019+filterWidth);
      float thread=pulse(trace,.012+filterWidth)*.012/(.012+filterWidth);
      float taper=smoothstep(.57,3.62,along)*(1.-smoothstep(36.,46.,along));
      float depth=.37+.63*ao;
      float foil=depth*taper*(.34+.59*wash+.29*wave);
      float lacquer=pulse(band-.21,.53)*(.27+.73*high);
      color+=mix(honey,ivory,satin)*foil*(.19*seam+.13*thread+.076*lacquer);
      color+=vec3(.059,.073,.061)*(1.-high)*(.49+.51*sky)*depth;
      color+=honey*foil*(.158*rimLight+.131*satin)*(.57+.44*high);
    }else if(foreleg&&armor){
      float glancing=pow(clamp(1.-dot(contour,eye),0.,1.),2.25);
      color+=mix(amberLight,gold,.32)*sunlight*(.27*glancing+.134*wave)*(.41+.59*ao);
      color+=mix(vec3(.026,.055,.048),gold*.119,sky)*(.54+.46*ao);
    }else if(silk||crest||id==35){
      float tip=smoothstep(.2,.93,grain);
      color+=amberLight*sunlight*(.34*rim+.31*edge+.74*tip*tip)*(.25+.75*ao)*(head?.58:1.);
      float silkEdge=tip*(.14+.64*rim+.17*lit)*(.42+.58*ao);
      float gather=pulse(grain-.77+.61*hush,.153);
      color+=mix(amberLight,ivory,tip)*silkEdge*(.56*wave+.41*breath+.31*hush);
      float comb=pulse(grain-.62-.19*wind,.29);
      vec3 floss=mix(vec3(.38,.57,.64),ivory,smoothstep(.05,.94,grain));
      color+=floss*(.04+.097*comb+.087*rim)*(.44+.56*ao)*(.68+.32*wave);
      if(head)color+=gold*gather*(.042+.46*hush+.22*breath)*ao;
    }else if(armor){
      color+=amberLight*sunlight*(.071+.44*edge+.22*rim);
    }else if(face){
      color+=amberLight*sunlight*(.093*edge+.17*rim)*ao;
      color+=mix(vec3(.034,.048,.046),honey*.098,sky)*(.41+.59*ao)*(.67+.33*wash);
    }
    if(id==35)color+=honey*rim*(.16+.47*wave);
    if(face||carving.y>0.){
      // A soft reflection across the bridge connects the gilded scales
      // with the warm roots of the white eyebrows. Modulate in bind space.
      float plane=smoothstep(.24,.85,local.z+.088*etch);
      float strip=pulse(dot(n,normalize(eye+key))-.83+.056*wash,.17);
      float catchLight=(.023+.066*plane+.094*strip)*(.31+.69*ao);
      color+=mix(amberLight,ivory,strip*.66)*catchLight*(.74+.42*wave);
      color+=gold*max(0.,carving.x)*(.046+.101*strip);
      if(carving.z>0.){
        float moisture=smoothstep(.078,.291,carving.w)*carving.z;
        float shadow=smoothstep(.416,.58,local.z);
        color*=mix(vec3(1.),vec3(.81,.58,.48),carving.z);
        color*=1.-carving.z*(.22*shadow+mist*(.44+.17*shadow));
        color+=vec3(.972,.524,.174)*moisture*(.028+.125*strip+.097*rim);
      }
    }
    if(section==9.){
      float resonance=.32+.51*wave+1.16*hush+.79*breath;
      vec3 jade=vec3(.255,.933,.782);
      if(id==11){
        color=pearl(n,eye,key,edge,ao)*(.57+.32*opening+.19*breath);
        float caustic=pulse(n.y+.51+.33*n.x-.3*wind,.21);
        color+=jade*resonance*(.056+.56*caustic+.24*edge);
      }else{
        vec3 toOrb=pearlCentre-vec3(0.,0.,recession)-viewPoint;
        float r2=max(.08,dot(toOrb,toOrb));
        float reflected=smoothstep(-.35,.9,dot(n,toOrb)*inversesqrt(r2));
        float nearOrb=1.-smoothstep(.22,1.48,r2);
        color+=jade*(.02+.041*reflected)*resonance*nearOrb/r2;
      }
    }
    ${expressionFragment}
    if(id==7)color+=ivory*breath*(.036+.29*grain);
    if(id==10||id==12){
      float fire=breath*(1.-smoothstep(.03,.52,abs(local.y)))*pulse(local.x-2.65,.68);
      float warmth=.67+.33*wash+.12*sin(5.7*seconds+3.*local.x);
      color=color*vec3(.81,.376,.25)+vec3(1.,.187,.016)*warmth*fire*(id==12?.223:.178);
    }
    float fog=.005+.061*mist+.295*mist*mist*wind;
    vec3 haze=valleyFog*mix(vec3(.313,.56,.599),vec3(.942,.904,.827),wind);
    float cloud=smoothstep(.14,.92,wind+.18*(1.-sky))*smoothstep(38.,78.,-viewPoint.z);
    color=mix(color,haze,fog+.056*cloud);
    gl_FragColor=vec4(mix(color,haze,veil),1.);
    if(dragonScale<2.){
      float range=length(viewPoint)*dragonScale;
      float hazeAmount=1.-exp(-range*range*.000005);
      float crestShadow=smoothstep(-.27,.9,dot(n,key));
      float leg=step(6.5,section)*(1.-step(11.5,section));
      float shadeFromRider=body?pulse(local.x+7.14,1.82)*pulse(local.y,.84)*smoothstep(.78,1.19,local.z):0.;
      vec3 gold=color*mix(vec3(.75,.82,.85),vec3(1.04,.98,.83),crestShadow);
      if(section==2.||section==12.){
        float fibre=texture2D(hazeField,vec2(local.x*.54,(local.y+.32*local.z)*18.)).r;
        vec3 strand=mix(vec3(.53,.56,.54),vec3(1.09,1.02,.89),.61*grain+.39*fibre);
        gold*=strand;
        if(section==12.){
          float light=smoothstep(.08,.93,grain);
          vec3 root=id==4?vec3(.291,.152,.061):vec3(.284,.269,.198);
          gold=mix(root*(.52+.48*wash),gold,.17+.61*light);
        }
      }
      if(body){
        float mane=pulse(local.y,.54)*smoothstep(.7,1.1,local.z);
        float arm=pulse(local.x+8.68,1.62)*pulse(local.z+.27,.77);
        gold*=1.-.19*mane-.21*arm;
      }
      if(face||silk||id==35){
        float keySide=.31+.69*sky;
        float warmth=(.58+.42*wash)*(.18+.82*ao)*keySide;
        vec3 sunset=mix(vec3(1.,.618,.248),ivory,lit);
        gold+=sunset*warmth*(.044+.044*wave+.034*rim);
      }
      if(leg>.5&&id!=11){
        // Wrap the same reflected light around the wrists as the flanks.
        // The fine warm line runs along the knuckles and claws in shade.
        float crest=smoothstep(-.48,.89,facing);
        float rimLight=pow(1.-clamp(dot(n,eye),0.,1.),2.);
        gold+=mix(honey,ivory,crest)*(.028+.073*crest+.049*rimLight)*(.29+.71*ao);
      }
      gold*=mix(vec3(1.),vec3(.60,.66,.79),moon)*(1.-.58*shadeFromRider-.068*leg*(1.-junction));
      gl_FragColor=vec4(mix(gold,valleyFog,mix(hazeAmount,1.,veil)),1.-smoothstep(.55,1.,veil));
    }
  }`

export async function createDragon(scene,art,moon,spill,player=terrace){
  const focusOnPlayer=dragonGaze(player)
  const rig=flyingRig(spill)
  const {geometry,shapes,stageCount}=await unpack(rig)
  const skin=new T.DataTexture(enamel,512,512,T.RGFormat)
  skin.wrapS=skin.wrapT=T.RepeatWrapping
  skin.generateMipmaps=true
  skin.minFilter=T.LinearMipmapLinearFilter
  skin.magFilter=T.LinearFilter
  skin.needsUpdate=true
  const u={rig:{value:rig.map},pivot:{value:rig.pivot},seconds:{value:0},framing:{value:1},recession:{value:0},dragonScale:{value:4.25},
    hindKnee:{value:rig.hindL.knee},hindAnkle:{value:rig.hindL.ankle},
    skinField:{value:skin},flex:{value:rig.flex},sweep:{value:rig.sweep},
    callOrigin:{value:new T.Vector3()},callAge:{value:0},
    pearlCentre:{value:rig.pearlCentre},vapourField:{value:art.vapour},
    shapes:{value:shapes},weights:{value:rig.weights},aimOffset:{value:new T.Vector2()},eclipse:{value:0},
    airflow:{value:new T.Vector3()},wakeClock:{value:0},lungs:{value:new T.Vector4()},expression:{value:new T.Vector4()},
    convergence:{value:0},pupil:{value:.2},skull:{value:new T.Quaternion()},breath:{value:0},veil:{value:0},moon,hazeField:{value:art.noise},valleyFog:{value:scene.fog.color}}
  const dragon=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:u,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,alphaToCoverage:true
  }))
  dragon.name='云吟 · 臻光 r4 · 至臻金 · 五爪随身'
  dragon.visible=false
  dragon.frustumCulled=false
  dragon.layers.set(1)
  const lightForFlight=addDragonLight(dragon,u)
  scene.add(dragon)
  const voice={mouth:new T.Vector2(),source:new T.Vector2()}
  let lastCall=null
  function project(point,target,aspect){
    const scale=u.framing.value/(u.recession.value-point.z)
    target.set(point.x*scale/aspect,point.y*scale).add(u.aimOffset.value).multiplyScalar(.5)
  }
  return function update(t,camera,bell,path){
    if(path){
      dragon.visible=path.fade<.995
      if(!dragon.visible)return
      geometry.setDrawRange(0,geometry.index.count)
      lightForFlight(true)
      u.dragonScale.value=dragonScale
      u.framing.value=camera.projectionMatrix.elements[5]
      u.aimOffset.value.set(0,0)
      u.recession.value=u.eclipse.value=u.breath.value=0
      u.seconds.value=24+path.age
      u.wakeClock.value=path.wave
      u.veil.value=path.fade
      const {lead,lean,phase,surge,breathing,exhale,neckYaw,lookYaw,neckPitch,lookPitch}=path.motion
      u.lungs.value.set(breathing-.46,exhale,lookYaw-neckYaw,lookPitch-neckPitch)
      u.airflow.value.set(smoothstep(path.speed,2,45),.3*lead+.7*lean,surge)
      const flow=2.66+.31*Math.sin(phase*.59)+.19*(breathing-.47)+.086*Math.sin(path.age*1.13)
      rig.sample(flow,0,path,camera)
      focusOnPlayer(t,camera,rig,u,path)
      return
    }
    if(t<0||t>=dragonEnd-emergence){
      if(dragon.visible)for(const point of spill)point.w=0
      dragon.visible=false
      return
    }
    dragon.visible=true
    geometry.setDrawRange(0,stageCount)
    const aspect=camera.aspect
    u.seconds.value=t
    lightForFlight(false)
    u.dragonScale.value=4.25
    const {roar,pass,gust}=bell
    const rise=(a,b)=>smoothstep(t,a,b)
    const turn=rise(10.82,12.86)-rise(17.6,19.14)
    const depart=rise(18.21,21.39)
    // Let the first pass hang overhead, then let the rest of the spine
    // catch up behind the cloud bank before the turn towards the player.
    const linger=rise(3.76,5.27)
    const flight=t+.486*(rise(2.76,3.76)-linger)-.358*(linger-rise(5.27,8.16))
    const address=rise(11.86,13.68)-rise(16.93,18.34)
    const lens=rig.sample(flight,address)
    const wide=clamp(aspect/1.64,.37,1)
    // After crossing the valley, hold a wide lens through the call. Keep
    // receding as the neck uncoils so the exit never dives back at the bell.
    // Frame the four feet together as the cloud rolls back, without
    // stretching the spine or moving a wrist away from its socket.
    const unfurl=rise(13.06,15.32)-rise(17.48,19.41)
    const focus=lerp(lens*(1.58-.31*pass),1.36,rise(9.53,12.39))-.157*unfurl-.24*depart
    const pan=.12*(1-rise(1.18,2.58))-.63*(rise(2.45,3.72)-rise(4.47,5.66))-
      .057*(rise(18.48,19.24)-rise(19.81,20.91))-.158*turn
    const approach=rise(2.87,3.94)-rise(4.55,5.42)
    const height=.092+.07*pass+.064*turn+.11*unfurl-.077*(rise(18.15,19.35)-rise(19.35,21.68))-.049*approach
    u.breath.value=roar
    const intake=rise(12.31,13.42)-rise(13.57,15.95)
    const exhale=rise(14.67,16.29)-rise(16.41,18.08)
    u.lungs.value.set(.79*intake-.34*exhale+.27*approach,0,0,0)
    u.airflow.value.set(0,0,0)
    u.eclipse.value=rise(4.77,5.68)-rise(6.4,7.96)
    u.recession.value=12.6*rise(6.15,9.24)+8.3*rise(9.62,12.05)+6.7*rise(17.81,19.31)
    const format=lerp(wide,clamp(aspect/1.12,.47,1),turn)
    const ascent=rise(21.23,23.98)*lerp(1.19,.37,wide)
    u.framing.value=3.55556*focus*format*(1+.064*approach)
    u.aimOffset.value.set(pan*wide/aspect*1.78,lerp(.24,height,wide)+.019*gust+ascent)
    focusOnPlayer(t,camera,rig,u)
    u.veil.value=.73*(1-rise(0,1.51))+.42*rise(20.7,23.34)
    // Capture the mouth at the start of the cry, even between two frames.
    // The released air still moves with the lens as the head pulls away.
    const origin=u.callOrigin.value
    const previous=u.callAge.value
    const age=bell.time-roarStart
    if(bell!==lastCall||age<=0)origin.copy(rig.jaw)
    else if(previous<0)origin.lerp(rig.jaw,-previous/(age-previous))
    lastCall=bell
    u.callAge.value=age
    project(rig.jaw,voice.mouth,aspect)
    project(origin,voice.source,aspect)
    // Project a handful of points along the actual moving spine through the
    // same lens. The vapour lights up only where the dragon comes close.
    const glow=(rise(.08,1.65)-rise(20.64,23.54))*(.71+.29*roar)
    for(let i=0;i<spill.length;i++){
      const p=spill[i]
      const magnification=.5*u.framing.value/Math.max(.1,u.recession.value-p.z)
      const radius=clamp(magnification*(6.4-i*.48),.131,.56)
      p.set(p.x*magnification+.5*u.aimOffset.value.x*aspect,
        p.y*magnification+.5*u.aimOffset.value.y,1/(radius*radius),glow*(1-i*.092))
    }
    return voice
  }
}
