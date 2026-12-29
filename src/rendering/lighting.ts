import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { PLAYER_SHADOW_LAYER } from './playerShadow';

const corridorFixtures = [
  { color: 0xffdfb5, power: 37, faulty: false },
  { color: 0xb9d8cd, power: 32, faulty: true },
  { color: 0xffe0b4, power: 40, faulty: false },
  { color: 0xc5d7cf, power: 30, faulty: true },
  { color: 0xf0d2a0, power: 34, faulty: false },
];

const flashlightIntensity = 68;
export type CeilingFixture = ReturnType<typeof createCeilingFixture>;

export function createCeilingFixture(scene: THREE.Scene, origin: THREE.Vector3,
  color: number, power: number, faulty: boolean, diffusers: THREE.MeshStandardMaterial[], glow = 2.4) {
  const spot = new THREE.SpotLight(color, power, 11, 1.18, .64, 2);
  spot.position.copy(origin);
  spot.target.position.copy(origin).y = 0;
  spot.shadow.bias = -.00012;
  spot.shadow.normalBias = .008;
  spot.shadow.camera.near = .12;
  spot.shadow.autoUpdate = false;
  scene.add(spot, spot.target);
  for (const diffuser of diffusers) {
    diffuser.emissive.setHex(color);
    diffuser.emissiveIntensity = glow;
  }
  return { spot, power, faulty, diffusers, glow, output: 1 };
}

