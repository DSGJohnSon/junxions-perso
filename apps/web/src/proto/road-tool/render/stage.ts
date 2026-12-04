import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PCFShadowMap,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';

import { CameraRig } from '../../../render/camera-rig';
import { BOCAGE_DAY } from '../../../render/palette';
import type { Vec2 } from '../geom/v';

const SUN_OFFSET = new Vector3(-160, 300, -120);
const SHADOW_HALF_EXTENT = 200;
/** World height visible at zoom 1 (must match CameraRig). */
const VIEW_HEIGHT = 160;

/**
 * Renderer, lights, ground and tilted orthographic camera of the prototype.
 * Renders on demand; `onFrame` runs before each render (animations).
 */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly rig: CameraRig;
  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphereLight;
  private readonly groundGeo: PlaneGeometry;
  private readonly groundMat: MeshLambertMaterial;
  private readonly resizeObserver: ResizeObserver;
  private needsRender = true;
  private readonly tmp = new Vector3();
  onFrame: (() => boolean) | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    groundHalf: number,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(BOCAGE_DAY.ground);

    this.rig = new CameraRig(groundHalf);
    this.groundGeo = new PlaneGeometry(groundHalf * 2 + 400, groundHalf * 2 + 400).rotateX(
      -Math.PI / 2,
    );
    this.groundMat = new MeshLambertMaterial({ color: BOCAGE_DAY.ground });
    const ground = new Mesh(this.groundGeo, this.groundMat);
    ground.receiveShadow = true;
    ground.name = 'ground';
    this.scene.add(ground);

    this.hemi = new HemisphereLight(BOCAGE_DAY.sky, BOCAGE_DAY.skyGround, 2);
    this.sun = new DirectionalLight(BOCAGE_DAY.sun, 1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, {
      left: -SHADOW_HALF_EXTENT,
      right: SHADOW_HALF_EXTENT,
      top: SHADOW_HALF_EXTENT,
      bottom: -SHADOW_HALF_EXTENT,
      near: 1,
      far: 1000,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();

    this.renderer.setAnimationLoop(() => {
      const animating = this.onFrame ? this.onFrame() : false;
      if (!this.needsRender && !animating) return;
      this.needsRender = false;
      this.sun.target.position.copy(this.rig.target);
      this.sun.position.copy(this.rig.target).add(SUN_OFFSET);
      this.sun.target.updateMatrixWorld();
      this.renderer.render(this.scene, this.rig.camera);
    });
  }

  add(...objects: Object3D[]): void {
    this.scene.add(...objects);
  }

  invalidate(): void {
    this.needsRender = true;
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.rig.setViewport(w, h);
    this.invalidate();
  }

  /** Ground point under a client (CSS pixel) position. */
  groundAt(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    if (!this.rig.groundPointAt(ndcX, ndcY, this.tmp)) return null;
    return { x: this.tmp.x, y: this.tmp.z };
  }

  /** Metres per CSS pixel on the ground (horizontal). */
  metresPerPixel(): number {
    const h = Math.max(1, this.canvas.clientHeight);
    return VIEW_HEIGHT / (h * this.rig.camera.zoom);
  }

  /** Client position of a ground point. */
  project(p: Vec2, height = 0): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    this.tmp.set(p.x, height, p.y).project(this.rig.camera);
    return {
      x: rect.left + ((this.tmp.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - this.tmp.y) / 2) * rect.height,
    };
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.groundGeo.dispose();
    this.groundMat.dispose();
    this.sun.dispose();
    this.hemi.dispose();
    this.renderer.dispose();
  }
}
