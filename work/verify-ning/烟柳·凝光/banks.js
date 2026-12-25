import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {instances,random,periodicNoise,clamp,shadeCanopy,smoothstep} from './materials.js'
import {ground,pathX,pathY,trailEnd} from './ground.js'

const {sin,cos,PI,abs,exp}=Math

// The alpha channel carries light transmission. The silhouette is solid geometry,
// so the veins and thinner margins can be filtered all the way down to a pixel.
function leafSurface(){
  const width=128,height=256
  const pigment=periodicNoise(width,5,916)
  const texels=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++){
    const t=(y+.5)/height
    for(let x=0;x<width;x++){
      const u=(x+.5)*2/width-1
      const d=abs(u)
      const stain=pigment[(y%width)*width+x]
      const midrib=exp(-((d/(.017+.023*(1-t)))**2))
      const phase=t*8.3-d*(.58+.37*d)+.13*sin(12*t)+(u<0?.23:0)
      const rib=phase-Math.round(phase)
      const veins=exp(-185*rib*rib)*(1-.69*d)
      const pleat=.041*sin(2*PI*phase)+.024*sin(4*PI*phase)
      const edge=d**7
      const tone=.49+.18*t+.14*sin(PI*t)+.20*stain+pleat+.155*veins+.35*midrib
      const i=(y*width+x)*4
      texels[i]=255*(tone+.15*edge+.05*veins)
      texels[i+1]=255*(tone+.09*edge)
      texels[i+2]=255*(tone-.10*edge+.075*(1-t))
      texels[i+3]=255*(.3+.23*t+.45*edge-.21*midrib-.12*veins)
    }
  }
  const texture=new T.DataTexture(new Uint8Array(texels.buffer),width,height)
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.generateMipmaps=true
  texture.anisotropy=4
  texture.needsUpdate=true
  return texture
}

// A leaf and its attachment use the same gust. Convert the offset back to
// blade space before Three applies the instance transform and shadow projection.
function willowWind(shader,clock){
  shader.uniforms.clock=clock
  shader.vertexShader='attribute float sway; uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    #ifdef USE_INSTANCING
      vec3 anchor=instanceMatrix[3].xyz;
    #else
      vec3 anchor=position;
    #endif
    float phase=anchor.x*.72+anchor.z*.39;
    float drift=.049*sin(clock*1.18+phase)+.014*sin(clock*2.05+anchor.y);
    vec3 offset=sway*vec3(drift,0.,.034*cos(clock*1.08+phase*.72));
    #ifdef USE_INSTANCING
      mat3 basis=mat3(instanceMatrix);
      offset=transpose(basis)*offset/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
    #endif
    transformed+=offset;
  `)
}

function foliageMaterial(map,clock){
  const material=new T.MeshLambertMaterial({side:T.DoubleSide,map})
  if(clock)material.defines={WILLOW:1}
  material.onBeforeCompile=shader=>{
    if(clock)willowWind(shader,clock)
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_lambert_pars_fragment>',`
      #include <lights_lambert_pars_fragment>
      float transmissionMask;
      // Broad, two-sided response avoids a hard flip when the eye crosses a fold.
      void lightLeaf(const in IncidentLight light, const in vec3 positionView,
          const in vec3 n, const in vec3 eye, const in vec3 coatNormal,
          const in LambertMaterial leaf, inout ReflectedLight result){
        float cosine=abs(dot(n,light.direction));
        float back=saturate(-dot(eye,light.direction));
        vec3 glow=vec3(.96,.68,.12)*transmissionMask*back*back;
        vec3 irradiance=light.color*(.16+.69*cosine);
        float sheen=saturate(dot(eye,reflect(-light.direction,n)));
        result.directDiffuse+=irradiance*(BRDF_Lambert(leaf.diffuseColor)*(1.+glow)+.0026*pow4(sheen));
      }
      #undef RE_Direct
      #define RE_Direct lightLeaf
    `).replace('#include <map_fragment>',`
      #include <map_fragment>
      transmissionMask=diffuseColor.a;
      diffuseColor.a=1.;
    `).replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal*=faceDirection;
    `)
  }
  return material
}

