import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { heldKeyOrientation, placeHeldKey } from '../staffKey';

export async function createHeldTorch(camera: THREE.PerspectiveCamera) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const assets = import.meta.env.BASE_URL + 'assets/models/';
  const { scene: model } = await loader.loadAsync(assets + 'held-torch.glb');
  const mount = new THREE.Group();
  camera.add(mount);
  const view = new THREE.Scene();
  const viewCamera = new THREE.PerspectiveCamera(camera.fov, camera.aspect, .018, 2);
  const grip = new THREE.Group();
  view.add(grip);
  const photo = new THREE.Group();
  photo.name = 'Hervorgeholtes Patientenfoto';
  photo.position.set(-.118, -.069, -.43);
  photo.rotation.set(-.10, .14, -.13);
  photo.visible = false;
  view.add(photo);
  const key = new THREE.Group();
  key.name = 'Hervorgeholter Personalschlüssel';
  key.visible = false;
  view.add(key);
  grip.add(model);
  // The lens of the supplied model is on its positive glTF Z axis.
  model.rotation.y = Math.PI;
  model.rotation.z = Math.PI / 2;
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(.015, 32),
    new THREE.MeshBasicMaterial({ color: 0xffe6bd, side: THREE.DoubleSide }),
  );
  lens.position.z = -.114;
  grip.add(lens);


  const card = document.createElement('canvas');
  card.width = 384;
  card.height = 512;
  const print = card.getContext('2d')!;
  const photoTexture = new THREE.CanvasTexture(card);
  photoTexture.colorSpace = THREE.SRGBColorSpace;
  print.fillStyle = '#d1bd95';
  print.fillRect(0, 0, 384, 512);
  const portrait = new Image();
  portrait.onload = () => {
    print.drawImage(portrait, 15, 15, 354, 444);
    print.fillStyle = '#554637';
    print.font = 'italic 38px Georgia';
    print.fillText('Station 03', 22, 497);
    print.fillText('7', 332, 497);
    photoTexture.needsUpdate = true;
  };
  portrait.src = import.meta.env.BASE_URL + 'assets/images/ward-photo.webp';
  const cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(.167, .223),
    new THREE.MeshStandardMaterial({ map: photoTexture, emissiveMap: photoTexture, emissive: 0xffebce,
      emissiveIntensity: 0, roughness: .88, side: THREE.DoubleSide }));
  photo.add(cardMesh);

  const inspectionBeam = new THREE.SpotLight(0xffe6bd, 0, 1.1, .84, .83, 2);
  inspectionBeam.name = 'Taschenlampenkegel auf dem Foto';
  inspectionBeam.position.copy(lens.position);
  photo.add(inspectionBeam.target);
  grip.add(inspectionBeam);
  const inspectAim = new THREE.Quaternion();
  const inspectDirection = new THREE.Vector3();
  const beamForward = new THREE.Vector3(0, 0, -1);
  let photoRaised = 0;
  let photoOut = false;
  let keyRaised = 0;
  let keyOut = false;

  view.add(new THREE.HemisphereLight(0xc0d1cf, 0x514132, .46));
  const rim = new THREE.DirectionalLight(0xffe9cf, .68);
  rim.position.set(-.4, .58, -.65);
  view.add(rim);

  function pose(stride: number, gait: number, time: number, dt = .016) {
    const step = stride * .5;
    mount.position.set(
      .168 + Math.sin(step * .5) * .005 * gait,
      -.160 + Math.cos(step) * .006 * gait + Math.sin(time * 1.3) * .0014,
      -.285 + Math.sin(step) * .003 * gait,
    );
    mount.rotation.set(
      .054 + Math.sin(step) * .007 * gait,
      .064 + Math.sin(step * .5) * .006 * gait,
      -.075 + Math.cos(step * .5) * .010 * gait,
    );
    photoRaised = THREE.MathUtils.damp(photoRaised, Number(photoOut), 14, dt);
    photo.visible = photoOut || photoRaised > .012;
    photo.position.y = -.069 - (1 - photoRaised) * .32 + Math.sin(time * 1.8) * .002;
    photo.rotation.z = -.13 + Math.cos(step) * gait * .026;
    keyRaised = THREE.MathUtils.damp(keyRaised, Number(keyOut), 16, dt);
    key.visible = keyOut || keyRaised > .014;
    placeHeldKey(key.position, camera);
    key.position.y += (keyRaised - 1) * .28 + Math.sin(time * 1.75) * .0014;
    key.quaternion.copy(heldKeyOrientation);
    key.rotateZ(Math.cos(step) * gait * .027);
    if (photo.visible) {
      inspectDirection.copy(photo.position).sub(mount.position).normalize();
      inspectAim.setFromUnitVectors(beamForward, inspectDirection);
      mount.quaternion.slerp(inspectAim, photoRaised);
    }
    grip.position.copy(mount.position);
    grip.quaternion.copy(mount.quaternion);
  }

  function draw(renderer: THREE.WebGLRenderer, on: boolean) {
    lens.visible = on;
    inspectionBeam.intensity = on && photo.visible ? .62 * photoRaised : 0;
    cardMesh.material.emissiveIntensity = on && photo.visible ? .29 * photoRaised : 0;
    if (viewCamera.aspect !== camera.aspect) {
      viewCamera.aspect = camera.aspect;
      viewCamera.updateProjectionMatrix();
    }
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(view, viewCamera);
    renderer.autoClear = autoClear;
  }

  pose(0, 0, 0);
  return { mount, pose, draw,
    attachKey: (model: THREE.Object3D) => key.add(model.clone(true)),
    showPhoto: (show: boolean) => { photoOut = show; },
    showKey: (show: boolean) => { keyOut = show; },
  };
}
