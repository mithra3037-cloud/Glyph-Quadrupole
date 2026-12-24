(() => {
  "use strict";

  // --- DOM References ---
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const menuOverlay = document.getElementById("menuOverlay");
  const levelSelectEl = document.getElementById("levelSelect");
  const startBtn = document.getElementById("startBtn");
  const hudOverlay = document.getElementById("hudOverlay");
  const hudLevelLabel = document.getElementById("hudLevelLabel");
  const hudIonStatus = document.getElementById("hudIonStatus");
  const hudPolarity = document.getElementById("hudPolarity");
  const hudScoreText = document.getElementById("hudScoreText");
  const hudProgressFill = document.getElementById("hudProgressFill");
  const pauseBtn = document.getElementById("pauseBtn");
  const resetBtn = document.getElementById("resetBtn");
  const menuBtn = document.getElementById("menuBtn");

  // --- Constants ---
  const BASE_WIDTH = 960;
  const BASE_HEIGHT = 600;
  const FIXED_DT = 1 / 60;
  const MAX_FRAME_DT = 0.05;

  const LEVELS = [
    {
      id: 1,
      name: "Calibration",
      difficulty: "Intro",
      accent: "#6ea8fe",
      targetScore: 100,
      ionSpeedScale: 0.85,
      focusThreshold: 8.5,
      scoreRate: 3.0,
      autoCycle: false,
      windStrength: 0,
      objective: "Guide ions down the centerline to calibrate the monolith.",
    },
    {
      id: 2,
      name: "High-Pressure Finale",
      difficulty: "Finale",
      accent: "#ff7b54",
      targetScore: 220,
      ionSpeedScale: 1.25,
      focusThreshold: 6.0,
      scoreRate: 2.8,
      autoCycle: true,
      cycleInterval: 1.8,
      windStrength: 0.95,
      timeLimit: 75,
      obeliskEtching: true,
      atmosphere: "high-pressure",
      objective: "Use obelisk etching pulses (click or 1/2) to focus ions against desert gales!",
    },
  ];

  // --- Custom Game State ---
  const gameState = {
    mode: "menu", // "menu" | "playing" | "paused" | "victory" | "gameover"
    selectedLevelId: LEVELS[0].id,
    width: BASE_WIDTH,
    height: BASE_HEIGHT,
    elapsed: 0,
    levelTime: 0,
    score: 0,
    lives: 3,
    moves: 0,
    polarity: 1, // 1 = positive (+), -1 = negative (-)
    isPaused: false,
    loseReason: "",
    completedLevels: new Set(),
    feedback: {
      text: "",
      color: "#ffe28a",
      timer: 0,
      duration: 1.4,
    },

    player: {
      x: BASE_WIDTH / 2,
      y: BASE_HEIGHT / 2,
      vx: 0,
      vy: 0,
      radius: 14,
      speed: 260,
      charge: 1,
    },

    field: {
      nodes: [],
      glyphs: [],
      ions: [],
      strength: 1.0,
      draggedNodeIdx: -1,
      hoveredNodeIdx: -1,
      dragStartX: 0,
      dragStartY: 0,
      dragMoved: false,
      quadrupole: {
        phase: 1, // 1: + - + -, -1: - + - +
        autoCycle: false,
        cycleInterval: 2.4,
        cycleTimer: 0,
        radius: 118,
        fieldRadius: 155,
        poles: [],
      },
      obeliskCooldown: [0, 0],
      obeliskCharge: [1, -1],
      obeliskPulse: [0, 0],
      winds: [],
      unstableTiles: [],
    },

    dust: [],

    input: {
      keys: new Set(),
      pointer: { x: BASE_WIDTH / 2, y: BASE_HEIGHT / 2, isDown: false },
    },

    perf: {
      fps: 60,
      frameCount: 0,
      fpsTimer: 0,
      accumulator: 0,
      lastTime: performance.now(),
    },
  };

  // --- Helpers ---
  function showFeedback(text, color = "#ffe28a", duration = 1.3) {
    gameState.feedback.text = text;
    gameState.feedback.color = color;
    gameState.feedback.timer = duration;
    gameState.feedback.duration = duration;
  }

  function advanceToNextLevel() {
    const idx = LEVELS.findIndex((lvl) => lvl.id === gameState.selectedLevelId);
    const nextIdx = (idx + 1) % LEVELS.length;
    gameState.selectedLevelId = LEVELS[nextIdx].id;
    renderLevelCards();
    startGame();
  }

  function getSelectedLevel() {
    return LEVELS.find((lvl) => lvl.id === gameState.selectedLevelId) || LEVELS[0];
  }

  function resetLevelState() {
    gameState.levelTime = 0;
    gameState.score = 0;
    gameState.lives = 3;
    gameState.moves = 0;
    gameState.polarity = 1;
    gameState.isPaused = false;
    gameState.loseReason = "";

    gameState.player.x = BASE_WIDTH / 2;
    gameState.player.y = BASE_HEIGHT / 2;
    gameState.player.vx = 0;
    gameState.player.vy = 0;
    gameState.player.charge = 1;

    gameState.field.nodes = [
      { id: "A", x: BASE_WIDTH * 0.36, y: 245, radius: 18, fieldRadius: 145, charge: 1 },
      { id: "B", x: BASE_WIDTH * 0.64, y: 355, radius: 18, fieldRadius: 145, charge: -1 },
    ];
    gameState.field.obeliskCooldown = [0, 0];
    gameState.field.obeliskCharge = [1, -1];
    gameState.field.obeliskPulse = [0, 0];
    gameState.field.draggedNodeIdx = -1;
    gameState.field.hoveredNodeIdx = -1;
    gameState.field.glyphs = [];
    initQuadrupolePoles();
    initIons();
  }

  // --- Menu & UI ---
  function renderLevelCards() {
    levelSelectEl.innerHTML = "";
    for (const level of LEVELS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "level-card";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(level.id === gameState.selectedLevelId));
      btn.dataset.levelId = String(level.id);

      const num = document.createElement("span");
      num.className = "level-card__num";
      const cleared = gameState.completedLevels.has(level.id);
      num.textContent = cleared ? `Level ${level.id}  ✓ Cleared` : `Level ${level.id}`;

      const name = document.createElement("span");
      name.className = "level-card__name";
      name.textContent = level.name;

      const tag = document.createElement("span");
      tag.className = "level-card__tag";
      tag.textContent = level.difficulty;

      btn.append(num, name, tag);
      btn.addEventListener("click", () => {
        gameState.selectedLevelId = level.id;
        renderLevelCards();
      });

      levelSelectEl.appendChild(btn);
    }
  }

  function showMenu() {
    gameState.mode = "menu";
    gameState.isPaused = false;
    menuOverlay.classList.remove("hidden");
    hudOverlay.classList.add("hidden");
  }

  function updateHUD() {
    if (gameState.mode === "menu") return;
    const level = getSelectedLevel();
    const focused = gameState.field.focusedCount || 0;
    const total = gameState.field.ions.length;
    const scoreInt = Math.floor(gameState.score);
    const pct = Math.max(0, Math.min(100, (gameState.score / level.targetScore) * 100));

    hudIonStatus.textContent = `${focused} / ${total}`;
    hudPolarity.textContent = gameState.polarity > 0 ? "+" : "−";
    hudPolarity.classList.toggle("is-neg", gameState.polarity < 0);
    hudScoreText.textContent = `${scoreInt} / ${level.targetScore}`;
    hudProgressFill.style.width = `${pct.toFixed(1)}%`;
    pauseBtn.textContent = gameState.isPaused ? "Resume" : "Pause";
  }

  function startGame() {
    const level = getSelectedLevel();
    resetLevelState();
    gameState.field.quadrupole.autoCycle = Boolean(level.autoCycle);
    gameState.field.quadrupole.cycleInterval = level.cycleInterval || 2.4;
    gameState.field.focusThreshold = level.focusThreshold || 6.5;
    gameState.field.scoreRate = level.scoreRate || 2.5;
    gameState.field.windStrength = level.windStrength || 0;
    gameState.field.timeLimit = level.timeLimit || 0;
    initWindHazards();
    initUnstableTiles();
    for (const ion of gameState.field.ions) {
      ion.baseSpeed *= level.ionSpeedScale || 1;
      ion.alongSpeed = ion.baseSpeed * gameState.polarity;
    }
    gameState.mode = "playing";
    hudLevelLabel.textContent = `Level ${level.id}: ${level.name}`;
    menuOverlay.classList.add("hidden");
    hudOverlay.classList.remove("hidden");
    showFeedback(level.objective || `Level ${level.id} Started`, "#ffe28a", 2.8);
    updateHUD();
  }

  function togglePause() {
    if (gameState.mode !== "playing" && gameState.mode !== "paused") return;
    gameState.isPaused = !gameState.isPaused;
    gameState.mode = gameState.isPaused ? "paused" : "playing";
    updateHUD();
  }

  // --- Canvas Sizing ---
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.min(
      (window.innerWidth - 32) / BASE_WIDTH,
      (window.innerHeight - 32) / BASE_HEIGHT,
      1
    );

    const displayWidth = Math.max(320, Math.floor(BASE_WIDTH * scale));
    const displayHeight = Math.max(200, Math.floor(BASE_HEIGHT * scale));

    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${displayHeight}px`;
    canvas.width = Math.floor(BASE_WIDTH * dpr);
    canvas.height = Math.floor(BASE_HEIGHT * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // --- Input Handlers ---
  function handleKeyDown(event) {
    if (
      event.code === "Space" ||
      event.code === "ArrowUp" ||
      event.code === "ArrowDown" ||
      event.code === "ArrowLeft" ||
      event.code === "ArrowRight"
    ) {
      event.preventDefault();
    }

    gameState.input.keys.add(event.code);

    if (gameState.mode === "menu") {
      if (event.code === "Enter") {
        startGame();
      } else if (event.code.startsWith("Digit")) {
        const num = Number(event.code.replace("Digit", ""));
        if (num >= 1 && num <= LEVELS.length) {
          gameState.selectedLevelId = LEVELS[num - 1].id;
          renderLevelCards();
        }
      }
      return;
    }

    if (event.code === "Escape" && (gameState.mode === "playing" || gameState.mode === "paused" || gameState.mode === "victory" || gameState.mode === "gameover")) {
      showMenu();
    } else if (event.code === "Enter" && gameState.mode === "victory") {
      advanceToNextLevel();
    } else if (event.code === "KeyP" && (gameState.mode === "playing" || gameState.mode === "paused")) {
      togglePause();
    } else if (event.code === "KeyR" && (gameState.mode === "playing" || gameState.mode === "paused" || gameState.mode === "victory" || gameState.mode === "gameover")) {
      startGame();
      showFeedback("Level Restarted", "#ffe28a", 1.1);
    } else if (event.code === "Space" && gameState.mode === "playing") {
      gameState.polarity *= -1;
      gameState.player.charge = gameState.polarity;
      for (const node of gameState.field.nodes) {
        node.charge *= -1;
      }
      gameState.moves += 1;
      showFeedback(gameState.polarity > 0 ? "Polarity: Positive (+)" : "Polarity: Negative (−)", gameState.polarity > 0 ? "#8ed2ff" : "#ffb088");
    } else if (event.code === "KeyQ" && gameState.mode === "playing" && gameState.field.nodes[0]) {
      gameState.field.nodes[0].charge *= -1;
      gameState.moves += 1;
      showFeedback(`Node A → ${gameState.field.nodes[0].charge > 0 ? "+" : "−"}`);
    } else if (event.code === "KeyE" && gameState.mode === "playing" && gameState.field.nodes[1]) {
      gameState.field.nodes[1].charge *= -1;
      gameState.moves += 1;
      showFeedback(`Node B → ${gameState.field.nodes[1].charge > 0 ? "+" : "−"}`);
    } else if (event.code === "KeyF" && gameState.mode === "playing") {
      alternateQuadrupolePhase();
      showFeedback(`4-Pole Phase: ${gameState.field.quadrupole.phase > 0 ? "+−+−" : "−+−+"}`);
    } else if (event.code === "KeyT" && gameState.mode === "playing") {
      gameState.field.quadrupole.autoCycle = !gameState.field.quadrupole.autoCycle;
      gameState.field.quadrupole.cycleTimer = 0;
      showFeedback(gameState.field.quadrupole.autoCycle ? "Auto-Cycle: ON" : "Auto-Cycle: OFF");
    } else if (event.code === "Digit1" && gameState.mode === "playing") {
      triggerObeliskEtching(0);
    } else if (event.code === "Digit2" && gameState.mode === "playing") {
      triggerObeliskEtching(1);
    }
  }

  function handleKeyUp(event) {
    gameState.input.keys.delete(event.code);
  }

  function findNodeAt(x, y) {
    const nodes = gameState.field.nodes;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (Math.hypot(x - n.x, y - n.y) <= n.radius + 8) {
        return i;
      }
    }
    return -1;
  }

  function findPoleAt(x, y) {
    const poles = gameState.field.quadrupole.poles;
    for (let i = 0; i < poles.length; i++) {
      const pole = poles[i];
      if (Math.hypot(x - pole.x, y - pole.y) <= pole.radius + 8) {
        return i;
      }
    }
    return -1;
  }

  function updatePointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = BASE_WIDTH / rect.width;
    const scaleY = BASE_HEIGHT / rect.height;
    const px = (event.clientX - rect.left) * scaleX;
    const py = (event.clientY - rect.top) * scaleY;
    gameState.input.pointer.x = px;
    gameState.input.pointer.y = py;

    if (gameState.mode === "playing") {
      const dIdx = gameState.field.draggedNodeIdx;
      if (dIdx >= 0 && gameState.field.nodes[dIdx]) {
        const node = gameState.field.nodes[dIdx];
        if (Math.hypot(px - gameState.field.dragStartX, py - gameState.field.dragStartY) > 5) {
          gameState.field.dragMoved = true;
        }
        node.x = Math.max(76, Math.min(BASE_WIDTH - 76, px));
        node.y = Math.max(76, Math.min(BASE_HEIGHT - 76, py));
        canvas.style.cursor = "grabbing";
      } else {
        const hIdx = findNodeAt(px, py);
        gameState.field.hoveredNodeIdx = hIdx;
        if (hIdx >= 0) {
          canvas.style.cursor = "grab";
        } else if (findPoleAt(px, py) >= 0) {
          canvas.style.cursor = "pointer";
        } else {
          canvas.style.cursor = "default";
        }
      }
    } else {
      canvas.style.cursor = "default";
    }
  }

  function handlePointerDown(event) {
    updatePointerPosition(event);
    gameState.input.pointer.isDown = true;

    if (gameState.mode === "playing") {
      const idx = findNodeAt(gameState.input.pointer.x, gameState.input.pointer.y);
      if (idx >= 0) {
        gameState.field.draggedNodeIdx = idx;
        gameState.field.dragStartX = gameState.input.pointer.x;
        gameState.field.dragStartY = gameState.input.pointer.y;
        gameState.field.dragMoved = false;
        canvas.style.cursor = "grabbing";
      } else if (findPoleAt(gameState.input.pointer.x, gameState.input.pointer.y) >= 0) {
        alternateQuadrupolePhase();
      } else {
        const obIdx = findObeliskAt(gameState.input.pointer.x, gameState.input.pointer.y);
        if (obIdx >= 0) {
          triggerObeliskEtching(obIdx);
        }
      }
    }
  }

  function handleContextMenu(event) {
    event.preventDefault();
    if (gameState.mode === "playing") {
      gameState.player.charge *= -1;
      gameState.moves += 1;
    }
  }

  function handlePointerUp(event) {
    updatePointerPosition(event);
    gameState.input.pointer.isDown = false;

    const dIdx = gameState.field.draggedNodeIdx;
    if (dIdx >= 0 && gameState.field.nodes[dIdx]) {
      // Short click without dragging flips that node's charge
      if (!gameState.field.dragMoved) {
        gameState.field.nodes[dIdx].charge *= -1;
        gameState.moves += 1;
      }
      gameState.field.draggedNodeIdx = -1;
      canvas.style.cursor = findNodeAt(gameState.input.pointer.x, gameState.input.pointer.y) >= 0 ? "grab" : "default";
    }
  }

  // --- Four-Pole Quadrupole Field ---
  function initQuadrupolePoles() {
    const q = gameState.field.quadrupole;
    const cx = BASE_WIDTH / 2;
    const cy = BASE_HEIGHT / 2;
    const angles = [-Math.PI / 4, Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];

    q.phase = 1;
    q.cycleTimer = 0;
    q.poles = angles.map((angle, i) => ({
      id: `P${i + 1}`,
      x: cx + Math.cos(angle) * q.radius,
      y: cy + Math.sin(angle) * q.radius,
      radius: 13,
      charge: (i % 2 === 0 ? 1 : -1) * q.phase,
    }));
  }

  function triggerObeliskEtching(index) {
    const level = getSelectedLevel();
    if (!level.obeliskEtching || gameState.mode !== "playing") return;
    if (gameState.field.obeliskCooldown[index] > 0) {
      showFeedback(`Obelisk ${index + 1} recharging...`, "#d8b382", 0.9);
      return;
    }

    gameState.field.obeliskCharge[index] *= -1;
    gameState.field.obeliskCooldown[index] = 2.8;
    gameState.field.obeliskPulse[index] = 0.7;
    gameState.moves += 1;

    // Stabilizing etching pulse pulls ions on the corresponding side of the court toward the tube centerline
    const targetLeft = index === 0;
    let stabilized = 0;
    for (const ion of gameState.field.ions) {
      const isLeft = ion.x <= BASE_WIDTH / 2;
      if (isLeft === targetLeft) {
        ion.offset *= 0.25;
        ion.offsetVel *= 0.2;
        ion.hitFlash = 0.25;
        stabilized += 1;
      }
    }

    showFeedback(
      `Obelisk ${index + 1} Etched! (${stabilized} ions focused)`,
      gameState.field.obeliskCharge[index] > 0 ? "#8ed2ff" : "#ffb088",
      1.3
    );
  }

  function findObeliskAt(x, y) {
    if (!getSelectedLevel().obeliskEtching) return -1;
    for (let i = 0; i < OBELISKS.length; i++) {
      const ob = OBELISKS[i];
      if (x >= ob.x - 10 && x <= ob.x + ob.w + 10 && y >= ob.y - 10 && y <= ob.y + ob.h + 10) {
        return i;
      }
    }
    return -1;
  }

  function alternateQuadrupolePhase() {
    const q = gameState.field.quadrupole;
    q.phase *= -1;
    q.cycleTimer = 0;
    for (let i = 0; i < q.poles.length; i++) {
      q.poles[i].charge = (i % 2 === 0 ? 1 : -1) * q.phase;
    }
    gameState.moves += 1;
  }

  function updateQuadrupole(dt) {
    const q = gameState.field.quadrupole;
    if (!q.autoCycle || gameState.mode !== "playing") return;
    q.cycleTimer += dt;
    if (q.cycleTimer >= q.cycleInterval) {
      alternateQuadrupolePhase();
    }
  }

  // --- Drifting Ion Sprites ---
  function getPathMetrics(pts) {
    const segLengths = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      segLengths.push(len);
      total += len;
    }
    return { pts, segLengths, total };
  }

  function samplePath(metric, distance) {
    const { pts, segLengths, total } = metric;
    let d = ((distance % total) + total) % total;
    for (let i = 0; i < segLengths.length; i++) {
      const seg = segLengths[i];
      if (d <= seg || i === segLengths.length - 1) {
        const t = seg > 0 ? d / seg : 0;
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = seg || 1;
        return {
          x: a.x + dx * t,
          y: a.y + dy * t,
          nx: -dy / len,
          ny: dx / len,
        };
      }
      d -= seg;
    }
    return { x: pts[0].x, y: pts[0].y, nx: 0, ny: 1 };
  }

  const TUBE_METRICS = TUBE_PATHS.map(getPathMetrics);

  function initIons() {
    gameState.field.ions = [];
    const specs = [
      { pathIdx: 0, count: 6, speed: 78 },
      { pathIdx: 1, count: 3, speed: 62 },
      { pathIdx: 2, count: 3, speed: 66 },
    ];
    for (const spec of specs) {
      const total = TUBE_METRICS[spec.pathIdx].total;
      for (let i = 0; i < spec.count; i++) {
        const charge = (i + spec.pathIdx) % 2 === 0 ? 1 : -1;
        gameState.field.ions.push({
          pathIdx: spec.pathIdx,
          distance: (total / spec.count) * i,
          baseSpeed: spec.speed + (i % 3) * 10,
          alongSpeed: (spec.speed + (i % 3) * 10) * gameState.polarity,
          offset: ((i % 3) - 1) * 4,
          offsetVel: 0,
          mass: 0.9 + (i % 2) * 0.25,
          charge,
          radius: 7 + (i % 2) * 1.5,
          phase: i * 1.7 + spec.pathIdx * 0.9,
          focused: false,
          focusTime: 0,
          hitFlash: 0,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          trail: [],
        });
      }
    }
    updateIons(0);
  }

  function updateIons(dt) {
    const p = gameState.player;
    const interactionRadius = 150;
    const coulombStrength = 42000;
    const springK = 14;
    const lateralDamping = 4.2;
    const alongDrag = 2.6;

    for (const ion of gameState.field.ions) {
      const metric = TUBE_METRICS[ion.pathIdx];
      const prevX = ion.x;
      const prevY = ion.y;

      if (dt > 0) {
        // 1. Background flow drift along the conduit
        const targetSpeed = ion.baseSpeed * gameState.polarity;
        const flowAccel = (targetSpeed - ion.alongSpeed) * alongDrag;
        let alongForce = flowAccel * ion.mass;

        // 2. Focusing spring toward tube centerline + gentle thermal oscillation
        const thermalTarget = Math.sin(gameState.elapsed * 2.8 + ion.phase) * 3.5;
        let lateralForce = (thermalTarget - ion.offset) * springK - ion.offsetVel * lateralDamping;

        // 2b. Eroding desert wind (inactive on Level 1 where windStrength === 0)
        const wind = gameState.field.windStrength || 0;
        if (wind > 0 && gameState.mode === "playing") {
          const gust = Math.sin(gameState.elapsed * 1.45 + ion.phase * 0.7) * 0.65 + 0.35;
          lateralForce += gust * wind * 20;

          // Moving eroding wind hazard bands
          for (const w of gameState.field.winds) {
            const distX = Math.abs(ion.x - w.x);
            if (distX < w.width * 0.5) {
              const falloff = 1 - distX / (w.width * 0.5);
              lateralForce += w.dir * w.strength * (0.45 + falloff * 0.85);
            }
          }
        }

        // 3. Quadrupole interaction (player + two linked control nodes)
        if (gameState.mode === "playing") {
          const sampleNow = samplePath(metric, ion.distance);
          const tx = -sampleNow.ny; // unit tangent along path
          const ty = sampleNow.nx;

          const sources = [
            { x: p.x, y: p.y, charge: p.charge, radius: interactionRadius, strength: coulombStrength },
            ...gameState.field.nodes.map((n) => ({
              x: n.x,
              y: n.y,
              charge: n.charge,
              radius: n.fieldRadius,
              strength: coulombStrength * 1.35,
            })),
            ...gameState.field.quadrupole.poles.map((pole) => ({
              x: pole.x,
              y: pole.y,
              charge: pole.charge,
              radius: gameState.field.quadrupole.fieldRadius,
              strength: coulombStrength * 0.9,
            })),
          ];

          for (const src of sources) {
            const dx = ion.x - src.x;
            const dy = ion.y - src.y;
            const distSq = dx * dx + dy * dy;

            if (distSq > 64 && distSq < src.radius * src.radius) {
              const dist = Math.sqrt(distSq);
              const forceMag = Math.min(
                (src.strength * ion.charge * src.charge) / (distSq + 220),
                280
              );
              const fx = (dx / dist) * forceMag;
              const fy = (dy / dist) * forceMag;

              alongForce += fx * tx + fy * ty;
              lateralForce += fx * sampleNow.nx + fy * sampleNow.ny;
            }
          }
        }

        // 4. Integrate acceleration -> velocity -> position
        ion.alongSpeed += (alongForce / ion.mass) * dt;
        ion.alongSpeed = Math.max(-220, Math.min(220, ion.alongSpeed));
        ion.distance += ion.alongSpeed * dt;

        ion.offsetVel += (lateralForce / ion.mass) * dt;
        ion.offset += ion.offsetVel * dt;

        // 5. Elastic boundary reflection off inner tube walls
        const maxOffset = Math.max(2, TUBE_HALF_WIDTH - ion.radius - 2);
        if (ion.offset > maxOffset) {
          ion.offset = maxOffset;
          if (ion.offsetVel > 8) ion.hitFlash = 0.18;
          ion.offsetVel *= -0.65;
        } else if (ion.offset < -maxOffset) {
          ion.offset = -maxOffset;
          if (ion.offsetVel < -8) ion.hitFlash = 0.18;
          ion.offsetVel *= -0.65;
        }

        if (ion.hitFlash > 0) {
          ion.hitFlash = Math.max(0, ion.hitFlash - dt);
        }
      }

      const sample = samplePath(metric, ion.distance);
      ion.x = sample.x + sample.nx * ion.offset;
      ion.y = sample.y + sample.ny * ion.offset;

      if (dt > 0) {
        ion.vx = (ion.x - prevX) / dt;
        ion.vy = (ion.y - prevY) / dt;
        ion.trail.push({ x: ion.x, y: ion.y });
        if (ion.trail.length > 8) ion.trail.shift();

        // Ion-focusing evaluation: reward ions guided near the tube centerline
        const focusThreshold = gameState.field.focusThreshold || 6.5;
        const scoreRate = gameState.field.scoreRate || 2.5;
        ion.focused = Math.abs(ion.offset) <= focusThreshold;
        if (ion.focused) {
          ion.focusTime += dt;
          if (gameState.mode === "playing") {
            gameState.score = Math.round((gameState.score + dt * scoreRate) * 10) / 10;
          }
        } else {
          ion.focusTime = 0;
        }
      }
    }

    gameState.field.focusedCount = gameState.field.ions.filter((ion) => ion.focused).length;

    if (dt > 0) {
      resolveIonCollisions();
    }
  }

  // --- Collision Detection & Resolution ---
  function resolveCircleAABB(circle, rect) {
    const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
    const dx = circle.x - closestX;
    const dy = circle.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq < circle.radius * circle.radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const overlap = circle.radius - dist;
        circle.x += (dx / dist) * overlap;
        circle.y += (dy / dist) * overlap;
      } else {
        // Inside rectangle fallback: push out along smallest penetration axis
        const left = Math.abs(circle.x - rect.x);
        const right = Math.abs(rect.x + rect.w - circle.x);
        const top = Math.abs(circle.y - rect.y);
        const bottom = Math.abs(rect.y + rect.h - circle.y);
        const minPen = Math.min(left, right, top, bottom);
        if (minPen === left) circle.x = rect.x - circle.radius;
        else if (minPen === right) circle.x = rect.x + rect.w + circle.radius;
        else if (minPen === top) circle.y = rect.y - circle.radius;
        else circle.y = rect.y + rect.h + circle.radius;
      }
      return true;
    }
    return false;
  }

  function resolveCircleCircle(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const minDist = a.radius + b.radius;
    const distSq = dx * dx + dy * dy;

    if (distSq > 0.0001 && distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x += nx * overlap;
      a.y += ny * overlap;
      return { nx, ny, overlap };
    }
    return null;
  }

  function resolveEnvironmentCollisions(entity) {
    for (const m of MONOLITHS) resolveCircleAABB(entity, m);
    for (const ob of OBELISKS) resolveCircleAABB(entity, ob);
    for (const s of STRUCTURES) resolveCircleAABB(entity, s);
    for (const b of BRAZIERS) {
      resolveCircleCircle(entity, { x: b.x, y: b.y, radius: 12 });
    }
  }

  function resolveIonCollisions() {
    const ions = gameState.field.ions;

    // Ion vs Ion collisions
    for (let i = 0; i < ions.length; i++) {
      const a = ions[i];
      for (let j = i + 1; j < ions.length; j++) {
        const b = ions[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius + 1;
        const distSq = dx * dx + dy * dy;

        if (distSq > 0.0001 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;

          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          // Exchange gentle lateral/along impulse
          const impulse = a.charge === b.charge ? 26 : -14;
          a.offsetVel -= ny * impulse;
          b.offsetVel += ny * impulse;
          a.alongSpeed -= nx * impulse * 0.6;
          b.alongSpeed += nx * impulse * 0.6;
          a.hitFlash = 0.16;
          b.hitFlash = 0.16;
        }
      }
    }

    // Ion vs environmental solid objects (braziers, obelisks, monoliths)
    for (const ion of ions) {
      let collided = false;
      for (const m of MONOLITHS) if (resolveCircleAABB(ion, m)) collided = true;
      for (const ob of OBELISKS) if (resolveCircleAABB(ion, ob)) collided = true;
      for (const s of STRUCTURES) if (resolveCircleAABB(ion, s)) collided = true;
      if (collided) {
        ion.offsetVel *= -0.7;
        ion.hitFlash = 0.2;
      }
    }
  }

  // --- Unstable Floor Tiles (crumble 2.0s after stepped on) ---
  const UNSTABLE_TILE_SPECS = [
    { x: 240, y: 120, w: 68, h: 52 },
    { x: 446, y: 120, w: 68, h: 52 },
    { x: 652, y: 120, w: 68, h: 52 },
    { x: 240, y: 428, w: 68, h: 52 },
    { x: 446, y: 428, w: 68, h: 52 },
    { x: 652, y: 428, w: 68, h: 52 },
  ];

  function initUnstableTiles() {
    gameState.field.unstableTiles = UNSTABLE_TILE_SPECS.map((t) => ({
      ...t,
      state: "intact", // "intact" | "crumbling" | "crumbled"
      timer: 0,
      crumbleDelay: 2.0,
    }));
  }

  function updateUnstableTiles(dt) {
    if (gameState.mode !== "playing") return;
    const p = gameState.player;

    for (const tile of gameState.field.unstableTiles) {
      if (tile.state === "intact") {
        const steppedOn =
          p.x >= tile.x && p.x <= tile.x + tile.w && p.y >= tile.y && p.y <= tile.y + tile.h;
        if (steppedOn) {
          tile.state = "crumbling";
          tile.timer = 0;
          showFeedback("Unstable tile! Crumbles in 2.0s", "#ffb088", 1.1);
        }
      } else if (tile.state === "crumbling") {
        tile.timer += dt;
        if (tile.timer >= tile.crumbleDelay) {
          tile.timer = tile.crumbleDelay;
          tile.state = "crumbled";
          const onTile =
            p.x >= tile.x && p.x <= tile.x + tile.w && p.y >= tile.y && p.y <= tile.y + tile.h;
          if (onTile) {
            gameState.lives = Math.max(0, gameState.lives - 1);
            if (gameState.lives <= 0) {
              gameState.mode = "gameover";
              gameState.loseReason = "Fell into a crumbled floor pit.";
              showFeedback("Out of lives!", "#ff7b54", 2.5);
            } else {
              p.x = BASE_WIDTH / 2;
              p.y = BASE_HEIGHT / 2;
              showFeedback(`Fell through! ${gameState.lives} lives left`, "#ff7b54", 1.8);
            }
          } else {
            showFeedback("Floor tile crumbled!", "#ff7b54", 1.2);
          }
        }
      }
    }
  }

  // --- Moving Eroding Desert Wind Hazards ---
  function initWindHazards() {
    const strength = gameState.field.windStrength || 0;
    gameState.field.winds = [];
    if (strength <= 0) return;

    const count = strength >= 0.9 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      gameState.field.winds.push({
        x: (BASE_WIDTH / count) * i + 120,
        width: 82 + (i % 2) * 18,
        speed: 68 + i * 16,
        dir: i % 2 === 0 ? 1 : -1, // lateral push direction
        strength: 52 * strength,
        phase: i * 1.9,
      });
    }
  }

  function updateWindHazards(dt) {
    for (const w of gameState.field.winds) {
      w.x += w.speed * dt;
      if (w.x > BASE_WIDTH + w.width) {
        w.x = -w.width;
      }
    }
  }

  // --- Ambient Dust Particles ---
  function initDust() {
    gameState.dust = [];
    const count = 36;
    for (let i = 0; i < count; i++) {
      gameState.dust.push({
        x: Math.random() * BASE_WIDTH,
        y: Math.random() * BASE_HEIGHT,
        r: 1 + Math.random() * 2.2,
        vx: 14 + Math.random() * 22,
        vy: -3 + Math.random() * 8,
        alpha: 0.14 + Math.random() * 0.22,
      });
    }
  }

  function updateDust(dt) {
    for (const mote of gameState.dust) {
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt + Math.sin(gameState.elapsed * 1.3 + mote.r) * 0.15;
      if (mote.x > BASE_WIDTH + 6) mote.x = -6;
      if (mote.y > BASE_HEIGHT + 6) mote.y = -6;
      if (mote.y < -6) mote.y = BASE_HEIGHT + 6;
    }
  }

  // --- Simulation Update (Fixed Timestep) ---
  function updateFixed(dt) {
    gameState.elapsed += dt;
    updateDust(dt);
    updateWindHazards(dt);
    updateUnstableTiles(dt);
    updateQuadrupole(dt);
    updateIons(dt);

    if (gameState.feedback.timer > 0) {
      gameState.feedback.timer = Math.max(0, gameState.feedback.timer - dt);
    }

    for (let i = 0; i < 2; i++) {
      if (gameState.field.obeliskCooldown[i] > 0) {
        gameState.field.obeliskCooldown[i] = Math.max(0, gameState.field.obeliskCooldown[i] - dt);
      }
      if (gameState.field.obeliskPulse[i] > 0) {
        gameState.field.obeliskPulse[i] = Math.max(0, gameState.field.obeliskPulse[i] - dt);
      }
    }

    if (gameState.mode !== "playing") {
      return;
    }

    gameState.levelTime += dt;

    // Objective check: level complete when focusing score reaches targetScore
    const level = getSelectedLevel();
    if (gameState.score >= level.targetScore) {
      gameState.score = level.targetScore;
      gameState.mode = "victory";
      gameState.completedLevels.add(level.id);
      showFeedback(`Sector ${level.id} Stabilized!`, "#ffe28a", 3.0);
      return;
    }

    // Time-limit check for high-pressure levels
    if (gameState.field.timeLimit > 0 && gameState.levelTime >= gameState.field.timeLimit) {
      gameState.levelTime = gameState.field.timeLimit;
      gameState.mode = "gameover";
      gameState.loseReason = "Pressure time limit exceeded.";
      showFeedback("Pressure Limit Exceeded!", "#ff7b54", 3.0);
      return;
    }

    // Basic movement input (ready for full gameplay)
    const keys = gameState.input.keys;
    let dx = 0;
    let dy = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    }

    const p = gameState.player;
    p.vx = dx * p.speed;
    p.vy = dy * p.speed;
    p.x = Math.max(p.radius, Math.min(gameState.width - p.radius, p.x + p.vx * dt));
    p.y = Math.max(p.radius, Math.min(gameState.height - p.radius, p.y + p.vy * dt));
    resolveEnvironmentCollisions(p);
  }

  // --- Canvas Rendering System ---
  const MONOLITHS = [
    { x: 42, y: 42, w: 68, h: 68, glyph: "◈" },
    { x: BASE_WIDTH - 110, y: 42, w: 68, h: 68, glyph: "◇" },
    { x: 42, y: BASE_HEIGHT - 110, w: 68, h: 68, glyph: "◇" },
    { x: BASE_WIDTH - 110, y: BASE_HEIGHT - 110, w: 68, h: 68, glyph: "◈" },
  ];

  const OBELISKS = [
    { x: 34, y: BASE_HEIGHT / 2 - 22, w: 28, h: 44 },
    { x: BASE_WIDTH - 62, y: BASE_HEIGHT / 2 - 22, w: 28, h: 44 },
  ];

  const STRUCTURES = [
    // Carved low sandstone wall segments framing top and bottom edges
    { x: 170, y: 20, w: 150, h: 22 },
    { x: BASE_WIDTH - 320, y: 20, w: 150, h: 22 },
    { x: 170, y: BASE_HEIGHT - 42, w: 150, h: 22 },
    { x: BASE_WIDTH - 320, y: BASE_HEIGHT - 42, w: 150, h: 22 },
  ];

  const BRAZIERS = [
    { x: BASE_WIDTH / 2 - 190, y: 76 },
    { x: BASE_WIDTH / 2 + 190, y: 76 },
    { x: BASE_WIDTH / 2 - 190, y: BASE_HEIGHT - 76 },
    { x: BASE_WIDTH / 2 + 190, y: BASE_HEIGHT - 76 },
  ];

  const RUBBLE = [
    { x: 132, y: 122, r: 7 },
    { x: 146, y: 112, r: 4.5 },
    { x: BASE_WIDTH - 134, y: 124, r: 6 },
    { x: BASE_WIDTH - 150, y: 136, r: 4 },
    { x: 136, y: BASE_HEIGHT - 122, r: 6.5 },
    { x: BASE_WIDTH - 138, y: BASE_HEIGHT - 120, r: 7.5 },
    { x: BASE_WIDTH - 124, y: BASE_HEIGHT - 136, r: 4.5 },
  ];

  const SAND_DRIFTS = [
    { x: 145, y: 60, rx: 56, ry: 18, rot: -0.15 },
    { x: BASE_WIDTH - 145, y: 58, rx: 52, ry: 16, rot: 0.14 },
    { x: 155, y: BASE_HEIGHT - 56, rx: 60, ry: 18, rot: 0.12 },
    { x: BASE_WIDTH - 155, y: BASE_HEIGHT - 58, rx: 58, ry: 16, rot: -0.14 },
  ];

  // Winding ion-focusing tube pathways (main S-curve conduit + connected upper/lower bypass loops)
  const TUBE_HALF_WIDTH = 22;
  const TUBE_PATHS = [
    [
      { x: 64, y: 300 },
      { x: 170, y: 300 },
      { x: 240, y: 185 },
      { x: 380, y: 185 },
      { x: 480, y: 300 },
      { x: 580, y: 415 },
      { x: 720, y: 415 },
      { x: 790, y: 300 },
      { x: BASE_WIDTH - 64, y: 300 },
    ],
    // Connected lower-left to center branch
    [
      { x: 170, y: 300 },
      { x: 240, y: 415 },
      { x: 380, y: 415 },
      { x: 480, y: 300 },
    ],
    // Connected center to upper-right branch
    [
      { x: 480, y: 300 },
      { x: 580, y: 185 },
      { x: 720, y: 185 },
      { x: 790, y: 300 },
    ],
  ];

  const TUBE_JUNCTIONS = [
    { x: 170, y: 300, r: 28 },
    { x: 480, y: 300, r: 34 },
    { x: 790, y: 300, r: 28 },
  ];

  const Renderer = {
    clear() {
      const grad = ctx.createRadialGradient(
        gameState.width * 0.48,
        gameState.height * 0.44,
        80,
        gameState.width * 0.5,
        gameState.height * 0.5,
        gameState.width * 0.68
      );
      grad.addColorStop(0, "#d8b382");
      grad.addColorStop(0.55, "#b78856");
      grad.addColorStop(1, "#7c5433");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, gameState.width, gameState.height);
    },

    drawGrid() {
      // Weathered sandstone flagstones
      const tileW = 80;
      const tileH = 60;
      ctx.save();
      for (let row = 0; row < Math.ceil(gameState.height / tileH); row++) {
        for (let col = 0; col < Math.ceil(gameState.width / tileW); col++) {
          const offsetX = row % 2 === 0 ? 0 : tileW * 0.5;
          const x = col * tileW - offsetX;
          const y = row * tileH;
          const shade = ((row * 31 + col * 17) % 11) - 5;

          ctx.fillStyle = shade >= 0
            ? `rgba(248, 224, 184, ${(shade * 0.012).toFixed(3)})`
            : `rgba(74, 46, 24, ${(-shade * 0.016).toFixed(3)})`;
          ctx.fillRect(x + 1, y + 1, tileW - 2, tileH - 2);

          ctx.strokeStyle = "rgba(86, 56, 32, 0.22)";
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, tileW, tileH);
        }
      }
      ctx.restore();
    },

    drawCourtMarkings() {
      const pad = 54;
      const cx = gameState.width / 2;
      const cy = gameState.height / 2;

      ctx.save();
      // Outer recessed court border
      ctx.strokeStyle = "rgba(92, 60, 34, 0.5)";
      ctx.lineWidth = 3;
      ctx.strokeRect(pad, pad, gameState.width - pad * 2, gameState.height - pad * 2);

      // Inner sunlit inlay line
      ctx.strokeStyle = "rgba(255, 232, 188, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pad + 6, pad + 6, gameState.width - (pad + 6) * 2, gameState.height - (pad + 6) * 2);

      // Center quadrupole axis lines
      ctx.strokeStyle = "rgba(92, 60, 34, 0.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, pad + 18);
      ctx.lineTo(cx, gameState.height - pad - 18);
      ctx.moveTo(pad + 18, cy);
      ctx.lineTo(gameState.width - pad - 18, cy);
      ctx.stroke();

      // Sunlit center medallion
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(235, 200, 148, 0.22)";
      ctx.fill();
      ctx.strokeStyle = "rgba(104, 68, 38, 0.42)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    },

    drawMonoliths() {
      const pulse = 0.55 + 0.45 * Math.sin(gameState.elapsed * 2.1);

      for (const m of MONOLITHS) {
        ctx.save();
        // Diagonal desert sun shadow cast to bottom-right
        ctx.fillStyle = "rgba(44, 26, 14, 0.32)";
        ctx.beginPath();
        ctx.moveTo(m.x + m.w, m.y);
        ctx.lineTo(m.x + m.w + 34, m.y + 30);
        ctx.lineTo(m.x + m.w + 34, m.y + m.h + 30);
        ctx.lineTo(m.x + 30, m.y + m.h + 30);
        ctx.lineTo(m.x, m.y + m.h);
        ctx.closePath();
        ctx.fill();

        // Monolith base stone
        const stoneGrad = ctx.createLinearGradient(m.x, m.y, m.x + m.w, m.y + m.h);
        stoneGrad.addColorStop(0, "#d9b78a");
        stoneGrad.addColorStop(0.5, "#9c7046");
        stoneGrad.addColorStop(1, "#5c3d24");
        ctx.fillStyle = stoneGrad;
        ctx.fillRect(m.x, m.y, m.w, m.h);

        // Top carved bevel
        ctx.fillStyle = "#c9a374";
        ctx.fillRect(m.x + 8, m.y + 8, m.w - 16, m.h - 16);
        ctx.strokeStyle = "rgba(74, 46, 24, 0.6)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(m.x + 8, m.y + 8, m.w - 16, m.h - 16);

        // Outer border highlight (sunlit top-left edge)
        ctx.strokeStyle = "rgba(255, 236, 200, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y + m.h);
        ctx.lineTo(m.x, m.y);
        ctx.lineTo(m.x + m.w, m.y);
        ctx.stroke();

        // Glowing carved glyph in monolith center
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = `rgba(110, 198, 255, ${(0.55 + pulse * 0.4).toFixed(3)})`;
        ctx.font = "600 24px system-ui, sans-serif";
        ctx.shadowColor = "rgba(78, 172, 255, 0.6)";
        ctx.shadowBlur = 10;
        ctx.fillText(m.glyph, m.x + m.w / 2, m.y + m.h / 2 + 1);
        ctx.restore();
      }
    },

    drawIonTube() {
      const tracePath = (pts) => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
      };

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // 1. Cast shadow beneath conduit casing (use translate to avoid per-frame array allocation)
      ctx.save();
      ctx.translate(4, 5);
      ctx.strokeStyle = "rgba(44, 26, 14, 0.28)";
      ctx.lineWidth = TUBE_HALF_WIDTH * 2 + 18;
      for (const pts of TUBE_PATHS) {
        tracePath(pts);
        ctx.stroke();
      }
      ctx.restore();

      // 2. Outer bronze/sandstone boundary walls
      ctx.strokeStyle = "#5c3d24";
      ctx.lineWidth = TUBE_HALF_WIDTH * 2 + 14;
      for (const pts of TUBE_PATHS) {
        tracePath(pts);
        ctx.stroke();
      }

      ctx.strokeStyle = "#c99f6b";
      ctx.lineWidth = TUBE_HALF_WIDTH * 2 + 8;
      for (const pts of TUBE_PATHS) {
        tracePath(pts);
        ctx.stroke();
      }

      // 3. Recessed dark inner channel
      ctx.strokeStyle = "#16202c";
      ctx.lineWidth = TUBE_HALF_WIDTH * 2;
      for (const pts of TUBE_PATHS) {
        tracePath(pts);
        ctx.stroke();
      }

      // 4. Inner boundary guide rails
      ctx.strokeStyle = "rgba(110, 198, 255, 0.22)";
      ctx.lineWidth = TUBE_HALF_WIDTH * 2 - 4;
      for (const pts of TUBE_PATHS) {
        tracePath(pts);
        ctx.stroke();
      }
      ctx.strokeStyle = "#16202c";
      ctx.lineWidth = TUBE_HALF_WIDTH * 2 - 8;
      for (const pts of TUBE_PATHS) {
        tracePath(pts);
        ctx.stroke();
      }

      // 5. Animated ionized energy stream along the pathways
      const streamColor = gameState.polarity > 0 ? "rgba(110, 198, 255, 0.72)" : "rgba(255, 148, 102, 0.72)";
      ctx.strokeStyle = streamColor;
      ctx.lineWidth = 4;
      ctx.setLineDash([16, 20]);
      ctx.lineDashOffset = -gameState.elapsed * 58 * gameState.polarity;
      for (const pts of TUBE_PATHS) {
        tracePath(pts);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // 6. Connected junction nodes
      for (const j of TUBE_JUNCTIONS) {
        ctx.fillStyle = "#5c3d24";
        ctx.beginPath();
        ctx.arc(j.x, j.y, j.r + 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#c99f6b";
        ctx.beginPath();
        ctx.arc(j.x, j.y, j.r + 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#16202c";
        ctx.beginPath();
        ctx.arc(j.x, j.y, j.r - 2, 0, Math.PI * 2);
        ctx.fill();

        const glow = 0.55 + 0.45 * Math.sin(gameState.elapsed * 3.0 + j.x * 0.02);
        ctx.strokeStyle =
          gameState.polarity > 0
            ? `rgba(110, 198, 255, ${(0.35 + glow * 0.45).toFixed(3)})`
            : `rgba(255, 148, 102, ${(0.35 + glow * 0.45).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(j.x, j.y, j.r - 9, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    },

    drawAmbientField() {
      const cx = gameState.width / 2;
      const cy = gameState.height / 2;
      const ringCount = 3;

      for (let i = 0; i < ringCount; i++) {
        const radius = 90 + i * 75 + Math.sin(gameState.elapsed * 1.4 + i) * 8;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          gameState.mode === "menu"
            ? `rgba(255, 238, 204, ${(0.22 - i * 0.05).toFixed(3)})`
            : `rgba(88, 180, 255, ${(0.2 - i * 0.045).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    },

    drawStructures() {
      ctx.save();
      for (const s of STRUCTURES) {
        // Cast shadow
        ctx.fillStyle = "rgba(44, 26, 14, 0.28)";
        ctx.fillRect(s.x + 10, s.y + 10, s.w, s.h);

        // Sandstone wall body
        const grad = ctx.createLinearGradient(s.x, s.y, s.x, s.y + s.h);
        grad.addColorStop(0, "#d9b78a");
        grad.addColorStop(1, "#7c5433");
        ctx.fillStyle = grad;
        ctx.fillRect(s.x, s.y, s.w, s.h);

        // Carved block seams
        ctx.strokeStyle = "rgba(74, 46, 24, 0.45)";
        ctx.lineWidth = 1;
        ctx.strokeRect(s.x, s.y, s.w, s.h);
        for (let bx = s.x + 30; bx < s.x + s.w; bx += 30) {
          ctx.beginPath();
          ctx.moveTo(bx, s.y);
          ctx.lineTo(bx, s.y + s.h);
          ctx.stroke();
        }
      }
      ctx.restore();
    },

    drawObelisks() {
      const pulse = 0.5 + 0.5 * Math.sin(gameState.elapsed * 2.4 + 1);
      ctx.save();
      for (const ob of OBELISKS) {
        const cx = ob.x + ob.w / 2;
        const cy = ob.y + ob.h / 2;

        // Long diagonal desert shadow
        ctx.fillStyle = "rgba(44, 26, 14, 0.3)";
        ctx.beginPath();
        ctx.moveTo(ob.x + ob.w, ob.y);
        ctx.lineTo(ob.x + ob.w + 38, ob.y + 26);
        ctx.lineTo(ob.x + ob.w + 38, ob.y + ob.h + 26);
        ctx.lineTo(ob.x + 26, ob.y + ob.h + 26);
        ctx.lineTo(ob.x, ob.y + ob.h);
        ctx.closePath();
        ctx.fill();

        // Obelisk base plinth
        ctx.fillStyle = "#8a603b";
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.strokeStyle = "rgba(74, 46, 24, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ob.x, ob.y, ob.w, ob.h);

        // Tapered shaft top view (pyramidion cap)
        const inset = 5;
        const topGrad = ctx.createLinearGradient(ob.x, ob.y, ob.x + ob.w, ob.y + ob.h);
        topGrad.addColorStop(0, "#f1cf95");
        topGrad.addColorStop(0.5, "#c79a58");
        topGrad.addColorStop(1, "#6f4a28");
        ctx.fillStyle = topGrad;
        ctx.fillRect(ob.x + inset, ob.y + inset, ob.w - inset * 2, ob.h - inset * 2);

        // Facet lines meeting at the golden apex
        ctx.strokeStyle = "rgba(255, 240, 200, 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ob.x + inset, ob.y + inset);
        ctx.lineTo(cx, cy);
        ctx.moveTo(ob.x + ob.w - inset, ob.y + inset);
        ctx.lineTo(cx, cy);
        ctx.moveTo(ob.x + inset, ob.y + ob.h - inset);
        ctx.lineTo(cx, cy);
        ctx.moveTo(ob.x + ob.w - inset, ob.y + ob.h - inset);
        ctx.lineTo(cx, cy);
        ctx.stroke();

        // Glowing apex tip
        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 224, 130, ${(0.65 + pulse * 0.35).toFixed(3)})`;
        ctx.fill();

        // Level 2 obelisk-etching quadrupole indicator & pulse wave
        const obIdx = OBELISKS.indexOf(ob);
        if (getSelectedLevel().obeliskEtching && obIdx >= 0 && gameState.mode !== "menu") {
          const isReady = gameState.field.obeliskCooldown[obIdx] <= 0;
          const isPos = gameState.field.obeliskCharge[obIdx] > 0;
          const rgb = isPos ? "110, 198, 255" : "255, 148, 102";

          ctx.strokeStyle = isReady ? `rgba(${rgb}, 0.9)` : "rgba(220, 190, 140, 0.35)";
          ctx.lineWidth = isReady ? 2.2 : 1.2;
          ctx.beginPath();
          ctx.arc(cx, cy, 18, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = isReady ? "#fff4d6" : "rgba(255, 244, 214, 0.5)";
          ctx.font = "700 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(isReady ? `[${obIdx + 1}]` : `${gameState.field.obeliskCooldown[obIdx].toFixed(1)}s`, cx, ob.y - 10);

          const pulseT = gameState.field.obeliskPulse[obIdx];
          if (pulseT > 0) {
            const pNorm = 1 - pulseT / 0.7;
            const ringR = 24 + pNorm * 220;
            ctx.beginPath();
            ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb}, ${((1 - pNorm) * 0.75).toFixed(3)})`;
            ctx.lineWidth = 3 * (1 - pNorm) + 1;
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    },

    drawDecorations() {
      ctx.save();
      // Soft wind-blown sand drifts
      for (const d of SAND_DRIFTS) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(244, 214, 162, 0.28)";
        ctx.fill();
        ctx.restore();
      }

      // Weathered sandstone rubble
      for (const rock of RUBBLE) {
        ctx.fillStyle = "rgba(44, 26, 14, 0.25)";
        ctx.beginPath();
        ctx.arc(rock.x + 2.5, rock.y + 2.5, rock.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#b5895b";
        ctx.beginPath();
        ctx.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 232, 190, 0.35)";
        ctx.beginPath();
        ctx.arc(rock.x - rock.r * 0.25, rock.y - rock.r * 0.25, rock.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glowing sandstone braziers
      const flicker = 0.78 + 0.22 * Math.sin(gameState.elapsed * 9.5);
      for (let i = 0; i < BRAZIERS.length; i++) {
        const b = BRAZIERS[i];
        // Shadow
        ctx.fillStyle = "rgba(44, 26, 14, 0.28)";
        ctx.beginPath();
        ctx.arc(b.x + 4, b.y + 4, 11, 0, Math.PI * 2);
        ctx.fill();

        // Stone basin
        ctx.fillStyle = "#6c4829";
        ctx.beginPath();
        ctx.arc(b.x, b.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#c99f6b";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Flame glow
        const localFlicker = 0.8 + 0.2 * Math.sin(gameState.elapsed * 8 + i * 2.1);
        const r = 6 * localFlicker;
        const flameGrad = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, r * 2.4);
        flameGrad.addColorStop(0, "rgba(255, 238, 160, 0.95)");
        flameGrad.addColorStop(0.45, `rgba(255, 146, 56, ${(0.55 * flicker).toFixed(3)})`);
        flameGrad.addColorStop(1, "rgba(255, 120, 30, 0)");
        ctx.fillStyle = flameGrad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },

    drawIons() {
      ctx.save();
      for (const ion of gameState.field.ions) {
        const isPos = ion.charge > 0;
        const rgb = isPos ? "110, 198, 255" : "255, 148, 102";

        // Fading comet trail
        for (let i = 0; i < ion.trail.length; i++) {
          const pt = ion.trail[i];
          const frac = (i + 1) / ion.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, ion.radius * frac * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb}, ${(frac * 0.28).toFixed(3)})`;
          ctx.fill();
        }

        // Pulsing outer halo
        const pulse = 1 + 0.18 * Math.sin(gameState.elapsed * 5 + ion.phase);
        const haloR = ion.radius * 2.1 * pulse;
        const halo = ctx.createRadialGradient(ion.x, ion.y, 1, ion.x, ion.y, haloR);
        halo.addColorStop(0, `rgba(${rgb}, 0.75)`);
        halo.addColorStop(0.5, `rgba(${rgb}, 0.28)`);
        halo.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(ion.x, ion.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Core orb
        ctx.fillStyle = isPos ? "#8ed2ff" : "#ffb088";
        ctx.beginPath();
        ctx.arc(ion.x, ion.y, ion.radius, 0, Math.PI * 2);
        ctx.fill();

        // Focusing alignment ring (golden when centered in tube)
        if (ion.focused) {
          ctx.strokeStyle = "rgba(255, 232, 138, 0.85)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(ion.x, ion.y, ion.radius + 3.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Collision flash ring
        if (ion.hitFlash > 0) {
          const flashAlpha = Math.min(1, ion.hitFlash / 0.2);
          ctx.strokeStyle = `rgba(255, 255, 255, ${(flashAlpha * 0.9).toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(ion.x, ion.y, ion.radius + 6, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Orbiting spark dot
        const orbitAngle = gameState.elapsed * (isPos ? 4.2 : -4.2) + ion.phase;
        const ox = ion.x + Math.cos(orbitAngle) * (ion.radius + 4);
        const oy = ion.y + Math.sin(orbitAngle) * (ion.radius + 4);
        ctx.fillStyle = "#fff7e0";
        ctx.beginPath();
        ctx.arc(ox, oy, 1.8, 0, Math.PI * 2);
        ctx.fill();

        // Charge glyph
        ctx.fillStyle = "#0e1520";
        ctx.font = "700 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(isPos ? "+" : "−", ion.x, ion.y + 0.5);
      }
      ctx.restore();
    },

    drawUnstableTiles() {
      const tiles = gameState.field.unstableTiles;
      if (!tiles.length || gameState.mode === "menu") return;

      ctx.save();
      for (const tile of tiles) {
        if (tile.state === "crumbled") {
          // Dark collapsed chasm pit
          ctx.fillStyle = "rgba(18, 11, 7, 0.9)";
          ctx.fillRect(tile.x + 2, tile.y + 2, tile.w - 4, tile.h - 4);
          ctx.strokeStyle = "rgba(92, 60, 34, 0.7)";
          ctx.lineWidth = 2;
          ctx.strokeRect(tile.x + 2, tile.y + 2, tile.w - 4, tile.h - 4);
          continue;
        }

        const isCrumbling = tile.state === "crumbling";
        const progress = isCrumbling ? tile.timer / tile.crumbleDelay : 0;
        const shakeX = isCrumbling ? Math.sin(gameState.elapsed * 48) * (1.5 + progress * 2.5) : 0;
        const shakeY = isCrumbling ? Math.cos(gameState.elapsed * 42) * (1.0 + progress * 1.5) : 0;
        const tx = tile.x + shakeX;
        const ty = tile.y + shakeY;

        // Cracked sandstone slab
        ctx.fillStyle = isCrumbling
          ? `rgba(${Math.round(184 + progress * 48)}, ${Math.round(130 - progress * 45)}, ${Math.round(84 - progress * 35)}, 0.92)`
          : "rgba(176, 132, 88, 0.85)";
        ctx.fillRect(tx, ty, tile.w, tile.h);

        ctx.strokeStyle = isCrumbling ? "rgba(255, 112, 68, 0.9)" : "rgba(74, 46, 24, 0.65)";
        ctx.lineWidth = isCrumbling ? 2 : 1.4;
        ctx.strokeRect(tx, ty, tile.w, tile.h);

        // Fracture crack lines
        ctx.strokeStyle = isCrumbling ? "rgba(44, 18, 10, 0.85)" : "rgba(74, 46, 24, 0.5)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tx + tile.w * 0.2, ty);
        ctx.lineTo(tx + tile.w * 0.45, ty + tile.h * 0.48);
        ctx.lineTo(tx + tile.w * 0.82, ty + tile.h * 0.62);
        ctx.moveTo(tx + tile.w * 0.45, ty + tile.h * 0.48);
        ctx.lineTo(tx + tile.w * 0.3, ty + tile.h);
        ctx.stroke();

        // Exact 2.0s countdown bar while crumbling
        if (isCrumbling) {
          const remaining = Math.max(0, 1 - progress);
          const barW = tile.w - 10;
          ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
          ctx.fillRect(tx + 5, ty + tile.h - 9, barW, 4);
          ctx.fillStyle = remaining > 0.35 ? "#ffcf70" : "#ff6b4a";
          ctx.fillRect(tx + 5, ty + tile.h - 9, barW * remaining, 4);
        }
      }
      ctx.restore();
    },

    drawWindHazards() {
      const winds = gameState.field.winds;
      if (!winds.length || gameState.mode === "menu") return;

      ctx.save();
      for (const w of winds) {
        const left = w.x - w.width * 0.5;
        const grad = ctx.createLinearGradient(left, 0, left + w.width, 0);
        grad.addColorStop(0, "rgba(232, 168, 92, 0)");
        grad.addColorStop(0.5, "rgba(232, 168, 92, 0.24)");
        grad.addColorStop(1, "rgba(232, 168, 92, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(left, 0, w.width, gameState.height);

        // Animated eroding wind streak lines
        ctx.strokeStyle = "rgba(255, 224, 166, 0.38)";
        ctx.lineWidth = 1.6;
        for (let s = 0; s < 7; s++) {
          const sy = ((s * 92 + gameState.elapsed * 90 * w.dir + w.phase * 40) % (gameState.height + 60) + (gameState.height + 60)) % (gameState.height + 60) - 30;
          const sx = left + 12 + ((s * 29) % Math.max(18, w.width - 24));
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + 10, sy + 28 * w.dir);
          ctx.stroke();
        }
      }
      ctx.restore();
    },

    drawDust() {
      ctx.save();
      for (const mote of gameState.dust) {
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 238, 196, ${mote.alpha.toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();
    },

    drawQuadrupoleField() {
      const q = gameState.field.quadrupole;
      if (!q.poles.length || (gameState.mode !== "playing" && gameState.mode !== "paused")) return;

      const cx = BASE_WIDTH / 2;
      const cy = BASE_HEIGHT / 2;
      const pulse = 0.55 + 0.45 * Math.sin(gameState.elapsed * 3.2);

      ctx.save();
      // Alternating quadrupole field lines between adjacent opposite poles
      for (let i = 0; i < q.poles.length; i++) {
        const p1 = q.poles[i];
        const p2 = q.poles[(i + 1) % q.poles.length];
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        // Pull control point slightly inward toward center to evoke hyperbolic quadrupole lines
        const cpx = mx + (cx - mx) * 0.42;
        const cpy = my + (cy - my) * 0.42;

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.quadraticCurveTo(cpx, cpy, p2.x, p2.y);
        ctx.strokeStyle =
          q.phase > 0
            ? `rgba(110, 198, 255, ${(0.22 + pulse * 0.22).toFixed(3)})`
            : `rgba(255, 148, 102, ${(0.22 + pulse * 0.22).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -gameState.elapsed * 34 * q.phase;
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Draw the 4 alternating pole emitters
      for (const pole of q.poles) {
        const isPos = pole.charge > 0;
        const rgb = isPos ? "110, 198, 255" : "255, 148, 102";

        const glow = ctx.createRadialGradient(pole.x, pole.y, 2, pole.x, pole.y, pole.radius * 2.2);
        glow.addColorStop(0, `rgba(${rgb}, 0.55)`);
        glow.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pole.x, pole.y, pole.radius * 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#5c3d24";
        ctx.beginPath();
        ctx.arc(pole.x, pole.y, pole.radius + 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e0bd82";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = isPos ? "#6ea8fe" : "#ff8a65";
        ctx.beginPath();
        ctx.arc(pole.x, pole.y, pole.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#0b0e14";
        ctx.font = "700 15px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(isPos ? "+" : "−", pole.x, pole.y + 0.5);
      }

      // Small field-phase indicator below center
      ctx.fillStyle = "rgba(42, 26, 14, 0.78)";
      ctx.font = "600 11px ui-monospace, SFMono-Regular, Consolas, monospace";
      ctx.textAlign = "center";
      const phaseLabel = q.phase > 0 ? "+−+−" : "−+−+";
      const cycleLabel = q.autoCycle ? `AUTO ${(q.cycleInterval - q.cycleTimer).toFixed(1)}s` : "MANUAL";
      ctx.fillText(`QUAD [${phaseLabel}] ${cycleLabel}`, cx, cy + q.radius + 26);
      ctx.restore();
    },

    drawQuadrupoleNodes() {
      if (gameState.mode !== "playing" && gameState.mode !== "paused") return;
      const nodes = gameState.field.nodes;
      if (nodes.length < 2) return;

      ctx.save();
      const [a, b] = nodes;
      const isOpposite = a.charge !== b.charge;

      // Connecting harmonic bond line between the two nodes
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = isOpposite ? "rgba(255, 224, 150, 0.45)" : "rgba(180, 140, 255, 0.45)";
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -gameState.elapsed * 26;
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const isPos = n.charge > 0;
        const rgb = isPos ? "110, 198, 255" : "255, 148, 102";
        const isActive = i === gameState.field.draggedNodeIdx || i === gameState.field.hoveredNodeIdx;

        // Subtle field influence boundary
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.fieldRadius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb}, ${isActive ? "0.34" : "0.14"})`;
        ctx.lineWidth = isActive ? 1.8 : 1.2;
        ctx.setLineDash([6, 8]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Soft radial glow
        const halo = ctx.createRadialGradient(n.x, n.y, 4, n.x, n.y, n.radius * 2.5);
        halo.addColorStop(0, `rgba(${rgb}, 0.48)`);
        halo.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius * 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Outer carved bronze collar
        ctx.fillStyle = "#5c3d24";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isActive ? "#ffe6a8" : "#c99f6b";
        ctx.lineWidth = isActive ? 2.5 : 1.8;
        ctx.stroke();

        // Inner charged orb
        ctx.fillStyle = isPos ? "#6ea8fe" : "#ff8a65";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.fill();

        // Charge symbol
        ctx.fillStyle = "#0b0e14";
        ctx.font = "700 20px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(isPos ? "+" : "−", n.x, n.y + 0.5);

        // Node label badge (A / B)
        ctx.fillStyle = "#2a1a0e";
        ctx.beginPath();
        ctx.arc(n.x + n.radius - 2, n.y - n.radius + 2, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e8c88d";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = "#ffecc4";
        ctx.font = "700 10px system-ui, sans-serif";
        ctx.fillText(n.id, n.x + n.radius - 2, n.y - n.radius + 2.5);
      }
      ctx.restore();
    },

    drawPlayer() {
      if (gameState.mode !== "playing" && gameState.mode !== "paused") return;

      const p = gameState.player;
      const color = p.charge > 0 ? "#6ea8fe" : "#ff8a65";

      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 6, 0, Math.PI * 2);
      ctx.strokeStyle = p.charge > 0 ? "rgba(110, 168, 254, 0.35)" : "rgba(255, 138, 101, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      ctx.fillStyle = "#0b0e14";
      ctx.font = "700 16px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.charge > 0 ? "+" : "−", p.x, p.y + 0.5);
      ctx.restore();
    },

    drawOverlayText() {
      const cx = gameState.width / 2;
      const cy = gameState.height / 2;
      const level = getSelectedLevel();

      if (gameState.mode === "playing") {
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(42, 26, 14, 0.72)";
        ctx.font = "500 13px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          "Drag A/B  •  Q/E flip node  •  F alternate 4-pole  •  T auto-cycle  •  Space flip all",
          cx,
          gameState.height - 20
        );

        // Minimal corner state readout
        ctx.textAlign = "left";
        ctx.fillStyle = "rgba(42, 26, 14, 0.85)";
        ctx.font = "600 12px ui-monospace, SFMono-Regular, Consolas, monospace";
        const timeStr =
          gameState.field.timeLimit > 0
            ? `Left ${Math.max(0, gameState.field.timeLimit - gameState.levelTime).toFixed(1)}s`
            : `Time ${gameState.levelTime.toFixed(1)}s`;
        ctx.fillText(
          `FPS ${gameState.perf.fps}  |  Lives ${gameState.lives}  |  Score ${Math.floor(gameState.score)}/${level.targetScore}  |  Focus ${gameState.field.focusedCount || 0}/${gameState.field.ions.length}  |  ${timeStr}`,
          122,
          gameState.height - 64
        );
        ctx.restore();
      } else if (gameState.mode === "paused") {
        ctx.save();
        ctx.fillStyle = "rgba(11, 14, 20, 0.55)";
        ctx.fillRect(0, 0, gameState.width, gameState.height);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f0f4fa";
        ctx.font = "700 32px system-ui, -apple-system, sans-serif";
        ctx.fillText("Paused", cx, cy - 12);
        ctx.fillStyle = "#9bb0d1";
        ctx.font = "400 15px system-ui, -apple-system, sans-serif";
        ctx.fillText("Press P to resume or Esc for menu", cx, cy + 24);
        ctx.restore();
      } else if (gameState.mode === "gameover") {
        ctx.save();
        ctx.fillStyle = "rgba(38, 12, 8, 0.72)";
        ctx.fillRect(0, 0, gameState.width, gameState.height);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ff8a65";
        ctx.font = "700 36px system-ui, -apple-system, sans-serif";
        ctx.fillText("Pressure Overload", cx, cy - 42);
        ctx.fillStyle = "#ffd6c2";
        ctx.font = "500 14px system-ui, -apple-system, sans-serif";
        ctx.fillText(gameState.loseReason || "Objective failed.", cx, cy - 10);
        ctx.fillStyle = "#f8ecd9";
        ctx.font = "600 16px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          `Score ${Math.floor(gameState.score)} / ${level.targetScore}  •  Lives ${gameState.lives}  •  Moves ${gameState.moves}`,
          cx,
          cy + 18
        );
        ctx.fillStyle = "#d8b382";
        ctx.font = "500 14px system-ui, -apple-system, sans-serif";
        ctx.fillText("Press R to Retry  •  Esc for Menu", cx, cy + 52);
        ctx.restore();
      } else if (gameState.mode === "victory") {
        const isFinalLevel = level.id >= LEVELS.length;
        ctx.save();
        ctx.fillStyle = "rgba(24, 16, 10, 0.72)";
        ctx.fillRect(0, 0, gameState.width, gameState.height);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffe28a";
        ctx.font = "700 36px system-ui, -apple-system, sans-serif";
        ctx.fillText(isFinalLevel ? "Campaign Complete!" : "Sector Stabilized!", cx, cy - 36);
        ctx.fillStyle = "#f8ecd9";
        ctx.font = "600 16px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          `Level ${level.id}: ${level.name}  •  Time ${gameState.levelTime.toFixed(1)}s  •  Moves ${gameState.moves}`,
          cx,
          cy + 6
        );
        ctx.fillStyle = "#d8b382";
        ctx.font = "500 14px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          isFinalLevel
            ? "Press Enter to Restart Campaign  •  R to Replay  •  Esc for Menu"
            : "Press Enter for Level 2: High-Pressure Finale  •  R to Replay  •  Esc for Menu",
          cx,
          cy + 44
        );
        ctx.restore();
      }

      // Floating real-time feedback toast
      if (gameState.feedback.timer > 0 && gameState.mode !== "menu") {
        const alpha = Math.min(1, gameState.feedback.timer / 0.35);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "700 14px system-ui, -apple-system, sans-serif";
        const tw = ctx.measureText(gameState.feedback.text).width + 24;
        ctx.fillStyle = "rgba(24, 16, 10, 0.86)";
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, 74, tw, 28, 999);
        ctx.fill();
        ctx.strokeStyle = "rgba(224, 189, 130, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = gameState.feedback.color;
        ctx.fillText(gameState.feedback.text, cx, 88);
        ctx.restore();
      }
    },

    render() {
      this.clear();
      this.drawGrid();
      this.drawCourtMarkings();
      this.drawDecorations();
      this.drawUnstableTiles();
      this.drawIonTube();
      this.drawIons();
      this.drawAmbientField();
      this.drawStructures();
      this.drawObelisks();
      this.drawMonoliths();
      this.drawDust();
      this.drawWindHazards();
      if (getSelectedLevel().atmosphere === "high-pressure" && gameState.mode !== "menu") {
        const vig = ctx.createRadialGradient(
          gameState.width / 2,
          gameState.height / 2,
          gameState.width * 0.25,
          gameState.width / 2,
          gameState.height / 2,
          gameState.width * 0.62
        );
        const pulse = 0.2 + 0.08 * Math.sin(gameState.elapsed * 3.0);
        vig.addColorStop(0, "rgba(255, 110, 60, 0)");
        vig.addColorStop(1, `rgba(120, 28, 12, ${pulse.toFixed(3)})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, gameState.width, gameState.height);
      }
      this.drawQuadrupoleField();
      this.drawQuadrupoleNodes();
      this.drawPlayer();
      this.drawOverlayText();
    },
  };

  // --- Main Game Loop ---
  function gameLoop(now) {
    const perf = gameState.perf;
    const rawDt = Math.min((now - perf.lastTime) / 1000, MAX_FRAME_DT);
    perf.lastTime = now;

    // FPS counter update every 0.5s
    perf.frameCount += 1;
    perf.fpsTimer += rawDt;
    if (perf.fpsTimer >= 0.5) {
      perf.fps = Math.round(perf.frameCount / perf.fpsTimer);
      perf.frameCount = 0;
      perf.fpsTimer = 0;
    }

    // Fixed-timestep simulation step
    perf.accumulator += rawDt;
    while (perf.accumulator >= FIXED_DT) {
      updateFixed(FIXED_DT);
      perf.accumulator -= FIXED_DT;
    }

    Renderer.render();
    updateHUD();
    requestAnimationFrame(gameLoop);
  }

  // --- Initialization ---
  function init() {
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    canvas.addEventListener("pointermove", updatePointerPosition);
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("pointerup", handlePointerUp);
    startBtn.addEventListener("click", startGame);
    pauseBtn.addEventListener("click", togglePause);
    resetBtn.addEventListener("click", startGame);
    menuBtn.addEventListener("click", showMenu);

    renderLevelCards();
    initDust();
    initIons();
    resizeCanvas();
    showMenu();

    gameState.perf.lastTime = performance.now();
    requestAnimationFrame(gameLoop);
  }

  init();
})();
