/** Numeric camera motion, independent of Three.js and the render clock. */
export type Vec3 = [number, number, number];
export interface CameraPose { position: Vec3; target: Vec3; fov: number }
/** Upright animated bounds; radius must include the horizontal hand envelope. */
export interface PersonBounds { center: Vec3; height: number; radius: number }
/** Angle is radians: zero looks from +Z, positive moves toward +X. */
export interface OrbitPose { target: Vec3; radius: number; elevation: number; angle: number; fov: number }

const copy3 = (v: Vec3): Vec3 => [...v];
const copyPose = (p: CameraPose): CameraPose => ({ position: copy3(p.position), target: copy3(p.target), fov: p.fov });
const copyOrbit = (p: OrbitPose): OrbitPose => ({ ...p, target: copy3(p.target) });
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** Quintic ease has zero speed and acceleration at each endpoint. */
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const easeDerivative = (t: number) => 30 * t * t * (t - 1) * (t - 1);
// Initial-velocity Hermite basis, with zero final velocity/acceleration.
const momentum = (t: number) => t - 6 * t ** 3 + 8 * t ** 4 - 3 * t ** 5;
const momentumDerivative = (t: number) => 1 - 18 * t ** 2 + 32 * t ** 3 - 15 * t ** 4;
const zeroVelocity = (): OrbitPose => ({ target: [0, 0, 0], radius: 0, elevation: 0, angle: 0, fov: 0 });
export const shortestAngle = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function poseFromOrbit(p: OrbitPose): CameraPose {
  return { position: [p.target[0] + Math.sin(p.angle) * p.radius, p.target[1] + p.elevation, p.target[2] + Math.cos(p.angle) * p.radius], target: copy3(p.target), fov: p.fov };
}

/**
 * Fit a conservative enclosing sphere, so the complete cylinder of body/hands
 * fits at every azimuth. Padding reserves 15% of each viewport half-extent by
 * default, including room for the feet above the controls. Bounds are world units.
 */
export function framePerson(bounds: PersonBounds, options: { aspect?: number; fov?: number; padding?: number; angle?: number } = {}): OrbitPose {
  const { aspect = 16 / 9, fov = 32, padding = 0.15, angle = 0 } = options;
  if (![...bounds.center, bounds.height, bounds.radius, aspect, fov, padding, angle].every(Number.isFinite)
    || bounds.height <= 0 || bounds.radius < 0 || aspect <= 0 || fov <= 0 || fov >= 180 || padding < 0 || padding >= 1) throw new RangeError('Invalid person camera bounds or framing options');
  const vertical = Math.tan(fov * Math.PI / 360);
  const usableHalfAngle = Math.atan(Math.min(vertical, vertical * aspect) * (1 - padding));
  const enclosingRadius = Math.hypot(bounds.height / 2, bounds.radius);
  // This horizontal distance alone fits the sphere; the small elevation only
  // increases the actual eye-to-center distance and cannot compromise framing.
  return { target: copy3(bounds.center), radius: enclosingRadius / Math.sin(usableHalfAngle), elevation: 0.2, angle, fov };
}

/** Opaque torso approximation; hand envelopes are intentionally excluded. */
export interface PersonOrbitBlocker { center: Vec3 }
export type OrbitAngleResolver = (goal: OrbitPose, direction: -1 | 1) => number;

/**
 * Find a clear endpoint bearing in the requested orbit direction. Torso
 * cylinders approximate occlusion of the selected person's central silhouette;
 * the renderer still owns final visual judgement of arms, clothes and motion.
 * Returned angles retain full turns rather than normalizing to [-pi, pi].
 */
