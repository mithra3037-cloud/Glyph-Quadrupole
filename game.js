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
  const menuBtn = document.getElementById("menuBtn");

  // --- Constants ---
  const BASE_WIDTH = 960;
  const BASE_HEIGHT = 600;
  const FIXED_DT = 1 / 60;
  const MAX_FRAME_DT = 0.05;

  const LEVELS = [
    { id: 1, name: "Calibration", difficulty: "Easy", accent: "#6ea8fe", targetScore: 100 },
    { id: 2, name: "Dipole Drift", difficulty: "Easy", accent: "#5cd6c8", targetScore: 200 },
    { id: 3, name: "Harmonic Grid", difficulty: "Medium", accent: "#a688ff", targetScore: 350 },
    { id: 4, name: "Resonance Core", difficulty: "Hard", accent: "#ff9b6a", targetScore: 500 },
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
      strength: 1.0,
    },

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

    gameState.player.x = BASE_WIDTH / 2;
    gameState.player.y = BASE_HEIGHT / 2;
    gameState.player.vx = 0;
    gameState.player.vy = 0;
    gameState.player.charge = 1;

    gameState.field.nodes = [];
    gameState.field.glyphs = [];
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
      num.textContent = `Level ${level.id}`;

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

  function startGame() {
    const level = getSelectedLevel();
    resetLevelState();
    gameState.mode = "playing";
    hudLevelLabel.textContent = `Level ${level.id}: ${level.name}`;
    menuOverlay.classList.add("hidden");
    hudOverlay.classList.remove("hidden");
  }

  function togglePause() {
    if (gameState.mode !== "playing" && gameState.mode !== "paused") return;
    gameState.isPaused = !gameState.isPaused;
    gameState.mode = gameState.isPaused ? "paused" : "playing";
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
    gameState.input.keys.add(event.code);

    if (event.code === "Escape" && (gameState.mode === "playing" || gameState.mode === "paused")) {
      showMenu();
    } else if (event.code === "Enter" && gameState.mode === "menu") {
      startGame();
    } else if (event.code === "KeyP" && (gameState.mode === "playing" || gameState.mode === "paused")) {
      togglePause();
    } else if (event.code === "Space" && gameState.mode === "playing") {
      gameState.polarity *= -1;
      gameState.player.charge = gameState.polarity;
      gameState.moves += 1;
    }
  }

  function handleKeyUp(event) {
    gameState.input.keys.delete(event.code);
  }

  function updatePointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = BASE_WIDTH / rect.width;
    const scaleY = BASE_HEIGHT / rect.height;
    gameState.input.pointer.x = (event.clientX - rect.left) * scaleX;
    gameState.input.pointer.y = (event.clientY - rect.top) * scaleY;
  }

  function handlePointerDown(event) {
    updatePointerPosition(event);
    gameState.input.pointer.isDown = true;
  }

  function handlePointerUp(event) {
    updatePointerPosition(event);
    gameState.input.pointer.isDown = false;
  }

  // --- Simulation Update (Fixed Timestep) ---
  function updateFixed(dt) {
    gameState.elapsed += dt;

    if (gameState.mode !== "playing") {
      return;
    }

    gameState.levelTime += dt;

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
  }

  // --- Canvas Rendering System ---
  const Renderer = {
    clear() {
      ctx.fillStyle = "#111622";
      ctx.fillRect(0, 0, gameState.width, gameState.height);
    },

    drawGrid() {
      const step = 40;
      ctx.strokeStyle = "rgba(120, 150, 200, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= gameState.width; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, gameState.height);
      }
      for (let y = 0; y <= gameState.height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(gameState.width, y);
      }
      ctx.stroke();
    },

    drawAmbientField() {
      const cx = gameState.width / 2;
      const cy = gameState.height / 2;
      const ringCount = 3;

      for (let i = 0; i < ringCount; i++) {
        const radius = 90 + i * 75 + Math.sin(gameState.elapsed * 1.4 + i) * 10;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          gameState.mode === "menu"
            ? `rgba(110, 168, 254, ${(0.12 - i * 0.03).toFixed(3)})`
            : `rgba(148, 179, 224, ${(0.14 - i * 0.03).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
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
        ctx.fillStyle = "rgba(155, 176, 209, 0.55)";
        ctx.font = "400 14px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          "WASD / Arrows to move  •  Space to flip polarity  •  P to pause  •  Esc for menu",
          cx,
          gameState.height - 22
        );

        // Minimal corner state readout
        ctx.textAlign = "left";
        ctx.fillStyle = "rgba(155, 176, 209, 0.72)";
        ctx.font = "500 12px ui-monospace, SFMono-Regular, Consolas, monospace";
        ctx.fillText(
          `FPS ${gameState.perf.fps}  |  Score ${gameState.score}/${level.targetScore}  |  Time ${gameState.levelTime.toFixed(1)}s  |  Polarity ${gameState.polarity > 0 ? "+" : "−"}`,
          16,
          gameState.height - 46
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
      }
    },

    render() {
      this.clear();
      this.drawGrid();
      this.drawAmbientField();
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
    requestAnimationFrame(gameLoop);
  }

  // --- Initialization ---
  function init() {
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    canvas.addEventListener("pointermove", updatePointerPosition);
    canvas.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    startBtn.addEventListener("click", startGame);
    menuBtn.addEventListener("click", showMenu);

    renderLevelCards();
    resizeCanvas();
    showMenu();

    gameState.perf.lastTime = performance.now();
    requestAnimationFrame(gameLoop);
  }

  init();
})();