export async function createLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer,
  torchMount: THREE.Group, fixtureMounts: THREE.Object3D[], ward: { fixtures: CeilingFixture[]; floorMeshes: THREE.Mesh[]; room: THREE.Group },
  onLampFlicker: (position: THREE.Vector3) => void, floor?: THREE.Mesh) {
  const path = import.meta.env.BASE_URL + 'assets/models/';
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [lit, dead] = await Promise.all([
    loader.loadAsync(path + 'corridor-troffer-lit.glb'), loader.loadAsync(path + 'corridor-troffer-dead.glb'),
  ]);
  const corridorLamps: CeilingFixture[] = [];
  for (const mount of fixtureMounts) {
    const index = Number(mount.name.slice('TrofferMount'.length));
    const fixture = corridorFixtures[index];
    const housing = (fixture ? lit.scene : dead.scene).clone(true);
    housing.rotation.y = Math.PI / 2;
    mount.add(housing);
    if (fixture) {
      // The baked atlas illuminates the inner tubes, which are hidden behind
      // the recessed diffuser when the fixture is viewed from the corridor.
      const lens = new THREE.MeshStandardMaterial({ color: 0xb7bdad, roughness: .48 });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.12, .52), lens);
      face.rotation.x = Math.PI / 2;
      face.position.y = -.008;
      housing.add(face);
      const diffusers = [lens];
      housing.traverse(object => {
        if (!(object instanceof THREE.Mesh) || object === face ||
          !(object.material instanceof THREE.MeshStandardMaterial) || !object.material.emissiveMap) return;
        object.material = object.material.clone();
        diffusers.push(object.material);
      });
      const origin = mount.getWorldPosition(new THREE.Vector3());
      origin.y -= .065;
      corridorLamps[index] = createCeilingFixture(scene, origin, fixture.color, fixture.power, fixture.faulty, diffusers);
    }
  }
  const lamps = [...corridorLamps, ...ward.fixtures];
  const noisyFixture = corridorLamps[1];
  const beamAngle = .39;
  const flashlight = new THREE.SpotLight(0xffead1, flashlightIntensity, 18, beamAngle, .88, 2);
  flashlight.name = 'Hand torch';
  flashlight.position.set(0, 0, -.116);
  flashlight.target.position.set(0, 0, -4);
  flashlight.map = makeBeamProfile(beamAngle);
  flashlight.shadow.bias = -.00014;
  flashlight.shadow.normalBias = .007;
  flashlight.shadow.camera.near = .14;
  flashlight.shadow.camera.far = 18;
  flashlight.shadow.camera.updateProjectionMatrix();
  torchMount.add(flashlight, flashlight.target);

  function isFlashlightOn() {
    return flashlight.intensity > 0;
  }

  function setFlashlight(on: boolean) {
    // Keep the spotlight registered in the same shader and shadow slots.
    flashlight.intensity = on ? flashlightIntensity : 0;
    flashlight.shadow.autoUpdate = on;
  }

  const targetType = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  function floorMirror(center: THREE.Vector3, width: number, length: number, surfaces: THREE.Mesh[]) {
    const mesh = new Reflector(new THREE.PlaneGeometry(width, length), {
      textureWidth: 384, textureHeight: 384, clipBias: .0018, multisample: 0,
    });
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(center);
    const material = mesh.material as THREE.ShaderMaterial;
    material.colorWrite = false;
    material.depthWrite = false;
    mesh.renderOrder = -10;
    const target = mesh.getRenderTarget();
    target.texture.type = targetType;
    target.texture.generateMipmaps = true;
    target.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const renderReflection = mesh.onBeforeRender;
    mesh.onBeforeRender = (...args) => {
      const wasVisible = surfaces.map(surface => surface.visible);
      surfaces.forEach(surface => { surface.visible = false; });
      try { renderReflection.call(mesh, ...args); }
      finally { surfaces.forEach((surface, index) => { surface.visible = wasVisible[index]; }); }
    };
    mesh.visible = false;
    scene.add(mesh);
    const projection: THREE.Matrix4 = material.uniforms.textureMatrix.value;
    return { mesh, target, projection };
  }

  const corridorMirror = floorMirror(new THREE.Vector3(0, .003, -13), 3.35, 29.8, floor ? [floor] : []);
  const wardBounds = new THREE.Box3();
  for (const surface of ward.floorMeshes) wardBounds.expandByObject(surface);
  const wardCenter = wardBounds.getCenter(new THREE.Vector3());
  const wardSize = wardBounds.getSize(new THREE.Vector3());
  wardCenter.y += .003;
  const wardMirror = floorMirror(wardCenter, wardSize.x, wardSize.z, ward.floorMeshes);
  const generator = new THREE.PMREMGenerator(renderer);
  const roomTarget = new THREE.WebGLCubeRenderTarget(128, { type: targetType });
  const roomCamera = new THREE.CubeCamera(.08, 31, roomTarget);
  roomCamera.position.set(0, 1.55, -10.2);
  setFlashlight(false);
  roomCamera.update(renderer, scene);
  const localProbe = generator.fromCubemap(roomTarget.texture);
  roomCamera.position.set(wardCenter.x, 1.48, wardCenter.z);
  roomCamera.update(renderer, scene);
  const wardProbe = generator.fromCubemap(roomTarget.texture);
  setFlashlight(true);
  roomTarget.dispose();
  ward.room.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    object.material.envMap = wardProbe.texture;
    object.material.envMapIntensity = .15;
    object.material.needsUpdate = true;
  });
  scene.environment = localProbe.texture;
  scene.environmentIntensity = .18;
  generator.dispose();

  const roomShadows = lamps.map(lamp => lamp.spot);
  const unpoweredMaterials = new Map<THREE.MeshStandardMaterial, { environment: number; emission: number }>();
  const roomEnvironmentIntensity = scene.environmentIntensity;
  let powerOff = false;
  function cutPower() {
    if (powerOff) return;
    powerOff = true;
    scene.environmentIntensity = 0;
    scene.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial) || unpoweredMaterials.has(material)) continue;
        unpoweredMaterials.set(material, { environment: material.envMapIntensity, emission: material.emissiveIntensity });
        if (material.envMap) material.envMapIntensity = 0;
        material.emissiveIntensity = 0;
      }
    });
  }

  function restorePower() {
    if (!powerOff) return;
    powerOff = false;
    scene.environmentIntensity = roomEnvironmentIntensity;
    for (const [material, state] of unpoweredMaterials) {
      material.envMapIntensity = state.environment;
      material.emissiveIntensity = state.emission;
    }
    unpoweredMaterials.clear();
  }

  let mirrorQuality = 0;
  let shadowBudget = 2;
  const maxTextureUnits = renderer.getContext().getParameter(renderer.getContext().MAX_TEXTURE_IMAGE_UNITS);
  function setQuality(index: number) {
    mirrorQuality = index;
    // Leave room for PBR maps, the torch cookie, IBL and the planar reflection.
    shadowBudget = Math.min([2, 4, 5, 6][index], maxTextureUnits <= 16 ? 4 : 6);
    const size = [768, 1024, 1536, 2048][index];
    for (const spot of roomShadows) {
      configureShadow(spot, size);
      spot.shadow.radius = size * .0035;
      spot.shadow.needsUpdate = true;
    }
    flashlight.castShadow = true;
    const torchSize = [768, 1024, 1536, 2048][index];
    configureShadow(flashlight, torchSize);
    flashlight.shadow.radius = torchSize * .00275;
  }

  const volumeLights = corridorLamps.map(({ spot }) =>
    new THREE.Vector4(spot.position.x, spot.position.y, spot.position.z, 0));
  const fogColors = corridorLamps.map(({ spot }) => spot.color);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function updateRoomShadows(eye: THREE.Vector3) {
    const nearby = roomShadows.slice()
      .sort((a, b) => a.position.distanceToSquared(eye) - b.position.distanceToSquared(eye))
      .slice(0, shadowBudget);
    for (const light of roomShadows) {
      const wasCasting = light.castShadow;
      light.castShadow = nearby.includes(light);
      if (!light.castShadow) continue;
      const active = nearby.indexOf(light) < 2 && light.position.distanceToSquared(eye) < 6.3 ** 2;
      const layers = light.shadow.camera.layers;
      const carriedShadow = layers.isEnabled(PLAYER_SHADOW_LAYER);
      if (active) layers.enable(PLAYER_SHADOW_LAYER);
      else layers.disable(PLAYER_SHADOW_LAYER);
      if (!wasCasting || active || carriedShadow) light.shadow.needsUpdate = true;
    }
  }

  function update(time: number, eye: THREE.Vector3,
    corridorOutput?: (position: THREE.Vector3) => number | undefined) {
    // Render one planar reflection per frame, even when both floors are in view.
    const inWard = eye.z < wardBounds.max.z;
    corridorMirror.mesh.visible = mirrorQuality >= 1 && !inWard;
    wardMirror.mesh.visible = mirrorQuality >= 1 && inWard;
    wardReflection.enabled.value = Number(wardMirror.mesh.visible);
    let lightChanged = false;
    for (const [index, lamp] of lamps.entries()) {
      const cycle = (time + index * 2.17) % (8.5 + index * .43);
      const stagedOutput = corridorOutput?.(lamp.spot.position);
      let output = powerOff ? 0 : (stagedOutput ?? 1);
      // Brief ballast dropouts with a dim recovery pulse.
      if (!powerOff && stagedOutput === undefined && lamp.faulty && !reduceMotion.matches) {
        output = .93 + .04 * Math.sin(time * 21.3 + index);
        if (lamp === noisyFixture) {
          const burst = (time + 2.17) % 7.8;
          // Three irregular ballast dropouts. The acoustic transient follows the light.
          if (burst < .18 || (burst >= .39 && burst < .50) || (burst >= .81 && burst < 1.05)) {
            output *= burst < .18 || burst >= .81 ? .035 : .21;
            if (lamp.output > .55) onLampFlicker(lamp.spot.position);
          }
        } else if (cycle < .60) {
          output *= cycle < .12 ? .13 : cycle > .27 && cycle < .42 ? .42 : .86;
        }
      }
      lamp.spot.intensity = lamp.power * output;
      for (const diffuser of lamp.diffusers) diffuser.emissiveIntensity = lamp.glow * output;
      if (Math.abs(lamp.output - output) > .3) lightChanged = true;
      lamp.output = output;
      if (index < volumeLights.length) volumeLights[index].w = lamp.power * output * .28;
    }
    updateRoomShadows(eye);
    return lightChanged;
  }

  const wardReflection = {
    texture: { value: wardMirror.target.texture },
    projection: { value: wardMirror.projection },
    center: { value: wardCenter },
    enabled: { value: 0 },
  };
  return {
    flashlight, isFlashlightOn, setFlashlight, cutPower, restorePower, isPowerOff: () => powerOff,
    setQuality, update, volumeLights, fogColors,
    corridorLampPositions: corridorLamps.map(lamp => lamp.spot.position),
    reflection: corridorMirror.target, reflectionProjection: corridorMirror.projection,
    wardMirrorTarget: wardMirror.target, wardReflection,
  };
}

