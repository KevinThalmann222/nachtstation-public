import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { createGameAudio } from './gameAudio';

const portrait = import.meta.env.BASE_URL + 'assets/images/ward-photo.webp';
const pulseTimes = [.44, 1.24, 1.99, 2.67, 3.28, 3.79, 4.12];
const flatlineTime = 4.66;
const monitorOffTime = 14.2;
const bedRattleDuration = 8.6;
const tensionStart = .58;
const monitorRange = 5.8;
const bedRange = 2.85;
const triggerLookTime = .075;

function monitorDisplay() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const context = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.288, .174),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  screen.name = 'F07 ECG display';
  screen.position.set(0, 1.281, .048);
  screen.visible = false;

  function draw(time: number, pulse: number) {
    context.fillStyle = '#091710';
    context.fillRect(0, 0, 512, 320);
    context.strokeStyle = '#143322';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 20; x < 495; x += 16) { context.moveTo(x, 58); context.lineTo(x, 277); }
    for (let y = 67; y < 277; y += 16) { context.moveTo(20, y); context.lineTo(495, y); }
    context.stroke();
    context.fillStyle = '#7ac78b';
    context.font = '22px monospace';
    context.fillText('II    ECG', 24, 38);
    context.font = '28px monospace';
    const bpm = pulse < 2 ? 75 : Math.round(60 / (pulseTimes[pulse - 1] - pulseTimes[pulse - 2]));
    context.fillText(time >= flatlineTime ? '0 bpm' : `${bpm} bpm`, 355, 38);
    context.font = '14px monospace';
    context.fillText('25 mm/s    x1', 24, 303);
    context.strokeStyle = '#93e2a2';
    context.lineWidth = 2.6;
    context.shadowColor = '#40a55c';
    context.shadowBlur = 7;
    context.beginPath();
    for (let x = 20; x < 493; x += 2) {
      const sample = time - (492 - x) * .0070;
      let level = Math.sin(sample * 13) * .7;
      for (const beat of pulseTimes) {
        const d = sample - beat;
        if (d < -.19 || d > .36) continue;
        const wave = (peak: number, width: number) => Math.exp(-(((d - peak) / width) ** 2));
        level += 10 * wave(-.115, .034) - 13 * wave(-.028, .016)
          + 95 * wave(0, .016) - 25 * wave(.034, .020) + 21 * wave(.18, .056);
      }
      const y = 187 - level;
      if (x === 20) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.stroke();
    context.shadowBlur = 0;
    texture.needsUpdate = true;
  }

  return { screen, draw };
}

function buildPhoto() {
  const group = new THREE.Group();
  group.name = 'F07 patient photograph';
  const paper = new THREE.Mesh(new THREE.BoxGeometry(.152, .003, .109),
    new THREE.MeshStandardMaterial({ color: 0xb7aa86, roughness: .88 }));
  paper.castShadow = true;
  paper.receiveShadow = true;
  group.add(paper);
  const texture = new THREE.TextureLoader().load(portrait);
  texture.colorSpace = THREE.SRGBColorSpace;
  const print = new THREE.Mesh(new THREE.PlaneGeometry(.093, .138),
    new THREE.MeshStandardMaterial({ map: texture, roughness: .73 }));
  print.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  print.position.y = .0017;
  group.add(print);

  group.visible = false;
  return group;
}

