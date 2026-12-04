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
} from 'three';

import { CameraRig } from './camera-rig';
import { attachCameraControls } from './controls';
import { BOCAGE_DAY } from './palette';
import { createPlaceholderHamlet } from './placeholders';

/** Side of the square ground, in metres. */
const GROUND_SIZE = 480;
/** Sun direction: from the north-west, so shadows fall towards the bottom-right. */
const SUN_OFFSET = new Vector3(-160, 300, -120);
const SHADOW_HALF_EXTENT = 180;

export interface GroundScene {
  /** Requests a redraw on the next animation frame. */
  invalidate: () => void;
  dispose: () => void;
}

/**
 * M0 scene: an empty ground lit by a hemisphere light and a soft-shadowed sun,
 * seen through the tilted orthographic camera. Renders only when something changed.
 */
export function createGroundScene(canvas: HTMLCanvasElement): GroundScene {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color(BOCAGE_DAY.ground);

  const rig = new CameraRig(GROUND_SIZE / 2);

  const groundGeo = new PlaneGeometry(GROUND_SIZE, GROUND_SIZE).rotateX(-Math.PI / 2);
  const groundMat = new MeshLambertMaterial({ color: BOCAGE_DAY.ground });
  const ground = new Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  const hemi = new HemisphereLight(BOCAGE_DAY.sky, BOCAGE_DAY.skyGround, 2);
  scene.add(hemi);

  const sun = new DirectionalLight(BOCAGE_DAY.sun, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, {
    left: -SHADOW_HALF_EXTENT,
    right: SHADOW_HALF_EXTENT,
    top: SHADOW_HALF_EXTENT,
    bottom: -SHADOW_HALF_EXTENT,
    near: 1,
    far: 1000,
  });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);

  const hamlet = createPlaceholderHamlet();
  scene.add(hamlet.group);

  let needsRender = true;
  const invalidate = () => {
    needsRender = true;
  };

  /** Keeps the shadow frustum centred on what the camera looks at. */
  const followTarget = () => {
    sun.target.position.copy(rig.target);
    sun.position.copy(rig.target).add(SUN_OFFSET);
    sun.target.updateMatrixWorld();
  };

  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    rig.setViewport(width, height);
    invalidate();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  const detachControls = attachCameraControls(canvas, rig, invalidate);

  renderer.setAnimationLoop(() => {
    if (!needsRender) return;
    needsRender = false;
    followTarget();
    renderer.render(scene, rig.camera);
  });

  return {
    invalidate,
    dispose: () => {
      renderer.setAnimationLoop(null);
      detachControls();
      resizeObserver.disconnect();
      hamlet.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      sun.dispose();
      hemi.dispose();
      renderer.dispose();
    },
  };
}
