(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const BASE_WIDTH = 960;
  const BASE_HEIGHT = 600;

  const state = {
    elapsed: 0,
    width: BASE_WIDTH,
    height: BASE_HEIGHT,
    keys: new Set(),
  };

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
    const pulse = 0.75 + 0.25 * Math.sin(state.elapsed * 2.5);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#e6edf3";
    ctx.font = "600 40px system-ui, -apple-system, sans-serif";
    ctx.fillText("Glyph-Quadrupole", cx, cy - 20);

    ctx.fillStyle = `rgba(148, 179, 224, ${pulse.toFixed(3)})`;
    ctx.font = "400 18px system-ui, -apple-system, sans-serif";
    ctx.fillText("2D HTML5 Canvas Initialized", cx, cy + 28);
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

  resizeCanvas();
  requestAnimationFrame(loop);
})();