export function createWardEvidence(scene: THREE.Scene, world: RAPIER.World, ward: THREE.Group,
  camera: THREE.Camera, keyAsset: THREE.Object3D, audio: ReturnType<typeof createGameAudio>) {
  const appliance = ward.getObjectByName('Ventilator_ICU_Stand_Dead_ward_A034');
  if (!appliance) throw new Error('Der Monitor am hinteren Bett fehlt.');
  const monitor = appliance;
  const { screen, draw } = monitorDisplay();
  monitor.add(screen);
  const screenPosition = screen.getWorldPosition(new THREE.Vector3());
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(monitor.getWorldQuaternion(new THREE.Quaternion()));
  const photo = buildPhoto();
  const key = keyAsset.clone(true);
  key.name = 'F07 staff key';
  key.visible = false;
  const keyFinishes: THREE.MeshStandardMaterial[] = [];
  key.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    if (!(object.material instanceof THREE.MeshStandardMaterial)) return;
    const finish = object.material.clone();
    finish.emissiveMap = null;
    finish.emissive.setHex(0xe4b365);
    finish.emissiveIntensity = 0;
    object.material = finish;
    keyFinishes.push(finish);
  });
  scene.add(photo, key);
  const bedFrame = ward.getObjectByName('Bed_ICU_Electric_Stripped_ward_A012');
  if (!bedFrame) throw new Error('Das Bett am hinteren Monitor fehlt.');
  const bed = bedFrame;
  const bedBounds = new THREE.Box3().setFromObject(bed).expandByScalar(.10);
  const bedHit = new THREE.Vector3();
  const bedOrigin = bed.position.clone();
  const bedOrientation = bed.quaternion.clone();
  const bedSoundPosition = bed.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .85, 0));
  const bedRotation = new THREE.Quaternion();
  const bedTilt = new THREE.Euler();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let bedRattling = false;
  const ray = new THREE.Ray();
  const sightline = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  const target = new THREE.Sphere();
  const local = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const monitorRotation = monitor.getWorldQuaternion(new THREE.Quaternion());
  const tilt = new THREE.Euler();
  const slideStart = 2.93;
  const slideDuration = .69;
  const keySlideStart = 3.14;
  const keySlideDuration = .47;
  const bend = new THREE.CubicBezierCurve3(
    new THREE.Vector3(.13, 1.36, -.17), new THREE.Vector3(.35, 1.35, -.15),
    new THREE.Vector3(.35, 1.34, .34), new THREE.Vector3(.27, 1.25, .66));
  let time = -1;
  let pulse = 0;
  let look = 0;
  let nextDraw = 0;
  let sliding = false;
  let body: RAPIER.RigidBody | undefined;
  let collider: RAPIER.Collider | undefined;
  let impactTime = -1;
  let keyBody: RAPIER.RigidBody | undefined;
  let keyCollider: RAPIER.Collider | undefined;
  let keyImpactTime = -1;
  let hasPhoto = false;
  let hasKey = false;
  let powerOff = false;

  function aimedAt(point: THREE.Vector3, radius: number, distance: number) {
    camera.getWorldPosition(ray.origin);
    camera.getWorldDirection(ray.direction);
    target.center.copy(point);
    target.radius = radius;
    return ray.origin.distanceToSquared(point) <= distance ** 2 && ray.intersectsSphere(target);
  }

  function canSeeMonitor() {
    if (front.dot(local.copy(camera.position).sub(screenPosition)) <= .20
      || !aimedAt(screenPosition, .34, monitorRange)) return false;

    // The equipment has a box collider around its screen. Test the clear path up to its housing.
    local.copy(screenPosition).sub(ray.origin);
    const distance = local.length();
    sightline.origin = ray.origin;
    sightline.dir = local.multiplyScalar(1 / distance);
    return distance <= .65 || world.castRay(sightline, distance - .65, true, RAPIER.QueryFilterFlags.ONLY_FIXED) === null;
  }

  function canSeeBed() {
    camera.getWorldPosition(ray.origin);
    camera.getWorldDirection(ray.direction);
    if (!ray.intersectBox(bedBounds, bedHit)) return false;
    const distance = ray.origin.distanceTo(bedHit);
    if (distance > bedRange) return false;
    sightline.origin = ray.origin;
    sightline.dir = ray.direction;
    // Stop at the bed itself so its collision proxy doesn't block its own trigger.
    return distance <= .14 || world.castRay(sightline, distance - .14, true, RAPIER.QueryFilterFlags.ONLY_FIXED) === null;
  }

  function updateBed() {
    if (!bedRattling) return;
    if (time >= bedRattleDuration) {
      bed.position.copy(bedOrigin);
      bed.quaternion.copy(bedOrientation);
      screen.material.color.setScalar(1);
      bedRattling = false;
      return;
    }

    const slowdown = Math.exp(-.60 * time);
    // Integrate the falling frequency so the shake slows smoothly instead of reversing phase.
    const phase = 2 * Math.PI * (.65 * time + 7.1 / .60 * (1 - slowdown));
    const settle = 1 - THREE.MathUtils.smoothstep(time, flatlineTime - .15, bedRattleDuration);
    const amplitude = (.54 + .61 * slowdown) * settle * (reduceMotion.matches ? .36 : 1);
    const rocking = Math.sin(phase);
    const vibration = Math.sin(phase * 2.35) * Math.exp(-.19 * time);
    bed.position.copy(bedOrigin);
    bed.position.x += amplitude * rocking * .054;
    bed.position.z += amplitude * vibration * .019;
    bedTilt.set(amplitude * vibration * .033, amplitude * rocking * .027, amplitude * rocking * .095);
    bed.quaternion.copy(bedOrientation).multiply(bedRotation.setFromEuler(bedTilt));
    screen.material.color.setScalar(1 + .34 * Math.exp(-15 * time));
  }

  function updateKey() {
    if (hasKey || time < keySlideStart) return;
    if (!keyBody) {
      const progress = Math.min(1, (time - keySlideStart) / keySlideDuration);
      bend.getPoint(progress, local);
      local.x -= .24 * progress;
      local.y += .011;
      local.z += .11 * progress;
      key.position.copy(monitor.localToWorld(local));
      tilt.set(.46 - .35 * progress, -.31, .26);
      key.quaternion.copy(monitorRotation).multiply(orientation.setFromEuler(tilt));
      key.visible = progress > .30;
      if (progress < 1) return;
      const impulse = new THREE.Vector3(-.32, -.18, .60).applyQuaternion(monitorRotation);
      keyBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(key.position.x, key.position.y, key.position.z).setRotation(key.quaternion)
        .setLinvel(impulse.x, impulse.y, impulse.z).setAngvel({ x: 2.2, y: 1.5, z: 3.1 })
        .setAngularDamping(1.05).setCcdEnabled(true));
      keyCollider = world.createCollider(RAPIER.ColliderDesc.cuboid(.043, .013, .014)
        .setMass(.025).setFriction(.64).setRestitution(.26), keyBody);
    }
    key.position.copy(keyBody.translation());
    key.quaternion.copy(keyBody.rotation());
    if (keyImpactTime < 0 && keyCollider && key.position.y < .16) {
      world.contactPairsWith(keyCollider, other => {
        if (keyImpactTime >= 0 || other.parent() !== null) return;
        keyImpactTime = time;
        audio.keyImpact(key.position);
      });
    }
    if (keyImpactTime >= 0) {
      const age = time - keyImpactTime;
      const pulse = reduceMotion.matches ? .28 : .23 + .14 * Math.sin(age * 3.3);
      const glow = pulse * THREE.MathUtils.smoothstep(age, 0, .28);
      for (const finish of keyFinishes) finish.emissiveIntensity = glow;
    }
  }

  function update(dt: number, flashlightOn: boolean) {
    if (time < 0) {
      if (powerOff || camera.position.z >= -28.35) {
        look = 0;
        return;
      }
      look = (flashlightOn && canSeeBed()) || canSeeMonitor() ? look + dt : 0;
      if (look < triggerLookTime) return;
      time = 0;
      screen.visible = true;
      bedRattling = true;
      audio.monitorScare(bedSoundPosition);
    }
    if (hasPhoto && hasKey && !screen.visible) return;
    time += dt;
    updateBed();
    updateKey();
    if (time - dt < tensionStart && time >= tensionStart) audio.monitorTension(bedSoundPosition);
    if (pulse < pulseTimes.length && time >= pulseTimes[pulse]) {
      if (!powerOff) audio.monitorPulse(screenPosition, false);
      pulse++;
    }
    if (!powerOff && time - dt < flatlineTime && time >= flatlineTime) audio.monitorPulse(screenPosition, true);
    if (time > monitorOffTime) screen.visible = false;
    if (screen.visible && time >= nextDraw) {
      draw(time, pulse);
      nextDraw = time + 1 / 28;
    }

    if (!hasPhoto && time >= slideStart && !body) {
      if (!sliding) {
        sliding = true;
        audio.photoSlide(screenPosition);
      }
      const fraction = Math.min(1, (time - slideStart) / slideDuration);
      bend.getPoint(fraction, local);
      photo.position.copy(monitor.localToWorld(local));
      tilt.set(.66 - .29 * fraction, .14, -.19 * fraction);
      photo.quaternion.copy(monitorRotation).multiply(orientation.setFromEuler(tilt));
      photo.visible = fraction > .30;
      if (fraction < 1) return;
      const impulse = front.clone().multiplyScalar(.73);
      body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(photo.position.x, photo.position.y, photo.position.z).setRotation(photo.quaternion)
        .setLinvel(impulse.x, -.26, impulse.z).setAngvel({ x: .6, y: .9, z: 2.2 })
        .setLinearDamping(.7).setAngularDamping(1.7).setCcdEnabled(true));
      collider = world.createCollider(RAPIER.ColliderDesc.cuboid(.076, .004, .0545)
        .setMass(.018).setFriction(.67).setRestitution(.17), body);
    }
    if (!body) return;
    photo.position.copy(body.translation());
    photo.quaternion.copy(body.rotation());
    if (impactTime < 0 && collider) {
      world.contactPairsWith(collider, other => {
        if (impactTime >= 0 || other.parent() !== null || photo.position.y > .18) return;
        impactTime = time;
        audio.photoImpact(photo.position);
      });
    }
  }

  function pickup() {
    const photoAimed = !hasPhoto && impactTime >= 0 && time - impactTime > .16 && aimedAt(photo.position, .20, 2.05);
    const keyAimed = !hasKey && keyImpactTime >= 0 && time - keyImpactTime > .14 && aimedAt(key.position, .155, 2.05);
    if (keyAimed && (!photoAimed || ray.distanceSqToPoint(key.position) < ray.distanceSqToPoint(photo.position))) return 'key';
    if (photoAimed) return 'photo';
  }

  function take() {
    const item = pickup();
    if (item === 'photo' && body) {
      world.removeRigidBody(body);
      body = undefined;
      collider = undefined;
      photo.removeFromParent();
      hasPhoto = true;
    } else if (item === 'key' && keyBody) {
      world.removeRigidBody(keyBody);
      keyBody = undefined;
      keyCollider = undefined;
      key.removeFromParent();
      hasKey = true;
      audio.keyPickup();
    }
    return item;
  }

  return { update, pickup, take, hasPhoto: () => hasPhoto, hasKey: () => hasKey, portrait,
    cutPower() { powerOff = true; screen.visible = false; },
    restorePower() { powerOff = false; },
  };
}
