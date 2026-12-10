import {
  Color3,
  CreateCylinder,
  CreateSphere,
  Matrix,
  Mesh,
  type Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
} from '@/engine/babylon';
import { sound } from '@/engine/audio/soundEngine';

/**
 * The keeper of your place: a little golden paper dragon that lives in the
 * book's ribbon.
 *
 * Opening a book you've read before, it unfolds from the ribbon in a puff of
 * sparkles, hovers over the pages, gathers the ribbon up and flies off.
 * Closing a book, it swoops back in, lays the ribbon down at your page and
 * vanishes in a shimmer.
 *
 * Coordinates are the open book's: spine along z (page tops toward +z),
 * pages in x, facing +y.
 */
export class BookmarkDragon {
  private readonly root: TransformNode;
  private readonly wings: TransformNode[] = [];
  private readonly sparkles: Sparkles;
  private anim: { t: number; duration: number; step: (t: number) => void; done: () => void } | null = null;
  private time = 0;

  constructor(
    scene: Scene,
    book: TransformNode,
    private readonly ribbon: Mesh,
    private readonly pageH: number,
  ) {
    const gold = new StandardMaterial('dragon-gold', scene);
    gold.diffuseColor = Color3.FromHexString('#e8b84a');
    gold.emissiveColor = Color3.FromHexString('#b07a1a');
    gold.specularColor = new Color3(1, 0.9, 0.6);
    gold.specularPower = 32;
    const wingMat = new StandardMaterial('dragon-wing', scene);
    wingMat.diffuseColor = Color3.FromHexString('#fff1c9');
    wingMat.emissiveColor = Color3.FromHexString('#d9a640');
    wingMat.backFaceCulling = false;
    wingMat.alpha = 0.92;

    this.root = new TransformNode('bookmark-dragon', scene);
    this.root.parent = book;
    const S = 0.042;
    // Body: a slim folded-paper lozenge, nose toward +z.
    const body = CreateCylinder('dragon-body', { height: S * 2.2, diameterTop: 0, diameterBottom: S * 0.9, tessellation: 4 }, scene);
    body.rotation.x = Math.PI / 2;
    body.position.z = S * 0.3;
    const belly = CreateCylinder('dragon-belly', { height: S * 1.4, diameterTop: S * 0.9, diameterBottom: 0, tessellation: 4 }, scene);
    belly.rotation.x = Math.PI / 2;
    belly.position.z = -S * 1.5;
    const head = CreateSphere('dragon-head', { diameter: S * 0.75, segments: 8 }, scene);
    head.scaling.set(0.85, 0.8, 1.1);
    head.position.set(0, S * 0.3, S * 1.55);
    const snout = CreateCylinder('dragon-snout', { height: S * 0.7, diameterTop: S * 0.12, diameterBottom: S * 0.45, tessellation: 6 }, scene);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, S * 0.22, S * 2.05);
    const horns = [-1, 1].map((s) => {
      const h = CreateCylinder('dragon-horn', { height: S * 0.7, diameterTop: 0, diameterBottom: S * 0.13, tessellation: 4 }, scene);
      h.position.set(s * S * 0.2, S * 0.7, S * 1.3);
      h.rotation.set(-0.9, 0, s * 0.35);
      return h;
    });
    const eyeMat = new StandardMaterial('dragon-eye', scene);
    eyeMat.diffuseColor = Color3.Black();
    eyeMat.emissiveColor = Color3.FromHexString('#7a2a00');
    const eyes = [-1, 1].map((s) => {
      const e = CreateSphere('dragon-eye', { diameter: S * 0.16, segments: 4 }, scene);
      e.position.set(s * S * 0.27, S * 0.42, S * 1.75);
      e.material = eyeMat;
      e.parent = this.root;
      return e;
    });
    void eyes;
    // A curling tail in segments, ending in a spade.
    const tailParts: Mesh[] = [];
    let tp = new Vector3(0, 0, -S * 2.1);
    let dir = new Vector3(0, 0.25, -1).normalize();
    for (let i = 0; i < 5; i++) {
      const len = S * (0.85 - i * 0.08);
      const seg = CreateCylinder('dragon-tail', { height: len, diameterTop: S * (0.3 - i * 0.05), diameterBottom: S * (0.24 - i * 0.04), tessellation: 5 }, scene);
      const mid = tp.add(dir.scale(len / 2));
      seg.position.copyFrom(mid);
      seg.lookAt(mid.add(dir));
      seg.rotation.x += Math.PI / 2;
      tailParts.push(seg);
      tp = tp.add(dir.scale(len));
      dir = new Vector3(Math.sin(i * 0.9) * 0.35, dir.y + 0.18, dir.z).normalize();
    }
    const spade = CreateCylinder('dragon-spade', { height: S * 0.5, diameterTop: 0, diameterBottom: S * 0.45, tessellation: 4 }, scene);
    spade.position.copyFrom(tp.add(dir.scale(S * 0.2)));
    spade.lookAt(tp.add(dir.scale(2)));
    spade.rotation.x += Math.PI / 2;
    spade.scaling.z = 0.3;
    tailParts.push(spade);
    for (const m of [body, belly, head, snout, ...horns, ...tailParts]) {
      m.material = gold;
      m.parent = this.root;
      m.isPickable = false;
    }
    // Wings: scalloped, bat-like paper, flapping from the shoulders.
    for (const side of [-1, 1]) {
      const pivot = new TransformNode('dragon-wing-pivot', scene);
      pivot.parent = this.root;
      pivot.position.set(side * S * 0.25, S * 0.3, S * 0.5);
      const wing = new Mesh('dragon-wing', scene);
      const data = new VertexData();
      const pts: [number, number, number][] = [
        [0, 0, -1.0],
        [0, 0, 0.5],
        [3.0, 0.7, 0.3],
        [2.2, 0.3, -0.45],
        [2.9, 0.5, -1.05],
        [1.7, 0.15, -1.2],
        [2.1, 0.3, -1.75],
        [0.8, 0, -1.4],
      ];
      data.positions = pts.flatMap(([x, y, z]) => [side * x * S, y * S, z * S]);
      data.indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7];
      const normals: number[] = [];
      VertexData.ComputeNormals(data.positions, data.indices, normals);
      data.normals = normals;
      data.applyToMesh(wing);
      wing.material = wingMat;
      wing.parent = pivot;
      wing.isPickable = false;
      this.wings.push(pivot);
    }
    this.root.setEnabled(false);
    this.sparkles = new Sparkles(scene, book);
    ribbon.setPivotPoint(new Vector3(0, 0, pageH / 2 + 0.01));
  }

  get busy(): boolean {
    return this.anim !== null;
  }

  /** Show the ribbon at the page (no dragon): used when the book opens fresh. */
  setRibbon(on: boolean) {
    this.ribbon.setEnabled(on);
    this.ribbon.scaling.z = 1;
  }

  /** A soft shimmer across the pages (a first opening). */
  shimmer() {
    sound.chime({ notes: [1568, 2093, 2637], volume: 0.12, spacing: 0.12 });
    for (let i = 0; i < 26; i++) {
      this.sparkles.emit(new Vector3((Math.random() - 0.5) * 0.36, 0.03, (Math.random() - 0.5) * this.pageH * 0.8), 1, 0.05, 0.08);
    }
  }

  /** The dragon unfolds from the ribbon, hovers, gathers it up and flies away. */
  resume(): Promise<void> {
    const top = new Vector3(0.014, 0.02, this.pageH / 2);
    const hover = new Vector3(0.0, 0.16, 0.0);
    const away = new Vector3(0.05, 0.55, this.pageH * 1.4);
    this.setRibbon(true);
    this.root.setEnabled(true);
    this.sparkles.emit(top, 22, 0.03, 0.12);
    // A rising twinkle as it unfolds; a falling one as it carries the ribbon off.
    sound.chime({ notes: [1046.5, 1318.5, 1568, 2093], volume: 0.2, spacing: 0.08 });
    window.setTimeout(() => sound.chime({ notes: [2637, 2093, 1760, 1318.5], volume: 0.14, spacing: 0.1 }), 2050);
    return this.play(3.4, (t) => {
      if (t < 0.25) {
        // Unfold out of the ribbon's head.
        const k = ease(t / 0.25);
        this.root.scaling.setAll(0.05 + 0.95 * k);
        this.root.position.copyFrom(Vector3.Lerp(top, hover, k * 0.6));
        this.root.rotation.set(-0.75 * k, Math.PI, 0);
      } else if (t < 0.6) {
        // Hover over the page, looking at you.
        const k = (t - 0.25) / 0.35;
        this.root.scaling.setAll(1);
        this.root.position.copyFrom(Vector3.Lerp(Vector3.Lerp(top, hover, 0.6), hover, ease(Math.min(1, k * 2))));
        this.root.position.y += Math.sin(this.time * 6) * 0.006;
        // Turn to face you, rear up, sway: the dragon's profile, not just its back.
        this.root.rotation.y = Math.PI + Math.sin(this.time * 2) * 0.55;
        this.root.rotation.x = -0.75;
      } else {
        // Gather the ribbon up (it dissolves into sparkles) and fly off over the pages.
        const k = (t - 0.6) / 0.4;
        this.ribbon.scaling.z = Math.max(0, 1 - k * 1.8);
        if (Math.random() < 0.5 && this.ribbon.scaling.z > 0) {
          const z = this.pageH / 2 - (1 - this.ribbon.scaling.z) * this.pageH;
          this.sparkles.emit(new Vector3(0.014, 0.02, z), 1, 0.02, 0.1);
        }
        this.root.rotation.y = approachAngle(this.root.rotation.y, 0, 0.12);
        this.root.rotation.x = approachAngle(this.root.rotation.x, -0.3, 0.1);
        this.root.position.copyFrom(Vector3.Lerp(hover, away, ease(k)));
        this.root.scaling.setAll(Math.max(0.01, 1 - k * 0.7));
        if (Math.random() < 0.4) this.sparkles.emit(this.root.position.clone(), 1, 0.01, 0.04);
      }
    }).then(() => {
      this.root.setEnabled(false);
      this.setRibbon(false);
    });
  }

  /** The dragon swoops in, lays the ribbon at the page and vanishes in a shimmer. */
  keepPlace(): Promise<void> {
    const from = new Vector3(-0.05, 0.5, this.pageH * 1.3);
    const head = new Vector3(0.014, 0.05, this.pageH / 2);
    const foot = new Vector3(0.014, 0.03, -this.pageH / 2 - 0.02);
    this.root.setEnabled(true);
    this.ribbon.setEnabled(true);
    this.ribbon.scaling.z = 0;
    // It lands on the page with a soft bell, and draws the ribbon down.
    window.setTimeout(() => sound.chime({ notes: [1760, 1318.5], volume: 0.16, spacing: 0.14 }), 780);
    return this.play(2.0, (t) => {
      if (t < 0.4) {
        const k = ease(t / 0.4);
        this.root.scaling.setAll(0.3 + 0.7 * k);
        this.root.position.copyFrom(Vector3.Lerp(from, head, k));
        this.root.rotation.set(-0.5 * (1 - k), Math.PI, 0);
      } else if (t < 0.85) {
        // Draw the ribbon down the gutter behind it.
        const k = ease((t - 0.4) / 0.45);
        this.root.position.copyFrom(Vector3.Lerp(head, foot, k));
        this.root.position.y += Math.sin(this.time * 8) * 0.004;
        this.ribbon.scaling.z = k;
        if (Math.random() < 0.5) this.sparkles.emit(this.root.position.clone(), 1, 0.01, 0.05);
      } else {
        this.ribbon.scaling.z = 1;
        const k = (t - 0.85) / 0.15;
        this.root.scaling.setAll(Math.max(0.01, 1 - k));
        if (k < 0.2) this.sparkles.emit(foot, 6, 0.03, 0.12);
      }
    }).then(() => this.root.setEnabled(false));
  }

  private play(duration: number, step: (t: number) => void): Promise<void> {
    this.anim?.done();
    return new Promise((resolve) => {
      this.anim = { t: 0, duration, step, done: resolve };
    });
  }

  update(dt: number): void {
    this.time += dt;
    const flap = Math.sin(this.time * 14) * 0.7;
    this.wings.forEach((w, i) => (w.rotation.z = (i === 0 ? 1 : -1) * flap));
    if (this.anim) {
      const a = this.anim;
      a.t += dt;
      a.step(Math.min(1, a.t / a.duration));
      if (a.t >= a.duration) {
        this.anim = null;
        a.done();
      }
    }
    this.sparkles.update(dt);
  }

  dispose(): void {
    this.anim?.done();
    this.anim = null;
    this.root.dispose(false, true);
    this.sparkles.dispose();
  }
}

