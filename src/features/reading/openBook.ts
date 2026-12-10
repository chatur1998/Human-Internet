import {
  Color3,
  CreateBox,
  DynamicTexture,
  Mesh,
  type Scene,
  StandardMaterial,
  TransformNode,
  VertexData,
  Texture,
} from '@/engine/babylon';
import { sound } from '@/engine/audio/soundEngine';
import type { Book, BookMeta, Bookmark } from './catalogue';
import { type LaidOutChapter, paginateChapter, spreadCount } from './paginate';
import { BookmarkDragon } from './bookmarkDragon';
import { PAGE_GEOMETRY, PAGE_PX, loadBookFonts, measure, paintBlank, paintCover, paintPage } from './pageArt';

/**
 * A real book you hold open: two curved pages rising from the spine, page
 * blocks that thin on one side and thicken on the other as you read, a
 * leather cover that swings open, and a leaf that curls over when you turn
 * the page.
 *
 * Local frame: the spine runs along z (page tops toward +z), pages lie in
 * x (right page +x) and face +y. Metres.
 */

export const BOOK_SIZE = { page: { w: 0.2, h: 0.28 }, block: 0.028 } as const;

const SEG_X = 24;
const SEG_Z = 2;
/** How far the pages rise from the spine as they curve open. */
const LIFT = 0.016;

export interface BookState {
  chapter: number;
  chapterTitle: string;
  spread: number;
  spreads: number;
  chapters: string[];
}

type Phase = 'closed' | 'opening' | 'open' | 'turning' | 'closing';

export class OpenBook {
  readonly root: TransformNode;
  /** Meshes you can click to turn the page. */
  readonly leftPage: Mesh;
  readonly rightPage: Mesh;
  onChange: ((s: BookState) => void) | null = null;

  private readonly scene: Scene;
  private readonly textures: { left: DynamicTexture; right: DynamicTexture; front: DynamicTexture; back: DynamicTexture };
  private readonly leaf: { front: Mesh; back: Mesh; root: TransformNode };
  private readonly frontCover: TransformNode;
  private readonly blocks: { left: Mesh; right: Mesh };
  private readonly chapters = new Map<number, LaidOutChapter>();
  private book: Book | null = null;
  private mark: Bookmark = { chapter: 0, spread: 0 };
  private phase: Phase = 'closed';
  private t = 0;
  private turn: { dir: 1 | -1; done: () => void } | null = null;
  private opening: { resolve: () => void } | null = null;
  private readonly queue: (1 | -1)[] = [];

