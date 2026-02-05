import * as THREE from "three";
import { Hands } from "@mediapipe/hands";
import { Camera } from "@mediapipe/camera_utils";

const canvas = document.getElementById("c") as HTMLCanvasElement;
const video = document.getElementById("v") as HTMLVideoElement;
const startBtn = document.getElementById("start") as HTMLButtonElement;

// -------------------- Three.js Setup --------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
const camera3 = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);
camera3.position.z = 10; 

// -------------------- 1. TEXTURE LOADER & LIGHTING --------------------
const loader = new THREE.TextureLoader();

// Add a strong light source from the Sun's position
const sunLight = new THREE.PointLight(0xffffff, 3, 300);
sunLight.position.set(0, 0, -20);
scene.add(sunLight);
scene.add(new THREE.AmbientLight(0x222222)); // Subtle light so dark sides aren't pitch black

// -------------------- 2. DETAILED SOLAR SYSTEM --------------------
const planets: { group: THREE.Group, mesh: THREE.Mesh }[] = [];

const planetData = [
  { name: "Mercury", dist: 8, size: 0.5, speed: 0.6, tex: 'https://threejs.org/examples/textures/planets/moon_1024.jpg' },
  { name: "Earth", dist: 14, size: 1.0, speed: 0.3, tex: 'https://threejs.org/examples/textures/planets/earth_atmos_2048.jpg' },
  { name: "Mars", dist: 20, size: 0.8, speed: 0.2, tex: 'https://threejs.org/examples/textures/planets/mars_1k_color.jpg' },
];

// Create the Sun with a glowing texture
const sunGeo = new THREE.SphereGeometry(4, 32, 32);
const sunMat = new THREE.MeshBasicMaterial({ 
  map: loader.load('https://threejs.org/examples/textures/lava/lavatile.jpg'),
});
const sun = new THREE.Mesh(sunGeo, sunMat);
sun.position.z = -25;
scene.add(sun);

planetData.forEach(data => {
  const orbitGroup = new THREE.Group();
  orbitGroup.position.z = -25;
  
  const geo = new THREE.SphereGeometry(data.size, 32, 32);
  const mat = new THREE.MeshStandardMaterial({ 
    map: loader.load(data.tex),
    roughness: 0.8,
  });
  
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.x = data.dist;
  
  orbitGroup.add(mesh);
  scene.add(orbitGroup);
  planets.push({ group: orbitGroup, mesh: mesh });
});

// Add Saturn with Rings
const saturnOrbit = new THREE.Group();
saturnOrbit.position.z = -25;
const saturnMesh = new THREE.Mesh(
  new THREE.SphereGeometry(1.5, 32, 32),
  new THREE.MeshStandardMaterial({ color: 0xe2bf7d })
);
saturnMesh.position.x = 28;

// Create Saturn's Rings
const ringGeo = new THREE.RingGeometry(2, 3.5, 64);
const ringMat = new THREE.MeshBasicMaterial({ 
  color: 0x998877, 
  side: THREE.DoubleSide, 
  transparent: true, 
  opacity: 0.6 
});
const rings = new THREE.Mesh(ringGeo, ringMat);
rings.rotation.x = Math.PI / 2.5;
saturnMesh.add(rings); // Attach rings to Saturn

saturnOrbit.add(saturnMesh);
scene.add(saturnOrbit);
planets.push({ group: saturnOrbit, mesh: saturnMesh });

// -------------------- 3. PARTICLES & HAND LOGIC (Throw Physics) --------------------
const P_COUNT = 3000;
const pPos = new Float32Array(P_COUNT * 3);
const pVel = new Float32Array(P_COUNT * 3);
const pMass = new Float32Array(P_COUNT);

for (let i = 0; i < P_COUNT; i++) {
  const i3 = i * 3;
  pPos[i3] = (Math.random() - 0.5) * 5;
  pPos[i3+1] = (Math.random() - 0.5) * 5;
  pMass[i] = 0.05 + Math.random() * 0.1; 
}

