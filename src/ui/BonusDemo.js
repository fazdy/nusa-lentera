import * as THREE from 'three';
import { COCONUT } from '../physics/Coconuts.js';
import { GRAVITY } from '../physics/CharacterMotor.js';
import { SHOW_LENGTH } from '../fx/Fireworks.js';

// Peragaan bonus: satu klik di panel memperlihatkan satu fitur bonus dalam waktu kurang dari 30 detik,
// dengan keterangan tekniknya di kiri atas layar.
//
// Setiap peragaan = daftar langkah [detik, fungsi]. Waktunya dihitung di loop animasi, bukan setTimeout, jadi
// ikut berhenti saat animasi dijeda atau bantuan dibuka, dan tidak ada langkah yang tertinggal bila pengguna
// memulai peragaan lain di tengah jalan. Pengaturan yang diubah peragaan (cuaca, material gong, pulau)
// dikembalikan oleh end(); jam dan posisi kamera dibiarkan supaya pengguna bisa melanjutkan dari sana.

const V3 = THREE.Vector3;
const rand = (min, max) => min + Math.random() * (max - min);

// Kecepatan awal supaya benda dari titik a tiba di titik b setelah t detik (gerak parabola tanpa hambatan):
//   b = a + v₀·t − ½·g·t²·ŷ   →   v₀ = (b − a)/t + ½·g·t·ŷ
export function ballisticVelocity(a, b, t) {
  const v = b.clone().sub(a).divideScalar(t);
  v.y += 0.5 * GRAVITY * t;
  return v;
}

// Titik pandang di sekeliling target (jarak mendatar distance, rise m di atasnya) yang garis pandangnya paling
// bebas dari bangunan, batang pohon, dan bukit. 24 arah dinilai; nilai terkecil dipilih.
function clearView(app, target, distance, rise) {
  const { terrain, island, rig } = app;
  let best = null;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const p = new V3(target.x + Math.cos(a) * distance, 0, target.z + Math.sin(a) * distance);
    p.y = Math.max(target.y + rise, Math.max(terrain.heightAt(p.x, p.z), 0) + 1.6);
    let blocked = rig.obstacleHit(p, target) < 1 ? 20 : 0;
    for (const c of island.staticColliders) {
      // Jarak mendatar batang ke ruas garis pandang; tajuk pohon di dekat kamera juga mengganggu.
      const t = THREE.MathUtils.clamp(((c.x - p.x) * (target.x - p.x) + (c.z - p.z) * (target.z - p.z)) / distance ** 2, 0, 0.8);
      const d = Math.hypot(p.x + (target.x - p.x) * t - c.x, p.z + (target.z - p.z) * t - c.z);
      blocked += Math.max(0, 3.2 - d);
    }
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      const x = THREE.MathUtils.lerp(p.x, target.x, t);
      const z = THREE.MathUtils.lerp(p.z, target.z, t);
      blocked += 4 * Math.max(0, terrain.heightAt(x, z) + 0.6 - THREE.MathUtils.lerp(p.y, target.y, t));
    }
    if (!best || blocked < best.blocked) best = { position: p, blocked };
  }
  return best.position;
}

// Titik di ujung jalan pantai: origin, arah ke laut (f), dan arah ke samping (s).
function beach(app) {
  const { coast, villageForward: f } = app.terrain.landmarks;
  const at = (ahead, side, height) => {
    const x = coast.x + f.x * ahead - f.y * side;
    const z = coast.z + f.y * ahead + f.x * side;
    return new V3(x, Math.max(app.terrain.heightAt(x, z), 0) + height, z);
  };
  return at;
}

// Pantai barat: matahari terbenam di arah −x, jadi dari sini tampak di atas laut lepas. Kamera berdiri 9 m dari
// garis air supaya buih pantai ikut masuk bingkai. Dipilih tempat yang bagian tengah pandangannya bebas dari pohon.
function westShore(app) {
  const { terrain, island, rig } = app;
  let best = null;
  for (let z = -45; z <= 60; z += 3) {
    let x = -100;
    while (x < 0 && terrain.heightAt(x, z) < 0) x += 0.5;
    if (x >= 0) continue;
    const p = new V3(x + 9, 0, z);
    p.y = Math.max(terrain.heightAt(p.x, p.z), 0) + 2.6;
    const open = [10, 25, 50].every((d) => terrain.heightAt(x - d, z - d * 0.1) < -0.2); // laut, bukan teluk
    let blocked = (open ? 0 : 50) + (rig.obstacleHit(p, new V3(x - 4, 1, z)) < 1 ? 20 : 0);
    for (const c of island.staticColliders) {
      const ahead = p.x - c.x;
      if (ahead > -3 && Math.abs(c.z - p.z) < 2.5 + Math.max(0, ahead) * 0.35) blocked++;
    }
    const score = blocked + Math.abs(z) * 0.01;
    if (!best || score < best.score) best = { p, score };
  }
  return best.p;
}

