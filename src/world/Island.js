import * as THREE from 'three';
import { Terrain } from './Terrain.js';
import { Random } from '../utils/Random.js';
import { createHouse } from '../objects/House.js';
import { Lighthouse } from '../objects/Lighthouse.js';
import { Windmill } from '../objects/Windmill.js';
import { Lantern, postGeometry as lanternPostGeometry } from '../objects/Lantern.js';
import { Materials } from '../utils/Materials.js';
import { Gong } from '../objects/Gong.js';
import { Boat } from '../objects/Boat.js';
import {
  createPalmGeometry,
  createBroadleafGeometry,
  createBushGeometry,
  buildInstances,
  VEGETATION_MATERIALS,
  windUniforms,
  PALM_INFO,
  TREE_INFO,
  BUSH_INFO,
} from '../objects/Trees.js';
import { createRockGeometry, buildRockInstances, ROCK_INFO } from '../objects/Rocks.js';

// Island = semua isi dunia yang bergantung pada seed: medan, desa, bangunan, lentera, perahu,
// dan vegetasi. "Pulau Baru" cukup membuang Island lama lalu membuat yang baru.

// Arah tiup angin (azimut, rad): angin bertiup MENUJU (cos, sin) di bidang xz.
// Dipakai goyangan pohon, gerak awan, dan arah hadap kincir (bilah menghadap datangnya angin).
export const WIND_ANGLE = 0.6;
export const WIND_DIR = new THREE.Vector2(Math.cos(WIND_ANGLE), Math.sin(WIND_ANGLE));

function angleDiff(a, b) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

// Langkah pembangunan pulau, berurutan: setiap langkah memakai hasil langkah sebelumnya (desa butuh
// daratan, pohon menghindari bangunan). Layar pembuka menjalankannya satu per satu supaya progresnya tampil.
// weight = perkiraan lama relatif, dipakai untuk bilah progres.
export const ISLAND_STEPS = [
  { label: 'Membangkitkan daratan', weight: 8, run: (island) => island.buildTerrain() },
  {
    label: 'Mendirikan desa',
    weight: 2,
    run: (island) => {
      island.placeVillage();
      island.placeLanterns();
    },
  },
  { label: 'Membangun mercusuar dan kincir', weight: 1, run: (island) => island.placeLandmarks() },
  {
    label: 'Menanam pohon dan menata batu',
    weight: 2,
    run: (island) => {
      island.placeVegetation();
      island.placeSpawn();
    },
  },
];

export class Island {
  // deferred: true → langkah di ISLAND_STEPS dijalankan oleh pemanggil (layar pembuka).
  constructor(seed, { deferred = false } = {}) {
    this.seed = seed;
    this.group = new THREE.Group();
    this.group.name = `Pulau (seed ${seed})`;
    this.rng = new Random(Math.imul(seed, 2654435761) >>> 0);

    this.selectables = []; // objek yang bisa diklik dan ditransformasi
    this.colliders = []; // objek yang menghalangi karakter
    this.updatables = []; // objek beranimasi: update(dt, ctx)
    this.lanterns = [];
    // Lingkaran {x, z, r} yang tidak boleh ditanami pohon atau batu. open: true = lapangan tanpa bangunan.
    this.exclusions = [];
    this.greenery = []; // titik pohon, semak, dan kelapa {x, y, z}: tempat berkumpul kunang-kunang
    this.staticColliders = []; // lingkaran {x, z, r} batang pohon dan batu

    if (!deferred) for (const step of ISLAND_STEPS) step.run(this);
  }

  buildTerrain() {
    this.terrain = new Terrain(this.seed);
    this.group.add(this.terrain.mesh);
  }

  // Titik muncul karakter: di alun-alun, sedikit ke arah pantai.
  placeSpawn() {
    const vc = this.terrain.villageCenter;
    const f = this.terrain.landmarks.villageForward;
    const sx = vc.x + f.x * 5;
    const sz = vc.y + f.y * 5;
    this.spawn = new THREE.Vector3(sx, this.terrain.heightAt(sx, sz), sz);
    this.spawnYaw = Math.atan2(f.x, f.y);
  }

