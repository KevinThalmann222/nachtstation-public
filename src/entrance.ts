import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createCeilingFixture, type CeilingFixture } from './rendering/lighting';

type CollisionBox = { center: THREE.Vector3; size: number[] };

export async function loadEntrance(scene: THREE.Scene) {
  const asset = import.meta.env.BASE_URL + 'assets/models/f07-entrance.glb';
  const { scene: room } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset);
  // Align the centre of the authored opening (5.2, 0, -3.32) with the corridor.
  room.position.set(-5.2, 0, -24.68);
  scene.add(room);
  room.updateMatrixWorld(true);
  const colliders: CollisionBox[] = [];
  const floorMeshes: THREE.Mesh[] = [];
  room.traverse(object => {
    if (Array.isArray(object.userData.colliderSize)) {
      colliders.push({ center: object.getWorldPosition(new THREE.Vector3()), size: object.userData.colliderSize });
    }
    if (object instanceof THREE.Mesh) {
      object.receiveShadow = true;
      object.castShadow = !Array.isArray(object.material) && !object.material.transparent;
      if (object.material instanceof THREE.MeshStandardMaterial && object.material.name.startsWith('F07 Floor_Vinyl')) {
        floorMeshes.push(object);
      }
    }
  });
  if (!floorMeshes.length) throw new Error('F07-Bodenmaterialien fehlen');
  if (!colliders.length) throw new Error('F07-Kollisionsdaten fehlen');

  const fixtures: CeilingFixture[] = [];
  room.traverse(housing => {
    const index = housing.userData.troffer;
    if (index !== 1 && index !== 3 && index !== 4) return;
    const diffusers: THREE.MeshStandardMaterial[] = [];
    housing.traverse(object => {
      if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
      if (!object.material.name.includes('Diffuser_Prismatic')) return;
      const diffuser = object.material.clone();
      object.material = diffuser;
      object.receiveShadow = false;
      diffusers.push(diffuser);
    });
    const origin = housing.getWorldPosition(new THREE.Vector3());
    origin.y -= .09;
    const lightLevel = .35;
    const power = (index === 4 ? 53 : index === 3 ? 34 : 43) * lightLevel;
    const fixture = createCeilingFixture(scene, origin, index === 3 ? 0xf3dfbf : 0xd5e6db,
      power, index === 4, diffusers, 2.4 * lightLevel);
    fixture.spot.angle = 1.30;
    fixture.spot.penumbra = .46;
    fixtures.push(fixture);
  });
  return { colliders, fixtures, floorMeshes, room };
}

export function createEntranceDoor(world: RAPIER.World, camera: THREE.Camera,
  hinges: [THREE.Object3D, THREE.Object3D], prompt: HTMLElement) {
  const left = hinges[0].getWorldPosition(new THREE.Vector3());
  const right = hinges[1].getWorldPosition(new THREE.Vector3());
  const centerX = (left.x + right.x) * .5;
  const width = right.x - left.x;
  const soundPosition = new THREE.Vector3(centerX, 1.05, left.z);
  const doorway = new THREE.Box3(
    new THREE.Vector3(left.x, 0, left.z - .09),
    new THREE.Vector3(right.x, 2.23, left.z + .09),
  );
  const blocker = world.createCollider(RAPIER.ColliderDesc.cuboid(width * .5, 1.1, .07)
    .setTranslation(centerX, 1.1, left.z));
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  let state: 'closed' | 'opening' | 'open' = 'closed';
  let travel = 0;

  function canReach() {
    camera.getWorldPosition(ray.origin);
    camera.getWorldDirection(ray.direction);
    return ray.intersectBox(doorway, hit) !== null && hit.distanceToSquared(ray.origin) <= 2.45 ** 2;
  }

  function interact() {
    if (state !== 'closed' || !canReach()) return false;
    state = 'opening';
    prompt.hidden = true;
    return true;
  }

  function update(dt: number) {
    if (state === 'closed') prompt.hidden = !canReach();
    if (state !== 'opening') return;
    travel = Math.min(1, travel + dt / .86);
    const angle = THREE.MathUtils.smoothstep(travel, 0, 1) * Math.PI / 2;
    hinges[0].rotation.y = angle;
    hinges[1].rotation.y = -angle;
    if (travel < 1) return;
    state = 'open';
    for (const hinge of [left, right]) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(.05, 1.1, .415)
        .setTranslation(hinge.x, 1.1, hinge.z - .42));
    }
    world.removeCollider(blocker, false);
  }

  return { interact, update, soundPosition, isOpen: () => state === 'open' };
}