  constructor(scene: Scene, readonly meta: BookMeta) {
    this.scene = scene;
    this.root = new TransformNode(`open-book-${meta.id}`, scene);
    const { w, h } = BOOK_SIZE.page;

    const tex = (name: string) => {
      const t = new DynamicTexture(name, { width: PAGE_PX.width, height: PAGE_PX.height }, scene, true);
      t.anisotropicFilteringLevel = 8;
      t.wrapU = Texture.CLAMP_ADDRESSMODE;
      t.wrapV = Texture.CLAMP_ADDRESSMODE;
      return t;
    };
    this.textures = { left: tex('book-left'), right: tex('book-right'), front: tex('book-leaf-front'), back: tex('book-leaf-back') };
    const pageMat = (name: string, t: DynamicTexture) => {
      const m = new StandardMaterial(name, scene);
      m.diffuseTexture = t;
      m.emissiveTexture = t;
      m.emissiveColor = new Color3(0.32, 0.3, 0.27);
      m.specularColor = Color3.Black();
      return m;
    };

    const leather = new StandardMaterial(`book-leather-${meta.id}`, scene);
    leather.diffuseColor = Color3.FromHexString(meta.cover.leather);
    leather.specularColor.setAll(0.15);
    const coverTex = new DynamicTexture(`book-cover-${meta.id}`, { width: 512, height: 717 }, scene, true);
    paintCover(coverTex.getContext() as CanvasRenderingContext2D, meta, 512, 717);
    coverTex.update();
    const coverMat = new StandardMaterial(`book-cover-face-${meta.id}`, scene);
    coverMat.diffuseTexture = coverTex;
    coverMat.specularColor.setAll(0.2);
    const edgeMat = new StandardMaterial('book-edges', scene);
    edgeMat.diffuseColor = Color3.FromHexString('#e6d3a8');
    edgeMat.emissiveColor = new Color3(0.45, 0.4, 0.3);
    edgeMat.specularColor = Color3.Black();

    // Boards.
    const board = (side: -1 | 1, parent: TransformNode) => {
      const b = CreateBox('book-board', { width: w + 0.012, height: 0.005, depth: h + 0.016 }, scene);
      b.position.set((side * (w + 0.012)) / 2, -0.0025, 0);
      b.material = leather;
      b.parent = parent;
      return b;
    };
    // The back board and right half stay put; the front board (left) swings open from over the right.
    const backHalf = new TransformNode('book-back-half', scene);
    backHalf.parent = this.root;
    board(1, backHalf);
    this.frontCover = new TransformNode('book-front-half', scene);
    this.frontCover.parent = this.root;
    board(-1, this.frontCover);
    // The outside of the front cover faces down when open, up when shut.
    const face = CreateBox('book-cover-face', { width: w + 0.01, height: 0.0005, depth: h + 0.014 }, scene);
    face.position.set(-(w + 0.012) / 2, -0.0053, 0);
    face.rotation.z = Math.PI;
    face.material = coverMat;
    face.parent = this.frontCover;
    // Page blocks: their thickness tracks how far through the book you are.
    const block = (side: -1 | 1, parent: TransformNode) => {
      const m = CreateBox('book-block', { width: w - 0.004, height: 1, depth: h - 0.004 }, scene);
      m.position.x = (side * w) / 2;
      m.material = edgeMat;
      m.parent = parent;
      return m;
    };
    this.blocks = { left: block(-1, this.frontCover), right: block(1, backHalf) };

    this.leftPage = this.pageMesh('book-page-left', -1, pageMat('book-page-left', this.textures.left));
    this.leftPage.parent = this.frontCover;
    this.rightPage = this.pageMesh('book-page-right', 1, pageMat('book-page-right', this.textures.right));
    this.rightPage.parent = backHalf;

    // The turning leaf: front shows the page being turned, back shows the page beneath it.
    const leafRoot = new TransformNode('book-leaf', scene);
    leafRoot.parent = this.root;
    const front = this.pageMesh('book-leaf-front', 1, pageMat('book-leaf-front', this.textures.front), true);
    const back = this.pageMesh('book-leaf-back', 1, pageMat('book-leaf-back', this.textures.back), true, true);
    front.parent = leafRoot;
    back.parent = leafRoot;
    leafRoot.setEnabled(false);
    this.leaf = { front, back, root: leafRoot };

    // A silk ribbon marker, lying in the gutter and hanging off the foot of the page.
    this.ribbon = this.makeRibbon();
    this.ribbon.parent = backHalf;
    this.ribbon.setEnabled(false);
    this.dragon = new BookmarkDragon(scene, this.root, this.ribbon, h);

    for (const m of this.root.getChildMeshes()) {
      m.isPickable = m === this.leftPage || m === this.rightPage;
      m.receiveShadows = false;
    }
    this.setProgress(0);
    this.setCover(-Math.PI); // shut
  }