// Interior cross sections share smooth normals. Each end is a single point.
function blade(rows,columns,shape){
  const positions=[0,0,0],uv=[.5,0],indices=[]
  const stride=columns+1
  for(let i=1;i<rows;i++){
    const t=i/rows
    const start=positions.length/3
    for(let j=0;j<=columns;j++){
      const u=j/columns
      positions.push(...shape(u*2-1,t))
      uv.push(u,t)
      if(j===columns)continue
      const current=start+j,prev=current-stride
      if(i===1)indices.push(0,current,current+1)
      else indices.push(prev,current,prev+1,prev+1,current,current+1)
    }
  }
  const tip=positions.length/3
  positions.push(...shape(0,1))
  uv.push(.5,1)
  for(let i=tip-stride;i<tip-1;i++)indices.push(i,tip,i+1)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Wrap the fine inner foliage around each branch. Fade the photographed
// trunk out of the atlas and leave the outer silhouette to individual leaves.
function willowSprays(scene,map,clusters) {
  const shape=new T.PlaneGeometry(1,1,12,10)
  const {position,uv,normal}=shape.attributes
  const colors=[]
  for(let i=0;i<position.count;i++){
    const u=uv.getX(i),v=uv.getY(i),side=2*u-1
    const fall=1-v
    const depth=.224*sin(fall*2.66)+.038*sin(7*side+5*v)-.29*side*side
    position.setXYZ(i,side*(.49+.07*fall)+.02*sin(7*v),v-.737-.068*side*side,depth)
    normal.setXYZ(i,side*.45,.55+v*.55,.29)
    const light=.72+.68*v
    const stem=1-smoothstep(abs(u-.43-.25*fall),.072,.175)
    colors.push(light,light,.92*light,1-stem*(1-smoothstep(v,.32,.56)))
  }
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  const mat=new T.MeshLambertMaterial({map,side:T.DoubleSide,alphaTest:.43,alphaToCoverage:true,vertexColors:true})
  mat.onBeforeCompile=shader=>{
    shadeCanopy(shader)
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.a *= (.83+.13*vMapUv.y)*smoothstep(1.4,6.2,vViewPosition.z);
    `).replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `)
  }
  instances(scene,shape,mat,clusters).name='垂柳枝簇'
}

