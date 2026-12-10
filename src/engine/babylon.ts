/**
 * The only place the app imports Babylon.js from.
 *
 * Importing from the '@babylonjs/core' root pulls in the whole engine
 * (~7 MB minified). Deep imports let the bundler drop everything we don't use.
 * Some features register themselves via side-effect imports; those are listed
 * at the bottom. If something fails at runtime with "X is not a function" or a
 * missing component, a side-effect import is probably missing here.
 */
export { Engine } from '@babylonjs/core/Engines/engine';
export { Scene } from '@babylonjs/core/scene';
export { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
export { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
export { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
export { PointLight } from '@babylonjs/core/Lights/pointLight';
export { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
export { GlowLayer } from '@babylonjs/core/Layers/glowLayer';
export { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
export { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
export { Mesh } from '@babylonjs/core/Meshes/mesh';
export { TransformNode } from '@babylonjs/core/Meshes/transformNode';
export { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
export { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
export { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
export { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
export { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
export { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
export { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
export { Vector3, Vector4, Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector';
export { Ray } from '@babylonjs/core/Culling/ray';
export { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
export { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
export { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
export { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
export { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
export { Texture } from '@babylonjs/core/Materials/Textures/texture';
export { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
export { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
export { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
export { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
export type { AssetContainer } from '@babylonjs/core/assetContainer';
export type { Material } from '@babylonjs/core/Materials/material';
export type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
export type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
export type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
export type { Node } from '@babylonjs/core/node';
export type { Observer } from '@babylonjs/core/Misc/observable';
export type { Nullable } from '@babylonjs/core/types';

/**
 * Registers the glTF/GLB loader and its extensions. Lazy, so the loader is
 * only downloaded when a world actually has a model to load.
 */
export const loadGltfSupport = () => import('@babylonjs/loaders/glTF/2.0');

// Side-effect registrations
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Layers/effectLayerSceneComponent';
import '@babylonjs/core/Meshes/instancedMesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
// Ray picking (camera occlusion) and bounding-box helpers.
import '@babylonjs/core/Culling/ray';
// Animation groups from GLB characters.
import '@babylonjs/core/Animations/animatable';
export { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
export { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
export { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
export { VolumetricLightScatteringPostProcess } from '@babylonjs/core/PostProcesses/volumetricLightScatteringPostProcess';
export { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
export type { Camera } from '@babylonjs/core/Cameras/camera';
export type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
export type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
export { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import '@babylonjs/core/Particles/particleSystemComponent';
