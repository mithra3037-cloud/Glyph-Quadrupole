(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const menuOverlay = document.getElementById("menuOverlay");
  const levelSelectEl = document.getElementById("levelSelect");
  const startBtn = document.getElementById("startBtn");
  const hudOverlay = document.getElementById("hudOverlay");
  const hudLevelLabel = document.getElementById("hudLevelLabel");
  const menuBtn = document.getElementById("menuBtn");

  const BASE_WIDTH = 960;
  const BASE_HEIGHT = 600;

  const LEVELS = [
    { id: 1, name: "Calibration", difficulty: "Easy", accent: "#6ea8fe" },
    { id: 2, name: "Dipole Drift", difficulty: "Easy", accent: "#5cd6c8" },
    { id: 3, name: "Harmonic Grid", difficulty: "Medium", accent: "#a688ff" },
    { id: 4, name: "Resonance Core", difficulty: "Hard", accent: "#ff9b6a" },
  ];

  const state = {
    mode: "menu", // "menu" | "playing"
    selectedLevelId: LEVELS[0].id,
    elapsed: 0,
    width: BASE_WIDTH,
    height: BASE_HEIGHT,
    keys: new Set(),
  };

  function getSelectedLevel() {
    return LEVELS.find((lvl) => lvl.id === state.selectedLevelId) || LEVELS[0];
  }

  function renderLevelCards() {
    levelSelectEl.innerHTML = "";
    for (const level of LEVELS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "level-card";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(level.id === state.selectedLevelId));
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
        state.selectedLevelId = level.id;
        renderLevelCards();
      });

      levelSelectEl.appendChild(btn);
    }
  }

  function showMenu() {
    state.mode = "menu";
    menuOverlay.classList.remove("hidden");
    hudOverlay.classList.add("hidden");
  }

  function startGame() {
    const level = getSelectedLevel();
    state.mode = "playing";
    state.elapsed = 0;
    hudLevelLabel.textContent = `Level ${level.id}: ${level.name}`;
    menuOverlay.classList.add("hidden");
    hudOverlay.classList.remove("hidden");
  }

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

  function handleKeyDown(event) {
    state.keys.add(event.code);
    if (event.code === "Escape" && state.mode === "playing") {
      showMenu();
    } else if (event.code === "Enter" && state.mode === "menu") {
      startGame();
    }
  }

  function handleKeyUp(event) {
    state.keys.delete(event.code);
  }

  function update(dt) {
    state.elapsed += dt;
  }

  function drawGrid() {
    const step = 40;
    ctx.strokeStyle = "rgba(120, 150, 200, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= state.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, state.height);
    }
    for (let y = 0; y <= state.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(state.width, y);
    }
    ctx.stroke();
  }

  function render() {
    ctx.fillStyle = "#111622";
    ctx.fillRect(0, 0, state.width, state.height);

    drawGrid();

    const cx = state.width / 2;
    const cy = state.height / 2;
    const level = getSelectedLevel();

    // Subtle animated quadrupole rings in the background
    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
      const radius = 90 + i * 75 + Math.sin(state.elapsed * 1.4 + i) * 10;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle =
        state.mode === "menu"
          ? `rgba(110, 168, 254, ${(0.12 - i * 0.03).toFixed(3)})`
          : `rgba(148, 179, 224, ${(0.16 - i * 0.04).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (state.mode === "playing") {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.fillStyle = level.accent;
      ctx.font = "600 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(`LEVEL ${level.id} — ${level.difficulty.toUpperCase()}`, cx, cy - 32);

      ctx.fillStyle = "#e6edf3";
      ctx.font = "600 34px system-ui, -apple-system, sans-serif";
      ctx.fillText(level.name, cx, cy + 6);

      const pulse = 0.65 + 0.35 * Math.sin(state.elapsed * 2.5);
      ctx.fillStyle = `rgba(148, 179, 224, ${pulse.toFixed(3)})`;
      ctx.font = "400 15px system-ui, -apple-system, sans-serif";
      ctx.fillText("Press Esc or click Menu to return", cx, cy + 48);
    }
  }

  let lastTime = performance.now();

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    update(dt);
    render();

    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  startBtn.addEventListener("click", startGame);
  menuBtn.addEventListener("click", showMenu);

  renderLevelCards();
  resizeCanvas();
  showMenu();
  requestAnimationFrame(loop);
})();
