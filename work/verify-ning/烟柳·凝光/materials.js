import * as T from 'three'
import stoneURL from './art/path.webp'
import rockURL from './art/cliff.webp'
import skyURL from './art/sky.webp'
import ridgeURL from './art/yunling.webp'
import spiresURL from './art/shilin.webp'
import valleyURL from './art/lijiang.webp'
import mistURL from './art/yunhai.webp'
import vapourURL from './art/vapour.webp'
import willowURL from './art/willow.webp'
import pineURL from './art/pine.webp'
import pine2URL from './art/pine2.webp'
import groveURL from './art/grove.webp'
import grove2URL from './art/grove2.webp'
// Poly Haven CC0 scans. Keep colour in sRGB and channel data linear.
// https://polyhaven.com/a/fine_grained_wood
import woodColourURL from './art/fine_grained_wood_col_1k.jpg'
import woodNormalURL from './art/fine_grained_wood_nor_gl_1k.jpg'
import woodFinishURL from './art/fine_grained_wood_arm_1k.jpg'
// https://polyhaven.com/a/plastered_wall
import limeColourURL from './art/plastered_wall_diff_1k.jpg'
import limeNormalURL from './art/plastered_wall_nor_gl_1k.jpg'
// https://polyhaven.com/a/dark_rock
import rockColourURL from './art/dark_rock_diff_1k.jpg'
import rockHeightURL from './art/dark_rock_disp_1k.jpg'
import rockFinishURL from './art/dark_rock_arm_1k.jpg'

export const {lerp, clamp, smoothstep} = T.MathUtils
export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function canvas(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return c.getContext('2d', {willReadFrequently:true})
}

// Turn the white studio backgrounds into coverage for the foliage cards.
function leaves(source) {
  const size = source.image.width
  const ctx = canvas(size)
  ctx.drawImage(source.image, 0, 0)
  const pixels = ctx.getImageData(0, 0, size, size)
  const d = pixels.data
  for (let i=0; i<d.length; i+=4) {
    const low=Math.min(d[i],d[i+1],d[i+2])
    const chroma=Math.max(d[i],d[i+1],d[i+2])-low
    const coverage=clamp(Math.max((250-low)/155,chroma/68),0,1)
    if (coverage<.065) {
      d[i]=71; d[i+1]=82; d[i+2]=49; d[i+3]=0
      continue
    }
    // Remove the white matte before filtering so small, backlit leaves
    // retain their colour when many of them share a pixel.
    for (let c=0; c<3; c++) d[i+c]=(d[i+c]-250*(1-coverage))/coverage
    d[i+3]=255*coverage**.82
  }
  const texture = new T.DataTexture(new Uint8Array(d.buffer),size,size)
  texture.colorSpace=T.SRGBColorSpace
  texture.flipY=true
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.generateMipmaps=true
  texture.anisotropy=8
  texture.needsUpdate=true
  source.dispose()
  return texture
}

