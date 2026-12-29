import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { wardPuddles } from '../wetFloor';

const surfaceTypes = ['wall', 'plaster', 'floor', 'metal'] as const;
type SurfaceType = typeof surfaceTypes[number];
type Maps = { map: THREE.Texture; normalMap: THREE.Texture; aoMap: THREE.Texture };
type Detail = 1024 | 2048 | 4096;

const noiseSource = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(.1031, .11369));
  p += dot(p, p.yx + 19.19);
  return fract(p.x * p.y);
}
float surfaceNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x),
             mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y);
}
`;

function installWeathering(material: THREE.MeshPhysicalMaterial, kind: SurfaceType,
  paint: boolean, textureScale: number, detail: { value: number }, reflection: Reflection) {
  material.customProgramCacheKey = () => `weather/${kind}/${paint}/${textureScale}/${material.name}`;
  material.onBeforeCompile = shader => {
    shader.uniforms.surfaceDetail = detail;
    shader.uniforms.floorReflection = reflection.texture;
    shader.uniforms.floorProjection = reflection.projection;
    shader.uniforms.floorReflectionStrength = reflection.strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 surfaceWorld;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        surfaceWorld = (modelMatrix * vec4(position, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 surfaceWorld;
        uniform float surfaceDetail;
        uniform sampler2D floorReflection;
        uniform mat4 floorProjection;
        uniform float floorReflectionStrength;
        ${noiseSource}`)
      .replace('#include <map_fragment>', `
        vec2 uvA = vMapUv * ${textureScale.toFixed(2)};
        vec2 uvB = uvA * 0.63 + vec2(0.37, 0.73);
        float coverage = smoothstep(.29, .72, surfaceNoise(uvA * 1.4));
        if (surfaceDetail < .5) coverage = 0.0;
        vec4 packedSurface = texture2D(aoMap, uvA);
        vec3 photographicColor = texture2D(map, uvA).rgb;
        if (surfaceDetail > .5) {
          packedSurface = mix(packedSurface, texture2D(aoMap, uvB), coverage);
          photographicColor = mix(photographicColor, texture2D(map, uvB).rgb, coverage);
        }
        float wetness = 0.0;
        vec3 patina = vec3(1);
        ${kind === 'floor' ? `
          vec2 floorUV = surfaceWorld.xz;
          float slick = surfaceNoise(floorUV * vec2(1.7, .61)) * .7 +
                        surfaceNoise(floorUV * 4.0) * .3;
          wetness = smoothstep(.34, .68, slick);
          vec2 tiles = floorUV / .61;
          vec2 edge = min(fract(tiles), 1.0 - fract(tiles));
          float seam = 1.0 - smoothstep(.003, max(.014, fwidth(tiles.y)), min(edge.x, edge.y));
          float tileShade = mix(.85, 1.07, hash21(floor(tiles)));
          patina *= tileShade * (1.0 - .32 * seam) * (1.0 - .48 * wetness);
        ` : ''}
        ${material.name === 'Ceiling' ? `
          vec2 panelUV = (surfaceWorld.xz + vec2(.30,.20)) / .60;
          vec2 panelEdge = min(fract(panelUV), 1.0-fract(panelUV));
          float border = 1.0 - smoothstep(.002, max(.012, fwidth(panelUV.y)), min(panelEdge.x,panelEdge.y));
          patina *= mix(.86, 1.04, hash21(floor(panelUV))) * (1.0 - border*.26);
        ` : ''}
        ${kind === 'wall' || kind === 'plaster' ? `
          vec2 wallUV = vec2(surfaceWorld.z + surfaceWorld.x * .35, surfaceWorld.y);
          float drift = surfaceNoise(wallUV * vec2(2.3,1.3));
          float leak = surfaceNoise((wallUV + vec2(.15*drift,0.0)) * vec2(2.8,.47)) * .55 +
                       surfaceNoise(wallUV * vec2(10.0,2.1)) * .45;
          float damp = smoothstep(.56, .80, leak) *
                       smoothstep(1.5, 2.98, surfaceWorld.y + drift*.4);
          float risingDamp = (1.0 - smoothstep(.03, .57, surfaceWorld.y)) * leak;
          float dust = 1.0 - smoothstep(.1, .8, packedSurface.r);
          patina *= mix(vec3(1.10, 1.04, .94), vec3(.33, .29, .21),
                       clamp(damp * .75 + risingDamp * .64 + dust * .28, 0.0, 1.0));
          ${paint ? `
            float chips = smoothstep(.62, .83, abs(packedSurface.a - .23) +
                                  surfaceNoise(wallUV * 8.5) * .5);
            photographicColor = mix(photographicColor, vec3(.38, .30, .22),
                                    chips * (.45 + risingDamp));
          ` : ''}
        ` : ''}
        ${kind === 'metal' ? `
          float corroded = smoothstep(.23,.66,photographicColor.r-photographicColor.b) *
                           smoothstep(.31,.79,surfaceNoise(uvA*1.72));
          float detailValue = dot(photographicColor,vec3(.2126,.7152,.0722));
          vec3 enamel = vec3(.32,.43,.39)*mix(.79,1.17,detailValue);
          photographicColor = mix(enamel, photographicColor*vec3(.85,.89,.92),corroded*.55);
        ` : ''}
        diffuseColor.rgb *= photographicColor * patina;
      `)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = clamp(roughness * packedSurface.g +
          ${kind === 'metal' ? '.16' : '.10'}, .18, 1.0);
        roughnessFactor = mix(roughnessFactor, .125, wetness * .91);
      `)
      .replace('#include <metalnessmap_fragment>', `
        float metalnessFactor = metalness * packedSurface.b;
      `)
      .replace('#include <normal_fragment_maps>', `
        vec3 photoNormal = texture2D(normalMap, uvA).xyz * 2.0 - 1.0;
        if (surfaceDetail > .5) {
          photoNormal = mix(photoNormal, texture2D(normalMap, uvB).xyz * 2.0 - 1.0, coverage);
        }
        photoNormal.xy *= normalScale;
        ${kind === 'floor' ? 'photoNormal.xy *= mix(.9,.20,wetness);' : ''}
        normal = normalize(tbn * photoNormal);
        // Use the source height gradient for micro-relief without altering the mesh.
        if (surfaceDetail > .5) {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 sx = cross(dy, normal), sy = cross(normal, dx);
          float det = dot(dx, sx);
          vec3 gradient = dFdx(packedSurface.a) * sx + dFdy(packedSurface.a) * sy;
          normal = normalize(max(abs(det), 1e-8) * normal - sign(det) * gradient *
            mix(.0025,.00025,wetness));
        }
      `)
      .replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment
        .replace('texture2D( aoMap, vAoMapUv ).r', 'packedSurface.r'))
      .replace('#include <opaque_fragment>', `
        ${kind === 'floor' ? `
          if (floorReflectionStrength > 0.0 && surfaceWorld.y > -.015) {
            vec4 reflectionUv = floorProjection * vec4(surfaceWorld.x, -surfaceWorld.z - 13.0, 0, 1);
            vec2 sampleUv = reflectionUv.xy / reflectionUv.w + photoNormal.xy * .0035;
            float edgeFade = smoothstep(0.0,.045,min(min(sampleUv.x,sampleUv.y),
               min(1.0-sampleUv.x,1.0-sampleUv.y)));
            vec3 mirrored = textureLod(floorReflection, sampleUv, .20 + roughnessFactor * 4.0).rgb;
            float fresnel = .0204 + .9796 * pow(1.0 - clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),5.0);
            outgoingLight += mirrored * edgeFade * max(fresnel, .035 + wetness*.047) *
              floorReflectionStrength * mix(.16,.88,wetness) * (1.0 - .36 * roughnessFactor);
          }
        ` : ''}
        #include <opaque_fragment>`);
  };
}

