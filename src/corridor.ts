import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createMaterials } from './rendering/materials';

const assets = import.meta.env.BASE_URL + 'assets/';

async function loadWallDetails(scene: THREE.Scene) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const catalog = [
    { file: 'light-switch', positions: [
      [-1.522, 1.13, -2.80, 0, Math.PI / 2], [1.522, 1.13, -2.85, 0, -Math.PI / 2],
      [-1.522, 1.13, -11.33, 0, Math.PI / 2], [1.522, 1.13, -20.46, 0, -Math.PI / 2],
    ] },
    { file: 'wall-vent', positions: [
      [0, 3.044, -3.25, Math.PI / 2, 0], [0, 3.044, -14.53, Math.PI / 2, 0],
      [.15, 3.044, -25.05, Math.PI / 2, 0],
    ] },
  ];
  await Promise.all(catalog.map(async detail => {
    const model = await loader.loadAsync(`${assets}models/${detail.file}.glb`);
    model.scene.updateMatrixWorld(true);
    model.scene.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      const instances = new THREE.InstancedMesh(part.geometry, part.material, detail.positions.length);
      instances.receiveShadow = true;
      const transform = new THREE.Object3D();
      detail.positions.forEach(([x, y, z, rx, ry], index) => {
        transform.position.set(x, y, z);
        transform.rotation.set(rx, ry, 0);
        transform.updateMatrix();
        instances.setMatrixAt(index, transform.matrix.clone().multiply(part.matrixWorld));
        instances.setColorAt(index, new THREE.Color().setRGB(.83 - index*.08, .85 - index*.07, .79 - index*.065));
      });
      instances.computeBoundingSphere();
      scene.add(instances);
    });
  }));
}

function decorateWalls(scene: THREE.Scene) {
  const notices = [
    { title: 'PATIENTENSTATION', rows: ['301 – 306', 'Verwaltung  →', 'Treppenhaus  ↑'], x: 1.526, z: -.65 },
    { title: 'NACHTDIENST', rows: ['Besuchszeit', '14:00 – 18:00 Uhr', 'Bitte Ruhe halten'], x: -1.526, z: -5.3 },
    { title: 'RUHE BITTE', rows: ['Patientenzimmer', 'Station 03'], x: 1.526, z: -13.6 },
  ];
  for (const notice of notices) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 680;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#343830';
    ctx.fillRect(0, 0, 512, 680);
    ctx.strokeStyle = '#78674c';
    ctx.lineWidth = 7;
    ctx.strokeRect(9, 9, 494, 662);
    ctx.fillStyle = '#ccc3a9';
    ctx.fillRect(18, 19, 476, 642);
    ctx.fillStyle = '#4b6962';
    ctx.fillRect(53, 65, 53, 13);
    ctx.fillRect(73, 45, 13, 53);
    ctx.fillRect(54, 118, 404, 5);
    ctx.font = 'bold 33px sans-serif';
    ctx.fillText(notice.title, 54, 178, 404);
    ctx.font = '25px sans-serif';
    notice.rows.forEach((row, i) => {
      const y = 282 + i * 91;
      ctx.fillStyle = '#3c4842';
      ctx.fillText(row, 54, y, 404);
      ctx.fillStyle = '#999784';
      ctx.fillRect(54, y + 23, 404, 2);
    });
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(.53, .70),
      new THREE.MeshPhysicalMaterial({ map, roughness: .78 }));
    plaque.position.set(notice.x, 1.75, notice.z);
    plaque.rotation.y = Math.sign(-notice.x) * Math.PI / 2;
    plaque.receiveShadow = true;
    scene.add(plaque);
  }
}

function sign(label: string, width: number, height: number, patient = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round(512 * height / width);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#303d35';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#9da28a';
  context.lineWidth = 4;
  context.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
  if (patient) {
    context.fillStyle = '#b7bda9';
    context.fillRect(18, 19, canvas.width - 36, canvas.height - 38);
  }
  context.fillStyle = patient ? '#263531' : '#e0dcc2';
  context.font = patient ? 'bold 88px system-ui' : 'bold 43px monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, canvas.width / 2, canvas.height / 2, canvas.width - 32);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, roughness: 0.88 }));
}

