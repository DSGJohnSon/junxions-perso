import { MathUtils, OrthographicCamera, Plane, Ray, Vector3 } from 'three';

/** Default tilt from straight top-down, in degrees (ADR 0001). */
export const DEFAULT_TILT_DEG = 15;
export const MIN_TILT_DEG = 0;
export const MAX_TILT_DEG = 25;

/** World height (metres) visible at zoom 1. */
const VIEW_HEIGHT = 160;
const CAMERA_DISTANCE = 1000;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;

/**
 * Orthographic camera looking at a target point on the ground (y = 0), tilted
 * towards the north (-Z) by `tilt` degrees. Owns no DOM state.
 */
export class CameraRig {
  readonly camera: OrthographicCamera;
  /** Point of the ground at the centre of the screen. */
  readonly target = new Vector3();
  private tiltRad = MathUtils.degToRad(DEFAULT_TILT_DEG);
  private aspect = 1;
  private viewportHeightPx = 1;
  private readonly halfExtent: number;

  private readonly groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  private readonly ray = new Ray();
  private readonly tmpOrigin = new Vector3();
  private readonly tmpDir = new Vector3();
  private readonly tmpBefore = new Vector3();
  private readonly tmpAfter = new Vector3();

  /** @param halfExtent half size of the playable ground; the target stays inside it. */
  constructor(halfExtent: number) {
    this.halfExtent = halfExtent;
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 1, CAMERA_DISTANCE * 3);
    this.update();
  }

  get tiltDeg(): number {
    return MathUtils.radToDeg(this.tiltRad);
  }

  setTilt(deg: number): void {
    this.tiltRad = MathUtils.degToRad(MathUtils.clamp(deg, MIN_TILT_DEG, MAX_TILT_DEG));
    this.update();
  }

  setViewport(widthPx: number, heightPx: number): void {
    this.aspect = widthPx / Math.max(1, heightPx);
    this.viewportHeightPx = Math.max(1, heightPx);
    const halfH = VIEW_HEIGHT / 2;
    const halfW = halfH * this.aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  /** Moves the view by a screen-space drag (pixels), so the ground follows the pointer. */
  panByPixels(dxPx: number, dyPx: number): void {
    const pxPerMetre = (this.viewportHeightPx * this.camera.zoom) / VIEW_HEIGHT;
    this.target.x -= dxPx / pxPerMetre;
    this.target.z -= dyPx / (pxPerMetre * Math.cos(this.tiltRad));
    this.update();
  }

  /**
   * Multiplies the zoom by `factor`, keeping the ground point under the given
   * normalised device coordinates fixed on screen.
   */
  zoomAt(factor: number, ndcX: number, ndcY: number): void {
    const hadBefore = this.groundPointAt(ndcX, ndcY, this.tmpBefore);
    this.camera.zoom = MathUtils.clamp(this.camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.camera.updateProjectionMatrix();
    if (hadBefore && this.groundPointAt(ndcX, ndcY, this.tmpAfter)) {
      this.target.add(this.tmpBefore).sub(this.tmpAfter);
    }
    this.update();
  }

  /** Intersection of the view ray through (ndcX, ndcY) with the ground plane. */
  groundPointAt(ndcX: number, ndcY: number, out: Vector3): boolean {
    this.camera.updateMatrixWorld();
    this.tmpOrigin.set(ndcX, ndcY, -1).unproject(this.camera);
    this.tmpDir.set(0, 0, -1).transformDirection(this.camera.matrixWorld);
    this.ray.set(this.tmpOrigin, this.tmpDir);
    return this.ray.intersectPlane(this.groundPlane, out) !== null;
  }

  /** Recomputes the camera pose from target and tilt. */
  update(): void {
    const e = this.halfExtent;
    this.target.set(
      MathUtils.clamp(this.target.x, -e, e),
      0,
      MathUtils.clamp(this.target.z, -e, e),
    );
    const s = Math.sin(this.tiltRad);
    const c = Math.cos(this.tiltRad);
    this.camera.position.set(
      this.target.x,
      c * CAMERA_DISTANCE,
      this.target.z + s * CAMERA_DISTANCE,
    );
    // Screen "up" points north (-Z), tilted with the camera; never parallel to the view axis.
    this.camera.up.set(0, s, -c);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}
