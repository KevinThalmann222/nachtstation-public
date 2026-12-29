import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function createPowerBox(scene: THREE.Scene, world: RAPIER.World, camera: THREE.Camera) {
  const { scene: cabinet } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(import.meta.env.BASE_URL + 'assets/models/power-box.glb');
  const box = new THREE.Group();
  box.name = 'Stromkasten · Flur';
  box.position.set(1.477, 1.37, -4.85);
  box.rotation.y = -Math.PI / 2;
  scene.add(box);
  box.add(cabinet);
  const door = cabinet.getObjectByName('power_box_01_door_export');
  if (!door) throw new Error('Die Tür des Stromkastens fehlt.');
  const hinge = new THREE.Group();
  hinge.name = 'Scharnier Stromkasten';
  hinge.position.set(-.171, 0, .046);
  box.add(hinge);
  box.updateMatrixWorld(true);
  hinge.attach(door);
  cabinet.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  const steel = new THREE.MeshStandardMaterial({ color: 0x484742, roughness: .75, metalness: .42 });
  const conduit = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, 1.36, 12), steel);
  conduit.position.set(.13, .92, -.004);
  box.add(conduit);
  const switchBase = new THREE.Mesh(new THREE.BoxGeometry(.061, .080, .017), steel);
  switchBase.position.set(.085, -.077, .044);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.040, .028, .025),
    new THREE.MeshStandardMaterial({ color: 0x9b4838, roughness: .64 }));
  switchBase.add(handle);
  handle.position.set(0, .016, .018);
  box.add(switchBase);

  const sign = document.createElement('canvas');
  sign.width = 380;
  sign.height = 84;
  const ink = sign.getContext('2d')!;
  ink.fillStyle = '#d1bc8a';
  ink.fillRect(0, 0, 380, 84);
  ink.strokeStyle = '#4d4936';
  ink.lineWidth = 3;
  ink.strokeRect(5, 5, 370, 74);
  ink.font = 'bold 33px monospace';
  ink.textAlign = 'center';
  ink.fillStyle = '#302e24';
  ink.fillText('STROMKASTEN', 190, 53);
  const texture = new THREE.CanvasTexture(sign);
  texture.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.276, .061), new THREE.MeshStandardMaterial({ map: texture }));
  plate.position.set(0, .297, .001);
  box.add(plate);

  const usePoint = switchBase.getWorldPosition(new THREE.Vector3());
  const volume = new THREE.Sphere(usePoint, .31);
  const ray = new THREE.Ray();
  world.createCollider(RAPIER.ColliderDesc.cuboid(.064, .252, .174).setTranslation(1.46, 1.37, -4.85));
  const doorBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(.024, .242, .162), doorBody);
  const doorCenter = new THREE.Vector3();
  const doorRotation = new THREE.Quaternion();
  let travel = 0;
  let opening = false;

  function poseDoor(initial = false) {
    hinge.rotation.y = Math.PI / 2 * (1 - THREE.MathUtils.smoothstep(travel, 0, 1));
    hinge.localToWorld(doorCenter.set(-.01, 0, .162));
    hinge.getWorldQuaternion(doorRotation);
    if (initial) {
      doorBody.setTranslation(doorCenter, true);
      doorBody.setRotation(doorRotation, true);
    } else {
      doorBody.setNextKinematicTranslation(doorCenter);
      doorBody.setNextKinematicRotation(doorRotation);
    }
  }
  poseDoor(true);

  function setPowered(on: boolean) {
    handle.position.y = on ? .016 : -.016;
    handle.rotation.x = on ? -.41 : .57;
  }
  setPowered(true);

  return {
    position: usePoint,
    setPowered,
    isOpen: () => travel === 1,
    open() { opening = true; },
    update(dt: number) {
      if (!opening || travel === 1) return;
      travel = Math.min(1, travel + dt / .66);
      poseDoor();
    },
    canReach() {
      if (opening && travel < 1) return false;
      camera.getWorldPosition(ray.origin);
      camera.getWorldDirection(ray.direction);
      return ray.origin.x < usePoint.x && ray.origin.distanceToSquared(usePoint) <= 2.15 ** 2
        && ray.intersectsSphere(volume);
    },
  };
}