/** Little golden motes that drift up and fade. */
class Sparkles {
  private readonly mesh: Mesh;
  private readonly items: { p: Vector3; v: Vector3; life: number; max: number }[] = [];
  private readonly buf = new Float32Array(120 * 16);
  private readonly m = new Matrix();

  constructor(scene: Scene, parent: TransformNode) {
    const mat = new StandardMaterial('sparkle', scene);
    mat.diffuseColor = Color3.Black();
    mat.emissiveColor = Color3.FromHexString('#ffe08a');
    mat.disableLighting = true;
    this.mesh = CreateSphere('sparkle', { diameter: 0.006, segments: 3 }, scene);
    this.mesh.material = mat;
    this.mesh.parent = parent;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.thinInstanceSetBuffer('matrix', this.buf, 16, false);
    this.mesh.thinInstanceCount = 0;
  }

  emit(at: Vector3, n: number, spread: number, speed: number) {
    for (let i = 0; i < n && this.items.length < 120; i++) {
      this.items.push({
        p: at.add(new Vector3((Math.random() - 0.5) * spread, Math.random() * spread * 0.5, (Math.random() - 0.5) * spread)),
        v: new Vector3((Math.random() - 0.5) * speed, Math.random() * speed + 0.02, (Math.random() - 0.5) * speed),
        life: 0,
        max: 0.6 + Math.random() * 0.8,
      });
    }
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const s = this.items[i]!;
      s.life += dt;
      if (s.life >= s.max) this.items.splice(i, 1);
      else {
        s.p.addInPlace(s.v.scale(dt));
        s.v.scaleInPlace(0.96);
      }
    }
    this.items.forEach((s, i) => {
      const k = Math.sin((s.life / s.max) * Math.PI) * (0.7 + 0.3 * Math.sin(s.life * 30));
      Matrix.ScalingToRef(k, k, k, this.m);
      this.m.setTranslationFromFloats(s.p.x, s.p.y, s.p.z);
      this.m.copyToArray(this.buf, i * 16);
    });
    this.mesh.thinInstanceCount = this.items.length;
    this.mesh.thinInstanceBufferUpdated('matrix');
  }

  dispose() {
    this.mesh.dispose(false, true);
  }
}

function ease(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function approachAngle(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}
