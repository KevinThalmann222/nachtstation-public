import * as THREE from 'three';

const lampInterval = .29;
const settleTime = .22;
const revealTime = 1.20;
// The curtain clips the straight path a little over a metre past the station door.
const wardEntryDepth = 1.05;
const columns = 6;
const rows = 3;
const blackoutTime = .55;
const recoveryTime = .40;

export function createCorridorApparition(scene: THREE.Scene, hinges: [THREE.Object3D, THREE.Object3D],
  spawn: THREE.Vector3, lamps: readonly THREE.Vector3[], playDropout: (position: THREE.Vector3) => void,
  playReveal: () => void) {
  const firstHinge = hinges[0].getWorldPosition(new THREE.Vector3());
  const secondHinge = hinges[1].getWorldPosition(new THREE.Vector3());
  const nearToFar = lamps.slice().sort((a, b) => a.z - b.z);
  const revealStart = (nearToFar.length - 2) * lampInterval + settleTime;
  const blackoutStart = revealStart + revealTime;
  const returnStart = blackoutStart + blackoutTime;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const forward = new THREE.Vector3();
  const figure = new THREE.Group();
  figure.name = 'Corridor apparition';
  figure.position.set(spawn.x + .26, 0, nearToFar.at(-1)!.z - .85);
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

  let frames: THREE.Texture | undefined;
  const path = import.meta.env.BASE_URL + 'assets/images/corridor-apparition.webp';
  void new THREE.TextureLoader().loadAsync(path).then(texture => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.repeat.set(1 / columns, 1 / rows);
    texture.offset.y = 1 - 1 / rows;
    const height = 1.78;
    const material = new THREE.MeshBasicMaterial({ map: texture, alphaTest: .37, color: 0xb7b7b7 });
    const character = new THREE.Mesh(
      new THREE.PlaneGeometry(height * (texture.image.width / columns) / (texture.image.height / rows), height),
      material,
    );
    character.rotation.y = Math.PI;
    character.position.y = height / 2;
    figure.add(character);
    frames = texture;
  }).catch(error => console.warn('Flurerscheinung nicht verfügbar', error));

  let visitedWard = false;
  let lookTime = 0;
  let elapsed = -1;
  let finished = false;
  let soundedDrops = 0;
  let revealed = false;

  function lookingThroughDoor(camera: THREE.Camera) {
    camera.getWorldDirection(forward);
    const eye = camera.position;
    if (eye.z >= firstHinge.z - .09 || eye.z < firstHinge.z - 5 || forward.z < .46) return false;
    const crossing = (firstHinge.z - eye.z) / forward.z;
    const x = eye.x + crossing * forward.x;
    const y = eye.y + crossing * forward.y;
    if (x < firstHinge.x + .06 || x > secondHinge.x - .06 || y < .25 || y > 2.23) return false;
    const towardFigure = (figure.position.z - eye.z) / forward.z;
    return Math.abs(eye.x + towardFigure * forward.x - figure.position.x) < 3.8 &&
      Math.abs(eye.y + towardFigure * forward.y - 1.05) < 3.1;
  }

  function update(dt: number, camera: THREE.Camera, doorOpen: boolean) {
    if (finished || !doorOpen) return;
    if (camera.position.z < firstHinge.z - wardEntryDepth) visitedWard = true;
    if (elapsed < 0) {
      lookTime = visitedWard && frames && lookingThroughDoor(camera) ? lookTime + dt : 0;
      if (lookTime < .16) return;
      elapsed = 0;
    } else {
      elapsed += dt;
    }
    const drops = elapsed < blackoutStart ? Math.min(nearToFar.length - 1, 1 + Math.floor(elapsed / lampInterval))
      : nearToFar.length;
    if (!reducedMotion.matches && elapsed < returnStart) {
      for (let i = soundedDrops; i < drops; i++) playDropout(nearToFar[i]);
    }
    soundedDrops = drops;
    figure.visible = elapsed >= revealStart && elapsed < blackoutStart;
    if (figure.visible && frames) {
      if (!revealed) {
        revealed = true;
        playReveal();
      }
      if (!reducedMotion.matches) {
        const progress = (elapsed - revealStart) / revealTime;
        const frame = Math.min(columns * rows - 1, Math.floor(progress * columns * rows));
        frames.offset.set((frame % columns) / columns, 1 - (Math.floor(frame / columns) + 1) / rows);
      }
    }
    if (elapsed >= returnStart) writing.visible = true;
    if (elapsed >= returnStart + recoveryTime) finished = true;
  }

  function lampOutput(position: THREE.Vector3): number | undefined {
    if (elapsed < 0 || finished) return;
    const index = nearToFar.indexOf(position);
    if (index < 0) return;
    const dropStart = index === nearToFar.length - 1 ? blackoutStart : index * lampInterval;
    if (elapsed >= returnStart) return THREE.MathUtils.smoothstep(elapsed, returnStart, returnStart + recoveryTime);
    if (elapsed < dropStart) return 1;
    return reducedMotion.matches ? 1 - THREE.MathUtils.smoothstep(elapsed, dropStart, dropStart + .22) : 0;
  }

  return { update, lampOutput };
}