function willows(scene,art,clock,rng,surface,shadePatches) {
  const bark=[],shoots=[],weights=[],indices=[],leaves=[],sway=[],clusters=[],canopies=[]
  const point=(...xyz)=>new T.Vector3(...xyz)
  const crown=point()
  function branch(points,thickness,end,segments=8) {
    const path=new T.CatmullRomCurve3(points)
    const shape=new T.TubeGeometry(path,segments,1,thickness>.16 ? 15 : 7,false)
    const {position:p,uv}=shape.attributes
    const vertex=point()
    const colors=[]
    const length=path.getLength()
    for(let i=0;i<p.count;i++){
      const f=1-uv.getX(i), angle=uv.getY(i)*PI*2
      const ridge=sin(angle*5+f*2.4)+.58*sin(angle*8-f*3.6)
      const radius=(end+(thickness-end)*f*f)*(1+.079*ridge)
      const center=path.getPointAt(1-f)
      vertex.fromBufferAttribute(p,i).lerp(center,1-radius)
      p.setXYZ(i,vertex.x,vertex.y,vertex.z)
      uv.setXY(i,angle/(2*PI),length*(1-f)*.31)
      const moss=smoothstep(f,.55,1)*smoothstep(thickness,.09,.3)
      const light=.91+.15*ridge-.28*moss
      colors.push(light*(1-.24*moss),light,light*(1-.19*moss))
    }
    shape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    shape.computeVertexNormals()
    bark.push(shape)
    return path
  }
  const young=new T.Color(0xb7b76b),mature=new T.Color(0x385441)
  const leafTint=new T.Color()
  function frond(start,angle,length,dice=rng) {
    const count=Math.round(length*9)
    const vx=cos(angle),vz=sin(angle)
    const hue=dice()
    for(let i=0;i<=count;i++){
      const t=i/count
      const bow=(.25+.26*hue)*sin(1.97*t)+.046*(sin(8*t+angle)-sin(angle))
      const x=start.x+vx*bow,z=start.z+vz*bow,y=start.y-length*t
      const breeze=t*t*length
      const stem=.008*(1-t*.58)
      const n=weights.length
      shoots.push(x-stem*vz,y,z+stem*vx,x+stem*vz,y,z-stem*vx)
      weights.push(breeze,breeze)
      if(!i)continue
      indices.push(n-2,n-1,n,n,n-1,n+1)
      const a=angle+i*2.41+dice()*.43
      const h=(.205+dice()*.116)*(1-.14*t*t)
      const w=h*(.095+dice()*.055)
      const sun=clamp(.29+(y-crown.y)*.084+(crown.z-z)*.079,0,.72)
      const cover=Math.max(0,1-((x-crown.x)/3.86)**2-((z-crown.z)/3.95)**2-((y-crown.y)/3.15)**2)
      leafTint.copy(mature).lerp(young,.17*hue+.09*dice()+.15*t*t+sun*.55)
      const eastLight=crown.x>0 && crown.z<12 && crown.z>3
      leafTint.multiplyScalar((.54+.23*dice()+.46*sun-.36*cover)*(eastLight?1.51:1))
      leaves.push([x,y,z,w,h,h,PI/2-a,leafTint.getHex(),.61+.37*dice()+.13*t,.78*dice()-.39])
      sway.push(breeze)
    }
  }
  const locations=[[6.43,36.73,9.4],[6.43,6.71,8.88],[6.6,-5,6.4],[-6.45,-12,7.7],
    [6.6,30,10.8],[-6.4,39,8.4],[6.3,-29.6,8.6],[-6.6,-22.6,6.15]]
  for(const [x,z,size] of locations) {
    const first=leaves.length
    const scale=size/10.8,side=Math.sign(x)
    const riverside=x>0&&z>3&&z<24
    const yaw=.53*sin(z*1.7)
    const local=(u,h,v)=>point(x+scale*side*(u*cos(yaw)+v*sin(yaw)),1+h*scale,z+scale*(v*cos(yaw)-u*sin(yaw)))
    const fork=local(riverside?-1.19:-.71,5.37,-.19)
    crown.copy(local(-1.12,7.63,.08))
    const main=branch([local(0,0,0),local(-.18,1.88,.09),local(-.71,3.41,-.39),fork],.375*scale,.178*scale,18)
    for(let i=0;i<6;i++){
      const a=i*PI/3+z,dx=cos(a),dz=sin(a)
      branch([local(.15*dx,1.23+.19*sin(2*a),.15*dz),local(.31*dx,.49,.31*dz),
        local(.55*dx,.26,.55*dz),local(.76*dx,.12,.75*dz)],.182*scale,.035*scale,6)
    }
    shadePatches.push([x,1.223,z,2.45*scale,3.6*scale,1,0,0xffffff,-PI/2])
    for(const [u,h,v] of [[-3.56,8.26,-1.53],[-3.99,9.8,.17],[-1.68,10.64,-1.25],
        [1.22,8.65,-2.31],[1.41,9.65,1.54],[-1.64,8.9,2.78],[-2.24,7.15,-2.02]]) {
      const end=local(u,h+.54*rng()-.27,v)
      const middle=fork.clone().lerp(end,.55)
      middle.y+=.98*scale
      const limb=branch([fork,middle,end],.155*scale,.016*scale)
      const twigs=size>10?6:4
      for(let i=0;i<twigs;i++){
        const a=i*2.4+rng()
        const start=limb.getPointAt(.4+i*.59/(twigs-1))
        const tip=start.clone().addScaledVector(point(cos(a)*(.53+rng()),.29*rng()-.17,sin(a)*(.7+rng())),scale)
        const center=start.clone().lerp(tip,.55)
        center.y+=scale*(.16+rng()*.23)
        const twig=branch([start,center,tip],.048*scale,.009*scale,4)
        // A narrow inner spray leaves daylight between the long outer whips.
        const width=(1.55+1.24*rng())*scale*(riverside ? .49 : 1)
        const length=(3.78+1.95*rng())*scale
        const tilt=.04-.18*rng(),roll=rng()*.55-.275
        if(!riverside){
          clusters.push([tip.x,tip.y,tip.z,width,length*.56,width,PI/2-a,
            i%3===0?0x96a079:0xb8bc8d,tilt,roll])
        }
        const count=size>10?4:2
        for(let j=0;j<count;j++)frond(twig.getPointAt((j+1)/count),a+rng()*2-1,length*(.36+.57*rng()))
        if(riverside){
          const fringe=random(821+Math.round(117*tip.x+233*tip.z))
          // Model the willow over the bridge as open sprays. Short blades
          // along the bend catch light before the longer lashes turn down.
          for(let j=0;j<9;j++){
            const base=twig.getPointAt(.08+j*.113)
            const angle=a+(j%2?-1:1)*(.49+fringe()*1.45)
            const reach=.18+.31*fringe()
            const stem=base.clone().add(point(reach*cos(angle),.06+.23*fringe(),reach*sin(angle)))
            const curve=branch([base,base.clone().lerp(stem,.51).add(point(0,.11,0)),stem],.011,.003,3)
            for(let k=0;k<8;k++){
              const root=curve.getPointAt(.11+k*.12)
              const span=.149+.156*fringe()
              const azimuth=angle+(k%2?1:-1)*(.56+fringe())
              leafTint.copy(mature).lerp(young,.15+.55*fringe()+.19*k/8)
              leaves.push([root.x,root.y,root.z,span*.129,span,span,PI/2-azimuth,leafTint.getHex(),
                -.58+.112*k+.66*fringe(),fringe()-.5])
              sway.push(0)
            }
            frond(stem,angle,.48+1.36*fringe(),fringe)
          }
          for(let j=0;j<3;j++){
            const drop=Math.min(tip.y-1.65,length*(.73+.68*fringe()))
            frond(twig.getPointAt(.49+.225*j),a+fringe()*2-1,drop,fringe)
          }
        }
      }
    }
    // New growth on the old trunk bends out over the water. Keep its random
    // sequence independent so that the established canopy stays in place.
    const sprouts=random(1407+Math.round(abs(z)*100))
    if(riverside){
      // Side branches cross the gap between the trunk and the long outer
      // curtain. The new shoots use the same bend weights as the old ones.
      const branchSeed=random(1062+Math.round(z*34))
      for(const [u,h,v] of [[-3.31,6.52,1.12],[1.2,6.85,-1.97]]){
        const start=main.getPointAt(.79)
        const limb=branch([start,local(u*.33,5.76,v*.35),local(u*.66,h+.31,v*.73),local(u,h,v)],.112*scale,.009*scale,9)
        for(let k=0;k<7;k++){
          const root=limb.getPointAt(.46+k*.09)
          const end=root.clone().add(point((branchSeed()-.5)*1.27,.45*branchSeed()-.29,(branchSeed()-.5)*1.5))
          const tip=branch([root,root.clone().lerp(end,.5).add(point(0,.21,0)),end],.025*scale,.007*scale,4)
          for(let j=0;j<3;j++){
            const top=tip.getPointAt(.4+.29*j)
            const fall=Math.min(top.y-1.24,(1.56+branchSeed()*3.85)*scale)
            frond(top,2*PI*branchSeed(),fall,branchSeed)
          }
        }
      }
    }
    if(riverside){
      const high=branch([fork,local(-1.7,7.85,-.6),local(-4.38,8.76,-1.79),
        local(-5.03,8.13,-2.45)],.129,.014,16)
      for(let i=0;i<7;i++){
        const start=high.getPointAt(.41+.092*i)
        const end=start.clone().add(point(-.57,.18+sprouts()*.6,i%2?.83:-1.17))
        const forked=branch([start,start.clone().lerp(end,.56).add(point(0,.27,0)),end],.057,.007,6)
        for(let j=0;j<9;j++){
          frond(forked.getPointAt(.21+.095*j),2*PI*sprouts(),.39+sprouts()*1.4,sprouts)
        }
      }
    }
    for(const d of [-1,1]){
      const start=main.getPointAt(.53+.075*d)
      const twig=branch([start,local(-.74,3.03+.4*d,1.03*d),local(-1.25,3.87+.41*d,1.71*d),
        local(-1.75,3.72+.41*d,2.04*d)],.107*scale,.009*scale,9)
      for(let j=0;j<6;j++)frond(twig.getPointAt(.4+j*.12),PI*.46*d+j*.98,(.89+.83*sprouts())*scale,sprouts)
    }
    canopies.push([first,leaves.length])
  }

  // A camphor leans out from the east quay. Long woody limbs carry
  // opposing sprays, leaving small patches of sky between the leaf tips.
  const oldTree=random(1379)
  const matureLeaf=new T.Color(0x122518),newLeaf=new T.Color(0x648238)
  function crownLimb(controls,radius,count) {
    const bough=branch(controls,radius,.018,15)
    for(let k=0;k<count;k++) {
      const start=bough.getPointAt(.13+.86*k/(count-1))
      const roll=k*2.38+oldTree()*.56
      const reach=1.18+oldTree()*.86
      const end=start.clone().add(point(reach*cos(roll),oldTree()*1.29-.27,reach*sin(roll)))
      const elbow=start.clone().lerp(end,.57)
      elbow.y+=.29*oldTree()
      const limb=branch([start,elbow,end],.058,.011,5)
      for(let j=0;j<5;j++) {
        const base=limb.getPointAt(.38+j*.15)
        const yaw=roll+(j%2?1.05:-1.05)*oldTree()
        const len=.64+oldTree()*.51
        const tip=base.clone().add(point(cos(yaw)*len,.65*oldTree()-.42,sin(yaw)*len))
        const centre=base.clone().lerp(tip,.4)
        centre.y+=.17
        const twig=branch([base,centre,tip],.014,.004,4)
        const lum=.24*oldTree()+.22*clamp(tip.y-10,0,1)
        for(let m=0;m<35;m++){
          const t=.13+.87*m/35
          const axis=twig.getPointAt(t)
          const angle=yaw+(m%2?1:-1)*(.64+oldTree()*.96)
          const span=.128+.134*oldTree()
          leafTint.copy(matureLeaf).lerp(newLeaf,.066+.24*t+lum+.17*oldTree())
          leafTint.multiplyScalar(.29+oldTree()*.56)
          leaves.push([axis.x,axis.y,axis.z,span*.217,span,span,PI/2-angle,
            leafTint.getHex(),-.75+.49*t+oldTree()*.82,oldTree()*1.5-.75])
          sway.push(.13+.39*t)
        }
      }
    }
  }
  const camphor=leaves.length
  const bole=branch([point(6.45,1.04,21.74),point(6.56,3.31,21.97),point(6.76,5.44,22.05),
    point(7.32,7.26,22.03),point(7.16,8.44,21.72),point(6.4,9.32,21.38)],.44,.249,23)
  const crotch=bole.getPointAt(1)
  const limb=branch([crotch,point(5.51,9.67,21.1),point(4.56,10.61,20.08),
    point(3.48,10.91,19.52),point(3.12,11.56,18.32)],.247,.088,18)
  crownLimb([limb.getPointAt(.64),point(3.07,11.41,19.41),point(2.15,12.25,18.84),point(1.01,12.71,18.49)],.119,12)
  crownLimb([limb.getPointAt(.96),point(2.57,11.83,18.45),point(1.54,12.16,18.04)],.086,8)
  crownLimb([limb.getPointAt(.52),point(4.12,10.8,18.97),point(4.28,11.58,17.82)],.117,10)
  crownLimb([limb.getPointAt(.79),point(3.26,11.99,19.68),point(1.98,12.37,19.54)],.081,10)
  crownLimb([limb.getPointAt(.32),point(4.74,10.12,20.69),point(4.23,11.47,20.88)],.095,10)
  crownLimb([crotch,point(4.9,10.6,21.89),point(3.78,12.52,22.77)],.16,11)
  crownLimb([crotch,point(6.82,10.44,20.56),point(7.21,12.19,19.07)],.157,10)
  crownLimb([bole.getPointAt(.77),point(6.51,9.07,19.63),point(6.37,10.25,17.51)],.162,9)
  crownLimb([bole.getPointAt(.66),point(7.65,8.59,21.27),point(8.73,9.36,19.92)],.17,8)
  canopies.push([camphor,leaves.length])
  shadePatches.push([6.45,1.223,21.74,2.54,3.38,1,0,0xffffff,-PI/2])
  const west=leaves.length
  const fork=branch([point(-13.41,1.17,21.59),point(-13.53,5.1,21.6),point(-14.06,9.42,21.47)],.3,.101,14)
  crownLimb([fork.getPointAt(1),point(-13.41,10.8,22.64),point(-11.91,10.61,23.94)],.097,8)
  crownLimb([fork.getPointAt(.89),point(-13.34,10.93,20.72),point(-13.06,11.6,20.14)],.089,7)
  canopies.push([west,leaves.length])
  willowSprays(scene,art.trees[0],clusters)
  // The grain follows the length of the branch and closes around the tube.
  const surfaceNoise=periodicNoise(256,8,29)
  const texels=new Uint8Array(256*256*4)
  for(let i=0;i<surfaceNoise.length;i++){
    const x=i%256,y=Math.floor(i/256)
    const offset=surfaceNoise[i]*4.8+sin(y*PI/128+x*PI/32)*2.2
    const band=(x+offset)*PI/128
    const value=clamp(.71+.12*sin(17*band)+.1*sin(41*band+1.3)+.07*sin(79*band)+.54*surfaceNoise[i],.12,1.18)
    texels.set([215*value,199*value,177*value,255],4*i)
  }
  const barkMap=new T.DataTexture(texels,256,256)
  barkMap.wrapS=barkMap.wrapT=T.RepeatWrapping
  barkMap.magFilter=T.LinearFilter
  barkMap.minFilter=T.LinearMipmapLinearFilter
  barkMap.generateMipmaps=true
  barkMap.needsUpdate=true
  const wood=new T.MeshStandardMaterial({map:barkMap,bumpMap:barkMap,bumpScale:.011,
    roughness:.88,color:0x76664f,vertexColors:true})
  const trunk=new T.Mesh(mergeGeometries(bark),wood)
  trunk.receiveShadow=trunk.castShadow=true
  scene.add(trunk)
  const stems=new T.BufferGeometry()
  stems.setAttribute('position',new T.Float32BufferAttribute(shoots,3))
  stems.setAttribute('sway',new T.Float32BufferAttribute(weights,1))
  stems.setIndex(indices)
  stems.computeVertexNormals()
  const twigMaterial=new T.MeshLambertMaterial({side:T.DoubleSide,color:0x61602e})
  twigMaterial.onBeforeCompile=shader=>willowWind(shader,clock)
  const strands=new T.Mesh(stems,twigMaterial)
  scene.add(strands)
  const leafProfile=(u,t)=>{
    const width=sin(PI*t)**.78*(1.2-.48*t)
    const curl=width*(.033*abs(u)+.05*u*(t-.46))
    return [u*width+.16*sin(PI*t),curl-.285*t*t,t]
  }
  const willowLeaf=blade(4,2,leafProfile)
  const distantLeaf=blade(3,1,leafProfile)
  const foliage=foliageMaterial(surface,clock)
  for(const [start,end] of canopies){
    const leaf=willowLeaf.clone()
    leaf.setAttribute('sway',new T.InstancedBufferAttribute(new Float32Array(sway.slice(start,end)),1))
    const canopy=new T.LOD()
    const boughs=instances(canopy,leaf,foliage,leaves.slice(start,end),false)
    boughs.name='拂水柳丝'
    boughs.computeBoundingSphere()
    boughs.boundingSphere.radius+=.55
    boughs.receiveShadow=false
    // Keep the same petioles and wind in both meshes. Only the cross-folds
    // disappear when the leaves are a few pixels wide.
    const simple=distantLeaf.clone()
    simple.setAttribute('sway',leaf.getAttribute('sway'))
    const far=new T.InstancedMesh(simple,foliage,0)
    far.instanceMatrix=boughs.instanceMatrix
    far.instanceColor=boughs.instanceColor
    far.count=boughs.count
    far.boundingSphere=boughs.boundingSphere.clone()
    canopy.position.copy(boughs.boundingSphere.center)
    boughs.position.copy(canopy.position).negate()
    far.position.copy(boughs.position)
    canopy.addLevel(boughs,0)
    canopy.addLevel(far,21,.12)
    scene.add(canopy)
  }
}

