import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

const WALK_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
]);

export function createPlayer(world: RAPIER.World, spawn: THREE.Vector3,
  camera: THREE.PerspectiveCamera, canvas: HTMLCanvasElement) {
  const controls = new PointerLockControls(camera, canvas);
  controls.pointerSpeed = 0.85;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(spawn.x, spawn.y, spawn.z));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.28), body);
  const controller = world.createCharacterController(0.025);
  controller.enableSnapToGround(0.19);
  const keys = new Set<string>();
  const clearKeys = () => keys.clear();
  let active = false;
  function setActive(value: boolean) {
    active = value;
    clearKeys();
  }
  window.addEventListener('blur', clearKeys);
  window.addEventListener('keydown', event => {
    if (!active || !WALK_KEYS.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', event => keys.delete(event.code));

  const forward = new THREE.Vector3();
  const side = new THREE.Vector3();
  const movement = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let eyeOffset = 0.78;
  let fallSpeed = 0;
  camera.position.copy(spawn).y += eyeOffset;

  function update(dt: number) {
    world.timestep = dt;
    const position = body.translation();
    if (!active) return;

    controls.getDirection(forward);
    forward.y = 0;
    forward.normalize();
    side.crossVectors(forward, up);
    const crouching = keys.has('ControlLeft') || keys.has('ControlRight');
    const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = crouching ? 1.05 : running ? 4.65 : 2.45;
    movement.copy(forward).multiplyScalar(Number(keys.has('KeyW')) - Number(keys.has('KeyS')));
    movement.addScaledVector(side, Number(keys.has('KeyD')) - Number(keys.has('KeyA')));
    movement.normalize().multiplyScalar(speed * dt);
    fallSpeed = Math.max(-12, fallSpeed - 9.81 * dt);
    movement.y = fallSpeed * dt;
    controller.computeColliderMovement(collider, movement);
    if (controller.computedGrounded()) fallSpeed = 0;
    const allowed = controller.computedMovement();
    body.setNextKinematicTranslation({
      x: position.x + allowed.x, y: position.y + allowed.y, z: position.z + allowed.z,
    });
    world.step();
    const next = body.translation();
    eyeOffset = THREE.MathUtils.damp(eyeOffset, crouching ? 0.40 : 0.78, 13, dt);
    camera.position.set(next.x, next.y + eyeOffset, next.z);
  }

  world.step();
  return { controls, update, setActive, position: () => body.translation() };
}
