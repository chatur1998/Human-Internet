import { Color3, CreateBox, DynamicTexture, type Scene, StandardMaterial, TransformNode } from '@/engine/babylon';
import type { BookMeta } from './catalogue';
import { paintCover } from './pageArt';

/**
 * A shut book: leather boards, cream page edges and a tooled cover.
 * Local frame: width x, thickness y (cover faces +y), height z (top +z).
 */
export function closedBook(scene: Scene, meta: BookMeta, name = `closed-${meta.id}`): TransformNode {
  const root = new TransformNode(name, scene);
  const w = 0.2;
  const h = 0.28;
  const t = 0.05;
  const leather = new StandardMaterial(`${name}-leather`, scene);
  leather.diffuseColor = Color3.FromHexString(meta.cover.leather);
  leather.specularColor.setAll(0.15);
  const edges = new StandardMaterial(`${name}-edges`, scene);
  edges.diffuseColor = Color3.FromHexString('#e9d8b0');
  edges.emissiveColor = new Color3(0.25, 0.22, 0.17);
  edges.specularColor = Color3.Black();
  const coverTex = new DynamicTexture(`${name}-cover`, { width: 512, height: 717 }, scene, true);
  paintCover(coverTex.getContext() as CanvasRenderingContext2D, meta, 512, 717);
  coverTex.update();
  const cover = new StandardMaterial(`${name}-cover`, scene);
  cover.diffuseTexture = coverTex;
  cover.emissiveTexture = coverTex;
  cover.emissiveColor = new Color3(0.18, 0.16, 0.14);
  cover.specularColor.setAll(0.2);

  const block = CreateBox(`${name}-pages`, { width: w - 0.01, height: t - 0.008, depth: h - 0.012 }, scene);
  block.position.x = 0.004;
  block.material = edges;
  block.parent = root;
  const back = CreateBox(`${name}-back`, { width: w, height: 0.005, depth: h }, scene);
  back.position.y = -t / 2 + 0.0025;
  back.material = leather;
  back.parent = root;
  const front = CreateBox(`${name}-front`, { width: w, height: 0.005, depth: h }, scene);
  front.position.y = t / 2 - 0.0025;
  front.material = leather;
  front.parent = root;
  const face = CreateBox(`${name}-face`, { width: w - 0.004, height: 0.0008, depth: h - 0.004 }, scene);
  face.position.y = t / 2 + 0.0004;
  face.rotation.y = Math.PI;
  face.material = cover;
  face.parent = root;
  const spine = CreateBox(`${name}-spine`, { width: 0.008, height: t, depth: h }, scene);
  spine.position.x = -w / 2 - 0.002;
  spine.material = leather;
  spine.parent = root;
  for (const m of root.getChildMeshes()) m.isPickable = false;
  return root;
}
