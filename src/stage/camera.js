// Cinematic camera: a world-space establishing glide that hands over to shots framed around the car.
// Everything is driven by a few tweened numbers (GSAP), so any shot can blend into any other.
import * as THREE from 'three';
import { gsap } from 'gsap';

const DEG = Math.PI / 180;
const REF_ASPECT = 16 / 9;
const TAU = Math.PI * 2;

const nearestAngle = (from, to) => from + ((((to - from) % 360) + 540) % 360) - 180;

export function createCameraRig({ camera, cfg, reduced }) {
  const { shots, establish } = cfg;
  const world = { u: 0, track: 0 };
  const orbit = { ...shots.hero };
  const blend = { w: 1 };
  const drift = { amt: reduced ? 0 : 1 };
  const punch = { fov: 0 };
  let timeline = null;

  const v = {
    fromPos: new THREE.Vector3(...establish.from.pos),
    toPos: new THREE.Vector3(...establish.to.pos),
    fromLook: new THREE.Vector3(...establish.from.look),
    toLook: new THREE.Vector3(...establish.to.look),
    worldPos: new THREE.Vector3(),
    worldLook: new THREE.Vector3(),
    orbitPos: new THREE.Vector3(),
    orbitLook: new THREE.Vector3(),
    carLook: new THREE.Vector3(),
    forward: new THREE.Vector3(),
    left: new THREE.Vector3(),
  };

  // Shift the image without turning the camera, so the car can sit off-centre next to the UI.
  let shiftX = 0;
  let shiftY = 0;
  const baseUpdate = camera.updateProjectionMatrix.bind(camera);
  camera.updateProjectionMatrix = () => {
    baseUpdate();
    camera.projectionMatrix.elements[8] = -shiftX;
    camera.projectionMatrix.elements[9] = -shiftY;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };

  function orbitPose(car, o, out, look) {
    const heading = car.heading;
    v.forward.set(Math.sin(heading), 0, Math.cos(heading));
    v.left.set(Math.cos(heading), 0, -Math.sin(heading));
    const a = o.az * DEG;
    out.copy(car.position).addScaledVector(v.forward, Math.cos(a) * o.dist).addScaledVector(v.left, Math.sin(a) * o.dist);
    out.y = car.position.y + o.height;
    look.copy(car.position);
    look.y += o.look;
  }

  return {
    // Yaw the hero shot looks along (used to place the sun behind the car).
    heroYaw(car) {
      const p = new THREE.Vector3();
      const l = new THREE.Vector3();
      orbitPose(car, shots.hero, p, l);
      return Math.atan2(l.x - p.x, l.z - p.z);
    },

    // Phases 1-5. `car.arrive` is when the car reaches its mark (seconds from now).
    playIntro(arrive) {
      timeline?.kill();
      const reveal = shots.reveal;
      const hero = shots.hero;
      Object.assign(world, { u: 0, track: 0 });
      Object.assign(orbit, { ...reveal, dist: reveal.dist + 10, height: reveal.height + 3.5 });
      blend.w = 0;
      drift.amt = 0;
      const E = establish.duration;
      const swoop = Math.max(2.8, arrive - E + 0.9);
      const orbitStart = E - 0.6 + swoop;
      const tl = gsap.timeline();
      // 1. Establishing glide up the boulevard; the aim slowly finds the incoming car.
      tl.to(world, { u: 1, duration: E + 1.2, ease: 'sine.inOut' }, 0);
      tl.to(world, { track: 0.85, duration: E * 0.9, ease: 'sine.inOut' }, E * 0.3);
      // 2. Swoop down to a low front-quarter angle as the car brakes onto its mark.
      tl.to(blend, { w: 1, duration: swoop, ease: 'power2.inOut' }, E - 0.6);
      tl.to(orbit, { dist: reveal.dist, height: reveal.height, duration: swoop, ease: 'power2.inOut' }, E - 0.6);
      // 3 + 4. One continuous orbit: front, side, rear, then round to the hero angle.
      const end = reveal.az + ((((hero.az - reveal.az) % 360) + 360) % 360);
      tl.to(orbit, { az: end, duration: 10, ease: 'sine.inOut' }, orbitStart);
      tl.to(
        orbit,
        {
          keyframes: [
            { dist: shots.side.dist, height: shots.side.height, look: shots.side.look, fov: shots.side.fov, duration: 3.1, ease: 'sine.inOut' },
            { dist: shots.rear.dist, height: shots.rear.height, look: shots.rear.look, fov: shots.rear.fov, duration: 3.2, ease: 'sine.inOut' },
            { dist: hero.dist, height: hero.height, look: hero.look, fov: hero.fov, duration: 3.7, ease: 'sine.inOut' },
          ],
        },
        orbitStart,
      );
      // The car sits off-centre (beside the title UI) as soon as the camera reaches it: the shift
      // fades in with the blend from the establishing shot, so no separate tween is needed.
      // 5. Hand over to the slow idle drift.
      tl.to(drift, { amt: 1, duration: 5, ease: 'sine.inOut' }, orbitStart + 8.5);
      timeline = tl;
      return tl;
    },

    // Smoothly move to a named shot from wherever the camera is now.
    goTo(name, duration = 2) {
      const s = shots[name];
      if (!s) return;
      if (timeline) {
        timeline.kill();
        timeline = null;
      }
      const d = reduced ? 0 : duration;
      gsap.to(orbit, { ...s, az: nearestAngle(orbit.az, s.az), duration: d, ease: 'power2.inOut', overwrite: true });
      gsap.to(blend, { w: 1, duration: d, ease: 'power2.inOut', overwrite: true });
      if (!reduced) gsap.to(drift, { amt: 1, duration: d + 1.5, ease: 'sine.inOut', overwrite: true });
    },

    punch(amount = 1) {
      if (reduced) return;
      gsap.fromTo(punch, { fov: -6 * amount }, { fov: 0, duration: 1.1, ease: 'power3.out', overwrite: true });
    },

    get introRunning() {
      return !!timeline && timeline.isActive();
    },

    update(t, car) {
      // World pose along the establishing path, aim drifting towards the car.
      v.worldPos.lerpVectors(v.fromPos, v.toPos, world.u);
      v.worldLook.lerpVectors(v.fromLook, v.toLook, world.u);
      v.carLook.copy(car.position);
      v.carLook.y += 0.9;
      v.worldLook.lerp(v.carLook, world.track);

      // Narrow screens: widen the lens and back off so the car still fits.
      const k = THREE.MathUtils.clamp(REF_ASPECT / camera.aspect, 1, 2.8);
      const d = drift.amt;
      const o = {
        az: orbit.az + d * (5.5 * Math.sin((t * TAU) / 27) + 2.2 * Math.sin((t * TAU) / 41 + 1.3)),
        dist: (orbit.dist + d * 0.35 * Math.sin((t * TAU) / 47 + 2.1)) * (1 + (k - 1) * 0.36),
        height: orbit.height + d * 0.14 * Math.sin((t * TAU) / 33 + 0.7),
        look: orbit.look + d * 0.05 * Math.sin((t * TAU) / 29),
      };
      orbitPose(car, o, v.orbitPos, v.orbitLook);

      const w = blend.w;
      camera.position.lerpVectors(v.worldPos, v.orbitPos, w);
      const look = v.worldLook.lerp(v.orbitLook, w);
      camera.position.y = Math.max(camera.position.y, car.position.y + 0.3);
      camera.lookAt(look);
      camera.rotateZ(d * 0.012 * Math.sin((t * TAU) / 35 + 0.5));

      const fovBase = THREE.MathUtils.lerp(establish.fov || 50, orbit.fov, w) + d * 0.8 * Math.sin((t * TAU) / 38 + 0.4);
      camera.fov = Math.min(68, fovBase * (1 + (k - 1) * 0.42) + punch.fov);
      const landscape = camera.aspect >= 1.15;
      shiftX = landscape ? orbit.frame * w * 0.4 : 0;
      shiftY = landscape ? -orbit.frame * w * 0.12 : -0.3 * w;
      camera.updateProjectionMatrix();
    },

    dispose() {
      timeline?.kill();
      gsap.killTweensOf([world, orbit, blend, drift, punch]);
    },
  };
}
