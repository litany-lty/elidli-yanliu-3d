import {MathUtils,Vector3} from 'three'

// Relative to the imported foreleg and the unscaled cross-section at the
// pelvis. The spine, riding seat and the head keep their original anchors.
export const armScale=.82
export const hindRatio=1.04
export const pawScale=1.01

// Bind distances exclude the muzzle and the tail brush. The short side
// of the golden section runs from the shoulder to the hip.
const spineLength=47
export const shoulderStation=8.78
const shortShare=(3-Math.sqrt(5))/2
export const hipStation=shoulderStation+(spineLength-shoulderStation)*shortShare
export const hipJoint=Math.round(100*hipStation/spineLength)
// Frame of reference for the imported animation and packed skin weights.
export const sourceHip=55
export const hipDepth=.43
export const hipWidth=.72
const hipGain=.30

const {smoothstep,clamp}=MathUtils
const point=new Vector3(),normal=new Vector3(),delta=new Vector3()

// Smooth radial change from the back of the rib cage to the hips. Fit the
// dorsal crest with the skin, including split normals and shape-key deltas.
export function fitTrunk(i,positions,normals,shapes,first,count){
  const x=-positions[3*i]
  if(x<=14||x>=39)return
  // The source already has a swelling at the old pelvis. Fade the new
  // crest into it sooner on the tail side and leave a dip behind the ribs.
  const peak=hipStation-.47
  const run=x<peak?peak-14:peak-39
  const t=1+(x-peak)/run
  const base=.117
  const width=x<peak?5.6:-4.34
  const u=Math.max(0,1+(x-peak)/width)
  const scale=1+base*t*t*(3-2*t)+(hipGain-base)*u*u*(3-2*u)
  const slope=-6*(base*t*(1-t)/run+(hipGain-base)*u*(1-u)/width)
  const y=positions[3*i+1],z=positions[3*i+2]
  positions[3*i+1]=y*scale
  positions[3*i+2]=z*scale
  normal.fromArray(normals,3*i)
  normal.x=scale*normal.x-slope*(y*normal.y+z*normal.z)
  normal.normalize().toArray(normals,3*i)
  for(let j=first;j<first+count;j++){
    shapes[4*j+1]=shapes[4*j+1]*scale+shapes[4*j]*y*slope
    shapes[4*j+2]=shapes[4*j+2]*scale+shapes[4*j]*z*slope
  }
}

// Shorten the two foreleg segments along their own axes. The five digits
// and the pearl translate rigidly with the wrist, preserving the grip.
export function fitForeleg(bind,left,pearl){
  const shoulder=left?101:103,elbow=left?181:188,wrist=elbow+1
  const start=new Vector3().fromArray(bind,4*shoulder)
  const hinge=new Vector3().fromArray(bind,4*elbow)
  const hand=new Vector3().fromArray(bind,4*wrist)
  const axis=hand.clone().sub(start).normalize()
  const upper=hinge.clone().sub(start),lower=hand.clone().sub(hinge)
  const split=axis.dot(upper),end=split+axis.dot(lower)
  const shift=armScale-1
  upper.multiplyScalar(shift)
  lower.multiplyScalar(shift)
  const translation=upper.clone().add(lower)
  hinge.add(upper).toArray(bind,4*elbow)
  const last=left?wrist+5:wrist
  for(let id=wrist;id<=last;id++)point.fromArray(bind,4*id).add(translation).toArray(bind,4*id)
  if(!left)point.fromArray(pearl).add(translation).toArray(pearl)

  const slope=new Vector3()
  return function fitVertex(i,positions,normals,shapes,first,count){
    point.fromArray(positions,i*3).sub(start)
    const s=point.dot(axis)
    if(s<=0)return
    const upperHalf=s<split
    const span=upperHalf?split:end-split
    const t=clamp((s-(upperHalf?0:split))/span,0,1)
    const move=upperHalf?upper:lower
    point.add(start)
    if(!upperHalf)point.add(upper)
    point.addScaledVector(move,smoothstep(t,0,1)).toArray(positions,3*i)
    slope.copy(move).multiplyScalar(6*t*(1-t)/span)
    normal.fromArray(normals,i*3)
    normal.addScaledVector(axis,-slope.dot(normal)/(1+axis.dot(slope))).normalize().toArray(normals,i*3)
    for(let j=first;j<first+count;j++){
      delta.fromArray(shapes,4*j)
      delta.addScaledVector(slope,delta.dot(axis)).toArray(shapes,4*j)
    }
  }
}
