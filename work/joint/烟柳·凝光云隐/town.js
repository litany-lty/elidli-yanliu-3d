import * as THREE from 'three';
import {stalls, produceTables} from './stalls.js';
import {ferry,citadel,waterGate} from './ground.js';
import {archLevel, treadCount, treadWidth} from './canal.js';
import {periodicNoise} from './materials.js';
import {finishWaterside, architecturalFinishes} from './waterside.js';

// Metres. A street facade is drawn in its own frame, with +Z facing the canal.
const PI = Math.PI;
const signs = [-1, 1];
const ink = 0x30281f, beamWood = 0x594334, teak = 0x795940;
const plaster = 0xded8c8, granite = 0xaaa89b, ashlar = 0x8e8b7f;
const tile = 0x555e61, lip = 0x424948, brass = 0xc79554;
const colors = new Map();

export {Architecture, roof, lantern, bracket, stonePost, terraceRail, votiveStoneLamp, bench,
  ink, beamWood, teak, plaster, ashlar, brass, teapot, glazed, jug};

function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function rgb(hex) {
  if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex));
  return colors.get(hex);
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function unit(a) {
  return scale(a, 1 / (Math.hypot(...a) || 1));
}

const textureLibrary = new Map();
function pattern(key, size, paint) {
  if (textureLibrary.has(key)) return textureLibrary.get(key);
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  paint(ctx, size, randomStream(791 + key.length));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.name = key;
  textureLibrary.set(key, map);
  return map;
}

// Coherent, tileable weathering. The low frequencies break up long plaster walls,
// the finest octaves give lime, stone and timber their different grain.
function grain(ctx, n, random, weights, stretch = 1) {
  const pixels = ctx.getImageData(0, 0, n, n);
  const noise = new Float32Array(n * n);
  for (let layer = 0; layer < weights.length; ++layer) {
    const nx = Math.min(n, (4 << layer) * stretch), ny = 4 << layer;
    const samples = Float32Array.from({length: nx * ny}, () => random() - .5);
    for (let y = 0; y < n; ++y) {
      const v = y * ny / n, iy = Math.floor(v), dy = v - iy;
      const row = iy * nx, next = ((iy + 1) % ny) * nx;
      for (let x = 0; x < n; ++x) {
        const u = x * nx / n, ix = Math.floor(u), dx = u - ix;
        const right = (ix + 1) % nx;
        const a = samples[row + ix] * (1 - dx) + samples[row + right] * dx;
        const b = samples[next + ix] * (1 - dx) + samples[next + right] * dx;
        noise[y * n + x] += (a * (1 - dy) + b * dy) * weights[layer];
      }
    }
  }
  for (let i = 0; i < noise.length; i++) {
    const brightness = (noise[i] + (random() - .5) * 18);
    for (let k = 0; k < 3; ++k) pixels.data[i * 4 + k] += brightness;
  }
  ctx.putImageData(pixels, 0, 0);
}

function hewnMasonry(ctx,n,random) {
  const field=periodicNoise(n,11,8191);
  const image=ctx.createImageData(n,n);
  const courses=[];
  const heights=[.98,1.04,.87,1.15,.89,.95,1.13,.99];
  let base=0;
  for(let row=0;row<heights.length;row++){
    const offset=random()*.074+row%2*.12;
    const pieces=row===3||row===6?5:4;
    const edges=[0];
    for(let k=1;k<pieces;k++)edges.push((k+.36*(random()-.5))/pieces);
    edges.push(1);
    const shades=Array.from({length:pieces},()=>177+random()*58);
    base+=heights[row]/8;
    courses.push({offset,edges,shades,base});
  }
  const smooth=THREE.MathUtils.smoothstep;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i;
    const coarse=field[k];
    const grit=field[((5*j)%n)*n+(i*5)%n];
    const crack=field[((13*j)%n)*n+(i*13)%n];
    const v=(j/n+1+.006*coarse+.003*grit)%1;
    let row=0;
    while(v>courses[row].base)row++;
    const {offset,edges,shades,base}=courses[row];
    const u=(i/n+1-offset+.009*grit+.004*crack)%1;
    let col=0;
    while(u>edges[col+1])col++;
    const dx=Math.min(u-edges[col],edges[col+1]-u);
    const dy=Math.min(base-v,v-(row?courses[row-1].base:0));
    const chips=Math.max(0,.27-grit-.58*crack);
    const joint=Math.min(dx,dy)-.004*chips-.004*(1-smooth(Math.max(dx,dy),0,.024));
    const bevel=smooth(joint,.001,.009);
    const cut=smooth(joint,.002,.004);
    const edge=dy<dx && base-v<dy+.001 ? -27 : 24;
    const stone=shades[col]+coarse*33+grit*28+crack*24+edge*(1-bevel);
    const value=91+31*grit+cut*(stone-91-31*grit)+(random()-.5)*21;
    image.data[4*k]=value+grit*8;
    image.data[4*k+1]=value+2;
    image.data[4*k+2]=value-5-10*coarse;
    image.data[4*k+3]=255;
  }
  ctx.putImageData(image,0,0);
}

function surface(kind) {
  if(kind==='brick')return pattern(kind,768,hewnMasonry);
  return pattern(kind, 512, (ctx, n, random) => {
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(0, 0, n, n);
    if (kind === 'roof') {
      // Slightly staggered joints in the pan tiles and their rolled covers.
      for (let row = -1; row < 8; ++row) {
        for (let col = -1; col < 4; ++col) {
          const x = col * 128, y = row * 64;
          const shade = .79 + random() * .21;
          const g = ctx.createLinearGradient(x, y, x + 128, y);
          for (const [p, v] of [[0, 186], [.09, 111], [.32, 173], [.62, 211], [.77, 155], [.81, 87], [.86, 143], [.92, 234], [.96, 255], [1, 186]]) {
            const c = Math.floor(v * shade);
            g.addColorStop(p, 'rgb(' + c + ',' + c + ',' + c + ')');
          }
          ctx.fillStyle = g;
          ctx.fillRect(x, y, 128, 65);
          ctx.fillStyle = '#0b121e88';
          ctx.fillRect(x, y, 107, 6);
          ctx.fillStyle = '#fffad245';
          ctx.fillRect(x + 9, y + 60, 92, 3);
          const joint = y + 27 + Math.floor(random() * 9);
          ctx.fillStyle = '#141c2988';
          ctx.fillRect(x + 105, joint, 23, 5);
          ctx.fillStyle = '#fffad259';
          ctx.fillRect(x + 108, joint - 3, 19, 3);
          const glaze = ctx.createLinearGradient(x, y+47, x, y+64);
          glaze.addColorStop(0,'#c2d1cf00');
          glaze.addColorStop(.68,'#9db5b72a');
          glaze.addColorStop(.86,'#f3e2b775');
          glaze.addColorStop(1,'#14252f88');
          ctx.fillStyle = glaze;
          ctx.fillRect(x+9, y+47, 94, 17);
          for (let k=0;k<8;k++) {
            ctx.fillStyle = k%3 ? '#1327202d' : '#a8b5824b';
            ctx.fillRect(x+random()*94,y+random()*11,3+random()*14,1+random()*4);
          }
        }
      }
      grain(ctx, n, random, [15, 12, 12, 9, 10, 14]);
    } else if (kind === 'wood') {
      // A sawn surface bends around the knots. Keep the long fibres
      // continuous through both seams of the repeating timber.
      ctx.fillStyle='#ede4d4';
      ctx.fillRect(0,0,n,n);
      grain(ctx, n, random, [26,22,31,25,32,29], 16);
      const bark=ctx.getImageData(0,0,n,n);
      const twists=[[-.27,.32], [.19,.71], [.38,.14]];
      for (let j=0;j<n;j++) {
        const v=j/n;
        for (let i=0;i<n;i++) {
          const u=i/n;
          let grainX=u+.0038*Math.sin(2*PI*v+10*PI*u)+.0016*Math.sin(8*PI*v);
          let core=0;
          for (const [a,b] of twists) {
            const dx=u-a-Math.round(u-a), dy=v-b-Math.round(v-b);
            const r=dx*dx*255+dy*dy*42;
            if(r>6)continue;
            grainX-=dx*.84*Math.exp(-r);
            core+=Math.exp(-r*7)*(.6+.3*Math.cos(r*95));
          }
          const ring=grainX*PI*46+.49*Math.sin(grainX*PI*26);
          const cut=Math.max(0,Math.sin(ring))**7;
          const tint=1.025+.042*Math.cos(ring*2)-.135*cut-.43*core;
          const p=4*(j*n+i);
          for(let k=0;k<3;k++)bark.data[p+k]*=tint;
        }
      }
      ctx.putImageData(bark,0,0);
      for (let i = 0; i < 500; ++i) {
        const x = random() * n, y = random() * n;
        ctx.fillStyle = i % 2 ? '#14090520' : '#fff2d91c';
        ctx.fillRect(x, y, .5 + random() * 2, random() * 95);
      }
    } else if (kind === 'wall') {
      // A single UV span runs from sill to soffit, keeping the rain marks vertical.
      const lime = ctx.createLinearGradient(0, 0, 0, n);
      for (const [offset, shade] of [[0, '#716f63'], [.08, '#c5c4b9'], [.23, '#e2e1db'],
        [.52, '#ebebe3'], [.74, '#e2e0d6'], [.87, '#b6b7a7'], [1, '#737266']]) {
        lime.addColorStop(offset, shade);
      }
      ctx.fillStyle = lime;
      ctx.fillRect(0, 0, n, n);
      for (let i = 0; i < 75; ++i) {
        const x = random() * n, edge = random() < .49 ? 0 : n;
        const reach = (.042 + random() ** 2 * .225) * (n - 2 * edge);
        const stain = ctx.createLinearGradient(x, edge, x, edge + reach);
        stain.addColorStop(0, '#393b2e49');
        stain.addColorStop(1, '#50564100');
        ctx.fillStyle = stain;
        for (let j = 0; j < 10; ++j) {
          ctx.fillRect(x + random() * 20, edge, 1 + random() * 4, reach * (.4 + random() * .6));
        }
      }
      grain(ctx, n, random, [32, 22, 27, 18, 17, 14, 13]);
      const worn = ctx.getImageData(0, 0, n, n);
      for (let i = 0; i < worn.data.length; i += 4) {
        const flake = THREE.MathUtils.smoothstep(182 - worn.data[i], 0, 54);
        worn.data[i] *= 1 - .49 * flake;
        worn.data[i + 1] *= 1 - .44 * flake;
        worn.data[i + 2] *= 1 - .53 * flake;
      }
      ctx.putImageData(worn, 0, 0);
    } else {
      ctx.fillStyle='#e4e3de';
      ctx.fillRect(0,0,n,n);
      grain(ctx,n,random,[42,36,27,23,33,35,31]);
      // Fine strata and recessed pits. Keep the scale small on limestone
      // so that the joints in the carved parapet remain readable.
      const stone=ctx.getImageData(0,0,n,n);
      for(let i=0;i<n*n;i++){
        const x=i%n, y=Math.floor(i/n);
        const vein=Math.sin((x*2+y*5)*2*PI/n+stone.data[4*i]*.014+1.46*Math.sin(x*4*PI/n));
        const pore=random();
        const opacity=pore<.014 ? .63 : pore<.038 ? .82 : 1;
        const core=Math.abs(vein)**11;
        stone.data[i*4]*=opacity*(.998-.086*core);
        stone.data[i*4+1]*=opacity*(1-.066*core);
        stone.data[i*4+2]*=opacity*(1.022-.049*core);
      }
      ctx.putImageData(stone,0,0);
    }
  });
}

function paper(key) {
  return pattern(key, 256, (ctx, n, random) => {
    const silk = key === 'silk';
    const glow = silk ? ctx.createLinearGradient(0, 0, 0, n)
      : ctx.createRadialGradient(116, 177, 5, 138, 136, 160);
    glow.addColorStop(0, silk ? '#8f5e39' : '#fffce9');
    if (silk) {
      glow.addColorStop(.19, '#f1d09d');
      glow.addColorStop(.52, '#fffff7');
      glow.addColorStop(.8, '#ffebc1');
    }
    glow.addColorStop(1, silk ? '#955c2a' : '#826e5a');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, n, n);
    grain(ctx, n, random, [10, 8, 5, 9]);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#261e19';
    if (silk) {
      for (let i = 0; i < n; i += 8) {
        ctx.fillStyle = '#53291635';
        ctx.fillRect(0, i, n, 1.25);
        ctx.fillRect(i, 0, 1.5, n);
      }
      ctx.strokeStyle = '#5f351a75';
      ctx.lineWidth = 1.4;
      for (let x = 0; x < n; x += 32) {
        ctx.fillStyle = '#5a321934';
        ctx.fillRect(x, 0, 2, n);
        for (const y of [44, 212]) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 16, y - 9);
          ctx.lineTo(x + 32, y);
          ctx.lineTo(x + 16, y + 9);
          ctx.closePath();
          ctx.stroke();
        }
      }
      return;
    }
    ctx.strokeRect(0, 0, n, n);
    ctx.strokeRect(12, 12, n - 24, n - 24);
    ctx.beginPath();
    for (let i = 1; i < 6; ++i) {
      const k = 12 + i * 232 / 6;
      ctx.moveTo(k, 12);
      ctx.lineTo(k, 244);
      if (key === 'lattice' || i === 1 || i === 5) {
        ctx.moveTo(12, k);
        ctx.lineTo(244, k);
      }
    }
    ctx.stroke();
    if (key === 'carving') {
      for (let i = 0; i < 2; ++i) {
        ctx.strokeRect(89, 35 + i * 108, 78, 78);
        ctx.strokeRect(104, 50 + i * 108, 48, 48);
      }
    }
  });
}

function roofNormals() {
  if (textureLibrary.has('roof-relief')) return textureLibrary.get('roof-relief');
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const u = x % 64 / 64;
      const v = y % 32 / 32;
      const rib = u < .85 ? .38 * Math.cos(PI * u / .85) : -.84 * Math.cos(PI * (u - .85) / .15);
      const slope = v < .09 ? -.58 * (1 - v / .09) : .036;
      const k = 4 * (y * size + x);
      const s = 127 / Math.hypot(rib, slope, 1);
      pixels[k] = 128 + s * rib;
      pixels[k + 1] = 128 + s * slope;
      pixels[k + 2] = 128 + s;
      pixels[k + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  textureLibrary.set('roof-relief', map);
  return map;
}

function materialSet() {
  const materials = {}, lights = [];
  const lit = (name, day, night, image) => {
    const m = new THREE.MeshBasicMaterial({color: day, side: THREE.DoubleSide, map: image, vertexColors: true});
    m.userData.nightColor = new THREE.Color(night);
    m.name = name;
    lights.push(m);
    materials[name] = m;
  };
  for (const name of ['wall', 'wood', 'stone', 'brick', 'roof', 'bronze', 'solid']) {
    const m = new THREE.MeshStandardMaterial({
      map: name === 'solid' ? null : surface(name === 'bronze' ? 'stone' : name),
      roughness: name === 'bronze' ? .55 : name === 'roof' ? .78 : .91,
      metalness: name === 'bronze' ? .39 : 0,
      vertexColors: true, side: THREE.DoubleSide,
    });
    m.name = name;
    materials[name] = m;
  }
  materials.roof.normalMap = roofNormals();
  for (const m of [materials.stone,materials.brick]) {
    m.bumpMap=m.map;
    m.bumpScale=m===materials.stone ? .036 : .061;
    m.roughness=.78;
  }
  const timber=materials.wood;
  timber.bumpMap=timber.map;
  timber.bumpScale=.007;
  timber.roughness=.74;
  timber.color.setRGB(1.42,1.35,1.26);
  timber.onBeforeCompile = shader => {
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      // Diffuse skylight beneath the eaves, attenuated by the wood grain.
      outgoingLight+=reflectedLight.indirectDiffuse*vec3(.55,.48,.41);
      #include <opaque_fragment>
    `);
  };
  // A narrow strip on the rolled edge has a burnished sheen. The rest of
  // each old tile absorbs the low sun rather than reflecting a sheet of gold.
  materials.roof.onBeforeCompile = shader => {
    // Attenuate the ridged normal once multiple rows fall inside a pixel.
    // Preserve the tile colour and the original relief at walking distance.
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      float rows=dot(fwidth(vMapUv),vec2(4.,8.));
      float blend=smoothstep(.17,.79,rows);
      vec4 sampledDiffuseColor=texture2D(map,vMapUv,.08+.7*blend);
      float age=.5+.5*sin(vMapUv.x*1.28+.7*sin(vMapUv.y*2.5))*cos(vMapUv.y*.72);
      sampledDiffuseColor.rgb*=mix(vec3(.91,1.,1.05),vec3(1.11,1.07,.91),age);
      diffuseColor*=sampledDiffuseColor;
    `).replace('#include <normal_fragment_maps>', `
      vec3 roofPlane=normal;
      #include <normal_fragment_maps>
      normal=normalize(mix(normal,roofPlane,.88*blend));
    `).replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      #ifdef USE_MAP
      float polish = .13 + .51 * (1.-blend) * smoothstep(.44, .87, sampledDiffuseColor.r);
      material.specularColor *= polish;
      material.specularF90 *= polish;
      #endif
    `).replace('#include <opaque_fragment>', `
      outgoingLight+=reflectedLight.indirectDiffuse*vec3(.34,.39,.43);
      #include <opaque_fragment>
    `);
  };
  lit('silk', 0xcc924b, 0xffc16c, paper('silk'));
  lit('lattice', 0x8d7d68, 0xffb369, paper('lattice'));
  lit('carving', 0x72695b, 0xffcd83, paper('carving'));
  lit('spill', 0x281809, 0xffac5b, null);
  materials.spill.defines = {USE_UV:1};
  materials.spill.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 uvLamp = 2. * vUv - 1.;
      float radius2 = dot(uvLamp, uvLamp);
      diffuseColor.a *= exp(-3.8*radius2) * (1.-smoothstep(.62,1.,radius2));
    `);
  };
  Object.assign(materials.spill, {
    transparent: true, depthWrite: false, opacity: .073, fog: false,
    blending: THREE.AdditiveBlending, forceSinglePass: true,
  });
  materials.contact = new THREE.MeshBasicMaterial({
    map: pattern('contact', 128, ctx => {
      const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      fade.addColorStop(0, '#17140fe5');
      fade.addColorStop(.59, '#17140f6f');
      fade.addColorStop(1, '#17140f00');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 128, 128);
    }),
    transparent: true, opacity: .67, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  return {materials, lights};
}

