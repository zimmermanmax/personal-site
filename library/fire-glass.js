import * as THREE from 'three';
import * as native from './assets/hearth-native-v27.js';

const sourceName=material=>material.userData?.source_material||material.name.replace(/^WEB \| /,'');
const bottleNames=new Set(['Cozy artifacts | clear thin bottle glass','Cozy v20 | clear neutral Endurance bottle glass']);

// Call before the app's general glass/window branch; true means handled here.
export function prepareBottleGlass(material){
  if(!bottleNames.has(sourceName(material)))return false;
  material.color.setRGB(.995,.997,1);
  material.transmission=1;
  material.roughness=.018;
  material.ior=1.45;
  material.thickness=.001344;
  material.attenuationColor.setRGB(1,1,1);
  material.attenuationDistance=Infinity;
  material.transparent=false;
  material.opacity=1;
  material.depthWrite=false;
  material.side=THREE.FrontSide;
  material.envMapIntensity=.65;
  material.needsUpdate=true;
  return true;
}

// Blender axes (x,y,z) become (x,z,-y) in the library. The stored positions
// are relative to the centre of the stone opening on the long room axis.
const CENTRE = 4.275;
const PERIOD = 8;
const TAU = 2 * Math.PI;

function read(encoded, Type) {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; ++i) bytes[i] = binary.charCodeAt(i);
  return new Type(bytes.buffer);
}

// Screen accumulation integrates the radiant layers independently of draw
// order. Keep the opaque depth test, especially through gaps in the ironwork.
const gasSurface = {
  transparent: true, toneMapped: false, depthTest: true, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
};

function makePlumes(clock, dusk) {
  const geometry = new THREE.BufferGeometry();
  const pos = read(native.positions, Int16Array);
  const modes = read(native.motion, Int16Array);
  const heat = read(native.heat, Int8Array);
  const bands = read(native.bands, Uint8Array);
  geometry.setIndex(new THREE.BufferAttribute(read(native.faces, Uint16Array), 1));
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3, true));
  geometry.setAttribute('bands', new THREE.BufferAttribute(bands, 4));
  geometry.setAttribute('fuel', new THREE.BufferAttribute(read(native.amounts, Uint8Array), 3, true));
  geometry.setAttribute('pulseA', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(heat, 6), 3, 0, true));
  geometry.setAttribute('pulseB', new THREE.InterleavedBufferAttribute(geometry.attributes.pulseA.data, 3, 3, true));
  // Each point uses four of the sixteen harmonic pairs in the original action.
  for (let i = 0; i < 8; ++i) {
    const data = modes.subarray(i * pos.length, (i + 1) * pos.length);
    geometry.setAttribute('curl' + i, new THREE.BufferAttribute(data, 3, true));
  }
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(.29, .47, 0), .63);
  const noise = new THREE.Data3DTexture(read(native.field, Uint8Array), 64, 64, 64);
  noise.name = 'Hearth · periodic gas turbulence';
  noise.format = THREE.RedFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;

  const harmonics = new Float32Array(42 * 2);
  const material = new THREE.ShaderMaterial({
    ...gasSurface,
    name: 'Hearth · luminous gas',
    side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: {
      field: {value: noise}, phase: clock, dusk,
      wave: {value: harmonics}
    },
    vertexShader: /* glsl */`
      uniform vec2 wave[42];
      attribute vec4 bands;
      attribute vec3 fuel, pulseA, pulseB;
      attribute vec3 curl0, curl1, curl2, curl3, curl4, curl5, curl6, curl7;
      varying vec3 local, burn;
      vec3 bend(float k, vec3 a, vec3 b) {
        vec2 w = wave[int(k)];
        return a * w.x + b * w.y;
      }
      void main() {
        local = position + .0625 * (
          bend(bands.x, curl0, curl1) + bend(bands.y, curl2, curl3) +
          bend(bands.z, curl4, curl5) + bend(bands.w, curl6, curl7));
        float pulse = dot(pulseA, vec3(wave[9], wave[19].x)) +
                      dot(pulseB, vec3(wave[19].y, wave[29]));
        burn = vec3(fuel.xy, fuel.z * 1.6 * (1.0 + .2 * pulse));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform highp sampler3D field;
      uniform float phase, dusk;
      varying vec3 local, burn;
      void main() {
        // The same rising eddies eat into all forty curved sheets. Integral
        // tile travel joins the seam with continuous velocity on both scales.
        vec3 q = vec3(local.x, -local.z, .47 * local.y);
        float broad = texture(field, q * 1.975 - vec3(0.,0.,3. * phase)).r;
        float fine = texture(field, q * 6.50 - vec3(0.,0.,9. * phase)).r;
        float gas = .71 * broad + .29 * fine;
        float energy = clamp(.60 * burn.y + 1.94 * gas - .984, 0., 1.);
        float h = energy * burn.x;
        // Convert the native heat and radiance to display-referred optical
        // depth. Sparse margins stay coppery, dense folds turn straw white.
        float strength = max(0., burn.z) * mix(1., 1.085, dusk);
        vec3 tau = strength * h * h * vec3(7.72, 3.14 * sqrt(h), 1.58 * h * h);
        vec3 light = 1. - exp(-tau);
        #ifdef RADIANCE
          // Linear radiance adds before the shared camera response.
          gl_FragColor=vec4(tau*vec3(2.95,1.41,.72),clamp(tau.r*5.,0.,1.));
        #else
          gl_FragColor = sRGBTransferEOTF(vec4(light, 1.));
        #endif
        #include <colorspace_fragment>
      }`
  });
  const plumes = new THREE.Mesh(geometry, material);
  plumes.name = 'Hearth · 40 folded thermal plumes';
  plumes.raycast = () => {};
  function update(phase) {
    for (let k = 1; k <= 41; ++k) {
      const angle = TAU * k * phase;
      harmonics[2 * k] = Math.sin(angle);
      harmonics[2 * k + 1] = Math.cos(angle) - 1;
    }
  }
  return {mesh: plumes, update, dispose() {
    geometry.dispose(); material.dispose(); noise.dispose();
  }};
}

