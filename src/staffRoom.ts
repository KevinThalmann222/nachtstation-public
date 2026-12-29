import * as THREE from 'three';
import type { createGameAudio } from './gameAudio';
import { createCeilingFixture } from './rendering/lighting';

const handover = [
  { start: .75, end: 3.55, line: 'Übergabe, Nacht vom vierzehnten November.' },
  { start: 4.08, end: 6.62, line: 'Mara sollte nicht am Fenster bleiben.' },
  { start: 7.18, end: 10.20, line: 'Wenn sie wieder danach fragt: Archiv B, Schrank sieben.' },
  { start: 10.85, end: 13.90, line: 'Im Plan steht ihr Name seit heute nicht mehr.' },
];

function storyMarkers(room: THREE.Group) {
  const roster = room.getObjectByName('StaffRoster');
  const tape = room.getObjectByName('StaffTape');
  const light = room.getObjectByName('StaffLight');
  if (!roster || !tape || !light) throw new Error('Unvollständige Personalraum-Daten');
  return { roster, tape, light };
}

function printedRoster() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 684;
  const ctx = canvas.getContext('2d')!;
  const paper = ctx.createLinearGradient(0, 0, 512, 684);
  paper.addColorStop(0, '#d6c6a5');
  paper.addColorStop(.51, '#e1d3b6');
  paper.addColorStop(1, '#baa47e');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 512, 684);
  ctx.strokeStyle = '#9b8e73';
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 29, 460, 624);
  ctx.fillStyle = '#333a31';
  ctx.font = 'bold 43px monospace';
  ctx.fillText('DIENSTPLAN', 57, 98);
  ctx.font = '24px monospace';
  ctx.fillText('STATION 03 · NOVEMBER', 58, 140);
  const entries = [['12.11.', 'Früh', 'Mara'], ['13.11.', 'Spät', 'Mara'], ['14.11.', 'Nacht', 'Mara'], ['15.11.', 'Früh', '—']];
  entries.forEach(([date, shift, name], i) => {
    const row = 211 + 79 * i;
    ctx.fillText(date, 58, row);
    ctx.fillText(shift, 200, row);
    ctx.fillText(name, 352, row);
    ctx.fillRect(54, row + 21, 398, 1);
  });
  ctx.strokeStyle = '#6f2420';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(341, 374);
  ctx.lineTo(425, 351);
  ctx.stroke();
  ctx.fillStyle = '#61483c';
  ctx.font = 'italic 25px serif';
  ctx.fillText('Band im Spind lassen.', 62, 590);
  ctx.fillText('Übergabeliste 2 → 1', 62, 627);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(.204, .274),
    new THREE.MeshStandardMaterial({ map: texture, roughness: .88 }));
}

export function createStaffRoom(scene: THREE.Scene, room: THREE.Group, camera: THREE.Camera,
  audio: ReturnType<typeof createGameAudio>) {
  const { roster, tape, light } = storyMarkers(room);
  roster.add(printedRoster());
  const rosterPosition = roster.getWorldPosition(new THREE.Vector3());
  const tapePosition = tape.getWorldPosition(new THREE.Vector3());
  const lampFaces: THREE.MeshStandardMaterial[] = [];
  room.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    if (object.material.name === 'Staff diffuser') lampFaces.push(object.material);
  });
  const fixture = createCeilingFixture(scene, light.getWorldPosition(new THREE.Vector3()), 0xe9d5a5, 23, false, lampFaces, 1.65);
  fixture.spot.distance = 4.1;

  const led = new THREE.Mesh(new THREE.SphereGeometry(.0034, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xb65032, toneMapped: false }));
  led.position.set(.043, -.006, .091);
  led.visible = false;
  tape.add(led);

  const ray = new THREE.Ray();
  const volume = new THREE.Sphere();
  let playing: AudioBufferSourceNode | undefined;
  let started = 0;
  let archiveFound = false;
  let heardEnd = false;
  const corridorBeep = new THREE.Vector3(.20, 1.33, -22.05);

  function aimedAt(position: THREE.Vector3, radius: number) {
    if (camera.position.x < 1.95 || camera.position.z < -21.2 || camera.position.z > -18.4) return false;
    volume.center.copy(position);
    volume.radius = radius;
    camera.getWorldPosition(ray.origin);
    camera.getWorldDirection(ray.direction);
    return ray.origin.distanceToSquared(position) < 1.65 ** 2 && ray.intersectsSphere(volume);
  }

  function action() {
    if (aimedAt(rosterPosition, .17)) return 'Dienstplan lesen';
    if (aimedAt(tapePosition, .13)) return playing ? 'Kassette stoppen' : 'Kassette abspielen';
    return '';
  }

  function interact(): 'roster' | 'tape' | undefined {
    if (aimedAt(rosterPosition, .17)) {
      audio.photoSlide(rosterPosition);
      return 'roster';
    }
    if (!aimedAt(tapePosition, .13)) return;
    audio.tapeButton(tapePosition);
    if (playing) {
      const source = playing;
      playing = undefined;
      source.stop();
      led.visible = false;
      return 'tape';
    }
    const source = audio.staffTape(tapePosition);
    if (!source) return;
    playing = source;
    started = source.context.currentTime;
    led.visible = true;
    source.onended = () => {
      if (playing !== source) return;
      playing = undefined;
      led.visible = false;
      archiveFound = true;
      if (!heardEnd) audio.monitorPulse(corridorBeep, false);
      heardEnd = true;
    };
    return 'tape';
  }

  function subtitle() {
    if (!playing) return '';
    const time = playing.context.currentTime - started;
    if (time >= handover[2].end) archiveFound = true;
    if (camera.position.distanceToSquared(tapePosition) > 4.4 ** 2) return '';
    return handover.find(line => time >= line.start && time < line.end)?.line ?? '';
  }

  return { fixture, action, interact, subtitle, hasArchiveClue: () => archiveFound };
}
