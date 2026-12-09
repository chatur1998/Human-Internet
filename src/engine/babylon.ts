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
export { Vector3 } from '@babylonjs/core/Maths/math.vector';

// Side-effect registrations
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Layers/effectLayerSceneComponent';
import '@babylonjs/core/Meshes/instancedMesh';