type Reflection = {
  texture: { value: THREE.Texture | null };
  projection: { value: THREE.Matrix4 };
  strength: { value: number };
};

export async function createMaterials(renderer: THREE.WebGLRenderer, assets: string) {
  const loader = new KTX2Loader().setWorkerLimit(2).detectSupport(renderer);
  const maps = new Map<string, Maps>();
  const pending = new Map<string, Promise<Maps>>();
  const materials: { kind: SurfaceType; material: THREE.MeshPhysicalMaterial }[] = [];
  const byName = new Map<string, THREE.Material>();
  const detail = { value: 1 };
  const reflection: Reflection = {
    texture: { value: null }, projection: { value: new THREE.Matrix4() }, strength: { value: 0 },
  };
  let generation = 0;
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  async function load(kind: SurfaceType, resolution: Detail) {
    const key = `${kind}-${resolution}`;
    const cached = maps.get(key);
    if (cached) return cached;
    const loading = pending.get(key);
    if (loading) return loading;
    const request = Promise.all(['color', 'normal', 'surface'].map(
      name => loader.loadAsync(`${assets}textures/pbr/${key}-${name}.ktx2`)
        .then(texture => {
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
          texture.anisotropy = Math.min(12, anisotropy);
          texture.needsUpdate = true;
          return texture;
        })
    )).then(([map, normalMap, aoMap]) => {
      const result = { map, normalMap, aoMap };
      maps.set(key, result);
      return result;
    }).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  }

  await Promise.all(surfaceTypes.map(kind => load(kind, 1024)));

  function get(key: string) {
    const cached = byName.get(key);
    if (cached) return cached;

    let material: THREE.MeshPhysicalMaterial;
    if (key === 'Wired glass') {
      material = new THREE.MeshPhysicalMaterial({
        color: 0x536861, roughness: .34, ior: 1.52, thickness: .009,
        attenuationColor: new THREE.Color(0x687d70), attenuationDistance: .10,
        clearcoat: .24, clearcoatRoughness: .23,
      });
    } else {
      const settings = {
        'Wall plaster': ['wall', 0x79a99f, .92, 0, .64, 1],
        'Ceiling': ['plaster', 0xaaa79c, .98, 0, .48, .96],
        'Wall paint': ['plaster', 0x6a978d, .93, 0, .64, .77],
        'Floor': ['floor', 0x658078, .66, 0, .58, .84],
        'Door enamel': ['metal', 0x83958e, .82, .33, .47, 2.8],
        'Steel': ['metal', 0xbfbeb9, .79, .84, .57, 4.3],
        'Rubber': ['metal', 0x595951, .97, 0, .29, 2.5],
      } as const;
      if (!(key in settings)) return undefined;
      const [kind, color, roughness, metalness, normal, repeat] = settings[key as keyof typeof settings];
      material = new THREE.MeshPhysicalMaterial({
        ...maps.get(`${kind}-1024`)!,
        color, roughness, metalness, aoMapIntensity: .82,
        normalScale: new THREE.Vector2(normal, normal),
        clearcoat: kind === 'floor' ? .26 : 0,
        clearcoatRoughness: .34,
      });
      installWeathering(material, kind, key === 'Wall paint' || key === 'Door enamel', repeat, detail, reflection);
      materials.push({ kind, material });
    }
    material.name = key;
    byName.set(key, material);
    return material;
  }

  async function setDetail(resolution: Detail, complex: boolean) {
    const request = ++generation;
    detail.value = Number(complex);
    const glass = byName.get('Wired glass');
    if (glass instanceof THREE.MeshPhysicalMaterial) glass.transmission = complex ? .55 : 0;
    // Keep the 1K textures on screen while larger GPU-ready mip chains stream in.
    // Ultra upgrades only the two largest surfaces.
    const settled = await Promise.allSettled(surfaceTypes.map(async kind => {
      const size = resolution === 4096 && kind !== 'wall' && kind !== 'floor' ? 2048 : resolution;
      const textures = await load(kind, size);
      if (request !== generation) return;
      for (const entry of materials) {
        if (entry.kind !== kind) continue;
        Object.assign(entry.material, textures, { roughnessMap: textures.aoMap, metalnessMap: textures.aoMap });
        entry.material.needsUpdate = true;
      }
    }));
    if (request === generation) {
      const active = new Set(materials.map(entry => entry.material.map));
      for (const [key, texture] of maps) {
        if (key.endsWith('-1024') || active.has(texture.map)) continue;
        Object.values(texture).forEach(map => map.dispose());
        maps.delete(key);
      }
    }
    return request === generation && settled.some(result => result.status === 'rejected');
  }

  return { get, setDetail, reflection };
}