export function findClearPersonOrbitAngle(goal: OrbitPose, others: readonly PersonOrbitBlocker[], direction: -1 | 1): number {
  if (![...goal.target, goal.radius, goal.elevation, goal.angle, goal.fov].every(Number.isFinite)
    || goal.radius <= 0 || (direction !== -1 && direction !== 1)
    || others.some(other => !other.center.every(Number.isFinite))) throw new RangeError('Clear person orbit requires finite poses, blockers and a direction.');
  const clear = (angle: number): boolean => {
    const cameraX = goal.target[0] + Math.sin(angle) * goal.radius;
    const cameraZ = goal.target[2] + Math.cos(angle) * goal.radius;
    const dx = goal.target[0] - cameraX, dz = goal.target[2] - cameraZ;
    const lengthSquared = goal.radius * goal.radius;
    for (const other of others) {
      const bx = other.center[0] - cameraX, bz = other.center[2] - cameraZ;
      // A nearby torso can intersect the eye even just behind its sightline.
      if (Math.hypot(bx, bz) <= .60) return false;
      const t = (bx * dx + bz * dz) / lengthSquared;
      if (t <= 0 || t >= 1) continue; // Behind the eye or beyond the selected torso.
      const separation = Math.abs(bx * dz - bz * dx) / goal.radius;
      if (separation <= .40 + .24 * (1 - t)) return false;
    }
    return true;
  };
  const step = Math.PI / 36;
  for (let index = 0; index < 72; index++) {
    const angle = goal.angle + direction * index * step;
    if (clear(angle)) return angle;
  }
  // No sampled opening: retain the requested endpoint, rather than inventing
  // an opposite-direction jump or claiming a guarantee beyond this model.
  return goal.angle;
}

function orbitFromPose(p: CameraPose): OrbitPose {
  const x = p.position[0] - p.target[0], z = p.position[2] - p.target[2];
  return { target: copy3(p.target), radius: Math.hypot(x, z), elevation: p.position[1] - p.target[1], angle: Math.atan2(x, z), fov: p.fov };
}
type Transition = { start: number; duration: number } & (
  { kind: 'cartesian'; from: CameraPose; to: CameraPose } |
  { kind: 'orbit'; from: OrbitPose; to: OrbitPose; velocity: OrbitPose }
);
type OrbitTransition = Extract<Transition, { kind: 'orbit' }>;
function orbitState(move: OrbitTransition, progress: number, derivative = false): OrbitPose {
  const scalar = (from: number, to: number, velocity: number) => derivative
    ? (to - from) * easeDerivative(progress) / move.duration + velocity * momentumDerivative(progress)
    : mix(from, to, ease(progress)) + velocity * move.duration * momentum(progress);
  return {
    target: move.from.target.map((v, i) => scalar(v, move.to.target[i], move.velocity.target[i])) as Vec3,
    radius: scalar(move.from.radius, move.to.radius, move.velocity.radius),
    elevation: scalar(move.from.elevation, move.to.elevation, move.velocity.elevation),
    angle: scalar(move.from.angle, move.to.angle, move.velocity.angle),
    fov: scalar(move.from.fov, move.to.fov, move.velocity.fov),
  };
}

/**
 * Use the same monotonic millisecond clock for commands and sample(). Commands
 * start at the currently displayed pose, including while another move is active.
 * Orbit paths interpolate azimuth, never a chord through the selected body.
 * Active orbit retargeting preserves position and analytic velocity, then
 * decelerates to rest at the destination using quintic Hermite interpolation.
 */
export class CameraRig {
  private pose: CameraPose;
  private transition: Transition | null = null;
  private orbitGoal: OrbitPose | null = null;

  constructor(initialPose: CameraPose) { this.pose = copyPose(initialPose); }
  get isMoving(): boolean { return this.transition !== null; }

  sample(now: number): CameraPose {
    const move = this.transition;
    if (move) {
      const progress = Math.max(0, Math.min(1, (now - move.start) / move.duration));
      const t = ease(progress);
      if (move.kind === 'cartesian') this.pose = { position: mix3(move.from.position, move.to.position, t), target: mix3(move.from.target, move.to.target, t), fov: mix(move.from.fov, move.to.fov, t) };
      else this.pose = poseFromOrbit(orbitState(move, progress));
      if (progress === 1) this.transition = null;
    }
    return copyPose(this.pose);
  }

  goTo(pose: CameraPose, now: number, duration = 700): void {
    const from = this.sample(now);
    this.orbitGoal = null;
    this.transition = { kind: 'cartesian', from, to: copyPose(pose), start: now, duration };
    if (duration <= 0) this.finish();
  }

