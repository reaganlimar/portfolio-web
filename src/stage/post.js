// Post-processing: soft bloom, then a PS2-style grade (desaturated, contrasty, palette-tinted,
// with a touch of 15-bit colour dithering). The site's own CRT overlay sits on top of all this.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tint: { value: new THREE.Color(1, 1, 1) },
    tintAmt: { value: 0.1 },
    saturation: { value: 0.86 },
    contrast: { value: 1.12 },
    vignette: { value: 0.55 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 tint; uniform float tintAmt; uniform float saturation; uniform float contrast; uniform float vignette;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      c = max(vec3(0.0), (c - 0.16) * contrast + 0.16);
      c = mix(c, c * tint * 1.8, tintAmt);
      vec2 d = vUv - 0.5;
      c *= 1.0 - dot(d, d) * vignette;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

// Runs after the sRGB output pass: ordered dither down to 5 bits per channel, mixed in lightly.
const DitherShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.55 } },
  vertexShader: GradeShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    float bayer(vec2 p) {
      vec2 q = mod(floor(p), 4.0);
      int i = int(q.x + q.y * 4.0);
      int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
      return float(m[i]) / 16.0 - 0.5;
    }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 q = floor(c * 31.0 + 0.5 + bayer(gl_FragCoord.xy) * 0.9) / 31.0;
      gl_FragColor = vec4(mix(c, q, amount), 1.0);
    }`,
};

export function createPost(renderer, scene, camera, tier) {
  if (!tier.bloom) {
    return {
      render: () => renderer.render(scene, camera),
      setSize() {},
      apply() {},
      dispose() {},
    };
  }
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: tier.aa ? 4 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.45, 0.82);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const dither = new ShaderPass(DitherShader);
  composer.addPass(dither);

  return {
    render: () => composer.render(),
    setSize(w, h) {
      composer.setPixelRatio(1);
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
    },
    apply(p, boost) {
      grade.uniforms.tint.value.copy(p.grade);
      grade.uniforms.tintAmt.value = Math.min(0.35, p.gradeAmt * 1.4);
      bloom.strength = THREE.MathUtils.lerp(0.36, 0.8, p.night) + boost * 0.6;
      bloom.threshold = THREE.MathUtils.lerp(0.93, 0.62, p.night);
    },
    dispose() {
      composer.dispose();
      target.dispose();
    },
  };
}
