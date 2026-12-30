import * as THREE from "three";

const STRIDE = 10; // position, quaternion, scale
const MAX_FRAMES = 150;
const MIN_STEP = 1 / 62;

export interface ReplayExtras {
  ballVisible: boolean;
  net: number;
}

/** Records the poses of moving objects during a shot and plays them back at any speed. */
export function createShotReplay() {
  let nodes: THREE.Object3D[] = [];
  let data = new Float32Array(0);
  const times = new Float32Array(MAX_FRAMES);
  const extras: ReplayExtras[] = [];
  let frames = 0;
  const from = new THREE.Quaternion();
  const to = new THREE.Quaternion();
  return {
    /** Start a new recording. Meshes inherit their motion from joints and groups, so only those are stored. */
    begin(roots: THREE.Object3D[]) {
      nodes = [];
      for (const root of roots)
        root.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) nodes.push(object);
        });
      const size = nodes.length * STRIDE * MAX_FRAMES;
      if (data.length < size) data = new Float32Array(size);
      frames = 0;
    },
    record(time: number, extra: ReplayExtras) {
      if (frames === MAX_FRAMES || (frames > 0 && time - times[frames - 1] < MIN_STEP)) return;
      times[frames] = time;
      extras[frames] = extra;
      let offset = frames * nodes.length * STRIDE;
      for (const node of nodes) {
        node.position.toArray(data, offset);
        node.quaternion.toArray(data, offset + 3);
        node.scale.toArray(data, offset + 7);
        offset += STRIDE;
      }
      frames++;
    },
    clear() {
      frames = 0;
      nodes = [];
    },
    get start() {
      return frames ? times[0] : 0;
    },
    get end() {
      return frames ? times[frames - 1] : 0;
    },
    /** Pose every recorded object as it was at `time`, blending between recorded frames. */
    apply(time: number): ReplayExtras | undefined {
      if (!frames) return undefined;
      let next = 0;
      while (next < frames - 1 && times[next] < time) next++;
      const previous = Math.max(0, next - 1);
      const span = times[next] - times[previous];
      const mix = span > 0 ? THREE.MathUtils.clamp((time - times[previous]) / span, 0, 1) : 1;
      let a = previous * nodes.length * STRIDE;
      let b = next * nodes.length * STRIDE;
      const blend = (offset: number) => data[a + offset] + (data[b + offset] - data[a + offset]) * mix;
      for (const node of nodes) {
        node.position.set(blend(0), blend(1), blend(2));
        node.quaternion.copy(from.fromArray(data, a + 3).slerp(to.fromArray(data, b + 3), mix));
        node.scale.set(blend(7), blend(8), blend(9));
        a += STRIDE;
        b += STRIDE;
      }
      return {
        ballVisible: extras[next].ballVisible,
        net: extras[previous].net + (extras[next].net - extras[previous].net) * mix,
      };
    },
  };
}
