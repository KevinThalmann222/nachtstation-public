import * as THREE from 'three';

export function createArchiveScare(scene: THREE.Scene, play: (position: THREE.Vector3) => void) {
  const position = new THREE.Vector3(-3.43, .87, -19.87);
  const material = new THREE.MeshStandardMaterial({ color: 0x373a38, alphaTest: .39, roughness: 1 });
  const figure = new THREE.Mesh(new THREE.PlaneGeometry(.94, 1.74), material);
  figure.name = 'Schatten im Archiv nach dem Stromausfall';
  figure.position.copy(position);
  figure.rotation.y = Math.PI / 2;
  figure.visible = false;
  scene.add(figure);
  let loaded = false;
  void new THREE.TextureLoader().loadAsync(import.meta.env.BASE_URL + 'assets/images/corridor-apparition.webp')
    .then(map => {
      map.colorSpace = THREE.SRGBColorSpace;
      map.repeat.set(1 / 6, 1 / 3);
      map.offset.set(0, 2 / 3);
      material.map = map;
      material.needsUpdate = true;
      loaded = true;
    }).catch(error => console.warn('Archivschatten nicht verfügbar', error));

  let elapsed = -1;
  let sounded = false;
  return {
    trigger() { if (elapsed < 0) elapsed = 0; },
    update(dt: number) {
      if (elapsed < 0 || elapsed > 1.36) return;
      elapsed += dt;
      if (elapsed >= .78 && !sounded) {
        sounded = true;
        play(position);
      }
      figure.visible = loaded && elapsed >= .78 && elapsed < 1.18;
      if (figure.visible) figure.position.z = position.z - (elapsed - .78) * .53;
    },
  };
}
