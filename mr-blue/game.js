/**
 * Belagavi Open-World Prototype
 * Rani Channamma Circle to CBT Bus Stand
 * Powered by Three.js & OpenStreetMap Data
 */

(function () {
  "use strict";

  // --- Global Game State ---
  const STATE = {
    mode: "foot", // 'foot' | 'car' | 'scooter'
    soundEnabled: true,
    audioInitialized: false,
    distanceToGoal: 1777,
    goalReached: false,
    speedKmH: 0,
    cameraAngleX: 0,
    cameraAngleY: 0.25,
    cameraDist: 7,
  };

  const INPUT = {
    forward: 0,
    turn: 0,
    sprint: false,
    handbrake: false,
    touchJoystickActive: false,
    joyX: 0,
    joyY: 0,
  };

  // --- Scene, Camera, Renderer ---
  const container = document.getElementById("canvas-container");
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x7da4c7);
  scene.fog = new THREE.FogExp2(0x8eb2d4, 0.0016);

  const camera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.3,
    2500
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  // --- Lighting ---
  const ambientLight = new THREE.AmbientLight(0xdce7f2, 0.7);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xbed5ea, 0x5a4836, 0.6);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffaed, 1.25);
  sunLight.position.set(-200, 350, -150);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 1200;
  const shadowRange = 250;
  sunLight.shadow.camera.left = -shadowRange;
  sunLight.shadow.camera.right = shadowRange;
  sunLight.shadow.camera.top = shadowRange;
  sunLight.shadow.camera.bottom = -shadowRange;
  scene.add(sunLight);

  // Ground plane
  const groundGeo = new THREE.PlaneGeometry(3000, 3000);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x475143 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  scene.add(ground);

  // --- City Geometry Loader ---
  const cityData = window.CITY || {
    start: { x: -386, z: -356, heading: -1.5 },
    goal: { x: 579, z: 284, text: "CBT Bus Stand" },
    landmarks: [],
    blockers: [],
    meshes: {},
  };

  const cityGroup = new THREE.Group();
  scene.add(cityGroup);

  function buildCityMeshes() {
    if (!cityData.meshes) return;

    for (const [key, item] of Object.entries(cityData.meshes)) {
      if (!item.pos || item.pos.length === 0) continue;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(item.pos, 3)
      );

      let mat;
      if (key === "guide") {
        // Glowing GPS navigation guide line
        mat = new THREE.MeshBasicMaterial({
          color: 0xffb703,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
        });
      } else {
        geo.setAttribute(
          "color",
          new THREE.Float32BufferAttribute(item.col, 3)
        );
        geo.computeVertexNormals();

        mat = new THREE.MeshLambertMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          roughness: 0.85,
        });
      }

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = item.y || 0;
      mesh.receiveShadow = key !== "guide";
      if (key === "buildings") mesh.castShadow = true;
      cityGroup.add(mesh);
    }
  }
  buildCityMeshes();

  // --- Belagavi Special Landmarks ---
  const landmarkGroup = new THREE.Group();
  scene.add(landmarkGroup);

  // 1. Rani Channamma Circle (Start Monument)
  function createChannammaCircle() {
    const group = new THREE.Group();
    const sx = cityData.start.x;
    const sz = cityData.start.z;
    group.position.set(sx, 0, sz);

    // Roundabout island base (curb & lawn)
    const curbGeo = new THREE.CylinderGeometry(14, 14.5, 0.45, 36);
    const curbMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.y = 0.22;
    group.add(curb);

    const lawnGeo = new THREE.CylinderGeometry(13.5, 13.5, 0.5, 36);
    const lawnMat = new THREE.MeshLambertMaterial({ color: 0x2d6a4f });
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.position.y = 0.26;
    group.add(lawn);

    // Multi-tier stone pedestal
    const p1Geo = new THREE.BoxGeometry(6, 1.2, 6);
    const pMat = new THREE.MeshLambertMaterial({ color: 0xa89984 });
    const p1 = new THREE.Mesh(p1Geo, pMat);
    p1.position.y = 0.85;
    group.add(p1);

    const p2Geo = new THREE.BoxGeometry(4.2, 2.5, 4.2);
    const p2 = new THREE.Mesh(p2Geo, pMat);
    p2.position.y = 2.4;
    group.add(p2);

    // Bronze statue representation of Rani Channamma
    const statueMat = new THREE.MeshLambertMaterial({ color: 0x3d3024 });
    
    // Horse body
    const horseBody = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 3.4), statueMat);
    horseBody.position.set(0, 4.8, 0);
    horseBody.rotation.x = -0.15; // Rearing stance
    group.add(horseBody);

    // Horse neck & head
    const horseNeck = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.8, 1.0), statueMat);
    horseNeck.position.set(0, 6.0, 1.2);
    horseNeck.rotation.x = 0.4;
    group.add(horseNeck);

    // Horse legs
    for (const [lx, lz] of [[-0.6, -1.0], [0.6, -1.0], [-0.5, 1.0], [0.5, 1.0]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 2.2), statueMat);
      leg.position.set(lx, 3.9, lz);
      group.add(leg);
    }

    // Warrior Queen silhouette (Rani Channamma)
    const warriorBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 0.7), statueMat);
    warriorBody.position.set(0, 6.2, 0);
    group.add(warriorBody);

    const warriorHead = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 12), statueMat);
    warriorHead.position.set(0, 7.2, 0);
    group.add(warriorHead);

    // Raised sword arm
    const swordArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 0.2), statueMat);
    swordArm.position.set(0.6, 7.0, 0.2);
    swordArm.rotation.z = -0.6;
    swordArm.rotation.x = -0.4;
    group.add(swordArm);

    // Golden sword blade
    const swordBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.12), new THREE.MeshLambertMaterial({ color: 0xd4af37 }));
    swordBlade.position.set(1.1, 7.9, 0.4);
    swordBlade.rotation.z = -0.6;
    group.add(swordBlade);

    // Red & Yellow Karnataka Flag Standard
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8), new THREE.MeshLambertMaterial({ color: 0xd1d5db }));
    pole.position.set(-2.5, 4.2, -2.5);
    group.add(pole);

    const flagY = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.05), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    flagY.position.set(-1.6, 7.8, -2.5);
    group.add(flagY);

    const flagR = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.05), new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
    flagR.position.set(-1.6, 7.3, -2.5);
    group.add(flagR);

    landmarkGroup.add(group);
  }
  createChannammaCircle();

  // 2. CBT Bus Stand (Destination Terminal)
  let goalBeaconRing;
  function createCBTBusStand() {
    const group = new THREE.Group();
    const gx = cityData.goal.x;
    const gz = cityData.goal.z;
    group.position.set(gx, 0, gz);

    // Terminal main platform
    const platGeo = new THREE.BoxGeometry(45, 0.8, 28);
    const platMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    const platform = new THREE.Mesh(platGeo, platMat);
    platform.position.y = 0.4;
    group.add(platform);

    // Terminal canopy roof structure
    const roofGeo = new THREE.BoxGeometry(48, 0.6, 30);
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x1e3a8a });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 8.5;
    group.add(roof);

    // Terminal steel pillars
    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    for (const px of [-20, -10, 0, 10, 20]) {
      for (const pz of [-12, 12]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 8), pillarMat);
        pillar.position.set(px, 4.4, pz);
        group.add(pillar);
      }
    }

    // Two KSRTC classic buses parked at bays
    function makeBus(x, z, rot) {
      const bus = new THREE.Group();
      bus.position.set(x, 0, z);
      bus.rotation.y = rot;

      // Lower red chassis
      const redMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c });
      const lower = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.8, 10.5), redMat);
      lower.position.y = 1.2;
      bus.add(lower);

      // Cream white upper body
      const creamMat = new THREE.MeshLambertMaterial({ color: 0xfef08a });
      const upper = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.4, 10.4), creamMat);
      upper.position.y = 2.7;
      bus.add(upper);

      // Windows band
      const winMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
      const win = new THREE.Mesh(new THREE.BoxGeometry(3.02, 0.8, 9.8), winMat);
      win.position.y = 2.7;
      bus.add(win);

      // 6 Wheels
      const tireMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
      for (const wx of [-1.55, 1.55]) {
        for (const wz of [-3.4, 1.8, 3.4]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14), tireMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(wx, 0.55, wz);
          bus.add(wheel);
        }
      }
      return bus;
    }

    group.add(makeBus(-14, 5, 0));
    group.add(makeBus(6, 5, 0));

    // Glowing Waypoint Checkpoint Beacon
    const beaconGeo = new THREE.CylinderGeometry(5.5, 5.5, 0.4, 32);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.65,
    });
    goalBeaconRing = new THREE.Mesh(beaconGeo, beaconMat);
    goalBeaconRing.position.set(0, 0.2, -6);
    group.add(goalBeaconRing);

    // Vertical light column
    const colGeo = new THREE.CylinderGeometry(0.4, 0.4, 40, 16);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.4,
    });
    const col = new THREE.Mesh(colGeo, colMat);
    col.position.set(0, 20, -6);
    group.add(col);

    landmarkGroup.add(group);
  }
  createCBTBusStand();

  // 3. Roadside trees & Streetlights along route
  function addStreetFurniture() {
    const treeGeo = new THREE.ConeGeometry(2.5, 5.5, 7);
    const treeMat = new THREE.MeshLambertMaterial({ color: 0x1b4332 });
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.45, 2.5);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a3525 });

    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7.5);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

    const coords = [
      [-360, -340], [-310, -310], [-260, -270], [-200, -220],
      [-140, -180], [-80, -130], [-10, -70], [50, -20],
      [120, 30], [200, 75], [280, 120], [360, 170],
      [440, 215], [520, 260]
    ];

    coords.forEach(([x, z], idx) => {
      // Tree
      const tree = new THREE.Group();
      tree.position.set(x + (idx % 2 === 0 ? 9 : -9), 0, z + (idx % 2 === 0 ? -6 : 6));
      const foliage = new THREE.Mesh(treeGeo, treeMat);
      foliage.position.y = 4.5;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.25;
      tree.add(trunk);
      tree.add(foliage);
      scene.add(tree);

      // Street Lamp
      const lamp = new THREE.Group();
      lamp.position.set(x + (idx % 2 === 0 ? -6 : 6), 0, z + (idx % 2 === 0 ? 5 : -5));
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 3.75;
      lamp.add(pole);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), lampMat);
      bulb.position.set(0, 7.3, 0);
      lamp.add(bulb);
      scene.add(lamp);
    });
  }
  addStreetFurniture();

  // --- 3D Billboard Landmark Labels ---
  function createLandmarkLabel(text) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    if (ctx.roundRect) {
      ctx.roundRect(10, 10, 492, 108, 20);
      ctx.fill();
      ctx.strokeStyle = "#ffb703";
      ctx.lineWidth = 6;
      ctx.roundRect(10, 10, 492, 108, 20);
      ctx.stroke();
    } else {
      ctx.fillRect(10, 10, 492, 108);
      ctx.strokeStyle = "#ffb703";
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, 492, 108);
    }

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 38px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 64);

    const texture = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(22, 5.5, 1);
    return sprite;
  }

  // Add labels for key landmarks
  const landmarkLabels = [
    { text: "Rani Channamma Circle", x: cityData.start.x, z: cityData.start.z, y: 15 },
    { text: "CBT Central Bus Stand", x: cityData.goal.x, z: cityData.goal.z, y: 22 },
  ];
  if (cityData.landmarks) {
    cityData.landmarks.forEach((lm) => {
      landmarkLabels.push({ text: lm.text, x: lm.x, z: lm.z, y: lm.y + 4 });
    });
  }
  landmarkLabels.forEach((item) => {
    const lbl = createLandmarkLabel(item.text);
    lbl.position.set(item.x, item.y, item.z);
    scene.add(lbl);
  });

  // --- 3D Models: Character, Hatchback, Scooter ---

  // 1. Character "Kiran"
  function createCharacter() {
    const char = new THREE.Group();

    // Torso (Yellow/Amber casual jacket)
    const torsoGeo = new THREE.BoxGeometry(0.65, 0.8, 0.4);
    const torsoMat = new THREE.MeshLambertMaterial({ color: 0xd97706 });
    const torso = new THREE.Mesh(torsoGeo, torsoMat);
    torso.position.y = 1.25;
    torso.castShadow = true;
    char.add(torso);

    // Head with hair/sunglasses
    const headGeo = new THREE.BoxGeometry(0.35, 0.38, 0.35);
    const headMat = new THREE.MeshLambertMaterial({ color: 0xdeb887 });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.y = 1.82;
    char.add(head);

    const hairGeo = new THREE.BoxGeometry(0.38, 0.18, 0.38);
    const hairMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.y = 1.96;
    char.add(hair);

    // Limbs with pivots for walking animation
    const limbMat = new THREE.MeshLambertMaterial({ color: 0x1e3a8a }); // Denim jeans
    const armMat = new THREE.MeshLambertMaterial({ color: 0xd97706 });

    // Left Leg
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.18, 0.85, 0);
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.24), limbMat);
    leftLeg.position.y = -0.42;
    leftLegPivot.add(leftLeg);
    char.add(leftLegPivot);

    // Right Leg
    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.18, 0.85, 0);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.24), limbMat);
    rightLeg.position.y = -0.42;
    rightLegPivot.add(rightLeg);
    char.add(rightLegPivot);

    // Left Arm
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.44, 1.55, 0);
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.2), armMat);
    leftArm.position.y = -0.35;
    leftArmPivot.add(leftArm);
    char.add(leftArmPivot);

    // Right Arm
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.44, 1.55, 0);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.2), armMat);
    rightArm.position.y = -0.35;
    rightArmPivot.add(rightArm);
    char.add(rightArmPivot);

    char.pivots = {
      leftLeg: leftLegPivot,
      rightLeg: rightLegPivot,
      leftArm: leftArmPivot,
      rightArm: rightArmPivot,
      torso: torso,
      head: head,
    };

    return char;
  }
  const character = createCharacter();
  scene.add(character);

  // 2. Compact Hatchback Car ("Belagavi Cruiser")
  function createHatchback() {
    const car = new THREE.Group();

    // Body paints
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 }); // Vibrant Electric Blue
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x0f172a }); // Trim & Roof
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });
    const chromeMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const headlampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const taillampMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    // Lower Main Body (length: 3.8m, width: 1.8m, height: 0.7m)
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.75, 3.8), bodyMat);
    lowerBody.position.y = 0.65;
    lowerBody.castShadow = true;
    car.add(lowerBody);

    // Aerodynamic Bonnet / Nose wedge
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.45, 0.8), bodyMat);
    nose.position.set(0, 0.6, 1.85);
    car.add(nose);

    // Front Grille
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 0.1), darkMat);
    grille.position.set(0, 0.55, 2.26);
    car.add(grille);

    // Dual Headlights
    for (const hx of [-0.65, 0.65]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, 0.1), headlampMat);
      lamp.position.set(hx, 0.72, 2.25);
      car.add(lamp);
    }

    // Rear Taillights
    car.taillights = [];
    for (const tx of [-0.68, 0.68]) {
      const tlamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.1), taillampMat);
      tlamp.position.set(tx, 0.8, -1.91);
      car.add(tlamp);
      car.taillights.push(tlamp);
    }

    // Cabin / Roof Structure
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 2.2), darkMat);
    cabin.position.set(0, 1.35, -0.2);
    car.add(cabin);

    // Windshield & Windows
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.65, 0.7), glassMat);
    windshield.position.set(0, 1.3, 0.8);
    windshield.rotation.x = -0.4;
    car.add(windshield);

    const rearWindow = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.6, 0.5), glassMat);
    rearWindow.position.set(0, 1.32, -1.15);
    rearWindow.rotation.x = 0.35;
    car.add(rearWindow);

    // Side Windows
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.45, 1.4), glassMat);
    sideWin.position.set(0, 1.36, -0.2);
    car.add(sideWin);

    // Roof Spoiler
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.35), bodyMat);
    spoiler.position.set(0, 1.74, -1.35);
    car.add(spoiler);

    // 4 Wheels with Rims
    car.wheels = [];
    car.frontWheelPivots = [];
    const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 18);
    const tireMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.28, 10);

    const wheelPos = [
      { x: -0.92, z: 1.15, front: true },
      { x: 0.92, z: 1.15, front: true },
      { x: -0.92, z: -1.15, front: false },
      { x: 0.92, z: -1.15, front: false },
    ];

    wheelPos.forEach((wp) => {
      const wheelGroup = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(rimGeo, chromeMat);
      rim.rotation.z = Math.PI / 2;
      wheelGroup.add(tire);
      wheelGroup.add(rim);

      if (wp.front) {
        const pivot = new THREE.Group();
        pivot.position.set(wp.x, 0.36, wp.z);
        wheelGroup.position.set(0, 0, 0);
        pivot.add(wheelGroup);
        car.add(pivot);
        car.frontWheelPivots.push(pivot);
      } else {
        wheelGroup.position.set(wp.x, 0.36, wp.z);
        car.add(wheelGroup);
      }
      car.wheels.push(wheelGroup);
    });

    // Real Headlight Spotlights for atmospheric night/evening drive
    const headSpot1 = new THREE.SpotLight(0xfff5db, 1.5, 45, Math.PI / 5, 0.4);
    headSpot1.position.set(-0.65, 0.75, 2.3);
    const target1 = new THREE.Object3D();
    target1.position.set(-0.65, 0, 25);
    car.add(headSpot1);
    car.add(target1);
    headSpot1.target = target1;

    const headSpot2 = new THREE.SpotLight(0xfff5db, 1.5, 45, Math.PI / 5, 0.4);
    headSpot2.position.set(0.65, 0.75, 2.3);
    const target2 = new THREE.Object3D();
    target2.position.set(0.65, 0, 25);
    car.add(headSpot2);
    car.add(target2);
    headSpot2.target = target2;

    return car;
  }
  const car = createHatchback();
  scene.add(car);

  // 3. Urban City Scooter ("Suvega Glide")
  function createScooter() {
    const scooter = new THREE.Group();

    const redMat = new THREE.MeshLambertMaterial({ color: 0xef4444 }); // Classic Indian Red
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
    const silverMat = new THREE.MeshLambertMaterial({ color: 0xd1d5db });
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Central Footboard & Underbody
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 1.0), darkMat);
    board.position.set(0, 0.28, 0);
    scooter.add(board);

    // Rear Body & Engine Shroud
    const rearBody = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.65, 0.95), redMat);
    rearBody.position.set(0, 0.65, -0.65);
    scooter.add(rearBody);

    // Dual Contoured Saddle / Seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.2, 0.95), darkMat);
    seat.position.set(0, 1.05, -0.6);
    scooter.add(seat);

    // Front Apron / Cowl
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.85, 0.35), redMat);
    apron.position.set(0, 0.75, 0.65);
    scooter.add(apron);

    // Steerable Front Fork & Handlebar
    const forkPivot = new THREE.Group();
    forkPivot.position.set(0, 0.85, 0.7);

    // Handlebar Stem & Bar
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.65), silverMat);
    stem.position.set(0, 0.3, 0);
    forkPivot.add(stem);

    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.08), darkMat);
    bar.position.set(0, 0.62, 0);
    forkPivot.add(bar);

    // Round Headlight
    const roundLight = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 16), lightMat);
    roundLight.rotation.x = Math.PI / 2;
    roundLight.position.set(0, 0.62, 0.08);
    forkPivot.add(roundLight);

    // Front Wheel
    const frontWheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.16, 14),
      darkMat
    );
    frontWheel.rotation.z = Math.PI / 2;
    frontWheel.position.set(0, -0.6, 0.08);
    forkPivot.add(frontWheel);

    scooter.add(forkPivot);
    scooter.forkPivot = forkPivot;
    scooter.frontWheel = frontWheel;

    // Rear Wheel
    const rearWheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.16, 14),
      darkMat
    );
    rearWheel.rotation.z = Math.PI / 2;
    rearWheel.position.set(0, 0.24, -0.9);
    scooter.add(rearWheel);
    scooter.rearWheel = rearWheel;

    // Chrome Exhaust Pipe
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.7), silverMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.32, 0.25, -0.75);
    scooter.add(exhaust);

    return scooter;
  }
  const scooter = createScooter();
  scene.add(scooter);

  // --- Initial Spawns ---
  const startX = cityData.start.x || -386;
  const startZ = cityData.start.z || -356;
  const startHeading = cityData.start.heading || -1.5;

  // Hatchback parked on road facing highway route
  car.position.set(startX, 0, startZ);
  car.rotation.y = startHeading;
  car.userData = {
    vx: 0,
    vz: 0,
    speed: 0,
    heading: startHeading,
    steerAngle: 0,
    maxForward: 18.5, // ~66 km/h
    maxReverse: 6.0,  // ~21 km/h
    accel: 14.0,
    brake: 24.0,
    friction: 4.5,
  };

  // Scooter parked nearby on curb
  const perpX = Math.cos(startHeading) * 4.5;
  const perpZ = Math.sin(startHeading) * 4.5;
  scooter.position.set(startX + perpX, 0, startZ + perpZ);
  scooter.rotation.y = startHeading;
  scooter.userData = {
    vx: 0,
    vz: 0,
    speed: 0,
    heading: startHeading,
    steerAngle: 0,
    leanAngle: 0,
    maxForward: 14.0, // ~50 km/h
    maxReverse: 3.5,
    accel: 16.0,
    brake: 22.0,
    friction: 5.0,
  };

  // Character stands between the vehicles
  character.position.set(startX + perpX * 0.5, 0, startZ + perpZ * 0.5 + 2.0);
  character.rotation.y = startHeading;
  character.userData = {
    vx: 0,
    vz: 0,
    speed: 0,
    heading: startHeading,
    walkSpeed: 4.5,
    runSpeed: 8.0,
    walkCycle: 0,
  };

  // --- Web Audio Synthesizer (Zero Dependencies) ---
  const audio = {
    ctx: null,
    carOsc: null,
    scooterOsc: null,
    carGain: null,
    scooterGain: null,
    init() {
      if (this.ctx) return;
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContext();

        // Car engine rumble
        this.carOsc = this.ctx.createOscillator();
        this.carOsc.type = "sawtooth";
        this.carGain = this.ctx.createGain();
        this.carGain.gain.setValueAtTime(0, this.ctx.currentTime);

        const carFilter = this.ctx.createBiquadFilter();
        carFilter.type = "lowpass";
        carFilter.frequency.setValueAtTime(160, this.ctx.currentTime);

        this.carOsc.connect(carFilter);
        carFilter.connect(this.carGain);
        this.carGain.connect(this.ctx.destination);
        this.carOsc.start();

        // Scooter engine buzz
        this.scooterOsc = this.ctx.createOscillator();
        this.scooterOsc.type = "triangle";
        this.scooterGain = this.ctx.createGain();
        this.scooterGain.gain.setValueAtTime(0, this.ctx.currentTime);

        const scFilter = this.ctx.createBiquadFilter();
        scFilter.type = "bandpass";
        scFilter.frequency.setValueAtTime(280, this.ctx.currentTime);

        this.scooterOsc.connect(scFilter);
        scFilter.connect(this.scooterGain);
        this.scooterGain.connect(this.ctx.destination);
        this.scooterOsc.start();

        STATE.audioInitialized = true;
      } catch (e) {
        console.warn("WebAudio not supported", e);
      }
    },
    update(speedRatio) {
      if (!this.ctx || !STATE.soundEnabled) {
        if (this.carGain) this.carGain.gain.setValueAtTime(0, this.ctx?.currentTime || 0);
        if (this.scooterGain) this.scooterGain.gain.setValueAtTime(0, this.ctx?.currentTime || 0);
        return;
      }

      const now = this.ctx.currentTime;
      if (STATE.mode === "car") {
        this.carGain.gain.setTargetAtTime(0.12 + speedRatio * 0.14, now, 0.05);
        this.carOsc.frequency.setTargetAtTime(38 + speedRatio * 140, now, 0.08);
        this.scooterGain.gain.setValueAtTime(0, now);
      } else if (STATE.mode === "scooter") {
        this.scooterGain.gain.setTargetAtTime(0.14 + speedRatio * 0.16, now, 0.05);
        this.scooterOsc.frequency.setTargetAtTime(75 + speedRatio * 165, now, 0.08);
        this.carGain.gain.setValueAtTime(0, now);
      } else {
        this.carGain.gain.setTargetAtTime(0, now, 0.1);
        this.scooterGain.gain.setTargetAtTime(0, now, 0.1);
      }
    },
    honk() {
      if (!this.ctx || !STATE.soundEnabled) return;
      const now = this.ctx.currentTime;

      // Indian twin-tone horn (F & A chord)
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.frequency.setValueAtTime(440, now);
      osc2.frequency.setValueAtTime(554, now);
      osc1.type = "sawtooth";
      osc2.type = "sawtooth";

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.35);
      osc2.stop(now + 0.35);
    },
    victoryJingle() {
      if (!this.ctx || !STATE.soundEnabled) return;
      const notes = [261.63, 329.63, 392.0, 523.25];
      let t = this.ctx.currentTime;
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.frequency.setValueAtTime(freq, t + i * 0.12);
        gain.gain.setValueAtTime(0.25, t + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.35);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t + i * 0.12);
        osc.stop(t + i * 0.12 + 0.35);
      });
    },
  };

  // --- Collision Detection ---
  const blockers = cityData.blockers || [];
  function checkCollision(x, z, radius) {
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      if (
        x + radius > b.minx &&
        x - radius < b.maxx &&
        z + radius > b.minz &&
        z - radius < b.maxz
      ) {
        return true;
      }
    }
    return false;
  }

  // Sliding collision resolution
  function moveWithCollision(entity, dx, dz, radius) {
    let nextX = entity.position.x + dx;
    let nextZ = entity.position.z + dz;

    // Test X move
    if (!checkCollision(nextX, entity.position.z, radius)) {
      entity.position.x = nextX;
    } else {
      dx = 0;
    }

    // Test Z move
    if (!checkCollision(entity.position.x, nextZ, radius)) {
      entity.position.z = nextZ;
    } else {
      dz = 0;
    }

    return { dx, dz };
  }

  // --- Vehicle Enter / Exit / Switch Logic ---
  const interactPrompt = document.getElementById("interact-prompt");
  const promptText = document.getElementById("prompt-text");
  const promptIcon = document.getElementById("prompt-icon");
  const vehiclePedals = document.getElementById("vehicle-pedals");
  const footButtons = document.getElementById("foot-buttons");
  const modeBadge = document.getElementById("mode-badge");

  function getNearbyVehicle() {
    const cp = character.position;
    const dCar = Math.hypot(cp.x - car.position.x, cp.z - car.position.z);
    const dScoot = Math.hypot(cp.x - scooter.position.x, cp.z - scooter.position.z);

    if (dCar < 4.2) return { type: "car", entity: car, dist: dCar };
    if (dScoot < 3.8) return { type: "scooter", entity: scooter, dist: dScoot };
    return null;
  }

  function enterVehicle(type) {
    STATE.mode = type;
    character.visible = type === "scooter"; // Visible on scooter, hidden inside car

    if (type === "scooter") {
      // Attach character sitting on scooter
      character.position.set(0, 0.42, -0.6);
      character.rotation.set(0, 0, 0);
      character.pivots.leftLeg.rotation.x = 0.8;
      character.pivots.rightLeg.rotation.x = 0.8;
      character.pivots.leftArm.rotation.x = -0.7;
      character.pivots.rightArm.rotation.x = -0.7;
      scooter.add(character);
    } else {
      scene.remove(character);
    }

    vehiclePedals.style.display = "flex";
    footButtons.style.display = "none";
    interactPrompt.style.display = "none";
    modeBadge.textContent = type === "car" ? "K-HATCH CAR" : "SCOOTER";
    modeBadge.style.background = type === "car" ? "#0284c7" : "#dc2626";

    showToast(`Driving ${type === "car" ? "Belagavi Cruiser Hatchback" : "Suvega Scooter"}!`);
    audio.init();
  }

  function exitVehicle() {
    if (STATE.mode === "foot") return;

    const currentVeh = STATE.mode === "car" ? car : scooter;
    const exitHeading = currentVeh.rotation.y + Math.PI / 2;
    const exitX = currentVeh.position.x + Math.cos(exitHeading) * 1.8;
    const exitZ = currentVeh.position.z + Math.sin(exitHeading) * 1.8;

    if (STATE.mode === "scooter") {
      scooter.remove(character);
      character.position.set(exitX, 0, exitZ);
      character.rotation.set(0, currentVeh.rotation.y, 0);
      character.pivots.leftLeg.rotation.x = 0;
      character.pivots.rightLeg.rotation.x = 0;
      character.pivots.leftArm.rotation.x = 0;
      character.pivots.rightArm.rotation.x = 0;
      scene.add(character);
    } else {
      character.position.set(exitX, 0, exitZ);
      character.rotation.set(0, currentVeh.rotation.y, 0);
      scene.add(character);
    }

    character.visible = true;
    STATE.mode = "foot";

    vehiclePedals.style.display = "none";
    footButtons.style.display = "flex";
    modeBadge.textContent = "ON FOOT";
    modeBadge.style.background = "#334155";

    showToast("Exited vehicle. Exploring on foot.");
  }

  function switchVehicleDirect() {
    if (STATE.mode === "car") {
      // Switch from car to scooter
      exitVehicle();
      enterVehicle("scooter");
    } else if (STATE.mode === "scooter") {
      // Switch from scooter to car
      exitVehicle();
      enterVehicle("car");
    } else {
      // On foot: hop into nearest or car
      const nearby = getNearbyVehicle();
      if (nearby) {
        enterVehicle(nearby.type);
      } else {
        // Teleport to car
        character.position.set(car.position.x - 2, 0, car.position.z);
        enterVehicle("car");
      }
    }
  }

  function resetCurrentVehicle() {
    if (STATE.mode === "car") {
      car.userData.speed = 0;
      car.rotation.z = 0;
      car.rotation.x = 0;
      car.position.y = 0;
      showToast("Hatchback reset!");
    } else if (STATE.mode === "scooter") {
      scooter.userData.speed = 0;
      scooter.rotation.z = 0;
      scooter.rotation.x = 0;
      scooter.position.y = 0;
      showToast("Scooter reset!");
    } else {
      character.position.set(startX, 0, startZ + 3);
      showToast("Returned to Channamma Circle.");
    }
  }

  // --- Mini-Map Navigation HUD ---
  const mapCanvas = document.getElementById("minimap-canvas");
  const mapCtx = mapCanvas.getContext("2d");
  const distVal = document.getElementById("dist-val");

  function drawMiniMap(activeX, activeZ, activeHeading) {
    const w = mapCanvas.width;
    const h = mapCanvas.height;
    mapCtx.clearRect(0, 0, w, h);

    // Dark Map Background
    mapCtx.fillStyle = "#090d16";
    mapCtx.fillRect(0, 0, w, h);

    // Center on active player
    const scale = 0.12; // 1 meter = 0.12 pixels
    const cx = w / 2;
    const cy = h / 2;

    mapCtx.save();
    mapCtx.translate(cx, cy);

    // Draw GPS guide route line
    if (cityData.meshes && cityData.meshes.guide) {
      const guidePos = cityData.meshes.guide.pos;
      mapCtx.beginPath();
      mapCtx.strokeStyle = "#ffb703";
      mapCtx.lineWidth = 4;
      mapCtx.lineCap = "round";
      mapCtx.lineJoin = "round";

      for (let i = 0; i < guidePos.length; i += 18) {
        const mx = (guidePos[i] - activeX) * scale;
        const mz = (guidePos[i + 2] - activeZ) * scale;
        if (i === 0) mapCtx.moveTo(mx, mz);
        else mapCtx.lineTo(mx, mz);
      }
      mapCtx.stroke();
    }

    // Destination Pin (CBT Bus Stand)
    const goalMx = (cityData.goal.x - activeX) * scale;
    const goalMz = (cityData.goal.z - activeZ) * scale;
    mapCtx.fillStyle = "#10b981";
    mapCtx.beginPath();
    mapCtx.arc(goalMx, goalMz, 6, 0, Math.PI * 2);
    mapCtx.fill();

    // Start Pin (Channamma Circle)
    const startMx = (cityData.start.x - activeX) * scale;
    const startMz = (cityData.start.z - activeZ) * scale;
    mapCtx.fillStyle = "#3b82f6";
    mapCtx.beginPath();
    mapCtx.arc(startMx, startMz, 4, 0, Math.PI * 2);
    mapCtx.fill();

    mapCtx.restore();

    // Player Indicator Blip in Center
    mapCtx.save();
    mapCtx.translate(cx, cy);
    mapCtx.rotate(-activeHeading - Math.PI / 2);

    mapCtx.fillStyle = "#00f2fe";
    mapCtx.beginPath();
    mapCtx.moveTo(0, -9);
    mapCtx.lineTo(6, 7);
    mapCtx.lineTo(0, 4);
    mapCtx.lineTo(-6, 7);
    mapCtx.closePath();
    mapCtx.fill();
    mapCtx.restore();

    // Border ring
    mapCtx.strokeStyle = "rgba(255, 183, 3, 0.4)";
    mapCtx.lineWidth = 2;
    mapCtx.beginPath();
    mapCtx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
    mapCtx.stroke();
  }

  // --- Game Physics & Update Loop ---
  let lastTime = performance.now();
  const speedVal = document.getElementById("speed-val");

  function animate() {
    requestAnimationFrame(animate);

    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    // Rotate goal beacon ring for visual pulse
    if (goalBeaconRing) {
      goalBeaconRing.rotation.y += dt * 0.8;
      const pulseScale = 1.0 + Math.sin(now * 0.004) * 0.08;
      goalBeaconRing.scale.set(pulseScale, 1, pulseScale);
    }

    // Determine current active player entity & update physics
    let activeEntity;
    let currentSpeed = 0;

    if (STATE.mode === "car") {
      activeEntity = car;
      const data = car.userData;

      // Steering
      const steerTarget = INPUT.turn * 0.45;
      data.steerAngle += (steerTarget - data.steerAngle) * dt * 9.0;
      car.frontWheelPivots.forEach((p) => (p.rotation.y = data.steerAngle));

      // Acceleration / Brake / Reverse
      if (INPUT.forward > 0) {
        data.speed += data.accel * dt;
        if (data.speed > data.maxForward) data.speed = data.maxForward;
      } else if (INPUT.forward < 0) {
        if (data.speed > 0) {
          data.speed -= data.brake * dt;
          if (data.speed < 0) data.speed = 0;
        } else {
          data.speed -= data.accel * 0.6 * dt;
          if (data.speed < -data.maxReverse) data.speed = -data.maxReverse;
        }
      } else {
        // Natural rolling friction
        if (data.speed > 0) {
          data.speed -= data.friction * dt;
          if (data.speed < 0) data.speed = 0;
        } else if (data.speed < 0) {
          data.speed += data.friction * dt;
          if (data.speed > 0) data.speed = 0;
        }
      }

      // Handbrake
      if (INPUT.handbrake) {
        data.speed *= Math.max(0, 1 - dt * 6);
      }

      // Taillight glow on brake or reverse
      const isBraking = INPUT.forward < 0 || INPUT.handbrake;
      car.taillights.forEach((tl) => {
        tl.material.color.setHex(isBraking ? 0xff0000 : 0x7f1d1d);
      });

      // Turning heading based on speed & wheel angle
      if (Math.abs(data.speed) > 0.1) {
        const turnDir = data.speed > 0 ? 1 : -1;
        data.heading -= data.steerAngle * (data.speed / 8.0) * dt * turnDir;
        car.rotation.y = data.heading;
      }

      // Wheel rotation
      const wheelSpin = (data.speed * dt) / 0.36;
      car.wheels.forEach((w) => (w.children[0].rotation.x += wheelSpin));

      // Car body roll into corners
      car.rotation.z = -data.steerAngle * Math.min(1.0, data.speed / 12.0) * 0.12;

      // Move with collision
      const moveDist = data.speed * dt;
      const dx = -Math.sin(data.heading) * moveDist;
      const dz = -Math.cos(data.heading) * moveDist;
      moveWithCollision(car, dx, dz, 1.4);

      currentSpeed = Math.abs(data.speed);

    } else if (STATE.mode === "scooter") {
      activeEntity = scooter;
      const data = scooter.userData;

      // Agility steering
      const steerTarget = INPUT.turn * 0.55;
      data.steerAngle += (steerTarget - data.steerAngle) * dt * 11.0;
      scooter.forkPivot.rotation.y = data.steerAngle;

      // Acceleration / Brake
      if (INPUT.forward > 0) {
        data.speed += data.accel * dt;
        if (data.speed > data.maxForward) data.speed = data.maxForward;
      } else if (INPUT.forward < 0) {
        if (data.speed > 0) {
          data.speed -= data.brake * dt;
          if (data.speed < 0) data.speed = 0;
        } else {
          data.speed -= data.accel * 0.5 * dt;
          if (data.speed < -data.maxReverse) data.speed = -data.maxReverse;
        }
      } else {
        if (data.speed > 0) {
          data.speed -= data.friction * dt;
          if (data.speed < 0) data.speed = 0;
        } else if (data.speed < 0) {
          data.speed += data.friction * dt;
          if (data.speed > 0) data.speed = 0;
        }
      }

      if (INPUT.handbrake) {
        data.speed *= Math.max(0, 1 - dt * 8);
      }

      if (Math.abs(data.speed) > 0.1) {
        const turnDir = data.speed > 0 ? 1 : -1;
        data.heading -= data.steerAngle * (data.speed / 6.0) * dt * turnDir;
        scooter.rotation.y = data.heading;
      }

      // Scooter lean angle into turns
      const targetLean = -INPUT.turn * Math.min(1.0, data.speed / 8.0) * 0.28;
      data.leanAngle += (targetLean - data.leanAngle) * dt * 8;
      scooter.rotation.z = data.leanAngle;

      const wheelSpin = (data.speed * dt) / 0.24;
      scooter.frontWheel.rotation.x += wheelSpin;
      scooter.rearWheel.rotation.x += wheelSpin;

      const moveDist = data.speed * dt;
      const dx = -Math.sin(data.heading) * moveDist;
      const dz = -Math.cos(data.heading) * moveDist;
      moveWithCollision(scooter, dx, dz, 0.8);

      currentSpeed = Math.abs(data.speed);

    } else {
      // ON FOOT Mode
      activeEntity = character;
      const data = character.userData;
      const moveSpeed = INPUT.sprint ? data.runSpeed : data.walkSpeed;

      // Movement vector relative to camera
      if (Math.abs(INPUT.forward) > 0.05 || Math.abs(INPUT.turn) > 0.05) {
        const inputAngle = Math.atan2(INPUT.turn, INPUT.forward);
        const camYaw = STATE.cameraAngleX;
        const targetHeading = camYaw + inputAngle;

        data.heading += (targetHeading - data.heading) * dt * 10;
        character.rotation.y = data.heading;

        const moveDist = moveSpeed * dt;
        const dx = Math.sin(targetHeading) * moveDist;
        const dz = Math.cos(targetHeading) * moveDist;
        moveWithCollision(character, dx, dz, 0.45);

        // Procedural leg & arm swing
        data.walkCycle += dt * (INPUT.sprint ? 14 : 9);
        const swing = Math.sin(data.walkCycle) * 0.6;
        character.pivots.leftLeg.rotation.x = swing;
        character.pivots.rightLeg.rotation.x = -swing;
        character.pivots.leftArm.rotation.x = -swing * 0.8;
        character.pivots.rightArm.rotation.x = swing * 0.8;
        character.position.y = Math.abs(Math.sin(data.walkCycle * 2)) * 0.08;

        currentSpeed = moveSpeed;
      } else {
        // Idle pose
        character.pivots.leftLeg.rotation.x *= 0.8;
        character.pivots.rightLeg.rotation.x *= 0.8;
        character.pivots.leftArm.rotation.x *= 0.8;
        character.pivots.rightArm.rotation.x *= 0.8;
        character.position.y = 0;
        currentSpeed = 0;
      }

      // Check proximity to vehicles for interact prompt
      const nearby = getNearbyVehicle();
      if (nearby) {
        interactPrompt.style.display = "flex";
        promptIcon.textContent = nearby.type === "car" ? "🚗" : "🛵";
        promptText.textContent = `Tap to Ride ${nearby.type === "car" ? "Hatchback" : "Scooter"} (E)`;
      } else {
        interactPrompt.style.display = "none";
      }
    }

    // Update HUD Speedometer & Audio
    STATE.speedKmH = Math.round(currentSpeed * 3.6);
    speedVal.textContent = STATE.speedKmH;
    audio.update(currentSpeed / 18.0);

    // Distance to CBT Bus Stand
    const pX = activeEntity.position.x;
    const pZ = activeEntity.position.z;
    const distToGoal = Math.round(Math.hypot(pX - cityData.goal.x, pZ - cityData.goal.z));
    STATE.distanceToGoal = distToGoal;

    if (distToGoal > 1000) {
      distVal.textContent = `Distance: ${(distToGoal / 1000).toFixed(1)} km`;
    } else {
      distVal.textContent = `Distance: ${distToGoal} m`;
    }

    // Check Victory Condition (Reaching CBT Bus Stand)
    if (!STATE.goalReached && distToGoal < 22) {
      STATE.goalReached = true;
      audio.victoryJingle();
      document.getElementById("victory-modal").style.display = "flex";
      document.getElementById("victory-stats").textContent = `Great drive! You arrived at Belagavi CBT Central Bus Stand with top speed ${STATE.speedKmH} km/h!`;
    }

    // Draw Mini-Map
    drawMiniMap(pX, pZ, activeEntity.rotation.y);

    // Camera follow with spring damping
    let targetDist = STATE.cameraDist;
    let targetHeight = 2.8;

    if (STATE.mode === "car") {
      targetDist = 7.5;
      targetHeight = 3.2;
    } else if (STATE.mode === "scooter") {
      targetDist = 5.5;
      targetHeight = 2.4;
    } else {
      targetDist = 4.8;
      targetHeight = 2.1;
    }

    // Auto-align camera behind vehicle when driving forward
    if (STATE.mode !== "foot" && Math.abs(INPUT.forward) > 0.2) {
      const vehHeading = activeEntity.rotation.y + Math.PI;
      let diff = vehHeading - STATE.cameraAngleX;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      STATE.cameraAngleX += diff * dt * 2.2;
    }

    const camX = pX - Math.sin(STATE.cameraAngleX) * targetDist * Math.cos(STATE.cameraAngleY);
    const camZ = pZ - Math.cos(STATE.cameraAngleX) * targetDist * Math.cos(STATE.cameraAngleY);
    const camY = Math.max(1.0, activeEntity.position.y + targetHeight + Math.sin(STATE.cameraAngleY) * targetDist);

    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.12);
    camera.lookAt(pX, activeEntity.position.y + targetHeight * 0.5, pZ);

    // Keep sunlight centered over player for crisp local shadows
    sunLight.position.set(pX - 180, 320, pZ - 140);
    sunLight.target = activeEntity;

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

  // --- Mobile Touch Joystick & Pedals ---
  const touchZoneLeft = document.getElementById("touch-zone-left");
  const joyBase = document.getElementById("joystick-base");
  const joyKnob = document.getElementById("joystick-knob");
  let joyTouchId = null;
  let joyStartX = 0;
  let joyStartY = 0;
  const JOY_RADIUS = 50;

  touchZoneLeft.addEventListener("touchstart", (e) => {
    e.preventDefault();
    if (joyTouchId !== null) return;
    const touch = e.changedTouches[0];
    joyTouchId = touch.identifier;
    joyStartX = touch.clientX;
    joyStartY = touch.clientY;

    joyBase.style.left = `${joyStartX}px`;
    joyBase.style.top = `${joyStartY}px`;
    joyBase.style.display = "block";
    joyKnob.style.transform = `translate(-50%, -50%)`;
    INPUT.touchJoystickActive = true;
    audio.init();
  }, { passive: false });

  touchZoneLeft.addEventListener("touchmove", (e) => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === joyTouchId) {
        let dx = touch.clientX - joyStartX;
        let dy = touch.clientY - joyStartY;
        const dist = Math.hypot(dx, dy);

        if (dist > JOY_RADIUS) {
          dx = (dx / dist) * JOY_RADIUS;
          dy = (dy / dist) * JOY_RADIUS;
        }

        joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

        const normX = dx / JOY_RADIUS;
        const normY = dy / JOY_RADIUS;

        if (STATE.mode === "foot") {
          INPUT.turn = normX;
          INPUT.forward = -normY;
        } else {
          // In vehicle: joystick X steers
          INPUT.turn = -normX;
        }
        break;
      }
    }
  }, { passive: false });

  function resetJoystick() {
    joyTouchId = null;
    joyBase.style.display = "none";
    INPUT.touchJoystickActive = false;
    if (STATE.mode === "foot") {
      INPUT.forward = 0;
      INPUT.turn = 0;
    } else {
      INPUT.turn = 0;
    }
  }

  touchZoneLeft.addEventListener("touchend", (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId) {
        resetJoystick();
        break;
      }
    }
  });
  touchZoneLeft.addEventListener("touchcancel", resetJoystick);

  // Right Side Touch Swipe for Orbit Camera
  let cameraTouchId = null;
  let camLastX = 0;
  let camLastY = 0;

  window.addEventListener("touchstart", (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      // Only handle touches on the upper/right portion not on buttons
      if (touch.clientX > window.innerWidth * 0.45 && cameraTouchId === null) {
        if (e.target.closest("button") || e.target.closest(".pedal-group")) continue;
        cameraTouchId = touch.identifier;
        camLastX = touch.clientX;
        camLastY = touch.clientY;
      }
    }
  });

  window.addEventListener("touchmove", (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === cameraTouchId) {
        const dx = touch.clientX - camLastX;
        const dy = touch.clientY - camLastY;
        camLastX = touch.clientX;
        camLastY = touch.clientY;

        STATE.cameraAngleX -= dx * 0.008;
        STATE.cameraAngleY = Math.max(0.05, Math.min(1.2, STATE.cameraAngleY + dy * 0.006));
      }
    }
  });

  window.addEventListener("touchend", (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === cameraTouchId) {
        cameraTouchId = null;
      }
    }
  });

  // Touch Action Buttons (Pedals)
  const btnGas = document.getElementById("btn-gas");
  const btnBrake = document.getElementById("btn-brake");
  const btnHorn = document.getElementById("btn-horn");
  const btnExit = document.getElementById("btn-exit");
  const btnSprint = document.getElementById("btn-sprint");

  function bindHold(elem, onPress, onRelease) {
    elem.addEventListener("touchstart", (e) => {
      e.preventDefault();
      onPress();
      audio.init();
    }, { passive: false });
    elem.addEventListener("touchend", (e) => {
      e.preventDefault();
      onRelease();
    }, { passive: false });
    elem.addEventListener("mousedown", onPress);
    elem.addEventListener("mouseup", onRelease);
    elem.addEventListener("mouseleave", onRelease);
  }

  bindHold(btnGas, () => { INPUT.forward = 1; }, () => { if (INPUT.forward > 0) INPUT.forward = 0; });
  bindHold(btnBrake, () => { INPUT.forward = -1; }, () => { if (INPUT.forward < 0) INPUT.forward = 0; });
  bindHold(btnSprint, () => { INPUT.sprint = true; }, () => { INPUT.sprint = false; });

  btnHorn.addEventListener("click", () => {
    audio.init();
    audio.honk();
    showToast("Horn: PEEP-PEEP!");
  });

  btnExit.addEventListener("click", () => {
    exitVehicle();
  });

  interactPrompt.addEventListener("click", () => {
    const nearby = getNearbyVehicle();
    if (nearby) enterVehicle(nearby.type);
  });

  // Header Buttons
  document.getElementById("btn-switch-veh").addEventListener("click", () => {
    switchVehicleDirect();
  });

  document.getElementById("btn-reset").addEventListener("click", () => {
    resetCurrentVehicle();
  });

  document.getElementById("btn-sound").addEventListener("click", (e) => {
    STATE.soundEnabled = !STATE.soundEnabled;
    e.target.textContent = STATE.soundEnabled ? "🔊 Audio" : "🔇 Muted";
    showToast(STATE.soundEnabled ? "Sound enabled" : "Sound muted");
    if (STATE.soundEnabled) audio.init();
  });

  document.getElementById("btn-help").addEventListener("click", () => {
    document.getElementById("welcome-modal").style.display = "flex";
  });

  document.getElementById("btn-start").addEventListener("click", () => {
    document.getElementById("welcome-modal").style.display = "none";
    audio.init();
    showToast("Route started: Head towards CBT Bus Stand!");
  });

  document.getElementById("btn-continue").addEventListener("click", () => {
    document.getElementById("victory-modal").style.display = "none";
  });

  document.getElementById("btn-replay").addEventListener("click", () => {
    document.getElementById("victory-modal").style.display = "none";
    STATE.goalReached = false;
    car.position.set(startX, 0, startZ);
    car.rotation.y = startHeading;
    car.userData.speed = 0;
    scooter.position.set(startX + perpX, 0, startZ + perpZ);
    scooter.rotation.y = startHeading;
    scooter.userData.speed = 0;
    character.position.set(startX, 0, startZ + 3);
    enterVehicle("car");
    showToast("Restarted route at Rani Channamma Circle.");
  });

  // --- Keyboard Controls (Desktop) ---
  window.addEventListener("keydown", (e) => {
    audio.init();
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        INPUT.forward = 1;
        break;
      case "KeyS":
      case "ArrowDown":
        INPUT.forward = -1;
        break;
      case "KeyA":
      case "ArrowLeft":
        INPUT.turn = STATE.mode === "foot" ? -1 : 1;
        break;
      case "KeyD":
      case "ArrowRight":
        INPUT.turn = STATE.mode === "foot" ? 1 : -1;
        break;
      case "ShiftLeft":
      case "ShiftRight":
        INPUT.sprint = true;
        break;
      case "Space":
        INPUT.handbrake = true;
        break;
      case "KeyE":
        if (STATE.mode === "foot") {
          const nearby = getNearbyVehicle();
          if (nearby) enterVehicle(nearby.type);
        } else {
          exitVehicle();
        }
        break;
      case "KeyV":
        switchVehicleDirect();
        break;
      case "KeyR":
        resetCurrentVehicle();
        break;
      case "KeyH":
        audio.honk();
        showToast("Horn: PEEP-PEEP!");
        break;
    }
  });

  window.addEventListener("keyup", (e) => {
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        if (INPUT.forward > 0) INPUT.forward = 0;
        break;
      case "KeyS":
      case "ArrowDown":
        if (INPUT.forward < 0) INPUT.forward = 0;
        break;
      case "KeyA":
      case "ArrowLeft":
      case "KeyD":
      case "ArrowRight":
        INPUT.turn = 0;
        break;
      case "ShiftLeft":
      case "ShiftRight":
        INPUT.sprint = false;
        break;
      case "Space":
        INPUT.handbrake = false;
        break;
    }
  });

  // Mouse Orbit Camera Drag (Desktop)
  let isMouseDown = false;
  let mouseLastX = 0;
  let mouseLastY = 0;

  window.addEventListener("mousedown", (e) => {
    if (e.target.closest("button") || e.target.closest("#interact-prompt")) return;
    isMouseDown = true;
    mouseLastX = e.clientX;
    mouseLastY = e.clientY;
  });

  window.addEventListener("mousemove", (e) => {
    if (!isMouseDown) return;
    const dx = e.clientX - mouseLastX;
    const dy = e.clientY - mouseLastY;
    mouseLastX = e.clientX;
    mouseLastY = e.clientY;

    STATE.cameraAngleX -= dx * 0.006;
    STATE.cameraAngleY = Math.max(0.05, Math.min(1.2, STATE.cameraAngleY + dy * 0.005));
  });

  window.addEventListener("mouseup", () => {
    isMouseDown = false;
  });

  // Zoom with mouse wheel
  window.addEventListener("wheel", (e) => {
    STATE.cameraDist = Math.max(3.0, Math.min(18.0, STATE.cameraDist + e.deltaY * 0.01));
  });

  // Toast Helper
  let toastTimer = null;
  function showToast(msg) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.display = "none";
    }, 2400);
  }

  // Window Resize
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
})();
