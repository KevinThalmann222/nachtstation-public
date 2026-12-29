import * as THREE from 'three';

// The first-person camera renders layer 0. Room shadow cameras also see this layer.
export const PLAYER_SHADOW_LAYER = 3;

export function createPlayerShadow(scene: THREE.Scene) {
  const body = new THREE.Group();
  scene.add(body);
  const material = new THREE.MeshBasicMaterial();
  const capsule = new THREE.CapsuleGeometry(1, 2, 6, 12);
  const ball = new THREE.SphereGeometry(1, 14, 10);
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const near = new THREE.Vector3();
  const far = new THREE.Vector3();

  function part(geometry: THREE.BufferGeometry) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.layers.set(PLAYER_SHADOW_LAYER);
    mesh.castShadow = true;
    body.add(mesh);
    return mesh;
  }

  const head = part(ball);
  const shoulders = part(ball);
  const hips = part(ball);
  const legs = Array.from({ length: 4 }, () => part(capsule));
  const arms = Array.from({ length: 4 }, () => part(capsule));
  const boots = [part(ball), part(ball)];

  function limb(mesh: THREE.Mesh, radius: number, x: number, ay: number, az: number,
    bx: number, by: number, bz: number) {
    near.set(x, ay, az);
    far.set(bx, by, bz);
    axis.subVectors(far, near);
    mesh.position.copy(near).addScaledVector(axis, .5);
    mesh.scale.set(radius, (axis.length() + radius * 2) / 4, radius);
    mesh.quaternion.setFromUnitVectors(up, axis.normalize());
  }

  function pose(position: { x: number; y: number; z: number }, eyeY: number, yaw: number,
    stride: number, gait: number) {
    body.position.set(position.x, position.y - .83, position.z);
    body.rotation.y = yaw;
    const height = THREE.MathUtils.clamp(eyeY - body.position.y + .115, 1.3, 1.77);
    const hip = height * .54;
    const shoulder = height - .28;
    head.position.set(0, height - .135, -.035);
    head.scale.set(.108, .141, .116);
    shoulders.position.set(0, (shoulder + hip) * .5, .012);
    shoulders.scale.set(.209, (shoulder - hip) * .59, .119);
    hips.position.set(0, hip, .014);
    hips.scale.set(.156, .13, .119);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const phase = stride * .5 + i * Math.PI;
      const step = Math.sin(phase) * gait;
      const lift = Math.max(0, Math.cos(phase)) * gait * .135;
      const kneeY = hip * .55 + lift * .55;
      const kneeZ = -.045 + step * .14;
      const footZ = step * .255;
      limb(legs[i * 2], .094, side * .086, hip, .019, side * .102, kneeY, kneeZ);
      limb(legs[i * 2 + 1], .068, side * .102, kneeY, kneeZ, side * .109, .112 + lift, footZ);
      boots[i].position.set(side * .109, .056 + lift, footZ - .05);
      boots[i].scale.set(.083, .077, .139);

      const elbowY = shoulder - .28;
      const elbowZ = .035 - step * .086;
      limb(arms[i * 2], .063, side * .175, shoulder, 0, side * .229, elbowY, elbowZ);
      limb(arms[i * 2 + 1], .052, side * .229, elbowY, elbowZ, side * .177,
        i === 0 ? elbowY - .21 : elbowY + .075, elbowZ - (i === 0 ? .09 : .25));
    }
  }

  return { pose };
}
