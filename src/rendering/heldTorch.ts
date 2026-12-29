import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function createHeldTorch(camera: THREE.PerspectiveCamera) {
  const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(import.meta.env.BASE_URL + 'assets/models/held-torch.glb');
  const mount = new THREE.Group();
  camera.add(mount);
  const view = new THREE.Scene();
  const viewCamera = new THREE.PerspectiveCamera(camera.fov, camera.aspect, .018, 2);
  const grip = new THREE.Group();
  view.add(grip);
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

  const leather = new THREE.MeshStandardMaterial({ color: 0x232824, roughness: .91 });
  const seam = new THREE.MeshStandardMaterial({ color: 0x171c19, roughness: .96 });
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), leather);
  palm.scale.set(.043, .032, .063);
  palm.position.set(.017, -.034, .024);
  palm.rotation.z = -.18;
  grip.add(palm);
  const wrist = new THREE.Mesh(new THREE.CapsuleGeometry(.031, .105, 5, 16), seam);
  wrist.position.set(.048, -.076, .075);
  wrist.rotation.set(.99, 0, -.38);
  grip.add(wrist);
  for (let i = 0; i < 3; i++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(.0085, .020, 5, 12), leather);
    finger.position.set(-.022, -.016, -.010 + .020 * i);
    finger.rotation.z = -.56;
    grip.add(finger);
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(.011, .031, 5, 12), leather);
  thumb.position.set(.031, .005, .029);
  thumb.rotation.x = 1.15;
  grip.add(thumb);

  view.add(new THREE.HemisphereLight(0xc0d1cf, 0x514132, .46));
  const rim = new THREE.DirectionalLight(0xffe9cf, .68);
  rim.position.set(-.4, .58, -.65);
  view.add(rim);

  function pose(stride: number, gait: number, time: number) {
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
    grip.position.copy(mount.position);
    grip.quaternion.copy(mount.quaternion);
  }

  function draw(renderer: THREE.WebGLRenderer, on: boolean) {
    lens.visible = on;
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
  return { mount, pose, draw };
}