export async function loadCorridor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [level, approach, staff, archive, materials] = await Promise.all([
    loader.loadAsync(assets + 'models/corridor.glb?v=7'),
    loader.loadAsync(assets + 'models/ward-approach.glb'),
    loader.loadAsync(assets + 'models/staff-room.glb?v=2'),
    loader.loadAsync(assets + 'models/archive-room.glb?v=1'),
    createMaterials(renderer, assets),
  ]);
  let floor: THREE.Mesh | undefined;
  const fixtureMounts: THREE.Object3D[] = [];
  const colliders: { center: THREE.Vector3; size: number[] }[] = [];
  scene.add(level.scene);
  level.scene.updateMatrixWorld(true);
  level.scene.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
      if (object.name.startsWith('Floor_slab')) floor = object;
      if (!Array.isArray(object.material)) {
        const finish = materials.get(object.material.name);
        if (finish) object.material = finish;
        if (object.material.name === 'Wired glass') object.castShadow = false;
      }
    }
    if (object.name.startsWith('TrofferMount')) fixtureMounts.push(object);
    const center = object.getWorldPosition(new THREE.Vector3());
    if (Array.isArray(object.userData.colliderSize)) {
      colliders.push({ center, size: object.userData.colliderSize });
    }
    if (object.name === 'WardSign' || typeof object.userData.patientName === 'string') {
      const ward = object.name === 'WardSign';
      const plate = ward ? sign('STATION 03', 1.18, .20) : sign(object.userData.patientName, .32, .105, true);
      plate.position.copy(center);
      plate.rotation.y = ward ? 0 : -Math.sign(center.x) * Math.PI / 2;
      plate.receiveShadow = true;
      scene.add(plate);
    }
  });
  const spawn = level.scene.getObjectByName('Spawn');
  const left = level.scene.getObjectByName('WardHingeLeft');
  const right = level.scene.getObjectByName('WardHingeRight');
  const staffHinge = level.scene.getObjectByName('StaffHinge');
  const archiveHinge = level.scene.getObjectByName('ArchiveHinge');
  const archiveLock = level.scene.getObjectByName('ArchiveLock');
  if (!spawn || !floor || !left || !right || !staffHinge || !archiveHinge || !archiveLock || !colliders.length) {
    throw new Error('Unvollständige GLB-Leveldaten');
  }
  const hinges: [THREE.Object3D, THREE.Object3D] = [left, right];
  const wheelCollider = approach.scene.getObjectByName('wheelchair_01_collision');
  const wheelchair = approach.scene.getObjectByName('wheelchair_01')?.parent;
  if (!wheelchair || !Array.isArray(wheelCollider?.userData.colliderSize)) {
    throw new Error('Das Rollstuhlmodell oder seine Kollision fehlt.');
  }
  scene.add(approach.scene, staff.scene, archive.scene);
  for (const props of [approach.scene, staff.scene, archive.scene]) {
    props.updateMatrixWorld(true);
    props.traverse(object => {
      if (object !== wheelCollider && Array.isArray(object.userData.colliderSize)) {
        colliders.push({ center: object.getWorldPosition(new THREE.Vector3()), size: object.userData.colliderSize });
      }
      if (!(object instanceof THREE.Mesh)) return;
      object.receiveShadow = true;
      const finishes = Array.isArray(object.material) ? object.material : [object.material];
      object.castShadow = finishes.every(finish => !finish.transparent);
      for (const finish of finishes) {
        if (finish instanceof THREE.MeshStandardMaterial && finish.name === 'industrial_wall_lamp') {
          finish.emissiveMap = null;
          finish.emissiveIntensity = 0;
        }
      }
    });
  }
  decorateWalls(scene);
  void loadWallDetails(scene).catch(error => console.warn('Wanddetails nicht verfügbar', error));
  return { colliders, spawn: spawn.getWorldPosition(new THREE.Vector3()), floor, fixtureMounts, materials, hinges,
    staffHinge, staffRoom: staff.scene, archiveHinge, archiveLock, archiveRoom: archive.scene,
    wheelchair: { model: wheelchair, size: wheelCollider.userData.colliderSize as number[] } };
}
