import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const heldKeyOrientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.76, -.20, .21));

export function placeHeldKey(target: THREE.Vector3, camera: THREE.PerspectiveCamera) {
  const depth = .39;
  const halfWidth = depth * Math.tan(THREE.MathUtils.degToRad(camera.fov * .5)) * camera.aspect;
  return target.set(-Math.max(0, Math.min(halfWidth * .82, halfWidth - .057)), -.13, -depth);
}

export async function loadStaffKey() {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(import.meta.env.BASE_URL + 'assets/models/staff-key.glb');
  return scene;
}

export function createStaffKeyLock(scene: THREE.Scene, hinge: THREE.Object3D, key: THREE.Object3D,
  camera: THREE.PerspectiveCamera, handle: THREE.Vector3, turnSound: (position: THREE.Vector3) => void,
  unlock: () => void) {
  const ray = new THREE.Raycaster(handle.clone().add(new THREE.Vector3(-.14, -.115, .01)),
    new THREE.Vector3(1, 0, 0), 0, .35);
  const face = ray.intersectObject(hinge, true)[0]?.point;
  const socket = face?.clone().add(new THREE.Vector3(-.005, 0, 0)) ?? ray.ray.at(.21, new THREE.Vector3());
  if (face) {
    const lock = new THREE.Group();
    lock.name = 'Schließzylinder an der Personaltür';
    lock.position.copy(hinge.worldToLocal(face));
    hinge.add(lock);
    const metal = new THREE.MeshStandardMaterial({ color: 0x777b70, roughness: .36, metalness: .78 });
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(.017, .017, .009, 18), metal);
    cylinder.position.x = -.0015;
    cylinder.rotation.z = Math.PI / 2;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(.002, .018, .004), new THREE.MeshStandardMaterial({ color: 0x151713 }));
    slot.position.x = -.006;
    lock.add(cylinder, slot);
  }
  const inserted = key.clone(true);
  inserted.name = 'Personalschlüssel am Türschloss';
  inserted.visible = false;
  scene.add(inserted);
  const start = new THREE.Vector3();
  const startOrientation = new THREE.Quaternion();
  const straight = new THREE.Quaternion();
  const approach = socket.clone().add(new THREE.Vector3(-.087, 0, 0));
  const fitted = socket.clone().add(new THREE.Vector3(-.022, 0, 0));
  const out = new THREE.Vector3();
  let time = -1;

  return {
    busy: () => time >= 0,
    begin() {
      camera.localToWorld(placeHeldKey(start, camera));
      out.copy(start).y -= .08;
      camera.getWorldQuaternion(startOrientation).multiply(heldKeyOrientation);
      inserted.position.copy(start);
      inserted.quaternion.copy(startOrientation);
      inserted.visible = true;
      time = 0;
    },
    update(dt: number) {
      if (time < 0) return;
      const previous = time;
      time += dt;
      if (time < .42) {
        const fraction = THREE.MathUtils.smoothstep(time, 0, .42);
        inserted.position.lerpVectors(start, approach, fraction);
        inserted.quaternion.slerpQuaternions(startOrientation, straight, fraction);
      } else if (time < .63) {
        inserted.position.lerpVectors(approach, fitted, THREE.MathUtils.smoothstep(time, .42, .63));
        inserted.quaternion.copy(straight);
      } else if (time < 1.03) {
        inserted.position.copy(fitted);
        inserted.rotation.set(Math.PI / 2 * THREE.MathUtils.smoothstep(time, .63, 1.03), 0, 0);
        if (previous < .85 && time >= .85) turnSound(socket);
      } else {
        inserted.position.lerpVectors(fitted, out, THREE.MathUtils.smoothstep(time, 1.11, 1.43));
        inserted.rotation.x = Math.PI / 2 * (1 - THREE.MathUtils.smoothstep(time, 1.05, 1.22));
        if (time >= 1.43) {
          time = -1;
          inserted.visible = false;
          unlock();
        }
      }
    },
  };
}
