// Post-processing: Burnout-style frame-blend motion blur, a light bloom, then a PS2-era grade
// (contrasty, slightly warm, with a touch of 15-bit colour dithering). The site's CRT overlay
// sits on top of all this.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Blends each new frame with the previous output: the smeared look of the PS2 Burnout games.
class FrameBlendPass extends Pass {
  constructor() {
    super();
    this.uniforms = { tNew: { value: null }, tOld: { value: null }, amount: { value: 0 } };
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader: /* glsl */ `
          uniform sampler2D tNew; uniform sampler2D tOld; uniform float amount; varying vec2 vUv;
          void main() { gl_FragColor = mix(texture2D(tNew, vUv), texture2D(tOld, vUv), amount); }`,
      }),
    );
    this.copy = new FullScreenQuad(new THREE.MeshBasicMaterial({ toneMapped: false }));
    this.history = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.reset = true;
  }
  setSize(w, h) {
    this.history.setSize(w, h);
    this.reset = true;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tNew.value = readBuffer.texture;
    this.uniforms.tOld.value = this.history.texture;
    this.uniforms.amount.value = this.reset ? 0 : this.amount;
    this.reset = false;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    // Keep this output for the next frame.
    this.copy.material.map = this.renderToScreen ? readBuffer.texture : writeBuffer.texture;
    renderer.setRenderTarget(this.history);
    this.copy.render(renderer);
  }
  dispose() {
    this.quad.dispose();
    this.copy.dispose();
    this.history.dispose();
  }
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    tint: { value: new THREE.Color(1, 1, 1) },
    tintAmt: { value: 0 },
    saturation: { value: 1.08 },
    contrast: { value: 0.98 },
    vignette: { value: 0.45 },
    flash: { value: 0 },
  },
  vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 tint; uniform float tintAmt; uniform float saturation; uniform float contrast; uniform float vignette; uniform float flash;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      c = max(vec3(0.0), (c - 0.18) * contrast + 0.18);
      c = mix(c, c * tint * 1.8, tintAmt);
      vec2 d = vUv - 0.5;
      c *= 1.0 - dot(d, d) * vignette;
      c = mix(c, vec3(1.0), flash);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

// Runs after the sRGB output pass, in display space: lifts the blacks the way the PS2's TV output
// did (its darkest shadows sit well above black), then ordered dither down to 5 bits per channel.
const DitherShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.5 }, lift: { value: 0.015 } },
  vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float amount; uniform float lift; varying vec2 vUv;
    float bayer(vec2 p) {
      vec2 q = mod(floor(p), 4.0);
      int i = int(q.x + q.y * 4.0);
      int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
      return float(m[i]) / 16.0 - 0.5;
    }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = c * (1.0 - lift) + lift;
      vec3 q = floor(c * 31.0 + 0.5 + bayer(gl_FragCoord.xy) * 0.9) / 31.0;
      gl_FragColor = vec4(mix(c, q, amount), 1.0);
    }`,
};

export function createPost(renderer, scene, camera, tier) {
  const state = { blur: 0, flash: 0 };
  if (!tier.bloom) {
    return {
      state,
      render: () => renderer.render(scene, camera),
      setSize() {},
      apply() {},
      cut() {},
      dispose() {},
    };
  }
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: tier.aa ? 4 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const blend = new FrameBlendPass();
  composer.addPass(blend);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.4, 0.9);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const dither = new ShaderPass(DitherShader);
  composer.addPass(dither);

  return {
    state,
    render() {
      blend.amount = THREE.MathUtils.clamp(state.blur, 0, 0.88);
      grade.uniforms.flash.value = THREE.MathUtils.clamp(state.flash, 0, 1);
      composer.render();
    },
    setSize(w, h) {
      composer.setPixelRatio(1);
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
    },
    // look: per-scene grade { saturation, contrast, tint: '#hex', tintAmt, bloom, lift }
    apply(look = {}) {
      grade.uniforms.saturation.value = look.saturation ?? 1.08;
      grade.uniforms.contrast.value = look.contrast ?? 0.98;
      dither.uniforms.lift.value = look.lift ?? 0.015;
      grade.uniforms.tint.value.set(look.tint ?? '#ffffff');
      grade.uniforms.tintAmt.value = look.tintAmt ?? 0;
      bloom.strength = look.bloom ?? 0.32;
    },
    // A hard cut: drop the blur history so the previous shot doesn't ghost into the new one.
    cut() {
      blend.reset = true;
    },
    dispose() {
      blend.dispose();
      composer.dispose();
      target.dispose();
    },
  };
}