// One indexed mesh per material, shared between eaves, beams and small props.
class Architecture {
  constructor(lampSites, detailBeams = !!lampSites, scans) {
    const {materials, lights} = materialSet();
    if(scans)architecturalFinishes(materials,scans);
    this.lampSites = lampSites;
    this.detailBeams = detailBeams;
    this.materials = materials;
    this.lights = lights;
    this.boxes = [];
    this.parts = new Map();
    this.sealed = [];
    this.frame(0, 0, 0);
  }
  frame(x, y, z, turn = 0, size = 1) {
    this.origin = [x, y, z];
    this.sin = Math.round(Math.sin(turn * PI / 2));
    this.cos = Math.round(Math.cos(turn * PI / 2));
    this.size = size;
  }
  point([x, y, z]) {
    return [
      this.origin[0] + (x * this.cos + z * this.sin) * this.size,
      this.origin[1] + y * this.size,
      this.origin[2] + (z * this.cos - x * this.sin) * this.size,
    ];
  }
  block(x, y, z, w, h, d) {
    const [cx, cy, cz] = this.point([x, y, z]);
    const dx = Math.abs(w * this.cos + d * this.sin) * .5 * this.size;
    const dz = Math.abs(d * this.cos + w * this.sin) * .5 * this.size;
    this.boxes.push({minX: cx - dx, maxX: cx + dx, minZ: cz - dz, maxZ: cz + dz, bottom: cy, top: cy + h * this.size});
  }
  contact(x, z, w, d, y = .014) {
    this.quad('contact', 0xffffff, [x - w/2, y, z + d/2], [x + w/2, y, z + d/2],
      [x + w/2, y, z - d/2], [x - w/2, y, z - d/2]);
  }
  face(name, color, points, uv, shade = 1) {
    let batch = this.parts.get(name);
    if (!batch) {
      batch = {pos: [], normals: [], colors: [], uv: [], index: []};
      this.parts.set(name, batch);
    }
    const base = batch.pos.length / 3;
    const [a, b, c] = points;
    const normal = unit(cross(sub(b, a), sub(c, a)));
    const nx = normal[0] * this.cos + normal[2] * this.sin;
    const nz = normal[2] * this.cos - normal[0] * this.sin;
    const tint = rgb(color);
    for (let i = 0; i < points.length; ++i) {
      const s = typeof shade === 'number' ? shade : shade[i];
      const [x, y, z] = this.point(points[i]);
      batch.pos.push(x, y, z);
      batch.normals.push(nx, normal[1], nz);
      batch.colors.push(tint.r * s, tint.g * s, tint.b * s);
      batch.uv.push(uv[i * 2], uv[i * 2 + 1]);
    }
    batch.index.push(base, base + 1, base + 2);
    if (points.length === 4) batch.index.push(base, base + 2, base + 3);
  }
  quad(name, color, a, b, c, d, w = 1, h = 1, shade = 1) {
    // Wide boards need light samples between the two lamp posts. Splitting
    // a long edge preserves the grain UVs across the entire plank.
    if (this.detailBeams && name === 'wood' && typeof shade === 'number' && Math.abs(a[1]-c[1]) < .24) {
      const across = Math.hypot(b[0]-a[0], b[2]-a[2]);
      const along = Math.hypot(d[0]-a[0], d[2]-a[2]);
      if (Math.max(across, along) > 2.7) {
        const u = across > along;
        const cut = (p, q, t) => add(p, scale(sub(q, p), t));
        for (let i = 0; i < 4; ++i) {
          const s = i/4, t = (i+1)/4;
          if (u) this.face(name, color, [cut(a,b,s), cut(a,b,t), cut(d,c,t), cut(d,c,s)],
            [s*w,0,t*w,0,t*w,h,s*w,h], shade);
          else this.face(name, color, [cut(a,d,s), cut(b,c,s), cut(b,c,t), cut(a,d,t)],
            [0,s*h,w,s*h,w,t*h,0,t*h], shade);
        }
        return;
      }
    }
    const coords = name==='wood' && w>h*1.1
      ? [0,0,0,w,h,w,h,0]
      : [0,0,w,0,w,h,0,h];
    this.face(name, color, [a,b,c,d],coords,shade);
  }
  // Rectangular beams may slope freely. Width runs across the beam, depth along the second transverse axis.
  beam(name, color, a, b, w, d = w, end = 1, caps = true) {
    const along = sub(b, a), axis = unit(along);
    const ref = Math.abs(axis[2]) > .98 ? [0, 1, 0] : [0, 0, 1];
    const u = scale(unit(cross(axis, ref)), w / 2);
    const v = scale(unit(cross(u, axis)), d / 2);
    const sides = [add(u, v), sub(v, u), scale(add(u, v), -1), sub(u, v)];
    const lo = sides.map(p => add(a, p)), hi = sides.map(p => add(b, scale(p, end)));
    const repeat = Math.hypot(...along) / 2;
    for (let i = 0; i < 4; ++i) {
      const j = (i + 1) % 4;
      this.quad(name, color, lo[i], lo[j], hi[j], hi[i], (i % 2 ? d : w) * .9, repeat);
    }
    if (caps) {
      this.quad(name, color, ...lo);
      this.quad(name, color, ...hi);
    }
  }
  // Sweep a circular or oval section along an open path. Carrying the
  // cross section forward keeps a curved spar from twisting at the joints.
  pole(name, color, points, radii, sides = 8, aspect = 1) {
    let right, previous;
    let length = 0;
    for (let k = 0; k < points.length; k++) {
      const center = points[k];
      const axis = unit(sub(points[k+1] || center, points[k-1] || center));
      if (!right) right = Math.abs(axis[1]) < .94 ? [0,1,0] : [0,0,1];
      const across = unit(cross(axis, right));
      right = unit(cross(across, axis));
      const radius = typeof radii === 'number' ? radii : radii[k];
      const ring = Array.from({length:sides}, (_, i) => {
        const a = 2 * PI * i / sides;
        return add(center, add(scale(right, radius * Math.cos(a)), scale(across, radius * aspect * Math.sin(a))));
      });
      if (previous) {
        const next = length + Math.hypot(...sub(center,points[k-1]));
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          const u = i/sides, v = (i+1)/sides;
          this.face(name,color,[previous[i],previous[j],ring[j],ring[i]],[u,length,v,length,v,next,u,next]);
        }
        length = next;
      }
      if (k === 0 || k === points.length-1) {
        for (let i = 1; i < sides-1; i++) {
          this.face(name,color,[ring[0],ring[i],ring[i+1]],[0,0,1,0,1,1]);
        }
      }
      previous = ring;
    }
  }
  box(name, color, x, y, z, w, h, d, shadeBottom = 1, shadeTop = 1) {
    const l = x - w / 2, r = x + w / 2, a = y - h / 2, b = y + h / 2, f = z + d / 2, k = z - d / 2;
    const u = name === 'brick' ? .54 : name === 'wall' ? .158 : .68;
    const v = name === 'wall' ? 1 : h * u;
    const ao = [shadeBottom, shadeBottom, shadeTop, shadeTop];
    this.quad(name, color, [l, a, f], [r, a, f], [r, b, f], [l, b, f], w * u, v, ao);
    this.quad(name, color, [r, a, k], [l, a, k], [l, b, k], [r, b, k], w * u, v, ao);
    this.quad(name, color, [l, a, k], [l, a, f], [l, b, f], [l, b, k], d * u, v, ao);
    this.quad(name, color, [r, a, f], [r, a, k], [r, b, k], [r, b, f], d * u, v, ao);
    this.quad(name, color, [l, b, f], [r, b, f], [r, b, k], [l, b, k], w * u, d * u, shadeTop);
    this.quad(name, color, [l, a, k], [r, a, k], [r, a, f], [l, a, f], w * u, d * u, shadeBottom);
  }
  // Profile is a sequence of [height, radius] pairs, in local space.
  lathe(name, color, x, y, z, profile, count = 12, closed = true) {
    const rings = profile.map(([h, r]) => Array.from({length: count}, (_, i) => {
      const a = 2 * PI * i / count;
      return [x + r * Math.sin(a), y + h, z + r * Math.cos(a)];
    }));
    for (let k = 1; k < rings.length; ++k) {
      const lo = rings[k - 1], hi = rings[k];
      const v0 = profile[k - 1][0] / profile.at(-1)[0], v1 = profile[k][0] / profile.at(-1)[0];
      for (let i = 0; i < count; ++i) {
        const j = (i + 1) % count, u = i / count, u1 = (i + 1) / count;
        this.face(name, color, [lo[i], lo[j], hi[j], hi[i]], [u, v0, u1, v0, u1, v1, u, v1]);
      }
    }
    if (closed) {
      for (const row of [rings[0], rings.at(-1)]) {
        for (let j = 2; j < count; ++j) this.face(name, color, [row[0], row[j - 1], row[j]], [0, 0, .5, 1, 1, 0]);
      }
    }
  }
  // Split at large gaps between sites. Each site keeps material batches
  // but can now be culled independently in the camera, shadow and lake views.
  endSite() {
    this.sealed.push(...this.parts);
    this.parts.clear();
  }
  finish(scene, label, prepare) {
    const group = new THREE.Group();
    group.name = label;
    this.endSite();
    for (const [name, data] of this.sealed) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      geo.setIndex(data.index);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.materials[name]);
      prepare?.(mesh);
      mesh.name = label + ' · ' + name;
      mesh.castShadow = !mesh.material.transparent;
      mesh.receiveShadow = !mesh.material.transparent;
      if (name === 'spill') mesh.renderOrder = 1;
      group.add(mesh);
    }
    scene.add(group);
    return {boxes: this.boxes, lights: this.lights.filter(m => this.sealed.some(([name]) => name===m.name))};
  }
}

function lantern(g, x, top, z, size = 1) {
  const a = size;
  g.lampSites?.push([...g.point([x, top - .59 * a, z]), a * g.size]);
  g.box('wood', ink, x, top - .16 * a, z, .018, .32 * a, .018);
  const y = top - .89 * a;
  const [wx,wy,wz]=g.point([x,y,z]);
  const close = (Math.abs(wx)<16 && Math.abs(wz)<46 && wy<12) || size>1.48;
  const rib = [[.05,.105],[.073,.135],[.111,.155],[.17,.171],[.233,.18],[.31,.183],
    [.383,.181],[.429,.173],[.476,.158],[.515,.133],[.54,.105]];
  g.lathe('silk', 0xffedd0, x,y,z,rib.map(([h,r])=>[h*a,r*a]), close ? 28 : 14, false);
  for (const h of [.073,.515]) {
    g.lathe('bronze',brass,x,y+h*a,z,[[0,.14*a],[.011*a,.14*a]],close ? 24 : 12,false);
  }
  for (const h of [.015, .53]) {
    const cap=[[0,.112],[.012,.126],[.021,.115],[.05,.115],[.055,.127],[.063,.117]];
    g.lathe('bronze',0x85613d,x,y+h*a,z,cap.map(([v,r])=>[v*a,r*a]),close ? 20 : 10);
  }
  if(close){
    for (let i=0;i<8;i++) {
      const p=(h,r,off)=>[x+a*(r+.0016)*Math.sin(PI*i/4+off),y+a*h,z+a*(r+.0016)*Math.cos(PI*i/4+off)];
      for (let k=1;k<rib.length;k++) {
        const [h0,r0]=rib[k-1], [h1,r1]=rib[k];
        g.quad('wood',0x986644,p(h0,r0,-.014),p(h0,r0,.014),p(h1,r1,.014),p(h1,r1,-.014),.012,h1-h0);
      }
      const cord=dx=>[x+a*dx*Math.sin(PI*i/4), y-a*(.299+.023*Math.cos(5*i)), z+a*dx*Math.cos(PI*i/4)];
      g.beam('solid',i%2?0x983b24:0x762823,[x,y-.171*a,z],cord(.031),.009*a,.012*a,1.18,false);
    }
    for(const s of signs) {
      g.beam('bronze',brass,[x+s*.095*a,y+.586*a,z],[x,y+.706*a,z],.009*a);
    }
  }
  g.lathe('solid',0x9c3b24,x,y-.315*a,z,[[0,.023*a],[.127*a,.014*a],[.158*a,.025*a],[.185*a,.012*a],[.34*a,.009*a]],10);
  g.lathe('bronze',brass,x,y-.181*a,z,[[0,.023*a],[.031*a,.026*a]],7);
  g.lathe('bronze', brass, x, y - .084 * a, z, [[0, .025 * a], [.041 * a, .029 * a]], 6);
}

function lampSpill(g, x, z, radius) {
  const left = x - radius, right = x + radius;
  g.quad('spill', 0xffedd2, [left, .021, z + radius], [right, .021, z + radius],
    [right, .021, z - radius], [left, .021, z - radius], 1, 1, .68);
}

function bracket(g, x, y, z, facing, size = 1) {
  const s = size;
  g.box('wood', beamWood, x, y, z, .33 * s, .2 * s, .35 * s);
  g.box('wood', teak, x, y + .15 * s, z + .14 * s * facing, .95 * s, .12 * s, .22 * s);
  g.beam('wood', beamWood, [x, y - .04 * s, z], [x, y + .36 * s, z + facing * .74 * s], .2 * s, .15 * s);
  for (const side of signs) g.box('wood', beamWood, x + side * .34 * s, y + .27 * s, z + facing * .24 * s, .17 * s, .14 * s, .56 * s);
}

