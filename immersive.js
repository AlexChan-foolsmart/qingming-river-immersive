import * as THREE from "./assets/vendor/three/build/three.module.js";
import { GLTFLoader } from "./assets/vendor/three/examples/jsm/loaders/GLTFLoader.js";

const canvas = document.querySelector("#world");
const intro = document.querySelector("#intro");
const loading = document.querySelector("#loading");
const locationLabel = document.querySelector("#locationLabel");
const compassNeedle = document.querySelector("#compassNeedle");
const tourButton = document.querySelector("#tourButton");
const encounter = document.querySelector("#encounter");
const encounterTitle = document.querySelector("#encounterTitle");
const encounterBody = document.querySelector("#encounterBody");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd4c39e);
scene.fog = new THREE.FogExp2(0xd4c39e, 0.018);

const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 170);
camera.rotation.order = "YXZ";

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;

const timer = new THREE.Timer();
timer.connect(document);
const interactiveMeshes = [];
const animatedActors = [];
const heroLods = [];
const movingKeys = new Set();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const gltfLoader = new GLTFLoader();

const state = {
  entered: false,
  looking: false,
  pointerId: null,
  lastX: 0,
  lastY: 0,
  pointerTravel: 0,
  yaw: 0,
  pitch: 0,
  autoTour: false,
  tourTime: 0,
};

const palette = {
  ink: 0x30291d,
  wood: 0x725638,
  darkWood: 0x44321f,
  plaster: 0xcbb98e,
  tile: 0x4b5048,
  river: 0x708e88,
  bank: 0x9a8a61,
  purple: 0x4634a8,
  purpleDark: 0x2f2475,
  green: 0x62c65a,
  white: 0xe7dfcf,
  robeBlue: 0x4f6574,
  cattle: 0x66503b,
};

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.88,
    metalness: 0,
    flatShading: true,
    ...options,
  });
}

const materials = Object.fromEntries(Object.entries(palette).map(([key, value]) => [key, material(value)]));

function mesh(geometry, meshMaterial, { cast = true, receive = true } = {}) {
  const item = new THREE.Mesh(geometry, meshMaterial);
  item.castShadow = cast;
  item.receiveShadow = receive;
  return item;
}

const hemi = new THREE.HemisphereLight(0xf3e7c8, 0x4b4331, 2.25);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe2ad, 3.2);
sun.position.set(-18, 28, 16);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
sun.shadow.camera.left = -42;
sun.shadow.camera.right = 42;
sun.shadow.camera.top = 42;
sun.shadow.camera.bottom = -42;
sun.shadow.bias = -0.0004;
scene.add(sun);

function makePaperTexture() {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext("2d");
  context.fillStyle = "#b4a373";
  context.fillRect(0, 0, 256, 256);
  const imageData = context.getImageData(0, 0, 256, 256);
  for (let i = 0; i < imageData.data.length; i += 4) {
    const noise = (Math.random() - 0.5) * 18;
    imageData.data[i] += noise;
    imageData.data[i + 1] += noise;
    imageData.data[i + 2] += noise;
  }
  context.putImageData(imageData, 0, 0);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(14, 10);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const groundMaterial = material(0xa99a6f, { map: makePaperTexture() });
const ground = mesh(new THREE.PlaneGeometry(92, 70), groundMaterial, { cast: false });
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.08;
scene.add(ground);

const riverGeometry = new THREE.PlaneGeometry(92, 17, 64, 12);
const riverPositions = riverGeometry.attributes.position;
const riverBase = new Float32Array(riverPositions.array);
const riverMaterial = material(palette.river, {
  transparent: true,
  opacity: 0.86,
  roughness: 0.38,
});
const river = mesh(riverGeometry, riverMaterial, { cast: false, receive: true });
river.rotation.x = -Math.PI / 2;
river.position.y = 0.05;
scene.add(river);

function addBank(z) {
  const bank = mesh(new THREE.BoxGeometry(92, 0.65, 5), materials.bank, { cast: false });
  bank.position.set(0, 0.2, z);
  scene.add(bank);
}

addBank(11.1);
addBank(-11.1);

function addBeamBetween(start, end, radius, beamMaterial, parent) {
  const direction = new THREE.Vector3().subVectors(end, start);
  const beam = mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 6), beamMaterial);
  beam.position.copy(start).add(end).multiplyScalar(0.5);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  parent.add(beam);
  return beam;
}

function bridgeHeight(z) {
  const normalized = THREE.MathUtils.clamp(z / 12, -1, 1);
  return 1.05 + 4.25 * (1 - normalized * normalized);
}