const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
const pMat = new THREE.PointsMaterial({
  size: 0.08,
  color: 0x00f2ff,
  transparent: true,
  opacity: 0.8,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const particles = new THREE.Points(pGeo, pMat);
scene.add(particles);

let handActive = false;
const handTarget = new THREE.Vector3(0, 0, 0);
const lastHandPos = new THREE.Vector3(0, 0, 0);
const handVelocity = new THREE.Vector3(0, 0, 0);
let fist = 0, fistTarget = 0, wasFist = false;

function landmarkToWorld(x: number, y: number) {
  const ndcX = (1 - x) * 2 - 1; 
  const ndcY = -(y * 2 - 1);
  const vector = new THREE.Vector3(ndcX, ndcY, 0.5);
  vector.unproject(camera3);
  const dir = vector.sub(camera3.position).normalize();
  const distance = -camera3.position.z / dir.z;
  return camera3.position.clone().add(dir.multiplyScalar(distance));
}

const hands = new Hands({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}` });
hands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.5 });

let isProcessing = false;
hands.onResults((res) => {
  isProcessing = false;
  if (res.multiHandLandmarks?.length > 0) {
    handActive = true;
    const worldPos = landmarkToWorld(res.multiHandLandmarks[0][9].x, res.multiHandLandmarks[0][9].y);
    handVelocity.subVectors(worldPos, lastHandPos);
    lastHandPos.copy(worldPos);
    handTarget.copy(worldPos);
    const dist = Math.hypot(res.multiHandLandmarks[0][4].x - res.multiHandLandmarks[0][20].x, res.multiHandLandmarks[0][4].y - res.multiHandLandmarks[0][20].y);
    fistTarget = dist < 0.12 ? 1 : 0;
  } else { handActive = false; }
});

const cam = new Camera(video, {
  onFrame: async () => { if (!isProcessing && video.videoWidth > 0) { isProcessing = true; await hands.send({ image: video }); } },
  width: 640, height: 480,
});

// -------------------- 4. ANIMATION LOOP --------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const time = clock.elapsedTime;

  // Orbit and Self-Rotation
  planets.forEach((p, i) => {
    const speed = planetData[i]?.speed || 0.1;
    p.group.rotation.y += speed * dt;
    p.mesh.rotation.y += 0.5 * dt; // Rotate the planet itself
  });
  sun.rotation.y += 0.2 * dt;

  fist = THREE.MathUtils.lerp(fist, fistTarget, 0.15);
  const released = wasFist && (fist < 0.3);
  const posAttr = pGeo.attributes.position as THREE.BufferAttribute;
  const positions = posAttr.array as Float32Array;

for (let i = 0; i < P_COUNT; i++) {
    const i3 = i * 3;

    // 1. Calculate Target (Do this FIRST)
    // Adding noise here prevents them from forming a single thin line
    const noiseX = Math.sin(time * 2 + i) * 0.25;
    const noiseY = Math.cos(time * 2 + i) * 0.25;
    
    let tx = handActive ? handTarget.x + noiseX : Math.sin(time + i * 0.1) * 3;
    let ty = handActive ? handTarget.y + noiseY : Math.cos(time + i * 0.1) * 3;
    let tz = handActive ? handTarget.z : 0;

    // 2. Handle the Throw (Instant boost)
    if (released) {
      pVel[i3] += handVelocity.x * 120;
      pVel[i3+1] += handVelocity.y * 120;
      pVel[i3+2] += handVelocity.z * 120;
    }

    // 3. Physics Settings (The "Trail" Logic)
    // Higher friction (0.96) = Longer trail
    // Lower pull (pMass * 3.0) = More "floaty" follow
    const friction = 0.96; 
    const pull = fist > 0.5 ? 2.5 : pMass[i] * 3.0; 

    // 4. Update Velocity
    pVel[i3] = (pVel[i3] + (tx - positions[i3]) * pull) * friction;
    pVel[i3+1] = (pVel[i3+1] + (ty - positions[i3+1]) * pull) * friction;
    pVel[i3+2] = (pVel[i3+2] + (tz - positions[i3+2]) * pull) * friction;

    // 5. Apply to Position
    positions[i3] += pVel[i3] * dt;
    positions[i3+1] += pVel[i3+1] * dt;
    positions[i3+2] += pVel[i3+2] * dt;
}
  wasFist = fist > 0.7;
  posAttr.needsUpdate = true;
  renderer.render(scene, camera3);
}

startBtn.addEventListener("click", () => {
  cam.start();
  animate();
  startBtn.style.display = "none";
});