// Ruled, swept roof surfaces. A lower hip wraps around the end of each gable.
// Projecting UVs in metres keeps the tile spacing consistent on different spans.
function roof(g, {x = 0, y, z, w, d, rise, wing = .8, hip = 1, lean = false, distant = false, hall = false, color = tile, gable}) {
  const halfW = w / 2, run = lean ? d : d / 2;
  const detailed = !distant && (hall || Math.abs(g.origin[2])<36 && Math.abs(g.origin[0])<16);
  const nx = distant ? 8 : hall ? 32 : detailed ? 20 : 14, ny = distant ? 4 : 8;
  const retreat = hip * Math.min(run * .45, w * .175);
  const retreatAt = q => retreat * Math.min(1, q * 2);
  const height = (t, q) => {
    const curve = q * (.45 + .55 * q);
    const corner = Math.max(0, (Math.abs(t) - .57) / .43);
    return y + rise * curve + wing * ((.08 * t * t + .92 * corner ** 3) * (1 - q) ** 2 + .2 * corner ** 3 * q ** 3);
  };
  function point(t, q, side) {
    return [x + t * (halfW - retreatAt(q)), height(t, q), z + side * run * (1 - q)];
  }
  const uv = ([px, , pz]) => [(px - x) / .88, -Math.abs(pz - z) / 1.35];
  const patch = (a, b, c, e, flank = false) => {
    const coords = [a, b, c, e];
    const map = flank ? coords.flatMap(([px, , pz]) => [pz / .88, -Math.abs(px - x) / 1.35]) : coords.flatMap(uv);
    const shade = coords.map(([px, py, pz]) => {
      const slope = Math.min(1, (py - y) / rise);
      const streak = Math.cos(px * 2.1 + pz + g.origin[2]) + Math.sin(pz * 3.2 + px);
      return .72 + .22 * slope + .056 * streak;
    });
    g.face('roof', color, coords, map, shade);
  };
  for (const side of lean ? [1] : signs) {
    for (let i = 0; i < nx; ++i) {
      const t = 2 * i / nx - 1, t1 = 2 * (i + 1) / nx - 1;
      const a = point(t, 0, side), b = point(t1, 0, side);
      for (let j = 0; j < ny; ++j) {
        const q = j / ny, q1 = (j + 1) / ny;
        patch(point(t, q, side), point(t1, q, side), point(t1, q1, side), point(t, q1, side));
      }
      const below = [0, distant ? -.18 : -.125, 0];
      g.quad('stone', lip, add(a, below), add(b, below), b, a, 1, .28);
      if (!distant) {
        // Fold the fascia directly into the soffit, including at the raised
        // corners. Only the three visible faces of this moulding are needed.
        const lower = [0, -.235, -side * .055], bevel = [0, -.192, -side * .22];
        const inside = [0, -.17, -side * Math.min(1.45, run * .6)];
        const length = w / nx;
        g.quad('wood', beamWood, add(a, below), add(a, lower), add(b, lower), add(b, below), .13, length, [.92, .58, .58, .92]);
        g.quad('wood', ink, add(a, lower), add(a, bevel), add(b, bevel), add(b, lower), .18, length);
        g.quad('wood', beamWood, add(a, bevel), add(b, bevel), add(b, inside), add(a, inside), length, 1, [.77, .77, .39, .39]);
      }
      if (!lean) {
        const ra = point(t, 1, side), rb = point(t1, 1, side);
        if (side === 1) {
          const h = hall ? .31 : .22;
          g.beam('stone', lip, add(ra, [0, h * .27, 0]), add(rb, [0, h * .27, 0]), h, h * 1.2, 1, false);
          if (!distant) {
            g.beam('stone', 0x86816f, add(ra,[0,h*.82,0]),add(rb,[0,h*.82,0]),h*.26,h*1.47,1,false);
            // Round crest tiles lap over the lime ridge.
            const run = sub(rb,ra);
            const at = (s,k) => add(add(ra,scale(run,s)),[0,h*(.92+.56*Math.sin(k)),h*.57*Math.cos(k)]);
            for (let j=0;j<5;j++) {
              const u=j*PI/5, v=(j+1)*PI/5;
              g.quad('stone', i%3 ? 0x565e5a : 0x626966, at(0,u),at(.963,u),at(.963,v),at(0,v));
              g.quad('stone', 0x343d3e, at(.963,u),at(1,u),at(1,v),at(.963,v));
            }
          }
        }
      }
    }
    if (!distant) {
      const rafters = Math.floor(w / (hall ? .32 : side < 0 ? .86 : .47));
      for (let i = 1; i < rafters; ++i) {
        const t = i * 2 / rafters - 1, p = point(t, 0, side);
        g.beam('wood', i % 4 === 0 ? teak : beamWood, add(p, [0, -.18, -.04 * side]), add(p, [0, -.22, -side * .86]), .084, .092);
      }
      if (hall || side === 1) {
        for (let i = Math.ceil(-halfW / .22); i < halfW / .22; ++i) {
          const t = (i * .22 - .016) / halfW;
          const p = point(t, 0, side);
          const cap = angle => add(p, [.067 * Math.cos(angle), .062 * Math.sin(angle) - .026, side * .039]);
          const center = add(p, [0, -.026, side * .043]);
          const halfSegments=detailed ? 6 : 3;
          for (let j = 0; j < halfSegments*2; ++j) {
            const a = cap(j * PI / halfSegments), b = cap((j + 1) * PI / halfSegments);
            g.face('stone', j < halfSegments ? 0x676966 : lip, [a, b, center], [0, 0, 1, 0, .5, 1], [.97, .97, .46]);
            if (j < halfSegments) {
              const back = [0, rise*.45*.18/run, -side * .18];
              g.quad('stone', tile, a, b, add(b, back), add(a, back));
            }
          }
          if(detailed){
            const drop=(u,h,offset)=>add(p,[u,h,side*offset]);
            const peak=drop(.11,-.119,.062);
            for(const s of signs){
              const corner=drop(.11+s*.078,-.046,.035);
              g.face('stone',0x747369,[corner,drop(.11,-.064,.063),peak],[0,0,.16,0,.16,.16],[.63,1.21,.71]);
              g.face('stone',0x555851,[corner,peak,drop(.11+s*.035,-.134,.027)],[0,0,.16,0,.16,.16]);
            }
          }
        }
      }
    }
    for (const end of signs) {
      for (let j = 0; j < ny; ++j) {
        const p = point(end, j / ny, side), next = point(end, (j + 1) / ny, side);
        const r = hall ? .24 : .16;
        g.beam('stone', lip, p, next, r, r, 1, false);
        if (!distant) {
          const trim = [0,r*.53,0];
          g.beam('stone', 0x848373, add(p,trim),add(next,trim),r*.23,r*1.19,1,false);
        }
      }
      if (hall || !distant) {
        const corner = point(end, 0, side);
        const lift = hall ? .72 : lean ? .18 : .4;
        const tip = add(corner,[end*lift*.62,lift,side*lift*.54]);
        const turn = add(corner,[end*lift*.47,.38*lift,side*lift*.29]);
        g.beam('stone', lip, corner, turn, .192, .19, .75);
        g.beam('stone', 0x545b56, turn, tip, .149, .135, .12);
        if (hall) {
          const [x,y,z] = corner;
          g.lathe('bronze', 0x9e8251, x,y-.73,z,[[0,.118],[.036,.105],[.125,.066],[.17,.035],[.41,.015],[.61,.016]],8);
          g.lathe('bronze', brass, x,y-.81,z,[[0,.024],[.047,.036],[.133,.014]],6);
        }
      }
    }
  }
  if (lean) return;
  for (const end of signs) {
    const first = hip ? ny / 2 : 0;
    if (hip) {
      for (let j = 0; j < first; ++j) {
        const q = j / ny, q1 = (j + 1) / ny;
        for (let i = 0; i < nx; ++i) {
          const sidePoint = (k, u) => {
            const t = 2 * k / nx - 1;
            const p = point(end, u, t);
            p[1] = height(t, u);
            return p;
          };
          patch(sidePoint(i, q), sidePoint(i + 1, q), sidePoint(i + 1, q1), sidePoint(i, q1), true);
          if (j === 0) {
            const a = sidePoint(i, 0), b = sidePoint(i + 1, 0);
            g.quad('stone', lip, add(a, [0, -.16, 0]), add(b, [0, -.16, 0]), b, a);
          }
        }
      }
    }
    for (const side of signs) {
      for (let j = first; j < ny; ++j) {
        const p = point(end, j / ny, side), next = point(end, (j + 1) / ny, side);
        const panel = [[p[0], y - .1, p[2]], [next[0], y - .1, next[2]], next, p];
        const coords = panel.flatMap(([, py, pz]) => [(pz - z) / 5, .22 + .71 * (py - y) / rise]);
        g.face(gable ? 'wall' : 'wood', gable || beamWood, panel, coords, [.79, .79, .59, .59]);
      }
    }
    if (!gable && !distant && hip) {
      const px=x+end*(halfW-retreat+.041);
      const lintel=y+rise*.25;
      g.box('wood', ink,px,lintel,z,.1,.127,run*1.01);
      for (const k of [-2,-1,0,1,2]) {
        const peak=height(end,1-Math.abs(k)*.149);
        g.box('wood',beamWood,px,(peak+lintel)/2,z+run*k*.149,.088,peak-lintel,.113);
      }
    }
    if (gable) {
      const endX = x + end * (halfW + .023);
      g.box('wood', ink, endX, y - .064, z, .12, .18, d);
      g.box('wood', beamWood, endX, y + rise * .5, z, .13, rise, .143);
      for (const k of signs) {
        g.beam('wood', ink, [endX, y, z + run * .47 * k], [endX, y + rise * .46, z], .094, .085);
      }
    }
    const ridge = point(end, 1, 1);
    const lift = (hall ? 1.03 : .63) * Math.min(1, wing * 1.5);
    if(!detailed){
      const bend = add(ridge, [.27 * end, lift * .45, 0]);
      g.beam('stone', lip, ridge, bend, .25, .28, .8);
      g.beam('stone', lip, bend, add(ridge, [.37 * end, lift, 0]), .2, .23, .15);
    }else{
      const horn=[[0,0],[.15,.13],[.292,.36],[.365,.68],[.373,.895],[.32,1.066]];
      const crest=horn.map(([dx,dy])=>add(ridge,[end*dx,lift*dy,0]));
      g.pole('stone',lip,crest,[.14,.153,.123,.097,.056,.013],8);
      for(const side of signs){
        const trim=crest.map((p,i)=>add(p,[0,.025,side*[.132,.14,.118,.091,.052,.01][i]]));
        g.pole('stone',0xaba487,trim,[.023,.025,.021,.018,.011,.006],5);
      }
    }
  }
}

function windowBay(g, x, base, z, w, h, style, tint, panels, pierced=false) {
  const left = x - w / 2, right = x + w / 2, face = z + .0375;
  g.quad('wood', ink, [left, base, face], [right, base, face], [right, base + h, face], [left, base + h, face], w, h);
  for (const end of [left, right]) {
    g.quad('wood', ink, [end, base, 0], [end, base, face], [end, base + h, face], [end, base + h, 0], face, h);
  }
  const span = (w - .1) / panels;
  const flame = .5 + .32 * Math.sin(x + g.origin[2] * 7.41 + base);
  const falloff = u => .29 + .81 * Math.exp(-7 * (u - flame) ** 2);
  for (let i = 0; i < panels; ++i) {
    const mid = x - (w - .1) * .5 + (i + .5) * span;
    const l = mid - span * .45, r = mid + span * .45, y0 = base + .1, y1 = base + h - .09;
    const a = falloff(i / panels), b = falloff((i + 1) / panels);
    const stile = z+.068;
    g.box('wood',teak,l-.013,(y0+y1)*.5,stile,.038,h-.14,.055);
    if (i===panels-1) g.box('wood',teak,r+.013,(y0+y1)*.5,stile,.038,h-.14,.055);
    g.box('wood',beamWood,mid,(y0+y1)*.5,stile,span-.014,.042,.043);
    if(pierced){
      const step=(r-l)/5;
      for(let j=0;j<5;j++){
        const a=l+j*step;
        for(const [low,high] of [[y0,y0+.21],[y1-.21,y1]]){
          const f=stile+.023;
          g.beam('wood',teak,[a,low,f],[a+step,high,f],.015,.016,1,false);
          g.beam('wood',teak,[a+step,low,f],[a,high,f],.015,.016,1,false);
        }
        g.box('wood',0x5a4934,a,(y0+y1)/2,stile+.014,.019,y1-y0-.41,.023);
      }
      for(const y of [y0+.21,y1-.21])g.box('wood',0x835b36,mid,y,stile+.027,r-l,.041,.048);
    }else if (style==='carving') {
      const cy=(y0+y1)*.5, inset=span*.22;
      const corner=k=>[mid+Math.cos(k*PI/2)*inset,cy+Math.sin(k*PI/2)*inset,stile+.02];
      for(let j=0;j<4;j++)g.beam('wood',teak,corner(j),corner(j+1),.029,.036,1,false);
    }
    g.quad(style, tint, [l, y0, z + .045], [r, y0, z + .045], [r, y1, z + .045], [l, y1, z + .045],
      1, style === 'lattice' ? 2 : 1, [a, b, b * .63, a * .63]);
  }
  for (const y of [base, base + h]) g.box('wood', beamWood, x, y, z + .06, w + .13, .112, .18);
}

function moonWindow(g, x, y, radius) {
  const segments = 28;
  const point = (i, r, z) => [x + r * Math.cos(i * 2 * PI / segments), y + r * Math.sin(i * 2 * PI / segments), z];
  const uv = i => {
    const [u, v] = point(i, 1, 0);
    return [u - x + 1, v - y + 1];
  };
  for (let i = 0; i < segments; ++i) {
    const next = i + 1;
    g.face('lattice', 0x9d947e, [[x, y, .042], point(i, radius, .042), point(next, radius, .042)], [1, 1, ...uv(i), ...uv(next)]);
    g.beam('stone', 0x646460, point(i, radius + .058, .06), point(next, radius + .058, .06), .123, .174, 1, false);
    g.beam('wood', beamWood, point(i, radius - .021, .102), point(next, radius - .021, .102), .066, .085, 1, false);
  }
  for (const s of signs) {
    const k = radius * .4, span = radius * 1.81;
    g.box('wood', ink, x + k * s, y, .092, .049, span, .068);
    g.box('wood', ink, x, y + k * s, .092, span, .049, .068);
  }
  g.box('stone', ashlar, x, y - radius - .133, .075, 1.54 * radius, .102, .25);
}

function fireWall(g, x, y, center, depth, rise) {
  for (let step = -2; step <= 2; ++step) {
    const d = depth / 5, z = center + step * d;
    const h = y + .38 + rise * [1.12, .8, .44][Math.abs(step)];
    const a = z - d / 2, b = z + d / 2;
    for (const s of signs) {
      const edge = x + s * .135;
      const u = (step + 2) * d / 6.3, v = u + d / 6.3;
      g.face('wall', plaster, [[edge, 0, a], [edge, 0, b], [edge, h, b], [edge, h, a]],
        [u, 0, v, 0, v, 1, u, 1], [.54, .54, .87, .87]);
      if (step * s < 0) continue;
      const cap = z + s * d / 2;
      g.quad('wall', plaster, [x - .135, 0, cap], [x + .135, 0, cap],
        [x + .135, h, cap], [x - .135, h, cap], .061, 1, [.49, .49, .83, .83]);
    }
    g.box('stone', lip, x, h, z, .42, .17, d + .16);
    g.box('roof', tile, x, h + .11, z, .54, .1, d + .26);
    if (Math.abs(step) === 2) {
      const end = z + Math.sign(step) * d * .45;
      g.beam('stone', lip, [x, h + .05, end], [x, h + .4, end + Math.sign(step) * .27], .23, .34, .45);
    }
  }
}

// The blank end wall breaks up the run of shop windows. The gatehouse
// below it stands forward of the garden wall and throws a second shadow.
function walledGarden(g,center,width,depth) {
  g.frame(13.06,1.2,center,-1);
  const w=width*.5;
  const h=7.47;
  g.box('wall',0xabab9f,0,h/2,-depth/2,width,h,depth,.41,.72);
  g.box('brick',0x777668,0,.49,-depth/2,width+.08,.98,depth+.16,.48,1);
  g.block(0,0,-depth/2,width,10.23,depth);
  for(const end of signs) {
    g.box('wall',0xa7a89b,end*(w-.12),h/2,.063,.31,h,.27);
    g.box('stone',0x685f50,end*(w-.12),.46,.13,.46,.92,.43);
  }
  roof(g,{y:h,z:-depth/2,w:width+1.18,d:depth+1.68,rise:2.19,wing:1.11,hip:1.18,color:0x363c3f});
  g.block(0,h-.19,-depth/2,width+1.18,3.12,depth+1.68);
  g.box('wood',ink,0,h-.11,.11,width+.45,.19,.43);
  g.box('wood',0x241e1a,.41,1.5,.16,3.41,3.01,.33);
  for(const side of signs){
    const x=.41+side*.687;
    g.box('wood',0x57402d,x,1.44,.376,1.35,2.84,.11);
    for(let j=-3;j<=3;j++)g.box('wood',0x3b2b23,x+.18*j,1.42,.435,.016,2.76,.027);
    g.box('wood',ink,.41+side*1.65,1.67,1.08,.19,3.32,.2);
    for(const y of [.29,1.39,2.53]) g.box('wood',teak,x,y,.467,1.34,.082,.08);
    lantern(g,.41+side*1.34,3.12,1.35,.72);
  }
  roof(g,{x:.41,y:3.08,z:.08,w:5.78,d:2.13,rise:1.31,lean:true,hip:0,wing:.61,color:0x343937});
  g.block(.41,0,.94,3.85,4.32,2.1);
  for(let i=0;i<3;i++)g.box('stone',granite,.41,.066+i*.124,1.24,4.09-.17*i,.132,2.26-i*.55);
  // Fragments of exposed brick where rain collects below the coping.
  const rand=randomStream(149);
  for(const [x,y] of [[-2.6,2.2],[2.88,4.39],[-1.67,6.67],[2.24,1.36]]){
    for(let j=0;j<13;j++){
      const row=Math.floor(rand()*6)-3;
      const u=x+.255*(Math.floor(rand()*4)-1.5+.5*(row%2));
      g.box('brick',rand()<.4?0x575849:0x81837a,u,y+.113*row,.012,.225,.088,.034);
    }
  }
}

// Two stone feet carry an enclosed room over the lane beyond the bridge.
function streetGate(g){
  const x0=-9.16,z0=-15.25;
  g.frame(x0,1.206,z0,0,.91);
  for(const s of signs) {
    const x=s*3.03;
    g.box('brick',0x777166,x,1.02,0,.59,2.04,2.88);
    for(const z of [-1.21,1.21]){
      g.lathe('wood',0x5b3623,x,1.91,z,[[0,.21],[2.38,.187]],12);
      g.beam('wood',beamWood,[x,2.81,z],[x*.68,3.96,z],.177,.19);
      bracket(g,x,3.59,z,Math.sign(z),.96);
    }
    g.block(x,0,0,.65,4.34,2.98);
    g.box('wood',ink,0,3.98,s*1.18,6.67,.35,.34);
    lantern(g,s*2.36,3.91,1.55,.86);
  }
  g.box('wood',0x403024,0,5.33,0,6.52,2.71,3.07);
  g.block(0,3.65,0,7.82,5.46,4.78);
  for(const s of signs) {
    g.frame(x0,1.206,z0,s<0?2:0,.91);
    for(let i=-2;i<=2;i++){
      windowBay(g,i*1.19,4.78,1.54,1.04,1.17,'carving',i%2?0x80715a:0x605443,2);
      g.box('wood',ink,i*1.19+.546,5.39,1.62,.089,2.46,.119);
    }
  }
  roof(g,{y:4.15,z:0,w:7.69,d:4.89,rise:.86,wing:.56,hip:1.04});
  roof(g,{y:6.39,z:0,w:7.82,d:5.36,rise:1.81,wing:.94,hip:.83,hall:true});
}

function teaHouse(g) {
  // The street comes round the side of this building. Its ridge runs
  // across the lane, revealing a full row of shutters at the bend.
  const x=-15.37,z=13.33;
  g.frame(x,1.2,z);
  g.box('wood',ink,0,3.65,0,8.33,.3,6.51);
  for(const s of signs){
    g.frame(x,1.2,z,s===1?0:2);
    for(let i=-2;i<=2;i++){
      windowBay(g,i*1.51,4.45,2.73,1.33,1.41,'lattice',0x8c7655,2);
      g.box('wood',0x3d2d22,i*1.51+.71,5.35,2.82,.115,3.29,.19);
      bracket(g,i*1.51,6.12,2.91,1,.73);
    }
    g.box('wood',ink,0,4.14,2.91,8.35,.21,.73);
  }
  g.frame(x,1.2,z);
  g.box('wall',0xc7c3ab,-1.88,1.86,0,7.59,3.94,6.11);
  g.block(-1.88,0,0,7.59,3.94,6.11);
  g.box('wood',0x422f22,0,5.25,0,7.92,3.34,5.39);
  g.block(0,3.39,0,8.35,3.66,6.55);
  roof(g,{y:6.64,w:9.86,d:6.52,z:0,rise:1.78,wing:.63,hip:.87});
  g.block(0,6.38,0,9.86,2.6,6.52);
  g.frame(-13.37,1.2,z,1);
  for(const z of [-2.81,-.3,2.62]){
    g.box('wood',beamWood,z,1.91,1.18,.23,3.81,.23);
    g.lathe('stone',granite,z,0,1.18,[[0,.247],[.24,.247],[.38,.15]],8);
    g.block(z,0,1.18,.29,3.79,.29);
  }
  for(let i=-1;i<=1;i++){
    windowBay(g,i*1.61,.84,.05,1.33,1.56,'lattice',0xb7a174,3);
    windowBay(g,i*1.68,4.38,1.98,1.44,1.66,'carving',0x947c5c,2);
  }
  roof(g,{y:3.09,w:6.84,d:2.21,z:0,rise:1.07,wing:.55,lean:true,hip:0});
  g.frame(-16.56,1.206,18.91);
  g.box('wall',0xb9b6a8,0,1.85,0,6.28,3.7,4.78);
  g.block(0,0,0,6.28,5.51,4.78);
  roof(g,{y:3.58,z:0,w:7.11,d:5.47,rise:1.89,wing:.5,hip:.9});
  g.frame(-13.38,1.21,18.91,1);
  moonWindow(g,0,2.13,.88);
}