// Young courtyard trees use a turned clay jar, a branching trunk and
// overlapping leaf whorls. The layers stay attached when walking around them.
function courtyardTrees(scene,surface,sites,shadePatches){
  const rng=random(6291)
  const pots=[],soil=[],limbs=[],leaves=[],buds=[]
  const lower=new T.Color(0x314631),tip=new T.Color(0x9fa345),tint=new T.Color()
  const branch=(start,end,r)=>{
    const mid=start.clone().lerp(end,.5)
    const span=end.clone().sub(start)
    const yaw=Math.atan2(span.x,span.z)
    const pitch=Math.atan2(Math.hypot(span.x,span.z),span.y)
    limbs.push([mid.x,mid.y,mid.z,r,span.length(),r,yaw,0x64462c,pitch])
  }
  for(const [x,z,size] of sites){
    const base=1.206
    const at=(dx,h,dz)=>new T.Vector3(x+dx*size,base+h*size,z+dz*size)
    const pigment=rng()<.5?0x875b40:0x526363
    pots.push([x,base,z,size,size,size,0,pigment])
    soil.push([x,base+.424*size,z,.275*size,.016,.275*size])
    shadePatches.push([x,base+.014,z,1.65*size,1.5*size,1,0,0xffffff,-PI/2])
    const fork=at((rng()-.5)*.12,.77,(rng()-.5)*.15)
    branch(at(0,.41,0),fork,.053*size)
    for(let i=0;i<8;i++){
      const angle=i*2.399+z
      const radius=(.47-.042*i)*(.76+.34*rng())
      const centre=at(radius*cos(angle),.84+i*.079+rng()*.116,radius*sin(angle))
      branch(fork,centre,.024*size)
      for(let j=0;j<6;j++){
        const a=angle+j*2.4,r=.16+.16*rng()
        const end=centre.clone().addScaledVector(new T.Vector3(r*cos(a),.24*rng(),r*sin(a)),size)
        branch(centre,end,.008*size)
        for(let k=0;k<9;k++){
          const root=centre.clone().lerp(end,.2+.1*k)
          const len=size*(.112+.092*rng())
          const direction=a+(k%2?1:-1)*(.36+1.39*rng())
          tint.copy(lower).lerp(tip,.155*rng()+.027*i+.25*(k/8)**4)
          leaves.push([root.x,root.y,root.z,len*.29,len,len,PI/2-direction,
            tint.getHex(),.69-1.26*k/8+.6*(rng()-.5),rng()-.5])
        }
        if(rng()<.23)for(let k=0;k<4;k++){
          buds.push([end.x+.022*cos(k*2.4),end.y+.012*k,end.z+.02*sin(k*2.4),
            .017,.023,.018,k, k%2?0xf0ce89:0xe3ba75])
        }
      }
    }
  }
  const jar=[[.026,0],[.205,0],[.208,.039],[.183,.058],[.27,.19],[.306,.344],
    [.29,.39],[.32,.413],[.322,.452],[.278,.46],[.27,.41]]
  const form=new T.LatheGeometry(jar.map(([r,h])=>new T.Vector2(r,h)),24)
  instances(scene,form,new T.MeshStandardMaterial({roughness:.44}),pots)
  instances(scene,new T.CylinderGeometry(1,1,1,18),new T.MeshLambertMaterial({color:0x261910}),soil,false)
  instances(scene,new T.CylinderGeometry(.56,1,1,6,1,true),new T.MeshLambertMaterial(),limbs)
  const leaf=blade(4,1,(u,t)=>[u*sin(PI*t)**.67,.11*abs(u)*sin(PI*t)-.22*t*t,t])
  instances(scene,leaf,foliageMaterial(surface),leaves,false)
  instances(scene,new T.SphereGeometry(1,5,4),new T.MeshLambertMaterial(),buds,false)
}

