import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createCeilingFixture } from './rendering/lighting';

const drawerTravel = .41;

function plaque(width: number, height: number, title: string, lines: string[], warning: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = Math.round(canvas.width * height / width);
  const ink = canvas.getContext('2d')!;
  ink.fillStyle = '#36372b';
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.fillStyle = warning ? '#bcb080' : '#c4b998';
  ink.fillRect(10, 10, canvas.width - 20, canvas.height - 20);
  ink.strokeStyle = '#5c5644';
  ink.lineWidth = 3;
  ink.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);
  for (let i = 0; i < 80; i++) {
    ink.fillStyle = i % 2 ? '#3d30251c' : '#f0d7a663';
    ink.fillRect(14 + (i * 197 % 740), 12 + (i * 107 % (canvas.height - 24)), 1 + i % 11, 1 + i % 2);
  }
  ink.fillStyle = warning ? '#6d2e23' : '#333830';
  ink.font = 'bold 60px monospace';
  ink.fillText(title, 43, 82, 682);
  ink.fillStyle = '#423d2e';
  ink.font = '33px monospace';
  lines.forEach((line, index) => ink.fillText(line, 43, 134 + index * 44, 682));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, roughness: .8 }));
  plate.receiveShadow = true;
  plate.rotation.y = Math.PI / 2;
  return plate;
}

function makeDocket() {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 512;
  const ink = canvas.getContext('2d')!;
  ink.fillStyle = '#b9aa89';
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.fillStyle = '#535145';
  ink.font = 'bold 25px monospace';
  ink.fillText('ÜBERGABELISTE', 28, 56);
  ink.font = '17px monospace';
  ink.fillText('N A C H T D I E N S T', 28, 93);
  for (let y = 132; y <= 428; y += 37) {
    ink.fillRect(28, y, 304, 2);
    ink.fillText(y < 243 ? '14.11.     Bett 04' : '       /', 33, y - 10);
  }
  ink.save();
  ink.translate(208, 328);
  ink.rotate(-.16);
  ink.strokeStyle = '#74312b';
  ink.strokeRect(-79, -19, 151, 34);
  ink.fillStyle = '#74312b';
  ink.fillText('NICHT ERFASST', -72, 4);
  ink.restore();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(.172, .244), new THREE.MeshStandardMaterial({ map, roughness: .88 }));
  sheet.rotation.set(-Math.PI / 2, 0, -.19);
  sheet.receiveShadow = true;
  return sheet;
}