  orbitTo(orbit: OrbitPose, now: number, duration = 650): void {
    // A repeated focus button keeps the current move. Rebuilding the same
    // endpoint with its carried velocity can launch an unnecessary overshoot.
    // After an orbit, its changed angle still allows a button to face the person.
    const goal = this.orbitGoal;
    if (this.transition?.kind === 'orbit' && goal
      && Math.abs(shortestAngle(goal.angle, orbit.angle) - goal.angle) < 1e-9
      && Math.abs(goal.radius - orbit.radius) < 1e-9
      && Math.abs(goal.elevation - orbit.elevation) < 1e-9
      && Math.abs(goal.fov - orbit.fov) < 1e-9
      && goal.target.every((value, index) => Math.abs(value - orbit.target[index]) < 1e-9)) return;
    const { from, velocity } = this.orbitStart(now);
    this.startOrbit(from, { ...copyOrbit(orbit), angle: shortestAngle(from.angle, orbit.angle) }, velocity, now, duration);
  }

  /** Repeated buttons add to the pending destination, retaining whole revolutions. */
  orbitBy(deltaRadians: number, now: number, duration = 650, resolveAngle?: OrbitAngleResolver): void {
    const { from, velocity } = this.orbitStart(now);
    const goal = this.orbitGoal ? copyOrbit(this.orbitGoal) : copyOrbit(from);
    const previousPendingAngle = goal.angle;
    goal.angle += deltaRadians;
    if (resolveAngle) {
      const direction = deltaRadians < 0 ? -1 : 1;
      const angle = resolveAngle(copyOrbit(goal), direction);
      if (!Number.isFinite(angle) || (angle - goal.angle) * direction < -1e-9) throw new RangeError('Orbit resolver must preserve the requested direction and return a finite angle.');
      goal.angle = angle;
      // Preserve the nominal orbit pace when a clear bearing requires extra
      // travel. Keep reduced-motion duration zero and bound long detours.
      if (deltaRadians !== 0) duration *= Math.min(2.5, Math.max(1, Math.abs(angle - previousPendingAngle) / Math.abs(deltaRadians)));
    }
    this.startOrbit(from, goal, velocity, now, duration);
  }

  private orbitStart(now: number): { from: OrbitPose; velocity: OrbitPose } {
    const active = this.transition;
    const displayed = this.sample(now);
    if (active?.kind === 'orbit') {
      const progress = Math.max(0, Math.min(1, (now - active.start) / active.duration));
      return { from: orbitState(active, progress), velocity: orbitState(active, progress, true) };
    }
    const from = orbitFromPose(displayed);
    if (this.orbitGoal) from.angle = shortestAngle(this.orbitGoal.angle, from.angle);
    return { from, velocity: zeroVelocity() };
  }

  private startOrbit(from: OrbitPose, to: OrbitPose, velocity: OrbitPose, now: number, duration: number): void {
    // The Hermite velocity basis is bounded by 0.2. Shorten an extreme radius
    // or lens retarget rather than clamp its path and introduce a speed jump.
    // Normal constant-radius left/right orbits never need this safeguard.
    if (velocity.radius !== 0) duration = Math.min(duration, 0.5 * Math.min(from.radius, to.radius) / (0.2 * Math.abs(velocity.radius)));
    if (velocity.fov !== 0) duration = Math.min(duration, 0.5 * Math.min(from.fov, to.fov, 180 - from.fov, 180 - to.fov) / (0.2 * Math.abs(velocity.fov)));
    this.orbitGoal = copyOrbit(to);
    this.transition = { kind: 'orbit', from, to, velocity, start: now, duration };
    if (duration <= 0) this.finish();
  }

  /** Snap to the pending endpoint for reduced motion or explicit cancellation. */
  finish(): CameraPose {
    if (this.transition) this.pose = this.transition.kind === 'orbit' ? poseFromOrbit(this.transition.to) : copyPose(this.transition.to);
    this.transition = null;
    return copyPose(this.pose);
  }
}
