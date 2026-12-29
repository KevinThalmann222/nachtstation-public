import * as THREE from 'three';

const duration = 30;
const shots = [
  { start: 0, end: 12, label: 'Prolog · Station 03', from: [-.28, 1.49, -30.9], to: [.37, 1.49, -32.10],
    targetFrom: [1.38, 1.23, -35.68], targetTo: [1.10, 1.17, -35.84], fovFrom: 50, fovTo: 47 },
  { start: 12, end: 20, label: 'Prolog · Archiv B', from: [-3.17, 1.57, -21.20], to: [-3.48, 1.37, -20.94],
    targetFrom: [-5.15, 1.15, -19.85], targetTo: [-5.45, 1.03, -19.73], fovFrom: 53, fovTo: 48 },
];
const captions = [
  { start: .60, end: 4.95, text: '14. November. Patientin Mara. Zusammenbruch, Ursache unklar.' },
  { start: 5.85, end: 7.75, text: 'Sie bat um das Bett am Fenster.' },
  { start: 8.05, end: 11.17, text: 'Ihr Bruder sollte von draußen sehen, dass sie wach war.' },
  { start: 12.37, end: 15.80, text: 'Um zwei Uhr siebzehn als verlegt eingetragen.' },
  { start: 16.22, end: 19.10, text: 'Das Feld für die Zielstation ist leer.' },
  { start: 22.48, end: 24.56, text: 'Wenn oben noch Licht brennt …' },
  { start: 25.21, end: 26.55, text: 'Ich bin das nicht.' },
];

