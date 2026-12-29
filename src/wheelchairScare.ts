import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

const turnTime = .98;
const rollTime = 4.6;
const travelDistance = 2.65;
const wheelContacts = [.18, .83, 1.46, 2.12];

export function createWheelchairScare(world: RAPIER.World, { model, size }: { model: THREE.Object3D; size: number[] },
  audio: { wheelchairMusic: () => () => void; wheelchairCreak: (position: THREE.Vector3, rate: number, level: number) => void;
    hush: (seconds: number) => void }) {
  const start = model.position.clone();
  const startYaw = model.rotation.y;
  const center = start.clone();
  center.y = size[1] / 2;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(center.x, center.y, center.z).setRotation(model.quaternion));
  world.createCollider(RAPIER.ColliderDesc.cuboid(size[0] / 2 - .025, size[1] / 2, size[2] / 2 - .024), body);
  const scrape = new THREE.Vector3();
  const towardChair = new THREE.Vector3();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let phase: 'idle' | 'armed' | 'warning' | 'rolling' | 'stopped' = 'idle';
  let time = 0;
  let lookTime = 0;
  let distance = 0;
  let contact = 0;
  let stopMusic: (() => void) | undefined;

  function applyPose(turn: number, wobble = 0) {
    const progress = distance / travelDistance;
    model.position.set(start.x - .58 * turn - .13 * progress, start.y, start.z - distance);
    model.rotation.set(0, startYaw + Math.PI * turn, wobble);
    body.setNextKinematicTranslation(center.set(model.position.x, size[1] / 2, model.position.z));
    body.setNextKinematicRotation(model.quaternion);
  }

  function update(dt: number, eye: THREE.Vector3, view: THREE.Vector3) {
    if (phase === 'idle' || phase === 'stopped') return;
    if (phase === 'armed') {
      if (Math.abs(eye.x) > 1.45 || eye.z < -17.5 || eye.z > -7.65) return;
      phase = 'warning';
      audio.hush(2.1);
      scrape.copy(model.position);
      scrape.x += .27;
      scrape.y += .28;
      audio.wheelchairCreak(scrape, .79, .84);
    }
    time += dt;
    if (phase === 'warning') {
      applyPose(.73 * THREE.MathUtils.smoothstep(time, .20, turnTime));
      towardChair.copy(model.position).sub(eye);
      towardChair.y += .65;
      const visible = view.dot(towardChair.normalize()) > .75 && eye.z < model.position.z;
      lookTime = visible ? lookTime + dt : 0;
      if (time < 1.13 || lookTime < .15 || Math.abs(eye.x) > 1.45 || eye.z < -18.2) return;
      phase = 'rolling';
      time = 0;
      audio.hush(rollTime + .28);
      stopMusic = audio.wheelchairMusic();
    }

    const progress = Math.min(1, time / rollTime);
    // Keep velocity at the end so the stop feels sudden. Never roll through the player.
    const planned = travelDistance * progress ** 1.34;
    const gap = model.position.z - eye.z;
    const safeAdvance = Math.abs(eye.x - model.position.x) < .85 ? Math.max(0, gap - 1.15) : travelDistance;
    const halt = planned - distance > safeAdvance || progress === 1;
    distance = Math.min(planned, distance + safeAdvance);
    const turn = THREE.MathUtils.lerp(.73, 1, THREE.MathUtils.smoothstep(time, 0, .66));
    const wobble = !halt && !reducedMotion.matches ? Math.sin(distance * 16) * .008 : 0;
    applyPose(turn, wobble);
    scrape.copy(model.position);
    scrape.y += .29;
    while (contact < wheelContacts.length && distance >= wheelContacts[contact]) {
      audio.wheelchairCreak(scrape, .84 + (contact % 2) * .09, .54);
      contact++;
    }
    if (halt) {
      phase = 'stopped';
      stopMusic?.();
      stopMusic = undefined;
    }
  }

  return {
    arm: () => { if (phase === 'idle') phase = 'armed'; },
    restorePower: () => {
      phase = 'stopped';
      stopMusic?.();
      stopMusic = undefined;
    },
    update,
  };
}
