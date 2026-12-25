import * as THREE from 'three';

/**
 * Custom GLSL shader extensions (`onBeforeCompile`) untuk menghadirkan atmosfer GTA San Andreas
 * tanpa menambah beban draw-call maupun post-processing yang berat di perangkat mobile:
 * 1. `patchCharacterGtaShader`: Warm skin subsurface wrap, rim backlight hangat sore Solo, & vertical height AO.
 * 2. `patchVehicleLacquerShader`: Smooth 3D metallic clearcoat Fresnel sky sheen + rocker-panel road mist.
 * 3. `patchWorldWeatherShader`: Tropical wall dampness/lumut di kaki bangunan + rain-streaked cornice shading.
 */

export function patchCharacterGtaShader(mat: THREE.MeshStandardMaterial, isSkin = false): void {
  const prevCacheKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => `${prevCacheKey ? prevCacheKey() : ''}_gta_char_${isSkin ? 'skin' : 'cloth'}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uIsSkin = { value: isSkin ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGtaWorldPos;
        varying float vGtaLocalY;`,
      )
      .replace(
        '#include <project_vertex>',
        `vGtaLocalY = position.y;
        vec4 gtaWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gtaWp = instanceMatrix * gtaWp;
        #endif
        gtaWp = modelMatrix * gtaWp;
        vGtaWorldPos = gtaWp.xyz;
        #include <project_vertex>`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uIsSkin;
        varying vec3 vGtaWorldPos;
        varying float vGtaLocalY;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        vec3 gtaViewDir = normalize(cameraPosition - vGtaWorldPos);
        vec3 gtaN = normalize(vNormal);
        float gtaRim = pow(clamp(1.0 - abs(dot(gtaN, gtaViewDir)), 0.0, 1.0), 2.8);
        vec3 gtaWarmRim = mix(vec3(0.95, 0.72, 0.42), vec3(0.98, 0.62, 0.36), uIsSkin);
        gl_FragColor.rgb += gtaWarmRim * gtaRim * (uIsSkin > 0.5 ? 0.14 : 0.10);

        // Subsurface wrap hangat untuk kulit tropis agar wajah tidak pucat/plastik
        if (uIsSkin > 0.5) {
          float sunWrap = smoothstep(-0.3, 0.85, gtaN.y * 0.6 + 0.4);
          gl_FragColor.rgb *= mix(vec3(0.96, 0.84, 0.78), vec3(1.04, 0.99, 0.95), sunWrap);
        }

        // Ground-up ambient occlusion halus di kaki/bawah pakaian
        float heightAo = mix(0.84, 1.02, smoothstep(0.02, 0.88, clamp(vGtaLocalY, 0.0, 1.8)));
        gl_FragColor.rgb *= heightAo;`,
      );
  };
  mat.needsUpdate = true;
}

export function patchVehicleLacquerShader(mat: THREE.MeshStandardMaterial): void {
  const prevCacheKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => `${prevCacheKey ? prevCacheKey() : ''}_gta_car_lacquer_v2`;

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vVehWorldPos;
        varying vec3 vVehWorldNorm;`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 vehWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          vehWp = instanceMatrix * vehWp;
        #endif
        vehWp = modelMatrix * vehWp;
        vVehWorldPos = vehWp.xyz;
        vVehWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        #include <project_vertex>`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vVehWorldPos;
        varying vec3 vVehWorldNorm;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        vec3 vehV = normalize(cameraPosition - vVehWorldPos);
        vec3 vehN = normalize(vVehWorldNorm);
        float ndv = clamp(abs(dot(vehN, vehV)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 3.0);

        // Kilau clearcoat langit tropis yang halus tanpa pola garis vertikal
        float skyUp = clamp(vehN.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 skyTint = mix(vec3(0.32, 0.25, 0.22), vec3(0.96, 0.85, 0.70), skyUp);
        gl_FragColor.rgb += skyTint * fresnel * 0.34;

        // Micro-flake 3D halus (xyz penuh agar pintu samping & kap mulus)
        vec3 flakeCell = floor(vVehWorldPos * 145.0);
        float flakeHash = fract(sin(dot(flakeCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        gl_FragColor.rgb += (flakeHash - 0.5) * 0.014 * (0.35 + fresnel);

        // Debu jalan tipis di bumper & rocker panel bawah ban
        float roadDust = smoothstep(0.34, 0.05, vVehWorldPos.y) * clamp(1.0 - abs(vehN.y), 0.2, 1.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.24, 0.20, 0.16), roadDust * 0.24);`,
      );
  };
  mat.needsUpdate = true;
}

export function patchWorldWeatherShader(mat: THREE.MeshStandardMaterial, grimeStrength = 0.48): void {
  const prevCacheKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => `${prevCacheKey ? prevCacheKey() : ''}_gta_weather_${Math.round(grimeStrength * 100)}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrimeStrength = { value: grimeStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWthWorldPos;
        varying vec3 vWthWorldNorm;`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 wthWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wthWp = instanceMatrix * wthWp;
        #endif
        wthWp = modelMatrix * wthWp;
        vWthWorldPos = wthWp.xyz;
        vWthWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        #include <project_vertex>`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGrimeStrength;
        varying vec3 vWthWorldPos;
        varying vec3 vWthWorldNorm;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float isWall = 1.0 - smoothstep(0.55, 0.92, abs(normalize(vWthWorldNorm).y));
        float waveNoise = sin(vWthWorldPos.x * 1.15 + vWthWorldPos.z * 0.95) * 0.5 + 0.5;
        float fineNoise = sin(vWthWorldPos.x * 3.7 - vWthWorldPos.z * 3.1 + vWthWorldPos.y * 2.2) * 0.5 + 0.5;

        // Lembab tropis & lumut gelap di bagian bawah dinding luar bangunan
        float bottomDamp = smoothstep(1.15, 0.04, vWthWorldPos.y) * (0.65 + 0.35 * waveNoise) * isWall;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.54, 0.57, 0.49), bottomDamp * uGrimeStrength);

        // Noda air hujan vertikal tipis di lisplang atas & variasi hangat antar blok bangunan
        float eaveWash = smoothstep(3.6, 5.6, vWthWorldPos.y) * (0.4 + 0.6 * fineNoise) * isWall;
        gl_FragColor.rgb *= 1.0 - eaveWash * (0.14 * uGrimeStrength);
        gl_FragColor.rgb *= 0.96 + 0.08 * waveNoise;`,
      );
  };
  mat.needsUpdate = true;
}
