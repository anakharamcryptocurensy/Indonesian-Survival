import * as THREE from 'three';

export type TimeOfDayMode = 'sore' | 'malam' | 'siang';

export const TIME_MODES: TimeOfDayMode[] = ['sore', 'malam', 'siang'];

export const TIME_MODE_LABELS: Record<TimeOfDayMode, string> = {
  sore: 'Sore Emas',
  malam: 'Malam Neon',
  siang: 'Siang Tropis',
};

export interface LocalLightAnchor {
  x: number;
  y: number;
  z: number;
  distance: number;
  soreIntensity: number;
  malamIntensity: number;
  siangIntensity: number;
}

export interface AtmosphereRefs {
  skyUniforms: {
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uCloudColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uNightFactor: { value: number };
    uTime: { value: number };
  };
  streetBulbMat: THREE.MeshStandardMaterial;
  windowMaterials: THREE.MeshStandardMaterial[];
  lanternAnchors: LocalLightAnchor[];
  lampPositionsZ: number[];
}

export class AtmosphereController {
  public mode: TimeOfDayMode = 'sore';
  public sunOffset = new THREE.Vector3(36, 16, 14);

  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private poolLights: THREE.PointLight[] = [];
  private particles: THREE.Points | null = null;
  private particlePos!: Float32Array;
  private particleMat!: THREE.PointsMaterial;
  private readonly particleCount = 160;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
  }

  public initEffects(): void {
    // Moving pool lights that track the closest streetlamps around the player at dusk/night
    for (let i = 0; i < 2; i++) {
      const p = new THREE.PointLight(0xffb55c, 0, 22, 1.55);
      p.castShadow = false;
      this.scene.add(p);
      this.poolLights.push(p);
    }

    // Lightweight atmospheric dust / firefly / evening mist particles around player
    this.particlePos = new Float32Array(this.particleCount * 3);
    for (let i = 0; i < this.particleCount; i++) {
      this.particlePos[i * 3] = (Math.random() - 0.5) * 44;
      this.particlePos[i * 3 + 1] = 0.4 + Math.random() * 7.5;
      this.particlePos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.particlePos, 3));
    this.particleMat = new THREE.PointsMaterial({
      color: 0xffe49e,
      size: 0.14,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.particles = new THREE.Points(geo, this.particleMat);
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
  }

  public applyMode(
    mode: TimeOfDayMode,
    hemiLight: THREE.HemisphereLight,
    sunLight: THREE.DirectionalLight,
    worldRefs: AtmosphereRefs,
  ): void {
    this.mode = mode;

    if (mode === 'sore') {
      this.sunOffset.set(36, 16, 14);
      hemiLight.color.setHex(0xffcca3);
      hemiLight.groundColor.setHex(0x4d3a30);
      hemiLight.intensity = 1.18;

      sunLight.color.setHex(0xffb163);
      sunLight.intensity = 2.65;
      this.scene.background = new THREE.Color(0xd29778);
      this.scene.fog = new THREE.FogExp2(0xc88d73, 0.005);
      this.renderer.toneMappingExposure = 1.08;

      worldRefs.skyUniforms.uZenithColor.value.setHex(0x2d4b7a);
      worldRefs.skyUniforms.uHorizonColor.value.setHex(0xe5996c);
      worldRefs.skyUniforms.uSunColor.value.setHex(0xffdd94);
      worldRefs.skyUniforms.uCloudColor.value.setHex(0xffcfb0);
      worldRefs.skyUniforms.uNightFactor.value = 0.08;

      worldRefs.streetBulbMat.emissiveIntensity = 1.8;
      for (const m of worldRefs.windowMaterials) {
        m.emissive.setHex(0xffb35c);
        m.emissiveIntensity = 0.45;
      }

      this.particleMat.color.setHex(0xffe19c);
      this.particleMat.size = 0.14;
      this.particleMat.opacity = 0.48;
    } else if (mode === 'malam') {
      this.sunOffset.set(-22, 34, -16);
      hemiLight.color.setHex(0x3a548a);
      hemiLight.groundColor.setHex(0x181720);
      hemiLight.intensity = 0.92;

      sunLight.color.setHex(0x88a8e6);
      sunLight.intensity = 0.92;
      this.scene.background = new THREE.Color(0x101729);
      this.scene.fog = new THREE.FogExp2(0x11192c, 0.0068);
      this.renderer.toneMappingExposure = 1.16;

      worldRefs.skyUniforms.uZenithColor.value.setHex(0x090f1f);
      worldRefs.skyUniforms.uHorizonColor.value.setHex(0x223052);
      worldRefs.skyUniforms.uSunColor.value.setHex(0xc8dcff);
      worldRefs.skyUniforms.uCloudColor.value.setHex(0x2d3c60);
      worldRefs.skyUniforms.uNightFactor.value = 1.0;

      worldRefs.streetBulbMat.emissiveIntensity = 3.2;
      for (const m of worldRefs.windowMaterials) {
        m.emissive.setHex(0xffad48);
        m.emissiveIntensity = 1.35;
      }

      this.particleMat.color.setHex(0x9ec8ff);
      this.particleMat.size = 0.16;
      this.particleMat.opacity = 0.55;
    } else {
      // Siang Tropis
      this.sunOffset.set(22, 36, 18);
      hemiLight.color.setHex(0xd9eeff);
      hemiLight.groundColor.setHex(0x6b5c47);
      hemiLight.intensity = 1.35;

      sunLight.color.setHex(0xfff2d6);
      sunLight.intensity = 2.35;
      this.scene.background = new THREE.Color(0x9bc4e2);
      this.scene.fog = new THREE.FogExp2(0xc8d8e4, 0.0046);
      this.renderer.toneMappingExposure = 1.04;

      worldRefs.skyUniforms.uZenithColor.value.setHex(0x3a7ec4);
      worldRefs.skyUniforms.uHorizonColor.value.setHex(0xd6dfe8);
      worldRefs.skyUniforms.uSunColor.value.setHex(0xfff0c2);
      worldRefs.skyUniforms.uCloudColor.value.setHex(0xfaf8f2);
      worldRefs.skyUniforms.uNightFactor.value = 0.0;

      worldRefs.streetBulbMat.emissiveIntensity = 0.6;
      for (const m of worldRefs.windowMaterials) {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }

      this.particleMat.color.setHex(0xf6edd8);
      this.particleMat.size = 0.1;
      this.particleMat.opacity = 0.25;
    }

    worldRefs.skyUniforms.uSunDir.value.copy(this.sunOffset).normalize();
    this.rebuildEnvironment(mode);
  }

  public rebuildEnvironment(mode: TimeOfDayMode = this.mode): void {
    const envScene = new THREE.Scene();

    const upperColor = mode === 'malam' ? 0x1b2b4d : mode === 'sore' ? 0xe88b58 : 0x7cb9ed;
    const lowerColor = mode === 'malam' ? 0x262028 : mode === 'sore' ? 0x5c4236 : 0x6b5d4d;
    envScene.add(new THREE.HemisphereLight(upperColor, lowerColor, mode === 'malam' ? 1.4 : 2.1));

    const domeMat = new THREE.MeshBasicMaterial({
      color: mode === 'malam' ? 0x1c2c52 : mode === 'sore' ? 0xd9875c : 0x87c0ee,
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 12, 8), domeMat));

    const sunGlow = new THREE.Mesh(
      new THREE.SphereGeometry(2.8, 10, 8),
      new THREE.MeshBasicMaterial({
        color: mode === 'malam' ? 0xaec8ff : mode === 'sore' ? 0xffcb78 : 0xfff5d6,
      }),
    );
    sunGlow.position.copy(this.sunOffset).normalize().multiplyScalar(14);
    envScene.add(sunGlow);

    // Street bounce card for realistic lower sheen on wet roads and car doors
    const warmBounce = new THREE.Mesh(
      new THREE.BoxGeometry(12, 1.5, 12),
      new THREE.MeshBasicMaterial({
        color: mode === 'malam' ? 0x3b2c20 : mode === 'sore' ? 0x664632 : 0x4b473e,
      }),
    );
    warmBounce.position.set(0, -8, 0);
    envScene.add(warmBounce);

    const nextEnv = this.pmrem.fromScene(envScene, 0.04);
    this.envRT?.dispose();
    this.envRT = nextEnv;
    this.scene.environment = nextEnv.texture;
    this.scene.environmentIntensity = mode === 'malam' ? 0.95 : mode === 'sore' ? 0.78 : 0.62;

    envScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }

  public recreatePmremOnRestore(): void {
    this.pmrem.dispose();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    this.rebuildEnvironment(this.mode);
  }

  public update(dt: number, elapsedTime: number, playerX: number, playerZ: number, worldRefs: AtmosphereRefs): void {
    worldRefs.skyUniforms.uTime.value = elapsedTime;

    // Assign our 2 pooled PointLights to the 2 nearest lamps / warung lanterns around player
    const lampStrength = this.mode === 'malam' ? 11.5 : this.mode === 'sore' ? 4.5 : 0;
    const isSiang = this.mode === 'siang';
    const isMalam = this.mode === 'malam';

    // Track best 2 candidates without per-frame array allocations
    let d1 = Infinity;
    let x1 = 0, y1 = 5.4, z1 = 0, i1 = 0, r1 = 22;
    let d2 = Infinity;
    let x2 = 0, y2 = 5.4, z2 = 0, i2 = 0, r2 = 22;

    const consider = (cx: number, cy: number, cz: number, intensity: number, distance: number) => {
      if (intensity <= 0.05) return;
      const distSq = (cx - playerX) * (cx - playerX) + (cz - playerZ) * (cz - playerZ);
      if (distSq < d1) {
        d2 = d1; x2 = x1; y2 = y1; z2 = z1; i2 = i1; r2 = r1;
        d1 = distSq; x1 = cx; y1 = cy; z1 = cz; i1 = intensity; r1 = distance;
      } else if (distSq < d2) {
        d2 = distSq; x2 = cx; y2 = cy; z2 = cz; i2 = intensity; r2 = distance;
      }
    };

    if (lampStrength > 0) {
      for (const lz of worldRefs.lampPositionsZ) {
        consider(10.8, 5.4, lz, lampStrength, 22);
        consider(25.2, 5.4, lz, lampStrength, 22);
      }
    }
    for (const a of worldRefs.lanternAnchors) {
      const inten = isMalam ? a.malamIntensity : isSiang ? a.siangIntensity : a.soreIntensity;
      consider(a.x, a.y, a.z, inten, a.distance);
    }

    if (this.poolLights[0]) {
      this.poolLights[0].position.set(x1, y1, z1);
      this.poolLights[0].intensity = d1 < Infinity ? i1 : 0;
      this.poolLights[0].distance = r1;
    }
    if (this.poolLights[1]) {
      this.poolLights[1].position.set(x2, y2, z2);
      this.poolLights[1].intensity = d2 < Infinity ? i2 : 0;
      this.poolLights[1].distance = r2;
    }

    // Drift subtle ambient particles/fireflies/mist around player
    if (this.particles) {
      const pos = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
      const isNight = this.mode === 'malam';
      for (let i = 0; i < this.particleCount; i++) {
        let px = pos.getX(i);
        let py = pos.getY(i);
        let pz = pos.getZ(i);

        if (isNight) {
          py -= dt * 3.8;
          px += Math.sin(elapsedTime + i) * 0.15 * dt;
          if (py < 0.2) py = 7.5;
        } else {
          px += Math.sin(elapsedTime * 0.7 + i * 0.9) * 0.28 * dt;
          py += Math.cos(elapsedTime * 0.5 + i * 1.3) * 0.16 * dt;
          if (py < 0.4) py = 5.5;
          if (py > 8.0) py = 0.8;
        }

        // Keep particles smoothly wrapped around player box (+/- 22m)
        if (px - playerX > 22) px -= 44;
        else if (px - playerX < -22) px += 44;
        if (pz - playerZ > 22) pz -= 44;
        else if (pz - playerZ < -22) pz += 44;

        pos.setXYZ(i, px, py, pz);
      }
      pos.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.envRT?.dispose();
    this.pmrem.dispose();
  }
}