export function createPrologue(scene: THREE.Scene, renderCamera: THREE.PerspectiveCamera,
  playerCamera: THREE.PerspectiveCamera, menu: HTMLElement, flashlight: (on: boolean) => void,
  resetFrameHistory: () => void, enterGame: () => void) {
  const overlay = document.querySelector<HTMLElement>('#prologue')!;
  const chapter = document.querySelector<HTMLElement>('#prologue-chapter')!;
  const title = document.querySelector<HTMLElement>('#prologue-title')!;
  const subtitle = document.querySelector<HTMLElement>('#prologue-captions')!;
  const audio = document.querySelector<HTMLAudioElement>('#prologue-audio')!;
  const enter = document.querySelector<HTMLButtonElement>('#enter-after-prologue')!;
  const sound = document.querySelector<HTMLButtonElement>('#prologue-sound')!;
  const watch = document.querySelector<HTMLButtonElement>('#watch-prologue')!;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const keyLight = new THREE.SpotLight(0xb1cfce, 0, 7, .94, .94, 2);
  keyLight.name = 'Prolog · Innenlicht';
  scene.add(keyLight, keyLight.target);
  const target = new THREE.Vector3();
  const from = new THREE.Vector3();
  const corridorStart = new THREE.Vector3(.32, 1.47, -2.04);
  const corridorLook = new THREE.Vector3(.76, 1.37, -11.9);
  let mode: 'idle' | 'playing' | 'finished' = 'idle';
  let fallback = false;
  let time = 0;
  let previousShot = -1;
  let playback = 0;

  function pose(clock: number) {
    const index = clock < 12 ? 0 : clock < 20 ? 1 : 2;
    if (index !== previousShot) {
      previousShot = index;
      chapter.textContent = shots[index]?.label ?? 'Kapitel 01 · Die Ankunft';
      flashlight(index === 2);
      resetFrameHistory();
    }
    const shot = shots[index];
    let fov: number;
    if (shot) {
      const progress = reduceMotion.matches ? .5 : THREE.MathUtils.smootherstep(clock, shot.start, shot.end);
      renderCamera.position.fromArray(shot.from).lerp(from.fromArray(shot.to), progress);
      target.fromArray(shot.targetFrom).lerp(from.fromArray(shot.targetTo), progress);
      renderCamera.lookAt(target);
      fov = THREE.MathUtils.lerp(shot.fovFrom, shot.fovTo, progress);
      keyLight.color.setHex(index === 0 ? 0xb5d2d3 : 0xe7be96);
      if (index === 0) {
        keyLight.position.set(1.75, 2.79, -33.15);
        keyLight.target.position.set(1.78, .65, -35.1);
        keyLight.intensity = 29;
      } else {
        keyLight.position.set(-5.96, 2.30, -20.18);
        keyLight.target.position.set(-5.07, .82, -19.75);
        keyLight.intensity = 8;
      }
    } else {
      const progress = reduceMotion.matches ? 1 : THREE.MathUtils.smootherstep(clock, 20, 28.45);
      renderCamera.position.copy(corridorStart).lerp(playerCamera.position, progress);
      renderCamera.lookAt(corridorLook);
      renderCamera.quaternion.slerp(playerCamera.quaternion, progress);
      fov = THREE.MathUtils.lerp(56, playerCamera.fov, progress);
      keyLight.intensity = 0;
    }
    if (renderCamera.fov !== fov) {
      renderCamera.fov = fov;
      renderCamera.updateProjectionMatrix();
    }
    const cut = Math.min(clock, Math.abs(clock - 12), Math.abs(clock - 20));
    overlay.style.setProperty('--cut-opacity', String(1 - THREE.MathUtils.smoothstep(cut, 0, .28)));
    const titleVisibility = clock < 3.8 || clock >= 28 ? 'visible' : 'hidden';
    if (overlay.dataset.title !== titleVisibility) overlay.dataset.title = titleVisibility;
    const heading = clock >= 28 ? 'Nachtstation' : 'Das Licht am Fenster';
    if (title.textContent !== heading) title.textContent = heading;
    const line = captions.find(caption => clock >= caption.start && clock < caption.end)?.text ?? '';
    if (subtitle.textContent !== line) subtitle.textContent = line;
  }

  function release(restoreMenu: boolean) {
    mode = 'idle';
    playback++;
    overlay.hidden = true;
    audio.pause();
    keyLight.intensity = 0;
    renderCamera.position.copy(playerCamera.position);
    renderCamera.quaternion.copy(playerCamera.quaternion);
    renderCamera.fov = playerCamera.fov;
    renderCamera.updateProjectionMatrix();
    flashlight(true);
    resetFrameHistory();
    if (restoreMenu) {
      menu.hidden = false;
      watch.focus();
    }
  }

  function open() {
    if (mode !== 'idle') return;
    mode = 'playing';
    time = 0;
    previousShot = -1;
    fallback = false;
    if (!audio.hasAttribute('src')) audio.src = import.meta.env.BASE_URL + 'assets/audio/prologue.m4a';
    else if (audio.error) audio.load();
    else if (audio.readyState > 0) audio.currentTime = 0;
    const attempt = ++playback;
    menu.hidden = true;
    overlay.hidden = false;
    overlay.dataset.phase = 'playing';
    enter.textContent = 'Prolog überspringen';
    sound.hidden = false;
    enter.focus();
    pose(0);
    void audio.play().catch(() => {
      if (mode === 'playing' && playback === attempt) { fallback = true; sound.hidden = true; }
    });
  }

  audio.addEventListener('error', () => {
    if (mode === 'playing') { fallback = true; sound.hidden = true; }
  });
  sound.addEventListener('click', () => {
    audio.muted = !audio.muted;
    sound.setAttribute('aria-pressed', String(audio.muted));
    sound.textContent = audio.muted ? 'Ton an' : 'Ton aus';
  });
  enter.addEventListener('click', () => {
    if (mode === 'idle') return;
    release(true);
    // Holding the final live frame lets a real click activate the game's mouse controls.
    enterGame();
  });
  window.addEventListener('keydown', event => {
    if (mode !== 'idle' && event.code === 'Escape') release(true);
  });

  return {
    open,
    update(frameSeconds: number) {
      if (mode === 'idle') return false;
      if (mode === 'playing') {
        time = fallback ? time + frameSeconds : audio.currentTime;
        if (time >= duration || audio.ended) {
          mode = 'finished';
          overlay.dataset.phase = 'finished';
          sound.hidden = true;
          enter.textContent = 'Flur betreten';
          enter.focus();
          time = duration;
        }
        pose(time);
      }
      return true;
    },
    inHall: () => mode !== 'idle' && previousShot === 2,
  };
}