function makeBridge() {
  const bridge = new THREE.Group();
  const segments = 18;
  const step = 24 / segments;
  const points = [];

  for (let index = 0; index < segments; index += 1) {
    const z = -12 + step * (index + 0.5);
    const nextZ = z + step * 0.5;
    const previousZ = z - step * 0.5;
    const y = bridgeHeight(z);
    const slope = (bridgeHeight(nextZ) - bridgeHeight(previousZ)) / step;
    const deck = mesh(new THREE.BoxGeometry(6.6, 0.52, step + 0.08), materials.wood);
    deck.position.set(0, y, z);
    deck.rotation.x = Math.atan(slope);
    bridge.add(deck);
    points.push(new THREE.Vector3(0, y + 0.3, z));
  }

  for (const side of [-1, 1]) {
    const railPoints = [];
    for (let z = -12; z <= 12.01; z += 2) {
      const y = bridgeHeight(z);
      const post = mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.65, 6), materials.darkWood);
      post.position.set(side * 3.05, y + 0.8, z);
      bridge.add(post);
      railPoints.push(new THREE.Vector3(side * 3.05, y + 1.38, z));
    }
    for (let index = 0; index < railPoints.length - 1; index += 1) {
      addBeamBetween(railPoints[index], railPoints[index + 1], 0.095, materials.darkWood, bridge);
    }
  }

  for (const side of [-1, 1]) {
    const archPoints = [];
    for (let z = -11; z <= 11; z += 1.4) {
      archPoints.push(new THREE.Vector3(side * 2.45, bridgeHeight(z) - 0.45, z));
    }
    for (let index = 0; index < archPoints.length - 1; index += 1) {
      addBeamBetween(archPoints[index], archPoints[index + 1], 0.18, materials.darkWood, bridge);
    }
  }

  bridge.userData.points = points;
  scene.add(bridge);
}

makeBridge();

function makeHouse(x, z, width, depth, height, roofColor = palette.tile) {
  const house = new THREE.Group();
  const base = mesh(new THREE.BoxGeometry(width, height, depth), materials.plaster);
  base.position.y = height / 2;
  house.add(base);

  const roof = mesh(
    new THREE.ConeGeometry(Math.max(width, depth) * 0.78, 1.65, 4),
    material(roofColor),
  );
  roof.position.y = height + 0.72;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.15, 1, depth / width);
  house.add(roof);

  const door = mesh(new THREE.BoxGeometry(width * 0.22, height * 0.58, 0.08), materials.darkWood);
  door.position.set(0, height * 0.29, depth / 2 + 0.05);
  house.add(door);

  const beamTop = mesh(new THREE.BoxGeometry(width * 0.9, 0.12, 0.12), materials.darkWood);
  beamTop.position.set(0, height * 0.78, depth / 2 + 0.08);
  house.add(beamTop);

  house.position.set(x, 0, z);
  scene.add(house);
  return house;
}

[
  [-30, 21, 8, 6, 5.2], [-19, 24, 7, 5, 4.3], [-8, 25, 9, 6, 5.6],
  [9, 25, 8, 5, 4.8], [21, 23, 7, 6, 5.4], [32, 21, 8, 5, 4.4],
  [-28, -22, 8, 5, 5], [-16, -24, 7, 5, 4.5], [13, -25, 9, 6, 5.5], [28, -21, 8, 5, 4.8],
].forEach((house) => makeHouse(...house));

function makeStall(x, z, rotation = 0) {
  const stall = new THREE.Group();
  for (const px of [-1.5, 1.5]) {
    for (const pz of [-0.75, 0.75]) {
      const post = mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.8, 6), materials.darkWood);
      post.position.set(px, 1.4, pz);
      stall.add(post);
    }
  }
  const table = mesh(new THREE.BoxGeometry(3.4, 0.18, 1.7), materials.wood);
  table.position.y = 0.82;
  stall.add(table);
  const awning = mesh(new THREE.BoxGeometry(3.8, 0.12, 2.25), material(0x9e7846));
  awning.position.y = 2.72;
  awning.rotation.z = -0.04;
  stall.add(awning);
  stall.position.set(x, 0, z);
  stall.rotation.y = rotation;
  scene.add(stall);
}

makeStall(-13, 15.2, 0.08);
makeStall(-4.5, 16.8, -0.1);
makeStall(7.5, 16.2, 0.08);
makeStall(18, 15.8, -0.06);