export function applyWardWetFloor(surfaces: THREE.Mesh[], reflection: {
  texture: { value: THREE.Texture };
  projection: { value: THREE.Matrix4 };
  center: { value: THREE.Vector3 };
  enabled: { value: number };
}) {
  const materials = new Set(surfaces.map(surface => surface.material));
  for (const material of materials) {
    if (!(material instanceof THREE.MeshStandardMaterial)) continue;
    material.customProgramCacheKey = () => 'f07-wet-vinyl';
    material.onBeforeCompile = shader => {
      shader.uniforms.wardMirror = reflection.texture;
      shader.uniforms.wardProjection = reflection.projection;
      shader.uniforms.wardCenter = reflection.center;
      shader.uniforms.wardMirrorEnabled = reflection.enabled;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 wardSurface;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          wardSurface = (modelMatrix * vec4(position, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 wardSurface;
          uniform sampler2D wardMirror;
          uniform mat4 wardProjection;
          uniform vec3 wardCenter;
          uniform float wardMirrorEnabled;
          ${noiseSource}
          float spill(vec2 point, vec2 center, vec2 scale) {
            vec2 offset = point - center;
            float fringe = (surfaceNoise(point * 4.7) - .5) * .32 +
                           (surfaceNoise(point * 17.) - .5) * .12;
            return 1.0 - smoothstep(.70, 1.10, length(offset / scale) + fringe);
          }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 floorPoint = wardSurface.xz - wardCenter.xz;
          // Collect runoff along the window wall, with smaller isolated damp patches.
          float wet = 0.0;
          ${wardPuddles.map(([x, z, width, length]) => `wet = max(wet, spill(floorPoint,
            vec2(${x.toFixed(2)},${z.toFixed(2)}), vec2(${width.toFixed(2)},${length.toFixed(2)})));`).join('')}
          float waterFilm = wet * mix(.65, 1.0, surfaceNoise(floorPoint * 3.2));
          diffuseColor.rgb *= mix(1.0, .66, waterFilm);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(max(.21, roughnessFactor), .085, waterFilm);`)
        .replace('#include <opaque_fragment>', `
          if (wardMirrorEnabled > .5 && wet > .005) {
            vec2 p = wardSurface.xz - wardCenter.xz;
            vec4 projected = wardProjection * vec4(p.x, -p.y, 0.0, 1.0);
            vec2 uv = projected.xy / max(.001, projected.w);
            uv += vec2(surfaceNoise(p * 11.0), surfaceNoise(p.yx * 13.0)) * .0016 - .0008;
            float border = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
            float fade = smoothstep(0.0, .035, border) * step(.001, projected.w);
            vec3 mirrored = textureLod(wardMirror, uv, .30 + 4.8 * roughnessFactor).rgb;
            float viewAngle = clamp(dot(normalize(cameraPosition - wardSurface), vec3(0,1,0)), 0.0, 1.0);
            float fresnel = .0204 + .9796 * pow(1.0 - viewAngle, 5.0);
            outgoingLight = mix(outgoingLight, mirrored, fade * waterFilm * fresnel);
          }
          #include <opaque_fragment>`);
    };
    material.needsUpdate = true;
  }
}
