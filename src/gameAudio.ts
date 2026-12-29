import type { Vector3 } from 'three';

const walkSteps = ['walk-1', 'walk-2', 'walk-3', 'walk-4', 'walk-5', 'walk-6'];
const runSteps = ['run-1', 'run-2', 'run-3', 'run-4', 'run-5', 'run-6'];
const splashes = ['splash-1', 'splash-2'];
const effectNames = [...walkSteps, ...runSteps, ...splashes, 'torch-on', 'torch-off', 'lamp-flicker',
  'ward-door-open', 'apparition-stinger', 'photo-slide', 'photo-impact', 'staff-lock', 'ward-monitor-stinger',
  'ward-monitor-tension', 'staff-tape', 'archive-breaker', 'archive-aftershock', 'breaker-reset',
  'wheelchair-creak', 'wheelchair-dread', 'archive-power-impact'];

function monitorTone(context: AudioContext, seconds: number, frequency: number) {
  const buffer = context.createBuffer(1, Math.round(seconds * context.sampleRate), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate;
    const phase = 2 * Math.PI * frequency * time;
    const envelope = Math.max(0, Math.min(time / .005, (seconds - time) / .028, 1));
    samples[i] = envelope * (.77 * Math.sin(phase) + .11 * Math.sin(phase * 2) + .035 * Math.sin(phase * 3));
  }
  return buffer;
}