// Hujan menutupi langit, bintang, dan kunang-kunang, jadi dihentikan sebelum peragaan yang membutuhkannya.
function clearWeather(app) {
  if (app.weather.raining) app.weather.toggleRain();
}

const DEMOS = [
  {
    id: 'laut',
    label: 'Shader: laut dan langit',
    length: 21,
    build: (app, demo) => {
      const eye = westShore(app);
      return {
        steps: [
          [0, () => {
            clearWeather(app);
            app.dayNight.setHour(15);
            app.rig.flyTo(eye, eye.clone().add(new V3(-14, -1.4, -1.4)));
            demo.say('Shader laut: 4 gelombang di vertex shader, pantulan langit (Fresnel), dan buih pantai.', 5);
          }],
          [5, () => {
            app.dayNight.glideTo(17.75, 4);
            demo.say('Kilau matahari di laut: Blinn-Phong, (N·H)^260. Warna langit berubah menurut arah pandang.', 7);
          }],
          [12, () => {
            app.dayNight.glideTo(20.5, 4);
            app.rig.flyTo(eye, eye.clone().add(new V3(-14, 3.6, -1.4)), { lookUp: true });
            demo.say('Malam: bintang prosedural yang berkelip, dihitung di fragment shader langit.', 8);
          }],
        ],
      };
    },
  },
  {
    id: 'phong',
    label: 'Shader: Phong pada gong',
    length: 18,
    build: (app, demo) => {
      const { ka, kd, ks } = app.phong;
      const set = (values) => app.island.gong.setPhong({ ...app.phong, ...values });
      return {
        steps: [
          [0, () => {
            clearWeather(app);
            // Jam dipilih supaya matahari berada di depan muka gong: pagi di timur (+x), sore di barat (−x).
            const facing = Math.sin(app.island.gong.group.rotation.y);
            app.dayNight.setHour(facing > 0 ? 9 : 15);
            app.viewGong();
            set({ kd: 0, ks: 0 });
            demo.say('Phong 1/4. Ambient saja: I = ka·ia. Bentuknya terlihat datar.', 4);
          }],
          [4, () => {
            set({ ks: 0 });
            demo.say('Phong 2/4. Ditambah difus: kd·(N·L)·id. Lengkungan gong mulai terlihat.', 4);
          }],
          [8, () => {
            set({ ks: Math.max(ks, 0.6), alpha: 8 });
            demo.say('Phong 3/4. Ditambah spekular: ks·(R·V)^α dengan α = 8, sorotnya lebar.', 4);
          }],
          [12, () => {
            set({ ka, kd, ks: 1, alpha: 160 });
            demo.say('Phong 4/4. α = 160: sorotnya kecil dan tajam seperti logam mengilap.', 4);
          }],
          [16, () => {
            set({});
            app.island.gong.strike(1);
          }],
        ],
        end: () => set({}), // kembali ke nilai di panel
      };
    },
  },
  {
    id: 'hujan',
    label: 'Partikel: hujan',
    length: 16,
    build: (app, demo) => {
      const at = beach(app);
      const wasRaining = app.weather.raining;
      return {
        steps: [
          [0, () => {
            app.dayNight.setHour(16.5);
            app.rig.flyTo(at(-6, 2.5, 2.9), at(8, -1, 0.4));
            if (!wasRaining) app.weather.setPreset('Hujan');
            demo.say(`${app.rain.max.toLocaleString('id-ID')} tetes dalam satu draw call; posisinya dihitung di vertex shader.`, 7);
          }],
          [7, () => demo.say('Cipratan di pasir dan riak di laut juga dihitung di GPU. Langit ikut mendung.', 8)],
        ],
        end: () => {
          if (!wasRaining) clearWeather(app);
        },
      };
    },
  },
  {
    id: 'kunang',
    label: 'Partikel: kunang-kunang',
    length: 15,
    build: (app, demo) => {
      // Kelompok yang paling banyak tetangganya.
      const { groups } = app.fireflies;
      const crowd = (g) => groups.filter((o) => Math.hypot(o.x - g.x, o.z - g.z) < 12).length;
      const group = groups.reduce((a, b) => (crowd(b) > crowd(a) ? b : a));
      const target = new V3(group.x, group.y + 1.5, group.z);
      return {
        steps: [
          [0, () => {
            clearWeather(app);
            app.dayNight.setHour(20.5);
            app.rig.flyTo(clearView(app, target, 10, 2.2), target);
            demo.say(`${app.fireflies.count} titik aditif. Geraknya jumlah sinus (Lissajous) di vertex shader.`, 7);
          }],
          [7, () => demo.say('Satu kelompok berkedip hampir serempak, dan menyingkir bila Penjaga mendekat.', 7)],
        ],
      };
    },
  },
  {
    id: 'kembang',
    label: 'Partikel: kembang api',
    length: SHOW_LENGTH + 1.5,
    build: (app, demo) => ({
      steps: [
        [0, () => {
          clearWeather(app);
          app.startFireworks({ fly: true });
          demo.say('Roket diluncurkan dengan v₀ = √(2·g·Δh), jadi pecah tepat di puncak lintasannya.', 6);
        }],
        [6, () => demo.say('Setiap bintang punya gravitasi dan hambatan udara; cahayanya terpantul di laut.', 7)],
      ],
    }),
  },
  {
    id: 'atap',
    label: 'Fisika: kelapa ke atap',
    length: 14,
    build: (app, demo) => {
      // Rumah yang paling leluasa dilihat dari sisi terasnya (+z lokal).
      const houses = app.island.selectables.filter((o) => o.userData.roofStats);
      const views = houses.map((house) => {
        house.updateWorldMatrix(true, true);
        const target = house.localToWorld(new V3(0, 2.6, 2));
        const options = [-1, 1].map((side) => house.localToWorld(new V3(5 * side, 4.6, 10)));
        const free = options.find((p) => app.rig.obstacleHit(p, target) >= 1);
        return { house, target, position: free ?? options[0], free: !!free };
      });
      const { house, target, position } = views.find((v) => v.free) ?? views[0];
      const toss = (i) => () => {
        const from = house.localToWorld(new V3(rand(-1, 1), 1.4, 5.5));
        const to = house.localToWorld(new V3(-2.2 + (i % 4) * 1.4 + rand(-0.3, 0.3), 4.5, rand(0.4, 1)));
        app.coconuts.spawn(from, ballisticVelocity(from, to, 1), new V3(rand(-8, 8), 0, rand(-8, 8)));
      };
      return {
        steps: [
          [0, () => {
            if (app.ctx.night > 0.3) app.dayNight.setHour(9);
            app.rig.flyTo(position, target);
            demo.say('Tumbukan bola dengan segitiga mesh rumah: titik terdekat, normal, dan kedalaman.', 6);
          }],
          ...Array.from({ length: 8 }, (_, i) => [1.8 + i * 0.6, toss(i)]),
          [6.8, () => demo.say(`Pantulan v′ = v − (1 + e)(v·n)n dengan e = ${String(COCONUT.restitution).replace('.', ',')}, lalu gesekan dan menggelinding.`, 7)],
        ],
      };
    },
  },
  {
    id: 'apung',
    label: 'Fisika: kelapa ke laut',
    length: 15,
    build: (app, demo) => {
      const at = beach(app);
      const boat = app.island.boat.group.position;
      const toss = (i) => () => {
        const from = at(-1.5, rand(-1, 1), 1.6);
        // Dua kelapa diarahkan ke perahu, sisanya ke laut di sekitarnya.
        const to = i % 3 === 2 ? new V3(boat.x + rand(-0.4, 0.4), 1.2, boat.z) : at(rand(7, 11), rand(-4, 4), 0).setY(0);
        app.coconuts.spawn(from, ballisticVelocity(from, to, 1.25), new V3(rand(-6, 6), 0, rand(-6, 6)));
      };
      return {
        steps: [
          [0, () => {
            if (app.ctx.night > 0.3) app.dayNight.setHour(9);
            const target = new V3(boat.x, 0.8, boat.z).lerp(at(8, 0, 0.4), 0.5);
            app.rig.flyTo(at(-2, 4, 3.4), target);
            demo.say('Gaya apung Archimedes sebanding bagian yang tercelup: a = 2g·f, f = 0..1.', 6);
          }],
          ...Array.from({ length: 6 }, (_, i) => [1.8 + i * 0.7, toss(i)]),
          [6.5, () => demo.say('Kelapa mengapung setengah tenggelam, mengikuti gelombang yang sama dengan shader laut.', 8)],
        ],
      };
    },
  },
  {
    id: 'pulau',
    label: 'Prosedural: pulau baru',
    length: 14,
    build: (app, demo) => {
      const { seed } = app;
      const lit = app.island.lanterns.map((l) => l.lit);
      const beam = app.island.lighthouse.active;
      const other = () => app.regenerate(Math.floor(Math.random() * 100000), { demo: true });
      // Kembali ke pulau semula beserta lentera yang sudah dinyalakan pemain.
      const back = () => {
        app.regenerate(seed, { demo: true });
        app.island.lanterns.forEach((l, i) => lit[i] && l.ignite());
        app.quest.setLanterns(app.island.lanterns);
        app.island.lighthouse.setActive(beam);
      };
      return {
        steps: [
          [0, () => {
            const { camera, focus } = app.rig.tour.stations[0]; // pandangan luas
            if (app.ctx.night > 0.3) app.dayNight.setHour(9);
            app.rig.flyTo(camera, focus);
            demo.say('Medan (noise fBm), jalan, desa, dan vegetasi dibangkitkan dari satu angka seed.', 3);
          }],
          [3, other],
          [6.5, other],
          [10, () => {
            back();
            demo.say(`Kembali ke seed ${seed}: seed yang sama selalu menghasilkan pulau yang sama.`, 4);
          }],
        ],
        end: () => {
          if (app.seed !== seed) back();
        },
      };
    },
  },
  {
    id: 'misi',
    label: 'Misi: 8 lentera menyala',
    length: 22,
    build: (app, demo) => {
      const { villageForward: f } = app.terrain.landmarks;
      const { villageCenter: vc, villageHeight: vh } = app.terrain;
      return {
        steps: [
          [0, () => {
            clearWeather(app);
            if (app.quest.completed) app.resetQuest();
            app.dayNight.setHour(18.4);
            app.rig.flyTo(new V3(vc.x + f.x * 40 + f.y * 14, vh + 24, vc.y + f.y * 40 - f.x * 14), new V3(vc.x, vh + 1, vc.y));
          }],
          ...Array.from({ length: 8 }, (_, i) => [
            1.8 + i * 0.55,
            () => {
              const unlit = app.island.lanterns.find((l) => !l.lit);
              if (unlit) app.quest.ignite(unlit);
              if (app.celebration) app.celebration.fly = true; // kamera ikut ke mercusuar walau bukan Mode Penjaga
            },
          ]),
        ],
      };
    },
  },
];

export const DEMO_LIST = DEMOS.map(({ id, label }) => ({ id, label }));

export class BonusDemo {
  constructor(app) {
    this.app = app;
    this.current = null; // { id, length, steps, end, t, next }
  }

  start(id) {
    const { app } = this;
    this.stop();
    app.ctx.paused = false;
    app.deselect();
    const demo = DEMOS.find((d) => d.id === id);
    this.current = { id, length: demo.length, t: 0, next: 0, ...demo.build(app, this) };
    this.update(0);
  }

  // Keterangan teknik di kiri atas. seconds = lama tampil.
  say(text, seconds) {
    this.app.hud.toast(text, seconds * 1000);
  }

  update(dt) {
    const c = this.current;
    if (!c) return;
    c.t += dt;
    while (this.current === c && c.next < c.steps.length && c.steps[c.next][0] <= c.t) c.steps[c.next++][1]();
    if (this.current === c && c.t >= c.length) this.stop();
  }

  stop() {
    const c = this.current;
    if (!c) return;
    this.current = null;
    c.end?.();
  }
}
