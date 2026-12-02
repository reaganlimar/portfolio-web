import { defineConfig } from 'vite';

export default defineConfig({
  // The 3D backdrop (src/stage) is imported lazily, so Vite would otherwise only discover these
  // modules after the page loads and force a reload in dev. Pre-bundle them up front.
  optimizeDeps: {
    include: [
      'three',
      'gsap',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/libs/meshopt_decoder.module.js',
      'three/addons/postprocessing/EffectComposer.js',
      'three/addons/postprocessing/RenderPass.js',
      'three/addons/postprocessing/UnrealBloomPass.js',
      'three/addons/postprocessing/ShaderPass.js',
      'three/addons/postprocessing/OutputPass.js',
      'three/addons/postprocessing/Pass.js',
    ],
  },
  build: {
    // The lazily loaded 3D chunk (three.js + GSAP) is expected to be large; it never blocks first paint.
    chunkSizeWarningLimit: 900,
  },
});