function riverPots(scene,art,rng,surface,planters,shadePatches){
  const jars=[],rim=[],soil=[],stalks=[],leaves=[]
  for(const [x,z,r] of [[-6.53,24.39,.23],[-6.47,25.65,.146],[-6.56,20.08,.188],[-6.51,15.82,.25],
    [-6.53,15.18,.18],[-6.48,13.77,.16],[6.45,7.65,.30],[6.47,9.55,.215],[6.43,-16.2,.28],[-6.5,-11,.25]]){
    const h=r*1.28,top=1.202+h
    const color=rng()>.49?0x7e6653:0x50645e
    jars.push([x,1.2,z,r,h,r,0,color])
    rim.push([x,top-.09*h,z,r,1,r,0,color])
    soil.push([x,top-.065*h,z,.88*r,.021,.88*r])
    shadePatches.push([x,1.22,z,r*4.1,r*3.6,1,0,0xffffff,-PI/2])
    plant(x,top-.085*h,z,r,1)
  }
  // The street stalls use a narrower, more upright variety, batched
  // with the waterside pots so both draw from the same leaf texture.
  for(const [x,root,z,r] of planters)plant(x,root,z,r,.67)
  function plant(x,root,z,r,openness) {
    const rotation=rng()*PI*2
    for(let j=0;j<20;j++){
      const spread=j/19
      const a=rotation+PI*.765*j+.28*rng()
      const length=r*(.83+.52*rng()-.18*spread)
      const tilt=.09+.96*spread*openness+.1*rng()
      const base=r*(.07+.22*spread),reach=sin(tilt)*length
      const ox=x+cos(a)*(base+reach),oz=z+sin(a)*(base+reach),oy=root+cos(tilt)*length
      const shade=[0x688050,0x536444,0x708547,0x38563e,0x516f49][j%5]
      stalks.push([ox-.5*reach*cos(a),(oy+root)*.5,oz-.5*reach*sin(a),r*.035,length,r*.035,-a,shade,0,-tilt])
      const size=r*(1.16+.44*rng())
      leaves.push([ox,oy,oz,size*(.20+.105*rng())*openness,size,size,PI/2-a,shade,
        -.42+.71*spread*openness+.16*(rng()-.5),rng()*.66-.33])
    }
  }
  const profile=[[.03,0],[.65,0],[.73,.12],[.92,.65],[.94,.83],[.99,.92],[.96,1],[.88,1],[.84,.9]]
  instances(scene,new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),16),
    new T.MeshStandardMaterial({bumpMap:art.stone,bumpScale:.034,roughness:.41}),jars)
  const potBand=new T.CylinderGeometry(1,1,.04,16)
  instances(scene,potBand,new T.MeshLambertMaterial({color:0xd0bf95}),rim)
  instances(scene,potBand,new T.MeshLambertMaterial({color:0x312717}),soil,false)
  instances(scene,new T.CylinderGeometry(.65,1,1,5),new T.MeshLambertMaterial({color:0xc9ce91}),stalks,false)
  const leaf=blade(10,6,(u,t)=>{
    const width=sin(PI*t)**.7*(1.24-.60*t)
    const fold=width*(.055*abs(u)+.043*u*sin(5*t)+.014*u*u*sin(17*t+u))
    return [u*width+.065*sin(PI*t),.50*t-.66*t*t+fold,t]
  })
  instances(scene,leaf,foliageMaterial(surface),leaves)
  instances(scene,new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:art.soft,color:0x080604,transparent:true,opacity:.81,depthWrite:false}),shadePatches,false)
}

