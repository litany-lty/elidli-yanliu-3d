import * as T from 'three'
import {random,instances,shadeCanopy} from './materials.js'
import {lookout,crossing} from './cloudbridge.js'

const {abs,sin,cos,pow,max,min}=Math
const ridge=new Float32Array(160*160)

// Sample only the rocks near the approach. The rest of the world uses the terrain grid.
export function rockTop(x,z){
  const i=Math.round((x+5)*4),j=Math.round((z+116)*4)
  if(i<0||j<0||i>=160||j>=160)return 0
  return ridge[i+160*j]
}

export function outcrops(scene,material,art,ground,lipX,spring){
  const source=new T.IcosahedronGeometry(1,2).attributes.position
  const positions=[],colors=[],growth=[]
  const rng=random(4517)
  const stretch=v=>Math.sign(v)*pow(abs(v),.61)
  function rock(x,y,z,w,h,d,angle=0){
    const a=sin(angle),b=cos(angle)
    const phase=rng()*6.28,tilt=(rng()-.5)*.33
    const light=.68+rng()*.47
    for(let i=0;i<source.count;i++){
      const u=stretch(source.getX(i)), v=stretch(source.getY(i)),s=stretch(source.getZ(i))
      const seam=.079*sin(phase+s*3+u*4)+.055*cos(v*6+phase)+.037*sin(9*u-4*s)
      const px=w*(u*(.89+seam)+tilt*v)
      const pz=d*(s*(.94+seam)+v*.115)
      const py=h*(v*(.87+seam)+tilt*u*.56)
      positions.push(x+b*px-a*pz,y+py,z+a*px+b*pz)
      const c=(.73+.23*v+.8*seam)*light
      colors.push(c,c*1.018,c*.985)
    }
    const reach=Math.ceil(Math.hypot(w,d)*4)+2
    const cx=Math.round((x+5)*4),cz=Math.round((z+116)*4)
    for(let j=max(0,cz-reach);j<=min(159,cz+reach);j++){
      for(let i=max(0,cx-reach);i<=min(159,cx+reach);i++){
        const dx=i*.25-5-x,dz=j*.25-116-z
        const r=pow((dx*b+dz*a)/(w+.17),4)+pow((dz*b-dx*a)/(d+.18),4)
        if(r>1)continue
        const top=y+h*pow(1-r,.25)
        const index=i+160*j
        ridge[index]=max(top,ridge[index])
      }
    }
  }
  function moss(x,y,z,w){
    for(let i=0;i<4;i++){
      const s=w*(.58+rng()*.67)
      growth.push([x+(rng()-.5)*w,y,z+(rng()-.5)*.45*w,s*1.36,s*.59,1,i*1.31,0x929654])
    }
  }
  // Buttresses flanking the source, separated by dark seams.
  for(const side of [-1,1]){
    const at=lipX+(side<0?-3.26:3.61)
    rock(at,41.2,-101.19,1.76,5.83,1.63,side*.22)
    rock(at+.19*side,36.6,-100.2,1.58,3.37,1.19,-side*.33)
    rock(at+.78*side,43.6,-100.07,1.25,2.65,1.15,side*.17)
    for(let j=0;j<9;j++){
      const x=at+(rng()-.57)*2.47
      const z=-101.11+(rng()-.5)*1.63
      const w=.56+rng()*.89
      rock(x,46.28+.64*rng(),z,w,w*.7,1.3*w,rng())
      if(j%2===0)moss(x,47.08,z,.75+rng()*.76)
    }
    for(let j=0;j<9;j++){
      const z=-102.4-j*.8
      const x=spring(z).center+side*(3.13+rng()*.77)
      const w=.46+rng()*.86
      rock(x,46.72,z,w,.59*w,1.23*w,rng())
      if(j%2)moss(x,47,z,w)
    }
  }
  for(const [x,y,z,w,h,d] of [
    [lipX+.6,25.64,-96.75,1.01,1.54,.67],
    [lipX+.29,21.95,-96.82,1.88,3.65,1.18],
    [lipX-3.72,22.54,-96.37,1.55,5.63,1.76],
    [lipX-2.84,25.92,-96.56,1.07,1.55,1.25],
    [lipX+3.97,23.93,-96.17,2.05,4.07,1.84],
    [lipX+5.6,19.65,-94.81,2.24,7.77,2.39],
    [lipX+3.81,24.83,-94.11,1.54,1.55,1.96],
    [lipX-2.82,7.14,-95.54,1.14,7.66,2.57],
    [lipX+2.55,3.7,-93.82,1.68,5.19,2.56],
    [lipX+8.58,25.93,-98.03,2.36,8.56,4.02],
    [1.74,42.69,-108.47,3.82,4.28,2.32],
    [5.84,40.85,-107.51,2.94,5.21,1.67],
    [4.83,38.61,-105.89,2.6,2.04,1.53],
    [3.16,46.51,-108.38,1.98,.92,1.31]
  ])rock(x,y,z,w,h,d,rng()*.6-.3)
  for(const [x,y,z,w] of [[2.7,46.8,-107.3,3.4],[4.7,40,-105.3,1.86],[lipX+4.2,25.31,-94.41,1.46],[lipX-4.04,26.48,-96.17,1.31],[lipX-4.36,45.98,-99.39,1.71],[lipX+4.14,46.12,-99.1,1.46]]){
    moss(x,y,z,w)
  }
  for(let j=0;j<38;j++){
    const a=j*2.4
    const w=.63+rng()*1.12
    const x=lookout.x+5.43*cos(a),z=lookout.z+5.51*sin(a)
    if(crossing(x,z)||z< -94&&x>3.3&&x<8.51)continue
    const y=min(43.26,ground(x,z)+1.6)
    if(y<28)continue
    rock(x,y-1.62,z,w,2.14,w*1.5,a)
    if(j%3===0)moss(x,y+.18,z,w*.88)
  }
  for(let j=0;j<46;j++){
    const x=lipX+(rng()-.5)*14.1,z=-92+(rng()-.5)*5.2
    const r=.27+rng()*.81
    rock(x,-.36,z,r,r*.85,r*1.3,1.6*rng())
  }
  for(const [cx,cz,scale] of [[-14.5,-47,1.3],[-16,-55,.78],[-15.7,-63,1.18],[-10,-71,1.7],[-4,-70,.93],[-5.6,-52,.82]]){
    for(let i=0;i<7;i++){
      const x=cx+(rng()-.5)*scale*2,z=cz+(rng()-.5)*scale*2.4
      const w=scale*(.29+.67*rng()),y=ground(x,z)
      if(y< -1.15)continue
      rock(x,y-.26,z,w,w*.73,w*1.42,.42*rng())
      if(i%2===0)moss(x,y+.42*w,z,w*1.29)
    }
  }
  // Break up the exposed triangular lip on the approach to the falls.
  rock(1.53,20.42,-85.6,1.55,2.71,1.28,.08)
  rock(2.19,18.78,-85.25,1.17,3.2,1.41,-.31)
  rock(.52,21.34,-86.05,1.21,1.52,1.05,.34)
  moss(1.64,22.59,-85.36,1.7)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  const crags=new T.Mesh(geometry,material)
  crags.name='云门叠岩'
  crags.receiveShadow=crags.castShadow=true
  scene.add(crags)
  const copse=new T.PlaneGeometry().translate(0,.39,0)
  const foliage=new T.MeshLambertMaterial({map:art.trees[3],side:T.DoubleSide,alphaTest:.469,alphaToCoverage:true})
  foliage.onBeforeCompile=shadeCanopy
  instances(scene,copse,foliage,growth)
}