function makeSparks(dusk) {
  // Actual six-vertex flakes. Each follows its own path from the shape keys.
  // At the flight splice both adjacent samples have zero scale.
  const tracks = read(native.flight, Int16Array);
  const offsets = read(native.sparks, Int16Array);
  const count = offsets.length / 18;
  const steps = tracks.length / (count * 4) - 1;
  const geometry = new THREE.BufferGeometry();
  const indices = [];
  const heat = new Float32Array(count * 6);
  const points = new Float32Array(offsets.length);
  for (let i = 0; i < count; ++i) {
    const v = i * 6;
    for (let j = 0; j < 4; ++j) {
      const a = v + j, b = v + (j + 1) % 4;
      indices.push(a, b, v + 5, b, a, v + 4);
      heat[a] = .71 + .28 * Math.sin(i * 13.664);
    }
    heat[v+4] = .025;
    heat[v+5] = .11;
  }
  geometry.setIndex(indices);
  geometry.setAttribute('temperature', new THREE.BufferAttribute(heat, 1));
  const position = new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(.27, .57, 0), .53);
  const material = new THREE.ShaderMaterial({
    ...gasSurface,
    name: 'Hearth · incandescent ash',
    side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { dusk },
    vertexShader: /* glsl */`
      attribute float temperature;
      varying float hot;
      void main() {
        hot = temperature * (1. - smoothstep(.52, .98, position.y) * .72);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform float dusk;
      varying float hot;
      void main() {
        float h = min(1., hot * (1.2 + .17 * dusk));
        gl_FragColor = sRGBTransferEOTF(vec4(vec3(1., .39 + h*.30, h*.19) * h, 1.));
        #include <colorspace_fragment>
      }`
  });
  const sparks = new THREE.Mesh(geometry, material);
  sparks.name = 'Hearth · 38 rising sparks';
  sparks.raycast = () => {};
  function update(phase) {
    const t = phase * steps, frame = Math.floor(t), f = t - frame;
    const w0 = (1 - f) / 32767, w1 = f / 32767;
    for (let i = 0; i < count; ++i) {
      const a = (frame * count + i) * 4, b = a + count * 4;
      const x = tracks[a]*w0 + tracks[b]*w1;
      const y = tracks[a+1]*w0 + tracks[b+1]*w1;
      const z = tracks[a+2]*w0 + tracks[b+2]*w1;
      const size = (tracks[a+3]*w0 + tracks[b+3]*w1) * (.012 / 32767);
      for (let j = i*18; j < (i+1)*18; j += 3) {
        points[j]   = x + offsets[j] * size;
        points[j+1] = y + offsets[j+1] * size;
        points[j+2] = z + offsets[j+2] * size;
      }
    }
    position.needsUpdate = true;
  }
  return {mesh: sparks, update, dispose() { geometry.dispose(); material.dispose(); }};
}