  // Menambahkan objek ke pulau. Posisi awal disimpan untuk tombol Reset Transformasi.
  add(object, { selectable = true, updatable = null } = {}) {
    this.group.add(object);
    object.userData.initial = {
      position: object.position.clone(),
      rotation: object.rotation.clone(),
      scale: object.scale.clone(),
    };
    if (selectable) this.selectables.push(object);
    if (object.userData.collider) this.colliders.push(object);
    if (updatable) this.updatables.push(updatable);
    return object;
  }

  // Ketinggian tertinggi di bawah tapak berbentuk lingkaran (agar alas tidak tenggelam di sisi atas lereng).
  groundHeight(x, z, radius) {
    let h = this.terrain.heightAt(x, z);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      h = Math.max(h, this.terrain.heightAt(x + Math.cos(a) * radius, z + Math.sin(a) * radius));
    }
    return h;
  }

  placeVillage() {
    const T = this.terrain;
    const vc = T.villageCenter;
    const rng = this.rng;

    // Rumah: 12 kandidat melingkari alun-alun (r = 13 m). Dipilih yang paling jauh dari
    // jalan setapak, dengan jarak sudut antarrumah minimal ±55° agar tidak bertumpuk.
    const candidates = [];
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6 + 0.26;
      const x = vc.x + Math.cos(a) * 13;
      const z = vc.y + Math.sin(a) * 13;
      candidates.push({ a, x, z, clearance: T.distanceToPaths(x, z) });
    }
    candidates.sort((p, q) => q.clearance - p.clearance);
    const chosen = [];
    for (const minClear of [5.2, 4.2, 3.2]) {
      for (const c of candidates) {
        if (chosen.length >= 4) break;
        if (chosen.includes(c) || c.clearance < minClear) continue;
        if (chosen.some((o) => angleDiff(o.a, c.a) < 0.95)) continue;
        chosen.push(c);
      }
    }
    chosen.forEach((c, index) => {
      const house = createHouse({ width: 6.2 + rng.range(0, 0.8), depth: 5.2 + rng.range(0, 0.5) });
      house.name = `Rumah Limasan ${index + 1}`;
      house.position.set(c.x, this.groundHeight(c.x, c.z, 3.5) - 0.02, c.z);
      house.rotation.y = Math.atan2(vc.x - c.x, vc.y - c.z); // muka rumah (+z) menghadap alun-alun
      this.add(house);
      this.exclusions.push({ x: c.x, z: c.z, r: 5.5 });
    });
    this.houses = chosen.length;

    // Gong di tepi alun-alun pada arah yang paling jauh dari jalan, menghadap ke tengah.
    let best = null;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const x = vc.x + Math.cos(a) * 4.5;
      const z = vc.y + Math.sin(a) * 4.5;
      const clearance = T.distanceToPaths(x, z);
      if (!best || clearance > best.clearance) best = { x, z, clearance };
    }
    this.gong = new Gong();
    this.gong.group.position.set(best.x, T.heightAt(best.x, best.z), best.z);
    this.gong.group.rotation.y = Math.atan2(vc.x - best.x, vc.y - best.z);
    this.add(this.gong.group, { updatable: this.gong });
    this.exclusions.push({ x: best.x, z: best.z, r: 2.5 }, { x: vc.x, z: vc.y, r: 9, open: true });
  }

  // Delapan lentera di sisi jalan setapak (bergantian kiri-kanan) dan satu di alun-alun.
  placeLanterns() {
    const T = this.terrain;
    const specs = [
      ['pantai', [0.3, 0.58, 0.86]],
      ['bukit', [0.35, 0.72]],
      ['tanjung', [0.3, 0.62]],
    ];
    const spots = [];
    let side = 1;
    for (const [name, fractions] of specs) {
      const pts = T.paths[name];
      for (const f of fractions) {
        let i = Math.round(f * (pts.length - 1));
        // mundur sepanjang jalan bila titiknya terlalu dekat ke air
        while (i > 1 && T.heightAt(pts[i].x, pts[i].y) < 0.8) i--;
        const prev = pts[Math.max(i - 1, 0)];
        const next = pts[Math.min(i + 1, pts.length - 1)];
        const tangent = new THREE.Vector2().subVectors(next, prev).normalize();
        const normal = new THREE.Vector2(-tangent.y, tangent.x);
        let p = pts[i].clone().addScaledVector(normal, 1.7 * side);
        if (this.exclusions.some((e) => Math.hypot(p.x - e.x, p.y - e.z) < e.r - 2.5)) {
          p = pts[i].clone().addScaledVector(normal, -1.7 * side); // pindah ke sisi lain jalan
        }
        spots.push(p);
        side = -side;
      }
    }
    // lentera ke-8 di alun-alun, di seberang gong
    const vc = T.villageCenter;
    const g = this.gong.group.position;
    spots.push(new THREE.Vector2(vc.x - (g.x - vc.x) * 0.7, vc.y - (g.z - vc.y) * 0.7));

    spots.forEach((p, index) => {
      const lantern = new Lantern(index);
      lantern.group.position.set(p.x, T.heightAt(p.x, p.y) - 0.05, p.y);
      lantern.group.rotation.y = this.rng.range(0, Math.PI * 2);
      this.add(lantern.group, { updatable: lantern });
      this.lanterns.push(lantern);
      this.exclusions.push({ x: p.x, z: p.y, r: 1.6 });
    });

    // Delapan tiang lentera dalam satu InstancedMesh: 2 draw call (warna + bayangan), bukan 16.
    this.lanternPosts = new THREE.InstancedMesh(lanternPostGeometry(), Materials.bamboo(), this.lanterns.length);
    this.lanternPosts.name = 'Tiang Lentera (InstancedMesh)';
    this.lanternPosts.castShadow = true;
    this.lanternPosts.receiveShadow = true;
    this.lanternPosts.userData.solidGeometry = this.lanternPosts.geometry; // tumbukan kelapa
    this.group.add(this.lanternPosts);
    this.syncLanternPosts();
  }

  // Matriks instance = matriks lokal Group lentera (Group pulau berada di titik asal).
  syncLanternPosts() {
    this.lanterns.forEach((lantern, i) => {
      lantern.group.updateMatrix();
      this.lanternPosts.setMatrixAt(i, lantern.group.matrix);
    });
    this.lanternPosts.instanceMatrix.needsUpdate = true;
    this.lanternPosts.computeBoundingSphere();
  }

  placeLandmarks() {
    const T = this.terrain;
    const L = T.landmarks;

    this.lighthouse = new Lighthouse();
    const lh = this.lighthouse.group;
    lh.position.set(L.lighthouse.x, T.heightAt(L.lighthouse.x, L.lighthouse.z) - 0.1, L.lighthouse.z);
    lh.rotation.y = Math.atan2(-L.lighthouse.x, -L.lighthouse.z); // pintu menghadap ke tengah pulau
    this.add(lh, { updatable: this.lighthouse });
    this.exclusions.push({ x: lh.position.x, z: lh.position.z, r: 5 });

    this.windmill = new Windmill();
    const wm = this.windmill.group;
    wm.position.set(L.windmill.x, T.heightAt(L.windmill.x, L.windmill.z) - 0.1, L.windmill.z);
    // Kepala kincir (+z) menghadap datangnya angin, yaitu −WIND_DIR: rotasi y = atan2(−dx, −dz).
    this.windmill.windAngle = Math.atan2(-WIND_DIR.x, -WIND_DIR.y);
    this.exclusions.push({ x: wm.position.x, z: wm.position.z, r: 6.5 }); // ruang putar bilah
    this.add(wm, { updatable: this.windmill });

    this.boat = new Boat();
    const bt = this.boat.group;
    bt.position.set(L.boat.x, 0, L.boat.z);
    bt.rotation.y = Math.atan2(L.villageForward.x, L.villageForward.y) + 0.5; // haluan ke laut, agak serong
    this.add(bt, { updatable: this.boat });
  }

  // ---------- Vegetasi dan batu (bonus prosedural) ----------

  // Rejection sampling: titik acak diterima hanya bila ketinggian, kemiringan, jarak ke jalan,
  // jarak ke bangunan (exclusions), dan jarak ke objek lain memenuhi syarat.
  scatter(count, { minH, maxH, minNy = 0.8, pathClear = 2, spacing = 3, radius = 100 }, placed) {
    const T = this.terrain;
    const out = [];
    const normal = new THREE.Vector3();
    const attempts = count * 80;
    for (let a = 0; a < attempts && out.length < count; a++) {
      const x = this.rng.range(-radius, radius);
      const z = this.rng.range(-radius, radius);
      const h = T.heightAt(x, z);
      if (h < minH || h > maxH) continue;
      if (T.normalAt(x, z, normal).y < minNy) continue;
      if (this.exclusions.some((e) => (x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r)) continue;
      if (placed.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < ((spacing + p.spacing) / 2) ** 2)) continue;
      if (T.distanceToPaths(x, z) < pathClear) continue;
      const item = { x, y: h, z, spacing };
      out.push(item);
      placed.push(item);
    }
    return out;
  }

  placeVegetation() {
    const rng = this.rng;
    const placed = [];
    const t0 = performance.now();

    // Kelapa: pesisir dan dataran rendah. Tiga varian geometri, satu InstancedMesh per varian.
    const palmSpots = this.scatter(26, { minH: 0.35, maxH: 4.2, minNy: 0.9, pathClear: 2, spacing: 3.6 }, placed);
    this.palmMaterials = VEGETATION_MATERIALS.palm();
    const palmVariants = [0, 1, 2].map(() => createPalmGeometry(rng));
    palmVariants.forEach((variant, v) => {
      const spots = palmSpots.filter((_, i) => i % palmVariants.length === v);
      if (!spots.length) return;
      const placements = spots.map((p) => ({
        x: p.x, y: p.y - 0.05, z: p.z, rotation: rng.range(0, Math.PI * 2), scale: rng.range(0.85, 1.15), tint: rng.range(0.85, 1.1),
      }));
      const mesh = buildInstances(variant.geometry, this.palmMaterials, placements, `Kelapa (varian ${v + 1})`);
      mesh.userData.info = PALM_INFO;
      mesh.userData.solidGeometry = variant.solid; // bentuk untuk tumbukan kelapa (physics/Solids.js)
      this.group.add(mesh);
      for (const pl of placements) this.staticColliders.push({ x: pl.x, z: pl.z, r: 0.35 * pl.scale });
    });

    // Pohon rindang: daratan berumput.
    const treeSpots = this.scatter(16, { minH: 2.5, maxH: 16, minNy: 0.82, pathClear: 2.5, spacing: 5.5 }, placed);
    this.treeMaterials = VEGETATION_MATERIALS.tree();
    const treeVariants = [0, 1].map(() => createBroadleafGeometry(rng));
    treeVariants.forEach((variant, v) => {
      const spots = treeSpots.filter((_, i) => i % treeVariants.length === v);
      if (!spots.length) return;
      const placements = spots.map((p) => ({
        x: p.x, y: p.y - 0.1, z: p.z, rotation: rng.range(0, Math.PI * 2), scale: rng.range(0.8, 1.2), tint: rng.range(0.85, 1.1),
      }));
      const mesh = buildInstances(variant.geometry, this.treeMaterials, placements, `Pohon Rindang (varian ${v + 1})`);
      mesh.userData.info = TREE_INFO;
      mesh.userData.solidGeometry = variant.solid;
      this.group.add(mesh);
      for (const pl of placements) this.staticColliders.push({ x: pl.x, z: pl.z, r: 0.4 * pl.scale });
    });

    // Semak (sebagian berbunga)
    const bushSpots = this.scatter(34, { minH: 1.0, maxH: 16, minNy: 0.78, pathClear: 1.4, spacing: 2.4 }, placed);
    this.bushMaterials = VEGETATION_MATERIALS.bush();
    const bushVariants = [createBushGeometry(rng, false), createBushGeometry(rng, true)];
    bushVariants.forEach((variant, v) => {
      const spots = bushSpots.filter((_, i) => i % bushVariants.length === v);
      if (!spots.length) return;
      const placements = spots.map((p) => ({
        x: p.x, y: p.y - 0.15, z: p.z, rotation: rng.range(0, Math.PI * 2), scale: rng.range(0.7, 1.3), tint: rng.range(0.85, 1.15),
      }));
      const mesh = buildInstances(variant.geometry, this.bushMaterials, placements, `Semak (varian ${v + 1})`);
      mesh.userData.info = BUSH_INFO;
      this.group.add(mesh);
    });

    // Batu: di garis pantai (sebagian terendam) dan di lereng (boleh curam).
    const shoreRocks = this.scatter(12, { minH: -0.6, maxH: 0.6, minNy: 0.5, pathClear: 2.5, spacing: 4 }, placed);
    const landRocks = this.scatter(16, { minH: 1.0, maxH: 18, minNy: 0.55, pathClear: 2, spacing: 3.5 }, placed);
    const rockVariants = [0, 1, 2].map(() => createRockGeometry(rng));
    const rockSpots = [
      ...shoreRocks.map((p) => ({ ...p, scale: rng.range(1.0, 2.0) })), // sebagian menyembul dari air
      ...landRocks.map((p) => ({ ...p, scale: rng.range(0.5, 1.5) })),
    ];
    rockVariants.forEach((geometry, v) => {
      const spots = rockSpots.filter((_, i) => i % rockVariants.length === v);
      if (!spots.length) return;
      const placements = spots.map((p) => ({
        x: p.x, y: p.y - 0.25 * p.scale, z: p.z, rotation: rng.range(0, Math.PI * 2), tilt: rng.range(-0.2, 0.2), scale: p.scale, tint: rng.range(0.85, 1.1),
      }));
      const mesh = buildRockInstances(geometry, placements, `Batu (varian ${v + 1})`);
      mesh.userData.info = ROCK_INFO;
      mesh.userData.solidGeometry = geometry;
      this.group.add(mesh);
      for (const pl of placements) this.staticColliders.push({ x: pl.x, z: pl.z, r: 0.9 * pl.scale });
    });

    this.greenery = [...treeSpots, ...bushSpots, ...palmSpots];
    this.vegetationStats = {
      kelapa: palmSpots.length,
      pohon: treeSpots.length,
      semak: bushSpots.length,
      batu: rockSpots.length,
      ms: Math.round(performance.now() - t0),
    };
  }

  update(dt, ctx) {
    if (!ctx.paused) windUniforms.uTime.value += dt;
    for (const item of this.updatables) item.update(dt, ctx);
    this.syncLanternPosts(); // lentera bisa dipindah dengan gizmo
  }

  // Membuang geometri dan material milik pulau ini. Yang dipakai bersama (material cache,
  // geometri lentera, geometri Sprite bawaan three.js) dilewati; medan dibuang oleh Terrain.
  dispose() {
    this.group.traverse((obj) => {
      if (obj === this.terrain.mesh) return;
      if (obj.geometry && !obj.isSprite && !obj.geometry.userData.shared) obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      if (obj.customDepthMaterial) materials.push(obj.customDepthMaterial);
      for (const m of materials) if (!m.userData.shared) m.dispose();
      if (obj.isInstancedMesh) obj.dispose(); // melepas buffer matriks dan warna instance
    });
    this.terrain.dispose();
  }
}