  private readonly ribbon: Mesh;
  /** Keeps your place: brings the ribbon away when you resume, lays it down when you close. */
  readonly dragon: BookmarkDragon;
  private makeRibbon(): Mesh {
    const { h } = BOOK_SIZE.page;
    const half = 0.0045;
    const x0 = 0.014;
    const positions: number[] = [];
    const indices: number[] = [];
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      // From the head of the spine down the page, then over the foot edge and hanging.
      const z = h / 2 + 0.01 - t * (h + 0.07);
      const over = Math.max(0, -h / 2 - z);
      const y = 0.0012 + pageLift(x0 / BOOK_SIZE.page.w) - over * 1.4;
      const x = x0 + Math.sin(t * 5) * 0.003;
      positions.push(x - half, y, z, x + half, y, z);
      if (i < N) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    data.normals = normals;
    const m = new Mesh('book-ribbon', this.scene);
    data.applyToMesh(m);
    const mat = new StandardMaterial('book-ribbon', this.scene);
    mat.diffuseColor = Color3.FromHexString('#9e1b22');
    mat.emissiveColor = new Color3(0.18, 0.02, 0.03);
    mat.specularColor.setAll(0.35);
    mat.backFaceCulling = false;
    m.material = mat;
    return m;
  }

  /** A page surface (or the turning leaf), subdivided so it can curve. */
  private pageMesh(name: string, side: -1 | 1, mat: StandardMaterial, dynamic = false, backFace = false): Mesh {
    const { w, h } = BOOK_SIZE.page;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= SEG_Z; j++) {
      for (let i = 0; i <= SEG_X; i++) {
        const t = i / SEG_X;
        const z = -h / 2 + (h * j) / SEG_Z;
        positions.push(side * t * w, pageLift(t), z);
        // Right pages: the spine is the texture's left edge; left pages: its right edge.
        uvs.push(side > 0 && !backFace ? t : 1 - t, j / SEG_Z);
      }
    }
    const row = SEG_X + 1;
    for (let j = 0; j < SEG_Z; j++) {
      for (let i = 0; i < SEG_X; i++) {
        const a = j * row + i;
        const up = side > 0 !== backFace;
        if (up) indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
        else indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    }
    const data = new VertexData();
    data.positions = positions;
    data.uvs = uvs;
    data.indices = indices;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    data.normals = normals;
    const m = new Mesh(name, this.scene);
    data.applyToMesh(m, dynamic);
    m.material = mat;
    return m;
  }