export function createGameAudio() {
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let scoreGain: GainNode | undefined;
  let silenceUntil = 0;
  let breathGain: GainNode | undefined;
  let breath: AudioBufferSourceNode | undefined;
  let room: ConvolverNode | undefined;
  let active = false;
  let exertion = 0;
  let lastWalk = -1;
  let lastRun = -1;
  let lastSplash = -1;
  const clips = new Map<string, AudioBuffer>();
  const path = import.meta.env.BASE_URL + 'assets/audio/';

  async function load(ctx: AudioContext, name: string) {
    const response = await fetch(path + name + '.ogg');
    if (!response.ok) throw new Error(`Audio fehlt: ${name} (${response.status})`);
    return ctx.decodeAudioData(await response.arrayBuffer());
  }

  function buildRoom(ctx: AudioContext, output: GainNode) {
    const reverb = ctx.createConvolver();
    const length = Math.round(ctx.sampleRate * .65);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = impulse.getChannelData(channel);
      for (let i = Math.round(ctx.sampleRate * .02); i < length; i++) {
        const decay = Math.exp(-7 * i / length);
        samples[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    reverb.buffer = impulse;
    const gain = ctx.createGain();
    gain.gain.value = .12;
    reverb.connect(gain).connect(output);
    return reverb;
  }

  function startLoop(ctx: AudioContext, buffer: AudioBuffer, gain: GainNode) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    return source;
  }

  // Browser autoplay rules require the first resume to run in the Start click.
  function unlock() {
    if (!context) {
      if (!window.AudioContext) return;
      const ctx = new AudioContext();
      context = ctx;
      const output = ctx.createGain();
      master = output;
      output.gain.value = 0;
      output.connect(ctx.destination);
      room = buildRoom(ctx, output);
      clips.set('monitor-pulse', monitorTone(ctx, .105, 934));
      clips.set('monitor-flatline', monitorTone(ctx, 3.25, 793));
      const score = ctx.createGain();
      scoreGain = score;
      score.gain.value = .17;
      score.connect(output);
      const bodyGain = ctx.createGain();
      bodyGain.gain.value = .195;
      breathGain = bodyGain;
      bodyGain.connect(output);

      void load(ctx, 'dread-loop').then(buffer => { startLoop(ctx, buffer, score); }).catch(console.warn);
      void load(ctx, 'breathing-loop').then(buffer => { breath = startLoop(ctx, buffer, bodyGain); }).catch(console.warn);
      for (const name of effectNames) {
        void load(ctx, name).then(buffer => { clips.set(name, buffer); }).catch(console.warn);
      }
    }
    if (context.state !== 'running') void context.resume().catch(console.warn);
  }

  function setActive(value: boolean) {
    active = value;
    if (context && master) master.gain.setTargetAtTime(value ? .82 : 0, context.currentTime, .036);
  }

  function play(name: string, level: number, rate: number, pan: number, echo = false) {
    const buffer = clips.get(name);
    if (!context || !master || !buffer || !active) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value = level;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(master);
    if (room && echo) panner.connect(room);
    source.start();
    return { source, gain };
  }

  function hush(seconds: number) {
    if (!active || !context || !scoreGain) return;
    const now = context.currentTime;
    silenceUntil = Math.max(silenceUntil, now + seconds);
    scoreGain.gain.cancelScheduledValues(now);
    scoreGain.gain.setTargetAtTime(.016, now, .11);
    scoreGain.gain.setTargetAtTime(.17, silenceUntil, .36);
  }

  function setListener(position: Vector3, forward: Vector3, up: Vector3) {
    if (!active || !context) return;
    const { listener } = context;
    listener.positionX.value = position.x;
    listener.positionY.value = position.y;
    listener.positionZ.value = position.z;
    listener.forwardX.value = forward.x;
    listener.forwardY.value = forward.y;
    listener.forwardZ.value = forward.z;
    listener.upX.value = up.x;
    listener.upY.value = up.y;
    listener.upZ.value = up.z;
  }

  function playSpatial(name: string, position: Vector3, level: number, maxDistance: number, rate = 1) {
    const buffer = clips.get(name);
    if (!active || !context || !master || !buffer) return;
    const listener = context.listener;
    const distance = Math.hypot(position.x - listener.positionX.value,
      position.y - listener.positionY.value, position.z - listener.positionZ.value);
    if (distance >= maxDistance) return;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value = level;
    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'linear';
    panner.refDistance = 1.5;
    panner.maxDistance = maxDistance;
    panner.positionX.value = position.x;
    panner.positionY.value = position.y;
    panner.positionZ.value = position.z;
    source.connect(gain).connect(panner).connect(master);
    if (room && name.startsWith('photo-')) panner.connect(room);
    source.start();
    return source;
  }

  function updateBreathing(dt: number, speed: number) {
    if (!active || !context) return;
    const running = Math.min(1, Math.max(0, (speed - 2.45) / 2.20));
    exertion += (running - exertion) * (1 - Math.exp(-dt * (running > exertion ? 1.65 : .48)));
    const now = context.currentTime;
    breathGain?.gain.setTargetAtTime(.195 + .065 * exertion, now, .24);
    breath?.playbackRate.setTargetAtTime(1 + .26 * exertion, now, .24);
  }

  function step(side: number, speed: number, wet: boolean) {
    const running = speed >= 3.3;
    const bank = running ? runSteps : walkSteps;
    const previous = running ? lastRun : lastWalk;
    const index = (previous + 1 + Math.floor(Math.random() * (bank.length - 1))) % bank.length;
    if (running) lastRun = index;
    else lastWalk = index;

    const level = speed < 1.28 ? .29 : running ? .45 : .38;
    const rate = (speed < 1.28 ? .93 : 1) + .05 * (Math.random() - .5);
    play(bank[index], level * (wet ? .66 : 1), rate, side * .11, true);
    if (wet) {
      lastSplash = (lastSplash + 1) % splashes.length;
      play(splashes[lastSplash], level * .59, rate, side * .16, true);
    }
  }

  return { unlock, setActive, setListener, updateBreathing, step, hush,
    lampFlicker: (position: Vector3) => playSpatial('lamp-flicker', position, .52, 8.5, .96 + Math.random() * .08),
    apparitionReveal: () => play('apparition-stinger', .69, 1, 0),
    openDoor: (position: Vector3) => playSpatial('ward-door-open', position, .58, 12),
    openArchiveDoor: (position: Vector3) => playSpatial('ward-door-open', position, .48, 9, .88),
    staffLock: (position: Vector3) => playSpatial('staff-lock', position, .35, 7),
    breakerTrip: (position: Vector3) => {
      hush(1.75);
      playSpatial('archive-breaker', position, 1.26, 28);
      play('archive-power-impact', .76, 1, 0);
    },
    breakerReset: (position: Vector3) => playSpatial('breaker-reset', position, .67, 8),
    wheelchairCreak: (position: Vector3, rate: number, level: number) =>
      playSpatial('wheelchair-creak', position, level, 17, rate),
    wheelchairMusic() {
      const cue = play('wheelchair-dread', .61, 1, 0);
      return () => {
        if (!cue || !context) return;
        const now = context.currentTime;
        cue.gain.gain.setTargetAtTime(0, now, .035);
        cue.source.stop(now + .16);
      };
    },
    archiveAftershock: (position: Vector3) => playSpatial('archive-aftershock', position, .73, 9),
    handlePhoto: () => play('photo-slide', .31, .97, -.27),
    tapeButton: (position: Vector3) => playSpatial('torch-on', position, .22, 5),
    staffTape: (position: Vector3) => playSpatial('staff-tape', position, .64, 5.5),
    monitorPulse: (position: Vector3, flatline: boolean) =>
      playSpatial(flatline ? 'monitor-flatline' : 'monitor-pulse', position, flatline ? .095 : .14, 6),
    monitorScare: (position: Vector3) => playSpatial('ward-monitor-stinger', position, .84, 11),
    monitorTension: (position: Vector3) => playSpatial('ward-monitor-tension', position, .61, 10),
    photoSlide: (position: Vector3) => playSpatial('photo-slide', position, .34, 6),
    photoImpact: (position: Vector3) => playSpatial('photo-slide', position, .23, 7, 1.12),
    keyImpact: (position: Vector3) => playSpatial('photo-impact', position, .52, 9),
    keyPickup: () => play('photo-impact', .34, 1.16, -.22),
    torch: (on: boolean) => play(on ? 'torch-on' : 'torch-off', .38, 1, .32),
  };
}
