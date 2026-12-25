import * as THREE from 'three'
import {animateMount} from './takeoff.js'
import {createLocomotion} from './locomotion.js'
import {fabricMotion} from './fabric.js'
import {archLevel, treadWidth} from './canal.js'

const { sin, cos, sqrt, abs, PI, pow, max, min } = Math
const TAU = 2 * PI
const lerp = THREE.MathUtils.lerp
const clamp = x => min(1, max(0, x))
const smooth = (a, b, value) => {
  const x = clamp((value - a) / (b - a))
  return x * x * (3 - 2 * x)
}

export function group(parent, x = 0, y = 0, z = 0) {
  const node = new THREE.Group()
  node.position.set(x, y, z)
  parent.add(node)
  return node
}

// The garment patterns are all drawn in the same standing coordinate system.
export function joint(parent, x, y, z = 0) {
  const pivot = group(parent, x, y, z)
  return { pivot, model: group(pivot, -x, -y, -z) }
}

function material(roughness, metalness = 0, extra = {}) {
  return new THREE.MeshStandardMaterial({
    roughness, metalness, vertexColors: true, side: THREE.DoubleSide, ...extra
  })
}

// Work in view space with the scene's key light. Its colour and intensity also
// drive the transmission through the sleeves and the glints on individual locks.
function backlitMaterial(mat, response, lantern) {
  mat.onBeforeCompile = shader => {
    if (lantern) {
      shader.uniforms.lantern = lantern
      shader.fragmentShader = 'uniform vec4 lantern;\n' + shader.fragmentShader
    }
    // Narrow trim can cover just one sample. Interpolate its colour inside
    // the triangle so a pixel centre outside the cuff cannot extrapolate it.
    shader.vertexShader = shader.vertexShader.replace('#include <color_pars_vertex>',
      THREE.ShaderChunk.color_pars_vertex.replaceAll('varying ', 'centroid varying '))
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_pars_fragment>',
      THREE.ShaderChunk.color_pars_fragment.replaceAll('varying ', 'centroid varying '))
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        vec3 V = normalize(vViewPosition);
        vec3 L = directionalLights[0].direction;
        vec3 key = directionalLights[0].color;
        float facing = clamp(dot(nonPerturbedNormal, V), 0., 1.);
        float sideLight = smoothstep(-.38, .55, dot(nonPerturbedNormal, L));
        float edge = pow(1. - facing, 3.1);
        float rim = edge * (.075 + .925 * sideLight);
        float through = smoothstep(-.3, .95, -dot(V, L));
        float brightness = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        ${response}
        ${lantern ? `
          vec3 warmDirection = mat3(viewMatrix) * lantern.xyz;
          float lamp = .3 * lantern.w + .7 * max(0., dot(normal, warmDirection));
          outgoingLight += vec3(1.04,.44,.159) * lamp * diffuseColor.rgb;
        ` : ''}
      #endif
      #include <opaque_fragment>
    `)
  }
  mat.customProgramCacheKey = () => response + (lantern ? 'lantern' : '')
  return mat
}

const silkLight = `
  outgoingLight *= .93 / (1. + .82 * brightness);
  float fiber = .013 * edge + .063 * rim + .032 * through * pow(1. - facing, 1.35);
  vec3 silk = sqrt(max(diffuseColor.rgb, vec3(0.)));
  outgoingLight += key * fiber * silk;
`
const brocadeLight = silkLight + `
  vec3 warp = dFdx(vViewPosition) * dFdy(vMapUv.x) - dFdy(vViewPosition) * dFdx(vMapUv.x);
  warp *= inversesqrt(max(1.e-18, dot(warp, warp)));
  float along = dot(warp, normalize(L + V + .001 * normal));
  float sheen = exp(-16. * along * along) * (.23 + .77 * sideLight);
  vec2 threads=vMapUv*vec2(258.,188.);
  vec2 resolve=1.-smoothstep(vec2(.12),vec2(.65),fwidth(threads));
  float satin=dot(cos(threads*6.2831853),resolve*vec2(.042,.028));
  outgoingLight *= 1.+satin;
  outgoingLight += key * vec3(.88,.96,1.) * silk * sheen * (.014 + .031 * edge);
  // The raised side of each satin stitch catches light across the weave.
  float stitch=1.-diffuseColor.a;
  vec3 thread=mix(vec3(.69,.91,.97),vec3(1.,.805,.47),smoothstep(.16,.94,sideLight+.28*through));
  outgoingLight += stitch * thread * (vec3(.087) + key * (.022 + .119 * sheen + .041 * rim));
`
const skinLight = `
  float pigment = clamp(.51 + .67 * diffuseColor.r, .59, 1.12);
  outgoingLight *= .97 * pigment / (1. + 1.27 * brightness);
  vec3 warm = vec3(1., .78, .63);
  outgoingLight += key * warm * diffuseColor.rgb * (.042 * rim + .01 + .023 * through);
`
const hairLight = `
  // The U isolines follow the strand direction, including on the twisted bun.
  vec3 strand = dFdx(vViewPosition) * dFdy(vMapUv.x) - dFdy(vViewPosition) * dFdx(vMapUv.x);
  strand *= inversesqrt(max(1e-19, dot(strand, strand)));
  vec3 halfRay = normalize(L + V + .002 * normal);
  float axial = dot(halfRay, strand);
  float lobe = exp(-22. * axial * axial);
  float streaks = clamp(diffuseColor.r * 80., .15, 1.32);
  float shine = (.002 + .006 * lobe) * (.17 + .83 * sideLight);
  float distanceFade = clamp(1.45 / length(vViewPosition), .19, .96);
  outgoingLight = .94 * totalDiffuse + min(vec3(.016), .37 * totalSpecular);
  outgoingLight += key * streaks * (shine + rim * (.01 + .028 * through) * distanceFade);
  outgoingLight += vec3(.012, .016, .022) * streaks * (.37 + .63 * lobe);
  float gloss=exp(-118.*(axial-.16)*(axial-.16));
  outgoingLight+=key*vec3(.011,.009,.007)*streaks*gloss*through*(.18+.82*edge);
`

// A tiny, deterministic fabric swatch keeps the weave and willow embroidery
// attached to the dress as it deforms. The same UV chart runs along the locks.
function textile(hair = false, embroidered = false) {
  const size = hair ? 256 : embroidered ? 768 : 512
  const pixels = new Uint8Array(size * size * 4)
  let seed = 3907
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const warp = Array.from({length: size}, () => random())
  for (let y = 0; y < size; y++) {
    const weft = random() - .5
    for (let x = 0; x < size; x++) {
      const offset = (size * y + x) * 4
      const drift = 1.62 * sin(y * .031 + x * .028) + .56 * sin(y * .065)
      const grain = warp[(size + x + Math.round(drift)) % size]
      const slub = sin(x * .089 + 2 * sin(.026 * y)) * sin(.041 * y + sin(x * .063))
      const shade = hair
        ? 78 + 152 * grain + 23 * slub + 12 * random()
        : 218 + 32 * weft + 24 * (grain - .5) + 20 * slub + 32 * (random() - .5)
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = min(255, shade)
      pixels[offset + 3] = 255
    }
  }
  if (!hair) {
    const thread = embroidered ? [49, 91, 104] : [65, 82, 76]
    function stitch(x, y, width, strength, pearl = false) {
      const left = max(0, Math.floor(x - width)), right = min(size - 1, Math.ceil(x + width))
      const top = max(0, Math.floor(y - width)), bottom = min(size - 1, Math.ceil(y + width))
      for (let j = top; j <= bottom; j++) {
        for (let i = left; i <= right; i++) {
          const alpha = strength * clamp(width - Math.hypot(x - i, y - j) + .5)
          const k = (j * size + i) * 4
          pixels[k] = lerp(pixels[k], pearl ? 250 : thread[0], alpha)
          pixels[k + 1] = lerp(pixels[k + 1], pearl ? 253 : thread[1], alpha)
          pixels[k + 2] = lerp(pixels[k + 2], pearl ? 234 : thread[2], alpha)
          if (pearl) pixels[k + 3] = lerp(pixels[k + 3], 48, alpha)
        }
      }
    }
    function willow(x, y, side, scale) {
      const branch = t => [x + side * scale * (135 * t - 38 * t * t), y + scale * (9 * t + 47 * t * t)]
      for (let k = 0; k <= 136; k++) {
        const [x,y]=branch(k/136)
        const radius=1.86-1.14*k/136
        stitch(x,y,radius,.49)
        stitch(x,y-radius*.73,radius*.57,.56,true)
      }
      for (let k = 1; k <= 7; k++) {
        const [bx, by] = branch(k / 7)
        const len = scale * (61 + 57 * random())
        const sway = random() * 21
        const twig = t => [bx + side * (23 * t + sway * sin(4 * t) * .34), by + t * len]
        for (let j = 0; j <= len; j++) stitch(...twig(j / len), .69 - j / len * .38, .34)
        for (let j = 1; j <= 7; j++) {
          const [lx, ly] = twig((j - .42) / 7)
          const bend = (j % 2 ? -1 : 1) * (6 + random() * 11)
          const drop = scale * (12 + 18 * random())
          for (let p = 0; p <= 22; p++) {
            const v = p / 22
            stitch(lx + side * (3 * v + bend * sin(v * 1.83)), ly + drop * v, 2.28 * sin(PI * v), .29)
          }
        }
      }
    }
    if (embroidered) {
      // Left: one over-robe panel. Upper right: shoulders. Lower right: a
      // full sleeve from inner seam to inner seam, with a cloud on each face.
      function cloud(x, y, scaleX, scaleY) {
        function stroke(points, thickness, strength) {
          const curve = new THREE.SplineCurve(points.map(([a, b]) => new THREE.Vector2(x + a * scaleX, y + b * scaleY)))
          const steps = Math.ceil(curve.getLength() * 1.4)
          const point = new THREE.Vector2()
          for (const pearl of [false, true]) {
            for (let i = 0; i <= steps; i++) {
              const t = i / steps
              curve.getPoint(t, point)
              const r = thickness * pow(max(0, sin(PI * t)), .55)
              if (pearl) stitch(point.x, point.y - .64 * r, .54 * r, strength, true)
              else stitch(point.x, point.y + .28 * r, r, strength)
            }
          }
        }
        // A ruyi head with an inward curl and two trailing ribbons.
        stroke([[0,4],[11,3],[17,-5],[14,-16],[4,-17],[-5,-11],[-6,2],
          [3,14],[17,16],[29,5],[30,-10],[18,-26],[0,-30],[-15,-21],
          [-21,-8],[-36,-9],[-47,1],[-46,14],[-35,22],[-16,21],[4,29],
          [28,46],[58,50],[87,44],[119,49]], 3.65, .76)
        stroke([[-34,15],[-39,9],[-34,2],[-19,3],[-4,18],[16,23],
          [39,17],[48,4],[61,3],[65,11],[54,20],[43,17]], 2.26, .65)
        stroke([[34,24],[54,29],[85,20],[105,22],[118,29]], 2.62, .69)
        stroke([[-58,33],[-40,28],[-15,33],[8,49],[38,60],[71,57]], 1.95, .69)
        stroke([[-34,-19],[-23,-28],[-6,-37],[18,-37],[37,-25],[43,-10]], 1.47, .55)
      }
      willow(41, 74, 1, .78)
      willow(317, 270, -1, .94)
      willow(479, 32, 1, .73)
      willow(688, 24, -1, .7)
      cloud(83, 598, 1.05, 1.37)
      cloud(280, 650, -.97, 1.22)
      cloud(41, 704, .62, .67)
      cloud(474, 570, .774, .82)
      cloud(658, 586, -.734, .89)
      willow(516, 308, -1, .74)
      willow(624, 305, 1, .7)
      cloud(413,404,-.69,.73)
      cloud(221,453,.49,.51)
      cloud(619,475,.53,.58)
    } else {
      willow(54, 29, 1, 1.07)
      willow(461, 62, -1, .91)
      willow(405, 302, -1, .82)
      willow(133, 293, -1, .68)
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.anisotropy = 8
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// A single linear-colour iris swatch is shared by both eyes of every face
// in the group. The white margin lets the lids use the same material.
function irisMap() {
  const size = 128
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + .5 - size / 2) / 35, y = (j + .5 - size / 2) / 35
      const r = Math.hypot(x, y)
      if (r > 1) continue
      const a = Math.atan2(y, x)
      const fibres = .87 + .11 * sin(37 * a + 7 * r) + .09 * cos(57 * a + 2 * r)
      const pigment = smooth(.48, .59, r) * smooth(.98, .77, r) * (.62 - .45 * y) * fibres
      const glint = smooth(.17, .106, Math.hypot(x + .31, y - .29))
        + .52 * smooth(.083, .047, Math.hypot(x - .26, y + .42))
      const sky = smooth(.72, .47, r) * smooth(.08, .5, y)
      const offset = (j * size + i) * 4
      pixels[offset] = 2 + 37 * pigment + 13 * sky
      pixels[offset + 1] = 2 + 20 * pigment + 16 * sky
      pixels[offset + 2] = 3 + 13 * pigment + 21 * sky
      pixels[offset + 3] = 255 * (1 - glint)
    }
  }
  const map = new THREE.DataTexture(pixels, size, size)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export function palette(embroidered = false, lantern) {
  const backlit = (mat, response) => backlitMaterial(mat, response, lantern)
  const cloth = textile(false, embroidered)
  const strands = textile(true)
  return {
    silk: backlit(material(.72), silkLight),
    brocade: backlit(material(.68, 0, { map: cloth, bumpMap: cloth, bumpScale: .0016 }),
      embroidered ? brocadeLight + `
        // Keep the moonlit blues but let warm silk show through in daylight.
        float daylight=smoothstep(.86,3.6,key.r);
        vec3 pearl=vec3(1.11,1.045,.895)*dot(outgoingLight,vec3(.23,.66,.11));
        outgoingLight=mix(outgoingLight,pearl,.44*daylight);
        outgoingLight+=daylight*silk*vec3(.02,.028,.026)*(.47+.53*facing);
        outgoingLight+=daylight*through*rim*key*silk*vec3(.042,.036,.026);
      ` : brocadeLight),
    gauze: backlit(material(.64), `
      outgoingLight *= .94 / (1. + .65 * brightness);
      outgoingLight += key * (.036 * through + .034 * rim + .01) * diffuseColor.rgb;
    `),
    features: backlit(material(.65, 0, {map:irisMap()}), `
      outgoingLight -= .8 * totalSpecular;
      outgoingLight *= (.61 + .23 * smoothstep(.03,.3,diffuseColor.r)) / (1. + .87 * brightness);
      outgoingLight += vec3(1.1, 1.07, .99) * (1. - diffuseColor.a);
    `),
    skin: backlit(material(.72), skinLight),
    hair: backlit(material(.63, .035, { map: strands, bumpMap: strands, bumpScale: .0023 }), hairLight),
    silver: material(.28, .56),
    jade: material(.23, .12, { emissive: 0x0a201b }),
    steel: material(.28, .44, { emissive: 0x122321 }),
    light: material(.31, .08, { emissive: 0x6ac6b7, emissiveIntensity: 1.1 })
  }
}

// Batch patches per moving part. Closed loops share the seam vertices so their
// normals stay continuous even as the folds stretch out in the wind.
export function surface(parent, name, mat) {
  const positions = [], colors = [], indices = [], uv = []
  const color = new THREE.Color()
  function grid(cols, rows, sample, { loop = false, reverse = false } = {}) {
    const base = positions.length / 3
    const width = loop ? cols : cols + 1
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < width; i++) {
        const [x, y, z, shade, value = 1, s = i / cols, t = j / rows] = sample(i / cols, j / rows, i, j)
        positions.push(x, y, z)
        if (mat.map) uv.push(s, t)
        color.set(shade).multiplyScalar(value)
        colors.push(color.r, color.g, color.b)
        if (j === rows || i === cols) continue
        const a = base + j * width + i
        const b = base + j * width + (i + 1) % width
        if (reverse) indices.push(a, b, a + width, b, b + width, a + width)
        else indices.push(a, a + width, b, b, a + width, b + width)
      }
    }
    return base
  }
  function loft(profile, shade, count = 24, offset = 0) {
    grid(count, profile.length - 1, (u, v, i, j) => {
      const [y, w, d, z = 0, value = 1, x = 0] = profile[j]
      return [offset + x + w * sin(TAU * u), y, z + d * cos(TAU * u), shade, value]
    }, { loop: true })
  }
  function oval(x, y, z, w, h, d, shade, count = 12, rows = 8) {
    grid(count, rows, (u, v) => {
      const r = sin(PI * v)
      return [x + w * r * sin(TAU * u), y + h * cos(PI * v), z + d * r * cos(TAU * u), shade]
    }, { loop: true })
  }
  function cord(points, size, shade, count = 6, steps = points.length * 2) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
    const frames = curve.computeFrenetFrames(steps, false)
    const centers = curve.getSpacedPoints(steps)
    return grid(count, steps, (u, v, i, j) => {
      const radius = typeof size === 'function' ? size(v) : size
      const p = centers[j].clone()
      p.addScaledVector(frames.normals[j], cos(TAU * u) * radius)
      p.addScaledVector(frames.binormals[j], sin(TAU * u) * radius)
      return [p.x, p.y, p.z, shade]
    }, { loop: true, reverse: true })
  }
  function finish(dynamic = false, bounds = null) {
    const geometry = new THREE.BufferGeometry()
    const position = new THREE.Float32BufferAttribute(positions, 3)
    if (dynamic) position.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', position)
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    if (mat.map) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    if (dynamic) geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage)
    const mesh = new THREE.Mesh(geometry, mat)
    mesh.castShadow = mesh.receiveShadow = !mat.transparent
    mesh.name = name
    if (bounds) geometry.boundingSphere = bounds
    else if (dynamic) mesh.frustumCulled = false
    parent.add(mesh)
    return geometry
  }
  return { grid, loft, oval, cord, finish }
}

function makeBodice(parent, waist, mats) {
  const silk = surface(parent, '烟青交领', mats.brocade)
  const outline = [
    [1.489, .062, .063, .003], [1.452, .107, .079, .002],
    [1.416, .156, .092, .004], [1.392, .169, .101, .005],
    [1.356, .166, .115, -.005], [1.31, .162, .123, -.018],
    [1.265, .158, .117, -.015], [1.208, .147, .103, -.004],
    [1.161, .138, .094, .002], [1.131, .133, .09, .003],
    [1.107, .14, .097, .002], [1.07, .126, .09, .002],
    [1.035, .13, .091, .002]
  ]
  function torso(a, j) {
    const [y, rx, rz, z] = outline[j]
    const fold = sin(a * 11 + y * 5) * .006 + sin(a * 18 - y * 8) * .003
    const pleat = fold * smooth(1.46, 1.13, y) + .004 * sin(a * 7 + y * 21) * sin(j * .28)
    return [(rx + pleat) * sin(a), y, z + (rz + pleat) * cos(a)]
  }
  const openings = [.043, .052, .046, .03, .014]
  const ivory = new THREE.Color(0xc5d3c9), teal = new THREE.Color(0x8db6b5)
  silk.grid(60, outline.length - 1, (u, v, i, j) => {
    const cut = Math.asin((openings[j] || 0) / outline[j][1])
    const a = (2 * u - 1) * (PI - cut)
    const [x, y, z] = torso(a, j)
    const shade = .93 + .11 * cos(11 * a + y * 5) - .29 * pow(max(0, cos(a)), 3)
    const tone = ivory.clone().lerp(teal, smooth(1.39, 1.086, y))
    return [x, y, z, tone, shade, .515 + u * .466, .015 + v * .303]
  })
  const neck = surface(parent, '颈', mats.skin)
  const neckline = [[1.59, .047, .055, 0, .42], [1.526, .042, .047, 0, .33], [1.507, .042, .047, 0, .53],
    [1.489, .044, .052, -.001, .73], [1.468, .052, .062, -.003, .89], [1.45, .062, .068, -.004, .95],
    [1.43, .074, .075, -.008, .82], [1.407, .078, .084, -.008, .74],
    [1.389, .087, .092, -.008, .64], [1.334, .096, .099, -.012, .53]]
  neck.grid(36, neckline.length - 1, (u, v, i, j) => {
    const [y, w, d, z, tone] = neckline[j]
    const a = TAU * u
    const ridge = Math.exp(-((abs(sin(a)) - .67 + v * .65) ** 2) / .029)
    const shade = tone * (.96 - .19 * sin(a) ** 2 + .15 * ridge)
    return [w * sin(a), y, z + (d + .0013 * ridge) * cos(a), 0xd6a289, shade]
  }, { loop: true })
  neck.finish()
  // Turn the top edge inwards and stitch it against the back of the neck.
  silk.grid(52, 5, (u, v, i, j) => {
    const a = (2 * u - 1) * (PI - Math.asin(.043 / .062))
    const y = 1.489 + .003 * sin(PI * v) - .001 * v
    const thread = [0x728e89, 0xb0bdb0, 0xc4cec1, 0x859898, 0x537379, 0x68848b]
    return [lerp(.062, .042, v) * sin(a), y, .003 + lerp(.063, .046, v) * cos(a),
      thread[j], 1, .15 + u * .15, .044 + .04 * v]
  }, { reverse: true })
  // Each lapel follows the curved chest, including the two folds at the edge.
  for (const side of [-1, 1]) {
    // The white undercollar crosses higher than the jade outer facing.
    const innerEdge = [.032, .026, .017, .005, -.012, -.023, -.036]
    const innerBands = [0x7c9e9f, 0xe3e5d8, 0xf2efdf, 0xd9dfd4, 0xb2c6ba, 0x839f9f]
    silk.grid(5, innerEdge.length - 1, (u, v, i, j) => {
      const [y, width, depth, center] = neckline[j + 3]
      const x = side * (innerEdge[j] + u * min(.041, width - innerEdge[j]))
      const relief = .0025 + .0011 * sin(PI * u) + (side > 0 ? .0015 : 0)
      return [x, y, center - depth * sqrt(max(0, 1 - (x / width) ** 2)) - relief,
        innerBands[i], .92 + .08 * sin(PI * v), .19 + .07 * u, .048 + .21 * v]
    }, {reverse:side > 0})
    const rows = [
      [.043, .017], [.059, .028], [.059, .035], [.046, .038], [.026, .039],
      [.004, side === 1 ? .042 : .032], [-.024, .042], [-.055, .04],
      [-.081, .035], [-.095, .028], [-.104, .027], [-.103, .021]
    ]
    const bands = [0xe4e5d4, 0xb0c7bd, 0x638d93, 0x294d5a, 0x406872, 0xc9d2bb,
      0x86a8a5, 0xdde5d9, 0xc5d5c8, 0x92b2ac, 0x52818a, 0x365864]
    const end = side === 1 ? 11 : 6
    silk.grid(bands.length - 1, end * 3, (u, v, i) => {
      const progress = end * v
      const j = min(end - 1, Math.floor(progress)), t = progress - j
      function curve(col) {
        const a = rows[max(j - 1, 0)][col], b = rows[j][col]
        const c = rows[j + 1][col], d = rows[min(end, j + 2)][col]
        return lerp(b, c, t * t * (3 - 2 * t)) + .5 * t * (1 - t) * lerp(c - a, b - d, t)
      }
      const center = curve(0), w = curve(1)
      const x = side * (center + (2 * u - 1) * w)
      const [y, rx, rz, z] = outline[j].map((value, k) => lerp(value, outline[j + 1][k], t))
      const fold = .007 + .003 * sin(PI * u) + (i === 5 || i === 10 ? .0024 : 0)
      const relief = fold - (side < 0 ? .019 * smooth(4.35, 5.8, progress) : .016 * smooth(8.5, 10, progress))
      return [x, y, z - rz * sqrt(max(0, 1 - (x / rx) ** 2)) - relief - .006 * smooth(2, 5, progress) * (side > 0),
        bands[i], 1, .18 + u * .122, .035 + .224 * v]
    }, { reverse: side === 1 })
  }
  // The back collar turns over the shoulder but stops at the crossed lapels.
  const facingRows = [0, .07, .16, .32, .48, .64, .75, .81, .87, .92, .97, 1]
  const facing = [0x48656b, 0xd0dcc9, 0x547984, 0x608591, 0x729a9f, 0x8db6b6,
    0xaac8be, 0x426674, 0xd9c596, 0x547782, 0xd4e0cd, 0x4e747b]
  silk.grid(52, facingRows.length - 1, (u, _, i, j) => {
    const v = facingRows[j], a = (u * 2 - 1) * (2.28 + .36 * v)
    const tip = smooth(2.12, 2.64, abs(a))
    const reach = .17 + v * (3.83 + .64 * cos(5 * a) + .53 * cos(a) - .74 * tip)
    const k = Math.floor(reach), t = reach - k
    const from = torso(a, k), to = torso(a, k + 1)
    const lip = .007 + .003 * sin(v * PI) + .002 * (j === 8 || j === 10) - .009 * tip
    return [lerp(from[0], to[0], t) + lip * sin(a), lerp(from[1], to[1], t) + .004,
      lerp(from[2], to[2], t) + lip * cos(a), facing[j], .89 + .09 * cos(5 * a), .52 + .46 * u, .03 + .21 * v]
  })
  silk.finish()
  const belt = surface(waist, '束腰', mats.silk)
  belt.loft([[1.117, .143, .105, 0, .83], [1.11, .147, .108, 0, 1.25], [1.104, .146, .107],
    [1.074, .144, .104, 0, .88], [1.036, .151, .114], [1.026, .156, .117, 0, .88],
    [1.017, .158, .119, 0, .69]], 0x2f5863, 48)
  for (const layer of [-1, 1]) {
    const edge = layer === 1
      ? [0x345866, 0xbcd0bd, 0xa4bfb4, 0x7fa6a6, 0x497982, 0x31535b]
      : [0x345365, 0x93b4b1, 0x659499, 0x486f78, 0x6a9699, 0x2b4553]
    belt.grid(48, 5, (u, v, i, j) => {
      const a = TAU * u
      const y = 1.068 + .023 * layer * sin(a + .8) + .028 * (.5 - v)
      const r = .003 * sin(PI * v) + layer * .002
      return [(.152 + r) * sin(a), y, (.113 + r) * cos(a), edge[j]]
    }, { loop: true })
    belt.grid(56, 3, (u, v) => {
      const a = TAU * u, r = .0023 * sin(PI * v)
      const y = 1.068 + layer * .042 - .003 * sin(a) + .007 * (.5 - v)
      return [(.152 - .005 * layer + r) * sin(a), y, (.114 - .005 * layer + r) * cos(a),
        0x9fbfb9, .65 + .35 * sin(PI * v)]
    }, {loop:true})
  }
  // Bind the pleats under the lower welt as the waist turns.
  const edging = [0x35535e,0x528087,0xe2cb94,0xa3c3b5,0x43707a,0x234552]
  belt.grid(64,5,(u,v,i,j)=>{
    const a=TAU*u, puff=.005*sin(PI*v)
    return [(.156+.009*v+puff)*sin(a),1.041-.031*v,(.117+.012*v+puff)*cos(a),edging[j]]
  },{loop:true})
  belt.finish()
  const jewels = surface(waist, '白玉扣与绳结', mats.jade)
  for (const side of [-1, 1]) {
    // A pierced mount follows the angle of the sash. The cabochon sits
    // below the high points of the silver setting.
    jewels.grid(36, 8, (u, v) => {
      const a = u * TAU, r = .027 + .0033 * cos(4 * a) + .0044 * cos(TAU * v)
      const x = r * sin(a), z = .005 * sin(TAU * v)
      return [side * (.11 + .85 * x + .52 * z), 1.062 + 1.11 * r * cos(a),
        side * (-.09 + .52 * x - .85 * z), 0xd3d7c4, .89 + .14 * cos(4 * a)]
    }, {loop:true})
    jewels.oval(side * .11, 1.062, -side * .09, .02, .026, .015, 0x709e98, 20, 12)
    jewels.oval(side * .117, 1.063, -side * .103, .009, .012, .006, 0xc4e0cf)
    jewels.cord([[side * .11, 1.08, -side * .085], [side * .134, 1.076, -side * .067],
      [side * .135, 1.039, -side * .062], [side * .108, 1.043, -side * .083]], .004, 0x455f59)
  }
  jewels.finish()
}

function makePendant(parent, mats) {
  const ornament = joint(parent, -.104, 1.062, .082)
  const thread = surface(ornament.model, '双绦', mats.silk)
  const jewel = surface(ornament.model, '垂玉', mats.jade)
  for (const side of [-1, 1]) {
    thread.cord([[-.104, 1.053, .095], [-.141 + side * .012, 1.016, .119],
      [-.15 + side * .01, .977, .135], [-.15, .947, .14]], .0032, 0x425956)
  }
  jewel.oval(-.15, .95, .141, .01, .014, .01, 0xbdc9b8, 10, 7)
  jewel.grid(32, 9, (u, v) => {
    const r = .024 + .0085 * cos(TAU * v) + .0017 * cos(6 * TAU * u)
    return [-.15 + r * cos(TAU * u), .918 + r * sin(TAU * u),
      .146 + .007 * sin(TAU * v), 0xb0d3c1, .87 + .13 * sin(3 * TAU * u + v)]
  }, { loop: true })
  jewel.cord([[-.15,.94,.149],[-.15,.924,.149],[-.15,.912,.149]],.0018,0xc4c9b2)
  jewel.oval(-.15, .914, .15, .0065, .009, .0065, 0x48797e)
  jewel.oval(-.15, .888, .15, .009, .012, .009, 0x467982, 8, 5)
  jewel.oval(-.15, .872, .151, .012, .015, .012, 0xb2d3c2, 9, 6)
  for (let k = 0; k < 7; k++) {
    const s = (k - 3) / 3
    thread.cord([[-.15 + s * .005, .863, .153], [-.154 + s * .009, .826, .16],
      [-.155 + s * .009, .788, .172], [-.15 + s * .016, .742 + .01 * sin(k * 3), .182]],
    t => .0042 - t * .0028, k % 2 ? 0x254452 : 0x498281, 4, 7)
  }
  jewel.finish()
  thread.finish()
  return ({time, phase, walk, flight, turn}) => {
    ornament.pivot.rotation.x = -.04 - .034 * sin(2 * time) - walk * (.29 - .17 * sin(phase - .5)) - .69 * flight
    ornament.pivot.rotation.z = -.073 + .041 * cos(2.37 * time) - .21 * turn * flight
  }
}

function makeHand(parent, side, mats) {
  const wrist = joint(parent, side * .341, .913, -.102)
  const hand = surface(wrist.model, '指掌', mats.skin)
  // The outer knuckles descend towards the little finger. The fingertips curl
  // inwards in succession, so the relaxed hand reads even in silhouette.
  hand.loft([
    [.972, .025, .03, -.088, .78, .333 * side],
    [.941, .021, .027, -.096, .86, .338 * side],
    [.914, .018, .025, -.102, .93, .341 * side],
    [.892, .019, .03, -.108, .98, .345 * side],
    [.872, .017, .033, -.112, 1, .347 * side],
    [.855, .014, .032, -.114, .9, .346 * side],
    [.849, .01, .027, -.115, .8, .344 * side],
    [.846, .001, .01, -.115, .79, .344 * side]
  ], 0xe2ae91, 16)
  for (let i = 0; i < 4; i++) {
    const x = .348 - .0013 * i
    const y = .863 + .002 * i
    const z = -.139 + i * .0156
    const length = [.065, .071, .067, .055][i]
    const radius = [.0076, .0079, .0073, .0062][i]
    const curl = .016 + .006 * i
    const finger = [
      [0, .88, 0], [.22, 1.01, .005], [.44, .91, .082], [.52, .93, .147],
      [.73, .79, .467], [.81, .78, .573], [.925, .715, .816], [.98, .47, .946], [1, .02, 1]
    ].map(([t, r, bend]) => [
      y - t * length, r * radius, r * radius * .97, z + (i - 1.8) * .0023 * t,
      .88 + .12 * t, side * (x - curl * bend)
    ])
    hand.loft(finger, 0xdca086, 8)
    const tip = finger[6]
    hand.oval(tip[5] + side * .0046, tip[0] + .0032, tip[3], .003, .0047, radius * .47, 0xe7b098, 7, 4)
  }
  hand.cord([[side * .338, .899, -.125], [side * .33, .881, -.14],
    [side * .321, .865, -.151], [side * .315, .849, -.154]],
    t => .0067 + .006 * (1 - t) ** 2, 0xe1a58a, 8, 9)
  hand.oval(side * .315, .849, -.154, .0066, .0067, .0067, 0xdea088, 8, 5)
  hand.finish()
  return wrist.pivot
}

function makeSleeve(parent, side, mats) {
  const {pivot, model} = joint(parent, side * .146, 1.38)
  const cloth = surface(model, '水袖', mats.brocade)
  // Upper arm, elbow and cuff. Extra fabric is gathered beneath the wrist.
  const profile = [
    [1.422, .123, .001, .001, 0], [1.407, .141, .037, .057, 0],
    [1.382, .157, .054, .081, 0], [1.347, .17, .062, .093, .002],
    [1.297, .19, .067, .096, .004], [1.249, .207, .07, .101, .016],
    [1.216, .214, .075, .107, .021], [1.186, .222, .074, .109, .024],
    [1.165, .23, .08, .116, .019], [1.146, .237, .076, .113, .017],
    [1.12, .249, .081, .124, .015], [1.076, .263, .085, .134, .01],
    [1.017, .283, .089, .148, .004], [.97, .299, .093, .164, -.002],
    [.937, .309, .096, .175, -.004], [.931, .311, .097, .176, -.004],
    [.924, .312, .097, .176, -.004], [.918, .312, .097, .176, -.004],
    [.916, .312, .091, .17, -.004], [.92, .313, .079, .158, -.006],
    [.908, .316, .079, .158, -.008], [.885, .321, .081, .164, -.016],
    [.877, .323, .082, .164, -.018], [.874, .323, .079, .161, -.018],
    [.879, .323, .066, .145, -.018], [.937, .299, .055, .123, -.012],
    [.989, .286, .047, .109, -.009], [1.07, .267, .043, .088, .002]
  ]
  const binding = [0x54818a, 0x325e6c, 0xbacdc0, 0xe3e6d2, 0x789b9b, 0x264459,
    0x416779, 0x678d9b, 0xb1c8c5, 0x527e8c, 0x375966, 0x263d4d, 0x36505f, 0x324652]
  const sleeveTint = new THREE.Color(0xcbd9ce), dip = new THREE.Color(0x80b1b4)
  function sleevePoint(u, j) {
    const [y, x, w, d, z] = profile[j]
    const a = TAU * (u - .25)
    const drop = smooth(1.28, .92, y)
    const back = .5 + .5 * cos(a)
    const bunch = Math.exp(-((y - 1.177) ** 2) / .0055)
    const ridge = 5 * a + 4 * y + .68 * sin(2 * a - 7 * y)
    const gathers = .012 * sin(ridge) + .005 * sin(2 * ridge + 1.2) + .003 * sin(9 * a + y * 9)
    const shoulder = smooth(1.422, 1.35, y)
    const fold = gathers * (.28 * shoulder + 1.01 * drop) + .0086 * sin(a * 3 + y * 62) * bunch
    const dye = smooth(1.35, .924, y + .019 * sin(3 * a))
    const shade = j < 14 ? sleeveTint.clone().lerp(dip, dye) : binding[j - 14]
    const value = .9 + .11 * sin(a) + fold * 11 - .074 * drop * cos(a) - .14 * bunch * back
    const reveal = smooth(.926, .877, y) * (j >= 19 ? 1 : 0)
    return [side * (x + (w + fold + .012 * drop) * sin(a) - drop * .019 * cos(a)),
      y - drop * (.079 * cos(a) + .148 * back ** 3 + .016 * sin(3 * a + .5))
        + .01 * shoulder * sin(a * 2 + y * 13) - reveal * (.011 + .017 * back),
      z + (d + fold + .012 * drop) * cos(a) + drop * (.041 * back - .031), shade, value,
      .502 + u * .492, .358 + (1.422 - y) * 1.125]
  }
  const sleeveColumns=60
  cloth.grid(sleeveColumns, profile.length - 1, (u, v, i, j) => sleevePoint(u, j), { reverse: side < 0 })
  // Petal-shaped shoulder facings, cut along the same grain as the sleeve.
  // The turned edge has a narrow brass thread between two pale silk welts.
  const rows = [0, .1, .21, .32, .43, .54, .65, .74, .81, .85, .9, .93, .96, .99, 1]
  const piping = [0x476f78, 0x93b4ad, 0xe2d196, 0x3c636b, 0xd7e4d3, 0x97bab3, 0x446871]
  const yoke = new THREE.Color(0x537d85), tip = new THREE.Color(0xafd2ca)
  cloth.grid(sleeveColumns, rows.length - 1, (u, _, i, j) => {
    const a = TAU * (u - .25), v = rows[j]
    const scallop = .5 + .5 * cos(4 * a)
    const reach = (3.73 + 1.45 * scallop + .75 * sin(a)) * v + .1
    const section = Math.floor(reach), t = reach - section
    const from = sleevePoint(u, section), to = sleevePoint(u, section + 1)
    const lip = .005 + .008 * v + .004 * sin(PI * v) + .003 * (j === 10 || j === 12)
    const x = lerp(from[0], to[0], t) + side * sin(a) * lip
    const y = lerp(from[1], to[1], t) + .006 * (1 - v)
    const z = lerp(from[2], to[2], t) + cos(a) * lip
    const tone = j < 8 ? yoke.clone().lerp(tip, v * .84) : piping[j - 8]
    return [x, y, z, tone, .96 + .12 * sin(a) + .1 * scallop, .515 + .46 * u, .025 + .27 * v]
  }, {reverse: side < 0})
  cloth.loft([[1.083, .039, .046, -.035, .65, side * .279], [.976, .035, .043, -.078, .7, side * .319],
    [.923, .034, .038, -.097, 1, side * .34], [.905, .038, .04, -.101, .93, side * .342]], 0xe3e3d5)
  const geometry = cloth.finish(true)
  const pos = geometry.attributes.position
  const rest = pos.array.slice()
  const elbow = joint(model, 0, 1.159, .016)
  const wrist = makeHand(elbow.model, side, mats)
  const sleeve = fabricMotion(rest.length)
  const gravity = new THREE.Vector3()
  const inverse = new THREE.Quaternion()
  const cuff = new THREE.Vector3()
  return ({time, step, walk, run, flight, turn, launch, ritual, pose, breeze, ride}) => {
    const arm = side > 0 ? pose.right : pose.left
    // Compensate for the short shoulder-to-wrist distance on this rig. The
    // neutral take carries its right arm closer to the body than its left.
    const swing = arm.swing * (1 + walk * (side > 0 ? .29 + .37 * run : .18 * run))
    const forward = clamp(.5 + swing * 1.75)
    let bend = .15 + arm.bend + walk * (.064 + run * .727) + .052 * flight
    pivot.rotation.x = -.106 + (.052 - .038 * walk) * side + swing - pose.chestPitch +
      (.012 - .171 * run) * walk + .166 * flight + .014 * sin(time * 1.83 + side) * (1 - .85 * walk)
    pivot.rotation.y = side * walk * (.11 + .32 * run) * forward
    pivot.rotation.z = side * (-.081 + arm.spread + walk * (.032 + .049 * run) +
      .131 * flight + .012 * sin(time * 1.87) * (1 - .7 * walk)) + turn * flight * .1
    wrist.rotation.set(-.12 - .19 * bend + .09 * run * walk * forward + arm.wrist,
      side * (.12 + .21 * flight + .13 * run * walk), -side * (.11 + .21 * arm.swing))
    pivot.rotation.x+=ride*(.63+side*.081+.042*sin(time*1.9+side)-turn*.114)
    pivot.rotation.z+=ride*side*(.19+.085*side*turn)
    bend+=ride*(.24+.06*side-.045*cos(time*1.9))
    if (launch) {
      const {gather, call, coil, balance, vault, touch} = launch
      if (side > 0) {
        // Gather the right hand at the chest, then cast out and guide it down.
        pivot.rotation.x += .62 * gather + .42 * call - .39 * coil + .17 * balance
        pivot.rotation.z += 1.21 * call + .82 * balance - .12 * touch
        bend += 1.09 * gather + .26 * call + .17 * balance
        wrist.rotation.x += .75 * gather - .4 * call
        wrist.rotation.y -= 1.04 * call + .63 * balance
        wrist.rotation.z += .26 * call
      } else {
        pivot.rotation.x += .26 * gather - .64 * coil - .38 * balance
        pivot.rotation.z -= .26 * call + .72 * balance + .34 * vault
        bend += .62 * gather + .23 * vault
        wrist.rotation.x -= .31 * balance
        wrist.rotation.y += .58 * balance
      }
    }
    if (ritual) {
      const {reach, draw, push, awe, gust, pass} = ritual
      pivot.rotation.x += 1.34 * reach - .44 * draw + .35 * push
      pivot.rotation.z += side * (.035 * reach + .38 * awe + .16 * pass + .18 * gust)
      pivot.rotation.y += side * .12 * reach
      bend += .37 * reach + .48 * draw - .38 * push
      if (side > 0) {
        pivot.rotation.x += .86 * awe + .23 * gust
        pivot.rotation.y -= .46 * awe
        bend += .98 * awe
      }
      wrist.rotation.x -= .28 * reach
      wrist.rotation.y -= side * .31 * reach
    }
    elbow.pivot.rotation.x = bend
    const c = cos(bend) - 1, s = sin(bend)
    // The wrist follows the actor. The hanging cuff follows gravity, even
    // when the arm comes up to ring the bell or during the sword call.
    pivot.getWorldQuaternion(inverse)
    gravity.set(0, -1, 0).applyQuaternion(inverse.invert())
    cuff.set(side * .16, -.49, -.09).applyQuaternion(pivot.quaternion)
    const ease = pose.chestRoll + .17 * turn
    const wind = .028 * sin(2.67 * time + side) + .055 * walk + .103 * run + flight * .193
    sleeve.row(step, 15.8 + .68 * side, .57)
    for (let i = 0; i < rest.length; i += 3) {
      const y = rest[i + 1] - 1.159, z = rest[i + 2] - .016
      const weight = smooth(.086, -.083, y)
      const loose = smooth(-.103, .123, z - .19 * y) * smooth(.038, -.28, y)
      const ripple = sin(3.66 * time + y * 14 + side - z * 13) * (.011 + .012 * walk + .034 * flight)
      const trail = loose * (.77 + .3 * smooth(-.25, -.51, y))
      const sag = .153 * trail
      const dx = trail * (.43 * cuff.x + .16 * ease)
      const dy = trail * .27 * (cuff.y + .49)
      const dz = trail * (.86 * cuff.z - .11 * s)
      const flow = trail * (wind + .72 * breeze.z)
      const dragX = sleeve.follow(i, dx + gravity.x * sag + trail * (breeze.x + ripple)) - dx
      const dragY = sleeve.follow(i + 1, dy + gravity.y * sag + flow * .36) - dy
      const dragZ = sleeve.follow(i + 2, dz + flow + gravity.z * sag) - dz
      pos.array[i] = rest[i] + dragX
      pos.array[i + 1] = rest[i + 1] + weight * (c * y - s * z) + dragY + trail * (.094 + .51 * ripple)
      pos.array[i + 2] = rest[i + 2] + weight * (s * y + c * z) + dragZ
    }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
  }
}

// Both ankles have to be placed before the pelvis can follow the supporting
// foot. Keep this offset local to the skeleton so it never moves the camera.
export function makeFooting(hips, legs) {
  const inversePelvis = new THREE.Matrix4()
  let compression = 0, sink = 0
  return function settle(motion) {
    let support = 0, elevation = 0, extension = 0
    for (const leg of legs) {
      support += leg.support
      elevation += leg.support * leg.level
      const horizontal = leg.ankle.z
      const span = sqrt(max(.15, .782 ** 2 - horizontal * horizontal))
      const excess = .91 + hips.position.y - leg.ankle.y - span
      extension = max(extension, leg.support * excess)
    }
    const grounded = motion.groundAt && !motion.launch && !motion.ride
    const weight = grounded ? motion.walk * (1 - .77 * motion.run) * (1 - motion.mount) : 0
    const height = elevation / max(.55, support)
    const target = THREE.MathUtils.clamp(.19 * height - .42 * extension, -.067, .028)
    compression = weight ? lerp(compression, target, 1 - Math.exp(-21 * motion.step)) : 0
    sink = weight ? lerp(sink, compression, 1 - Math.exp(-13 * motion.step)) : 0
    hips.position.y += weight * sink
    hips.updateMatrix()
    inversePelvis.copy(hips.matrix).invert()
    for (const leg of legs) leg.bend(hips.matrix, inversePelvis, motion.walk)
  }
}

export function makeLeg(parent, mats, side, street = false) {
  const foot = joint(parent, 0, .139)
  const cloth = surface(foot.model, street ? '绑腿与布鞋' : '云头履', mats.silk)
  cloth.loft([[.179, .041, .044], [.164, .045, .047], [.157, .043, .046],
    [.129, .044, .048], [.109, .043, .048], [.079, .043, .047]], street ? 0xbbaa8c : 0xd4d7c8, 16)
  cloth.loft([[.122, .04, .05], [.102, .045, .064, -.01],
    [.075, .047, .098, -.035], [.064, .05, .118, -.048], [.042, .051, .127, -.056],
    [.02, .05, .127, -.056], [.017, .05, .127, -.056]], street ? 0x312d2c : 0xd5d6c8, 24)
  cloth.loft([[.023, .051, .128, -.056], [.018, .052, .129, -.056],
    [.004, .051, .128, -.056], [0, .048, .123, -.056], [0, .001, .001, -.056]], street ? 0x948572 : 0x465958, 24)
  cloth.loft([[.0645, .0505, .1183, -.048], [.063, .051, .1194, -.0486],
    [.059, .0514, .121, -.05]], street ? 0x6d6355 : 0x89a59c, 24)
  for (const direction of [-1, 1]) {
    cloth.grid(20, 2, (u, v) => {
      const a = TAU * u
      const y = .138 + .016 * direction * sin(a - .61) + .011 * (.5 - v)
      const trim = .0007 * direction + .001 * sin(PI * v)
      return [(.046 + trim) * sin(a), y, (.05 + trim) * cos(a), direction === 1 ? 0xb5baaa : 0xebebdf]
    }, { loop: true })
  }
  cloth.finish()
  const legs = surface(parent, '绫裤', mats.silk)
  const rings = [[.91, .073], [.71, .067], [.515, .055], [.46, .054], [.365, .052],
    [.273, .044], [.206, .039], [.16, .038], [.131, .036], [.084, .035]]
  legs.loft(rings.map(([y, r]) => [y, r, r * 1.06]), street ? 0x454046 : 0x81979b, 14)
  const geometry = legs.finish(true)
  const pos = geometry.attributes.position
  const rest = pos.array.slice()
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3()
  const leg = {place, bend, knee, ankle, heel: new THREE.Vector3(), toe: new THREE.Vector3(), grade: 0, level: 0, support: 0}
  let flatX = 0, flatZ = 0, yaw = 0, correctionX = 0, correctionZ = 0, twist = 0
  let planted = false
  let tread = null

  function place({cycle, stride, walk, run, mount, travel, groundAt, floor, brake, launch, pose, ride, placement}) {
    // One cycle goes from heel strike to the next strike of this foot. The
    // overlap between the two stance intervals becomes a flight gap at speed.
    const t = (cycle + (side < 0 ? .5 : 0)) % 1
    const footfall = side > 0 ? pose.right : pose.left
    const contact = lerp(.595, .341, run)
    const swing = max(0, (t - contact) / (1 - contact))
    const targetX = side * (.083 - (.019 + .014 * run) * walk + .016 * walk * sin(PI * swing))
    const targetZ = stride * (footfall.sole - lerp(.248, .122, run))
    const targetYaw = side * (-.083 + .045 * walk)

    // Transform last frame's support point into the new body frame. The
    // bounds let a sharp reversal pivot the feet instead of crossing the legs.
    if (planted && t < contact && walk > 0) {
      const x = travel.c * flatX + travel.s * flatZ - travel.x
      const z = travel.c * flatZ - travel.s * flatX - travel.z
      correctionX = THREE.MathUtils.clamp(x - targetX, -.044, .044)
      correctionZ = THREE.MathUtils.clamp(z - targetZ, -.125, .125)
      twist = THREE.MathUtils.clamp(yaw + travel.angle - targetYaw, -.24, .24)
    } else if (t < contact || !walk) {
      correctionX = correctionZ = twist = 0
    }
    planted = t < contact && walk > 0
    const lock = (1 - smooth(0, .83, swing)) * smooth(.06, .67, walk)
    flatX = targetX + lock * correctionX
    flatZ = targetZ + lock * correctionZ
    yaw = targetYaw + lock * twist

    // Pivot about the sole's heel and toe while they are in contact. A
    // separate clearance arc lets the heel fold up underneath the skirt.
    let pitch = .88 * footfall.pitch
    let lift = footfall.clearance * (.066 + .148 * run) * smooth(0, .1, swing) * (1 - smooth(.9, 1, swing))
      + brake * smooth(.07, .22, abs(flatZ)) * .038
    let grade = 0, bank = 0, height = 0, shiftX = 0, shiftZ = 0
    let slope = 0
    if (groundAt && mount < 1) {
      const angle = parent.rotation.y
      const x = parent.position.x + cos(angle) * flatX + sin(angle) * flatZ
      const z = parent.position.z - sin(angle) * flatX + cos(angle) * flatZ
      const c = cos(angle + yaw), s = sin(angle + yaw)
      const toe = groundAt(x - .179 * s, z - .179 * c) - floor
      const heel = groundAt(x + .067 * s, z + .067 * c) - floor
      const across = groundAt(x + .052 * c, z - .052 * s) - groundAt(x - .052 * c, z + .052 * s)
      grade = THREE.MathUtils.clamp(Math.atan((toe - heel) / .246), -.56, .56)
      bank = THREE.MathUtils.clamp(Math.atan(across / .104), -.29, .29)
      height = THREE.MathUtils.clamp(lerp(toe, heel, .179 / .246), -.22, .22)
      slope = grade
      const scale = parent.scale.x
      const middle = parent.position.x + scale * (x - parent.position.x - .056 * s)
      // Choose the next stone during the swing, then retain it all the way
      // through toe-off. A foot spans .246 m on a .385 m tread.
      if (abs(z) < 2.25 && abs(middle) < 10.23 && !launch) {
        const windup = smooth(0, .32, swing) * (1 - smooth(.48, .93, swing)) * smooth(0, .5, walk)
        const prediction = swing > .48 ? (1 - t + footfall.sole) * stride : 0
        const landing = middle - sin(angle) * prediction * scale
        if (windup > .97 || tread === null || abs(landing - tread) > .32) {
          tread = (Math.floor(landing / treadWidth) + .5) * treadWidth
        }
        const seat = (1 - windup) * (1 - smooth(9.99, 10.22, abs(middle)))
        const adjust = THREE.MathUtils.clamp(tread - middle, -.145, .145) * seat / scale
        shiftX = cos(angle) * adjust
        shiftZ = sin(angle) * adjust
        const stone = archLevel(THREE.MathUtils.clamp(tread, -10, 10))
        height = lerp(height, (stone - parent.position.y + .002) / scale, seat)
        grade *= 1 - seat
        bank *= 1 - seat
        pitch *= 1 - .64 * seat
        lift += (.062 + .242 * abs(slope)) * windup * walk
      } else tread = null
    } else tread = null
    leg.level = height
    leg.support = smooth(0, .094, t) * (1 - smooth(contact - .15, contact, t))
    leg.grade = slope
    const pivot = swing ? lerp(-.179, .067, smooth(-.2, .06, pitch)) : pitch < 0 ? -.179 : .067
    const angle = pitch + grade
    const dx = .139 * sin(bank)
    const dz = .139 * cos(bank) * sin(angle) + pivot * (cos(grade) - cos(angle))
    const dy = .139 * cos(bank) * cos(angle) + pivot * (sin(angle) - sin(grade))
    ankle.set(lerp(flatX + shiftX + cos(yaw) * dx + sin(yaw) * dz, side * .044, mount),
      lerp(height + lift + dy, .139, mount), lerp(flatZ + shiftZ - sin(yaw) * dx + cos(yaw) * dz, side * .161, mount))
    let tuck = 0
    if (launch) {
      // Plant the leading foot first. The trailing toe follows after the apex.
      const t = launch.time
      tuck = side < 0 ? smooth(.56, .85, t) - smooth(.87, 1.075, t)
        : smooth(.675, .934, t) - smooth(.974, 1.16, t)
      ankle.y += tuck * (side < 0 ? .198 : .16)
      ankle.z += tuck * (side < 0 ? -.152 : .225)
    }
    if (placement) {
      ankle.x += placement.x
      ankle.y += placement.lift
      ankle.z += placement.z
      yaw += placement.turn
    }
    ankle.x=lerp(ankle.x,side*.69,ride)
    ankle.y=lerp(ankle.y,.56,ride)
    ankle.z=lerp(ankle.z,-.045,ride)
    foot.pivot.position.copy(ankle)
    foot.pivot.rotation.set(angle * (1 - mount) - tuck * (side < 0 ? .21 : .78),
      lerp(yaw, -side * .253, mount), bank * (1 - mount), 'YXZ')
  }

  function bend(pelvis, inversePelvis, walk) {
    // Two links in the sagittal plane. Soften full extension to avoid a
    // knee snap on contact, especially on the sloping approaches to bridges.
    hip.set(side * .074, .91, 0).applyMatrix4(pelvis)
    const drop = hip.y - ankle.y, reach = ankle.z - hip.z
    const span = Math.hypot(drop, reach)
    const along = (span * span + .417 ** 2 - .357 ** 2) / (2 * span)
    const flex = .417 ** 2 - along * along
    const bend = sqrt(.00084 + .5 * (flex + sqrt(flex * flex + .000008))) - .014 * (1 - walk)
    knee.set(lerp(hip.x, ankle.x, .54), hip.y - (along * drop + bend * reach) / span,
      hip.z + (along * reach - bend * drop) / span)
    for (let i = 0; i < rest.length; i += 3) {
      const y = rest[i + 1]
      const end = y > .493 ? hip : ankle
      const weight = clamp((y - .493) / (y > .493 ? .417 : -.354))
      const cuff = min(0, y - .139)
      pos.array[i] = rest[i] + lerp(knee.x, end.x, weight)
      pos.array[i + 1] = lerp(knee.y, end.y, weight) + cuff * cos(foot.pivot.rotation.x)
      pos.array[i + 2] = rest[i + 2] + lerp(knee.z, end.z, weight) + cuff * sin(foot.pivot.rotation.x)
    }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
    const rotation = foot.pivot.quaternion
    leg.heel.set(0, -.122, .063).applyQuaternion(rotation).add(ankle).applyMatrix4(inversePelvis)
    leg.toe.set(0, -.091, -.163).applyQuaternion(rotation).add(ankle).applyMatrix4(inversePelvis)
    knee.applyMatrix4(inversePelvis)
    ankle.applyMatrix4(inversePelvis)
  }
  return leg
}

// Project the lining onto a soft envelope over the shin and the turning
// shoe. Only the folds near a contact are lifted by it. The opposite edge
// is free to fall, rather than stretching the whole hem to clear a heel.
export function legSurface(leg, x, y, normal) {
  const {knee, ankle} = leg
  const shoe = normal > 0 ? leg.heel : leg.toe
  const t = clamp((knee.y - y) / max(.065, knee.y - ankle.y))
  const across = x - lerp(knee.x, ankle.x, t)
  const above = max(0, y - knee.y)
  const shin = normal * lerp(knee.z, ankle.z, t) + .087 - 4.7 * across * across - 2.9 * above * above
  const side = x - shoe.x
  const height = max(0, y - shoe.y - .012)
  const boot = normal * shoe.z + .043 - 4.3 * side * side - 5.2 * height * height
  return max(shin, boot)
}

function makeSkirt(parent, mats) {
  const cloth = surface(parent, '雾蓝百褶与双层裙裾', mats.brocade)
  const weights = []
  const lining = []
  const columns = 116
  const levels = [0, .033, .09, .15, .22, .29, .37, .45, .53, .61, .68, .75, .81, .87, .91, .94, .962, .971, .98, .993, 1]
  const celadon = new THREE.Color(0xc2d3c7), horizon = new THREE.Color(0x77a5ad)
  const binding = [0x709aa1, 0x3d6978, 0x70949a, 0xd2dfcd, 0xb7cac3]
  // The two outer panels overlap at the hips, then open over the blue pleats.
  function panel(center, layer, segments) {
    return cloth.grid(segments, levels.length - 1, (u, _, i, j) => {
      const v = levels[j]
      const spread = layer ? 1.72 - .67 * smooth(.09, .85, v) : PI
      const a = center + (2 * u - 1) * spread + .08 * sin(3 * v + center) * v
      const sx = sin(a), cz = cos(a)
      const back = (cz + 1) * .5
      const wave = a * 13 - .59 * sin(4 * v + a * 2) + .29 * sin(8 * v + a)
      const fold = sin(wave) + .49 * sin(1.95 * wave + a * .65) + .41 * sin(a * 7 - 5 * v)
      const pinTuck=sin(2*wave+.31*sin(a*5+v*7))*.0036*smooth(.2,.87,v)
      const ridges = ((.005 + .028 * v) * fold + pinTuck) * (layer ? .79 : .94)
      const volume = .032 * sin(PI * min(1, 3.7 * v) * .5) + .134 * pow(v, 1.67) - .01 * smooth(.087, 0, v)
      const extra = layer * (.005 + .004 * smooth(.05, .11, v) + .044 * v)
      const x = (.132 + volume + ridges + extra + (1 - layer) * .028 * sx ** 4 * v * v) * sx
      const z = (.094 + volume + ridges + extra + .038 * v) * cz
      const edge = abs(2 * u - 1)
      const y = 1.064 - v * (.894 + .05 * back) + pow(v, 3) * (.012 * sin(7 * a)
        + .009 * sin(11 * a + 2) + layer * (.029 + .096 * edge ** 3))
      const depth = smooth(.43, .99, v + .043 * sin(a * 4) + .073 * edge)
      let color = layer ? celadon.clone().lerp(horizon, depth) : 0x527486
      if (layer && j >= 16) color = binding[j - 16]
      else if (layer && (i === 0 || i === segments)) color = 0x37636f
      else if (layer && (i === 1 || i === segments - 1)) color = 0xd8e3d3
      else if (!layer && j === 17) color = 0x96b7bd
      else if (!layer && j >= 19) color = 0x426070
      const shade = (.8 + .176 * fold + .17 * v) * (layer ? 1 : .89)
      const panelWeight = smooth(.06, .64, abs(cz))
      weights.push(v, sx, cz, back, layer, panelWeight, sin(wave), cos(wave), i)
      if (layer) {
        const column = ((a - .08 * sin(3 * v) * v) / TAU + 1.5) % 1 * columns
        const lo = Math.floor(column)
        lining.push(3 * (j * columns + lo), 3 * (j * columns + (lo + 1) % columns), column - lo)
      }
      return [x, y, z, color, shade, layer ? .012 + u * .466 : .17 + .11 * u,
        layer ? .016 + v * .965 : .062 + .19 * v]
    }, { loop: !layer })
  }
  panel(0, 0, columns)
  const liningLength = 3 * columns * levels.length
  const segments = 78
  const backStart = panel(0, 1, segments)
  const frontStart = panel(PI, 1, segments)
  // Cut the short, scalloped overskirt on the same pleats. Bind each point
  // between two vertices down one pleat, after knee and saddle correction.
  const flounces = []
  const facing = new THREE.Color(0x65979f), wash = new THREE.Color(0xb8d7cb)
  const welts = [0x7ba5a6, 0x365f70, 0x6f9899, 0xe1cd9d, 0x58808b, 0xc2dace, 0x426573]
  const drops = [0, .12, .24, .36, .48, .6, .7, .79, .86, .89, .92, .94, .96, .985, 1]
  const baseLength = weights.length / 9
  for (const start of [backStart, frontStart]) {
    cloth.grid(segments, drops.length - 1, (u, _, i, j) => {
      const edge = abs(2 * u - 1), drop = drops[j]
      const arc = smooth(.03, .94, edge)
      const cut = .174 + .37 * arc + .029 * cos(4 * PI * edge) - .043 * edge ** 10
      const v = drop * cut * (start === frontStart ? .78 : 1)
      let row = 0
      while (levels[row + 1] < v) row++
      const a = start + row * (segments + 1) + i
      const t = (v - levels[row]) / (levels[row + 1] - levels[row])
      const sx = weights[9 * a + 1], cz = weights[9 * a + 2]
      const fold = weights[9 * a + 6]
      const gap = .001 + smooth(.02, .137, v) * (.002 + drop * (.013 + .023 * arc + .006 * fold))
        + .004 * (j === 11 || j === 13)
      flounces.push({source: a * 3, t, x: sx * gap, z: cz * gap, gap})
      const shade = j < 8 ? facing.clone().lerp(wash, smooth(0, .86, drop)) : welts[j - 8]
      return [0, 0, 0, shade, .88 + .14 * fold + .09 * drop, .018 + .451 * u, .02 + .57 * drop]
    })
  }
  const geometry = cloth.finish(true)
  const pos = geometry.attributes.position
  const rest = pos.array.slice(0, baseLength * 3)
  // The cloth is pushed immediately by the advancing knee or the lifting
  // heel. As the foot leaves, the pleats take a moment to fall back together.
  const panels = [-1, 1].map(() => ({front: 0, rear: 0, knee: 0, heel: 0}))
  const drapeMotion = fabricMotion(rest.length)
  return ({time, step, walk, run, flight, turn, phase, bob, legs, brake, launch, pose, breeze,ride}) => {
    const drive = walk * (.55 + run * .45)
    const incline = .5 * (legs[0].grade + legs[1].grade) * (1 - flight)
    const sway = .64 * pose.shift
    const reach = max(walk, launch ? launch.spread : 0)
    for (let j = 0; j < 2; j++) {
      const {knee, ankle, grade} = legs[j]
      const panel = panels[j]
      const front = max(-knee.z - .081, -.9 * ankle.z - .179) + .158 * max(0, grade) + .071 * abs(turn)
      const rear = ankle.z - .159 + .13 * max(0, -grade) + .09 * (brake + smooth(.29, .51, ankle.y))
      panel.front = reach ? max(0, front, panel.front * Math.exp(-step * 14)) : 0
      panel.rear = reach ? max(0, rear, panel.rear * Math.exp(-step * 15)) : 0
      panel.knee = max(.31, 1.056 - knee.y)
      panel.heel = max(.45, .982 - ankle.y)
    }
    const [left, right] = panels
    for (let i = 0, k = 0; i < rest.length; i += 3, k += 9) {
      const v = weights[k], sx = weights[k + 1], cz = weights[k + 2], back = weights[k + 3], layer = weights[k + 4]
      const fall = v * v
      // Each row is attached more loosely towards the hem. The light outer
      // panels turn later and travel farther than the heavier blue pleats.
      if (weights[k + 8] === 0) {
        const frequency = lerp(47, layer ? 11.6 : 17.8, smooth(.04, 1.07, v))
        drapeMotion.row(step, frequency, layer ? .57 : .72)
      }
      const billow = sin(time * 2.53 - 4.4 * v + sx * 1.7) + .46 * sin(time * 4.1 - 8 * v + cz * 5)
      const stride = -sin(phase - .44 * v) * sx
      const trail = (flight + drive * .25) * back * back * fall
      const lift = flight * fall * (.034 + back * (.25 + layer * .184))
      const drift = flight * v * (.148 + .53 * fall) * (.021 + (1.02 + layer * .44) * back)
      const fromLeft = cz < 0 ? left.front * smooth(.064, left.knee, v) : left.rear * smooth(.187, left.heel, v)
      const fromRight = cz < 0 ? right.front * smooth(.064, right.knee, v) : right.rear * smooth(.187, right.heel, v)
      const taper = cz < 0 ? 1 - .257 * smooth(.68, .995, v) : 1 - .263 * smooth(.79, 1, v)
      const push = max(fromLeft * (.981 - .32 * sx), fromRight * (.981 + .32 * sx)) * weights[k + 5] * reach * taper
      const edge = layer * smooth(.41, .86, abs(sx))
      const loose = fall * (.74 + .35 * layer + .38 * edge)
      const pulse = sin(phase - 4.1 * v + cz + .31 * layer) * walk
      const gust = sin(5.4 * time - 8.4 * v + 3.3 * sx + .68 * layer)
      const ripple = .58 * billow + .57 * pulse + .61 * gust
      const curl = loose * (.014 + .038 * drive + .042 * flight) * ripple
      const fold = (.011 + .023 * drive + .025 * flight) * v *
        (weights[k + 6] * ripple + weights[k + 7] * (pulse + .48 * billow))

      // Solve in the waist's moving frame. Subtracting the instantaneous
      // waist position from its filtered position gives the cloth inertia.
      const twist = (pose.twist + breeze.twist) * v
      const anchorX = v * (pose.shift + pose.roll * (.91 - rest[i + 1])) + rest[i + 2] * twist
      const anchorZ = -rest[i] * twist
      // A stretched hem loses width across the hips. Folds travel down the
      // fabric, rolling away from the ankle before settling under gravity.
      const spread = drive * (.012 * layer - .024 * v) - .022 * flight
      const side = sway * v + fall * (.023 * billow + sx * spread) + sx * drive * .016 * sin(PI * v)
      const sideWind = loose * (breeze.x - turn * (.051 * walk + .236 * flight))
      const tail = loose * ((.027 + .073 * layer) * drive + .024 * walk + breeze.z) * (.17 + .83 * back)
      const gather = walk * smooth(.39, .98, v) * sx * sin(phase - 2.2 * v + 1.87 * cz)
      const flutter = gather * (.03 + .022 * run + .019 * layer) + .59 * curl
      const rise = lift + (.068 + layer * .059) * trail * gust + fall * (
        drive * (.054 + .038 * run + .024 * cos(phase * 2 - 2 * v) + .047 * abs(stride)) +
        push * (.196 + .11 * back) + .038 * drive * back + flutter + .023 * edge * pulse)
      const behind = drift + tail + fall * (drive * (.061 * stride - .014 * cz) + flight * (.026 * sx - .021))
      const normal = cz < 0 ? -1 : 1
      const dx = drapeMotion.follow(i, anchorX + side + sideWind + curl) - anchorX
      const dy = drapeMotion.follow(i + 1, rise + bob * fall) - bob * fall
      const dz = drapeMotion.follow(i + 2, anchorZ + behind + normal * push + .59 * curl) - anchorZ
      // A knee pushes the cloth out immediately. Release it gradually after
      // toe-off so the fabric cannot snap back through the other leg.
      const contact = normal * max(normal * dz, push - .026 - .11 * (1 - weights[k + 5]))
      pos.array[i] = rest[i] + dx + sx * fold
      const clearance = max(0, -incline * (rest[i + 2] + dz))
      pos.array[i + 1] = max(.039 + clearance - bob, rest[i + 1] + dy + .38 * fold)
      pos.array[i + 2] = rest[i + 2] + contact + cz * fold
      if(ride){
        const spread=ride*smooth(.02,.74,v)
        pos.array[i]+=sx*spread*.42
        pos.array[i+1]+=spread*(.58-.19*abs(sx))
        pos.array[i+2]+=spread*(.13+.26*back)
      }
      if (!layer) {
        if (v > .12 && reach > 0) {
          const x = pos.array[i], y = pos.array[i + 1]
          const surface = max(legSurface(legs[0], x, y, normal), legSurface(legs[1], x, y, normal))
          const overlap = surface - normal * pos.array[i + 2]
          const weight = smooth(.12, .37, v) * smooth(.07, .49, abs(cz)) * smooth(0, .48, reach)
          pos.array[i + 2] += weight * normal * .5 * (overlap + sqrt(overlap * overlap + .0009))
        }
        continue
      }
      // Each point on the over-robe has a corresponding point on the blue
      // lining. Preserve a small air gap as it slides over the bent knee.
      const index = i - liningLength
      const a = lining[index], b = lining[index + 1], t = lining[index + 2]
      const innerX = lerp(pos.array[a], pos.array[b], t)
      const innerY = lerp(pos.array[a + 1], pos.array[b + 1], t)
      const innerZ = lerp(pos.array[a + 2], pos.array[b + 2], t)
      const gap = .008 + .041 * smooth(.05, .72, v)
      const slack = min(1, .25 + .26 * v + .46 * flight)
      const moveX = lerp(sx * gap, pos.array[i] - innerX, slack)
      const moveY = lerp(-.005 * v, pos.array[i + 1] - innerY, slack)
      const spacing = gap + max(0, -moveY) * 1.64 + max(0, -sx * moveX) * .72
      pos.array[i] = innerX + moveX
      pos.array[i + 1] = innerY + moveY
      pos.array[i + 2] = innerZ + normal * max(spacing, normal * (pos.array[i + 2] - innerZ))
    }
    const rowStride = 3 * (segments + 1)
    let target = rest.length
    for (const {source, t, x, z, gap} of flounces) {
      const next = source + rowStride
      const lift = .09 + ride * .77 + flight * (z > 0 ? .84 : .14)
      pos.array[target++] = lerp(pos.array[source], pos.array[next], t) + x
      pos.array[target++] = lerp(pos.array[source + 1], pos.array[next + 1], t) + gap * lift
      pos.array[target++] = lerp(pos.array[source + 2], pos.array[next + 2], t) + z
    }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
  }
}

export function makeFace(parent, mats, portrait) {
  const face = surface(parent, '面容', mats.skin)
  const eyes = surface(parent, '眼睑与瞳仁', mats.features)
  const hero = !portrait
  const male = portrait?.male ?? Boolean(portrait?.cap || portrait?.beard)
  const young = hero || portrait?.faceAge === 'young'
  const old = portrait?.faceAge === 'old'
  const complexion = new THREE.Color(portrait?.skin ?? 0xe3b29c)
  const seed = portrait?.faceSeed ?? complexion.getHex()
  const vary = n => hero ? 0 : sin((seed + .37) * (n * 1.47 + .68) + n * 4.1)
  const jawWidth = .16 * male + .043 * old - .055 * hero + .11 * vary(1)
  const cheekWidth = .021 * male + .027 * young - .038 * old + .043 * vary(2)
  const chin = .005 * male + .002 * old + .005 * vary(3)
  const noseWidth = 1 + .19 * male + .094 * old + .103 * vary(4)
  const noseHeight = 1 + .18 * male + .13 * old - .09 * young + .15 * vary(5)
  const eyeLevel = 1.6117 - .0017 * old + .0014 * vary(6)
  const eyeStart = .0132 + .0011 * male + .0017 * vary(7)
  const eyeSpan = .0344 - .0017 * male - .0008 * old + .0018 * hero + .0024 * vary(8)
  const eyeTilt = .0024 - .0014 * male - .003 * old + .0008 * hero + .0021 * vary(9)
  const aperture = 1 + .107 * young - .124 * male - .166 * old + .087 * vary(10)
  const iris = .0071 + .00048 * young - .00049 * old - .00029 * male
  const eyeCentre = eyeStart + .474 * eyeSpan
  const browLift = .0038 - .0005 * male + .0012 * old + .0012 * vary(11)
  const lipWidth = .0201 + .0027 * male + .0024 * old + .0025 * vary(12)
  const smile = hero ? .0027 : .00118 - .00058 * male - .00049 * old + .00162 * vary(13)
  const lipHeight = 1 - .13 * male - .23 * old + .096 * vary(14)
  const lipLine = 1.5595 - .0014 * male + .0011 * vary(15)
  const irisPatches = []
  const profile = [
    [1.718, .001, .001, .012], [1.703, .045, .056, .013], [1.68, .065, .081, .007],
    [1.658, .074, .09, .003], [1.636, .077, .094, .001], [1.613, .077, .093, 0],
    [1.598, .077, .095, 0], [1.581, .073, .093, -.002], [1.566, .068, .087, -.008],
    [1.548, .06, .074, -.019], [1.536, .048, .057, -.036], [1.524, .033, .04, -.052],
    [1.516, .021, .028, -.06], [1.513, .01, .016, -.066], [1.512, .001, .001, -.068]
  ]
  for (const row of profile) {
    // Keep the upper skull aligned with caps, hairlines and the ear roots.
    row[1] *= 1 + jawWidth * smooth(1.578, 1.527, row[0])
      + cheekWidth * smooth(1.625, 1.587, row[0]) * smooth(1.526, 1.56, row[0])
    row[0] -= chin * smooth(1.566, 1.512, row[0])
  }
  function section(y) {
    let j = 0
    while (j < profile.length - 2 && y < profile[j + 1][0]) j++
    const r = profile[j], s = profile[j + 1]
    const t = clamp((r[0] - y) / (r[0] - s[0]))
    const prev = profile[max(j - 1, 0)], next = profile[min(j + 2, profile.length - 1)]
    function interp(i) {
      const start = (s[i] - prev[i]) * (s[0] - r[0]) / (s[0] - prev[0])
      const end = (next[i] - r[i]) * (s[0] - r[0]) / (next[0] - r[0])
      return lerp(r[i], s[i], t * t * (3 - 2 * t)) + t * (1 - t) * lerp(start, -end, t)
    }
    return [interp(1), interp(2), interp(3)]
  }
  function gaussian(a, b) { return Math.exp(-a * a - b * b) }
  // Surface relief is shared by the skin, lids, brows, lip contours and nostrils.
  function relief(x, y) {
    const q = abs(x)
    const nx = q / noseWidth
    const nose = .0109 * gaussian(nx / .0094, (y - 1.6) / .026) +
      .0122 * gaussian(nx / .0099, (y - 1.584) / .0081) +
      .0074 * gaussian((nx - .0104) / .0057, (y - 1.58) / .0056) +
      .0042 * gaussian(nx / .0036, (y - 1.578) / .0047)
    return nose * noseHeight + .0019 * gaussian((q - .0038) / .0026, (y - 1.57) / .0058) +
      .0049 * gaussian(x / lipWidth, (y - lipLine) / .012) -
      .0021 * gaussian(x / .015, (y - lipLine + .011) / .0038) +
      (.0026 + .0022 * male) * gaussian(x / .019, (y - 1.533) / .009) +
      (.0036 + .0022 * male) * gaussian((q - eyeCentre) / .023, (y - eyeLevel - .02) / .0085) -
      (.0047 + .0012 * old) * gaussian((q - eyeCentre) / .023, (y - eyeLevel - .003) / .011) +
      (.0065 + .0011 * young) * gaussian((q - .041) / .025, (y - 1.595) / .017) -
      (.0012 * male + .0039 * old) * gaussian((q - .044) / .021, (y - 1.565) / .019)
  }
  function front(x, y) {
    const [w, d, z] = section(y)
    const arc = sqrt(max(0, 1 - x * x / (w * w)))
    return z - arc * (d + relief(x, y))
  }
  const flush = complexion.clone().lerp(new THREE.Color(0xd36e69), male ? .33 : .58)
  const shadow = complexion.clone().lerp(new THREE.Color(0x693432), .72)
  const contourTone = complexion.clone().lerp(shadow, .58)
  const highlight = complexion.clone().lerp(new THREE.Color(0xfdd8ba), .23)
  face.grid(portrait ? 54 : 92, portrait ? 48 : 77, (u, v) => {
    const y = lerp(1.718, 1.512 - chin, v + .235 * sin(TAU * v) / TAU)
    const [w, d, z] = section(y)
    const a = TAU * u + .61 * sin(TAU * u)
    const x = w * sin(a), q = abs(x)
    const nx = q / noseWidth
    const blush = gaussian((q - .044) / .022, (y - 1.59) / .015)
    const nose = gaussian(nx / .016, (y - 1.581) / .009)
    const eyelid = gaussian((q - eyeCentre) / .022, (y - eyeLevel - .006) / .009)
    const lowerLid = gaussian((q - eyeCentre) / .018, (y - eyeLevel + .006) / .004)
    const base = gaussian(nx / .017, (y - 1.577) / .0035)
    const jaw = smooth(1.544, 1.512 - chin, y)
    const bridge = gaussian(nx / .0054, (y - 1.596) / .023)
    const contour = gaussian((nx - .0097) / .0064, (y - 1.598) / .018)
    const wing = gaussian((nx - .0133) / .0056, (y - 1.58) / .0055)
    const lipShadow = gaussian(x / .014, (y - lipLine + .008) / .0035)
    const cheek = gaussian((q - .041) / .014, (y - 1.565) / .015)
    const beard = portrait?.beard ? gaussian((q - .012) / .018, (y - 1.568 + .32 * (q - .014)) / .006)
      + gaussian(x / .026, (y - 1.535) / .015) : 0
    const shade = 1 - .33 * jaw - .26 * smooth(.045, .079, q) - .38 * smooth(1.643, 1.673, y)
      + .19 * bridge - .25 * contour - .22 * wing - .25 * lipShadow - .095 * eyelid
      - (.13 * male + .18 * old) * cheek + .062 * blush - .26 * beard
    const tint = complexion.clone().lerp(flush, .69 * blush + .36 * nose)
      .lerp(shadow, .53 * eyelid + (.23 + .34 * old) * lowerLid + .61 * base)
    return [x, y, z + d * cos(a) - relief(x, y) * max(0, -cos(a)), tint, shade]
  }, { loop: true })
  for (const side of [-1, 1]) {
    face.oval(side * .076, 1.598, -.003, .011, .022, .014, flush)
    face.oval(side * .084, 1.598, -.004, .0038, .013, .009, contourTone)
    face.cord([[side * .08, 1.585, -.012], [side * .085, 1.591, -.008],
      [side * .086, 1.604, -.007], [side * .08, 1.615, -.01]],
      t => .0023 * sin(PI * t), complexion)
    function lid(u, v) {
      const x = eyeStart + u * eyeSpan
      const arch = pow(max(0, sin(u * PI)), .81)
      const y = eyeLevel + eyeTilt * u + arch * (.00698 - .0109 * v - .0018 * u) * aperture
      const z = front(x, y) - .00085 - .0018 * arch - .0018 * arch * sin(PI * v)
      return [side * x, y, z]
    }
    // The iris is painted on the bulging cornea. Only its UVs move, so its
    // edges are always occluded cleanly by the upper and lower lids.
    const cols = hero ? 30 : 19, rows = hero ? 10 : 7
    const start = eyes.grid(cols, rows, (u, v) => {
      const [x, y, z] = lid(u, v)
      const value = .48 + .43 * sin(PI * v * .74) - .22 * cos(TAU * u)
      return [x, y, z, u < .072 ? contourTone : 0xe0d1c4, value]
    }, { reverse: side > 0 })
    irisPatches.push({start, end:start + (cols + 1) * (rows + 1), side})
    const upper = [male ? 0x442d23 : 0x211419, male ? shadow : 0x38221e, contourTone, flush, complexion, shadow]
    const lower = [contourTone, flush, male ? complexion : highlight, complexion, complexion, complexion]
    for (const top of [true, false]) {
      eyes.grid(22, 5, (u, v, i, j) => {
        const [x, y, z] = lid(u, top ? 0 : 1)
        const arch = pow(max(0, sin(u * PI)), .6)
        const height = v * arch * (top ? .0048 : -.0035)
        return [x, y + height, lerp(z, front(x, y + height), v * .86) - .00055, (top ? upper : lower)[j]]
      }, { reverse: (side > 0) !== top })
    }
    const lash = Array.from({length: 11}, (_, i) => lid(i / 10, 0))
    const tip = lash[10]
    lash.push([tip[0] + side * (male ? .0013 : .0046), tip[1] + (male ? .0003 : .0024), tip[2] + .0027])
    eyes.cord(lash, t => .00014 + (.00099 - .00034 * male) * sin(PI * t)
      + (male ? .00022 : .00055) * sin(PI * t ** 3), old ? 0x47352f : 0x241517, 5, 20)

    const brow = new THREE.Color(old ? 0x796958 : male ? 0x43342e : 0x372421)
    const browEdge = brow.clone().lerp(contourTone, male ? .55 : .29)
    const browMiddle = brow.clone().lerp(browEdge, .16)
    const tones = [browEdge, browMiddle, brow, brow, browMiddle, browEdge]
    const root = eyeLevel + .0176 - .0023 * male + .001 * side * vary(16)
    const browTail = male ? .56 * eyeTilt - .002 : eyeTilt - .0027
    face.grid(24, 5, (u, v, i, j) => {
      const x = eyeStart - .003 + (.047 + .0017 * male) * u
      const taper = 1 - (.71 - .09 * male) * u * u
      const width = (.006 + .0026 * male + .0008 * old + .00075 * vary(17)) * taper
        * pow(max(0, sin(PI * u)), .35)
      const y = root + browLift * sin(PI * u) + browTail * u + (.5 - v) * width
      return [side * x, y, front(x, y) - .00086, tones[j], .94 + .14 * cos(i * 2.74)]
    }, { reverse: side > 0 })
    face.grid(12, 3, (u, v) => {
      const x = (.0042 + .0084 * u) * noseWidth
      const y = 1.577 + .00053 * u + (.0023 - .00185 * v) * sin(PI * u)
      return [side * x, y, front(x, y) - .00082, 0x65382e, .66 + .57 * v]
    }, { reverse: side > 0 })
    if (old) {
      // Fine depressions fade back into the person's own complexion.
      function crease(path, width) {
        face.grid(16, 3, (u, v) => {
          const [x, y] = path(u, width * (v - .5) * sin(PI * u))
          return [side * x, y, front(x, y) - .00069, v < .5 ? contourTone : complexion,
            .86 + .14 * cos(PI * u)]
        }, {reverse:side > 0})
      }
      crease((u, offset) => [eyeStart + eyeSpan * u, eyeLevel - .005 - .004 * sin(PI * u) + offset], .0025)
      crease((u, offset) => [.047 + .016 * u, eyeLevel - .003 + .003 * u + offset], .002)
      crease((u, offset) => [.016 + .014 * u + .0035 * sin(u * PI) + offset, 1.58 - .032 * u], .0022)
    }
  }
  const lipTint = new THREE.Color(male ? 0x995649 : hero ? 0xb8484d : 0xb65650)
    .lerp(complexion, .07 + .17 * old + .09 * male)
  const upperLip = lipTint.clone().multiplyScalar(.73)
  const lowerLip = lipTint.clone().lerp(flush, .43)
  const seam = new THREE.Color(0x40181c)
  const lipColour = [flush, lipTint, upperLip, upperLip, seam, 0x2e1115, 0x271015,
    0x351017, seam, lipTint, lowerLip, lowerLip, lipTint, flush]
  const opening = [0, 0, -.04, -.105, -.14, -.094, .096, .55, .865, .926, .957, .96, .96, .96]
  const enamel = new THREE.Color(0xb49480)
  const columns = 32
  const lips = face.grid(columns, lipColour.length - 1, (u, v, i, j) => {
    const x = (u * 2 - 1) * lipWidth
    const fullness = pow(max(0, sin(PI * u)), .73)
    const bow = .0017 * gaussian((abs(x) - .0054) / .0038, 0)
    const line = lipLine + smile * (1 - fullness) + .00033 * cos(x * 451) + .0005 * vary(18) * (u - .5)
    const height = j <= 4 ? (1 - j / 4) * (.0045 + bow) : j < 8 ? (4 - j) * .00016 : -.00064 - (j - 8) * .00119
    const depth = .00058 + fullness * (.00118 + .00134 * abs(sin(j * PI / 6)))
    const y = line + fullness * height * lipHeight
    const tone = j === 6 ? seam.clone().lerp(enamel, smooth(.29, .86, fullness)) : new THREE.Color(lipColour[j])
    tone.lerp(complexion, .61 * smooth(.39, 0, fullness))
    return [x, y, front(x, y) - depth, tone, .79 + .21 * fullness]
  }, { reverse: true })
  const skin = face.finish()
  const mouth = portrait && parent.getObjectByName('面容')
  if (mouth) {
    const jaw = skin.attributes.position.clone()
    for (let i = 0; i < jaw.count; i++) {
      const x = jaw.getX(i), y = jaw.getY(i)
      if (y > 1.57 || jaw.getZ(i) > -.04) continue
      const row = Math.floor((i - lips) / (columns + 1))
      const width = abs(x) / lipWidth
      const weight = .54 * max(0, cos(.5 * PI * width)) + .46 * smooth(1, .21, width)
      const amount = i >= lips ? opening[row] * weight
        : smooth(lipLine + .003, 1.537, y) * smooth(.064, 0, abs(x))
      jaw.setY(i, y - amount * .012)
      if (i >= lips) jaw.setZ(i, jaw.getZ(i) - .0014 * weight)
    }
    skin.morphAttributes.position = [jaw]
    mouth.updateMorphTargets()
  }

  const eyeShape = eyes.finish()
  const position = eyeShape.attributes.position
  const closed = position.clone()
  for (let i = 0; i < position.count; i++) {
    const x = abs(position.getX(i))
    const u = clamp((x - eyeStart) / eyeSpan)
    const y = eyeLevel + eyeTilt * u - .003 * sin(PI * u) + (position.getY(i) - eyeLevel - .002) * .078
    closed.setY(i, y)
    closed.setZ(i, front(x, y) - .001 + .19 * (position.getZ(i) - front(x, position.getY(i))))
  }
  // Retract the cornea behind the closed lids to hide both catchlights.
  for (const {start, end} of irisPatches) {
    for (let i = start; i < end; i++) closed.setZ(i, closed.getZ(i) + .00235)
  }
  eyeShape.morphAttributes.position = [closed]
  const eyelids = parent.getObjectByName('眼睑与瞳仁')
  eyelids.updateMorphTargets()
  const uv = eyeShape.attributes.uv
  uv.setUsage(THREE.DynamicDrawUsage)
  uv.array.fill(0)
  const irisScale = 35 / (128 * iris)
  const blinkOffset = .56 * vary(19), blinkPeriod = 4.03 + .41 * vary(20)
  let lastX, lastY
  // Gaze follows local coordinates. Both arguments range from -1 to 1.
  // A positive X looks towards the actor's +X. A positive Y looks up.
  function blink(time, speech = 0, gazeX = 0, gazeY = 0) {
    if (mouth) mouth.morphTargetInfluences[0] = clamp(speech)
    const t = (time + .26 * sin(time * 1.14) + blinkOffset) % blinkPeriod
    eyelids.morphTargetInfluences[0] = smooth(2.77, 2.859, t) * smooth(3.001, 2.87, t)
    const x = Math.round(THREE.MathUtils.clamp(gazeX, -1, 1) * 64) / 64
    const y = Math.round(THREE.MathUtils.clamp(gazeY, -1, 1) * 64) / 64
    if (x === lastX && y === lastY) return
    lastX = x
    lastY = y
    for (const patch of irisPatches) {
      const cx = patch.side * eyeCentre + .0056 * x
      const cy = eyeLevel + eyeTilt * .47 + aperture * (.00136 + .0028 * y)
      for (let i = patch.start; i < patch.end; i++) {
        uv.setXY(i, .5 + (position.getX(i) - cx) * irisScale, .5 + (position.getY(i) - cy) * irisScale)
      }
    }
    uv.needsUpdate = true
  }
  blink(0)
  return blink
}

function makeHead(parent, mats) {
  const blink = makeFace(parent, mats)
  const hair = surface(parent, '半束乌发', mats.hair)
  const jewelry = surface(parent, '银簪', mats.silver)
  for (const side of [-1, 1]) {
    jewelry.oval(side * .081, 1.579, -.011, .0046, .0047, .0044, 0xe4e1c9, 8, 5)
    jewelry.cord([[side*.081,1.578,-.011],[side*.082,1.565,-.012],[side*.081,1.556,-.013]],
      .0012,0xd4d4bf,4,5)
    jewelry.oval(side*.081,1.553,-.013,.0043,.008,.0042,0xb1d6c8,9,6)
  }
  // A shallow part, an upswept layer above each ear, and a coiled half-knot.
  // The hairline rises at the temples so the ear is visible in profile.
  hair.grid(88, 23, (u, v) => {
    const a = TAU * u
    const front = -cos(a)
    const end = 2.27 - .67 * smooth(-.24, .04, front) - .49 * smooth(.04, .9, front)
      + .033 * pow(max(0, front), 39) + .009 * sin(19 * a)
    const p = v * end
    const wave = 13 * a + 2.5 * sin(3 * p + cos(a))
    const r = .0011 * sin(wave) + .00065 * sin(27 * a - 4 * p)
    const x = (.089 + r) * sin(a) * sin(p)
    return [x, 1.622 + .114 * cos(p) + .0014 * sin(wave) * sin(p),
      .013 + (.112 + r) * cos(a) * sin(p), 0x1d1b1a, .84 + .19 * sin(wave) + .14 * sin(37 * a + p)]
  }, { loop: true })
  hair.grid(52, 24, (u, v) => {
    const a = TAU * u + 3.69 * v
    const coil = sin(TAU * u * 8 + .67 * sin(6 * v))
    const r = sin(v * PI) * (1 + .039 * coil + .024 * cos(3 * a))
    return [.058 * r * sin(a), 1.679 + .062 * cos(PI * v) + .005 * r * sin(a), .11 + .057 * r * cos(a),
      0x1e1c1c, .81 + .25 * coil + .09 * sin(16 * TAU * u)]
  }, { loop: true })
  jewelry.cord([[-.044, 1.669, .15], [-.022, 1.659, .161], [0, 1.661, .166],
    [.022, 1.659, .161], [.044, 1.669, .15]], .0018, 0xb7baae, 6, 16)
  // Openwork willow leaves turn around the knot instead of sitting flat
  // against it. A narrow rib down each leaf picks up the directional light.
  for (const side of [-1, 1]) {
    for (let leaf = 0; leaf < 3; leaf++) {
      jewelry.grid(4, 10, (u, v) => {
        const a = -.44 + leaf * .57
        const length = .045 + .011 * leaf
        const width = .0095 * (2 * u - 1) * sin(PI * v)
        const x = length * v * cos(a) - width * sin(a)
        const y = length * v * sin(a) + width * cos(a) + .006 * sin(PI * v)
        return [side * x, 1.663 + y, .171 - .016 * v + .005 * sin(PI * u) * sin(PI * v),
          leaf === 1 ? 0xaacdc3 : 0xd9decd, .84 + .16 * sin(PI * u)]
      }, {reverse:side > 0})
    }
  }
  jewelry.oval(0, 1.664, .173, .013, .013, .006, 0xd7dfce)
  jewelry.oval(0, 1.664, .179, .009, .009, .005, 0x639f9d)
  // A wire traces the spine of each swept leaf and catches a point of
  // backlight as the head turns. Attach the pearl drops to the same pin.
  for (const side of [-1,1]) {
    for(let leaf=0;leaf<3;leaf++){
      const angle=-.44+leaf*.57, length=.045+.011*leaf
      const spine=[]
      for(let i=0;i<=8;i++){
        const t=i/8
        spine.push([side*length*t*cos(angle),1.663+length*t*sin(angle)+.006*sin(PI*t),
          .172-.016*t+.005*sin(PI*t)])
      }
      jewelry.cord(spine,t=>.0012-.00064*t,0xf1d5a0,5,12)
    }
    jewelry.cord([[side*.041,1.668,.161],[side*.057,1.651,.153],
      [side*.054,1.638,.155],[side*.052,1.621,.161]],.00094,0xd0b07e,5,12)
    for(let i=0;i<3;i++){
      const y=1.647-i*.012
      jewelry.oval(side*(.056-i*.002),y,.154+i*.0035,.0029,.0037,.0032,0xf3e5c9,8,6)
    }
    jewelry.oval(side*.052,1.613,.162,.0046,.008,.0042,0x84b7a7,10,7)
  }
  jewelry.cord([[0,1.653,.174],[0,1.634,.174],[.002,1.617,.175]],.0015,0xd4dacb)
  jewelry.oval(.002,1.616,.175,.0056,.009,.0058,0xb0d7ca)
  for (const side of [-1, 1]) {
    function sweep(u, v, offset = 0) {
      const a = PI * (1 - v * .907) - side * .045 * (1 - v)
      const bend = sin(PI * v)
      const p = .105 + 1.034 * u + bend * (.121 + .273 * u) - v * .057 - .026 * side * sin(u * PI)
      const ridge = sin(8 * TAU * u + 1.4 * sin(v * PI * 2 + u))
      const r = offset + .0007 + .0085 * pow(max(0, sin(PI * u)), .49) * (.34 + .66 * bend)
        + .00086 * ridge + .00068 * cos(13 * TAU * u - v * 5)
      return [side * (.089 + r) * sin(a) * sin(p), 1.622 + (.114 + r) * cos(p),
        .013 + (.112 + r) * cos(a) * sin(p), 0x211e1c, .81 + .21 * ridge + .087 * sin(u * TAU * 19)]
    }
    hair.grid(42, 29, (u, v) => sweep(u, v), { reverse: side < 0 })
    for (let k = 0; k < 9; k++) {
      const points = []
      const strand = .157 + .09 * k
      for (let j = 0; j < 11; j++) {
        const v = j / 10
        const u = strand + .017 * sin(6 * v + k * 2) + .011 * sin(10 * v + k)
        const loosen = .0017 * sin(PI * v) ** 2 + .00095 * sin(13 * v + k)
        points.push(sweep(u, v, loosen).slice(0, 3))
      }
      hair.cord(points, t => .00005 + .00033 * sin(PI * t), k % 3 ? 0x282222 : 0x342b25, 3, 19)
    }
    for (let k = 0; k < 5; k++) {
      const s = k / 4
      hair.cord([[side * .014, 1.69, -.07], [side * .043, 1.674, -.077],
        [side * (.057 + s * .01), 1.652, -.074 + s * .015],
        [side * (.065 + s * .011), 1.625, -.064 + s * .017],
        [side * (.065 + s * .009), 1.6 - .016 * s, -.058 + s * .023],
        [side * (.073 + s * .002), 1.582 - .019 * s, -.041 + s * .022]],
      t => (.0062 - .0023 * s) * pow(1 - t, .71) * smooth(0, .19, t) + .00014, 0x1e1b1b, 6, 22)
    }
  }
  hair.finish()
  jewelry.cord([[-.117, 1.652, .105], [0, 1.669, .12], [.131, 1.689, .135]],
    t => .001 + .0025 * t, 0xe7e5da, 8, 6)
  jewelry.oval(.12, 1.687, .134, .01, .009, .009, 0xb4d0c7)
  // A willow spray cradles the bun. The open spaces stay legible against
  // dark hair at the chase camera's distance.
  for (const side of [-1, 1]) {
    const stem = t => [side * (.016 + .092 * t), 1.67 + .049 * t + .006 * side * t,
      .168 - .04 * t * t]
    jewelry.cord([stem(0), stem(.42), stem(.76), stem(1)], t => .0031 - .0018 * t, 0xe1ca96)
    for (let leaf = 0; leaf < 5; leaf++) {
      const [x, y, z] = stem(.23 + leaf * .16)
      const lift = leaf % 2 ? -.011 : .034
      jewelry.grid(4, 7, (u, v) => {
        const bow = sin(PI * v)
        const cross = (.013 - .0012 * leaf) * bow * (2 * u - 1)
        return [x + side * (.034 * v - .73 * cross), y + lift * v + .008 * bow + .71 * cross,
          z - .014 * v + .006 * bow * sin(PI * u), leaf % 2 ? 0x98c8c4 : 0xd9e6cf,
          .74 + .45 * sin(PI * u)]
      }, {reverse: side < 0})
    }
    const [x, y, z] = stem(.94)
    const drop = side === 1 ? .112 : .068
    jewelry.cord([[x,y,z], [x + .004 * side,y - drop * .51,z + .01],
      [x,y - drop,z + .013]], .00165, 0xe6d5a8, 5, 6)
    jewelry.oval(x + .004 * side, y - drop * .51, z + .01, .005, .006, .005, 0xf1e8c7, 8, 5)
    jewelry.oval(x, y - drop, z + .013, .008, .014, .008, 0x88c7bf, 10, 7)
    jewelry.oval(x, y - drop + .011, z + .013, .006, .004, .006, 0xe2c896, 8, 4)
  }
  for (let i = 0; i < 3; i++) {
    const a = (i - 1) * .7
    jewelry.cord([[.11, 1.683, .132], [.123, 1.685 + .012 * sin(a), .139],
      [.143, 1.69 + .022 * sin(a), .138]], t => .0047 * sin(PI * t), 0xd5dcd3)
  }
  jewelry.finish()
  return blink
}

function makeTresses(parent, mats) {
  const hair = surface(parent, '披发', mats.hair)
  const locks = [], wisps = []
  let vertexOffset = 0
  const lock = (cx, width, length, depth, index, cols) => {
    hair.grid(cols, 20, (u, v, i) => {
      const a = TAU * u
      const edge = sin(a)
      const widthScale = (.67 + .39 * sin(v * 3.4)) * (1 - .999 * pow(v, 2.5))
      const dx = width * edge * widthScale
      const x = cx * (.52 + .56 * sin(PI * v * .91)) + dx + v * .018 * sin(v * 6 + index * 1.5)
        + .012 * sin(v * 8.5 + cx * 9) * sin(PI * v) + .033 * v * v * sin(index * 2.13 + 5.1 * v)
      const y = 1.654 - length * v + .007 * edge * sin(2 * index) * v * widthScale
      const z = .081 + .091 * smooth(0, .45, v) + .044 * v * v - x * x * 2 +
        depth * (.5 + sin(2.6 * v)) + cos(a) * min(.041, width * .53) * widthScale
      if (i === 0) locks.push({start: vertexOffset, count: cols, v, cx, index})
      vertexOffset += 3
      const gloss = .81 + .27 * cos(15 * a + index + .4 * sin(7 * v)) + .14 * sin(7 * a) + .08 * v
        + .17 * sin(v * 13 + cx * 11) + .12 * cos(3.4 * index)
      return [x, y, z, index % 2 ? 0x292423 : 0x29272a, gloss]
    }, { loop: true })
  }
  lock(0, .096, .81, 0, 0, 50)
  for (let k = -5; k <= 5; k++) {
    const edge = abs(k) / 5
    lock(k * .018, .027 - edge * .014, .844 - edge * .137 + .054 * sin(8 + k * 2.5),
      .023 + .008 * sin(5 * k), k + 7, 9)
  }
  for (let k = 0; k < 8; k++) {
    lock((k % 2 ? 1 : -1) * (.084 + k * .0045), .0046 - .00038 * k,
      .706 + .121 * sin(k * 2.6 + .6), .021, k + 22, 4)
  }
  for (let k = 0; k < 12; k++) {
    const cx = .111 * sin(k * 2.71 + .73)
    lock(cx, .00148, .882 - .94 * abs(cx) + .046 * sin(k * 4.11), .041, k + 31, 3)
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 12; k++) {
      const loose = k >= 10
      const length = loose ? .159 + .039 * (k - 10) + .016 * side : .103 + .01 * k + .024 * sin(k * 2 + side)
      const base = side * (loose ? .057 + .005 * (k - 10) : .056 + .0022 * k)
      const radius = loose ? .0034 : k === 4 || k === 8 ? .00231 : .00091
      hair.grid(4, 20, (u, v, i) => {
        const a = TAU * u
        const r = radius * pow(1 - v, .78) + .00009
        const offset = loose ? .0056 * sin(7 * v - .82) + .0038 * v :
          .008 * sin(6 * v + .61 * k + side) + .012 * sin(PI * v)
        const x = base + side * (offset - .013 * (1 - v) ** 4) + cos(a) * r
        const y = 1.671 - length * v
        const depth = loose ? -.083 + .012 * sin(4 * v) : -.075 + .0034 * k + .014 * sin(5 * v - k * .26)
        const z = depth + r * sin(a)
        if (i === 0) wisps.push({start: vertexOffset, count: 4, v: smooth(.16, .99, v), side, k})
        vertexOffset += 3
        return [x, y, z, k % 3 ? 0x211c1a : 0x302622]
      }, { loop: true, reverse: true })
    }
  }
  const geometry = hair.finish(true)
  const pos = geometry.attributes.position
  const rest = pos.array.slice()
  // Adjacent vertices on a ring always travel together. Sample wind once per
  // section, so the extra small locks do not multiply the simulation cost.
  function moveSection({start, count}, dx, dy, dz) {
    for (let i = start; i < start + count * 3; i += 3) {
      pos.array[i] = rest[i] + dx
      pos.array[i + 1] = rest[i + 1] + dy
      pos.array[i + 2] = rest[i + 2] + dz
    }
  }
  const ribbon = surface(parent, '月白双缎', mats.gauze)
  const ribbonWeights = []
  for (const side of [-1, 1]) {
    ribbon.grid(8, 54, (u, v, i) => {
      ribbonWeights.push(side, v, u - .5)
      const edge = i === 0 || i === 8
      const border = i === 1 || i === 7
      const shade = edge ? 0x467d86 : border ? 0xbeddd0 : v > .94 ? 0x8cc6c4 : 0xe7e6d8
      return [(u - .5) * .022, 1.658 - .77 * v, .157, shade,
        .97 + .07 * cos(TAU * u) - .21 * smooth(.77, 1, v)]
    })
  }
  const ribbons = ribbon.finish(true)
  const tape = ribbons.attributes.position
  return ({time, walk, run, flight, turn, phase}) => {
    const drive = walk * (.58 + .42 * run)
    const flow = flight + drive * .49
    const wind = sin(time * 2) * .022 + .011 * sin(3.34 * time + 1)
    const hips = .016 * walk * cos(phase)
    for (const section of locks) {
      const {v, cx, index} = section
      const fall = v * v
      const flutter = sin(time * 2.6 - 5 * v + 3 * cx + index * .071) * (.021 + .028 * flow)
      moveSection(section,
        fall * (wind + flutter + hips + flow * (cx * .51 - .27 * turn)),
        fall * ((.014 + flow * .034) * flutter * 14 + .188 * flight + .062 * drive),
        fall * (.357 * flight + .19 * drive + .033 * sin(2.5 * time - 6 * v + cx)))
    }
    for (const section of wisps) {
      const {v, side, k} = section
      const flutter = sin(time * 2.2 - v * 4 + .45 * k)
      const ease = v * (.4 + k * .073)
      moveSection(section,
        ease * (side * (.005 + .018 * flow) + wind * .64 + .008 * flutter),
        ease * (.008 * flutter + .069 * flow + .009),
        ease * (.122 * flow - .015 + .009 * flutter))
    }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
    for (let i = 0; i < ribbonWeights.length; i += 3) {
      const side = ribbonWeights[i], v = ribbonWeights[i + 1], edge = ribbonWeights[i + 2]
      const flutter = sin(3.4 * time - v * 8 + .74 * side)
      const wave = sin(3.66 * time - 11 * v + side) + .34 * sin(5.2 * time - 19 * v - .47 * side)
      const twist = .86 * sin(2.3 * time - 8 * v + side) + flow * (v * 3.8 + .41 * flutter)
      const w = edge * (.02 + (.022 + .036 * flow) * smooth(.02, .79, v)) * (1 - .29 * smooth(.85, 1, v))
      const curl = (1 - 4 * edge * edge) * (.002 + flow * .004) * sin(v * 11 + time)
      tape.array[i] = side * (.018 + v * (.132 + flow * .216)) + w * cos(twist) - curl * sin(twist)
        + v * (wind * 2 + (.038 + flow * .119) * flutter - turn * flow * .54 * v)
      tape.array[i + 1] = 1.659 - v * (.726 + .06 * side + (.278 + .11 * side) * flight - .02 * drive)
        + v * (.014 + flow * .117) * wave + (w * sin(twist) + curl * cos(twist)) * flow
        + smooth(.84, 1, v) * (.032 * edge + .012 * (1 - abs(2 * edge)))
      tape.array[i + 2] = .163 + .079 * sin(PI * v * .85) + w * sin(twist) * (1 - flow) +
        v * (.091 + .72 * drive + (1.91 + side * .074) * flight + .024 * flutter)
    }
    tape.needsUpdate = true
    ribbons.computeVertexNormals()
  }
}

function makeFlyingSword(parent, mats) {
  const mount = group(parent, 0, -.037)
  const blade = surface(mount, '玉魄', mats.steel)
  const glow = surface(mount, '剑光', mats.light)
  const bloom = surface(mount, '玉辉', new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: .32, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, toneMapped: false
  }))
  const fittings = surface(mount, '云纹剑格', mats.silver)
  const inlay = surface(mount, '流云嵌玉', mats.jade)
  const handle = surface(mount, '缠丝剑柄', mats.silk)
  const length = [[-1.68, .001], [-1.46, .063], [-1.24, .092], [-.68, .102],
    [.33, .113], [.707, .119], [.776, .134], [.84, .112]]
  const bevel = [[-1, 0], [-.86, .012], [-.81, .014], [-.49, .032], [-.21, .035],
    [0, .036], [.21, .035], [.49, .032], [.81, .014], [.86, .012], [1, 0]]
  for (const side of [-1, 1]) {
    blade.grid(bevel.length - 1, length.length - 1, (u, v, i, j) => {
      const [z, width] = length[j]
      const [x, y] = bevel[i]
      const color = abs(x) >= .86 ? 0xe1f2de : abs(x) >= .24 ? 0x89aea9 : 0x395765
      return [x * width, side * y * min(1, width * 12), z, color]
    }, { reverse: side < 0 })
    glow.grid(1, length.length - 1, (u, v, i, j) => {
      const [z, w] = length[j]
      return [side * (w + .002 - .005 * u), .006 * u, z, 0xdcffea]
    })
    for (const tilt of [-1, 1]) {
      bloom.grid(6, length.length - 1, (u, v, i, j) => {
        const [z, width] = length[j]
        const reach = u * min(.08, width)
        return [side * (width + reach * .86), tilt * reach * .57, z, 0x90f5d5, pow(1 - u, 4)]
      })
    }
    fittings.cord([[0, .021, .858], [side * .094, .037, .832],
      [side * .163, .025, .78], [side * .184, .022, .71]],
    t => .009 + .025 * sin(PI * t), 0xbfcbbd, 9, 11)
    fittings.cord([[side * .036, .028, .828], [side * .082, .062, .806],
      [side * .106, .051, .746], [side * .086, .034, .729]],
    t => .015 - .011 * t, 0xe1e2cf)
    glow.cord([[0, .039, .58], [side * .018, .034, .652], [0, .038, .714]], .003, 0xa1edce, 4, 5)
    inlay.cord([[side*.031,.047,.856],[side*.086,.068,.835],[side*.146,.056,.804],
      [side*.172,.038,.75]],t=>.004+.006*sin(t*PI),0xe1be76,6,12)
    inlay.oval(side*.102,.068,.8,.016,.013,.022,0xabdfcb)
    inlay.cord([[side*.016,.039,.751],[side*.041,.036,.632],[side*.018,.039,.496],
      [side*.025,.038,.364],[side*.003,.039,.268]],t=>.003*sin(PI*t)+.001,0xd4b87c,5,13)
  }
  handle.cord([[0, 0, .842], [0, 0, 1.268]], .033, 0x354747, 16, 4)
  for (let k = 0; k <= 15; k++) {
    const z = .91 + k * .022
    handle.grid(14, 2, (u, v) => {
      const a = TAU * u
      const r = .033 + .002 * sin(PI * v)
      return [sin(a) * r, cos(a) * r, z + .012 * sin(a) + v * .016, 0x547069]
    }, { loop: true })
  }
  for (const z of [.88, .9, 1.25, 1.27]) {
    fittings.cord([[0, 0, z - .009], [0, 0, z + .009]], .039, 0xc9d3c0, 12, 2)
  }
  fittings.oval(0, 0, 1.294, .045, .045, .047, 0xd3daca, 14, 8)
  fittings.oval(0, .018, .84, .077, .047, .069, 0xb2c7bf, 16, 8)
  glow.oval(0, .06, .828, .026, .017, .032, 0x97e2c4)
  glow.oval(0, 0, 1.332, .021, .021, .012, 0xbbead4)
  inlay.grid(28,6,(u,v)=>{
    const a=u*TAU,w=.052+.008*cos(v*TAU)
    return [w*sin(a),w*cos(a),1.289+.009*sin(v*TAU),0xdfbf83]
  },{loop:true})
  inlay.oval(0,-.068,1.302,.019,.027,.02,0x8cd2bc)
  inlay.cord([[0,-.076,1.302],[0,-.109,1.309]],.014,0xdbb476)
  inlay.finish()
  const fringe=surface(mount,'青绦',mats.silk)
  const threads=7, rows=15
  const tones=[0x679b91,0xb0daca,0xf0d294,0x396361,0x6dafa8,0x9ac8b3,0x638985]
  for(let strand=0;strand<threads;strand++){
    fringe.grid(2,rows,(u,v)=>[0,0,0,tones[strand],.73+.24*sin(PI*u)])
  }
  const silk=fringe.finish(true)
  function flutter(time,speed,turn){
    const wind=smooth(0,16,abs(speed))
    const p=silk.attributes.position
    let index=0
    for(let j=0;j<threads;j++){
      const phase=j*2.4
      for(let i=0;i<=rows;i++){
        const t=i/rows,reach=t*(.36+.078*sin(phase))
        const roll=time*(4+wind)-5*t+.29*j
        const x=reach*(.13*sin(phase)+.13*sin(roll)-turn*.38*t)
        const y=-.103-reach*(.92-.64*wind+.095*cos(roll)+.051*sin(2*phase))
        const z=1.309+reach*(.21+.72*wind+.088*cos(phase))
        const half=.006*(1-.71*t*t)
        for(let k=-1;k<=1;k++)p.setXYZ(index++,x+half*k,y+abs(k)*.004,z)
      }
    }
    p.needsUpdate=true
    silk.computeVertexNormals()
  }
  blade.finish()
  glow.finish()
  bloom.finish()
  handle.finish()
  fittings.finish()
  return {mount,flutter}
}

/** A self-contained, metre-scale figure. The host controls world motion and yaw. */
export function createTraveler(lantern) {
  const root = new THREE.Group()
  root.name = '烟柳'
  root.rotation.order = 'YXZ'
  const mats = palette(true, lantern)
  const hips = group(root)
  const upper = joint(hips, 0, 1.055)
  const head = joint(upper.model, 0, 1.488)
  makeBodice(upper.model, hips, mats)
  const blink = makeHead(head.model, mats)
  const animateHair = makeTresses(head.model, mats)
  const animateSkirt = makeSkirt(hips, mats)
  const animatePendant = makePendant(hips, mats)
  const arms = [-1, 1].map(side => makeSleeve(upper.model, side, mats))
  const legs = [-1, 1].map(side => makeLeg(root, mats, side))
  const settle = makeFooting(hips, legs)
  const {mount:sword,flutter} = makeFlyingSword(root, mats)
  const last = new THREE.Vector3()
  const locomotion = createLocomotion()
  let cycle, pace, groundSpeed, lastYaw
  function resetGait() {
    cycle = .246
    pace = groundSpeed = 0
    last.copy(root.position)
    lastYaw = root.rotation.y
    update()
  }
  function update({time = 0, dt = 0, speed = 0, flight = 0, turn = 0, ride = 0,
    distance = abs(speed) * dt * (1 - flight), groundAt, launch, ritual, mount} = {}) {
    const step = min(.085, max(0, dt))
    pace = lerp(pace, abs(speed), 1 - Math.exp(-12 * step))
    const rush = ride * smooth(12, 44, pace)
    const gale = flight * (.7 + .19 * smooth(0, 13, pace) + .19 * smooth(13, 25, pace)
      + .107 * rush - .31 * ride * (1 - smooth(0, 19, pace)))
    const speedNow = dt > 0 ? min(4.35, distance / dt) : 0
    groundSpeed = lerp(groundSpeed, speedNow, 1 - Math.exp(-15 * step))
    if (groundSpeed < .015 && speedNow < .015) groundSpeed = 0
    const walk = sqrt(smooth(0, 1.18, groundSpeed)) * (1 - flight)
    const run = smooth(1.83, 4.18, groundSpeed)
    const brake = walk * smooth(.16, 1.38, groundSpeed - speedNow)
    // Slower inputs shorten the stride. Phase follows actual distance, including collisions.
    const stride = 1.445 * (groundSpeed / 1.65) ** .612 * smooth(0, .47, groundSpeed)
    cycle = walk ? (cycle + distance / max(.56, stride)) % 2 : .246
    const phase = TAU * cycle + .5 * PI
    const idleWeight = (1 - walk) * (1 - flight) * (launch || ritual ? .07 : .79)
    const pose = locomotion(time, cycle, walk, run, idleWeight)
    const yaw = root.rotation.y
    const dx = root.position.x - last.x, dz = root.position.z - last.z
    const angle = lastYaw - yaw
    const travel = { angle, c: cos(angle), s: sin(angle), x: cos(yaw) * dx - sin(yaw) * dz,
      z: dx || dz ? sin(yaw) * dx + cos(yaw) * dz : -distance }
    last.copy(root.position)
    lastYaw = yaw

    const breath = sin(time * 1.87)
    const load = launch ? .046 * launch.gather + .121 * launch.coil + .076 * launch.touch : 0
    const bob = .003 * breath - load + pose.rise - walk * (.025 + .023 * run) - .012 * brake
    hips.position.set(pose.shift + .91 * sin(pose.roll), bob, 0)
    hips.rotation.set(0, pose.twist, pose.roll)
    if (launch) {
      hips.position.x += .048 * launch.coil - .027 * launch.touch
      hips.rotation.y += .105 * launch.gather - .137 * launch.call + .113 * launch.balance
    }
    upper.pivot.rotation.set(-.022 - walk * (.031 + .123 * run) + pose.chestPitch + .044 * brake - .247 * gale + .006 * breath,
      pose.chestYaw - pose.twist + .012 * sin(time * .91) - .071 * turn * walk,
      pose.chestRoll - pose.roll - turn * (.055 + flight * .173 + .049 * run * walk))
    head.pivot.rotation.set(.015 + (.021 + .091 * run) * walk + .155 * flight + pose.nod - pose.chestPitch + .009 * sin(time * 1.23),
      pose.look - .86 * pose.chestYaw + .038 * sin(.74 * time) * (1 - .76 * walk) - .176 * turn,
      pose.tilt - .69 * pose.chestRoll + .01 * sin(time * .84))
    if (launch) {
      const {gather, call, coil, balance, vault, touch} = launch
      upper.pivot.rotation.x += -.087 * gather - .212 * coil + .079 * vault - .107 * touch
      upper.pivot.rotation.y += .108 * gather - .263 * call + .139 * balance
      upper.pivot.rotation.z += -.053 * call + .079 * balance
      head.pivot.rotation.y -= .247 * call + .108 * balance
      head.pivot.rotation.x += -.092 * gather - .13 * call + .193 * coil + .061 * vault
    }
    const floor = groundAt && flight < 1 ? groundAt(root.position.x, root.position.z) : 0
    if (ritual) {
      const {draw, push, gaze, track, awe, gust, pass} = ritual
      upper.pivot.rotation.x += .072 * draw - .268 * push + .095 * gaze + .105 * pass + .114 * gust
      upper.pivot.rotation.y -= .34 * track + .21 * awe
      head.pivot.rotation.x += .32 * gaze + .115 * push + .12 * pass - .075 * gust
      head.pivot.rotation.y -= track
      // Lower the chin as the muzzle reaches the terrace, then follow
      // the passing head. Keep the bell gesture and recoil independent.
      const meet=smooth(8.64,9.65,ritual.time)-smooth(10.51,11.29,ritual.time)
      head.pivot.rotation.x-=.178*meet
      head.pivot.rotation.y-=meet*(.224-.42*smooth(9.99,10.96,ritual.time))
    }
    if(mount?.motion.regard>0){
      const headPoint=mount.spine[0].position
      const weight=mount.motion.regard*(1-smooth(.06,.63,flight))
      const dx=headPoint.x-root.position.x,dz=headPoint.z-root.position.z
      const yaw=.68*Math.tanh(Math.atan2(dx,dz)/.68)*weight
      const pitch=Math.atan2(headPoint.y-root.position.y-1.57,Math.hypot(dx,dz))*weight
      upper.pivot.rotation.y+=.21*yaw
      head.pivot.rotation.y+=.69*yaw
      head.pivot.rotation.x+=.78*pitch
    }
    const wind = gale + (launch ? .115 * launch.spread + .171 * launch.vault : 0) +
      (ritual ? .18 * ritual.gaze + .52 * ritual.awe + .28 * ritual.gust + .36 * ritual.pass : 0)
    const angularSpeed = step ? Math.atan2(travel.s, travel.c) / step : 0
    const breeze = {
      x: .027 * sin(time * 2.1) - .071 * Math.tanh(angularSpeed * .42),
      z: .093 * Math.tanh(speedNow - groundSpeed) + .034 * sin(3.07 * time + .88),
      twist: -.245 * Math.tanh(angularSpeed * .32)
    }
    if(ride){
      const {lead,lean,phase,surge,breathing,rest,neckYaw,neckPitch,recovery}=mount.motion
      const heave=cos(phase-.26)*(1-.7*rest)
      upper.pivot.rotation.x-=.176*rush+ride*(-.091+.046*heave+.119*surge+.32*mount.pitch)
      upper.pivot.rotation.y-=ride*(.091*lead+.064*lean+.104*rest*neckYaw)
      upper.pivot.rotation.x+=ride*(.039*recovery-.025*breathing)
      upper.pivot.rotation.z+=ride*(.13*lean-.024*cos(phase))
      head.pivot.rotation.x+=.109*rush+ride*(.045+.036*heave-.36*mount.pitch)
      head.pivot.rotation.y-=ride*(.168*lead-.11*lean+.53*rest*neckYaw)
      head.pivot.rotation.x+=ride*rest*neckPitch*.28
      head.pivot.rotation.z+=ride*(.112*turn-.28*mount.bank)
      breeze.x+=ride*(.078*lean-.048*sin(phase-.4))
      breeze.z+=.072*rush+.071*ride*surge
    }
    const motion = {time, step, walk, run, launch, ritual, flight: wind, turn, phase, bob, cycle, stride, brake, legs, pose, breeze,ride,
      mount: flight, travel, groundAt, floor}
    for (const leg of legs) leg.place(motion)
    settle(motion)
    motion.bob = hips.position.y
    const climb = .5 * (legs[0].grade + legs[1].grade) * walk
    upper.pivot.rotation.x -= .194 * climb
    head.pivot.rotation.x += .115 * climb
    for (const arm of arms) arm(motion)
    const glance = .12 * Math.tanh(4 * sin(time * 1.26 + .4)) * idleWeight
    blink(time, 0, .52 * turn + glance - .64 * pose.look + .35 * (ritual?.track ?? 0),
      .46 * (ritual?.gaze ?? 0) + .13 * flight + .071 * sin(1.9 * time) * idleWeight)
    animateSkirt(motion)
    animateHair(motion)
    animatePendant(motion)
    animateMount(sword, flight, launch)
    if(ride>.08)sword.visible=false
    if(sword.visible)flutter(time,speed,turn)
    return cycle % 1
  }
  resetGait()
  return {root, sword, update, resetGait}
}