function residence(g, side, center, width, depth, levels, variant, setback, form, distant) {
  if(form==='garden')return walledGarden(g,center,width,depth);
  const front = (distant ? 24.7 : 13.18) + setback;
  g.frame(front * side, 1.2, center, -side);
  const half = width / 2, z = -depth / 2;
  const rand = randomStream(Math.round(6913 * (center + 80) + side * 17));
  const floor = 3.43 + rand() * .48;
  const storey = 2.77 + rand() * .57;
  const h = floor + (levels - 1) * storey + (form==='inn' ? .97 : 0);
  const timber = variant % 3 === 0, tallWall = form === 'steps', crosswise = form === 'cross';
  const wood = [0x49372c, 0x654c35, 0x45382e, 0x554537][variant % 4];
  const lime = [0xb8b9ac, 0xdad8c9, 0xc8c3b5, plaster, 0xc7c4b7][variant % 5];
  g.box(timber ? 'wood' : 'wall', timber ? wood : lime, 0, h / 2 - .1, z, width, h + .2, depth, .68, .82);
  g.box('brick', 0x787871, 0, .33, z, width + .12, .79, depth + .15, .42, .96);
  const rise = (crosswise ? width : depth) * (.23 + rand() * .095);
  const roofWidth = width + (tallWall ? .22 : form === 'gable' ? .52 : 1.13);
  const roofDepth = depth + (crosswise ? 1.52 : 2.26);
  if (crosswise) g.frame(...g.point([0, 0, z]));
  roof(g, {y: h, z: crosswise ? 0 : z, w: crosswise ? roofDepth : roofWidth,
    d: crosswise ? roofWidth : roofDepth, rise, distant,
    wing: form==='inn' ? 1.26 : tallWall ? .16 : .56 + rand() * .53,
    hip: tallWall || form === 'gable' ? 0 : crosswise ? .54 : .72 + rand() * .57,
    gable: form === 'gable' ? lime : null,
    color: [0x495254, 0x565a58, 0x434d51, 0x545554, 0x404748][variant % 5]});
  if (crosswise) g.frame(front * side, 1.2, center, -side);
  g.block(0, -.1, z, width + .06, h + rise + .34, depth + .12);
  g.block(0, h - .26, z, roofWidth, rise + .76, roofDepth);
  if (distant) {
    g.box('wood', wood, 0, h - .3, z, width + .12, .36, depth + .12);
    const rooms = width > 8.7 ? 3 : 2;
    for (let i = 0; i < rooms; i++) {
      const centerX = ((i + .5) / rooms - .5) * width * .89;
      windowBay(g, centerX, h - 2.15, .06, width * .76 / rooms, 1.2, 'lattice',
        rand() < .32 ? 0xb69973 : 0x413e38, 3);
    }
    if (levels > 1 && variant % 2 === 0) {
      roof(g, {y: h - storey - .26, z: .05, w: width + .6, d: 1.42, rise: .54, wing: .32, lean: true, hip: 0, distant});
    }
    return;
  }
  if (tallWall) for (const end of signs) fireWall(g, end * half, h, z, depth + .76, rise);
  const bays = width >= 10.4 ? 5 : 3;
  const span = (width - .4) / bays;
  const gallery = levels > 1 && variant % 3 !== 1 && form!=='inn';
  const porch = .94 + (variant % 3) * .19;
  const overhang = levels > 1 ? porch + .91 : 1.12;
  g.contact(0, 0, width * 1.42, 2.06);
  const door = variant % 5 === 1 ? 0 : Math.floor(bays / 2);
  for (let level = 0; level < levels; ++level) {
    const base = level === 0 ? 0 : floor + (level - 1) * storey;
    const top = level===levels-1 ? h : base + (level ? storey : floor);
    const stile = variant % 2 === level % 2 ? 'lattice' : 'carving';
    for (let i = 0; i < bays; ++i) {
      const cx = (i - (bays - 1) / 2) * span;
      if (!level && i === door) {
        const w = Math.min(2.64, span - .24);
        g.box('wood', ink, cx, 1.42, .05, w, 2.55, .21);
        for (const s of signs) {
          const dx = cx + s * w * .239;
          g.box('wood', wood, dx, 1.38, .17, w * .456, 2.39, .095, .6, .9);
          g.box('wood', beamWood, dx, .68, .223, w * .36, .72, .042);
          const grip=cx+s*.118;
          g.box('bronze', 0x967448,grip,1.127,.245,.112,.236,.046);
          const ring=k=>[grip+.068*Math.sin(k*PI/5),1.082+.079*Math.cos(k*PI/5),.293];
          for(let j=0;j<10;j++)g.beam('bronze',brass,ring(j),ring(j+1),.021,.021,1,false);
          g.box('bronze',brass,grip,1.158,.277,.052,.049,.073);
          for (const y of [.41,.96])g.box('wood',teak,dx,y,.25,w*.362,.047,.039);
        }
        windowBay(g, cx, 1.33, .221, w * .91, 1.12, 'carving', variant % 2 ? 0xffdda8 : 0x918473, 2);
        g.box('stone', ashlar, cx, .085, .32, w + .52, .17, .76, .44, 1);
      } else if (!level && !timber && (tallWall || levels === 1) && i === bays - 1) {
        moonWindow(g, cx, 1.79, Math.min(span * .332, .746));
      } else {
        const w = span - (timber ? .18 : .48);
        const tints = [0x2a2d2b, 0x383834, 0x4d493d, 0x746756, 0xb4a28c, 0xfcd9a2];
        const carved=form==='inn'&&level===1;
        const tint = carved?0xe8c795:tints[Math.floor(rand() * tints.length)];
        windowBay(g, cx, base + (level ? .82 : .99), .089, w, carved ? 1.89 : 1.51, stile, tint, Math.max(2, Math.round(w / .68)),carved);
        if (timber) g.box('wood', beamWood, cx, base + .55, .06, w - .1, .48, .07);
      }
    }
    g.box('wood', wood, 0, top - .24, .1, width + .07, .32, .35);
    for (let i = 0; i <= bays; ++i) {
      const px = (i - bays / 2) * span;
      const pz = level ? .15 : porch;
      g.box('wood', ink, px, (top + base) * .5, .112, .165, top - base, .2);
      if (level === 0 && levels > 1) {
        g.box('wood', wood, px, (top - .45) / 2, pz, .21, top - .45, .21);
        g.box('stone',granite,px,.069,pz,.448,.143,.448,.62,1);
        g.lathe('stone',ashlar,px,.139,pz,[[0,.229],[.049,.229],[.087,.17],[.218,.164],[.275,.207],[.319,.207]],8);
        g.box('wood',teak,px,.55,pz,.252,.116,.252);
        g.box('bronze',0x977148,px,.604,pz,.26,.028,.26);
        g.box('wood', ink, px, top - .92, pz, .288, .144, .29);
        for (const s of signs) {
          if (i === 0 && s < 0 || i === bays && s > 0) continue;
          g.beam('wood', beamWood, [px, top - 1.23, pz], [px + s * .56, top - .753, pz], .107, .165, 1.35);
        }
        g.block(px, 0, pz, .29, top, .29);
      }
      if (level === levels - 1) bracket(g, px, top - .67, .2, 1, .86);
    }
    if (level && gallery) {
      g.box('wood', wood, 0, base + .13, .49, width + .16, .19, 1.04);
      for (const y of [.41, .96]) g.box('wood', teak, 0, base + y, .945, width + .1, .085, .105);
      const count = Math.floor(width / .36);
      for (let i = 0; i <= count; i++) {
        const px = (i / count - .5) * width;
        const size = i % 4 ? .048 : .092;
        g.box('wood', wood, px, base + .6, .945, size, .84, size);
      }
    }
    if (level < levels - 1) {
      const inn=form==='inn';
      roof(g, {y: top - .47, z: .03, w: width + .53, d: overhang, rise: inn ? 1.31 : .68, wing: inn ? .62 : .34, hip: 0, lean: true});
      g.block(0, top - .83, .03 + overhang * .5, width + .53, 1.06, overhang);
      g.box('wood', ink, 0, top - .74, porch, width + .19, .18, .23);
    }
  }
  for (const s of signs) {
    g.box('wood', wood, s * half, h - .26, z, .19, .28, depth + .2);
    if (!tallWall) {
      const bays = timber ? [.24, .5, .76] : variant % 2 ? [.32, .62] : [.42];
      for (const offset of bays) {
        const mid = -depth * offset, wx = s * (half + .058), wy = h - 2.1;
        const tint = rand() < .23 ? 0xb09a7e : 0x403c34;
        g.box('wood', ink, s * half, wy + .58, mid, .092, 1.32, 1.4);
        g.quad('carving', tint, [wx, wy, mid - .61], [wx, wy, mid + .61], [wx, wy + 1.16, mid + .61], [wx, wy + 1.16, mid - .61], 2, 1, [.78, 1, .54, .37]);
        g.box('wood', wood, wx, wy - .07, mid, .23, .108, 1.63);
      }
    }
  }
  if (variant % 4 !== 2) {
    const x = (door - (bays - 1) / 2) * span;
    const base = levels > 1 ? floor - .68 : floor - .23;
    for (const end of signs) {
      if (variant % 3 === 1 && end === 1) continue;
      let hook = x + end * span * .39;
      // Keep the entire pendant clear of a fabric roof, including its hem.
      // Shift the anchor along the same eave so its light follows the lamp.
      const [lampX,,lampZ]=g.point([hook,base,overhang-.23]);
      for(const stall of stalls){
        if(Math.abs(lampX-side*stall.front)>1.86 || side!==stall.side)continue;
        const axis=stall.kind==='tea'?stall.z-side*.47:stall.z;
        const margin=stall.kind==='tea'?1.89:2.31;
        const offset=lampZ-axis;
        if(Math.abs(offset)<margin){
          const direction=Math.sign(offset)||side*end;
          hook+=side*(direction*margin-offset);
        }
      }
      lantern(g, hook, base, overhang - .23, .82 + .26 * rand());
      lampSpill(g, hook, overhang - .13, 1.98);
      g.quad('spill', 0xffe7c4, [hook - 1.43, .3, .33], [hook + 1.43, .3, .33],
        [hook + 1.43, 3.94, .33], [hook - 1.43, 3.94, .33], 1, 1, [.08, .08, .93, .93]);
    }
  }
}

function carvedPost(g,x,y,z,height,w,ornate) {
  // Small dressed corners catch the sun along the full height of the post.
  const corners=[[-.76,1],[.76,1],[1,.76],[1,-.76],[.76,-1],[-.76,-1],[-1,-.76],[-1,.76]];
  const rings=[
    [0,.66,.54],[.108,.66,.83],[.137,.62,1.04],[.15,.548,.8],[.173,.486,.68],
    [height-.15,.47,.95],[height-.122,.516,1.08],[height-.093,.516,.89],
    [height-.078,.448,.67],[height-.043,.449,.76],[height-.028,.613,.96],
    [height+.006,.632,1.14],[height+.029,.585,1.05],[height+w*.302,.404,1.04],
    [height+w*.353,.33,.86]
  ];
  const sections=rings.map(([h,r])=>corners.map(([u,v])=>[x+u*w*r,y+h,z+v*w*r]));
  for(let k=1;k<rings.length;k++) {
    const lo=sections[k-1],hi=sections[k];
    const [y0,,s0]=rings[k-1], [y1,,s1]=rings[k];
    const tint=k===5?granite:k===9?0x797669:ashlar;
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      const wrap=i%2?.09:.37;
      g.face('stone',tint,[lo[i],lo[j],hi[j],hi[i]],[0,y0,wrap,y0,wrap,y1,0,y1],[s0,s0,s1,s1]);
    }
  }
  const lip=y+height+w*.353;
  const knob=ornate ? [[0,.33],[.105,.37],[.19,.37],[.26,.31]]
    : [[0,.34],[.083,.405],[.16,.39],[.22,.29],[.36,.32],[.55,.226],[.728,.038]];
  g.lathe('stone',ashlar,x,lip,z,knob.map(([h,r])=>[w*h,w*r]),16);
}

function stonePost(g, x, y, z, height, width, ornate) {
  const w = width, top = y + height;
  const [wx,,wz]=g.point([x,y,z]);
  if(Math.abs(wx)<12 && Math.abs(wz)<58) {
    carvedPost(g,x,y,z,height,width,ornate);
  } else {
    g.box('stone', ashlar, x, y + .08, z, w * 1.33, .18, w * 1.33, .71, .96);
    g.box('stone', granite, x, y + height * .51, z, w, height, w, .61, 1);
    g.box('stone', ashlar, x, top - .02, z, w * 1.18, .065, w * 1.18);
    g.beam('stone', granite, [x, top, z], [x, top + w * .47, z], w * 1.2, w * 1.2, .53);
  }
  if (ornate) {
    g.box('stone',0x736e61,x,top-.106,z,w*1.08,.05,w*1.08);
    const bud=[[0,.36],[.13,.52],[.25,.52],[.32,.36],[.57,.42],[.79,.27],[.97,.036]];
    g.lathe('stone',ashlar,x,top+w*.47,z,bud.map(([h,r])=>[h*w,r*w]),16);
    for(let i=0;i<8;i++){
      const point=(a,r,h)=>[x+w*r*Math.sin(a),top+h*w,z+w*r*Math.cos(a)];
      const a=i*PI/4;
      g.quad('stone',i%2 ? 0xada999 : granite,point(a-.38,.37,.75),
        point(a,.53,.968),point(a+.38,.37,.75),point(a,.376,1.197),.23,.23);
    }
  }
}

function bridgeCarving(g, x, y, z, side) {
  const n = 24;
  function ring(i, r, off) {
    const a = 2 * PI * i / n;
    return [x + r * Math.cos(a), y + r * Math.sin(a), z + side * off];
  }
  const shade = 0x8b8675;
  for (let i = 0; i < n; ++i) {
    const next = i + 1;
    const petal = i => ring(i, i % 3 === 0 ? .056 : .126, .014);
    g.face('stone', granite, [ring(0, 0, .047), petal(i), petal(next)], [0, 0, 1, 0, 1, 1]);
    g.quad('stone', shade, ring(i, .154, .004), ring(next, .154, .004), ring(next, .17, .031), ring(i, .17, .031));
    g.quad('stone', granite, ring(i, .17, .031), ring(next, .17, .031), ring(next, .185, .004), ring(i, .185, .004));
  }
}

function canalBridge(g) {
  g.frame(0, 0, 0);
  const deck = archLevel;
  const radius=4.18, rise=3.14;
  const inside = x => Math.abs(x)>radius ? -.67 : -.08 + rise * Math.sqrt(Math.max(0, 1 - (x / radius) ** 2));
  const edge = 2.30;
  const count = treadCount;
  const stoneRand=randomStream(3197);
  const slate=[0xa09e91,0x9b9a91,0xaba899,0xa29d8b,0xb1ac9f,0x999b92];
  for (let i = 0; i < count; ++i) {
    const a = -10 + treadWidth * i, b = a + treadWidth;
    const h = deck((a + b) / 2), low = Math.min(deck(a), deck(b)) - .25;
    g.box('stone', 0x726f63,(a+b)/2,(h+low-.045)/2,0,b-a-.003,h-low-.045,4.39,.66,.82);
    const shift=i%2 ? .61 : .17;
    const ends=[-2.21,-1.64,-1.32+shift+stoneRand()*.13,shift-.13,1+shift*.8,1.64,2.21];
    for(let j=1;j<ends.length;j++){
      const p=ends[j-1]+.005, q=ends[j]-.005;
      const tint=slate[Math.floor(stoneRand()*slate.length)];
      const y=h-.008*stoneRand();
      const corners=(d,top)=>[[a+d,top,p+d],[a+d,top,q-d],[b-d,top,q-d],[b-d,top,p+d]];
      const face=corners(.013,y), foot=corners(.002,y-.027);
      g.face('stone',tint,face,face.flatMap(([x,,z])=>[x*.63,z*.63]));
      for(let k=0;k<4;k++) {
        const next=(k+1)%4;
        g.quad('stone',tint,foot[k],foot[next],face[next],face[k],.4,.063,[.53,.53,.94,.94]);
      }
      const front=i<count/2?a+.002:b-.002;
      g.quad('stone',tint,[front,low,p],[front,low,q],[front,y-.026,q],[front,y-.026,p],
        (q-p)*.6,.12,[.56,.56,.76,.76]);
    }
  }
  const arch = (t, r = 0) => [(radius + r) * Math.sin(t), -.08 + (rise + r) * Math.cos(t)];
  const sections = 35;
  const joint = .0021;
  const shell = [-10, -8, -6.5];
  for (let i = 0; i <= sections; ++i) shell.push(arch(PI * (i / sections - .5))[0]);
  shell.push(6.5, 8, 10);
  for (let i = 1; i < shell.length; ++i) {
    const a = shell[i - 1], b = shell[i];
    const la = inside(a), lb = inside(b);
    g.face('brick', 0x79756b, [[a, la, edge], [b, lb, edge], [b, lb, -edge], [a, la, -edge]], [a / 2, 0, b / 2, 0, b / 2, 2, a / 2, 2]);
    for (const s of signs) {
      const z = s * edge, ha = deck(a) - .11, hb = deck(b) - .11;
      g.face('brick', 0xb0ac9a, [[a, la, z], [b, lb, z], [b, hb, z], [a, ha, z]], [a / 2, la / 2, b / 2, lb / 2, b / 2, hb / 2, a / 2, ha / 2], [.52, .52, .88, .88]);
    }
  }
  for (const s of signs) {
    bridgeCarving(g, 0, 3.762, s * (edge + .103), s);
    for (let i = 0; i < sections; ++i) {
      const a = PI * (i / sections - .5), b = a + PI / sections;
      const key = i === Math.floor(sections / 2), r = key ? .57 : .428;
      const point = (t, off, depth) => [...arch(t, off), s * (edge + depth)];
      const l = point(a + joint, -.02, .103), rr = point(b - joint, -.02, .103);
      const tl = point(a + joint, r, .103), tr = point(b - joint, r, .103);
      g.quad('stone', [0xaaa99b, 0x9f9c8f, 0xb3ac98][i % 3], l, rr, tr, tl, .54, .54, [.71, .71, .98, .98]);
      g.quad('stone', ashlar, l, rr, point(b, -.02, -.02), point(a, -.02, -.02));
      g.quad('stone', granite, tl, tr, point(b, r, -.02), point(a, r, -.02));
      g.beam('stone', ashlar, point(a, .49, .055), point(b, .49, .055), .085, .119, 1, false);
      g.beam('stone', 0xc1baa6, point(a, .045, .128), point(b, .045, .128), .056, .045, 1, false);
    }
    const railZ = s * 2.194;
    for (let i = -5; i <= 5; ++i) {
      const x = i * 1.895;
      stonePost(g, x, deck(x) - .035, railZ, .969, .284, i % 2 === 0);
      if (i === 5) continue;
      const next = x + 1.895;
      for (const [dy, height, width, color] of [[-.06, .21, .405, ashlar], [.19, .19, .26, granite], [.76, .139, .183, granite]]) {
        g.beam('stone', color, [x, deck(x) + dy, railZ], [next, deck(next) + dy, railZ], height, width);
      }
      for (const off of [.33, .67]) {
        const cx = x + 1.895 * off;
        const base=(1-off)*deck(x)+off*deck(next)+.238;
        g.lathe('stone',ashlar,cx,base,railZ,[[0,.097],[.063,.091],[.084,.061],
          [.146,.068],[.253,.049],[.337,.06],[.368,.056],[.401,.082],[.5,.091]],8);
      }
      for(const dir of signs){
        const z=railZ+dir*.102;
        g.beam('stone',0xb4b09c,[x,deck(x)+.81,z],[next,deck(next)+.81,z],.037,.039,1,false);
      }
      if (i === -1 || i === 0) {
        g.beam('stone', ashlar, [x + .14, deck(x + .14) + .447, railZ], [next - .14, deck(next - .14) + .447, railZ], .51, .16);
        const p = x + .9475;
        bridgeCarving(g, p, deck(p)+.42,railZ-s*.084,-s);
        bridgeCarving(g, p, deck(p) + .42, railZ + s * .081, s);
        for (const d of signs) {
          const edgePoint = t => {
            const px = p + d * (.195 + .49 * t);
            const y = deck(px) + .424 + d * .071 * Math.sin(PI * 2 * t);
            return [px, y, railZ + s * .082];
          };
          for (let j=0;j<8;j++) {
            const a=edgePoint(j/8), b=edgePoint((j+1)/8);
            g.beam('stone',granite,a,b,.047,.036,1,false);
            const inner=[0,0,-s*.169];
            g.beam('stone',0xafaa96,add(a,inner),add(b,inner),.047,.036,1,false);
          }
        }
      }
    }
  }
}

