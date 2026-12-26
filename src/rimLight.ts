import * as THREE from 'three';

export interface RimLightOptions {
  color?: number;
  power?: number;
  intensity?: number;
}

/**
 * Injects a stylized Fresnel Rim Light into any MeshStandardMaterial via onBeforeCompile.
 * Gives characters, robes, armor, and sky-gliders a crisp cyan or warm-gold silhouette edge
 * so riders pop cleanly against both bright sunlit skies and night arena backdrops.
 */
export function applyFresnelRimLight(
  material: THREE.MeshStandardMaterial,
  options: RimLightOptions = {}
): THREE.MeshStandardMaterial {
  const rimColor = new THREE.Color(options.color ?? 0x62f2ff);
  const rimPower = options.power ?? 2.6;
  const rimIntensity = options.intensity ?? 0.68;

  const cacheKey = `fresnel_rim_${rimColor.getHexString()}_${rimPower.toFixed(2)}_${rimIntensity.toFixed(2)}`;
  material.customProgramCacheKey = () => cacheKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimPower = { value: rimPower };
    shader.uniforms.uRimIntensity = { value: rimIntensity };

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uRimColor;
      uniform float uRimPower;
      uniform float uRimIntensity;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `{
        vec3 rimN = normalize(normal);
        vec3 rimV = normalize(vViewPosition);
        float rimDot = 1.0 - clamp(abs(dot(rimN, rimV)), 0.0, 1.0);
        float rimFactor = pow(rimDot, uRimPower) * uRimIntensity;
        // Subtle upward bias so top/side contours catch sky & sun light naturally
        gl_FragColor.rgb += uRimColor * rimFactor;
      }
      #include <dithering_fragment>`
    );
  };

  material.needsUpdate = true;
  return material;
}

/**
 * Traverses an Object3D (procedural or externally loaded GLB) and applies
 * smooth shading + Fresnel rim lighting to all MeshStandardMaterials.
 */
export function applyRimLightToObject(
  root: THREE.Object3D,
  options: RimLightOptions = {}
): void {
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const applyOne = (mat: THREE.Material): THREE.Material => {
      if (mat instanceof THREE.MeshStandardMaterial) {
        const cloned = mat.clone();
        cloned.flatShading = false;
        return applyFresnelRimLight(cloned, options);
      }
      return mat;
    };
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(applyOne);
    } else if (mesh.material) {
      mesh.material = applyOne(mesh.material);
    }
  });
}
