/**
 * Belagavi Open-World: GTA 1 Edition
 * High-Performance Top-Down Arcade Engine with Rigid-Body Physics,
 * Living Traffic, Pedestrians, Carjacking, Drifting, Skidmarks & Police Pursuit.
 */

(function () {
  "use strict";

  // Canvas roundRect Polyfill for Older Mobile WebViews
  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) {
      this.rect(x, y, w, h);
      return this;
    };
  }

  // --- Map Data ---
  const CITY = window.GTA_CITY || {
    start: { x: -386, y: 356 },
    goal: { x: 579, y: -284, name: "CBT Bus Stand" },
    roads: [],
    trafficSegments: [],
    buildings: [],
    route: [],
    landmarks: [],
  };

  // --- Game State ---
  const STATE = {
    cash: 1250,
    health: 100,
    wantedStars: 0,
    wantedTimer: 0,
    busted: false,
    wasted: false,
    currentStreet: "Rani Channamma Circle",
    radioStation: 1, // 0: Off, 1: Synthwave, 2: Cyber Desi
    mission: {
      active: true,
      title: "Channamma to CBT Cargo",
      timer: 120,
      delivered: false,
    },
  };

  // --- Input State ---
  const INPUT = {
    throttle: 0, // -1 (brake/reverse) to 1 (gas)
    steer: 0,    // -1 (left) to 1 (right)
    handbrake: false,
    sprint: false,
    touchActive: false,
    joyX: 0,
    joyY: 0,
  };

  // --- Canvas Setup ---
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // Persistent Skidmarks Offscreen Canvas
  const skidCanvas = document.createElement("canvas");
  const skidCtx = skidCanvas.getContext("2d");

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    if (skidCanvas.width !== canvas.width || skidCanvas.height !== canvas.height) {
      skidCanvas.width = canvas.width;
      skidCanvas.height = canvas.height;
    }
  }
  window.addEventListener("resize", resize);
  resize();

  // --- Camera ---
  const camera = {
    x: CITY.start.x,
    y: CITY.start.y,
    zoom: 1.25,
    targetZoom: 1.25,
    targetX: CITY.start.x,
    targetY: CITY.start.y,
  };

  // --- Audio Synthesizer (Zero Dependencies) ---
  const audio = {
    ctx: null,
    engineOsc: null,
    engineGain: null,
    sirenOsc: null,
    sirenGain: null,
    tireOsc: null,
    tireGain: null,
    musicTimer: null,
    musicStep: 0,

    init() {
      if (this.ctx) return;
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContext();

        // Engine sound
        this.engineOsc = this.ctx.createOscillator();
        this.engineOsc.type = "sawtooth";
        const engineFilter = this.ctx.createBiquadFilter();
        engineFilter.type = "lowpass";
        engineFilter.frequency.setValueAtTime(140, this.ctx.currentTime);
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.setValueAtTime(0, this.ctx.currentTime);
        this.engineOsc.connect(engineFilter);
        engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineOsc.start();

        // Tire screech (bandpass noise)
        this.tireOsc = this.ctx.createOscillator();
        this.tireOsc.type = "square";
        const tireFilter = this.ctx.createBiquadFilter();
        tireFilter.type = "bandpass";
        tireFilter.frequency.setValueAtTime(900, this.ctx.currentTime);
        tireFilter.Q.setValueAtTime(4.0, this.ctx.currentTime);
        this.tireGain = this.ctx.createGain();
        this.tireGain.gain.setValueAtTime(0, this.ctx.currentTime);
        this.tireOsc.connect(tireFilter);
        tireFilter.connect(this.tireGain);
        this.tireGain.connect(this.ctx.destination);
        this.tireOsc.start();

        // Police Siren
        this.sirenOsc = this.ctx.createOscillator();
        this.sirenOsc.type = "triangle";
        this.sirenGain = this.ctx.createGain();
        this.sirenGain.gain.setValueAtTime(0, this.ctx.currentTime);
        this.sirenOsc.connect(this.sirenGain);
        this.sirenGain.connect(this.ctx.destination);
        this.sirenOsc.start();

        this.startRadio();
      } catch (e) {
        console.warn("Audio not supported", e);
      }
    },

    updateEngine(speedRatio, isDriving, isActiva = true) {
      if (!this.ctx || !this.engineGain) return;
      const now = this.ctx.currentTime;
      if (isDriving) {
        this.engineGain.gain.setTargetAtTime(0.09 + speedRatio * 0.12, now, 0.05);
        // Activa 6G produces a distinctive smooth CVT revving tone
        const baseFreq = isActiva ? 75 : 45;
        const revFreq = isActiva ? 230 : 150;
        this.engineOsc.frequency.setTargetAtTime(baseFreq + speedRatio * revFreq, now, 0.06);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      }
    },

    updateDrift(isDrifting) {
      if (!this.ctx || !this.tireGain) return;
      const now = this.ctx.currentTime;
      this.tireGain.gain.setTargetAtTime(isDrifting ? 0.09 : 0, now, 0.04);
    },

    updateSiren(active) {
      if (!this.ctx || !this.sirenGain) return;
      const now = this.ctx.currentTime;
      if (active) {
        this.sirenGain.gain.setTargetAtTime(0.12, now, 0.05);
        const freq = 600 + Math.sin(now * 8) * 220;
        this.sirenOsc.frequency.setValueAtTime(freq, now);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
      }
    },

    crashSound() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.25);
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    },

    honk() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      // Authentic Indian Honda Activa sharp double-pulse peep-peep horn
      [0, 0.11].forEach((offset) => {
        [698.46, 783.99].forEach((freq) => {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, now + offset);
          gain.gain.setValueAtTime(0.20, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.08);
        });
      });
    },

    startRadio() {
      if (this.musicTimer) clearInterval(this.musicTimer);
      this.musicTimer = setInterval(() => {
        if (!this.ctx || STATE.radioStation === 0) return;
        this.musicStep = (this.musicStep + 1) % 16;
        
        // Synthwave notes (Station 1) or Desi Beats (Station 2)
        const scale = STATE.radioStation === 1 ? [130.81, 146.83, 164.81, 196.0, 220.0] : [110.0, 130.81, 146.83, 174.61, 196.0];
        const note = scale[this.musicStep % scale.length];

        if (this.musicStep % 2 === 0) {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = STATE.radioStation === 1 ? "sawtooth" : "triangle";
          osc.frequency.setValueAtTime(note, this.ctx.currentTime);
          gain.gain.setValueAtTime(0.035, this.ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.16);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start();
          osc.stop(this.ctx.currentTime + 0.16);
        }
      }, 140);
    },
  };

  // --- Particles System ---
  const particles = [];
  function addParticle(x, y, vx, vy, color, life, size) {
    particles.push({ x, y, vx, vy, color, life, maxLife: life, size });
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function drawParticles(ctx, camX, camY, zoom, cx, cy) {
    particles.forEach((p) => {
      const sx = cx + (p.x - camX) * zoom;
      const sy = cy - (p.y - camY) * zoom; // Invert y for screen space
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color.replace("ALPHA", alpha.toFixed(2));
      ctx.beginPath();
      ctx.arc(sx, sy, p.size * zoom, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // --- Rigid-Body Vehicle Physics Class ---
  class Vehicle {
    constructor(opts) {
      this.x = opts.x || 0;
      this.y = opts.y || 0;
      this.heading = opts.heading || 0; // radians
      this.vx = 0;
      this.vy = 0;
      this.angularVel = 0;
      this.steer = 0;
      this.throttle = 0;
      this.handbrake = false;

      this.type = opts.type || "activa"; // 'activa', 'auto', 'scooter', 'police', 'bus', 'hatchback'
      this.color = opts.color || (this.type === "activa" ? "#1d4ed8" : "#0284c7");
      this.health = 100;
      this.isPlayer = !!opts.isPlayer;
      this.driverInside = true;
      this.lean = 0; // Dynamic lean angle for two-wheelers

      // Type-specific vehicle dynamics
      if (this.type === "activa" || this.type === "scooter") {
        // Authentic Honda Activa 6G: nimble, quick pickup, agile steering & lean
        this.width = 1.15;
        this.length = 2.4;
        this.mass = 107;
        this.maxSpeed = 22;  // ~79 km/h
        this.accel = 26;     // Fast responsive throttle pickup
        this.grip = 9.4;
        this.turnSpeed = 3.9; // Quick flickable scooter steering
      } else if (this.type === "auto") {
        this.width = 1.9;
        this.length = 3.2;
        this.mass = 450;
        this.maxSpeed = 16;  // ~58 km/h
        this.accel = 16;
        this.grip = 7.5;
        this.turnSpeed = 3.2;
      } else if (this.type === "police") {
        this.width = 2.1;
        this.length = 4.4;
        this.mass = 1400;
        this.maxSpeed = 26;  // ~94 km/h
        this.accel = 24;
        this.grip = 9.0;
        this.turnSpeed = 2.8;
      } else if (this.type === "bus") {
        this.width = 2.8;
        this.length = 9.5;
        this.mass = 6500;
        this.maxSpeed = 14;
        this.accel = 9;
        this.grip = 11.0;
        this.turnSpeed = 1.6;
      } else {
        // Standard Hatchback ("Belagavi Cruiser")
        this.width = 2.0;
        this.length = 4.0;
        this.mass = 950;
        this.maxSpeed = 23;  // ~83 km/h
        this.accel = 22;
        this.grip = 8.5;
        this.turnSpeed = 2.9;
      }

      this.driftScore = 0;
      this.isDrifting = false;
    }

    update(dt) {
      if (this.health <= 0) {
        // Vehicle wrecked
        this.vx *= 0.92;
        this.vy *= 0.92;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        if (Math.random() < 0.3) {
          addParticle(this.x, this.y, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, "rgba(50,50,50,ALPHA)", 1.2, 5);
        }
        return;
      }

      // Unit vectors
      const fx = Math.cos(this.heading);
      const fy = Math.sin(this.heading);
      const rx = -Math.sin(this.heading);
      const ry = Math.cos(this.heading);

      // Velocity in local vehicle coordinates
      const forwardVel = this.vx * fx + this.vy * fy;
      const lateralVel = this.vx * rx + this.vy * ry;

      // Engine traction force
      let traction = 0;
      if (this.throttle > 0) {
        traction = this.throttle * this.accel;
      } else if (this.throttle < 0) {
        // Brake or reverse
        if (forwardVel > 0.5) {
          traction = this.throttle * this.accel * 1.6; // Strong brake
        } else {
          traction = this.throttle * this.accel * 0.6; // Reverse
        }
      }

      // Lateral drift & friction physics
      const slipThreshold = this.handbrake ? 1.0 : 3.5;
      this.isDrifting = Math.abs(lateralVel) > slipThreshold && Math.abs(forwardVel) > 4.0;

      let lateralFriction = this.grip;
      if (this.isDrifting || this.handbrake) {
        lateralFriction = this.grip * 0.32; // Drop grip for realistic drift slides!
        this.driftScore += Math.abs(lateralVel) * dt * 10;
        audio.updateDrift(this.isPlayer);

        // Leave tire skidmarks
        leaveSkidmark(this, fx, fy, rx, ry);

        // Tire smoke particles
        if (Math.random() < 0.4) {
          const rearDist = -this.length * 0.4;
          const smokeX = this.x + fx * rearDist;
          const smokeY = this.y + fy * rearDist;
          addParticle(smokeX, smokeY, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, "rgba(220,220,220,ALPHA)", 0.6, 4);
        }
      } else if (this.isPlayer) {
        audio.updateDrift(false);
      }

      // Accelerations
      const drag = forwardVel * Math.abs(forwardVel) * 0.003 + forwardVel * 0.4;
      const forwardAccel = traction - drag;
      const lateralAccel = -lateralVel * lateralFriction;

      // Integrate velocity
      this.vx += (fx * forwardAccel + rx * lateralAccel) * dt;
      this.vy += (fy * forwardAccel + ry * lateralAccel) * dt;

      // Speed clamp
      const currentSpeed = Math.hypot(this.vx, this.vy);
      if (currentSpeed > this.maxSpeed) {
        const factor = this.maxSpeed / currentSpeed;
        this.vx *= factor;
        this.vy *= factor;
      }

      // Steering & rotation
      if (Math.abs(forwardVel) > 0.2) {
        const dir = forwardVel > 0 ? 1 : -1;
        const speedFactor = Math.min(1.0, currentSpeed / 8.0);
        this.heading += this.steer * this.turnSpeed * dt * dir * speedFactor;
      }

      // Handbrake rotation whip
      if (this.handbrake && Math.abs(this.steer) > 0.1) {
        this.heading += this.steer * 2.8 * dt;
      }

      // Position update
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Dynamic lean angle for Activa 6G (inwards into turns)
      if (this.type === "activa" || this.type === "scooter") {
        const targetLean = Math.max(-0.4, Math.min(0.4, this.steer * 0.35 + (lateralVel / (this.maxSpeed || 22)) * 0.25));
        this.lean += (targetLean - this.lean) * dt * 10;
      }

      // Exhaust particles when accelerating
      if (this.throttle > 0 && Math.random() < 0.3) {
        const exhaustX = this.x - fx * (this.length * 0.5);
        const exhaustY = this.y - fy * (this.length * 0.5);
        addParticle(exhaustX, exhaustY, -fx * 2, -fy * 2, "rgba(100,100,100,ALPHA)", 0.4, 3);
      }
    }

    draw(ctx, camX, camY, zoom, cx, cy) {
      const sx = cx + (this.x - camX) * zoom;
      const sy = cy - (this.y - camY) * zoom; // Inverted Y

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-this.heading); // Invert rotation for screen coords

      const w = this.width * zoom;
      const l = this.length * zoom;

      // Vehicle Drop Shadow (GTA 1 2.5D visual depth) - Activa handles its own dynamic shadow
      if (this.type !== "activa" && this.type !== "scooter") {
        ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
        ctx.fillRect(-l * 0.5 + 4, -w * 0.5 + 4, l, w);
      }

      // Draw Vehicle Body by Type
      if (this.type === "activa" || this.type === "scooter") {
        // --- HONDA ACTIVA 6G (AUTHENTIC TOP-DOWN WITH LEAN & MUSCULAR RIDER) ---
        this.drawActiva(ctx, l, w, zoom);

      } else if (this.type === "auto") {
        // Auto-Rickshaw (Yellow roof, green lower body, narrow front)
        ctx.fillStyle = "#15803d"; // Green lower
        ctx.beginPath();
        ctx.roundRect(-l * 0.5, -w * 0.5, l, w, 4);
        ctx.fill();

        ctx.fillStyle = "#facc15"; // Yellow hood & roof
        ctx.beginPath();
        ctx.roundRect(-l * 0.3, -w * 0.45, l * 0.75, w * 0.9, 6);
        ctx.fill();

        // Windshield
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(l * 0.2, -w * 0.35, l * 0.15, w * 0.7);

        // Single front headlight
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(l * 0.45, -w * 0.15, 3, w * 0.3);

      } else if (this.type === "police") {
        // Police Interceptor (White body, blue doors, flashing beacon)
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(-l * 0.5, -w * 0.5, l, w);

        // Blue police stripe
        ctx.fillStyle = "#1d4ed8";
        ctx.fillRect(-l * 0.2, -w * 0.52, l * 0.4, w * 1.04);

        // Windshield & rear glass
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(l * 0.12, -w * 0.38, l * 0.18, w * 0.76);
        ctx.fillRect(-l * 0.35, -w * 0.38, l * 0.14, w * 0.76);

        // Flashing Red & Blue Police Roof Siren
        const flash = Math.floor(Date.now() / 150) % 2 === 0;
        ctx.fillStyle = flash ? "#ef4444" : "#3b82f6";
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 12;
        ctx.fillRect(-l * 0.05, -w * 0.25, l * 0.1, w * 0.5);
        ctx.shadowBlur = 0;

      } else {
        // Hatchback / Sedan
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.roundRect(-l * 0.5, -w * 0.5, l, w, 5);
        ctx.fill();

        // Dark Roof / Pillars
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.roundRect(-l * 0.3, -w * 0.42, l * 0.55, w * 0.84, 4);
        ctx.fill();

        // Tinted Windows
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(l * 0.08, -w * 0.36, l * 0.14, w * 0.72);
        ctx.fillRect(-l * 0.25, -w * 0.36, l * 0.12, w * 0.72);

        // Headlights
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(l * 0.46, -w * 0.42, 3, w * 0.24);
        ctx.fillRect(l * 0.46, w * 0.18, 3, w * 0.24);

        // Taillights
        ctx.fillStyle = (this.throttle < 0 || this.handbrake) ? "#ff0000" : "#991b1b";
        ctx.fillRect(-l * 0.5, -w * 0.44, 3, w * 0.25);
        ctx.fillRect(-l * 0.5, w * 0.19, 3, w * 0.25);
      }

      ctx.restore();

      // Dynamic Conical Headlight Beams casting onto the street
      if (this.health > 0) {
        this.drawHeadlightBeams(ctx, sx, sy, zoom);
      }
    }

    drawActiva(ctx, l, w, zoom) {
      const leanY = (this.lean || 0) * 12 * zoom;

      // 1. Scooter Drop Shadow (soft offset with dynamic lean shift)
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.beginPath();
      ctx.ellipse(2, 4 + leanY * 0.3, l * 0.46, w * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Telescopic Front Suspension & Front Wheel
      // Black front rubber tire
      ctx.fillStyle = "#18181b";
      ctx.beginPath();
      ctx.roundRect(l * 0.30, -w * 0.13, l * 0.18, w * 0.26, 3 * zoom);
      ctx.fill();

      // Silver alloy rim center
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(l * 0.34, -w * 0.06, l * 0.10, w * 0.12);

      // Front telescopic forks in chrome/silver
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(l * 0.26, -w * 0.17, l * 0.08, w * 0.05);
      ctx.fillRect(l * 0.26, w * 0.12, l * 0.08, w * 0.05);

      // 3. Aerodynamic Front Mudguard (Honda Activa Pearl Siren Blue)
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.roundRect(l * 0.24, -w * 0.19, l * 0.18, w * 0.38, 5 * zoom);
      ctx.fill();
      // Mudguard gloss reflection
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      ctx.fillRect(l * 0.28, -w * 0.07, l * 0.12, w * 0.14);

      // 4. Rear Engine Casing, Tire & Silencer/Exhaust
      // Rear tire
      ctx.fillStyle = "#18181b";
      ctx.fillRect(-l * 0.44, -w * 0.15, l * 0.18, w * 0.30);

      // Black engine CVT transmission casing on left
      ctx.fillStyle = "#27272a";
      ctx.beginPath();
      ctx.roundRect(-l * 0.38, -w * 0.35, l * 0.24, w * 0.18, 3 * zoom);
      ctx.fill();

      // Black exhaust muffler on right flank
      ctx.fillStyle = "#18181b";
      ctx.beginPath();
      ctx.roundRect(-l * 0.44, w * 0.23, l * 0.36, w * 0.16, 4 * zoom);
      ctx.fill();

      // Chrome heat protection shield on exhaust
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.roundRect(-l * 0.40, w * 0.25, l * 0.26, w * 0.11, 2 * zoom);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
      ctx.fillRect(-l * 0.36, w * 0.27, l * 0.18, w * 0.04);

      // 5. Main Rear Body Cowl (Signature Activa Curving Panels)
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.moveTo(l * 0.06, -w * 0.38 + leanY * 0.2);
      ctx.lineTo(-l * 0.38, -w * 0.38 + leanY * 0.2);
      ctx.quadraticCurveTo(-l * 0.48, -w * 0.22, -l * 0.48, 0);
      ctx.quadraticCurveTo(-l * 0.48, w * 0.22, -l * 0.38, w * 0.38 + leanY * 0.2);
      ctx.lineTo(l * 0.06, w * 0.38 + leanY * 0.2);
      ctx.closePath();
      ctx.fill();

      // Metallic body bevel & specular shine
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 1.6 * zoom;
      ctx.stroke();

      // Chrome 3D "Activa 6G" side emblem accents
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-l * 0.28, -w * 0.36 + leanY * 0.2, l * 0.14, w * 0.04);
      ctx.fillRect(-l * 0.28, w * 0.32 + leanY * 0.2, l * 0.14, w * 0.04);

      // 6. Flat Textured Floorboard / Footboard (Hallmark of Honda Activa)
      ctx.fillStyle = "#18181b"; // Dark rubber footboard
      ctx.beginPath();
      ctx.roundRect(-l * 0.05, -w * 0.34, l * 0.22, w * 0.68, 3 * zoom);
      ctx.fill();
      // Rubber floorboard anti-skid grip ridges
      ctx.fillStyle = "#27272a";
      for (let rib = -2; rib <= 2; rib++) {
        ctx.fillRect(-l * 0.02 + rib * 3.5 * zoom, -w * 0.28, 1.6 * zoom, w * 0.56);
      }
      // Inner apron luggage hook & ignition key slot
      ctx.fillStyle = "#09090b";
      ctx.fillRect(l * 0.12, -w * 0.06, l * 0.04, w * 0.12);

      // 7. Sculpted Front Apron (Leg Shield with Chrome Honda Wing V)
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.roundRect(l * 0.12, -w * 0.36, l * 0.14, w * 0.72, 4 * zoom);
      ctx.fill();

      // Chrome Honda Wing V-garnish in apron center
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(l * 0.24, 0);
      ctx.lineTo(l * 0.18, -w * 0.18);
      ctx.lineTo(l * 0.20, -w * 0.18);
      ctx.lineTo(l * 0.25, 0);
      ctx.lineTo(l * 0.20, w * 0.18);
      ctx.lineTo(l * 0.18, w * 0.18);
      ctx.closePath();
      ctx.fill();

      // Amber turn indicator lenses on apron flanks
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(l * 0.20, -w * 0.34, l * 0.04, w * 0.09);
      ctx.fillRect(l * 0.20, w * 0.25, l * 0.04, w * 0.09);

      // 8. Handlebars, LED Headlamp & Chrome Rear-View Mirrors
      // Handlebar crossbar cowl in body color
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.roundRect(l * 0.18, -w * 0.44 + leanY * 0.4, l * 0.07, w * 0.88, 3 * zoom);
      ctx.fill();

      // Central LED Diamond Headlamp with bright beam glow
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 8 * zoom;
      ctx.beginPath();
      ctx.roundRect(l * 0.23, -w * 0.14 + leanY * 0.4, l * 0.04, w * 0.28, 2 * zoom);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Speedometer & instrument pod
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(l * 0.17, -w * 0.11 + leanY * 0.4, l * 0.04, w * 0.22);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(l * 0.18, -w * 0.07 + leanY * 0.4, l * 0.02, w * 0.14);

      // Black rubber handgrips & silver brake levers
      ctx.fillStyle = "#09090b";
      ctx.fillRect(l * 0.17, -w * 0.54 + leanY * 0.4, l * 0.08, w * 0.12);
      ctx.fillRect(l * 0.17, w * 0.42 + leanY * 0.4, l * 0.08, w * 0.12);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(l * 0.23, -w * 0.52 + leanY * 0.4, l * 0.05, w * 0.03);
      ctx.fillRect(l * 0.23, w * 0.49 + leanY * 0.4, l * 0.05, w * 0.03);

      // Rear-view mirrors extending outward on chrome stalks
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.6 * zoom;
      // Left mirror stalk & oval mirror
      ctx.beginPath();
      ctx.moveTo(l * 0.20, -w * 0.40 + leanY * 0.4);
      ctx.lineTo(l * 0.28, -w * 0.62 + leanY * 0.4);
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.ellipse(l * 0.30, -w * 0.65 + leanY * 0.4, l * 0.035, w * 0.065, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.ellipse(l * 0.30, -w * 0.65 + leanY * 0.4, l * 0.02, w * 0.045, 0.3, 0, Math.PI * 2);
      ctx.fill();

      // Right mirror stalk & oval mirror
      ctx.beginPath();
      ctx.moveTo(l * 0.20, w * 0.40 + leanY * 0.4);
      ctx.lineTo(l * 0.28, w * 0.62 + leanY * 0.4);
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.ellipse(l * 0.30, w * 0.65 + leanY * 0.4, l * 0.035, w * 0.065, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.ellipse(l * 0.30, w * 0.65 + leanY * 0.4, l * 0.02, w * 0.045, -0.3, 0, Math.PI * 2);
      ctx.fill();

      // 9. Wide Plush 2-Seater Contoured Cushion Seat
      ctx.fillStyle = "#18181b"; // Deep black leather
      ctx.beginPath();
      ctx.roundRect(-l * 0.34, -w * 0.28, l * 0.38, w * 0.56, [4 * zoom, 8 * zoom, 8 * zoom, 4 * zoom]);
      ctx.fill();
      // Seat partition stitching dividing rider & pillion
      ctx.strokeStyle = "#3f3f46";
      ctx.lineWidth = 1.4 * zoom;
      ctx.beginPath();
      ctx.moveTo(-l * 0.12, -w * 0.26);
      ctx.lineTo(-l * 0.12, w * 0.26);
      ctx.stroke();

      // 10. Aluminum / Silver Pillion Grab Rail
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 3.0 * zoom;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(-l * 0.36, 0, w * 0.26, Math.PI * 0.45, Math.PI * 1.55, false);
      ctx.stroke();

      // 11. Rear Tail Light & Turn Indicators
      const isBraking = this.throttle < 0 || this.handbrake;
      ctx.fillStyle = isBraking ? "#ff0000" : "#dc2626";
      if (isBraking) {
        ctx.shadowColor = "#ff0000";
        ctx.shadowBlur = 8 * zoom;
      }
      ctx.beginPath();
      ctx.roundRect(-l * 0.48, -w * 0.14, l * 0.04, w * 0.28, 2 * zoom);
      ctx.fill();
      ctx.shadowBlur = 0;
      // Rear amber turn signals
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(-l * 0.47, -w * 0.24, l * 0.03, w * 0.08);
      ctx.fillRect(-l * 0.47, w * 0.16, l * 0.03, w * 0.08);

      // 12. MUSCULAR RIDER (THE MAN ON THE ACTIVA)
      if (this.driverInside) {
        this.drawMuscularRider(ctx, l, w, zoom, leanY);
      }
    }

    drawMuscularRider(ctx, l, w, zoom, leanY) {
      const riderLean = leanY * 0.45;

      // 1. Muscular Legs resting on the Activa floorboard
      ctx.fillStyle = "#1e293b"; // Athletic gym shorts / pants
      // Left leg
      ctx.beginPath();
      ctx.roundRect(-l * 0.14, -w * 0.36 + riderLean * 0.4, l * 0.22, w * 0.14, 4 * zoom);
      ctx.fill();
      // Right leg
      ctx.beginPath();
      ctx.roundRect(-l * 0.14, w * 0.22 + riderLean * 0.4, l * 0.22, w * 0.14, 4 * zoom);
      ctx.fill();

      // White sneakers on floorboard
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(l * 0.06, -w * 0.34 + riderLean * 0.4, l * 0.06, w * 0.10);
      ctx.fillRect(l * 0.06, w * 0.24 + riderLean * 0.4, l * 0.06, w * 0.10);

      // 2. Broad Muscular Back & Torso (Gym Tank Top)
      const skinColor = "#c58252";
      const skinHighlight = "#d4976a";
      const tankColor = "#0f172a"; // Fitted black gym tank top

      ctx.save();
      ctx.translate(0, riderLean);

      // Muscular deltoids (shoulders)
      ctx.fillStyle = skinColor;
      // Left shoulder
      ctx.beginPath();
      ctx.ellipse(-l * 0.04, -w * 0.32, l * 0.09, w * 0.13, -0.2, 0, Math.PI * 2);
      ctx.fill();
      // Right shoulder
      ctx.beginPath();
      ctx.ellipse(-l * 0.04, w * 0.32, l * 0.09, w * 0.13, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Gym vest / tank top body with athletic V-taper
      ctx.fillStyle = tankColor;
      ctx.beginPath();
      ctx.moveTo(-l * 0.16, -w * 0.24);
      ctx.lineTo(-l * 0.02, -w * 0.28);
      ctx.lineTo(l * 0.02, -w * 0.14);
      ctx.lineTo(l * 0.02, w * 0.14);
      ctx.lineTo(-l * 0.02, w * 0.28);
      ctx.lineTo(-l * 0.16, w * 0.24);
      ctx.closePath();
      ctx.fill();

      // Tank top trim
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.2 * zoom;
      ctx.stroke();

      // 3. Powerful Muscular Arms extending forward to handlebars
      ctx.strokeStyle = skinColor;
      ctx.lineWidth = 5.2 * zoom;
      ctx.lineCap = "round";
      // Left arm
      ctx.beginPath();
      ctx.moveTo(-l * 0.04, -w * 0.30);
      ctx.quadraticCurveTo(l * 0.08, -w * 0.48, l * 0.20, -w * 0.46);
      ctx.stroke();
      // Right arm
      ctx.beginPath();
      ctx.moveTo(-l * 0.04, w * 0.30);
      ctx.quadraticCurveTo(l * 0.08, w * 0.48, l * 0.20, w * 0.46);
      ctx.stroke();

      // Muscle highlights / definition
      ctx.strokeStyle = skinHighlight;
      ctx.lineWidth = 1.8 * zoom;
      ctx.beginPath();
      ctx.moveTo(-l * 0.02, -w * 0.30);
      ctx.lineTo(l * 0.12, -w * 0.44);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-l * 0.02, w * 0.30);
      ctx.lineTo(l * 0.12, w * 0.44);
      ctx.stroke();

      // Riding gloves gripping handlebars
      ctx.fillStyle = "#18181b";
      ctx.beginPath();
      ctx.arc(l * 0.20, -w * 0.46, 3.2 * zoom, 0, Math.PI * 2);
      ctx.arc(l * 0.20, w * 0.46, 3.2 * zoom, 0, Math.PI * 2);
      ctx.fill();

      // 4. Muscular Trapezius Neck & Head / Helmet
      ctx.fillStyle = skinColor;
      ctx.fillRect(-l * 0.06, -w * 0.08, l * 0.06, w * 0.16);

      // Glossy Black Rider Helmet with Cyan Visor Gleam
      ctx.fillStyle = "#09090b";
      ctx.beginPath();
      ctx.ellipse(-l * 0.03, 0, l * 0.075, w * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();

      // Visor reflection
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.ellipse(l * 0.015, 0, l * 0.025, w * 0.12, 0, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.fill();

      // Helmet gloss line
      ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
      ctx.lineWidth = 1.4 * zoom;
      ctx.beginPath();
      ctx.arc(-l * 0.04, 0, w * 0.14, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();

      ctx.restore();
    }

    drawHeadlightBeams(ctx, sx, sy, zoom) {
      const isActiva = this.type === "activa" || this.type === "scooter";
      const beamLen = (this.type === "police" ? 180 : (isActiva ? 150 : 130)) * (zoom / 1.25);
      const beamSpread = isActiva ? 0.38 : 0.45;
      const angle = -this.heading;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle);

      const grad = ctx.createRadialGradient(20, 0, 5, 20 + beamLen * 0.5, 0, beamLen);
      grad.addColorStop(0, "rgba(255, 252, 235, 0.45)");
      grad.addColorStop(1, "rgba(255, 252, 235, 0.0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(15, -5);
      ctx.lineTo(beamLen, -Math.sin(beamSpread) * beamLen);
      ctx.lineTo(beamLen, Math.sin(beamSpread) * beamLen);
      ctx.lineTo(15, 6);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  // --- Pedestrian Class ---
  class Pedestrian {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.heading = Math.random() * Math.PI * 2;
      this.speed = 1.6 + Math.random() * 1.2;
      this.shirtColor = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6"][Math.floor(Math.random() * 5)];
      this.alive = true;
      this.walkTimer = Math.random() * 10;
    }

    update(dt, playerCar) {
      if (!this.alive) return;
      this.walkTimer += dt;

      // Flee from speeding car
      const dPlayer = Math.hypot(this.x - playerCar.x, this.y - playerCar.y);
      if (dPlayer < 12 && Math.hypot(playerCar.vx, playerCar.vy) > 3) {
        // Panic dive away from car!
        this.heading = Math.atan2(this.y - playerCar.y, this.x - playerCar.x);
        this.speed = 4.8;
      } else {
        if (this.walkTimer > 4.0) {
          this.heading += (Math.random() - 0.5) * 1.5;
          this.walkTimer = 0;
          this.speed = 1.6 + Math.random() * 1.2;
        }
      }

      this.x += Math.cos(this.heading) * this.speed * dt;
      this.y += Math.sin(this.heading) * this.speed * dt;
    }

    draw(ctx, camX, camY, zoom, cx, cy) {
      const sx = cx + (this.x - camX) * zoom;
      const sy = cy - (this.y - camY) * zoom;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-this.heading);

      if (this.alive) {
        // Pedestrian body from top view
        ctx.fillStyle = this.shirtColor;
        ctx.beginPath();
        ctx.arc(0, 0, 3.5 * zoom, 0, Math.PI * 2);
        ctx.fill();

        // Head
        ctx.fillStyle = "#deb887";
        ctx.beginPath();
        ctx.arc(0, 0, 2.2 * zoom, 0, Math.PI * 2);
        ctx.fill();

        // Shoulders
        ctx.fillStyle = this.shirtColor;
        ctx.fillRect(-2 * zoom, -4 * zoom, 4 * zoom, 8 * zoom);
      } else {
        // Fallen pedestrian (splat)
        ctx.fillStyle = "#991b1b";
        ctx.beginPath();
        ctx.arc(0, 0, 4 * zoom, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // --- World Entities ---
  const player = {
    onFoot: false,
    x: CITY.start.x + 12,
    y: CITY.start.y - 12,
    heading: -1.5,
    speed: 5.0,
    vehicle: null,
  };

  // Disregard the car: Player starts on a fully designed Honda Activa 6G (Pearl Siren Blue)
  const playerActiva = new Vehicle({
    x: CITY.start.x + 12,
    y: CITY.start.y - 12,
    heading: -1.5,
    type: "activa",
    color: "#1d4ed8", // Signature Honda Activa 6G Pearl Siren Blue
    isPlayer: true,
  });
  player.vehicle = playerActiva;

  const vehicles = [playerActiva];
  const pedestrians = [];

  // Spawn Initial Belagavi Traffic (Activas, Auto-Rickshaws, Buses, Police)
  function spawnTraffic() {
    const types = ["activa", "auto", "activa", "police", "auto", "bus", "activa"];
    const colors = ["#1d4ed8", "#18181b", "#b91c1c", "#f59e0b", "#64748b", "#0284c7"];

    const segments = CITY.trafficSegments || [];
    for (let i = 0; i < Math.min(22, segments.length); i += 2) {
      const seg = segments[(i * 4) % segments.length];
      if (!seg) continue;
      const t = Math.random();
      const vx = seg.p0[0] + (seg.p1[0] - seg.p0[0]) * t;
      const vy = seg.p0[1] + (seg.p1[1] - seg.p0[1]) * t;
      const angle = Math.atan2(seg.p1[1] - seg.p0[1], seg.p1[0] - seg.p0[0]);

      const veh = new Vehicle({
        x: vx,
        y: vy,
        heading: angle,
        type: types[i % types.length],
        color: colors[i % colors.length],
        isPlayer: false,
      });
      veh.targetX = seg.p1[0];
      veh.targetY = seg.p1[1];
      vehicles.push(veh);

      // Add pedestrians along roadside
      pedestrians.push(new Pedestrian(vx + (Math.random() - 0.5) * 14, vy + (Math.random() - 0.5) * 14));
    }
  }
  spawnTraffic();

  // --- Tire Skidmark Buffer Logic ---
  function leaveSkidmark(veh, fx, fy, rx, ry) {
    const rearDist = -veh.length * 0.42;
    const halfW = veh.width * 0.38;

    const t1X = veh.x + fx * rearDist + rx * halfW;
    const t1Y = veh.y + fy * rearDist + ry * halfW;
    const t2X = veh.x + fx * rearDist - rx * halfW;
    const t2Y = veh.y + fy * rearDist - ry * halfW;

    skidCtx.fillStyle = "rgba(10, 10, 10, 0.12)";
    const r = 2.5;
    skidCtx.beginPath();
    skidCtx.arc(t1X, t1Y, r, 0, Math.PI * 2);
    skidCtx.arc(t2X, t2Y, r, 0, Math.PI * 2);
    skidCtx.fill();
  }

  // --- Collision Detection & Resolution ---
  function handleCollisions() {
    const activeVeh = player.vehicle;

    // 1. Vehicle vs Vehicle
    for (let i = 0; i < vehicles.length; i++) {
      for (let j = i + 1; j < vehicles.length; j++) {
        const v1 = vehicles[i];
        const v2 = vehicles[j];
        const dx = v2.x - v1.x;
        const dy = v2.y - v1.y;
        const dist = Math.hypot(dx, dy);
        const minDist = (v1.width + v2.width) * 0.55;

        if (dist < minDist && dist > 0.01) {
          // Elastic impact bounce & screen shake
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;

          v1.x -= nx * overlap * 0.5;
          v1.y -= ny * overlap * 0.5;
          v2.x += nx * overlap * 0.5;
          v2.y += ny * overlap * 0.5;

          const relVx = v2.vx - v1.vx;
          const relVy = v2.vy - v1.vy;
          const impulse = (relVx * nx + relVy * ny) * 0.8;

          v1.vx += nx * impulse;
          v1.vy += ny * impulse;
          v2.vx -= nx * impulse;
          v2.vy -= ny * impulse;

          // Impact effects
          const impactSpeed = Math.abs(impulse);
          if (impactSpeed > 2.0) {
            audio.crashSound();
            for (let k = 0; k < 6; k++) {
              addParticle((v1.x + v2.x) * 0.5, (v1.y + v2.y) * 0.5, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, "rgba(255,200,50,ALPHA)", 0.35, 3);
            }
            if (v1 === activeVeh || v2 === activeVeh) {
              STATE.health = Math.max(0, STATE.health - Math.round(impactSpeed * 3));
              if (v1.type === "police" || v2.type === "police") {
                triggerWanted(1);
              }
            }
          }
        }
      }
    }

    // 2. Vehicle vs Buildings
    if (activeVeh) {
      const bldgs = CITY.buildings || [];
      for (let i = 0; i < bldgs.length; i++) {
        const b = bldgs[i];
        const aabb = b.aabb; // [minx, miny, maxx, maxy]
        if (
          activeVeh.x > aabb[0] - 1.2 &&
          activeVeh.x < aabb[2] + 1.2 &&
          activeVeh.y > aabb[1] - 1.2 &&
          activeVeh.y < aabb[3] + 1.2
        ) {
          // Bounce off building wall
          activeVeh.vx *= -0.5;
          activeVeh.vy *= -0.5;
          activeVeh.x += activeVeh.vx * 0.1;
          activeVeh.y += activeVeh.vy * 0.1;
          audio.crashSound();
          STATE.health = Math.max(0, STATE.health - 5);
          showToast("CRASH! Vehicle damaged!");
        }
      }

      // 3. Vehicle vs Pedestrians
      for (let i = 0; i < pedestrians.length; i++) {
        const p = pedestrians[i];
        if (!p.alive) continue;
        const d = Math.hypot(p.x - activeVeh.x, p.y - activeVeh.y);
        if (d < activeVeh.width) {
          const speed = Math.hypot(activeVeh.vx, activeVeh.vy);
          if (speed > 4.0) {
            p.alive = false;
            STATE.cash += 100;
            triggerWanted(1);
            showToast("HIT & RUN! +$100 (Wanted Level Increased)");
          }
        }
      }
    }

    // 4. On-Foot Player vs Speeding Vehicles
    if (player.onFoot) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const dist = Math.hypot(v.x - player.x, v.y - player.y);
        if (dist < (v.width || 1.8) * 0.85) {
          const speed = Math.hypot(v.vx, v.vy);
          if (speed > 2.5) {
            audio.crashSound();
            STATE.health = Math.max(0, STATE.health - Math.round(speed * 6));
            player.x += (v.vx / speed) * 3;
            player.y += (v.vy / speed) * 3;
            showToast("OUCH! Hit by vehicle!");
          }
        }
      }
    }

    if (STATE.health <= 0 && !STATE.wasted) {
      triggerWasted();
    }
  }

  // --- Carjacking / Hijacking System ---
  function carjackNearest() {
    if (player.onFoot) {
      // Find nearest vehicle to hijack
      let nearest = null;
      let minD = 5.5; // hijack range
      vehicles.forEach((v) => {
        const d = Math.hypot(player.x - v.x, player.y - v.y);
        if (d < minD) {
          minD = d;
          nearest = v;
        }
      });

      if (nearest) {
        player.onFoot = false;
        player.vehicle = nearest;
        nearest.isPlayer = true;
        nearest.throttle = 0;

        const vehName = (nearest.type === "activa" || nearest.type === "scooter") ? "HONDA ACTIVA 6G" : nearest.type.toUpperCase();
        showToast(`MOUNTED ${vehName}! Ride on!`);
        audio.honk();

        // Ejected driver runs away
        const ejected = new Pedestrian(nearest.x + 2, nearest.y + 2);
        ejected.speed = 4.5;
        pedestrians.push(ejected);
      } else {
        showToast("No vehicle in range!");
      }
    } else {
      // Exit vehicle
      const current = player.vehicle;
      if (!current) return;
      current.isPlayer = false;
      player.onFoot = true;
      player.x = current.x + Math.sin(current.heading) * 2.2;
      player.y = current.y + Math.cos(current.heading) * 2.2;
      player.vehicle = null;
      showToast("Dismounted Activa. On foot (Man).");
    }
    updateHUDMode();
  }

  // --- Police Pursuit & Wanted System ---
  function triggerWanted(stars) {
    STATE.wantedStars = Math.min(5, STATE.wantedStars + stars);
    STATE.wantedTimer = 35.0; // Seconds to escape
    updateWantedDisplay();

    // Spawn Police Cruiser if not already spawned
    const hasPolice = vehicles.some((v) => v.type === "police");
    if (!hasPolice && STATE.wantedStars > 0) {
      const active = player.vehicle || player;
      const spawnDist = 90;
      const angle = Math.random() * Math.PI * 2;
      const cop = new Vehicle({
        x: active.x + Math.cos(angle) * spawnDist,
        y: active.y + Math.sin(angle) * spawnDist,
        heading: angle + Math.PI,
        type: "police",
        color: "#ffffff",
        isPlayer: false,
      });
      vehicles.push(cop);
      showToast("POLICE IN PURSUIT! Sirens active!");
    }
  }

  function updatePoliceAI(dt) {
    const active = player.vehicle || player;
    const hasStars = STATE.wantedStars > 0;
    audio.updateSiren(hasStars);

    vehicles.forEach((v) => {
      if (v.type === "police" && !v.isPlayer) {
        if (hasStars) {
          // Pursue player aggressively
          const dx = active.x - v.x;
          const dy = active.y - v.y;
          const targetHeading = Math.atan2(dy, dx);

          let diff = targetHeading - v.heading;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;

          v.steer = Math.max(-1, Math.min(1, diff * 3));
          v.throttle = 1;

          // Check if player is BUSTED (cornered at low speed)
          const dist = Math.hypot(dx, dy);
          const pSpeed = Math.hypot(active.vx || 0, active.vy || 0);
          if (dist < 4.5 && pSpeed < 1.5) {
            triggerBusted();
          }
        } else {
          // Patrol calmly
          v.throttle = 0.5;
        }
      } else if (!v.isPlayer) {
        // Civilian traffic navigates road segments
        if (v.targetX !== undefined && v.targetY !== undefined) {
          const tdx = v.targetX - v.x;
          const tdy = v.targetY - v.y;
          const dist = Math.hypot(tdx, tdy);
          if (dist < 12) {
            const segs = CITY.trafficSegments || [];
            if (segs.length > 0) {
              const rSeg = segs[Math.floor(Math.random() * segs.length)];
              v.targetX = rSeg.p1[0];
              v.targetY = rSeg.p1[1];
            }
          }
          const targetHeading = Math.atan2(tdy, tdx);
          let diff = targetHeading - v.heading;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;
          v.steer = Math.max(-0.8, Math.min(0.8, diff * 2.5));
          v.throttle = 0.65;
        } else {
          v.throttle = 0.55;
        }
      }
    });

    if (STATE.wantedStars > 0) {
      STATE.wantedTimer -= dt;
      if (STATE.wantedTimer <= 0) {
        STATE.wantedStars = 0;
        updateWantedDisplay();
        showToast("LOST THE COPS! Wanted level cleared.");
      }
    }
  }

  function triggerBusted() {
    if (STATE.busted || STATE.wasted) return;
    STATE.busted = true;
    STATE.cash = Math.max(0, STATE.cash - 500);
    document.getElementById("banner-busted").style.display = "block";
    audio.updateSiren(false);

    setTimeout(() => {
      document.getElementById("banner-busted").style.display = "none";
      STATE.busted = false;
      STATE.wantedStars = 0;
      updateWantedDisplay();
      // Respawn at Channamma Circle on Honda Activa
      if (player.vehicle) {
        player.vehicle.x = CITY.start.x + 12;
        player.vehicle.y = CITY.start.y - 12;
        player.vehicle.vx = 0;
        player.vehicle.vy = 0;
        player.vehicle.health = 100;
      }
      showToast("Respawned at Rani Channamma Circle. $500 fine paid.");
    }, 2800);
  }

  function triggerWasted() {
    if (STATE.wasted || STATE.busted) return;
    STATE.wasted = true;
    STATE.cash = Math.max(0, STATE.cash - 200); // Civil Hospital treatment charge
    audio.crashSound();
    audio.updateEngine(0, false);
    audio.updateSiren(false);

    const banner = document.getElementById("banner-wasted");
    if (banner) banner.style.display = "block";

    setTimeout(() => {
      if (banner) banner.style.display = "none";
      STATE.wasted = false;
      STATE.health = 100;
      STATE.wantedStars = 0;
      updateWantedDisplay();

      // Respawn outside Civil Hospital Belagavi on the Honda Activa 6G!
      const hospX = CITY.start.x + 8;
      const hospY = CITY.start.y + 130;

      if (player.vehicle) {
        player.vehicle.x = hospX;
        player.vehicle.y = hospY;
        player.vehicle.vx = 0;
        player.vehicle.vy = 0;
        player.vehicle.health = 100;
        player.vehicle.heading = -1.5;
      } else {
        player.x = hospX;
        player.y = hospY;
      }
      showToast("Treated at Civil Hospital Belagavi. $200 bill paid. Ride on!");
    }, 2800);
  }

  // --- Drawing City Canvas: GTA 1 Top-Down Style ---
  function drawCity(camX, camY, zoom) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    // 1. Dark Urban Background (Ground)
    ctx.fillStyle = "#1b281f"; // Belagavi grass/earth tone
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 2. Draw Roads with Sidewalks & Centerlines
    const roads = CITY.roads || [];
    roads.forEach((road) => {
      const pts = road.pts;
      if (pts.length < 2) return;

      const rw = road.width * zoom;

      // Sidewalk Curb
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = rw + 4 * zoom;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const sx = cx + (pts[i][0] - camX) * zoom;
        const sy = cy - (pts[i][1] - camY) * zoom;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // Asphalt Road Surface
      ctx.strokeStyle = "#1e242b";
      ctx.lineWidth = rw;
      ctx.stroke();

      // Dashed Centerlines for Wider Roads
      if (road.width >= 9.0) {
        ctx.strokeStyle = "#ffcc00";
        ctx.lineWidth = 1.8 * zoom;
        ctx.setLineDash([12 * zoom, 12 * zoom]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    // 3. Draw GPS Route Guide Line to CBT
    if (CITY.route && CITY.route.length > 1) {
      ctx.strokeStyle = "rgba(255, 183, 3, 0.75)";
      ctx.lineWidth = 4 * zoom;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < CITY.route.length; i++) {
        const sx = cx + (CITY.route[i][0] - camX) * zoom;
        const sy = cy - (CITY.route[i][1] - camY) * zoom;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // 4. Draw Persistent Skidmarks
    ctx.drawImage(skidCanvas, 0, 0);

    // 5. Draw Belagavi 2.5D Buildings with Rooftops & Details
    const bldgs = CITY.buildings || [];
    bldgs.forEach((b, idx) => {
      const pts = b.pts;
      if (pts.length < 3) return;

      // Drop shadow for architectural height
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const sx = cx + (pts[i][0] - camX) * zoom + 9;
        const sy = cy - (pts[i][1] - camY) * zoom + 9;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();

      // Building Rooftop
      const roofPalette = ["#334155", "#3f3f46", "#475569", "#2e384d", "#3b4252"];
      ctx.fillStyle = roofPalette[idx % roofPalette.length];
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let sumX = 0, sumY = 0;
      for (let i = 0; i < pts.length; i++) {
        const sx = cx + (pts[i][0] - camX) * zoom;
        const sy = cy - (pts[i][1] - camY) * zoom;
        sumX += sx; sumY += sy;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Calculate rooftop center for architectural props
      const bcx = sumX / pts.length;
      const bcy = sumY / pts.length;
      const aabb = b.aabb;
      const bw = (aabb[2] - aabb[0]) * zoom;
      const bh = (aabb[3] - aabb[1]) * zoom;

      // Only draw rooftop details on medium/large buildings
      if (bw > 16 && bh > 16) {
        // Overhead Blue Sintex Water Tank
        ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
        ctx.beginPath();
        ctx.ellipse(bcx + 8, bcy - 6 + 3, 4.5, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#0284c7"; // Sintex blue
        ctx.beginPath();
        ctx.arc(bcx + 8, bcy - 6, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0369a1";
        ctx.beginPath();
        ctx.arc(bcx + 8, bcy - 6, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Solar Water Heater Collector / Panels on every 3rd building
        if (idx % 3 === 0 && bw > 24) {
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(bcx - 12, bcy + 4, 10, 6);
          ctx.strokeStyle = "#94a3b8";
          ctx.lineWidth = 1;
          ctx.strokeRect(bcx - 12, bcy + 4, 10, 6);
        }

        // Rooftop Staircase Mumty Cabin on every 2nd building
        if (idx % 2 === 0 && bh > 22) {
          ctx.fillStyle = "#1e2430";
          ctx.fillRect(bcx - 6, bcy - 10, 7, 7);
          ctx.strokeStyle = "#475569";
          ctx.strokeRect(bcx - 6, bcy - 10, 7, 7);
        }
      }
    });

    // 6. Draw Belagavi Key Landmarks
    // --- LANDMARK 1: RANI CHANNAMMA CIRCLE (Kittur Rani Chennamma Monument & Karnataka Flag) ---
    const chX = cx + (CITY.start.x - camX) * zoom;
    const chY = cy - (CITY.start.y - camY) * zoom;

    // Outer Roundabout Kerb with Yellow-Black Chevron Curbs
    ctx.strokeStyle = "#09090b";
    ctx.lineWidth = 5 * zoom;
    ctx.beginPath();
    ctx.arc(chX, chY, 26 * zoom, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.5 * zoom;
    ctx.setLineDash([8 * zoom, 8 * zoom]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Roundabout Lush Green Lawn & Flowerbed
    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.arc(chX, chY, 23 * zoom, 0, Math.PI * 2);
    ctx.fill();

    // Circular inner decorative ring
    ctx.strokeStyle = "#86efac";
    ctx.lineWidth = 1.5 * zoom;
    ctx.beginPath();
    ctx.arc(chX, chY, 19 * zoom, 0, Math.PI * 2);
    ctx.stroke();

    // Historical Stone Fortress Pedestal
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(chX - 9 * zoom, chY - 9 * zoom, 18 * zoom, 18 * zoom);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2 * zoom;
    ctx.strokeRect(chX - 9 * zoom, chY - 9 * zoom, 18 * zoom, 18 * zoom);

    // Bronze Statue: Rani Kittur Chennamma on a Rearing War Horse
    ctx.fillStyle = "#451a03"; // Dark bronze horse
    ctx.beginPath();
    ctx.ellipse(chX - 2 * zoom, chY, 6 * zoom, 3.5 * zoom, -0.4, 0, Math.PI * 2);
    ctx.fill();
    // Reared horse neck & head
    ctx.beginPath();
    ctx.ellipse(chX + 3 * zoom, chY - 3 * zoom, 4 * zoom, 2.5 * zoom, 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Warrior Queen Rani Chennamma brandishing raised sword
    ctx.fillStyle = "#78350f";
    ctx.beginPath();
    ctx.arc(chX, chY - 2 * zoom, 3 * zoom, 0, Math.PI * 2);
    ctx.fill();
    // Shining silver sword
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2.0 * zoom;
    ctx.beginPath();
    ctx.moveTo(chX + 1 * zoom, chY - 4 * zoom);
    ctx.lineTo(chX + 7 * zoom, chY - 11 * zoom);
    ctx.stroke();

    // Tall Flagpole with fluttering KARNATAKA STATE FLAG (Yellow on top, Red on bottom)
    const poleX = chX + 7 * zoom;
    const poleY = chY + 5 * zoom;
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2.0 * zoom;
    ctx.beginPath();
    ctx.moveTo(poleX, poleY);
    ctx.lineTo(poleX, poleY - 24 * zoom);
    ctx.stroke();

    // Fluttering Karnataka Flag wave animation
    const flagWave = Math.sin(Date.now() / 220) * (2.5 * zoom);
    const flagW = 14 * zoom;
    const flagH = 4.5 * zoom;
    const fTop = poleY - 24 * zoom;

    // Top half: Yellow
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(poleX, fTop);
    ctx.lineTo(poleX + flagW, fTop + flagWave);
    ctx.lineTo(poleX + flagW, fTop + flagH + flagWave);
    ctx.lineTo(poleX, fTop + flagH);
    ctx.closePath();
    ctx.fill();

    // Bottom half: Red
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(poleX, fTop + flagH);
    ctx.lineTo(poleX + flagW, fTop + flagH + flagWave);
    ctx.lineTo(poleX + flagW, fTop + flagH * 2 + flagWave);
    ctx.lineTo(poleX, fTop + flagH * 2);
    ctx.closePath();
    ctx.fill();

    // Landmark Badge
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.shadowColor = "#000000";
    ctx.shadowBlur = 4;
    ctx.fillText("👑 RANI CHANNAMMA CIRCLE 👑", chX, chY - 28 * zoom);
    ctx.shadowBlur = 0;

    // --- LANDMARK 2: CIVIL HOSPITAL BELAGAVI (Emergency Campus North of Channamma Circle) ---
    const hospX = cx + (CITY.start.x - camX) * zoom;
    const hospY = cy - (CITY.start.y + 130 - camY) * zoom;

    // Hospital Campus Base
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(hospX - 32 * zoom + 6, hospY - 20 * zoom + 6, 64 * zoom, 40 * zoom);

    ctx.fillStyle = "#f8fafc"; // Clean white hospital exterior
    ctx.fillRect(hospX - 32 * zoom, hospY - 20 * zoom, 64 * zoom, 40 * zoom);
    ctx.strokeStyle = "#1e3a8a";
    ctx.lineWidth = 3 * zoom;
    ctx.strokeRect(hospX - 32 * zoom, hospY - 20 * zoom, 64 * zoom, 40 * zoom);

    // Red Cross Emblem
    ctx.fillStyle = "#dc2626";
    // Horizontal bar
    ctx.fillRect(hospX - 8 * zoom, hospY - 3 * zoom, 16 * zoom, 6 * zoom);
    // Vertical bar
    ctx.fillRect(hospX - 3 * zoom, hospY - 8 * zoom, 6 * zoom, 16 * zoom);

    // Ambulance parking bay
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(hospX - 28 * zoom, hospY + 8 * zoom, 16 * zoom, 9 * zoom);
    ctx.fillStyle = "#ef4444";
    ctx.font = "bold 9px sans-serif";
    ctx.fillText("AMBULANCE", hospX - 20 * zoom, hospY + 15 * zoom);

    // Hospital Header Sign
    ctx.fillStyle = "#ef4444";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText("🏥 CIVIL HOSPITAL BELAGAVI (EMERGENCY)", hospX, hospY - 24 * zoom);

    // --- LANDMARK 3: CBT (BELGAUM CITY BUS STAND) ---
    const cbtX = cx + (CITY.goal.x - camX) * zoom;
    const cbtY = cy - (CITY.goal.y - camY) * zoom;

    // Terminal Complex Shadow & Surface
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(cbtX - 38 * zoom + 7, cbtY - 24 * zoom + 7, 76 * zoom, 48 * zoom);

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(cbtX - 38 * zoom, cbtY - 24 * zoom, 76 * zoom, 48 * zoom);
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 4 * zoom;
    ctx.strokeRect(cbtX - 38 * zoom, cbtY - 24 * zoom, 76 * zoom, 48 * zoom);

    // Covered Passenger Waiting Sheds
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(cbtX - 32 * zoom, cbtY - 18 * zoom, 64 * zoom, 8 * zoom);
    ctx.fillRect(cbtX - 32 * zoom, cbtY + 10 * zoom, 64 * zoom, 8 * zoom);

    // Parked NWKRTC Karnataka State Transport Buses (Red body with Yellow Roof)
    for (let bIdx = 0; bIdx < 2; bIdx++) {
      const bx = cbtX - 22 * zoom + bIdx * 30 * zoom;
      const by = cbtY - 3 * zoom;
      // Red lower bus body
      ctx.fillStyle = "#b91c1c";
      ctx.fillRect(bx, by, 22 * zoom, 9 * zoom);
      // Yellow NWKRTC roof
      ctx.fillStyle = "#facc15";
      ctx.fillRect(bx + 2 * zoom, by + 1.5 * zoom, 18 * zoom, 6 * zoom);
    }

    ctx.fillStyle = "#22c55e";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText("★ BELGAUM CBT CITY BUS STAND ★", cbtX, cbtY - 28 * zoom);

    // 7. Draw Pedestrians
    pedestrians.forEach((p) => p.draw(ctx, camX, camY, zoom, cx, cy));

    // 8. Draw Vehicles (Activas, Rickshaws, Buses, Police)
    vehicles.forEach((v) => v.draw(ctx, camX, camY, zoom, cx, cy));

    // 9. Draw Muscular Man Character (if on foot)
    if (player.onFoot) {
      const px = cx + (player.x - camX) * zoom;
      const py = cy - (player.y - camY) * zoom;
      const pAngle = -player.heading;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(pAngle);

      // Shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
      ctx.beginPath();
      ctx.ellipse(2, 3, 6 * zoom, 4 * zoom, 0, 0, Math.PI * 2);
      ctx.fill();

      // Animated walking legs/sneakers
      const walkCycle = Math.sin(Date.now() / 120);
      const legStride = (Math.abs(INPUT.throttle) > 0.1 || Math.abs(INPUT.steer) > 0.1) ? walkCycle * 4 * zoom : 0;

      // Legs in athletic gym shorts
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-3 * zoom, -4 * zoom + legStride, 5 * zoom, 3.5 * zoom);
      ctx.fillRect(-3 * zoom, 1.5 * zoom - legStride, 5 * zoom, 3.5 * zoom);

      // White sneakers
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(2 * zoom, -4 * zoom + legStride, 3 * zoom, 3.2 * zoom);
      ctx.fillRect(2 * zoom, 1.5 * zoom - legStride, 3 * zoom, 3.2 * zoom);

      // Broad Muscular V-Taper Back & Shoulders (The Muscular Man)
      const skinColor = "#c58252";
      const skinHighlight = "#d4976a";

      // Muscular deltoids (shoulders)
      ctx.fillStyle = skinColor;
      ctx.beginPath();
      ctx.ellipse(0, -5 * zoom, 4 * zoom, 3.5 * zoom, 0, 0, Math.PI * 2);
      ctx.ellipse(0, 5 * zoom, 4 * zoom, 3.5 * zoom, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fitted gym tank top
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.moveTo(-5 * zoom, -4 * zoom);
      ctx.lineTo(2 * zoom, -4.5 * zoom);
      ctx.lineTo(4 * zoom, -2 * zoom);
      ctx.lineTo(4 * zoom, 2 * zoom);
      ctx.lineTo(2 * zoom, 4.5 * zoom);
      ctx.lineTo(-5 * zoom, 4 * zoom);
      ctx.closePath();
      ctx.fill();

      // Cyan athletic tank trim
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.2 * zoom;
      ctx.stroke();

      // Powerful Muscular Arms swinging in stride
      const armSwing = legStride * 0.8;
      ctx.strokeStyle = skinColor;
      ctx.lineWidth = 3.6 * zoom;
      ctx.lineCap = "round";
      // Left arm
      ctx.beginPath();
      ctx.moveTo(0, -5 * zoom);
      ctx.lineTo(4 * zoom - armSwing, -6 * zoom);
      ctx.stroke();
      // Right arm
      ctx.beginPath();
      ctx.moveTo(0, 5 * zoom);
      ctx.lineTo(4 * zoom + armSwing, 6 * zoom);
      ctx.stroke();

      // Head & cropped athletic haircut
      ctx.fillStyle = skinColor;
      ctx.fillRect(-2 * zoom, -1.8 * zoom, 2 * zoom, 3.6 * zoom); // neck

      ctx.fillStyle = "#1e1b18"; // athletic cropped dark hair
      ctx.beginPath();
      ctx.arc(0, 0, 3.8 * zoom, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // 10. Draw Particles
    drawParticles(ctx, camX, camY, zoom, cx, cy);
  }

  // --- Mini-Map Radar ---
  const radarCanvas = document.getElementById("radar-canvas");
  const radarCtx = radarCanvas.getContext("2d");

  function drawRadar(activeX, activeY, activeHeading) {
    const rw = radarCanvas.width;
    const rh = radarCanvas.height;
    radarCtx.clearRect(0, 0, rw, rh);

    radarCtx.fillStyle = "#090d16";
    radarCtx.fillRect(0, 0, rw, rh);

    const rcx = rw / 2;
    const rcy = rh / 2;
    const rScale = 0.08;

    radarCtx.save();
    radarCtx.translate(rcx, rcy);

    // Draw Route Path
    if (CITY.route) {
      radarCtx.strokeStyle = "#ffcc00";
      radarCtx.lineWidth = 3;
      radarCtx.beginPath();
      for (let i = 0; i < CITY.route.length; i += 2) {
        const mx = (CITY.route[i][0] - activeX) * rScale;
        const my = -(CITY.route[i][1] - activeY) * rScale;
        if (i === 0) radarCtx.moveTo(mx, my);
        else radarCtx.lineTo(mx, my);
      }
      radarCtx.stroke();
    }

    // Rani Channamma Circle Blip
    const chRadarX = (CITY.start.x - activeX) * rScale;
    const chRadarY = -(CITY.start.y - activeY) * rScale;
    radarCtx.strokeStyle = "#facc15";
    radarCtx.lineWidth = 2;
    radarCtx.beginPath();
    radarCtx.arc(chRadarX, chRadarY, 5, 0, Math.PI * 2);
    radarCtx.stroke();

    // Civil Hospital Blip
    const hospRadarX = (CITY.start.x - activeX) * rScale;
    const hospRadarY = -((CITY.start.y + 130) - activeY) * rScale;
    radarCtx.fillStyle = "#ef4444";
    radarCtx.fillRect(hospRadarX - 3, hospRadarY - 1, 6, 2);
    radarCtx.fillRect(hospRadarX - 1, hospRadarY - 3, 2, 6);

    // CBT Goal Marker
    const gx = (CITY.goal.x - activeX) * rScale;
    const gy = -(CITY.goal.y - activeY) * rScale;
    radarCtx.fillStyle = "#22c55e";
    radarCtx.beginPath();
    radarCtx.arc(gx, gy, 5.5, 0, Math.PI * 2);
    radarCtx.fill();

    // Cop blips
    vehicles.forEach((v) => {
      if (v.type === "police" && !v.isPlayer) {
        const cx = (v.x - activeX) * rScale;
        const cy = -(v.y - activeY) * rScale;
        radarCtx.fillStyle = "#ef4444";
        radarCtx.beginPath();
        radarCtx.arc(cx, cy, 3.5, 0, Math.PI * 2);
        radarCtx.fill();
      }
    });

    radarCtx.restore();

    // Player Direction Arrow at Radar Center
    radarCtx.save();
    radarCtx.translate(rcx, rcy);
    radarCtx.rotate(-activeHeading);
    radarCtx.fillStyle = "#38bdf8";
    radarCtx.beginPath();
    radarCtx.moveTo(0, -7);
    radarCtx.lineTo(5, 6);
    radarCtx.lineTo(0, 3);
    radarCtx.lineTo(-5, 6);
    radarCtx.closePath();
    radarCtx.fill();
    radarCtx.restore();
  }

  // --- Main Game Loop (60 FPS) ---
  let lastTime = performance.now();
  const speedNum = document.getElementById("speed-num");
  const cashVal = document.getElementById("cash-val");
  const healthInner = document.getElementById("health-inner");
  const missionDist = document.getElementById("mission-dist");

  function loop() {
    requestAnimationFrame(loop);

    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    // 1. Process Player Input
    const activeVeh = player.vehicle;
    if (activeVeh) {
      activeVeh.throttle = INPUT.throttle;
      activeVeh.steer = INPUT.steer;
      activeVeh.handbrake = INPUT.handbrake;
      activeVeh.update(dt);
      audio.updateEngine(
        Math.hypot(activeVeh.vx, activeVeh.vy) / activeVeh.maxSpeed,
        true,
        activeVeh.type === "activa" || activeVeh.type === "scooter"
      );

      // Camera follows vehicle with Look-Ahead Lead!
      camera.targetX = activeVeh.x + activeVeh.vx * 0.45;
      camera.targetY = activeVeh.y + activeVeh.vy * 0.45;

      // Speed zoom (zooms out when driving fast)
      const speed = Math.hypot(activeVeh.vx, activeVeh.vy);
      camera.targetZoom = Math.max(0.75, 1.35 - (speed / activeVeh.maxSpeed) * 0.5);

      speedNum.textContent = Math.round(speed * 3.6);
    } else {
      // Player on foot (Muscular Man)
      if (Math.abs(INPUT.throttle) > 0.1 || Math.abs(INPUT.steer) > 0.1) {
        player.heading = Math.atan2(INPUT.throttle, INPUT.steer);
        const pSpeed = INPUT.sprint ? 7.5 : 4.5;
        const nextX = player.x + Math.cos(player.heading) * pSpeed * dt;
        const nextY = player.y + Math.sin(player.heading) * pSpeed * dt;

        // Check building collision so on-foot player doesn't walk through walls
        let collides = false;
        const bldgs = CITY.buildings || [];
        for (let i = 0; i < bldgs.length; i++) {
          const aabb = bldgs[i].aabb;
          if (
            nextX > aabb[0] - 0.9 &&
            nextX < aabb[2] + 0.9 &&
            nextY > aabb[1] - 0.9 &&
            nextY < aabb[3] + 0.9
          ) {
            collides = true;
            break;
          }
        }
        if (!collides) {
          player.x = nextX;
          player.y = nextY;
        }

        // Footstep dust when sprinting
        if (INPUT.sprint && Math.random() < 0.3) {
          addParticle(player.x, player.y, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, "rgba(180,180,180,ALPHA)", 0.25, 2.5);
        }
      }
      camera.targetX = player.x;
      camera.targetY = player.y;
      camera.targetZoom = 1.5;
      speedNum.textContent = "0";
      audio.updateEngine(0, false);
    }

    // 2. Camera Interpolation
    camera.x += (camera.targetX - camera.x) * dt * 6;
    camera.y += (camera.targetY - camera.y) * dt * 6;
    camera.zoom += (camera.targetZoom - camera.zoom) * dt * 4;

    // 3. Update Traffic, Pedestrians & Police AI
    vehicles.forEach((v) => {
      if (v !== activeVeh) v.update(dt);
    });
    pedestrians.forEach((p) => p.update(dt, activeVeh || player));
    updatePoliceAI(dt);
    handleCollisions();
    updateParticles(dt);

    // 4. Update HUD Data
    cashVal.textContent = `$${STATE.cash}`;
    healthInner.style.width = `${STATE.health}%`;

    const posX = activeVeh ? activeVeh.x : player.x;
    const posY = activeVeh ? activeVeh.y : player.y;
    const pHeading = activeVeh ? activeVeh.heading : player.heading;

    const dGoal = Math.round(Math.hypot(posX - CITY.goal.x, posY - CITY.goal.y));
    missionDist.textContent = `Distance: ${dGoal > 1000 ? (dGoal / 1000).toFixed(1) + " km" : dGoal + " m"}`;

    // Mission Goal Check
    if (!STATE.mission.delivered && dGoal < 26) {
      STATE.mission.delivered = true;
      STATE.cash += 1500;
      showToast("★ MISSION COMPLETE! +$1,500 ★ Cargo delivered to CBT!");
      audio.honk();
    }

    // 5. Render Scene & Radar
    drawCity(camera.x, camera.y, camera.zoom);
    drawRadar(posX, posY, pHeading);
  }
  requestAnimationFrame(loop);

  // --- Mobile Touch Joystick & Pedals ---
  const touchLeft = document.getElementById("touch-left");
  const joyBase = document.getElementById("joystick-base");
  const joyKnob = document.getElementById("joystick-knob");
  let joyTouchId = null;
  let joyStartX = 0;
  let joyStartY = 0;
  const JOY_R = 55;

  touchLeft.addEventListener("touchstart", (e) => {
    e.preventDefault();
    if (joyTouchId !== null) return;
    const t = e.changedTouches[0];
    joyTouchId = t.identifier;
    joyStartX = t.clientX;
    joyStartY = t.clientY;

    joyBase.style.left = `${joyStartX}px`;
    joyBase.style.top = `${joyStartY}px`;
    joyBase.style.display = "block";
    joyKnob.style.transform = "translate(-50%, -50%)";
    audio.init();
  }, { passive: false });

  touchLeft.addEventListener("touchmove", (e) => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId) {
        let dx = t.clientX - joyStartX;
        let dy = t.clientY - joyStartY;
        const d = Math.hypot(dx, dy);
        if (d > JOY_R) {
          dx = (dx / d) * JOY_R;
          dy = (dy / d) * JOY_R;
        }
        joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

        const normX = dx / JOY_R;
        const normY = dy / JOY_R;

        if (player.onFoot) {
          INPUT.steer = normX;
          INPUT.throttle = -normY;
        } else {
          // In car: X steers left/right
          INPUT.steer = normX;
        }
        break;
      }
    }
  }, { passive: false });

  function resetJoy() {
    joyTouchId = null;
    joyBase.style.display = "none";
    INPUT.steer = 0;
    if (player.onFoot) INPUT.throttle = 0;
  }
  touchLeft.addEventListener("touchend", resetJoy);
  touchLeft.addEventListener("touchcancel", resetJoy);

  // Touch Buttons
  const btnGas = document.getElementById("btn-gas");
  const btnBrake = document.getElementById("btn-brake");
  const btnDrift = document.getElementById("btn-drift");
  const btnHijack = document.getElementById("btn-hijack");
  const btnHorn = document.getElementById("btn-horn");
  const radioBadge = document.getElementById("radio-badge");

  function bindTouch(btn, onDown, onUp) {
    btn.addEventListener("touchstart", (e) => {
      e.preventDefault();
      onDown();
      audio.init();
    }, { passive: false });
    btn.addEventListener("touchend", (e) => {
      e.preventDefault();
      onUp();
    }, { passive: false });
    btn.addEventListener("mousedown", onDown);
    btn.addEventListener("mouseup", onUp);
  }

  bindTouch(btnGas, () => { INPUT.throttle = 1; }, () => { if (INPUT.throttle > 0) INPUT.throttle = 0; });
  bindTouch(btnBrake, () => { INPUT.throttle = -1; }, () => { if (INPUT.throttle < 0) INPUT.throttle = 0; });
  bindTouch(btnDrift, () => { INPUT.handbrake = true; }, () => { INPUT.handbrake = false; });

  btnHijack.addEventListener("click", () => {
    audio.init();
    carjackNearest();
  });

  btnHorn.addEventListener("click", () => {
    audio.init();
    audio.honk();
    showToast("Horn: PEEP-PEEP!");
  });

  radioBadge.addEventListener("click", () => {
    STATE.radioStation = (STATE.radioStation + 1) % 3;
    const names = ["Radio: OFF", "Radio: Belagavi Synth", "Radio: Cyber Desi"];
    radioBadge.textContent = names[STATE.radioStation];
    audio.startRadio();
  });

  // --- Keyboard Support (PC) ---
  window.addEventListener("keydown", (e) => {
    audio.init();
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        INPUT.throttle = 1;
        break;
      case "KeyS":
      case "ArrowDown":
        INPUT.throttle = -1;
        break;
      case "KeyA":
      case "ArrowLeft":
        INPUT.steer = -1;
        break;
      case "KeyD":
      case "ArrowRight":
        INPUT.steer = 1;
        break;
      case "Space":
        INPUT.handbrake = true;
        break;
      case "KeyF":
      case "KeyE":
        carjackNearest();
        break;
      case "KeyH":
        audio.honk();
        showToast("Horn: PEEP-PEEP!");
        break;
      case "KeyR":
        radioBadge.click();
        break;
      case "ShiftLeft":
      case "ShiftRight":
        INPUT.sprint = true;
        break;
    }
  });

  window.addEventListener("keyup", (e) => {
    switch (e.code) {
      case "KeyW":
      case "ArrowUp":
        if (INPUT.throttle > 0) INPUT.throttle = 0;
        break;
      case "KeyS":
      case "ArrowDown":
        if (INPUT.throttle < 0) INPUT.throttle = 0;
        break;
      case "KeyA":
      case "ArrowLeft":
      case "KeyD":
      case "ArrowRight":
        INPUT.steer = 0;
        break;
      case "Space":
        INPUT.handbrake = false;
        break;
      case "ShiftLeft":
      case "ShiftRight":
        INPUT.sprint = false;
        break;
    }
  });

  // --- Helper Functions ---
  function updateWantedDisplay() {
    for (let i = 1; i <= 5; i++) {
      const star = document.getElementById(`star-${i}`);
      if (star) star.classList.toggle("active", i <= STATE.wantedStars);
    }
  }

  function updateHUDMode() {
    const dashMode = document.getElementById("dash-mode");
    if (!dashMode) return;
    if (player.onFoot) {
      dashMode.textContent = "ON FOOT (MAN)";
      dashMode.style.color = "#94a3b8";
    } else {
      const vType = player.vehicle ? player.vehicle.type : "activa";
      dashMode.textContent = (vType === "activa" || vType === "scooter") ? "HONDA ACTIVA 6G" : vType.toUpperCase();
      dashMode.style.color = "#38bdf8";
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = document.getElementById("gta-toast");
    t.textContent = msg;
    t.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.style.display = "none"; }, 2400);
  }

  document.getElementById("btn-start-game").addEventListener("click", () => {
    document.getElementById("start-modal").style.display = "none";
    document.body.classList.remove("title-open");
    audio.init();
    showToast("Belagavi Honda Activa Ride Started! Cruise towards CBT!");
  });
})();