export function createArchiveRoom(scene: THREE.Scene, room: THREE.Object3D, world: RAPIER.World,
  camera: THREE.Camera, sounds: { openDoor: (position: THREE.Vector3) => void; staffLock: (position: THREE.Vector3) => void;
    handlePhoto: () => void; breakerReset: (position: THREE.Vector3) => void }) {
  function node(name: string) {
    const object = room.getObjectByName(name);
    if (!object) throw new Error(`Archiv-Objekt fehlt: ${name}`);
    return object;
  }
  function standardMaterial(name: string) {
    let result: THREE.MeshStandardMaterial | undefined;
    room.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      result ??= materials.find((material): material is THREE.MeshStandardMaterial =>
        material instanceof THREE.MeshStandardMaterial && material.name === name);
    });
    if (!result) throw new Error(`Archiv-Material fehlt: ${name}`);
    return result;
  }

  const cabinetPlate = plaque(.56, .19, '07  /  PATIENTENAKTEN', ['Elektrisch verriegelt'], false);
  const notice = plaque(.66, .26, 'NETZBETRIEB', ['Schrank 07 braucht Strom.', 'Bei Ausfall Sicherung prüfen.'], true);
  cabinetPlate.position.copy(node('ArchiveCabinetPlate').getWorldPosition(new THREE.Vector3()));
  notice.position.copy(node('ArchiveInstructionPlate').getWorldPosition(new THREE.Vector3()));
  const docket = makeDocket();
  docket.position.copy(node('ArchiveDeskDocket').getWorldPosition(new THREE.Vector3()));
  scene.add(cabinetPlate, notice, docket);

  const deskOrigin = node('ArchiveDeskLamp').getWorldPosition(new THREE.Vector3());
  const desk = createCeilingFixture(scene, deskOrigin, 0xffc88b, 8.5, false,
    [standardMaterial('desk_lamp_arm_01_light')], 1.8);
  desk.spot.name = 'Archive desk lamp';
  desk.spot.distance = 2.45;
  desk.spot.angle = .89;
  desk.spot.target.position.set(deskOrigin.x + .21, .66, deskOrigin.z + .16);
  const overhead = createCeilingFixture(scene, node('ArchiveOverheadLight').getWorldPosition(new THREE.Vector3()),
    0x9cae9c, 14, false, [standardMaterial('Archive opal diffuser')], .73);
  overhead.spot.name = 'Archive overhead light';
  overhead.spot.distance = 4.25;
  overhead.spot.angle = .98;
  overhead.spot.target.position.set(-6.48, .85, -20.34);

  for (const name of ['neon_green', 'neon_amber']) standardMaterial(name).emissiveIntensity = 0;
  const led = standardMaterial('Archive indicator lens');
  const drawer = node('ArchiveDrawer');
  const file = node('ArchivePatientFile');
  const drawerStart = drawer.position.x;
  const face = drawer.getWorldPosition(new THREE.Vector3());
  const control = node('ArchiveCabinetControl').getWorldPosition(new THREE.Vector3());
  const shape = new THREE.Sphere(control, .43);
  const eye = new THREE.Ray();
  const hit = new THREE.Vector3();
  const collider = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(face.x - .10, face.y - .06, face.z));
  world.createCollider(RAPIER.ColliderDesc.cuboid(.14, .26, .57), collider);
  let travel = 0;
  let opened = false;
  let messageTime = 0;

  function canReach() {
    if (opened && travel < 1) return false;
    if (opened) {
      file.getWorldPosition(shape.center);
      shape.center.x += .13;
    } else shape.center.set(control.x, control.y, face.z + .16);
    camera.getWorldPosition(eye.origin);
    camera.getWorldDirection(eye.direction);
    if (eye.origin.x <= face.x || eye.origin.distanceToSquared(shape.center) > 2.05 ** 2
      || !eye.intersectSphere(shape, hit)) return false;
    return !world.castRay(new RAPIER.Ray(eye.origin, eye.direction), eye.origin.distanceTo(hit), true,
      RAPIER.QueryFilterFlags.ONLY_FIXED);
  }

  return {
    fixtures: [desk, overhead],
    action: () => canReach() ? opened ? 'Patientenakte ansehen' : 'Schrank 7 öffnen' : '',
    interact(powered: boolean) {
      if (!canReach()) return false;
      if (!powered) {
        sounds.staffLock(control);
        messageTime = 5;
        return 'unpowered';
      }
      messageTime = 0;
      if (opened) {
        sounds.handlePhoto();
        return 'record';
      }
      opened = true;
      sounds.breakerReset(control);
      sounds.openDoor(control);
      return 'opening';
    },
    update(dt: number, powered: boolean) {
      messageTime = powered ? 0 : Math.max(0, messageTime - dt);
      led.emissive.setHex(opened ? 0x9cc872 : 0xe7a857);
      led.emissiveIntensity = powered ? .72 : 0;
      if (opened && travel < 1) {
        travel = Math.min(1, travel + dt / .66);
        const distance = drawerTravel * THREE.MathUtils.smoothstep(travel, 0, 1);
        drawer.position.x = drawerStart + distance;
        collider.setNextKinematicTranslation({ x: face.x - .10 + distance, y: face.y - .06, z: face.z });
      }
    },
    message: () => messageTime > 0 ? 'Elektrisch verriegelt. Schalte den Strom am Sicherungskasten wieder ein.' : '',
  };
}