export function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: AtmosphereRefs['skyUniforms'];
} {
  const uniforms: AtmosphereRefs['skyUniforms'] = {
    uZenithColor: { value: new THREE.Color(0x2d4b7a) },
    uHorizonColor: { value: new THREE.Color(0xe5996c) },
    uSunColor: { value: new THREE.Color(0xffdd94) },
    uCloudColor: { value: new THREE.Color(0xffcfb0) },
    uSunDir: { value: new THREE.Vector3(36, 16, 14).normalize() },
    uNightFactor: { value: 0.08 },
    uTime: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(420, 24, 14);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uCloudColor;
      uniform vec3 uSunDir;
      uniform float uNightFactor;
      uniform float uTime;
      varying vec3 vWorldDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.55));

        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        col = mix(col, uSunColor, pow(sunAmt, 5.0) * 0.42);
        col += uSunColor * smoothstep(0.9965, 0.9994, sunAmt) * (1.2 - uNightFactor * 0.55);

        if (d.y > 0.05) {
          vec2 uv = d.xz / (d.y + 0.22) * 1.15 + vec2(uTime * 0.008, uTime * 0.004);
          float c = sin(uv.x * 2.1 + cos(uv.y * 1.7)) * cos(uv.y * 2.3 - sin(uv.x * 1.4));
          float cloudMask = smoothstep(0.18, 0.72, c) * smoothstep(0.05, 0.28, d.y);
          col = mix(col, uCloudColor, cloudMask * (0.42 - uNightFactor * 0.18));
        }

        if (uNightFactor > 0.35 && d.y > 0.12) {
          float starSeed = fract(sin(dot(floor(d * 280.0), vec3(12.9898, 78.233, 45.164))) * 43758.5453);
          float star = step(0.995, starSeed) * smoothstep(0.12, 0.38, d.y) * uNightFactor;
          col += vec3(0.85, 0.92, 1.0) * star * 0.9;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
