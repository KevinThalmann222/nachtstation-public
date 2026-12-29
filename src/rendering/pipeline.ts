import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmosphere, bloom, fullscreen, output, temporal } from './shaders';
import type { createLighting, createDust } from './lighting';

export const profiles = [
  { texture: 1024, min: .72, max: .90, ao: 0, rays: 0, volume: 0, temporal: 0, mirror: 0, fxScale: .50, samples: 0 },
  { texture: 1024, min: .80, max: 1.0, ao: 5, rays: 0, volume: 15, temporal: .80, mirror: .40, fxScale: .54, samples: 0 },
  { texture: 2048, min: .86, max: 1.18, ao: 8, rays: 16, volume: 21, temporal: .85, mirror: .50, fxScale: .58, samples: 0 },
  { texture: 4096, min: .93, max: 1.40, ao: 10, rays: 26, volume: 28, temporal: .88, mirror: .65, fxScale: .66, samples: 2 },
] as const;

const samples = [
  [0, -1 / 6], [-.25, 1 / 6], [.25, -7 / 18], [-.375, -1 / 18],
  [.125, 5 / 18], [-.125, -5 / 18], [.375, 1 / 18], [-.4375, 7 / 18],
];

export function createPipeline(renderer: THREE.WebGLRenderer, scene: THREE.Scene,
  camera: THREE.PerspectiveCamera, lighting: Awaited<ReturnType<typeof createLighting>>,
  dust: ReturnType<typeof createDust>) {
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    type, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sampleCounts: Int32Array = gl.getInternalformatParameter(
    gl.RENDERBUFFER, hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES,
  );
  const target = () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const effects = target();
  let historyRead = target();
  let historyWrite = target();
  const bloomX = target();
  const bloomY = target();
  const pixel = new THREE.Vector2();
  const effectPixel = new THREE.Vector2();
  const invProjection = new THREE.Matrix4();
  const projection = new THREE.Matrix4();
  const previousVP = new THREE.Matrix4();
  const liveVP = new THREE.Matrix4();
  const previousUnjitteredVP = new THREE.Matrix4();
  const currentUnjitteredVP = new THREE.Matrix4();
  const eye = new THREE.Vector3();
  const torchPosition = new THREE.Vector3();
  const torchDirection = new THREE.Vector3();
  const inputs = {
    sceneDepth: { value: sceneTarget.depthTexture }, invProjection: { value: invProjection },
    projection: { value: projection }, cameraWorld: { value: camera.matrixWorld }, pixel: { value: pixel },
  };
  function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, toneMapped = false) {
    return new THREE.ShaderMaterial({
      uniforms, vertexShader: fullscreen, fragmentShader, depthTest: false, depthWrite: false, toneMapped,
    });
  }
  const atmospherePass = pass(atmosphere, {
    ...inputs, sceneColor: { value: sceneTarget.texture }, eye: { value: eye },
    torchPosition: { value: torchPosition }, torchDirection: { value: torchDirection },
    torchShadow: { value: null }, torchMatrix: { value: lighting.flashlight.shadow.matrix },
    torchAperture: { value: Math.cos(lighting.flashlight.angle) },
    lamps: { value: lighting.volumeLights }, lampColors: { value: lighting.fogColors },
    torch: { value: 1 }, time: { value: 0 }, aoSamples: { value: 0 },
    reflectionSteps: { value: 0 }, volumeSteps: { value: 0 },
  });
  const temporalPass = pass(temporal, {
    ...inputs, previousVP: { value: previousVP }, sceneColor: { value: sceneTarget.texture },
    effects: { value: effects.texture }, history: { value: historyRead.texture },
    effectPixel: { value: effectPixel }, historyWeight: { value: 0 }, hdr: { value: hdr },
  });
  const blurPass = pass(bloom, {
    image: { value: historyWrite.texture }, stepSize: { value: new THREE.Vector2() },
    sourcePixel: { value: pixel }, threshold: { value: 1.0 },
  });
  const outputPass = pass(output, {
    ...inputs, currentUnjitteredVP: { value: currentUnjitteredVP }, previousUnjitteredVP: { value: previousUnjitteredVP },
    image: { value: historyWrite.texture }, glow: { value: bloomY.texture },
    bloomAmount: { value: .13 }, shutter: { value: 0 }, motionSamples: { value: 7 }, frame: { value: 0 }, dof: { value: 0 },
    hdr: { value: Number(hdr) }, spatialAA: { value: false },
  }, true);
  const quad = new FullScreenQuad(outputPass);
  let frame = 0;
  let historyValid = false;
  let motionHistoryValid = false;
  let wasPlaying = false;
  let flashlightWasOn = lighting.isFlashlightOn();
  let profileIndex = 1;
  let scale = 1;
  let width = 1;
  let height = 1;
  let elapsed = 0;
  let averageMs = 16.7;

  function draw(material: THREE.ShaderMaterial, destination: THREE.WebGLRenderTarget | null) {
    renderer.setRenderTarget(destination);
    quad.material = material;
    quad.render(renderer);
  }

  function resizeTargets() {
    const w = Math.max(2, Math.round(width * scale));
    const h = Math.max(2, Math.round(height * scale));
    sceneTarget.setSize(w, h);
    historyRead.setSize(w, h);
    historyWrite.setSize(w, h);
    const fxScale = profiles[profileIndex].fxScale;
    effects.setSize(Math.ceil(w * fxScale), Math.ceil(h * fxScale));
    bloomX.setSize(Math.ceil(w * .37), Math.ceil(h * .37));
    bloomY.setSize(bloomX.width, bloomX.height);
    pixel.set(1 / w, 1 / h);
    effectPixel.set(1 / effects.width, 1 / effects.height);
    const mirror = profiles[profileIndex].mirror;
    if (mirror > 0) {
      const mirrorWidth = Math.max(32, Math.ceil(w * mirror));
      const mirrorHeight = Math.max(32, Math.ceil(h * mirror));
      lighting.reflection.setSize(mirrorWidth, mirrorHeight);
      lighting.wardMirrorTarget.setSize(mirrorWidth, mirrorHeight);
    }
    historyValid = false;
    motionHistoryValid = false;
  }

  function supportedScale() {
    return Math.max(profiles[profileIndex].min, Math.min(window.devicePixelRatio || 1, profiles[profileIndex].max));
  }

  function setProfile(index: number) {
    profileIndex = index;
    scale = supportedScale();
    elapsed = 0;
    averageMs = 16.7;
    const profile = profiles[index];
    const samples = [...sampleCounts].find(count => count <= profile.samples) ?? 0;
    if (sceneTarget.samples !== samples) {
      sceneTarget.dispose();
      sceneTarget.samples = samples;
    }
    atmospherePass.uniforms.aoSamples.value = profile.ao;
    atmospherePass.uniforms.reflectionSteps.value = profile.rays;
    atmospherePass.uniforms.volumeSteps.value = profile.volume;
    outputPass.uniforms.spatialAA.value = !hdr || !profile.temporal;
    outputPass.uniforms.motionSamples.value = [5, 7, 9, 11][index];
    renderer.transmissionResolutionScale = index > 1 ? .55 : .4;
    lighting.setQuality(index);
    resizeTargets();
  }

  function resize(nextWidth: number, nextHeight: number) {
    width = nextWidth;
    height = nextHeight;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height);
    resizeTargets();
  }

  function render(time: number, playing: boolean, frameSeconds: number, cinematic: boolean,
    corridorOutput?: (position: THREE.Vector3) => number | undefined) {
    const profile = profiles[profileIndex];
    if (playing && frameSeconds > 0) {
      const measured = Math.min(frameSeconds, .25);
      elapsed += measured;
      averageMs += (measured * 1000 - averageMs) * .055;
      if (elapsed > 1.8) {
        const change = averageMs > 22.5 ? -.11 : averageMs < 17.4 ? .065 : 0;
        const next = THREE.MathUtils.clamp(scale + change, profile.min, supportedScale());
        if (Math.abs(next - scale) > .025) {
          scale = next;
          resizeTargets();
        }
        elapsed = 0;
      }
    }

    frame++;
    camera.updateMatrixWorld(true);
    currentUnjitteredVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const [jx, jy] = samples[frame % samples.length];
    if (hdr && profile.temporal) {
      camera.projectionMatrix.elements[8] += jx * pixel.x * 2;
      camera.projectionMatrix.elements[9] += jy * pixel.y * 2;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    projection.copy(camera.projectionMatrix);
    invProjection.copy(camera.projectionMatrixInverse);
    liveVP.multiplyMatrices(projection, camera.matrixWorldInverse);
    camera.getWorldPosition(eye);
    lighting.flashlight.getWorldPosition(torchPosition);
    lighting.flashlight.target.getWorldPosition(torchDirection).sub(torchPosition).normalize();
    const flashlightOn = lighting.isFlashlightOn();
    if (flashlightOn !== flashlightWasOn) historyValid = false;
    flashlightWasOn = flashlightOn;
    if (lighting.update(time, eye, corridorOutput)) historyValid = false;
    dust.visible = profileIndex >= 1;
    dust.geometry.setDrawRange(0, [0, 170, 300, 440][profileIndex]);
    dust.material.uniforms.seconds.value = time;
    dust.material.uniforms.resolution.value = sceneTarget.height;
    dust.material.uniforms.lamp.value.copy(torchPosition);
    dust.material.uniforms.aim.value.copy(torchDirection);
    dust.material.uniforms.on.value = Number(flashlightOn);

    renderer.setRenderTarget(sceneTarget);
    renderer.render(scene, camera);
    if (hdr && profile.temporal) {
      camera.projectionMatrix.elements[8] -= jx * pixel.x * 2;
      camera.projectionMatrix.elements[9] -= jy * pixel.y * 2;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }

    atmospherePass.uniforms.torch.value = Number(flashlightOn);
    const torchDepth = lighting.flashlight.shadow.map?.depthTexture;
    const shadowedVolume = profileIndex >= 2 && !!torchDepth;
    if (shadowedVolume !== ('SHADOWED_TORCH' in atmospherePass.defines)) {
      if (shadowedVolume) atmospherePass.defines.SHADOWED_TORCH = 1;
      else delete atmospherePass.defines.SHADOWED_TORCH;
      atmospherePass.needsUpdate = true;
    }
    atmospherePass.uniforms.torchShadow.value = torchDepth;
    atmospherePass.uniforms.time.value = time;
    draw(atmospherePass, effects);
    temporalPass.uniforms.history.value = historyRead.texture;
    temporalPass.uniforms.historyWeight.value = hdr && historyValid ? profile.temporal : 0;
    draw(temporalPass, historyWrite);

    blurPass.uniforms.image.value = historyWrite.texture;
    blurPass.uniforms.threshold.value = hdr ? .95 : .7;
    blurPass.uniforms.stepSize.value.set(1.45 / bloomX.width, 0);
    draw(blurPass, bloomX);
    blurPass.uniforms.image.value = bloomX.texture;
    blurPass.uniforms.threshold.value = 0;
    blurPass.uniforms.stepSize.value.set(0, 1.45 / bloomY.height);
    draw(blurPass, bloomY);

    outputPass.uniforms.image.value = historyWrite.texture;
    outputPass.uniforms.frame.value = frame % 64;
    const movingView = playing && wasPlaying && motionHistoryValid && frameSeconds < .30 && !reduceMotion.matches;
    // Scale projected travel to a fixed exposure time, regardless of refresh rate.
    outputPass.uniforms.shutter.value = movingView ? Math.min(1.75, .022 / frameSeconds) : 0;
    outputPass.uniforms.dof.value = !playing && !cinematic && profileIndex >= 2 ? .7 : 0;
    draw(outputPass, null);
    previousVP.copy(liveVP);
    previousUnjitteredVP.copy(currentUnjitteredVP);
    wasPlaying = playing;
    motionHistoryValid = true;
    [historyRead, historyWrite] = [historyWrite, historyRead];
    historyValid = true;
  }

  function resetHistory() {
    historyValid = false;
    motionHistoryValid = false;
  }

  return { setProfile, resize, render, resetHistory };
}