function makeBeamProfile(angle: number) {
  const size = 256;
  const values = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + .5) / size * 2 - 1;
      const v = (y + .5) / size * 2 - 1;
      const lensAngle = Math.atan(Math.hypot(u * 1.025, v * .98) * Math.tan(angle));
      const r = lensAngle / angle;
      const core = .41 * Math.exp(-r * r * 1.55);
      const spill = .56 * Math.exp(-r * r * .36);
      const falloff = 1 - THREE.MathUtils.smoothstep(r, .42, 1.04);
      const i = (y * size + x) * 4;
      const value = Math.round(255 * (core + spill) * falloff);
      values.set([value, value, value, 255], i);
    }
  }
  const texture = new THREE.DataTexture(values, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function configureShadow(light: THREE.SpotLight, size: number) {
  if (light.shadow.mapSize.x === size) return;
  light.shadow.map?.dispose();
  light.shadow.map = null;
  light.shadow.mapSize.set(size, size);
  light.shadow.needsUpdate = true;
}

export function createDust(scene: THREE.Scene) {
  const count = 440;
  const positions = new Float32Array(count * 3);
  let seed = 8473;
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < count; i++) {
    positions.set([(random() - .5) * 2.82, .15 + random() * 2.65, 1 - random() * 28.5], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: {
      seconds: { value: 0 }, resolution: { value: 1 }, lamp: { value: new THREE.Vector3() },
      aim: { value: new THREE.Vector3() }, on: { value: 1 },
    },
    vertexShader: `
      uniform float seconds, resolution, on;
      uniform vec3 lamp, aim;
      varying float glint;
      void main() {
        vec3 p = position + vec3(sin(seconds*.35+position.z)*.11,
          cos(seconds*.43+position.x*5.)*.095, sin(seconds*.22+position.y*4.)*.15);
        vec3 offset = p - lamp;
        float distanceToLamp = length(offset);
        float beam = smoothstep(.967, .996, dot(normalize(offset), aim))
          * smoothstep(.12, .45, distanceToLamp) / (1.0 + distanceToLamp*distanceToLamp*.25);
        glint = min(.66, beam * on);
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(resolution*.0045 / max(1., -mv.z), 1., 5.);
      }`,
    fragmentShader: `
      varying float glint;
      void main() {
        float radius = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(vec3(.82,.74,.57), (1.0 - smoothstep(.08, 1., radius)) * glint);
      }`,
  });
  const dust = new THREE.Points(geometry, material);
  scene.add(dust);
  return dust;
}