// Intensity action from the two original Blender point lights.
const LIGHT_WAVES = [
  [3, .0204, .28], [7, .0151, -1.18], [11, .0238, .86],
  [19, .0142, 4.42], [29, .0071, .54]
];
function pulse(phase, shift, gain) {
  let value = 1;
  for (const [k, scale, angle] of LIGHT_WAVES) {
    const a = angle + shift;
    value += gain * scale * (Math.sin(TAU * k * phase + a) - Math.sin(a));
  }
  return value;
}

export function createHearthFire(scene, room, { reducedMotion = false } = {}) {
  const clock = {value: 0}, dusk = {value: 0}, flicker = {value: 1};
  const plumes = makePlumes(clock, dusk), sparks = makeSparks(dusk);
  const group = new THREE.Group();
  group.name = 'Hearth · native combustion';
  group.position.z = -CENTRE;
  group.add(plumes.mesh, sparks.mesh);

  // The broad spill has gentler falloff than the small core, approximating
  // the extended glowing surface without blowing out the near firebrick.
  // Static shadow projection, animated emission. Moving a shadow camera would
  // require six new depth passes on every frame through the furnished room.
  const light = new THREE.PointLight(0xff8b46, 2, 4.2, 1.14);
  light.name = 'Hearth · spill';
  light.position.set(.411, .408, -CENTRE - .070);
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  light.shadow.camera.near = .045;
  light.shadow.camera.far = 4.2;
  light.shadow.normalBias = .004;
  light.shadow.bias = -.00008;
  light.shadow.radius = 2.5;
  light.shadow.autoUpdate = true;
  light.shadow.needsUpdate = true;
  // A second, short-range source breathes within the firebrick recess.
  const heart = new THREE.PointLight(0xff722b, .072, .80, 2);
  heart.name = 'Hearth · heart';
  heart.position.set(.268, .372, -CENTRE + .069);
  scene.add(group, light, heart);
  function illumination() {
    light.intensity = (2 + dusk.value * .75) * pulse(clock.value, .37, .54);
    heart.intensity = (.072 + dusk.value * .022) * flicker.value;
  }
  function update(time) {
    if (reducedMotion || !Number.isFinite(time)) return;
    const phase = time / PERIOD;
    clock.value = phase - Math.floor(phase);
    plumes.update(clock.value);
    sparks.update(clock.value);
    flicker.value = pulse(clock.value, 0, .78);
    illumination();
  }
  function setDusk(value) {
    dusk.value = THREE.MathUtils.clamp(Number.isFinite(value) ? value : 0, 0, 1);
    illumination();
  }
  plumes.update(0);
  sparks.update(0);
  return {
    light, heart, group, flicker, materialCount: 2, update, setDusk,
    dispose() {
      scene.remove(group, light, heart);
      plumes.dispose(); sparks.dispose();
      light.shadow.dispose();
    }
  };
}