function makeTree(x, z, scale = 1) {
  const tree = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.18, 0.3, 3.7, 7), materials.darkWood);
  trunk.position.y = 1.85;
  tree.add(trunk);
  const crownMaterial = material(0x667252);
  for (const offset of [[0, 4.1, 0], [-0.7, 3.6, 0.2], [0.75, 3.7, -0.15]]) {
    const crown = mesh(new THREE.IcosahedronGeometry(1.25, 1), crownMaterial);
    crown.position.set(...offset);
    tree.add(crown);
  }
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);
  scene.add(tree);
}

[[-36, 16, 1.2], [34, 15, 1.15], [-35, -17, 1.35], [35, -18, 1.2], [3, -19, 0.9]].forEach((tree) => makeTree(...tree));

function makeBoat(x, z, rotation = 0) {
  const boat = new THREE.Group();
  const hullGeometry = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    -3, 0, -0.9, 3, 0, -0.9, 2.4, 0, 0.9, -2.4, 0, 0.9,
    -2.1, -0.65, -0.55, 2.1, -0.65, -0.55, 1.7, -0.65, 0.55, -1.7, -0.65, 0.55,
  ]);
  hullGeometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  hullGeometry.setIndex([
    0, 1, 4, 1, 5, 4, 1, 2, 5, 2, 6, 5, 2, 3, 6, 3, 7, 6,
    3, 0, 7, 0, 4, 7, 4, 5, 7, 5, 6, 7,
  ]);
  hullGeometry.computeVertexNormals();
  const hull = mesh(hullGeometry, materials.darkWood);
  boat.add(hull);
  const deck = mesh(new THREE.BoxGeometry(3.4, 0.12, 1.15), materials.wood);
  deck.position.y = 0.08;
  boat.add(deck);
  boat.position.set(x, 0.55, z);
  boat.rotation.y = rotation;
  scene.add(boat);
  animatedActors.push({ group: boat, baseY: boat.position.y, phase: Math.random() * 6, type: "boat" });
  return boat;
}

makeBoat(-18, 3, 0.08);
makeBoat(17, -3.5, Math.PI + 0.1);
makeBoat(31, 4, -0.08);

function registerActor(group, info) {
  group.userData.actorInfo = info;
  group.traverse((child) => {
    if (child.isMesh) {
      child.userData.actorRoot = group;
      interactiveMeshes.push(child);
    }
  });
}

const labelMaterials = new Map();