  /** Bend the leaf to angle theta (0 = lying on the right, PI = on the left), with a soft curl. */
  private shapeLeaf(theta: number) {
    const { w } = BOOK_SIZE.page;
    const base = this.blockHeight();
    const curl = 0.9 * Math.sin(theta);
    const pts: [number, number][] = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i <= SEG_X; i++) {
      pts.push([x, y]);
      const t = i / SEG_X;
      const phi = theta - curl * t;
      x += Math.cos(phi) * (w / SEG_X);
      y += Math.sin(phi) * (w / SEG_X);
    }
    for (const mesh of [this.leaf.front, this.leaf.back]) {
      const pos = mesh.getVerticesData('position')!;
      for (let j = 0; j <= SEG_Z; j++) {
        for (let i = 0; i <= SEG_X; i++) {
          const k = (j * (SEG_X + 1) + i) * 3;
          const t = i / SEG_X;
          // Blend from resting on the right block to resting on the left one.
          const k01 = theta / Math.PI;
          const rest = base.right * (1 - k01) + base.left * k01 + pageLift(t) * (1 - Math.sin(theta)) + 0.0015;
          pos[k] = pts[i]![0];
          pos[k + 1] = pts[i]![1] + rest;
        }
      }
      mesh.updateVerticesData('position', pos);
      const normals: number[] = [];
      VertexData.ComputeNormals(pos, mesh.getIndices()!, normals);
      mesh.updateVerticesData('normal', normals);
    }
  }

  /**
   * Swing the front half (cover, left block, left page) about the spine. As it
   * comes over, the hinge rises by the thickness of the pages beneath it, so
   * when shut it lies on top of the right-hand block, not inside or under it.
   */
  private setCover(angle: number) {
    this.frontCover.rotation.z = angle;
    const h = this.blockHeight();
    const lift = (1 - Math.cos(angle)) / 2;
    this.frontCover.position.y = (h.left + h.right + 2 * LIFT + 0.004) * lift;
  }

  private progress = 0;
  private blockHeight() {
    const B = BOOK_SIZE.block;
    return { left: 0.002 + B * this.progress, right: 0.002 + B * (1 - this.progress) };
  }

  /** 0 at the first page, 1 at the last: shifts paper from the right block to the left. */
  private setProgress(p: number) {
    this.progress = Math.min(1, Math.max(0, p));
    const hgt = this.blockHeight();
    this.blocks.left.scaling.y = hgt.left;
    this.blocks.left.position.y = hgt.left / 2;
    this.blocks.right.scaling.y = hgt.right;
    this.blocks.right.position.y = hgt.right / 2;
    this.leftPage.position.y = hgt.left;
    this.rightPage.position.y = hgt.right;
    if (this.ribbon) this.ribbon.position.y = hgt.right;
  }

  private chapter(i: number): LaidOutChapter {
    let ch = this.chapters.get(i);
    if (!ch) {
      ch = paginateChapter(this.book!.chapters[i]!, PAGE_GEOMETRY, measure, this.book!.verse);
      this.chapters.set(i, ch);
    }
    return ch;
  }

  private paint(target: DynamicTexture, chapter: number, page: number | 'blank-left' | 'blank-right') {
    const ctx = target.getContext() as CanvasRenderingContext2D;
    if (typeof page === 'string') paintBlank(ctx, page === 'blank-left' ? 'left' : 'right');
    else paintPage(ctx, this.meta, this.chapter(chapter), chapter, page);
    target.update(true);
  }

  private paintSpread(mark: Bookmark, left: DynamicTexture | null, right: DynamicTexture | null) {
    if (left) this.paint(left, mark.chapter, mark.spread * 2);
    if (right) this.paint(right, mark.chapter, mark.spread * 2 + 1);
  }

  private emit() {
    if (!this.book) return;
    const ch = this.chapter(this.mark.chapter);
    this.onChange?.({
      chapter: this.mark.chapter,
      chapterTitle: ch.title,
      spread: this.mark.spread,
      spreads: spreadCount(ch),
      chapters: this.book.chapters.map((c) => c.title),
    });
    const n = this.book.chapters.length;
    this.setProgress((this.mark.chapter + this.mark.spread / Math.max(1, spreadCount(ch))) / n);
  }

  get bookmark(): Bookmark {
    return { ...this.mark };
  }

  get isBusy(): boolean {
    return this.phase !== 'open';
  }

  /** Lay out the opening spread and swing the cover open. */
  async open(book: Book, mark: Bookmark): Promise<void> {
    await loadBookFonts();
    this.book = book;
    const chapter = Math.min(mark.chapter, book.chapters.length - 1);
    const spreads = spreadCount(this.chapter(chapter));
    this.mark = { chapter, spread: Math.min(mark.spread, spreads - 1) };
    this.paintSpread(this.mark, this.textures.left, this.textures.right);
    this.emit();
    this.phase = 'opening';
    this.t = 0;
    sound.play('book-open', { volume: 0.55, rateJitter: 0.05 });
    return new Promise((resolve) => (this.opening = { resolve }));
  }

  /** Swing the cover shut. */
  close(): Promise<void> {
    if (this.phase === 'closed') return Promise.resolve();
    this.phase = 'closing';
    this.t = 0;
    this.leaf.root.setEnabled(false);
    return new Promise((resolve) => (this.opening = { resolve }));
  }

  next(): void {
    this.queueTurn(1);
  }

  prev(): void {
    this.queueTurn(-1);
  }

  /** Jump to the start of a chapter (no animation beyond a single turn). */
  goToChapter(i: number): void {
    if (!this.book || this.phase !== 'open' || i === this.mark.chapter) return;
    const dir = i > this.mark.chapter ? 1 : -1;
    this.startTurn(dir, { chapter: i, spread: 0 });
  }

  private queueTurn(dir: 1 | -1) {
    if (!this.book) return;
    if (this.phase === 'open') this.startTurn(dir);
    else if (this.phase === 'turning' && this.queue.length < 2) this.queue.push(dir);
  }

  private target(dir: 1 | -1): Bookmark | null {
    const book = this.book!;
    const { chapter, spread } = this.mark;
    if (dir > 0) {
      if (spread + 1 < spreadCount(this.chapter(chapter))) return { chapter, spread: spread + 1 };
      if (chapter + 1 < book.chapters.length) return { chapter: chapter + 1, spread: 0 };
      return null;
    }
    if (spread > 0) return { chapter, spread: spread - 1 };
    if (chapter > 0) return { chapter: chapter - 1, spread: spreadCount(this.chapter(chapter - 1)) - 1 };
    return null;
  }

  private startTurn(dir: 1 | -1, to?: Bookmark) {
    const dest = to ?? this.target(dir);
    if (!dest) return;
    const from = this.mark;
    sound.play(['book-flip-1', 'book-flip-2', 'book-flip-3'], { volume: 0.42, rateJitter: 0.08, volumeJitter: 0.15 });
    if (dir > 0) {
      // Leaf: current right page on the front, next left page on the back; reveal the next right page beneath.
      this.paint(this.textures.front, from.chapter, from.spread * 2 + 1);
      this.paint(this.textures.back, dest.chapter, dest.spread * 2);
      this.paint(this.textures.right, dest.chapter, dest.spread * 2 + 1);
    } else {
      this.paint(this.textures.front, dest.chapter, dest.spread * 2 + 1);
      this.paint(this.textures.back, from.chapter, from.spread * 2);
      this.paint(this.textures.left, dest.chapter, dest.spread * 2);
    }
    this.phase = 'turning';
    this.t = 0;
    this.leaf.root.setEnabled(true);
    this.shapeLeaf(dir > 0 ? 0 : Math.PI);
    this.turn = {
      dir,
      done: () => {
        if (dir > 0) this.paint(this.textures.left, dest.chapter, dest.spread * 2);
        else this.paint(this.textures.right, dest.chapter, dest.spread * 2 + 1);
        this.mark = dest;
        this.emit();
      },
    };
  }

  update(dt: number): void {
    this.dragon.update(dt);
    if (this.phase === 'opening' || this.phase === 'closing') {
      this.t = Math.min(1, this.t + dt / 1.1);
      const e = easeInOut(this.t);
      this.setCover(this.phase === 'opening' ? -Math.PI * (1 - e) : -Math.PI * e);
      if (this.t >= 1) {
        if (this.phase === 'closing') sound.play('book-close', { volume: 0.6, rateJitter: 0.04 });
        this.phase = this.phase === 'opening' ? 'open' : 'closed';
        this.opening?.resolve();
        this.opening = null;
      }
      return;
    }
    if (this.phase === 'turning' && this.turn) {
      this.t = Math.min(1, this.t + dt / 0.7);
      const e = easeInOut(this.t);
      this.shapeLeaf(this.turn.dir > 0 ? e * Math.PI : (1 - e) * Math.PI);
      if (this.t >= 1) {
        this.turn.done();
        this.turn = null;
        this.leaf.root.setEnabled(false);
        this.phase = 'open';
        const nextDir = this.queue.shift();
        if (nextDir) this.startTurn(nextDir);
      }
    }
  }

  dispose(): void {
    this.dragon.dispose();
    this.root.dispose(false, true);
    for (const t of Object.values(this.textures)) t.dispose();
  }
}

/** Pages rise from the spine and flatten toward the fore-edge. */
function pageLift(t: number): number {
  return LIFT * (1 - Math.pow(1 - Math.min(1, t * 1.6), 3)) - 0.004 * t;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
