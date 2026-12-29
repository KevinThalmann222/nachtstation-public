import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

const turnTime = 1.65;
const endTime = 6.32;
const creakTimes = [.12, 1.15, 2.08, 3.17, 4.38, 5.57];

export function createWheelchairScare(world: RAPIER.World, { model, size }: { model: THREE.Object3D; size: number[] },
  music: () => void, creak: (position: THREE.Vector3, rate: number) => void) {
  const start = model.position.clone();
  const startYaw = model.rotation.y;
  const center = start.clone();
  center.y = size[1] / 2;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(center.x, center.y, center.z).setRotation(model.quaternion));
  world.createCollider(RAPIER.ColliderDesc.cuboid(size[0] / 2 - .025, size[1] / 2, size[2] / 2 - .024), body);
  const scrape = new THREE.Vector3();
  let armed = false;
  let elapsed = -1;
  let nextCreak = 0;

  function update(dt: number, eye: THREE.Vector3) {
    if (!armed || elapsed > endTime) return;
    if (elapsed < 0) {
      if (Math.abs(eye.x) > 1.45 || eye.z < -17.5 || eye.z > -7.65) return;
      elapsed = 0;
      music();
    }
    elapsed += dt;
    const turn = THREE.MathUtils.smoothstep(elapsed, 0, turnTime);
    const roll = THREE.MathUtils.smoothstep(elapsed, 1.42, endTime);
    model.position.set(start.x - .60 * turn - .13 * roll, start.y, start.z - 2.83 * roll);
    const vibration = (1 - THREE.MathUtils.smoothstep(elapsed, endTime - .50, endTime)) * .012;
    model.rotation.set(vibration * Math.sin(elapsed * 19), startYaw + Math.PI * turn, vibration * Math.sin(elapsed * 23));
    body.setNextKinematicTranslation(center.set(model.position.x, size[1] / 2, model.position.z));
    body.setNextKinematicRotation(model.quaternion);
    while (nextCreak < creakTimes.length && elapsed >= creakTimes[nextCreak]) {
      scrape.copy(model.position);
      scrape.y += .28;
      creak(scrape, .86 + (nextCreak % 3) * .075);
      nextCreak++;
    }
  }

  return { arm: () => { armed = true; }, update };
}
