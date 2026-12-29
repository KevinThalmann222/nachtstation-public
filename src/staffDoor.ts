import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export function createStaffDoor(world: RAPIER.World, hinge: THREE.Object3D, camera: THREE.Camera) {
  const origin = hinge.getWorldPosition(new THREE.Vector3());
  const handle = origin.clone().add(new THREE.Vector3(-.07, 1.05, .80));
  const frame = new THREE.Box3(origin.clone().add(new THREE.Vector3(-.14, 0, -.024)),
    origin.clone().add(new THREE.Vector3(.08, 2.10, 1.044)));
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(.043, 1.05, .51), body);
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const center = new THREE.Vector3();
  let travel = 0;
  let opening = false;

  function pose() {
    center.set(0, 1.05, .51).applyQuaternion(hinge.quaternion).add(origin);
    body.setNextKinematicTranslation(center);
    body.setNextKinematicRotation(hinge.quaternion);
  }
  body.setTranslation(center.set(0, 1.05, .51).add(origin), true);

  function canReach() {
    if (opening || camera.position.x >= origin.x) return false;
    camera.getWorldPosition(ray.origin);
    camera.getWorldDirection(ray.direction);
    return ray.intersectBox(frame, hit) !== null && ray.origin.distanceToSquared(hit) <= 2.1 ** 2;
  }

  function interact(hasKey: boolean) {
    if (!canReach()) return false;
    opening = hasKey;
    return true;
  }

  function update(dt: number) {
    if (!opening || travel === 1) return;
    travel = Math.min(1, travel + dt / 1.1);
    hinge.rotation.y = Math.PI / 2 * THREE.MathUtils.smoothstep(travel, 0, 1);
    pose();
  }

  return { canReach, interact, update, handle };
}
