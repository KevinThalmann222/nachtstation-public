import * as THREE from 'three';
import { createCeilingFixture } from './rendering/lighting';

const combination = '731';

export function createArchiveLock(scene: THREE.Scene, marker: THREE.Object3D, camera: THREE.Camera) {
  const position = marker.getWorldPosition(new THREE.Vector3());
  const lock = new THREE.Group();
  lock.name = 'Mechanisches Zahlenschloss';
  lock.position.copy(position);
  lock.rotation.y = Math.PI / 2;
  scene.add(lock);
  const enamel = new THREE.MeshStandardMaterial({ color: 0x323837, roughness: .66, metalness: .51 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x878376, roughness: .47, metalness: .65 });
  const housing = new THREE.Mesh(new THREE.BoxGeometry(.78, .064, .19), enamel);
  housing.position.set(-3.52, 2.48, position.z - .76);
  scene.add(housing);
  const glass = new THREE.MeshStandardMaterial({ color: 0x999b87, roughness: .48 });
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(.69, .024, .142), glass);
  diffuser.position.copy(housing.position).y -= .041;
  scene.add(diffuser);
  const origin = diffuser.position.clone();
  origin.y -= .025;
  const fixture = createCeilingFixture(scene, origin, 0xd3c5a4, 17, false, [glass], 1.35);
  fixture.spot.distance = 4;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(.265, .145, .039), enamel);
  plate.castShadow = true;
  lock.add(plate);

  const wheel = new THREE.CylinderGeometry(.032, .032, .047, 18);
  wheel.rotateZ(Math.PI / 2);
  for (const x of [-.072, 0, .072]) {
    const dial = new THREE.Mesh(wheel, steel);
    dial.position.set(x, -.011, .030);
    lock.add(dial);
  }
  const face = document.createElement('canvas');
  face.width = 576;
  face.height = 256;
  const ink = face.getContext('2d')!;
  const texture = new THREE.CanvasTexture(face);
  texture.colorSpace = THREE.SRGBColorSpace;
  const labels = new THREE.Mesh(new THREE.PlaneGeometry(.244, .11),
    new THREE.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false, roughness: .78 }));
  labels.position.z = .063;
  lock.add(labels);

  const ray = new THREE.Ray();
  const target = new THREE.Sphere(position, .25);
  let code = '';
  let unlocked = false;

  function draw() {
    ink.clearRect(0, 0, 576, 256);
    ink.textAlign = 'center';
    const glyphs = ['FOTO', 'WAND', 'PLAN'];
    for (let i = 0; i < glyphs.length; i++) {
      const x = 117 + 171 * i;
      ink.fillStyle = '#d4c6a9';
      ink.font = 'bold 25px monospace';
      ink.fillText(glyphs[i], x, 47);
      ink.fillStyle = '#181a16';
      ink.fillRect(x - 41, 90, 82, 106);
      ink.fillStyle = '#e2d6b7';
      ink.font = 'bold 79px monospace';
      ink.fillText(code[i] ?? '–', x, 171);
    }
    texture.needsUpdate = true;
  }
  draw();

  return {
    fixture,
    position,
    canReach() {
      if (unlocked || camera.position.x <= position.x) return false;
      camera.getWorldPosition(ray.origin);
      camera.getWorldDirection(ray.direction);
      return ray.origin.distanceToSquared(position) < 2.15 ** 2 && ray.intersectsSphere(target);
    },
    get code() { return code; },
    digit(value: string) { if (code.length < 3) { code += value; draw(); } },
    erase() { code = code.slice(0, -1); draw(); },
    reset() { code = ''; draw(); },
    check() { unlocked = code === combination; return unlocked; },
  };
}