function getLabelMaterial(text, color, fontSize = 88) {
  const key = `${text}-${color}-${fontSize}`;
  if (labelMaterials.has(key)) return labelMaterials.get(key);

  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = text.length === 1 ? 192 : 512;
  labelCanvas.height = 192;
  const context = labelCanvas.getContext("2d");
  context.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
  context.fillStyle = color;
  context.font = `800 ${fontSize}px ui-rounded, Arial Rounded MT Bold, system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, labelCanvas.width / 2, labelCanvas.height / 2 + 3);

  const texture = new THREE.CanvasTexture(labelCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const labelMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.08,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  labelMaterials.set(key, labelMaterial);
  return labelMaterial;
}

function makeLabel(text, color, width, height, fontSize) {
  return mesh(
    new THREE.PlaneGeometry(width, height),
    getLabelMaterial(text, color, fontSize),
    { cast: false, receive: false },
  );
}

function makeVisorGeometry() {
  const visorShape = new THREE.Shape();
  visorShape.moveTo(-0.64, 0.2);
  visorShape.lineTo(-0.7, 0.03);
  visorShape.lineTo(-0.54, -0.25);
  visorShape.lineTo(-0.12, -0.22);
  visorShape.lineTo(0, -0.09);
  visorShape.lineTo(0.12, -0.22);
  visorShape.lineTo(0.54, -0.25);
  visorShape.lineTo(0.7, 0.03);
  visorShape.lineTo(0.64, 0.2);
  visorShape.lineTo(0.14, 0.17);
  visorShape.lineTo(0, 0.08);
  visorShape.lineTo(-0.14, 0.17);
  visorShape.closePath();
  const geometry = new THREE.ExtrudeGeometry(visorShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    curveSegments: 2,
  });
  geometry.translate(0, 0, -0.055);
  return geometry;
}

function makeCapeGeometry() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -0.48, 0.42, 0,
    0.48, 0.42, 0,
    0.82, -0.66, -0.16,
    -0.72, -0.66, -0.12,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

const visorGeometry = makeVisorGeometry();
const capeGeometry = makeCapeGeometry();

function makeMascot(x, z, rotation, role, colors = {}) {
  const character = new THREE.Group();
  const robeMaterial = material(colors.robe ?? palette.purple);

  const capePivot = new THREE.Group();
  capePivot.position.set(0, 1.25, -0.5);
  const cape = mesh(capeGeometry, material(palette.purpleDark, { side: THREE.DoubleSide }));
  capePivot.add(cape);
  character.add(capePivot);

  const shortsMaterial = material(colors.shorts ?? palette.purpleDark);
  for (const side of [-1, 1]) {
    const shortLeg = mesh(new THREE.BoxGeometry(0.47, 0.43, 0.56), shortsMaterial);
    shortLeg.position.set(side * 0.25, 0.48, 0);
    character.add(shortLeg);

    const lowerLeg = mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.26, 7), materials.white);
    lowerLeg.position.set(side * 0.25, 0.22, 0);
    character.add(lowerLeg);

    const shoe = mesh(new THREE.BoxGeometry(0.48, 0.23, 0.7), materials.purple);
    shoe.position.set(side * 0.25, 0.16, 0.1);
    character.add(shoe);
    const sole = mesh(new THREE.BoxGeometry(0.52, 0.1, 0.74), materials.white);
    sole.position.set(side * 0.25, 0.045, 0.1);
    character.add(sole);
    for (let laceIndex = 0; laceIndex < 3; laceIndex += 1) {
      const lace = mesh(new THREE.BoxGeometry(0.3, 0.025, 0.045), materials.white);
      lace.position.set(side * 0.25, 0.285, 0.16 + laceIndex * 0.1);
      character.add(lace);
    }
  }

  const body = mesh(new THREE.CylinderGeometry(0.56, 0.68, 1.04, 8), robeMaterial);
  body.position.y = 1.03;
  character.add(body);
  const hoodieHem = mesh(new THREE.TorusGeometry(0.61, 0.045, 4, 10), robeMaterial);
  hoodieHem.rotation.x = Math.PI / 2;
  hoodieHem.position.y = 0.53;
  character.add(hoodieHem);
  const hood = mesh(new THREE.TorusGeometry(0.49, 0.11, 6, 12), robeMaterial);
  hood.rotation.x = Math.PI / 2;
  hood.position.set(0, 1.48, -0.03);
  character.add(hood);
  const pocket = mesh(new THREE.BoxGeometry(0.57, 0.18, 0.08), material(colors.pocket ?? palette.purpleDark));
  pocket.position.set(0, 0.76, 0.59);
  character.add(pocket);

  const chestLabel = makeLabel("on99.life", "#f4eddf", 0.82, 0.23, 70);
  chestLabel.position.set(0, 1.08, 0.605);
  character.add(chestLabel);

  const medallion = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 16), material(0xe2b52d));
  medallion.rotation.x = Math.PI / 2;
  medallion.position.set(0, 1.43, 0.58);
  character.add(medallion);
  const medallionMark = makeLabel("e", "#45a845", 0.22, 0.18, 118);
  medallionMark.position.set(0, 1.43, 0.625);
  character.add(medallionMark);

  const head = mesh(new THREE.IcosahedronGeometry(0.66, 2), materials.white);
  head.scale.set(1, 0.9, 0.9);
  head.position.y = 2.03;
  character.add(head);

  for (const side of [-1, 1]) {
    const outerEar = mesh(new THREE.ConeGeometry(0.26, 0.72, 4), materials.white);
    outerEar.position.set(side * 0.37, 2.62, 0);
    outerEar.rotation.z = side * -0.11;
    character.add(outerEar);

    const innerEar = mesh(new THREE.ConeGeometry(0.19, 0.55, 4), materials.purple);
    innerEar.position.set(side * 0.37, 2.61, 0.08);
    innerEar.rotation.z = side * -0.11;
    character.add(innerEar);

    const earMark = makeLabel(side === -1 ? "e" : "9", "#f3eddf", 0.21, 0.3, 110);
    earMark.position.set(side * 0.37, 2.63, 0.29);
    earMark.rotation.z = side * -0.11;
    character.add(earMark);
  }

  const visor = mesh(visorGeometry, materials.purple);
  visor.position.set(0, 2.08, 0.57);
  character.add(visor);
  for (const side of [-1, 1]) {
    const eyeMark = makeLabel("e", "#54c652", 0.34, 0.26, 120);
    eyeMark.position.set(side * 0.28, 2.06, 0.72);
    character.add(eyeMark);
  }

  for (const side of [-1, 1]) {
    const muzzle = mesh(new THREE.DodecahedronGeometry(0.23, 0), materials.white);
    muzzle.scale.set(1.2, 0.75, 0.7);
    muzzle.position.set(side * 0.16, 1.88, 0.55);
    character.add(muzzle);
  }
  const nose = mesh(new THREE.OctahedronGeometry(0.13, 0), materials.purple);
  nose.scale.set(1.28, 0.8, 0.82);
  nose.position.set(0, 1.93, 0.72);
  character.add(nose);
  for (const side of [-1, 1]) {
    const nostril = mesh(new THREE.CircleGeometry(0.018, 8), material(0x21162e), { cast: false, receive: false });
    nostril.position.set(side * 0.045, 1.94, 0.815);
    character.add(nostril);
  }
  const mouth = mesh(new THREE.CircleGeometry(0.14, 12), material(0x332239), { cast: false, receive: false });
  mouth.scale.set(1.25, 0.62, 1);
  mouth.position.set(0, 1.69, 0.585);
  character.add(mouth);
  const lowerLip = mesh(new THREE.TorusGeometry(0.105, 0.025, 4, 10, Math.PI), materials.white);
  lowerLip.position.set(0, 1.65, 0.59);
  lowerLip.rotation.z = Math.PI;
  character.add(lowerLip);

  const arms = new THREE.Group();
  for (const side of [-1, 1]) {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.59, 1.28, 0);
    armPivot.rotation.z = side * 0.24;
    const arm = mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.7, 7), robeMaterial);
    arm.position.y = -0.3;
    armPivot.add(arm);
    const hand = mesh(new THREE.DodecahedronGeometry(0.16, 0), materials.white);
    hand.position.y = -0.69;
    armPivot.add(hand);
    arms.add(armPivot);
  }
  character.add(arms);

  if (role === "vendor") {
    const basket = mesh(new THREE.CylinderGeometry(0.34, 0.27, 0.34, 8), material(0x8a6b3f));
    basket.position.set(0.78, 0.65, 0.25);
    character.add(basket);
  }

  if (role === "boatman") {
    const hat = mesh(new THREE.ConeGeometry(0.7, 0.24, 12), material(0xb59a62));
    hat.position.y = 2.96;
    character.add(hat);
    const oar = mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.4, 6), materials.wood);
    oar.position.set(0.76, 1.05, 0.18);
    oar.rotation.z = -0.42;
    character.add(oar);
  }

  if (role === "traveler") {
    const bundle = mesh(new THREE.DodecahedronGeometry(0.34, 0), material(0x9b8052));
    bundle.scale.set(0.8, 1.1, 0.7);
    bundle.position.set(-0.48, 1.1, -0.46);
    character.add(bundle);
  }

  character.position.set(x, 0, z);
  character.rotation.y = rotation;
  character.scale.setScalar((colors.scale ?? 1) * 0.84);
  scene.add(character);

  const dialogue = {
    vendor: { title: "紫衣菜販", body: "今晨的青菜剛從城外送來。要不要帶一籃過虹橋？" },
    boatman: { title: "汴河船夫", body: "水勢今日平穩。站在橋頂，可以看見整條河的船隊。" },
    traveler: { title: "遠行旅客", body: "我沿著畫卷一路走來，前方的城門似乎還很遠。" },
    child: { title: "橋邊小童", body: "那邊的牛剛剛搖了尾巴！走近一點，也許會再動一次。" },
  }[role];
  registerActor(character, dialogue);
  animatedActors.push({ group: character, baseY: 0, phase: Math.random() * 6, type: role, arms, capePivot });
  return character;
}

makeMascot(-13, 13.7, 0.15, "vendor");
makeMascot(-6, 14.5, -0.1, "traveler", { robe: palette.robeBlue, scale: 0.92 });
makeMascot(3.3, 13.7, 0.16, "child", { scale: 0.76 });
const heroFallback = makeMascot(10.5, 14.2, -0.12, "vendor", { robe: 0x65508f, scale: 0.96 });
makeMascot(-1.6, 3.5, Math.PI * 0.45, "boatman", { robe: palette.robeBlue, scale: 0.88 });
makeMascot(0.7, -4.4, -Math.PI * 0.42, "traveler", { robe: 0x66537f, scale: 0.9 });
makeMascot(14, -13.7, Math.PI, "boatman", { robe: palette.robeBlue, scale: 0.92 });
makeMascot(-19, -14.2, Math.PI - 0.1, "vendor", { scale: 0.88 });

function loadHeroLod(fallback, { x, z, rotation, scale = 1, distance = 13 }) {
  gltfLoader.load(
    "assets/models/on99-hero.glb",
    (gltf) => {
      const hero = gltf.scene;
      hero.name = "On99_Hero_LOD0";
      hero.position.set(x, 0, z);
      hero.rotation.y = rotation;
      hero.scale.setScalar(scale);
      hero.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
      });
      registerActor(hero, fallback.userData.actorInfo);
      scene.add(hero);
      animatedActors.push({
        group: hero,
        baseY: 0,
        phase: Math.random() * 6,
        type: "hero",
      });
      heroLods.push({ hero, fallback, distance });
      updateHeroLods();
    },
    undefined,
    (error) => {
      console.warn("Hero GLB could not be loaded; keeping the procedural LOD.", error);
    },
  );
}

loadHeroLod(heroFallback, {
  x: 10.5,
  z: 14.2,
  rotation: -0.12,
  scale: 0.84 * 0.96,
});

function makeCow(x, z, rotation, grazing = false) {
  const cow = new THREE.Group();
  const body = mesh(new THREE.BoxGeometry(1.8, 0.9, 0.82), materials.cattle);
  body.position.y = 1.05;
  cow.add(body);

  const headPivot = new THREE.Group();
  headPivot.position.set(1.02, 1.22, 0);
  headPivot.rotation.z = grazing ? -0.72 : -0.12;
  const head = mesh(new THREE.BoxGeometry(0.68, 0.62, 0.58), materials.cattle);
  head.position.x = 0.28;
  headPivot.add(head);
  for (const side of [-1, 1]) {
    const horn = mesh(new THREE.ConeGeometry(0.07, 0.45, 6), material(0xb8a67b));
    horn.position.set(0.3, 0.32, side * 0.31);
    horn.rotation.x = side * 0.85;
    headPivot.add(horn);
  }
  cow.add(headPivot);

  for (const px of [-0.65, 0.65]) {
    for (const pz of [-0.28, 0.28]) {
      const leg = mesh(new THREE.BoxGeometry(0.18, 0.82, 0.18), materials.cattle);
      leg.position.set(px, 0.42, pz);
      cow.add(leg);
    }
  }

  cow.position.set(x, 0, z);
  cow.rotation.y = rotation;
  scene.add(cow);
  registerActor(cow, {
    title: grazing ? "低頭吃草的牛" : "橋邊牛車",
    body: grazing ? "牠的動作刻意放慢，讓生命感融入畫卷而不搶走視線。" : "木輪與牛的步伐使用不同節奏，讓牛車不會像機械般同步。",
  });
  animatedActors.push({ group: cow, baseY: 0, phase: Math.random() * 6, type: "cow", headPivot, grazing });
  return cow;
}

const grazingCow = makeCow(-22, 17.5, -0.2, true);
const cartCow = makeCow(22, 16.5, Math.PI - 0.08, false);

function addCart(cow) {
  const cart = new THREE.Group();
  const bed = mesh(new THREE.BoxGeometry(2.4, 0.65, 1.5), materials.wood);
  bed.position.y = 1.05;
  cart.add(bed);
  for (const side of [-1, 1]) {
    const wheel = mesh(new THREE.TorusGeometry(0.68, 0.1, 6, 12), materials.darkWood);
    wheel.position.set(0, 0.68, side * 0.82);
    wheel.rotation.y = Math.PI / 2;
    cart.add(wheel);
  }
  const shaftA = mesh(new THREE.BoxGeometry(2.8, 0.1, 0.1), materials.darkWood);
  shaftA.position.set(-2.25, 0.83, 0.52);
  cart.add(shaftA);
  const shaftB = shaftA.clone();
  shaftB.position.z = -0.52;
  cart.add(shaftB);
  cart.position.set(-2.35, 0, 0);
  cow.add(cart);
}

addCart(cartCow);

const finishLoading = () => loading.classList.add("is-hidden");
const panoramaTexture = new THREE.TextureLoader().load(
  "assets/qingming-on99-panorama-cattle-cleared.png",
  () => {
    panoramaTexture.colorSpace = THREE.SRGBColorSpace;
    finishLoading();
  },
  undefined,
  finishLoading,
);
window.setTimeout(finishLoading, 1200);
panoramaTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
const backdrop = mesh(
  new THREE.PlaneGeometry(280, 105),
  new THREE.MeshBasicMaterial({
    map: panoramaTexture,
    fog: false,
  }),
  { cast: false, receive: false },
);
backdrop.position.set(0, 0, -80);
backdrop.renderOrder = -10;
camera.add(backdrop);
scene.add(camera);

const tourPath = new THREE.CatmullRomCurve3([
  new THREE.Vector3(12, 2.5, 19),
  new THREE.Vector3(5, 2.5, 16),
  new THREE.Vector3(0, 4.9, 8),
  new THREE.Vector3(0, 6.9, 0),
  new THREE.Vector3(0, 4.9, -8),
  new THREE.Vector3(10, 2.5, -16),
  new THREE.Vector3(20, 2.5, -19),
], false, "catmullrom", 0.25);

function resetCamera() {
  state.autoTour = false;
  tourButton.setAttribute("aria-pressed", "false");
  tourButton.textContent = "自動導覽";
  if (window.matchMedia("(max-width: 700px)").matches) {
    camera.position.set(11.5, 2.45, 19.3);
    camera.lookAt(10.5, 2.15, 14.2);
  } else {
    camera.position.set(12, 2.45, 19);
    camera.lookAt(3.5, 2.15, 9.5);
  }
  state.yaw = camera.rotation.y;
  state.pitch = camera.rotation.x;
}

resetCamera();

function stopTour() {
  if (!state.autoTour) return;
  state.autoTour = false;
  tourButton.setAttribute("aria-pressed", "false");
  tourButton.textContent = "自動導覽";
  state.yaw = camera.rotation.y;
  state.pitch = camera.rotation.x;
}

function updateCameraMovement(delta) {
  if (!state.entered || state.autoTour || movingKeys.size === 0) return;
  const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0, state.yaw, 0)).normalize();
  const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, state.yaw, 0)).normalize();
  const direction = new THREE.Vector3();
  if (movingKeys.has("forward")) direction.add(forward);
  if (movingKeys.has("backward")) direction.sub(forward);
  if (movingKeys.has("right")) direction.add(right);
  if (movingKeys.has("left")) direction.sub(right);
  if (direction.lengthSq() === 0) return;

  direction.normalize().multiplyScalar(delta * 6.2);
  const proposed = camera.position.clone().add(direction);
  proposed.x = THREE.MathUtils.clamp(proposed.x, -39, 39);
  proposed.z = THREE.MathUtils.clamp(proposed.z, -29, 29);

  const entersRiver = Math.abs(proposed.z) < 9.2 && Math.abs(proposed.x) > 3.4;
  if (!entersRiver) {
    camera.position.x = proposed.x;
    camera.position.z = proposed.z;
  }

  camera.position.y = Math.abs(camera.position.x) < 3.4 && Math.abs(camera.position.z) < 12
    ? bridgeHeight(camera.position.z) + 1.75
    : 2.45;
}

function updateLocation() {
  const { x, z } = camera.position;
  let label = "虹橋南岸";
  if (Math.abs(x) < 4 && Math.abs(z) < 12) label = "虹橋之上";
  else if (z < -10) label = "北岸人家";
  else if (x < -10 && z > 10) label = "西市牛棚";
  else if (x > 10 && z > 10) label = "東市攤檔";
  locationLabel.value = label;
  locationLabel.textContent = label;
  compassNeedle.style.transform = `rotate(${-state.yaw}rad)`;
}

function updateWater(elapsed) {
  for (let index = 0; index < riverPositions.count; index += 1) {
    const baseX = riverBase[index * 3];
    const baseY = riverBase[index * 3 + 1];
    riverPositions.setZ(index, Math.sin(baseX * 0.42 + elapsed * 1.4) * 0.075 + Math.cos(baseY * 0.6 + elapsed) * 0.045);
  }
  riverPositions.needsUpdate = true;
  riverGeometry.computeVertexNormals();
}

function updateActors(elapsed) {
  animatedActors.forEach((actor) => {
    const wave = elapsed + actor.phase;
    if (actor.type === "boat") {
      actor.group.position.y = actor.baseY + Math.sin(wave * 1.25) * 0.08;
      actor.group.rotation.z = Math.sin(wave * 0.8) * 0.015;
      return;
    }
    actor.group.position.y = actor.baseY + Math.sin(wave * 1.7) * 0.025;
    if (actor.arms) {
      actor.arms.children.forEach((armPivot, index) => {
        armPivot.rotation.x = Math.sin(wave * 1.4) * 0.09 * (index === 0 ? 1 : -1);
      });
    }
    if (actor.capePivot) actor.capePivot.rotation.x = -0.03 + Math.sin(wave * 0.9) * 0.025;
    if (actor.type === "cow") {
      actor.headPivot.rotation.z = (actor.grazing ? -0.72 : -0.12) + Math.sin(wave * 0.72) * 0.1;
    }
  });
}

function updateHeroLods() {
  heroLods.forEach(({ hero, fallback, distance }, index) => {
    const heroDistance = camera.position.distanceTo(hero.position);
    const useHero = heroDistance < distance;
    hero.visible = useHero;
    fallback.visible = !useHero;

    // Expose the otherwise invisible WebGL LOD state for diagnostics and tests.
    if (index === 0) {
      canvas.dataset.heroLod = useHero ? "hero" : "procedural";
      canvas.dataset.heroDistance = heroDistance.toFixed(2);
    }
  });
}

function updateTour(delta) {
  if (!state.autoTour) return;
  state.tourTime = Math.min(1, state.tourTime + delta / 28);
  const position = tourPath.getPointAt(state.tourTime);
  const next = tourPath.getPointAt(Math.min(1, state.tourTime + 0.015));
  camera.position.copy(position);
  camera.lookAt(next.x, Math.max(2, next.y), next.z);
  state.yaw = camera.rotation.y;
  state.pitch = camera.rotation.x;
  if (state.tourTime >= 1) stopTour();
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

function showEncounter(actor) {
  const info = actor.userData.actorInfo;
  if (!info) return;
  encounterTitle.textContent = info.title;
  encounterBody.textContent = info.body;
  encounter.classList.remove("is-hidden");
}

canvas.addEventListener("pointerdown", (event) => {
  if (!state.entered) return;
  stopTour();
  state.looking = true;
  state.pointerId = event.pointerId;
  state.lastX = event.clientX;
  state.lastY = event.clientY;
  state.pointerTravel = 0;
  canvas.classList.add("is-looking");
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
  if (!state.looking || event.pointerId !== state.pointerId) return;
  const dx = event.clientX - state.lastX;
  const dy = event.clientY - state.lastY;
  state.pointerTravel += Math.abs(dx) + Math.abs(dy);
  state.yaw -= dx * 0.0032;
  state.pitch = THREE.MathUtils.clamp(state.pitch - dy * 0.0026, -0.82, 0.72);
  state.lastX = event.clientX;
  state.lastY = event.clientY;
});

canvas.addEventListener("pointerup", (event) => {
  if (event.pointerId !== state.pointerId) return;
  const shouldPick = state.pointerTravel < 8;
  state.looking = false;
  state.pointerId = null;
  canvas.classList.remove("is-looking");
  if (!shouldPick) return;

  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(interactiveMeshes, false)[0];
  if (hit) showEncounter(hit.object.userData.actorRoot);
});

canvas.addEventListener("pointercancel", () => {
  state.looking = false;
  state.pointerId = null;
  canvas.classList.remove("is-looking");
});

window.addEventListener("keydown", (event) => {
  const keyMap = {
    KeyW: "forward", ArrowUp: "forward", KeyS: "backward", ArrowDown: "backward",
    KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
  };
  const movement = keyMap[event.code];
  if (movement) {
    event.preventDefault();
    stopTour();
    movingKeys.add(movement);
  }
  if (event.code === "Escape") encounter.classList.add("is-hidden");
});

window.addEventListener("keyup", (event) => {
  const keyMap = {
    KeyW: "forward", ArrowUp: "forward", KeyS: "backward", ArrowDown: "backward",
    KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
  };
  if (keyMap[event.code]) movingKeys.delete(keyMap[event.code]);
});

document.querySelectorAll("[data-move]").forEach((button) => {
  const movement = button.dataset.move;
  const start = (event) => {
    event.preventDefault();
    stopTour();
    movingKeys.add(movement);
    button.classList.add("is-active");
  };
  const stop = () => {
    movingKeys.delete(movement);
    button.classList.remove("is-active");
  };
  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("pointerleave", stop);
});

document.querySelector("#enterButton").addEventListener("click", () => {
  state.entered = true;
  intro.classList.add("is-hidden");
  canvas.focus();
});

tourButton.addEventListener("click", () => {
  state.entered = true;
  intro.classList.add("is-hidden");
  state.autoTour = !state.autoTour;
  state.tourTime = state.autoTour ? 0 : state.tourTime;
  tourButton.setAttribute("aria-pressed", String(state.autoTour));
  tourButton.textContent = state.autoTour ? "停止導覽" : "自動導覽";
});

document.querySelector("#resetButton").addEventListener("click", resetCamera);
document.querySelector("#encounterClose").addEventListener("click", () => encounter.classList.add("is-hidden"));
window.addEventListener("resize", resize);

function animate(timestamp) {
  timer.update(timestamp);
  const delta = Math.min(timer.getDelta(), 0.05);
  const elapsed = timer.getElapsed();
  updateCameraMovement(delta);
  updateTour(delta);
  if (!state.autoTour) camera.rotation.set(state.pitch, state.yaw, 0);
  updateWater(elapsed);
  updateActors(elapsed);
  updateHeroLods();
  updateLocation();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

resize();
requestAnimationFrame(animate);
