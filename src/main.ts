import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { loadCorridor } from './corridor';
import { createCorridorApparition } from './corridorApparition';
import { createEntranceDoor, loadEntrance } from './entrance';
import { createStaffDoor } from './staffDoor';
import { createStaffKeyLock, loadStaffKey } from './staffKey';
import { createArchiveLock } from './archiveLock';
import { createArchiveRoom } from './archiveRoom';
import { createArchiveScare } from './archiveScare';
import { createWheelchairScare } from './wheelchairScare';
import { createPowerBox } from './powerBox';
import { createStaffRoom } from './staffRoom';
import { createWardEvidence } from './wardEvidence';
import { createPlayer } from './player';
import { createDust, createLighting } from './rendering/lighting';
import { applyWardWetFloor } from './rendering/materials';
import { createPipeline, profiles } from './rendering/pipeline';
import { createHeldTorch } from './rendering/heldTorch';
import { createPlayerShadow } from './rendering/playerShadow';
import { createGameAudio } from './gameAudio';
import { isWetFootfall } from './wetFloor';
import { prepareStartMenu } from './startMenu';
import { createPrologue } from './prologue';
import './style.css';

const game = document.querySelector<HTMLElement>('#game')!;
const menu = document.querySelector<HTMLElement>('#menu')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const start = document.querySelector<HTMLButtonElement>('#start')!;
const status = document.querySelector<HTMLElement>('#status')!;
const lightState = document.querySelector<HTMLElement>('#light-state')!;
const graphics = document.querySelector<HTMLSelectElement>('#graphics')!;
const graphicsStatus = document.querySelector<HTMLElement>('#graphics-status')!;
const doorPrompt = document.querySelector<HTMLElement>('#door-prompt')!;
const evidencePrompt = document.querySelector<HTMLElement>('#evidence-prompt')!;
const photoPanel = document.querySelector<HTMLElement>('#photo-panel')!;
const photoPocket = document.querySelector<HTMLElement>('#photo-pocket')!;
const keyIndicator = document.querySelector<HTMLElement>('#staff-key')!;
const rosterPanel = document.querySelector<HTMLElement>('#roster-panel')!;
const archivePanel = document.querySelector<HTMLElement>('#archive-panel')!;
const archiveDigits = document.querySelector<HTMLElement>('#archive-digits')!;
const archiveStatus = document.querySelector<HTMLElement>('#archive-status')!;
const archiveHint = document.querySelector<HTMLElement>('#archive-hint')!;
const archiveRecord = document.querySelector<HTMLElement>('#archive-record')!;
const archiveNotice = document.querySelector<HTMLElement>('#archive-notice')!;
const tapeSubtitle = document.querySelector<HTMLElement>('#tape-subtitle')!;
const startMenu = prepareStartMenu(menu);