function waterside(scene,surface){
  const rng=random(7136), leaves=[], blooms=[], stalks=[]
  const colors=[0x647a3d,0x586f37,0x9ba451,0x748e51,0x49632d]
  function clump(x,y,z,size,blossom){
    const turn=2*PI*rng()
    for(let j=0;j<12;j++){
      const a=j*2.4+turn, f=j/12
      const h=size*(.72+.54*rng())*(1-.27*f)
      const r=size*(.019+.19*f)
      leaves.push([x+r*cos(a),y,z+r*sin(a),size*(.038+.06*rng()),h,h,
        PI/2-a,colors[j%5],-1.36+.99*f,.56*(rng()-.5)])
    }
    if(!blossom)return
    const h=1.02*size
    stalks.push([x,y+h/2,z,.006,h,.006])
    for(let j=0;j<6;j++){
      const a=turn+j*PI/3
      blooms.push([x+.021*sin(a),y+h,z+.021*cos(a),.017,.029,.048,a,
        j%2 ? 0x9682ae : 0xc7b5d1,-.38-.2*(j%2)])
    }
  }
  for(const side of [-1,1]){
    for(let i=0;i<44;i++){
      const z=-43.9+(trailEnd+44.3)*rng(),x=pathX(z)+side*(1.94+.94*rng())
      const y=ground(x,z)
      if(abs(y-pathY(z))<.58)clump(x,y-.044,z,.29+rng()*.49,i%6===0)
    }
    for(const z of [-32,-25,-16,-6,7,15,24,32,39,48]){
      for(let i=0;i<5;i++){
        const x=side*(5.35+.108*rng()),depth=z+.38*i+.23*rng()
        clump(x,Math.max(-.061,ground(x,depth)-.051),depth,.31+.53*rng(),i===2)
      }
    }
  }
  const grass=blade(5,2,(u,t)=>{
    const curl=sin(t*PI)**.76
    return [u*curl*(1.28-.84*t),.084*abs(u)*curl-.53*t*t,t]
  })
  instances(scene,grass,foliageMaterial(surface),leaves,false).name='沿阶菖蒲'
  instances(scene,new T.SphereGeometry(1,6,4),new T.MeshLambertMaterial(),blooms,false)
  instances(scene,new T.CylinderGeometry(.65,1,1,4,1,true),new T.MeshLambertMaterial({color:0x778344}),stalks,false)
}

export function banks(scene,art,clock,planters=[],shrubs=[]){
  const surface=leafSurface(),shadePatches=[]
  willows(scene,art,clock,random(2701),surface,shadePatches)
  if(shrubs.length)courtyardTrees(scene,surface,shrubs,shadePatches)
  riverPots(scene,art,random(4321),surface,planters,shadePatches)
  waterside(scene,surface)
}