function bankRails(g) {
  g.frame(0, 1.2, 0);
  const rand = randomStream(3485);
  const rows = [
    [-1, [[-38, -24], [-21, -14], [-10, -3.45], [3.6, 8.04], [16.46, 24], [28.57, 37], [40, 52]]],
    [1, [[-38, -31], [-28.5, -18], [-15, -7.3], [3.4, 5.4], [12.45, 20], [23, 28.7], [32, 48]]],
  ];
  for (const [s, runs] of rows) {
    const x = s * 6.26;
    for (let i = 0; i < runs.length; ++i) {
      const [a, b] = runs[i];
      const n = Math.max(1, Math.round((b - a) / 2.73));
      for (let j = 0; j <= n; ++j) {
        const z = a + (b - a) * j / n;
        stonePost(g, x, -.034, z, .626, .22, false);
        g.contact(x, z, .75, .82);
        if (j === 0) continue;
        const span = (b - a) / n;
        const stone = i % 3 === 2;
        const mat = stone ? 'stone' : 'wood';
        const color = stone ? 0x7b7c72 : rand() < .41 ? 0x4b3927 : beamWood;
        const rail = (height, w, h, tint) => g.beam(mat, tint, [x, height, z - span], [x, height, z], w, h, 1, false);
        rail(.467, .116, .104, color);
        // A rounded coping, plus a thin moulding on the underside.
        const profile=[[-.065,.504],[-.068,.521],[-.054,.535],[-.032,.542],
          [.032,.542],[.054,.535],[.068,.521],[.065,.504]];
        const at=(part,s)=>[x+part[0],part[1],z-s];
        for(let k=1;k<profile.length;k++){
          const p=profile[k-1],q=profile[k];
          g.quad(mat,stone?0x999689:teak,at(p,.09),at(q,.09),at(q,span-.09),at(p,span-.09),
            .055,span*.64,k===1||k===7?.68:1);
        }
        rail(.421,.128,.022,stone?ashlar:ink);
        if (i % 2) rail(.226, .093, .077, color);
        if (!stone) {
          for (const end of [z - span + .142, z - .142]) {
            g.box('bronze', 0x66513d, x, .481, end, .148, .146, .067);
            for(const dir of signs){
              g.pole('bronze',0xae8b4e,[[x+dir*.071,.475,end],[x+dir*.085,.475,end]],[.019,.013],8);
            }
          }
        }
      }
    }
  }
}

// Recessed panels occupy the strip between the two inset paving joints.
// Sloping the faces gives the lozenges a narrow highlight in raking light.
function pavingInlay(g){
  g.frame(0,1.206,0);
  for(const sign of signs)for(const edge of [8.04,10.52]){
    const x=sign*edge;
    for(let z=-35;z<=52;z++){
      if(Math.abs(z+.5)<2.3)continue;
      const corner=(dx,dz,h)=>[x+dx,h,z+dz];
      const back=0x34332c;
      g.quad('brick',back,corner(-.105,.993,.004),corner(.105,.993,.004),
        corner(.105,.007,.004),corner(-.105,.007,.004),.17,.65);
      for(const s of signs){
        const a=corner(s*.111,.009,.006),b=corner(s*.111,.991,.006);
        g.beam('stone',0x6b6757,a,b,.017,.014,1,false);
      }
      for(let j=0;j<4;j++){
        const mid=.125+j*.25;
        const ring=(k,rise)=>corner(Math.sin(k*PI/2)*(.101-rise),
          mid+Math.cos(k*PI/2)*(.121-rise),.006+rise*.52);
        for(let k=0;k<4;k++){
          const tint=(j+k)%2===0?0x8f8062:0x676252;
          g.quad('stone',tint,ring(k,0),ring(k+1,0),ring(k+1,.02),ring(k,.02),.095,.03);
        }
      }
    }
  }
}

export function buildTown(scene, art, dark) {
  const g = new Architecture([], false, art?.scans);
  g.planters = [];
  // River frontage and the smaller houses tucked among the trees behind it.
  // Each lot gives the street position, span, depth, storeys, finish, setback and ridge form.
  const lots = [
    [-1, false, [
      [-35.3, 9.2, 7.9, 2, 4, .45, 'cross'], [-25.84, 7.58, 7.6, 1, 5, 1.56, 'steps'],
      [-15.5, 10.62, 8.85, 2, 6, .42], [-6.65, 5.87, 6.1, 1, 3, .1, 'cross'],
      [6.64, 5.91, 7.3, 1, 1, .36, 'gable'],
      [27.2, 9.9, 8.1, 2, 0, 0], [38.65, 10.65, 8.67, 3, 3, .88],
      [49.56, 8.1, 7.52, 1, 5, .33, 'cross'],
    ]],
    [1, false, [
      [-35.3, 8.5, 7.1, 2, 2, 1.35, 'gable'], [-24.4, 10.3, 8.6, 2, 3, .21],
      [-14.71, 7.09, 6.74, 1, 7, 1.75, 'cross'], [-7.03, 6.15, 7.72, 2, 4, .76, 'gable'],
      [6.56, 7.66, 8, 2, 1, .23, 'garden'], [17.67, 13.21, 8.5, 2, 6, .09, 'inn'],
      [29.73, 8.14, 7.52, 2, 1, 1.21, 'cross'], [39.36, 9.56, 8.31, 1, 4, .1],
      [49.5, 8.55, 7.9, 2, 0, 1.34, 'gable'],
    ]],
    [-1, true, [
      [-36.4, 8.6, 6.6, 1, 2, 1.18, 'cross'], [-26.3, 9.4, 7.36, 3, 6, .21],
      [-17.86, 5.84, 5.78, 2, 5, 1.8, 'gable'], [-7.65, 11.3, 7.11, 2, 3, .22],
      [2.36, 7.24, 6.4, 1, 0, .88], [13.7, 9.28, 7.39, 3, 8, .35, 'cross'],
      [24.1, 9.64, 6.14, 1, 6, 1.23], [36.3, 11.1, 7.41, 2, 3, .12, 'gable'],
      [48.22, 8.44, 6.1, 2, 2, .87],
    ]],
    [1, true, [
      [-35.32, 9.3, 7.1, 2, 3, .54], [-26.46, 6.76, 6.3, 1, 2, 1.34, 'cross'],
      [-14.44, 10.8, 7.15, 3, 0, .32], [-4.26, 7.4, 5.6, 1, 7, 1.96, 'cross'],
      [6.7, 9.82, 6.55, 2, 4, .41], [16.1, 7.15, 6.3, 2, 3, 1.4, 'gable'],
      [28.8, 10.69, 7.19, 3, 6, .22], [40.2, 8.8, 6.19, 1, 8, 1.48, 'cross'],
      [49.32, 7.17, 7.31, 2, 3, .57],
    ]],
  ];
  for (const [side, distant, row] of lots) {
    for (const [center, width, depth, levels, variant, setback, form] of row) {
      residence(g, side, center, width, depth, levels, variant, setback, form, distant);
    }
    g.endSite();
  }
  teaHouse(g);
  streetGate(g);
  canalBridge(g);
  bankRails(g);
  pavingInlay(g);
  for (const [x, z] of [[-6.37, 21.5], [6.36, 13.5], [-6.37, -17.5]]) {
    g.frame(x, 1.206, z, 0, .46);
    votiveStoneLamp(g, 0, 0);
  }
  g.endSite();
  market(g);
  if(art && dark)finishWaterside(g.materials, g.lampSites, art.noise, dark);
  return {...g.finish(scene, '烟柳水市'), planters: g.planters};
}

// The summit paving sits flush with the playable ledge. The broken perimeter
// and the two open approaches let the native rock show through at the edges.
function terracePaving(g) {
  const rand = randomStream(2252);
  const palette = [0xa4a092, 0xa8a494, 0x93938b, 0xb4ad9a, 0xa29e8d, 0x96958c, 0xa9a898];
  const rowDepth = .972;
  for (let row = 0; row < 22; ++row) {
    const z0 = -9.58 + row * rowDepth, z1 = z0 + rowDepth;
    const taper = Math.max(0, -z0 - 5.35) * .89 + Math.max(0, z0 - 9.23) * 1.99;
    const left = -12.77 + taper + rand() * .53;
    const right = 12.81 - taper - rand() * .54;
    const n = Math.round((right - left) / 1.74);
    let x0 = left;
    for (let i = 0; i < n; ++i) {
      const x1 = i === n - 1 ? right : left + (right - left) * (i + 1) / n + (rand() - .5) * .56 + (row % 2 ? .27 : -.27);
      const tint = palette[Math.floor(rand() * palette.length)];
      const w = x1 - x0, h = .0305 + rand() * .0055;
      const corners = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
      const top = corners.map(([u, v]) => [
        u + (u === x0 ? 1 : -1) * (.008 + rand() * .015), h,
        v + (v === z0 ? 1 : -1) * (.008 + rand() * .015),
      ]);
      const edge = corners.map(([u, v]) => [u, .011, v]);
      const shade = 1 - .17 * Math.max(0, Math.abs(x0) - 11.2) - .12 * Math.max(0, -z0 - 8.1);
      g.quad('stone', tint, ...top, w * .71, .65, [shade * .92, shade, shade * .95, shade]);
      for (let j = 0; j < 4; ++j) {
        const k = (j + 1) % 4;
        g.quad('stone', tint, edge[j], edge[k], top[k], top[j], .81, .056, [.26, .28, .93, .93]);
      }
      x0 = x1;
    }
  }
}