async function initialize() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .91;
  game.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080c0e);
  const camera = new THREE.PerspectiveCamera(67, 1, 0.06, 65);
  const renderCamera = camera.clone();
  scene.add(renderCamera);

  const [level, entrance, heldTorch, keyAsset] = await Promise.all([
    loadCorridor(scene, renderer), loadEntrance(scene), createHeldTorch(renderCamera), loadStaffKey(), RAPIER.init(),
  ]);
  heldTorch.attachKey(keyAsset);
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  for (const { center, size } of [...level.colliders, ...entrance.colliders]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
      .setTranslation(center.x, center.y, center.z));
  }
  const entranceDoor = createEntranceDoor(world, camera, level.hinges, doorPrompt);
  const staffDoor = createStaffDoor(world, level.staffHinge, camera);
  const archiveDoor = createStaffDoor(world, level.archiveHinge, camera, -1);
  const archiveThreshold = level.archiveHinge.getWorldPosition(new THREE.Vector3());
  archiveThreshold.z -= .506;
  const archive = createArchiveLock(scene, level.archiveLock, camera);
  const powerBox = await createPowerBox(scene, world, camera);
  const player = createPlayer(world, level.spawn, camera, renderer.domElement);
  const playerShadow = createPlayerShadow(scene);
  renderCamera.position.copy(camera.position);
  const audio = createGameAudio();
  const staffKeyLock = createStaffKeyLock(scene, level.staffHinge, keyAsset, camera, staffDoor.handle, audio.staffLock, () => {
    staffDoor.open();
    audio.openDoor(staffDoor.handle);
  });
  const archiveScare = createArchiveScare(scene, audio.archiveAftershock);
  const wheelchairScare = createWheelchairScare(world, level.wheelchair, audio);
  const staffRoom = createStaffRoom(scene, level.staffRoom, camera, audio);
  const archiveRoom = createArchiveRoom(scene, level.archiveRoom, world, camera, audio);
  entrance.fixtures.push(staffRoom.fixture, archive.fixture, ...archiveRoom.fixtures);
  const evidence = createWardEvidence(scene, world, entrance.room, camera, keyAsset, audio);
  photoPanel.querySelector<HTMLImageElement>('img')!.src = evidence.portrait;
  const lighting = await createLighting(scene, renderer, heldTorch.mount, level.fixtureMounts, entrance,
    audio.lampFlicker, level.floor);
  const apparition = await createCorridorApparition(scene, level.hinges, level.spawn,
    lighting.corridorLampPositions, audio.lampFlicker, audio.apparitionReveal, audio.hush);
  applyWardWetFloor(entrance.floorMeshes, lighting.wardReflection);
  const pipeline = createPipeline(renderer, scene, renderCamera, lighting, createDust(scene));
  const prologue = createPrologue(scene, renderCamera, camera, menu, lighting.setFlashlight,
    pipeline.resetHistory, () => start.click());
  level.materials.reflection.texture.value = lighting.reflection.texture;
  level.materials.reflection.projection.value = lighting.reflectionProjection;

  let graphicsRevision = 0;
  function applyGraphics() {
    const index = Number(graphics.value);
    pipeline.setProfile(index);
    level.materials.reflection.strength.value = index > 0 ? 1.13 : 0;
    const resolution = profiles[index].texture;
    graphicsStatus.textContent = resolution > 1024 ? 'Texturen werden nachgeladen …' : '';
    const revision = ++graphicsRevision;
    void level.materials.setDetail(resolution, index > 0).then(partial => {
      if (graphicsRevision === revision) {
        graphicsStatus.textContent = partial ? 'Einige Texturen bleiben in der vorherigen Auflösung.' : '';
      }
    });
  }
  try {
    const saved = localStorage.getItem('nachtstation.graphics');
    if (saved && /^[0-3]$/.test(saved)) graphics.value = saved;
  } catch { /* The preview can disable storage. */ }
  applyGraphics();
  graphics.disabled = false;
  graphics.addEventListener('change', () => {
    try { localStorage.setItem('nachtstation.graphics', graphics.value); } catch { /* optional persistence */ }
    applyGraphics();
  });

  function resize() {
    renderCamera.aspect = window.innerWidth / window.innerHeight;
    renderCamera.updateProjectionMatrix();
    camera.aspect = renderCamera.aspect;
    camera.updateProjectionMatrix();
    pipeline.resize(window.innerWidth, window.innerHeight);
  }
  resize();
  window.addEventListener('resize', resize);

  start.disabled = false;
  start.textContent = 'Flur betreten';
  startMenu.ready(prologue.open);
  const wardCenter = lighting.wardReflection.center.value;
  const canvas = renderer.domElement;
  let freeLook = false;
  let waitingForLock = false;
  let active = false;
  let archiveBlackoutPending = false;
  let heldItem: 'photo' | 'key' | undefined;
  let pointerPosition: { x: number; y: number } | undefined;
  const view = new THREE.Euler(0, 0, 0, 'YXZ');

  function showHeldItem(item?: 'photo' | 'key') {
    heldItem = item;
    heldTorch.showPhoto(item === 'photo');
    heldTorch.showKey(item === 'key');
    photoPocket.textContent = item === 'photo' ? 'Q · Foto einstecken' : 'Q · Foto ansehen';
    keyIndicator.textContent = item === 'key' ? 'K · Schlüssel einstecken' : 'K · Schlüssel ansehen';
  }

  function rotateView(yaw: number, pitch: number) {
    if (!yaw && !pitch) return;
    view.setFromQuaternion(camera.quaternion);
    view.y -= yaw;
    view.x = THREE.MathUtils.clamp(view.x - pitch, -1.55, 1.55);
    camera.quaternion.setFromEuler(view);
  }

  function resumeWithoutLock() {
    if (!waitingForLock) return;
    waitingForLock = false;
    freeLook = true;
    canvas.classList.add('free-look');
    resume();
  }

  document.addEventListener('pointerlockerror', resumeWithoutLock);
  function resume() {
    waitingForLock = false;
    active = true;
    player.setActive(true);
    audio.setActive(true);
    menu.hidden = true;
    hud.hidden = false;
    status.textContent = '';
  }
  function pause() {
    if (!active) return;
    active = false;
    pointerPosition = undefined;
    archivePanel.hidden = true;
    archiveRecord.hidden = true;
    archiveNotice.hidden = true;
    player.setActive(false);
    audio.setActive(false);
    menu.hidden = false;
    hud.hidden = true;
    startMenu.paused();
    start.textContent = 'Weiterspielen';
    start.focus();
  }
  start.addEventListener('click', () => {
    audio.unlock();
    if (freeLook) {
      resume();
      return;
    }
    if (waitingForLock) return;
    waitingForLock = true;
    if (!canvas.requestPointerLock) {
      resumeWithoutLock();
      return;
    }
    try {
      canvas.requestPointerLock()?.catch(resumeWithoutLock);
    } catch {
      resumeWithoutLock();
    }
  });
  player.controls.addEventListener('lock', resume);
  player.controls.addEventListener('unlock', pause);
  canvas.addEventListener('pointermove', ({ clientX: x, clientY: y, pointerType }) => {
    if (!freeLook || !active || !archivePanel.hidden || !archiveRecord.hidden || pointerType !== 'mouse') return;
    if (pointerPosition) rotateView((x - pointerPosition.x) * .0026, (y - pointerPosition.y) * .0026);
    pointerPosition = { x, y };
  });
  canvas.addEventListener('pointerleave', () => { pointerPosition = undefined; });
  window.addEventListener('blur', () => {
    if (freeLook && active) pause();
  });

  function edgeTurn(position: number, size: number) {
    const normalized = position * 2 / size - 1;
    return Math.sign(normalized) * THREE.MathUtils.smoothstep(Math.abs(normalized), .82, 1);
  }

  function closeArchive() {
    archivePanel.hidden = true;
    pointerPosition = undefined;
    player.setActive(true);
  }

  window.addEventListener('keydown', event => {
    if (!active || event.repeat) return;
    if (!archiveRecord.hidden) {
      if (event.code === 'KeyE' || event.code === 'Escape') {
        archiveRecord.hidden = true;
        pointerPosition = undefined;
        player.setActive(true);
      }
      return;
    }
    if (!archivePanel.hidden) {
      if (event.code === 'KeyE' || event.code === 'Escape') closeArchive();
      else if (/^[0-9]$/.test(event.key)) {
        archive.digit(event.key);
        audio.tapeButton(archive.position);
        archiveStatus.textContent = 'Drei Ziffern eingeben.';
      } else if (event.code === 'Backspace') archive.erase();
      else if (event.code === 'Enter' && archive.code.length === 3) {
        if (archive.check()) {
          archiveDoor.open();
          archiveBlackoutPending = true;
          audio.openArchiveDoor(archiveDoor.handle);
          closeArchive();
        } else {
          archive.reset();
          archiveStatus.textContent = 'Das Schloss hält.';
        }
      }
      archiveDigits.textContent = Array.from(archive.code.padEnd(3, '–')).join(' ');
      event.preventDefault();
      return;
    }
    if (event.code === 'Escape') {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      pause();
      return;
    }
    if (event.code === 'KeyQ' && evidence.hasPhoto() && !staffKeyLock.busy()) {
      photoPanel.hidden = true;
      showHeldItem(heldItem === 'photo' ? undefined : 'photo');
      audio.handlePhoto();
      return;
    }
    if (event.code === 'KeyK' && evidence.hasKey() && !staffKeyLock.busy()) {
      photoPanel.hidden = true;
      showHeldItem(heldItem === 'key' ? undefined : 'key');
      audio.keyPickup();
      return;
    }
    if (event.code === 'KeyE') {
      if (!photoPanel.hidden) {
        photoPanel.hidden = true;
      } else if (!rosterPanel.hidden) {
        rosterPanel.hidden = true;
      } else if (powerBox.canReach() && (!powerBox.isOpen() || lighting.isPowerOff())) {
        if (!powerBox.isOpen()) {
          powerBox.open();
          audio.openDoor(powerBox.position);
        } else {
          powerBox.setPowered(true);
          lighting.restorePower();
          wheelchairScare.restorePower();
          evidence.restorePower();
          audio.breakerReset(powerBox.position);
        }
      } else if (archive.canReach()) {
        archivePanel.hidden = false;
        archive.reset();
        archiveDigits.textContent = '– – –';
        archiveStatus.textContent = 'Drei Ziffern eingeben.';
        player.setActive(false);
      } else if (archiveRoom.action()) {
        if (archiveRoom.interact(!lighting.isPowerOff()) === 'record') {
          archiveRecord.hidden = false;
          player.setActive(false);
        }
      } else if (evidence.pickup()) {
        const item = evidence.take();
        if (item === 'photo') {
          showHeldItem();
          photoPanel.hidden = false;
          photoPocket.hidden = false;
        } else if (item === 'key') {
          showHeldItem('key');
          keyIndicator.hidden = false;
        }
      } else if (staffDoor.canReach() && !staffKeyLock.busy()) {
        if (evidence.hasKey()) {
          showHeldItem();
          staffKeyLock.begin();
        } else audio.staffLock(staffDoor.handle);
      } else if (staffRoom.action()) {
        if (staffRoom.interact() === 'roster') rosterPanel.hidden = false;
      } else if (entranceDoor.interact()) audio.openDoor(entranceDoor.soundPosition);
    }
    if (event.code !== 'KeyF') return;
    const on = !lighting.isFlashlightOn();
    lighting.setFlashlight(on);
    audio.torch(on);
    lightState.textContent = on ? 'F · Licht an' : 'F · Licht aus';
  });

  let previous = performance.now();
  const previousPosition = camera.position.clone();
  const heading = new THREE.Vector3();
  const listenerUp = new THREE.Vector3();
  let stride = 0;
  let gait = 0;
  let sprintBlend = 0;
  let shadowGait = 0;
  let shadowYaw = 0;
  let menuRender = 0;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  renderer.setAnimationLoop(time => {
    const frameSeconds = (time - previous) / 1000;
    previous = time;
    if (frameSeconds <= 0) return;
    const dt = Math.min(frameSeconds, .05);
    if (active && freeLook && pointerPosition && archivePanel.hidden && archiveRecord.hidden) {
      // The unbound cursor can keep turning near the viewport edges.
      rotateView(edgeTurn(pointerPosition.x, window.innerWidth) * dt * 2.15,
        edgeTurn(pointerPosition.y, window.innerHeight) * dt * 1.1);
    }
    player.update(dt);
    if (active) {
      if (archiveBlackoutPending && archiveDoor.isOpen() && camera.position.x < archiveThreshold.x - .58
        && Math.abs(camera.position.z - archiveThreshold.z) < 1.65) {
        archiveBlackoutPending = false;
        powerBox.setPowered(false);
        lighting.cutPower();
        evidence.cutPower();
        audio.breakerTrip(powerBox.position);
        archiveScare.trigger();
        wheelchairScare.arm();
      }
      entranceDoor.update(dt);
      staffKeyLock.update(dt);
      staffDoor.update(dt);
      archiveDoor.update(dt);
      powerBox.update(dt);
      archiveScare.update(dt);
      archiveRoom.update(dt, !lighting.isPowerOff());
    }
    const travelled = Math.hypot(camera.position.x - previousPosition.x, camera.position.z - previousPosition.z);
    previousPosition.copy(camera.position);
    const speed = travelled / dt;
    const pace = Math.min(1, speed / 3.2);
    gait = THREE.MathUtils.damp(gait, active && !reduceMotion.matches ? pace : 0, 10, dt);
    sprintBlend = THREE.MathUtils.damp(sprintBlend, THREE.MathUtils.smoothstep(speed, 2.6, 4.2), 8, dt);
    shadowGait = THREE.MathUtils.damp(shadowGait, active ? pace : 0, 10, dt);
    camera.getWorldDirection(heading);
    if (active) {
      listenerUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      audio.setListener(camera.position, heading, listenerUp);
      wheelchairScare.update(dt, camera.position, heading);
      evidence.update(dt, lighting.isFlashlightOn());
      const pickup = evidence.pickup();
      const evidenceAction = pickup ? pickup === 'key' ? 'Personalschlüssel aufheben' : 'Foto aufheben'
        : staffDoor.canReach() && !staffKeyLock.busy()
        ? evidence.hasKey() ? 'Personaltür aufschließen' : 'Personaltür · verschlossen'
        : archive.canReach() ? 'Zahlenschloss prüfen'
        : powerBox.canReach() && !powerBox.isOpen() ? 'Stromkasten öffnen'
        : powerBox.canReach() && lighting.isPowerOff() ? 'Strom einschalten' : archiveRoom.action() || staffRoom.action();
      evidencePrompt.hidden = !evidenceAction || !photoPanel.hidden || !rosterPanel.hidden
        || !archivePanel.hidden || !archiveRecord.hidden;
      if (evidenceAction && evidencePrompt.lastElementChild!.textContent !== evidenceAction) {
        evidencePrompt.lastElementChild!.textContent = evidenceAction;
      }
      const subtitle = staffRoom.subtitle();
      const notice = archiveRoom.message();
      tapeSubtitle.hidden = !subtitle || !!notice;
      if (tapeSubtitle.textContent !== subtitle) tapeSubtitle.textContent = subtitle;
      archiveNotice.hidden = !notice;
      if (archiveNotice.textContent !== notice) archiveNotice.textContent = notice;
      archiveHint.hidden = !staffRoom.hasArchiveClue();
      apparition.update(dt, camera, entranceDoor.isOpen(), !lighting.isPowerOff());
      audio.updateBreathing(dt, speed);
      if (speed >= .22) {
        const stepLength = speed < 1.28 ? .64 : THREE.MathUtils.lerp(1.05, 1.39, sprintBlend);
        const previousContact = Math.floor((stride + Math.PI) / (2 * Math.PI));
        stride += travelled / stepLength * (2 * Math.PI);
        // The shadow gait's feet alternate contact when cos(stride / 2) crosses zero.
        const contact = Math.floor((stride + Math.PI) / (2 * Math.PI));
        if (contact !== previousContact) {
          const side = contact % 2 ? -1 : 1;
          const wet = isWetFootfall(camera.position.x - heading.z * side * .11,
            camera.position.z + heading.x * side * .11, wardCenter.x, wardCenter.z);
          audio.step(side, speed, wet);
        }
      }
    }
    if (Math.hypot(heading.x, heading.z) > .035) shadowYaw = Math.atan2(-heading.x, -heading.z);
    const bodyPosition = player.position();
    playerShadow.pose(bodyPosition, camera.position.y, shadowYaw, stride, shadowGait);
    const cinematic = prologue.update(frameSeconds);
    if (!cinematic) {
      renderCamera.position.copy(camera.position);
      const cameraSway = gait * (1 - .55 * sprintBlend);
      renderCamera.position.y += Math.cos(stride * .5) * .009 * cameraSway;
      renderCamera.quaternion.slerp(camera.quaternion, 1 - Math.exp(-dt * 46));
      renderCamera.rotateZ(Math.sin(stride * .5) * .001 * cameraSway);
    }
    heldTorch.pose(stride, gait * (1 - .62 * sprintBlend), time / 1000, dt);
    menuRender += frameSeconds;
    if (active || cinematic || menuRender >= .032) {
      pipeline.render(time / 1000, active, frameSeconds, cinematic, apparition.lampOutput);
      if (active || prologue.inHall()) heldTorch.draw(renderer, lighting.isFlashlightOn());
      menuRender = 0;
    }
  });
}

initialize().catch((error: unknown) => {
  console.error(error);
  start.disabled = true;
  start.textContent = 'Start nicht möglich';
  status.textContent = 'Der Flur konnte nicht geladen werden. Prüfe, ob WebGL 2 verfügbar ist, und lade die Seite neu.';
});
