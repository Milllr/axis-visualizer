import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { PanelScene } from './scene';

export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

// each panel cell has a controls column on the left, the 3d view fills the rest
export const SIDEBAR_WIDTH = 224;

export function gridShape(panelCount: number): { cols: number; rows: number } {
  const cols = panelCount <= 1 ? 1 : 2;
  return { cols, rows: Math.max(1, Math.ceil(panelCount / cols)) };
}

// computes viewport rectangles for N panels in a grid layout, css pixels: the part of
// each cell beside its controls column, where the skier is framed and the pointer orbits
export function computeViewports(
  panelCount: number,
  canvasWidth: number,
  canvasHeight: number,
  sidebar = SIDEBAR_WIDTH,
): ViewportRect[] {
  if (panelCount <= 0) return [];

  const { cols, rows } = gridShape(panelCount);
  const cellW = Math.floor(canvasWidth / cols);
  const cellH = Math.floor(canvasHeight / rows);

  const rects: ViewportRect[] = [];
  for (let i = 0; i < panelCount; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    // webgl viewport origin is bottom-left, DOM is top-left
    rects.push({
      x: col * cellW + sidebar,
      y: canvasHeight - (row + 1) * cellH,
      width: Math.max(1, cellW - sidebar),
      height: cellH,
    });
  }
  return rects;
}

/*
 * Each panel renders through its own composer: the scene in linear HDR, a soft
 * bloom on what the sun makes brightest (snow facing it, the sky round it), then
 * neutral tone mapping, which keeps the colours' hue as they brighten. The picture also runs on under the controls column, which is
 * frosted glass: the frame beside the column is exactly the view it always was
 * (a view offset extends it to the left), so nothing in it moves.
 */
interface Post { composer: EffectComposer; bloom: UnrealBloomPass; w: number; h: number; pr: number }
const posts = new WeakMap<PanelScene, Post>();

function postFor(renderer: THREE.WebGLRenderer, panel: PanelScene, w: number, h: number): Post {
  let p = posts.get(panel);
  const pr = renderer.getPixelRatio();
  if (!p) {
    // the composer draws into its own targets, so the canvas's antialiasing never reaches the
    // picture: multisample the scene's target instead (4x, WebGL2), on screens below 2x density
    // (at 2x and above the pixels are fine enough already, and the samples cost more than they give)
    const samples = pr >= 2 ? 0 : 4;
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples }));
    composer.addPass(new RenderPass(panel.scene, panel.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.3, 0.25, 2.0);
    // a soft knee instead of the pass's near hard cut, so a glow grows and fades with what makes it
    (bloom.highPassUniforms as Record<string, { value: number }>).smoothWidth.value = 0.8;
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    p = { composer, bloom, w: 0, h: 0, pr: 0 };
    posts.set(panel, p);
  }
  if (p.w !== w || p.h !== h || p.pr !== pr) {
    p.composer.setPixelRatio(pr);
    p.composer.setSize(w, h);
    // the glow is a wide blur, so it is worked out at half the size the pass would pick (a
    // quarter of the frame's pixels across its first level): it looks the same and costs far less
    p.bloom.setSize(Math.round(w * pr / 2), Math.round(h * pr / 2));
    p.w = w; p.h = h; p.pr = pr;
  }
  return p;
}

export function renderPanels(
  renderer: THREE.WebGLRenderer,
  panels: PanelScene[],
  viewports: ViewportRect[],
  sidebar = SIDEBAR_WIDTH,
): void {
  renderer.setScissorTest(true);
  renderer.setClearColor(0xdfeaf5);
  renderer.clear();

  for (let i = 0; i < panels.length; i++) {
    const vp = viewports[i];
    if (!vp) continue;
    const panel = panels[i];
    const { camera, controls } = panel;
    panel.env.prepare(renderer);

    // the framing is the visible part beside the column; the render reaches under it too
    camera.aspect = vp.width / vp.height;
    camera.setViewOffset(vp.width, vp.height, -sidebar, 0, vp.width + sidebar, vp.height);
    camera.updateProjectionMatrix();
    controls.update();

    const rx = vp.x - sidebar, rw = vp.width + sidebar;
    renderer.setViewport(rx, vp.y, rw, vp.height);
    renderer.setScissor(rx, vp.y, rw, vp.height);
    const post = postFor(renderer, panel, rw, vp.height);
    const tune = (window as unknown as { __look?: { strength?: number; radius?: number; threshold?: number; exposure?: number; bloom?: boolean } }).__look;
    if (tune) {
      if (tune.strength != null) post.bloom.strength = tune.strength;
      if (tune.radius != null) post.bloom.radius = tune.radius;
      if (tune.threshold != null) post.bloom.threshold = tune.threshold;
      if (tune.exposure != null) renderer.toneMappingExposure = tune.exposure;
      if (tune.bloom != null) post.bloom.enabled = tune.bloom;
    }
    post.composer.render();
  }

  renderer.setScissorTest(false);
}