function lotusSeal(g) {
  // A carved stone roundel in the forecourt. Its eight outer petals are
  // offset from the inner row to keep the centre legible from the air.
  const image = pattern('cloud-lotus', 768, (ctx, size, random) => {
    const center = size / 2;
    ctx.fillStyle = '#9c9988';
    ctx.fillRect(0, 0, size, size);
    ctx.translate(center, center);
    const engraved = (color, weight, fill) => {
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.lineWidth = weight;
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    const ring = (r, weight, color) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, PI * 2);
      engraved(color, weight);
    };
    for (const [r, weight, color] of [
      [376, 14, '#54564b'], [367, 6, '#b9b39d'], [359, 4, '#64675e'],
      [316, 5, '#53564d'], [309, 6, '#b9b5a2'], [299, 3, '#605f51'],
    ]) ring(r, weight, color);
    ctx.lineJoin = 'round';
    for (let i = 0; i < 48; ++i) {
      ctx.rotate(PI / 24);
      ctx.beginPath();
      ctx.moveTo(-22, -329);
      ctx.lineTo(-22, -348);
      ctx.lineTo(8, -348);
      ctx.lineTo(8, -337);
      ctx.lineTo(-5, -337);
      ctx.lineTo(-5, -329);
      ctx.lineTo(22, -329);
      engraved('#64665a', 4);
    }
    function petals(length, width, count, tone) {
      const mid = length * .44;
      for (let i = 0; i < count; ++i) {
        ctx.rotate(PI * 2 / count);
        ctx.beginPath();
        ctx.moveTo(0, -length);
        ctx.bezierCurveTo(width * .42, -length + 50, width, -mid * 1.27, 0, -24);
        ctx.bezierCurveTo(-width, -mid * 1.27, -width * .42, -length + 50, 0, -length);
        engraved('#55584e', 6, tone);
        ctx.beginPath();
        ctx.moveTo(0, -length + 23);
        ctx.quadraticCurveTo(width * .57, -mid * 1.07, 0, -42);
        ctx.quadraticCurveTo(-width * .57, -mid * 1.07, 0, -length + 23);
        engraved('#777969', 4, '#999987');
        ctx.beginPath();
        ctx.moveTo(0, -length + 31);
        ctx.lineTo(0, -45);
        engraved('#beb79e', 4);
      }
    }
    petals(293, 129, 8, '#bab59e');
    ctx.rotate(PI / 8);
    petals(211, 91, 8, '#cbc4a7');
    ring(54, 12, '#686954');
    ring(44, 5, '#c9bc94');
    ring(16, 29, '#8c825e');
    for (let i = 0; i < 8; ++i) {
      ctx.rotate(PI / 4);
      ctx.fillStyle = '#726e57';
      ctx.beginPath();
      ctx.arc(0, -260, 9, 0, PI * 2);
      ctx.fill();
    }
    grain(ctx, size, random, [45, 27, 31, 32, 24, 27, 21]);
  });
  g.materials.lotus = new THREE.MeshStandardMaterial({
    map: image, bumpMap: image, bumpScale: .092, roughness: .8,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const centerZ = 7.18, radius = 2.73;
  const point = a => [radius * Math.sin(a), .04, centerZ + radius * Math.cos(a)];
  const uv = a => [.5 + .5 * Math.sin(a), .5 + .5 * Math.cos(a)];
  for (let j = 0; j < 80; ++j) {
    const a = j * PI / 40, b = (j + 1) * PI / 40;
    g.face('lotus', 0xffffff, [[0, .04, centerZ], point(a), point(b)], [.5, .5, ...uv(a), ...uv(b)]);
  }
}

function terraceRail(g, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const n = Math.round(Math.hypot(dx, dz) / 2.16);
  const centerX = (x0 + x1) / 2, centerZ = (z0 + z1) / 2;
  for (let i = 0; i <= n; ++i) {
    const x = x0 + dx * i / n, z = z0 + dz * i / n;
    stonePost(g, x, .028, z, .82, .262, i === 0 || i === n);
    g.contact(x, z, 1.13, 1.13, .044);
    if (i === 0) continue;
    const cx = x - dx * .5 / n, cz = z - dz * .5 / n;
    for (const [height, w, d, tint] of [[.157, .215, .213, ashlar], [.67, .13, .152, granite], [.748, .042, .175, 0xb6b1a0]]) {
      g.box('stone', tint, cx, height, cz, dx ? Math.abs(dx / n) : d, w, dz ? Math.abs(dz / n) : d, .66, 1);
    }
    for (const s of signs) {
      const px = cx + s * dx / n * .159, pz = cz + s * dz / n * .159;
      g.box('stone', ashlar, px, .436, pz, .108, .36, .108);
      g.box('stone', granite, px, .535, pz, .14, .078, .14);
    }
  }
  g.block(centerX, 0, centerZ, Math.abs(dx) + .36, 1.16, Math.abs(dz) + .36);
}

function votiveStoneLamp(g, x, z) {
  g.lampSites?.push([...g.point([x, 1.29, z]), .78 * g.size]);
  const stone = (base, profile, tint = ashlar) => g.lathe('stone', tint, x, base, z, profile, 8);
  g.contact(x, z, 1.87, 1.87, .045);
  stone(.025, [[0, .474], [.117, .469], [.175, .337], [.235, .35], [.326, .192]]);
  stone(.33, [[0, .212], [.065, .211], [.12, .146], [.49, .138], [.525, .191], [.573, .19]], granite);
  stone(.887, [[0, .19], [.085, .358], [.145, .413], [.206, .411], [.244, .293]]);
  g.lathe('silk', 0xfaddac, x, 1.121, z, [[0, .231], [.349, .231]], 8);
  for (let i = 0; i < 8; ++i) {
    const a = PI * i / 4;
    g.box('stone', 0x726f5f, x + .258 * Math.sin(a), 1.297, z + .258 * Math.cos(a), .068, .383, .068);
  }
  stone(1.453, [[0, .318], [.071, .362], [.119, .534], [.183, .538], [.234, .347], [.364, .147]], 0x777868);
  stone(1.797, [[0, .161], [.074, .157], [.112, .086], [.194, .125], [.332, .021]], granite);
  g.block(x, 0, z, .874, 2.13, .874);
}

function templeCourt(g) {
  terracePaving(g);
  lotusSeal(g);
  terraceRail(g, -10.65, 9.61, -6.34, 9.61);
  terraceRail(g, 6.34, 9.61, 10.65, 9.61);
  terraceRail(g, -11.47, .94, -11.47, 7.48);
  terraceRail(g, 11.47, -5.27, 11.47, 1.21);
  for (const s of signs) votiveStoneLamp(g, s * 6.19, 5.85);
}

function bellBronze() {
  return pattern('temple-bronze', 512, (ctx, n, random) => {
    const finish = ctx.createLinearGradient(0, 0, 0, n);
    for (const [position, tint] of [[0, '#858e7d'], [.23, '#c3c3ac'], [.6, '#ded5ba'],
      [.83, '#adb7a6'], [1, '#dbcca0']]) finish.addColorStop(position, tint);
    ctx.fillStyle = finish;
    ctx.fillRect(0, 0, n, n);
    for (let i = 0; i < 92; i++) {
      const x = random() * n, y = random() * n, radius = 3 + random() * 34;
      const patina = ctx.createRadialGradient(x, y, 0, x, y, radius);
      patina.addColorStop(0, '#51918399');
      patina.addColorStop(1, '#62867300');
      ctx.fillStyle = patina;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    // The ten lotus cartouches fall between the cast ribs. The lower band
    // repeats twice as often to follow the wider circumference of the lip.
    const cut = () => {
      ctx.lineWidth = 3.6;
      ctx.strokeStyle = '#444e40';
      ctx.stroke();
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = '#ffe2a7';
      ctx.stroke();
    };
    ctx.lineJoin = 'round';
    for (let i = 0; i <= 10; i++) {
      const x = i * n / 10;
      ctx.beginPath();
      ctx.moveTo(x, 244);
      ctx.bezierCurveTo(x + 13, 294, x + 12, 322, x, 361);
      ctx.bezierCurveTo(x - 12, 322, x - 13, 294, x, 244);
      cut();
      for (const side of signs) {
        ctx.beginPath();
        ctx.moveTo(x, 361);
        ctx.quadraticCurveTo(x + 20 * side, 336, x + 20 * side, 275);
        ctx.lineTo(x + 10 * side, 295);
        cut();
      }
      ctx.beginPath();
      ctx.ellipse(x, 306, 3.5, 14, 0, 0, 2 * PI);
      cut();
    }
    for (let i = 0; i < 20; i++) {
      const x = (i + .5) * n / 20;
      ctx.beginPath();
      ctx.moveTo(x - n / 40, 433);
      ctx.lineTo(x, 411);
      ctx.lineTo(x + n / 40, 433);
      ctx.lineTo(x, 451);
      ctx.closePath();
      cut();
    }
    grain(ctx, n, random, [21, 22, 18, 22, 19, 18]);
  });
}

export function strikerMaterials(){
  return {
    wood:new THREE.MeshStandardMaterial({map:surface('wood'),color:0x744832,roughness:.84}),
    bronze:new THREE.MeshStandardMaterial({map:surface('stone'),color:0xb19157,metalness:.38,roughness:.62}),
    rope:new THREE.MeshStandardMaterial({map:surface('wood'),color:0x645339,roughness:.97})
  }
}

export function buildTemple(scene, x, y, z, scans) {
  const g = new Architecture(null, false, scans);
  g.frame(x, y, z);
  g.materials.bronze.map = bellBronze();
  g.materials.bronze.roughness = .61;
  g.materials.wood.color.setHex(0xc6d4da);
  templeCourt(g);
  for (const s of signs) {
    for (const px of [-5.55, -3.64, 3.64, 5.55]) {
      const pz = s * 3.29;
      g.lathe('stone', ashlar, px, 0, pz, [[0, .53], [.21, .53], [.28, .39], [.53, .39], [.61, .453], [.71, .352]], 12);
      g.lathe('wood', 0x504133, px, .67, pz, [[0, .331], [5.66, .284]], 14);
      for (const h of [.78, 5.48]) g.lathe('bronze', 0x8a6940, px, h, pz, [[0, .34], [.11, .34]], 14);
      bracket(g, px, 5.9, pz, s, 1.41);
      g.contact(px, pz, 2.13, 2.13, .044);
      g.block(px, 0, pz, .8, 6.3, .8);
    }
    for (const h of [5.29, 5.91, 6.4]) g.box('wood', beamWood, 0, h, s * 3.29, 12.9, .34, .51);
    g.box('wood', ink, 0, 5.61, s * 3.29, 11.5, .53, .31);
    for (const h of [5.39, 5.86]) g.box('bronze', 0xa38355, 0, h, s * 3.554, 11.7, .038, .036);
    for (const px of signs) {
      const cx = px * 4.59, cz = s * 3.29;
      g.box('wood', beamWood, cx, 2.78, cz, 1.84, 4.83, .26, .6, .96);
      g.box('stone', ashlar, cx, .235, cz, 1.85, .47, .51);
      g.block(cx, 0, cz, 1.82, 5.48, .55);
      for (const h of [.63, 1.75, 4.73]) g.box('wood', ink, cx, h, cz, 1.84, .14, .42);
      for (let i = -2; i <= 2; ++i) g.box('wood', ink, cx + i * .25, 3.25, cz, .062, 2.95, .36);
      g.box('wood', ink, cx, 1.17, cz, 1.23, .86, .35);
      g.box('wood', 0x594737, cx, 1.17, cz, 1.06, .69, .386);
      const center = [cx, 1.17, cz + s * .24];
      const petal = i => {
        const r = i % 2 ? .105 : .261;
        return [cx + r * Math.cos(i * PI / 8), 1.17 + r * Math.sin(i * PI / 8), cz + s * .2];
      };
      for (let i = 0; i < 16; i++) {
        g.face('bronze', 0xaa8b54, [center, petal(i), petal(i + 1)], [.5, .5, 1, 0, 0, 0], [1, .67, .88]);
      }
      const cloud = [[3.64, 4.01], [3.22, 4.32], [3.12, 4.65], [2.79, 4.79], [2.45, 4.78], [2.21, 5.04], [1.86, 5.18]];
      for (let j = 1; j < cloud.length; ++j) {
        const a = cloud[j - 1], b = cloud[j];
        const p = [px * a[0], a[1], cz], q = [px * b[0], b[1], cz];
        g.beam('wood', beamWood, p, q, .25, .48, 1, true);
        g.quad('wood', 0x513624, p, q, [q[0], 5.32, cz], [p[0], 5.32, cz]);
        g.beam('bronze', 0x997246, add(p, [0, 0, s * .252]), add(q, [0, 0, s * .252]), .028, .023);
      }
      lantern(g, cx, 5.35, s * 3.83, 1.55);
      g.lathe('bronze', 0x977741, px * 6.84, 6.43, s * 4.5, [[0, .131], [.18, .087], [.22, .041], [.26, .016], [1.12, .014]], 10);
      g.box('bronze', 0xc79c59, px * 6.84, 6.28, s * 4.5, .061, .31, .026);
    }
    for (let i = -2; i <= 2; ++i) bracket(g, 1.19 * i, 6.05, s * 3.27, s, 1);
    g.box('wood', beamWood, s * 5.53, 5.86, 0, .54, .62, 7.1);
    g.box('wood', ink, s * 5.53, 5.37, 0, .41, .21, 7.1);
  }
  g.box('wood', ink, 0, 6.44, 0, 12, .45, 7.5);
  g.box('wood', 0x392b23, 0, 7.95, 0, 8.94, 2.54, 5.91);
  for (const s of signs) {
    for (const y of [7.45, 8.51, 8.73]) {
      g.box('wood', beamWood, 0, y, s * 3.03, 9.32, .16, .29);
      g.box('wood', beamWood, s * 4.49, y, 0, .28, .16, 6.29);
    }
    for (let i = -3; i <= 3; ++i) {
      const a = i * 1.245, zz = s * 2.971;
      const light = [0x4d493e, 0x89785f, 0xa58e6b, 0xddbd8b][3 - Math.abs(i)];
      g.quad('carving', light, [a - .48, 7.56, zz], [a + .48, 7.56, zz], [a + .48, 8.4, zz], [a - .48, 8.4, zz], 1, 1, [1, .87, .51, .54]);
      g.box('wood', beamWood, a + .615, 7.92, zz, .147, 1.53, .28);
      bracket(g, a, 8.54, zz, s, .74);
    }
    for (let j = -2; j <= 2; ++j) {
      const zz = 1.18 * j, a = 4.49 * s;
      g.quad('carving', 0xa89471, [a, 7.56, zz - .47], [a, 7.56, zz + .47], [a, 8.4, zz + .47], [a, 8.4, zz - .47]);
    }
  }
  roof(g, {y: 6.7, z: 0, w: 14.45, d: 9.7, rise: 1.92, wing: 1.17, hip: 1.2, hall: true, color: 0x52595b});
  roof(g, {y: 8.78, z: 0, w: 12.35, d: 8.3, rise: 2.55, wing: 1.34, hip: 1.1, hall: true, color: 0x52595b});
  g.lathe('bronze', 0x816944, 0, 11.53, 0, [[0,.355],[.15,.297],[.21,.317],[.28,.167],
    [.39,.168],[.52,.278],[.638,.225],[.716,.103],[.83,.161],[.93,.081],[1.49,.018]], 20);
  g.box('wood', ink, 0, 5.79, 0, .62, .81, 7.3);
  g.lathe('bronze', 0x645f4a, 0, 1.09, 0, [[0, 1.66], [.16, 1.65], [.45, 1.5], [2.25, 1.23], [2.87, 1.08], [3.21, .86], [3.41, .56], [3.51, .24]], 40, false);
  g.lathe('bronze', ink, 0, 1.08, 0, [[0, 1.55], [2.75, .89]], 36, false);
  g.lathe('bronze', 0x53432c, 0, 1.082, 0, [[0, 1.55], [.012, 1.66]], 40, false);
  g.lathe('bronze', 0x574831, 0, 1.39, 0, [[0, .086], [.16, .177], [.32, .06], [2.52, .064]], 10);
  for (const [h, r] of [[.08, 1.67], [.33, 1.585], [.74, 1.477], [1.96, 1.3], [2.14, 1.28], [2.83, 1.108]]) {
    g.lathe('bronze', 0x887445, 0, 1.09 + h, 0, [[0, r], [.03, r + .04], [.084, r]], 40, false);
  }
  for (let i = 0; i < 20; ++i) {
    const a = 2 * PI * i / 20;
    const point = (r, h) => [r * Math.cos(a), h, r * Math.sin(a)];
    if (i % 2 === 0) g.beam('bronze', 0x8a7044, point(1.448, 1.87), point(1.284, 3.07), .055, .052);
    for (const [h, r] of [[3.51, 1.192], [3.74, 1.133]]) {
      g.beam('bronze', 0x9d804a, point(r, h), point(r + .088, h), .105, .105, .68);
    }
  }
  for (let i = 0; i < 14; ++i) {
    const arc = j => [.38 * Math.cos(PI * j / 14), 4.51 + .63 * Math.sin(PI * j / 14), 0];
    g.beam('bronze', 0x786039, arc(i), arc(i + 1), .148, .226);
  }
  g.box('bronze', 0x625232, 0, 5.32, 0, .175, .8, .19);
  g.contact(0, 0, 4.85, 4.85, .044);
  g.block(0, .94, 0, 3.04, 3.6, 3.04);
  g.block(0, 1.15, 2.88, .39, .54, 2.08);
  g.block(0, 5.12, 0, 13.95, 7.65, 9.44);
  return g.finish(scene, '云门钟阁');
}

// Street furnishings share the same timber, stone and lamp batches as the houses.
function bench(g, x, z, w, d, h) {
  const boards = Math.max(2, Math.round(d / .19));
  for (let i = 0; i < boards; ++i) {
    const center = z + ((i + .5) / boards - .5) * d;
    g.beam('wood', i % 2 ? 0x684c37 : teak, [x - w / 2, h - .039, center], [x + w / 2, h - .039, center], .078, d / boards - .008);
  }
  for (const side of signs) {
    const lx = x + side * (w / 2 - .12);
    g.box('wood', beamWood, lx, h * .36, z, .073, .074, d - .09);
    for (const end of signs) {
      const lz = z + end * (d / 2 - .079);
      g.box('wood', beamWood, lx, (h - .08) / 2, lz, .078, h - .08, .082, .46, 1);
    }
    g.box('wood', beamWood, x, h - .14, z + side * (d / 2 - .08), w - .21, .119, .048);
    const front=z+side*(d/2-.08);
    g.box('wood',0x986943,x,h-.094,front,w-.1,.034,.079);
    for(const end of signs) {
      const px=x+end*(w/2-.12);
      const cut=Math.min(w*.18,.203);
      g.beam('wood',teak,[px,h-.31,front],[px-end*cut,h-.151,front],.052,.064,1.53);
      g.box('wood',ink,px,.067,front,.105,.087,.11);
    }
  }
  g.contact(x, z, w * 1.4, d * 1.89);
}

function vat(g, x, z, radius, h, contents = false) {
  const r = radius;
  const n=22;
  const grain=[0x86603d,0x976c44,0x886449,0x946545,0x80583e];
  const point=(a,v,d)=>[x+Math.sin(a)*d*r,h*v,z+Math.cos(a)*d*r];
  const hoops=[[.15,.904],[.81,1.014]];
  for(let i=0;i<n;i++){
    const t=2*PI*i/n, left=t+.006, right=t+2*PI/n-.006;
    const tip=1+.012*Math.sin(5*i+z);
    const profile=[[0,.812],[.41,.962],[tip-.021,1],[tip,.978],[tip,.896],[tip-.035,.879],[.698,.856]];
    for(let j=1;j<profile.length;j++){
      const p=profile[j-1],q=profile[j];
      g.quad('wood',grain[i%grain.length],point(left,...p),point(right,...p),point(right,...q),point(left,...q),
        .093,Math.abs(p[0]-q[0]),j===6?.44:1);
    }
    if(i%3===0)for(const [v,d] of hoops){
      const a=t+PI/n;
      g.pole('bronze',0xa48b62,[point(a,v+.031,d),point(a,v+.031,d+.037)],[.012,.006],7);
    }
  }
  for(const [v,d] of hoops) {
    g.lathe('bronze',0x55493a,x,h*v,z,[[0,d*r-.007],[.004,d*r],[h*.065,d*r+.003],[h*.072,d*r-.005]],n,false);
  }
  g.lathe('wood',0x37291d,x,0,z,[[0,.80*r],[.42*h,.949*r],[h*.748,.929*r]],n);
  if(!contents)for(const s of signs){
    const path=Array.from({length:13},(_,i)=>{
      const a=i*PI/12;
      return [x+s*r*(.98+.167*Math.sin(a)),h*.79-.115*Math.sin(a),z+.086*Math.cos(a)];
    });
    g.pole('wood',0xb18e63,path,.016,7);
  }
  if (contents) g.planters.push([...g.point([x, h * .75, z]), r * g.size]);
  g.contact(x, z, r * 3.3, r * 3.3);
}

// Keep the smooth wheel-thrown profiles and curved handles in one batch.
function glazed(g, x, y, z, color, shape) {
  if (!g.materials.glaze) {
    g.materials.glaze = new THREE.MeshStandardMaterial({
      roughness: .27, vertexColors: true, side: THREE.DoubleSide,
    });
    // Broad cool reflections of the open sky survive under a shaded awning.
    g.materials.glaze.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 reflected = reflect(-normalize(vViewPosition), normal);
        float sky = smoothstep(-.24, .65, inverseTransformDirection(reflected,viewMatrix).y);
        float edge = pow(1. - saturate(dot(normal,normalize(vViewPosition))), 3.);
        outgoingLight += reflectedLight.indirectDiffuse * (.24 + .33 * sky);
        outgoingLight += vec3(.69,.85,.92) * (.018 + .16 * edge) * sky * length(irradiance);
        #include <opaque_fragment>
      `);
    };
  }
  if (!g.parts.has('glaze')) g.parts.set('glaze', {pos: [], normals: [], colors: [], uv: [], index: []});
  const geo = Array.isArray(shape)
    ? new THREE.LatheGeometry(shape.map(([h, r]) => new THREE.Vector2(r, h)), 28)
    : shape;
  geo.rotateY(Math.atan2(g.sin, g.cos));
  geo.translate(...g.point([x, y, z]));
  const batch = g.parts.get('glaze');
  const start = batch.pos.length / 3;
  const tint = rgb(color);
  batch.pos.push(...geo.attributes.position.array);
  batch.normals.push(...geo.attributes.normal.array);
  batch.uv.push(...geo.attributes.uv.array);
  for (let i = 0; i < geo.attributes.position.count; ++i) batch.colors.push(tint.r, tint.g, tint.b);
  for (const i of geo.index.array) batch.index.push(start + i);
  geo.dispose();
}

function teapot(g, x, y, z, color) {
  glazed(g, x, y, z, color, [[0, .071], [.018, .071], [.037, .107], [.066, .132], [.106, .14],
    [.137, .129], [.166, .105], [.179, .087], [.19, .088], [.192, .077]]);
  glazed(g, x, y, z, color, [[.193, .09], [.205, .075], [.216, .035], [.217, .013],
    [.228, .012], [.238, .019], [.249, .013], [.253, 0]]);
  glazed(g, x, y, z, 0xbd9457, [[.186, .089], [.192, .09], [.195, .09]]);
  const curve = (path, radius) => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(path.map(([dx, dy]) => new THREE.Vector3(dx, dy, 0))), 18, radius, 10);
  glazed(g, x, y, z, color, curve([[.093, .158], [.168, .179], [.21, .137], [.19, .085], [.114, .059]], .013));
  glazed(g, x, y, z, color, curve([[-.107, .088], [-.164, .111], [-.201, .173], [-.237, .198]], .021));
}

function jug(g, x, y, z, r, color) {
  const rings = [[0, .59], [.08, .61], [.17, .72], [.48, .86], [.92, .977], [1.22, 1],
    [1.42, .952], [1.56, .858], [1.72, .62], [1.82, .448], [1.89, .416],
    [2.04, .43], [2.08, .51], [2.17, .516], [2.21, .485], [2.2, .34], [1.97, .28]];
  glazed(g, x, y, z, color, rings.map(([h, a]) => [h * r, a * r]));
  const line = color === 0x88533c || color === 0x445d58 ? 0xc49863 : 0x35524e;
  const trim = profile => glazed(g,x,y,z,line,profile.map(([h, a]) => [h*r, a*r]));
  trim([[2.08,.521],[2.14,.528],[2.169,.525]]);
  if (r >= .15) {
    trim([[.45,.86],[.485,.875]]);
    trim([[1.39,.977],[1.423,.966]]);
    // Slip-painted lotus leaves tucked beneath the shoulder of each jar.
    const petal = (angle, height) => {
      const radius = r*(height < .92 ? .989 + (height-.92)*.266 : .989 + (height-.92)*.077);
      return [x+Math.sin(angle)*radius,y+height*r,z+Math.cos(angle)*radius];
    };
    for(let i=0; i<14; ++i) {
      const a=i*PI/7;
      const top=i%2 ? .95 : 1.23;
      for(const sign of signs) {
        const side=(t,width)=>petal(a+sign*width,.48+(top-.48)*t);
        const outside=[side(0,0),side(.28,.116),side(.56,.137),side(.8,.081),side(1,0)];
        const inside=[side(.04,0),side(.28,.022),side(.56,.041),side(.8,0),side(1,0)];
        for(let j=0;j<3;j++)g.quad('glaze',line,inside[j],outside[j],outside[j+1],inside[j+1],1,1,.85);
        g.face('glaze',line,[inside[3],outside[3],outside[4]],[0,0,1,.5,0,1],.85);
      }
    }
  }
  g.lathe('solid', 0x181712, x, y + r * 1.88, z, [[0, .33 * r], [.03 * r, .33 * r]], 18);
  if (y < .02) g.contact(x, z, r * 3.3, r * 3.3);
}

function steamedBun(g, x, y, z, seed) {
  // Twist the pleats into the pinched crown and leave a small central dimple.
  const profile = [[0,.07,0],[.022,.086,0],[.057,.087,.003],[.09,.068,.006],
    [.106,.044,.008],[.123,.021,.004],[.112,.007,.001]];
  const rings = profile.map(([h,r,fold],k) => Array.from({length:50},(_,i)=>{
    const a=i*PI/25+seed+.115*k;
    const dent=[1,.255,-.2,-.29,.08][i%5];
    const radius=r*(1+.024*Math.cos(3*a-seed))-fold*dent;
    return [x+Math.sin(a)*radius,y+h-fold*dent,z+Math.cos(a)*radius];
  }));
  for(let k=1;k<rings.length;k++) {
    const lower=rings[k-1], upper=rings[k];
    for(let i=0;i<50;i++) {
      const j=(i+1)%50;
      const shade=n=>k<3 ? .89 : [.69,.91,1.01,1.04,.94][n%5];
      g.quad('solid',0xffebc9,lower[i],lower[j],upper[j],upper[i],1,1,
        [shade(i),shade(j),shade(j),shade(i)]);
    }
  }
  g.lathe('solid',0xb58152,x,y+.102,z,[[0,.011],[.009,.01]],10);
}

function steamer(g, x, y, z, levels) {
  const r = .31;
  for (let k = 0; k < levels; k++) {
    const base = y + k * .154;
    g.lathe('wood', k % 2 ? 0xb78c57 : 0xc5975d, x, base, z, [[0,r*.95],[.019,r],[.125,r],[.15,r*.99],[.154,r*.962],[.15,r*.92],[.09,r*.92]], 40, false);
    for (const h of [.018,.123]){
      g.lathe('wood', h<.1?0x805a37:0xa47b4b,x,base+h,z,[[0,r],[.004,r+.006],[.014,r+.006],[.019,r]],40,false);
    }
    for (let i = 0; i < 6; i++) {
      const a = PI / 3 * i + k * .18;
      const lash = (off, h) => [x + .313 * Math.cos(a + off), base + h, z + .313 * Math.sin(a + off)];
      for (const s of signs) {
        g.beam('wood',0x795732,lash(s*.055,.026),lash(-s*.055,.128),.011,.009,1,false);
        g.beam('wood',0xd6ac6a,lash(s*.088,.027),lash(s*.073,.135),.005,.008,1,false);
      }
    }
  }
  const top = y + levels * .154;
  g.lathe('wood', 0x9e7142, x, top - .096, z, [[0, r * .94], [.044, r * .94]], 40);
  for (let i = 0; i < 7; ++i) {
    // The bun next to the server moves between the bamboo tongs.
    if (levels === 1 && i === 5) continue;
    const a = i * PI / 3, rad = i === 6 ? 0 : .178;
    steamedBun(g,x+rad*Math.cos(a),top-.05,z+rad*Math.sin(a),i*1.78);
  }
  // The smaller basket is open so the server can reach the buns.
  if (levels === 1) return;
  // Rest the lid on the counter, below the vendor's line of sight.
  const center = [x - .29, y + r, z - .405];
  const p = a => add(center, [r * Math.cos(a), r * Math.sin(a), -r * Math.sin(a) * .14]);
  for (let i = 0; i < 40; ++i) {
    const a = p(i * PI / 20), b = p((i + 1) * PI / 20);
    g.beam('wood', 0xbb8b52, a, b, .032, .059, 1, false);
    g.face('wood', i % 2 ? 0xcfa46b : 0xdab278, [a, b, center], [0, 0, 1, 0, .5, 1]);
  }
  // Weave the lid on its tilted plane. Each strip goes over and under the
  // crossing strips, with the ends cut by the round bamboo rim.
  for(const axis of signs)for(let i=-9;i<=9;i++){
    const u=i*.031;
    const end=Math.sqrt(r*r-u*u);
    const weave=(t,d)=>{
      const dx=axis===1?t:u+d,dy=axis===1?u+d:t;
      const lift=.004*axis*Math.cos(PI*(t/.031+i));
      return add(center,[dx,dy,-.14*dy+.012+lift]);
    };
    let start=-end;
    for(let j=Math.floor(-end/.031)+1;start<end-1e-8;j++){
      const next=Math.min(j*.031,end);
      g.quad('wood',axis===1?0xc09658:0xdfb674,weave(start,-.012),weave(start,.012),
        weave(next,.012),weave(next,-.012),.042,.052);
      start=next;
    }
  }
  const handle = k=>add(center,[k*.114,0,.02+.075*(1-k*k)]);
  for(let i=-4; i<4; ++i)g.beam('wood',0x916134,handle(i/4),handle((i+1)/4),.024,.02,1,false);
}

function silkKnot(g,[x,y,z],tone) {
  g.lathe('linen',tone,x,y-.2,z,[[0,.032],[.024,.031],[.114,.011],[.14,.021],[.169,.011],[.21,.009]],7);
  g.lathe('bronze',0xd9ac68,x,y-.098,z,[[0,.019],[.015,.016]],7,false);
}

function awning(g, width, color) {
  const a = width / 2;
  const p = (t, q) => [t * a, 2.696 - .37 * q - .081 * Math.sin(q * PI) - .089 * (1 - t * t) + .022 * Math.sin(t * PI * 8), q * 1.88 - .94];
  g.block(0, 2.02, 0, width, .74, 1.92);
  for (const s of signs) {
    for (const end of signs) {
      const h = end === 1 ? 2.201 : 2.474;
      const x = s * (a - .14), z = end * .74;
      const top=p(x/a,(z+.94)/1.88)[1]-.049;
      g.box('wood', teak, x, top / 2, z, .066, top, .067, .58, 1);
      for (let j = 0; j < 3; ++j) g.box('wood', 0xb18d5a, x, h - .062 - j * .025, z, .08, .021, .081);
      g.beam('wood', beamWood, [x, h - .54, z], [x - s * .42, h - .061, z], .041);
    }
    g.box('wood', beamWood, 0, s === 1 ? 2.191 : 2.465, s * .74, width + .14, .072, .068);
    const rail=q=>add(p(s*(a-.14)/a,q),[0,-.055,0]);
    for(let j=0;j<4;j++)g.beam('wood',beamWood,rail(j/4),rail((j+1)/4),.055,.059);
  }
  const folds = t => .81 + .17 * Math.sin(8 * PI * t) + .07 * Math.cos(5 * PI * t);
  for (let i = 0; i < 80; ++i) {
    const t = i / 40 - 1, u = (i + 1) / 40 - 1;
    const f0 = folds(t), f1 = folds(u);
    for (let j = 0; j < 4; ++j) {
      const k = j / 4, l = (j + 1) / 4;
      g.quad('linen', color, p(t, k), p(u, k), p(u, l), p(t, l), .077, .98, [f0, f1, f1, f0]);
    }
    const left = p(t, 1), right = p(u, 1);
    const hem = (point, k) => add(point, [0, -.168 - .033 * Math.cos(PI * k * 8), .036+.021*Math.sin(PI*k*8)]);
    const l = hem(left, t), r = hem(right, u);
    const edge = color===0x748b8b ? 0x293e42 : 0x875034;
    g.quad('linen',color,left,right,r,l,.22,.41,[f0,f1,f1*.76,f0*.76]);
    g.quad('linen',edge,l,r,add(r,[0,.051,.003]),add(l,[0,.051,.003]),.22,.12);
    g.beam('linen',0xe4c582,add(l,[0,.035,.006]),add(r,[0,.035,.006]),.01,.011,1,false);
    if(i%20===0)silkKnot(g,l,edge);
    if(i===79)silkKnot(g,r,edge);
  }
  lantern(g, a - .74, 2.19, .74, .68);
  lampSpill(g, a - .74, .74, 1.28);
}

function counterCloth(g, x, top, color) {
  const side = (u, v) => [x + u * .27, top + .005 - v * (.37 + .028 * Math.sin(u * 4.82)),
    .433 + v * (.026 + .018 * Math.cos(u * 3 * PI))];
  g.quad('linen', color, [x - .27, top + .005, -.415], [x + .27, top + .005, -.415], side(1, 0), side(-1, 0));
  for (let i = 0; i < 12; ++i) {
    const l = i / 6 - 1, r = (i + 1) / 6 - 1;
    for (const [a,b,tint] of [[0,.69,color],[.69,.71,0xbbaf8e],[.71,.77,color],[.77,.84,0xbbaf8e],[.84,1,color]]) {
      g.quad('linen', tint, side(l, a), side(r, a), side(r, b), side(l, b), .1, b-a, [1, 1, .83, .83]);
    }
    for(const m of [l,(l+r)/2]) g.beam('linen',0xd5bc92,side(m,1),side(m,1.14),.01,.008,.64,false);
  }
}

function umbrella(g, x, z, r) {
  g.block(x, 2.31, z, 2 * r, .71, 2 * r);
  g.lathe('wood', beamWood, x, 0, z, [[0, .037], [2.89, .034]], 8);
  const p = (i, q) => {
    const a = i * PI / 16;
    return [x + r * q * Math.sin(a), 2.86 - .41 * q - .063 * q * q - .021 * (i % 2), z + r * q * Math.cos(a)];
  };
  for (let i = 0; i < 32; ++i) {
    const a = p(i, .04), c = p(i + 1, 1), d = p(i, 1);
    for(const [lo,hi,tint] of [[.04,.81,0xe8ce98],[.81,.83,0x99694b],
        [.83,.876,0xe4c587],[.876,.967,0xae6647],[.967,1,0xe8ce98]]) {
      g.quad('linen',tint,p(i,lo),p(i+1,lo),p(i+1,hi),p(i,hi),.65,2*(hi-lo),[.79,.72,1,.91]);
    }
    if(i%8===0)silkKnot(g,d,0xa94630);
    if (i % 2 === 0) {
      g.beam('wood', 0xac7950, a, d, .018, .016, 1, false);
      g.beam('wood', 0x80593c, [x, 2.14, z], p(i, .52), .013, .016, 1, false);
    }
    g.beam('wood', 0xac784c, d, c, .021, .024, 1, false);
  }
  g.lathe('wood', beamWood, x, 2.8, z, [[0, .091], [.094, .074], [.22, .032]], 9);
}

function vendor(g, {side, z, kind, front, offset}) {
  g.frame(side * front, 1.2, z, -side);
  const tea = kind === 'tea';
  const width = tea ? 1.78 : 2.47;
  const top = .884;
  bench(g, 0, 0, width, .84, top);
  counterCloth(g, tea ? .37 : -.6, top, tea ? 0x98734b : 0x455957);
  g.block(0, -.01, 0, width + .15, tea ? 1.36 : 2.44, 1.08);
  bench(g, offset, -1.055, .58, .31, .43);
  g.block(offset, 0, -.77, .59, 1.78, .85);
  g.contact(offset, -.74, 1.11, .94);
  if (tea) {
    umbrella(g, -.47, -.32, 1.59);
    teapot(g, .1, top, -.035, 0x88533c);
    for (const side of signs) {
      bench(g, side * 1.31, 0, .5, .52, .46);
      jug(g, side * .48, top, -.073, .119, 0x53756b);
      for (let j = 0; j < 2; ++j) {
        const px = side * (.32 + j * .34);
        glazed(g, px, top, .22, 0xc1d9c7, [[0, .041], [.014, .041], [.026, .056],
          [.059, .077], [.092, .087], [.111, .089]]);
        glazed(g, px, top, .22, 0xa88553, [[.111, .089], [.117, .09], [.119, .081]]);
        glazed(g, px, top, .22, 0xc1d9c7, [[.119, .081], [.08, .073]]);
        glazed(g, px, top, .22, 0x965223, [[.091, .077], [.09, .073], [.09, 0]]);
      }
    }
  } else {
    awning(g, 2.91, kind === 'food' ? 0xc3b08c : 0x748b8b);
    if (kind === 'food') {
      steamer(g, -.54, top, .046, 2);
      steamer(g, .226, top, .018, 1);
      jug(g, .9, top, -.139, .16, 0x624132);
      jug(g, .72, top, .21, .079, 0x7a9185);
    } else {
      jug(g, -.95, top, -.11, .18, 0x78998e);
      jug(g, -.63, top, .14, .205, 0x88533c);
      jug(g, -.34, top, -.14, .133, 0x3e5954);
      teapot(g, .02, top, .17, side > 0 ? 0x769c88 : 0x94604a);
      jug(g, .47, top, -.12, .195, 0x89aaa2);
      jug(g, .96, top, -.13, .156, 0x445d58);
      for (let i = 0; i < 3; ++i) {
        const base = top + i * .042;
        glazed(g, .739, base, .199, 0xd8dfca, [[0, .057], [.015, .057], [.031, .092], [.059, .122],
          [.102, .142], [.111, .143], [.11, .134], [.054, .109], [.034, .063], [.032, 0]]);
        glazed(g, .739, base, .199, 0x344f69, [[.098, .142], [.105, .144]]);
      }
    }
    vat(g, 1.13, .67, .234, .47, true);
    vat(g, -1.67, .019, .288, .63);
    jug(g, -1.77, 0, .48, .195, 0x6e4c35);
  }
}

function market(g) {
  const linen = pattern('market-linen',256,(ctx,n,random)=>{
    ctx.fillStyle='#f2eee3';
    ctx.fillRect(0,0,n,n);
    for(let i=0;i<n;i+=4) {
      ctx.fillStyle='rgba(117,84,59,.18)';
      ctx.fillRect(0,i,n,1);
      ctx.fillRect(i,0,1,n);
      ctx.fillStyle='rgba(255,255,246,.7)';
      for(let j=0;j<n;j+=8)ctx.fillRect(i,j+i%8,2,4);
    }
    grain(ctx,n,random,[8,7,10,8],4);
  });
  g.materials.linen=new THREE.MeshStandardMaterial({
    map:linen,bumpMap:linen,bumpScale:.003,roughness:.95,side:THREE.DoubleSide,vertexColors:true,
  });
  for (const stall of stalls) vendor(g, stall);
  riversideMarket(g);
  for (const {x,z,side,top,cloth} of produceTables) {
    g.frame(x, 1.2, z, -side);
    bench(g, 0, 0, 2.34, .84, top);
    counterCloth(g, .11, top, cloth);
    g.block(0, 0, 0, 2.36, top+.23, .90);
  }
  for (const [s, z] of [[-1, 15.8], [1, 11.84], [-1, -7.17], [1, 27.18], [-1, 35.1], [1, -24.55]]) {
    g.frame(s * 11.62, 1.2, z, -s);
    vat(g, -.21, .19, .332, .63, true);
    jug(g, .48, 0, .05, .311, 0x694839);
    jug(g, .86, 0, .35, .17, 0x759084);
  }
}

// Narrow waterside tables leave the centre of the path clear for the
// carrying poles. The wooden frames and their leaves share anchor points.
function riversideMarket(g){
  g.frame(-6.39,1.206,26.59,1);
  bench(g,0,0,1.61,.46,.61);
  g.block(0,0,0,1.61,1.04,.46);
  for(const [x,z,r,tone] of [[-.49,.03,.184,0x705437],[-.08,-.032,.146,0x798371],[.412,.01,.206,0x3d5047]]){
    const h=r*1.08;
    glazed(g,x,.61,z,tone,[[0,r*.54],[.029,r*.54],[.055,r*.68],
      [h-.033,r*.93],[h-.02,r],[h,r],[h,r*.81],[h-.019,r*.8]]);
    g.lathe('solid',0x34291c,x,.61+h-.023,z,[[0,r*.8],[.01,r*.8],[.01,0]],12);
    g.planters.push([...g.point([x,.61+h-.015,z]),r]);
  }
  vat(g,-1.38,.04,.216,.51);
  vat(g,1.66,-.065,.212,.53);
  jug(g,1.25,0,.118,.114,0x806749);
  g.frame(-6.38,1.206,9.81,1);
  umbrella(g,0,0,1.31);
  bench(g,.36,0,1.91,.55,.71);
  g.block(.36,0,0,1.91,.77,.55);
  teapot(g,.47,.71,.04,0x42504a);
  for(const x of [-.27,.38,.95]) {
    jug(g,x,.71,-.12,.096,0x878973);
  }
  g.frame(-13.21,1.206,24.78,1);
  g.beam('wood',ink,[0,5.16,.1],[0,5.12,2.68],.105,.134);
  g.beam('wood',teak,[0,4.54,.12],[0,5.1,1.87],.082,.07);
  lantern(g,0,5.12,1.99,.73);
  for (const distance of [2.27,2.59]) {
    g.beam('wood',0x622921,[0,5.11,distance],[0,3.34,distance],.015,.015);
    for(let row=0;row<3;row++){
      lantern(g,0,4.96-row*.48,distance,.427);
    }
  }
  // Low granite treads descend to the moorings; each course darkens
  // towards the water, with individual stones extending into the wall.
  g.frame(5.99,0,10.62,-1);
  for(let i=0;i<8;i++) {
    const h=1.2-i*.163,z=i*.303;
    const colour=[0x9a9582,0x8d897a,0x817f72,0x76776a,0x61675c,0x495349,0x414739,0x373f34][i];
    const offset=i%2?.24:-.25;
    for(const [l,r] of [[-1.76,offset-.009],[offset+.009,1.76]]) {
      g.box('brick',colour,(l+r)/2,h/2-.172,z,r-l,h+.34,.301,.71,1);
      g.box('stone',colour,(l+r)/2,h-.048,z+.018,r-l,.093,.32,.64,.93);
    }
    for(const s of signs)g.box('stone',colour,s*1.78,h/2-.105,z,.18,h+.48,.302);
  }
  for(const z of [-1.9,1.92]){
    g.lathe('wood',beamWood,z,-.32,1.61,[[0,.091],[1.26,.085],[1.35,.12],[1.51,.104],[1.56,.076]],10);
    for(let j=0;j<4;j++)g.lathe('wood',0x997849,z,.79+j*.035,1.61,[[0,.087],[.016,.097],[.03,.087]],12);
  }
}

// Continuous timber bays keep the gallery readable from the canal and
// expose the bracket sets and colonnades when flying around the ridge.
function hallTier(g, base, height, width, depth, wings, pitch) {
  const eave=base+height;
  const bays=width>16 ? 9 : 7;
  const span=width/bays;
  const front=depth/2;
  g.box('wood',0x493730,0,base+height*.48,0,width,height,depth);
  for(const side of signs) {
    const face=side*(front+.03);
    g.box('wood',ink,0,base+.21,face,width+1,.37,.58);
    g.box('wood',0x5e3024,0,eave-.6,face,width+1.08,.59,.94);
    g.box('bronze',0x957346,0,eave-.91,face,width+.33,.081,1.04);
    if(base>8) {
      const porchZ=face+side*1.35;
      g.box('wood',ink,0,base+.15,porchZ,width+1.57,.28,1.26);
      g.box('wood',teak,0,base+1.11,porchZ+side*.56,width+1.52,.11,.12);
      for(let i=0;i<=bays*4;i++){
        const x=(width+1.32)*(i/(4*bays)-.5);
        const post=i%4===0?.111:.057;
        g.box('wood',beamWood,x,base+.69,porchZ+side*.56,post,.9,post);
      }
    }
    for(let i=0;i<=bays;i++){
      const x=(i-bays/2)*span;
      g.lathe('wood',0x622e1d,x,base,face+side*.54,[[0,.23],[.33,.23],[.36,.19],[height-.57,.159]],10);
      bracket(g,x,eave-.71,face+side*.56,side,1.24);
      if(i===bays)continue;
      const bottom=base+.67, top=eave-1.1, a=x+.11,b=x+span-.11;
      const tint=i===Math.floor(bays/2)?0xe5c089:i%3===0?0x987754:0x705c4b;
      g.quad('lattice',tint,[a,bottom,face],[b,bottom,face],[b,top,face],[a,top,face],2,2);
    }
    const edge=(width/2+.04)*side;
    for(let j=0;j<5;j++){
      const a=-front+.2+depth*j/5,b=a+depth/5-.4;
      g.quad('carving',0xb0916c,[edge,base+.69,a],[edge,base+.69,b],
        [edge,eave-1.09,b],[edge,eave-1.09,a],2,1);
    }
  }
  roof(g,{y:eave,z:0,w:width+6.4,d:depth+5.1,rise:pitch,wing:wings,hip:2.1,
    hall:true,color:0x424b50});
  g.block(0,base,0,width+.7,height,depth+1.54);
  g.block(0,eave-.37,0,width+6.35,pitch+.82,depth+5.1);
}

function summitPalace(g) {
  g.frame(citadel.x,citadel.y,citadel.z);
  for(let i=0;i<5;i++) {
    g.box('stone',i===4?granite:ashlar,0,.39*i,0,26.4-.59*i,.4,17.87-.65*i,.41,.91);
  }
  g.block(0,0,0,26.4,1.83,17.87);
  for(const side of signs) {
    for(let i=0;i<3;i++) {
      const x=side*(5.1+i*2.33);
      stonePost(g,x,1.71,7.41,1.18,.33,true);
      if(!i)continue;
      for(const h of [2.05,2.69])g.box('stone',granite,x-side*1.16,h,7.41,2.21,.155,.18);
    }
    lantern(g,side*3.34,6.8,6.89,1.61);
  }
  hallTier(g,1.76,6.18,19.86,11.8,1.63,3.72);
  hallTier(g,9.28,5.09,17.41,9.6,1.91,3.54);
  hallTier(g,15.47,4.83,15.38,8.32,2.39,4.68);
  g.lathe('bronze',brass,0,24.92,0,[[0,.61],[.52,.41],[1.03,.22],[1.2,.44],[1.55,.19],[3.95,.055]],12);
  for(const side of signs) {
    for(let i=0;i<3;i++){
      g.frame(citadel.x+side*(12.3-i*.31),citadel.y+1.1,citadel.z+5.5-i*5.6);
      stonePost(g,0,0,0,1.17,.44,true);
    }
  }

  // A stone sluice carries the headwater out beneath the lower gallery.
  // Its spillway, the upper fan and the pool all use the same gate origin.
  g.frame(waterGate.x,waterGate.y,waterGate.z);
  g.box('brick',0x665d52,0,3.61,0,10.7,7.38,3.58,.39,.76);
  g.block(0,0,0,10.78,7.96,3.64);
  const dice=randomStream(337);
  for(const side of signs){
    for(let row=0;row<15;row++){
      const slope=.4*(1-row/15);
      const width=3.61+2*slope, joints=row%2?[0,.22,.67,1]:[0,.49,1];
      for(let j=1;j<joints.length;j++){
        const mid=(joints[j]+joints[j-1])*.5-.5;
        g.box('brick',dice()<.47?0x807b68:0x6d6d5a,side*(4.03+mid*width),.21+.474*row,.52+.46*slope,
          width*(joints[j]-joints[j-1])-.019,.453,3.69+dice()*.13+1.09*slope,.44,.81);
      }
    }
    for(const h of [.57,1.02,4.53,6.93]){
      g.box('stone',0x6f6b5c,side*4.05,h,.59,h<1.2?4.64:4.19,.27,h<1.2?4.81:4.37);
    }
    g.box('wood',ink,side*2.26,4.04,2.74,.25,6.15,.26);
    g.beam('wood',beamWood,[side*2.27,4.74,2.72],[side*1.18,7.05,2.72],.22,.24);
    g.box('stone',granite,side*3.68,7.59,1.74,4.44,1.15,.97);
    g.box('wood',ink,side*3.84,7.91,2.18,4.79,.19,.43);
  }
  g.box('stone',granite,0,7.21,.88,12.1,.36,3.64);
  g.box('brick',0x22241d,0,7.76,2.35,2.88,.76,.25);
  g.box('solid',0x819994,0,7.424,2.55,2.52,.048,.53);
  g.block(0,0,1.97,11.73,8.3,2.39);
  g.box('wood',0x3a332d,0,8.25,.24,12.6,.44,4.56);
  hallTier(g,8.43,3.74,11.91,3.78,1.49,2.91);
}

// Distant ridge halls. Positions and uniform scales are baked together so the
// entire skyline costs the same number of draw calls as one pavilion.
export function buildPavilions(scene, placements, scans) {
  const g = new Architecture(null, false, scans);
  summitPalace(g);
  for (let i = 0; i < placements.length; ++i) {
    const [x, y, z, size = 1] = placements[i];
    g.frame(x, y, z, 0, size);
    const pale = i % 3 === 0;
    g.box('stone', ashlar, 0, .078, 0, 6.63, .47, 5.22, .53, 1);
    g.box(pale ? 'wall' : 'wood', pale ? plaster : beamWood, 0, 1.88, 0, 6.4, 3.25, 5, .65, 1);
    g.box('wood', 0x51382a, 0, 4.74, 0, 4.94, 2.66, 3.84);
    for (const s of signs) {
      for (const [w, d, bottom, top] of [[3.2, 2.51, .98, 2.7], [2.47, 1.94, 4.31, 5.51]]) {
        const front = s * d, end = s * (w + .025);
        const tint = pale ? 0xc3ab83 : 0xb69a74;
        g.quad('lattice', tint, [-w + .38, bottom, front], [w - .38, bottom, front], [w - .38, top, front], [-w + .38, top, front], 7, 2);
        g.quad('carving', tint, [end, bottom, -d + .39], [end, bottom, d - .39], [end, top, d - .39], [end, top, -d + .39], 5, 1);
        g.box('wood', ink, 0, top + .14, front, w * 2 + .51, .27, .31);
        g.box('wood', ink, 0, bottom - .073, front, w * 2 + .27, .15, .16);
        for (const j of [-1, -.333, .333, 1]) {
          g.box('wood', beamWood, j * (w - .19), top - 1.07, front, .214, 3, .25, .71, 1);
          bracket(g,j*(w-.19),top+.18,front,s,.78);
        }
        g.box('wood',teak,end,(bottom+top)/2,0,.17,top-bottom,.18);
        g.box('wood',teak,end,bottom,0,.17,.136,d*2+.26);
        g.box('wood',0x927249,0,top+.27,front,w*2+.54,.08,.32);
      }
      g.box('wood', ink, s * 3.23, 2.99, 0, .21, .36, 5.3);
      g.box('wood', ink, s * 2.5, 5.54, 0, .18, .27, 4);
    }
    roof(g, {y: 3.36, z: 0, w: 8.65, d: 7.23, rise: 1.58, wing: .89, hip: 1.18, distant: true});
    roof(g, {y: 5.82, z: 0, w: 6.97, d: 5.96, rise: 1.95, wing: .99, hip: i % 2 ? 1.13 : 1.55, distant: true});
    g.lathe('bronze', 0xb48c52, 0, 7.85, 0, [[0,.27],[.17,.23],[.27,.09],[.46,.173],[.59,.09],[1.13,.012]], 8);
    g.block(0, 0, 0, 6.4, 8.05, 5);
    g.block(0, 3.16, 0, 8.65, 1.88, 7.23);
  }
  return g.finish(scene, '云间楼阁');
}

function ropeCoil(g,x,y,z,scale) {
  const point=i=>{
    const angle=i*PI/9, r=scale*(.061+.00255*i);
    return [x+r*Math.cos(angle), y+scale*(.019+.003*Math.sin(angle*3)), z+r*Math.sin(angle)*.85];
  };
  for(let i=0;i<62;i++)g.beam('wood',i%4===2 ? 0x987852 : 0xb69865,point(i),point(i+1),.037*scale,.032*scale,1,false);
}

function skiff(g, x, z, length, cover, shade, reverse) {
  g.frame(x, 0, z, reverse ? 2 : 0);
  const half = length / 2;
  const stations = [
    [-1, .097, .556], [-.94, .38, .431], [-.8, .62, .336], [-.53, .783, .278],
    [-.18, .83, .246], [.23, .832, .236], [.52, .79, .258], [.74, .665, .326],
    [.91, .39, .47], [1, .083, .72],
  ];
  // Retain the original stations for the thwart and mast joints. Interpolate
  // between them for the planking, gunwales and reflected silhouette.
  const frames = stations.map(([u, r, h]) => [u * half, r, h]);
  const keel = new THREE.CatmullRomCurve3(frames.map(p=>new THREE.Vector3(...p)));
  const divisions=4;
  const hull=keel.getPoints((frames.length-1)*divisions).map(v=>v.toArray());
  const section = ([pos, r, h], side) => [
    [side * r * .57, -.24, pos], [side * r * .84, -.042, pos], [side * r * .933, h * .47, pos],
    [side * r, h, pos], [side * r * .893, h - .012, pos], [side * r * .75, .046, pos],
  ];
  for(const side of signs){
    const ribs=hull.map(station=>section(station,side));
    g.pole('wood',0xac8555,ribs.map(frame=>frame[3]),.036,8);
    g.pole('wood',0x412e20,ribs.map(frame=>frame[2]),.019,6);
    g.pole('wood',0x694a30,ribs.map(frame=>add(scale(frame[2],.62),scale(frame[3],.38))),.008,5);
    for(let k=1;k<frames.length-1;k++) {
      const [pos,r,h]=frames[k];
      const outer=[side*(r+.022),h-.01,pos];
      g.pole('bronze',0xa98450,[outer,add(outer,[side*.019,0,0])],[.021,.014],8);
    }
  }
  for (let i = 1; i < hull.length; ++i) {
    const a = hull[i - 1], b = hull[i];
    for (const side of signs) {
      const p = section(a, side), q = section(b, side);
      const stains = [0x38281b, 0x654327, 0x805537, 0x9b7348, 0x5e402b];
      for (let j = 0; j < stains.length; ++j) {
        const u=a[0]/1.83, v=b[0]/1.83;
        g.face('wood',stains[j],[p[j],q[j],q[j+1],p[j+1]],[0,u,0,v,.29,v,.29,u],[.62,.62,1,1]);
      }
      if(i%divisions===0)g.beam('wood', 0x976840, q[4], q[5], .057, .054);
    }
    for (let j = 0; j < 6; ++j) {
      const t1 = j / 3 - 1, t2 = (j + 1) / 3 - 1;
      const deck = ([pos, r], u) => [u * r * .763, .051, pos];
      g.face('wood',j%2?0x835e40:0x704729,[deck(a,t1),deck(a,t2),deck(b,t2),deck(b,t1)],
        [0,a[0],.27,a[0],.27,b[0],0,b[0]]);
    }
  }
  for (const station of [hull[0], hull.at(-1)]) {
    const [pos, r, h] = station;
    g.box('wood', beamWood, 0, h * .5 - .05, pos, r * 2, h + .1, .075);
  }
  for (const [index, w] of [[2, .39], [4, .31], [6, .29], [7, .37]]) {
    const [pos, r, h] = frames[index];
    g.box('wood', 0x95643f, 0, h - .039, pos, 1.9 * r, .071, w, .52, .94);
    for(const s of signs) {
      g.beam('wood',0xae8150,[-.93*r,h-.012,pos+s*w*.5],[.93*r,h-.012,pos+s*w*.5],.023,.02);
      for(const off of signs)g.lathe('bronze',0x584431,s*.791*r,h-.005,pos+off*w*.33,[[0,.013],[.008,.012]],8);
    }
  }
  // Bent bamboo ribs support two overlapping sections of oiled black matting.
  const begin = -.55 * half;
  for (let shell = 0; cover>0 && shell < 2; ++shell) {
    const offset = shell * cover * .5, h = shell ? .78 : .82;
    const radius = shell ? .747 : .791;
    const at = (k, t) => {
      const a = PI * k / 32;
      return [radius * Math.cos(a), .312 + h * Math.sin(a), begin + offset + t * (cover * .51)];
    };
    for (const t of [0,.5,1]) {
      const arch=Array.from({length:33},(_,k)=>at(k,t));
      g.pole('wood',t===.5?0x524636:0x88643d,arch,.019,6);
    }
    for (let k = 0; k < 32; ++k) {
      g.quad('matting', shade, at(k,0),at(k+1,0),at(k+1,1),at(k,1),.16,.92,[1,.95,.86,.98]);
      if (k%3===1) g.beam('wood',0x604e35,at(k,0),at(k,1),.019,.018,1,false);
      if(k%6===1){
        for(const t of [.018,.5,.978]) {
          const [u,v,w]=at(k,t);
          const tie=[u*.996,.312+(v-.312)*.996,w];
          g.beam('wood',0x84613c,add(tie,[0,0,-.029]),add(tie,[0,0,.029]),.043,.036,1,false);
        }
      }
    }
  }
  const pole = reverse ? .53 : -.54;
  const blade = [pole * 2.12, -.06, half + .63];
  const joint = [pole * 1.78, .246, half + .36];
  const grip = [pole * .027, 1.14, .54 * half];
  const fulcrum = add(joint, scale(sub(grip, joint), (joint[2] - .75 * half) / (joint[2] - grip[2])));
  g.beam('wood', 0xa07c54, [fulcrum[0], .28, fulcrum[2]], fulcrum, .07);
  g.box('bronze', 0x59432b, ...fulcrum, .129, .1, .114);
  const shaft=t=>add(joint,scale(sub(grip,joint),t));
  g.pole('wood',0x775234,[blade,add(blade,scale(sub(joint,blade),.14)),joint],[.047,.089,.033],10,.35);
  g.pole('wood',0xa07b51,[joint,fulcrum,shaft(.82),shaft(.94),grip],[.035,.037,.029,.026,.031],12);
  for(let j=0;j<7;j++){
    const t=.811+j*.014;
    g.pole('wood',j%2?0x63402c:0x896344,[shaft(t),shaft(t+.012)],.032,10);
  }
  if(cover>0){
    for (const s of signs)g.box('wood', 0x805b38, s * .73, .277, begin + cover * .51, .059, .106, cover + .21);
  }else{
    // A punt for the market crossing, with a long scull and a bamboo stay.
    const stay=[[-.53,.11,-1.23],[-.51,.84,-1.38],[-.57,1.73,-1.67],[-.68,2.34,-2.05]];
    g.pole('wood',0x876137,stay,[.034,.029,.023,.016],9);
    g.pole('wood',0x846a4b,[stay[3],[-.31,1.26,-2.66],[.01,.53,-half+.06]],.009,5);
    for(let i=0;i<5;i++)g.lathe('wood',0x694a2e,-.524,.25+.031*i,-1.274,[[0,.034],[.015,.042],[.031,.034]],8);
    for(const s of signs)g.beam('wood',teak,[-.68,.269,s*.25],[.68,.269,s*.25],.119,.076);
    g.box('wood',0x60412b,0,.346,0,1.46,.102,.59);
    g.box('wood',0x61432c,.28,.194,-1.85,.64,.26,.58);
    g.box('wood',0x805932,.28,.343,-1.85,.68,.052,.62);
    ropeCoil(g,-.26,.407,-.01,.98);
  }
  jug(g, .33, .058, .4 * half, .14, 0x705339);
  jug(g, .11, .058, .42 * half, .083, 0x526c61);
  ropeCoil(g,-.29,frames[6][2],frames[6][0],.76);
  const stem=frames[7][0];
  if(cover>0){
    g.box('wood',teak,.46,.738,stem,.053,.89,.063);
    g.box('wood',teak,.335,1.161,stem,.368,.047,.058);
    g.beam('wood',beamWood,[.46,.975,stem],[.272,1.144,stem],.035);
    lantern(g,.2,1.147,stem,.71);
  }
  const mooring=frames[8][0];
  g.lathe('wood',teak,0,.097,mooring,[[0,.055],[.44,.063],[.453,.079],[.477,.076],[.49,.049]],14);
  const knot=Array.from({length:49},(_,i)=>[.073*Math.cos(PI*i/8),.461+i*.00146,mooring+.073*Math.sin(PI*i/8)]);
  g.pole('wood',0xb5946c,knot,.011,6);
  g.pole('wood',0x957357,[[.072,.47,mooring],[.265,.395,mooring-.21],[.39,.304,stem+.19],[.45,.31,stem]],.011,6);
  for(const s of signs) {
    for(const dz of [-.25,.14]) {
      const pos=dz*half;
      g.beam('wood',0xa68a60,[s*.774,.287,pos],[s*.902,.17,pos],.029);
      g.lathe('wood',0x887055,s*.9,.03,pos,[[0,.044],[.047,.075],[.13,.073],[.18,.036]],8);
    }
  }
  g.block(0, -.13, 0, 1.57, cover>0?1.38:2.6, length);
}

export function buildBoats(scene, scans) {
  const g = new Architecture(null, false, scans);
  const mat=pattern('oiled reed',256,(ctx,n,rng)=>{
    ctx.fillStyle='#d2cdc1';
    ctx.fillRect(0,0,n,n);
    for(let j=0;j<n;j+=8)for(let i=0;i<n;i+=16){
      ctx.fillStyle=(j/8+i/16)%2 ? '#938b73' : '#ece6d6';
      ctx.fillRect(i,j,15,6);
      ctx.fillStyle='#412f275e';
      ctx.fillRect(i,j+6,16,2);
    }
    grain(ctx,n,rng,[38,24,27,18,15]);
  });
  g.materials.matting=new THREE.MeshStandardMaterial({map:mat,bumpMap:mat,bumpScale:.009,roughness:.63,
    color:new THREE.Color(1.53,1.59,1.61),vertexColors:true,side:THREE.DoubleSide});
  skiff(g, 4.08, 16.95, 7.16, 0, 0x3a3730, false);
  skiff(g, 1.46, -9.61, 6.1, 2.97, 0x373e3d, true);
  skiff(g, 3.2, 43, 5.78, 2.61, 0x4b4336, false);
  skiff(g, ferry.boatX, ferry.boatZ, 6.6, 2.87, 0x343e3a, false);
  return g.finish(scene, '河埠乌篷');
}