export function shadeCanopy(shader) {
  // Centre the coverage ramp on the silhouette rather than eroding thin
  // crown edges each time the texture switches to a coarser mip level.
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <map_fragment>',`
      float farLeaf=smoothstep(10.,74.,vViewPosition.z);
      vec4 canopy=texture2D(map,vMapUv,.07+.31*farLeaf);
      diffuseColor*=canopy;
    `)
    .replace('#include <alphatest_fragment>',`
      float band=clamp(.74*fwidth(diffuseColor.a),.16+.09*farLeaf,.405);
      diffuseColor.a=smoothstep(alphaTest-band,alphaTest+band,diffuseColor.a);
      if (diffuseColor.a<.06) discard;
    `)
    .replace('#include <opaque_fragment>',`
      #if NUM_DIR_LIGHTS > 0
        vec3 L=directionalLights[0].direction;
        float back=smoothstep(.04,.97,-dot(L,normalize(vViewPosition)));
        float leaf=smoothstep(-.004,.06,canopy.g-canopy.b);
        float crown=smoothstep(.24,.98,vMapUv.y);
        float glow=leaf*(.02+.055*crown+.102*back*(1.-.68*canopy.a));
        vec3 yellowGreen=vec3(1.13,1.03,.57);
        outgoingLight+=directionalLights[0].color*diffuseColor.rgb*glow*yellowGreen;
      #endif
      #include <opaque_fragment>
    `)
}

export function softDisc(falloff = 1) {
  const ctx=canvas(128)
  const glow=ctx.createRadialGradient(64,64,0,64,64,64)
  for (let i=0;i<=12;i++) {
    const t=i/12
    glow.addColorStop(t,'rgba(255,255,255,'+Math.pow(1-t*t,falloff)+')')
  }
  ctx.fillStyle=glow
  ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(ctx.canvas)
}

export function periodicNoise(size, frequency, seed) {
  const rng=random(seed)
  const values=Float32Array.from({length:frequency*frequency},rng)
  function read(x,y) {
    const ix=Math.floor(x), iy=Math.floor(y)
    const gx=x-ix,gy=y-iy, a=gx*gx*(3-2*gx),b=gy*gy*(3-2*gy)
    const row=j=>lerp(values[(j%frequency)*frequency+ix%frequency],values[(j%frequency)*frequency+(ix+1)%frequency],a)
    return lerp(row(iy),row(iy+1),b)
  }
  const out=new Float32Array(size*size)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    let sum=0
    for(let octave=1;octave<64;octave*=2) {
      const k=frequency*octave/size
      sum += (read(i*k,j*k)-.5)/Math.pow(octave,.84)
    }
    out[j*size+i]=sum
  }
  return out
}

function noiseMap(normal=false) {
  const n=256, field=periodicNoise(n,normal?12:5,30254)
  const data=new Uint8Array(n*n*4)
  const sample=(x,y)=>field[((y+n)%n)*n+((x+n)%n)]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(x+y*n)*4
    if(normal) {
      const dir=new T.Vector3((sample(x-1,y)-sample(x+1,y))*4,(sample(x,y-1)-sample(x,y+1))*4,1).normalize()
      data[i]=128+127*dir.x; data[i+1]=128+127*dir.y; data[i+2]=128+127*dir.z
    } else {
      data[i]=data[i+1]=data[i+2]=clamp(128+183*sample(x,y),0,255)
    }
    data[i+3]=255
  }
  const map=new T.DataTexture(data,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=T.LinearMipMapLinearFilter
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

export async function loadArt() {
  const loader = new T.TextureLoader()
  const urls=[stoneURL,rockURL,skyURL,vapourURL,ridgeURL,spiresURL,valleyURL,mistURL,
    woodColourURL,woodNormalURL,woodFinishURL,limeColourURL,limeNormalURL,
    rockColourURL,rockHeightURL,rockFinishURL,
    willowURL,pineURL,pine2URL,groveURL,grove2URL]
  const [stone,cliff,sky,vapour,ridge,spires,valley,mist,
    woodColour,woodNormal,woodFinish,limeColour,limeNormal,rockColour,rockHeight,rockFinish,
    ...trees]=await Promise.all(urls.map(url=>loader.loadAsync(url)))
  const scans={woodColour,woodNormal,woodFinish,limeColour,limeNormal,rockColour,rockHeight,rockFinish}
  for(const map of [stone,cliff,sky,ridge,spires,valley,mist,woodColour,limeColour,rockColour]){
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=8
  }
  for(const map of [stone,cliff,...Object.values(scans)]){
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=8
  }
  woodNormal.repeat.set(1.42,1.06)
  limeNormal.repeat.set(3.16,2.13)
  sky.wrapS=T.MirroredRepeatWrapping
  vapour.colorSpace=T.SRGBColorSpace
  vapour.wrapS=vapour.wrapT=T.MirroredRepeatWrapping
  return {stone, cliff, sky, vapour, ridge, spires, valley, mist, scans,
    trees:trees.map(leaves), ripples:noiseMap(true), noise:noiseMap(), soft:softDisc(3)}
}

export function instances(scene, geometry, material, transforms, cast=true) {
  const mesh=new T.InstancedMesh(geometry,material,transforms.length)
  const object=new T.Object3D()
  const color=new T.Color()
  transforms.forEach(([x,y,z,w,h,d,rotation=0,tint=0xffffff,rx=0,rz=0],i)=>{
    object.position.set(x,y,z)
    object.rotation.set(rx,rotation,rz,'YXZ')
    object.scale.set(w,h,d)
    object.updateMatrix()
    mesh.setMatrixAt(i,object.matrix)
    mesh.setColorAt(i,color.set(tint))
  })
  mesh.castShadow=cast
  mesh.receiveShadow=true
  scene.add(mesh)
  return mesh
}
