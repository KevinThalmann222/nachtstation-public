import * as THREE from 'three';

const lampInterval = .31;
const quietBeforeReveal = .63;
const revealTime = .42;
const reducedRevealTime = .68;
// Clear both sides of the threshold to ignore movement along the door frame.
const wardEntryDepth = .31;
const corridorExitDepth = .09;
const revealWaitLimit = 1.15;
const columns = 6;
const rows = 3;
const blackoutTime = .55;
const recoveryTime = .40;

export async function createCorridorApparition(scene: THREE.Scene, hinges: [THREE.Object3D, THREE.Object3D],
  spawn: THREE.Vector3, lamps: readonly THREE.Vector3[], playDropout: (position: THREE.Vector3) => void,
  playReveal: () => void, hush: (seconds: number) => void) {
  const firstHinge = hinges[0].getWorldPosition(new THREE.Vector3());
  const secondHinge = hinges[1].getWorldPosition(new THREE.Vector3());
  const nearToFar = lamps.slice().sort((a, b) => a.z - b.z);
  const lastDrop = (nearToFar.length - 1) * lampInterval;
  const revealStart = lastDrop + quietBeforeReveal;
  let visibleFor = revealTime;
  let returnStart = revealStart + visibleFor + blackoutTime;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const doorZ = (firstHinge.z + secondHinge.z) * .5;
  const doorLeft = Math.min(firstHinge.x, secondHinge.x) - .22;
  const doorRight = Math.max(firstHinge.x, secondHinge.x) + .22;
  const forward = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const figure = new THREE.Group();
  figure.name = 'Corridor apparition';
  figure.position.set(spawn.x + .43, 0, nearToFar.at(-1)!.z - .85);
  figure.visible = false;
  scene.add(figure);

  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 680;
  wallCanvas.height = 260;
  const paint = wallCanvas.getContext('2d')!;
  paint.font = 'italic 126px Georgia';
  paint.fillStyle = '#774246';
  paint.strokeStyle = '#54292a';
  paint.lineWidth = 3;
  paint.rotate(-.07);
  paint.fillText('H3LP ME', 33, 174);
  paint.strokeText('H3LP ME', 33, 174);
  const writingTexture = new THREE.CanvasTexture(wallCanvas);
  writingTexture.colorSpace = THREE.SRGBColorSpace;
  const writing = new THREE.Mesh(new THREE.PlaneGeometry(1.33, .50),
    new THREE.MeshStandardMaterial({ map: writingTexture, transparent: true, depthWrite: false, roughness: .94 }));
  writing.name = 'H3LP ME · Flurwand';
  writing.position.set(figure.position.x, 1.44, 1.795);
  writing.rotation.y = Math.PI;
  writing.visible = false;
  scene.add(writing);

  const path = import.meta.env.BASE_URL + 'assets/images/corridor-apparition.webp';
  const frames = await new THREE.TextureLoader().loadAsync(path);
  frames.colorSpace = THREE.SRGBColorSpace;
  frames.repeat.set(1 / columns, 1 / rows);
  frames.offset.y = 1 - 1 / rows;
  const height = 1.78;
  const silhouette = new THREE.MeshBasicMaterial({ map: frames, alphaTest: .37, color: 0x929992 });
  const character = new THREE.Mesh(
    new THREE.PlaneGeometry(height * (frames.image.width / columns) / (frames.image.height / rows), height),
    silhouette,
  );
  character.rotation.y = Math.PI;
  character.position.y = height / 2;
  figure.add(character);

  let visitedWard = false;
  let pendingExit = false;
  let hasAppeared = false;
  let elapsed = -1;
  let soundedDrops = 0;
  let revealed = false;
  let deferred = false;
  let waitForView = 0;

  function lookingDownCorridor(camera: THREE.Camera) {
    const position = camera.position;
    if (position.z < doorZ + corridorExitDepth || position.z >= figure.position.z - 1
      || Math.abs(position.x) > 1.45) return false;
    aim.copy(figure.position).sub(position);
    aim.y += 1.12;
    camera.getWorldDirection(forward);
    return forward.dot(aim.normalize()) >= .89;
  }

  function update(dt: number, camera: THREE.Camera, doorOpen: boolean, powered: boolean) {
    if (!doorOpen) return;
    const position = camera.position;
    if (!hasAppeared && position.z < doorZ - wardEntryDepth) visitedWard = true;
    if (!hasAppeared && visitedWard && position.z >= doorZ + corridorExitDepth && position.x >= doorLeft && position.x <= doorRight) {
      visitedWard = false;
      pendingExit = true;
    }
    if (!powered) {
      figure.visible = false;
      return;
    }
    if (elapsed < 0) {
      if (hasAppeared || !pendingExit || !lookingDownCorridor(camera)) return;
      pendingExit = false;
      elapsed = 0;
      soundedDrops = 0;
      revealed = false;
      deferred = false;
      waitForView = 0;
      visibleFor = reducedMotion.matches ? reducedRevealTime : revealTime;
      returnStart = revealStart + visibleFor + blackoutTime;
      hush(returnStart);
    } else if (!revealed && !deferred && elapsed + dt >= revealStart && !lookingDownCorridor(camera)) {
      waitForView += dt;
      if (waitForView < revealWaitLimit) elapsed = revealStart;
      else {
        // Bring the lights back if the player leaves or keeps looking away. The visit still counts.
        pendingExit = true;
        deferred = true;
        elapsed = returnStart;
      }
    } else {
      elapsed += dt;
    }
    const drops = Math.min(nearToFar.length, 1 + Math.floor(elapsed / lampInterval));
    if (!reducedMotion.matches) {
      for (let i = soundedDrops; i < drops; i++) playDropout(nearToFar[i]);
    }
    soundedDrops = drops;
    const pulse = response();
    figure.visible = pulse > .10;
    if (figure.visible) {
      if (!revealed) {
        revealed = true;
        hasAppeared = true;
        pendingExit = false;
        playReveal();
      }
      const progress = (elapsed - revealStart) / visibleFor;
      const frame = reducedMotion.matches ? 5 : 5 + Math.min(5, Math.floor(progress * 6));
      frames.offset.set((frame % columns) / columns, 1 - (Math.floor(frame / columns) + 1) / rows);
      silhouette.color.setScalar(.32 + pulse * .32);
    }
    if (revealed && elapsed >= returnStart) writing.visible = true;
    if (elapsed >= returnStart + recoveryTime) elapsed = -1;
  }

  function response() {
    const time = elapsed - revealStart;
    const fade = reducedMotion.matches ? .18 : .08;
    return THREE.MathUtils.smoothstep(time, 0, fade)
      * (1 - THREE.MathUtils.smoothstep(time, visibleFor - fade, visibleFor));
  }

  function lampOutput(position: THREE.Vector3): number | undefined {
    if (elapsed < 0) return;
    const index = nearToFar.indexOf(position);
    if (index < 0) return;
    const dropStart = index * lampInterval;
    if (elapsed >= returnStart) return THREE.MathUtils.smoothstep(elapsed, returnStart, returnStart + recoveryTime);
    if (elapsed < dropStart) return 1;
    if (index === nearToFar.length - 1 && elapsed >= revealStart) return response() * .82;
    return reducedMotion.matches ? 1 - THREE.MathUtils.smoothstep(elapsed, dropStart, dropStart + .22) : 0;
  }

  return { update, lampOutput };
}
