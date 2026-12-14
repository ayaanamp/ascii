(() => {
  "use strict";

  const getSavedTheme = () => {
    try { return localStorage.getItem("ascii-theme") || "dark"; } catch { return "dark"; }
  };
  const saveTheme = (v) => {
    try { localStorage.setItem("ascii-theme", v); } catch {}
  };

  // ---------- Customizable Studio Constants ----------
  const RAMP = " .,:;-~=+*!?%8#@";
  const FONT = "'Courier New', ui-monospace, Menlo, Consolas, monospace";
  const CHAR_SIZE = 7.4;
  const INTRO_SECONDS = 1.5;
  const HOLD_SECONDS = 3.1;
  const OUTRO_SECONDS = 1.4;
  const VIDEO_SECONDS = INTRO_SECONDS + HOLD_SECONDS + OUTRO_SECONDS; // 6.0s total
  const STYLES = [
    { id: "iris", label: "Iris" },
    { id: "scanline", label: "Scanline" },
    { id: "luma", label: "Develop" },
    { id: "cascade", label: "Cascade" },
    { id: "split", label: "Curtain" }
  ];

  const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints > 0);
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "") || (isTouch && window.innerWidth < 900);

  // ---------- DOM References ----------
  const canvas = document.getElementById("portrait");
  const ctx = canvas.getContext("2d");
  const welcome = document.getElementById("welcome");
  const topBar = document.getElementById("top-bar");
  const controls = document.getElementById("controls");
  const toast = document.getElementById("toast");
  const picker = document.getElementById("picker");
  const brightSlider = document.getElementById("bright-slider");
  const contrastSlider = document.getElementById("contrast-slider");
  const colorSlider = document.getElementById("color-slider");
  const btnStyle = document.getElementById("btn-style");
  const btnReplay = document.getElementById("btn-replay");
  const btnHide = document.getElementById("btn-hide");
  const btnUpload = document.getElementById("btn-upload");
  const btnTwinkle = document.getElementById("btn-twinkle");
  const btnGlow = document.getElementById("btn-glow");
  const btnInvert = document.getElementById("btn-invert");
  const btnCalib = document.getElementById("btn-calib");
  const btnTheme = document.getElementById("btn-theme");
  const btnPng = document.getElementById("btn-png");
  const btnJpg = document.getElementById("btn-jpg");
  const btnPdf = document.getElementById("btn-pdf");
  const btnVideo = document.getElementById("btn-video");
  const btnShare = document.getElementById("btn-share");
  const saveModal = document.getElementById("save-modal");
  const saveModalImg = document.getElementById("save-modal-img");
  const btnModalShare = document.getElementById("btn-modal-share");
  const btnModalDl = document.getElementById("btn-modal-dl");
  const btnModalClose = document.getElementById("btn-modal-close");

  // ---------- State ----------
  let settings = {};
  let theme = getSavedTheme();
  let brightness = parseFloat(brightSlider.value) || 1.08;
  let contrast = parseFloat(contrastSlider.value) || 1.06;
  let vibrance = parseFloat(colorSlider.value);
  if (Number.isNaN(vibrance)) vibrance = 1.05;
  let twinkle = false;
  let glowEnabled = true;
  let inverted = false;
  let styleIndex = -1;
  let playOutro = false;
  let image = null;
  let underCanvas = null;
  let underCanvasInv = null;
  let borderTint = [10, 12, 16];
  let cells = [];
  let grid = [];
  let eyes = [];
  let cols = 0, rows = 0, cellW = 0, cellH = 0, fontPx = 8, offsetX = 0, offsetY = 0;
  let drawW = 0, drawH = 0;
  let startTime = performance.now();
  let debug = false;
  let toastTimer = null;
  let activeLoadToken = 0;
  let menuVisible = true;
  let lastExportDataUrl = "";
  let lastExportMime = "image/png";
  let lastExportName = "ascii-portrait.png";
  let calib = null;
  let dirty = true;

  const mouse = { x: 0, y: 0, active: false };
  const gaze = { x: 0, y: 0 };
  const ripples = [];

  // ---------- Helpers ----------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const hash = (a, b, c = 0) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };

  function showToast(html, ms = 0) {
    clearTimeout(toastTimer);
    toast.innerHTML = html;
    toast.hidden = !html;
    if (html && ms > 0) {
      toastTimer = setTimeout(() => { if (!calib) toast.hidden = true; }, ms);
    }
  }

  window.addEventListener("error", (e) => {
    if (e && e.message) showToast("Notice: " + e.message, 5000);
  });

  function currentStyle() {
    return STYLES[Math.max(0, styleIndex) % STYLES.length];
  }

  function advanceStyle() {
    styleIndex = (styleIndex + 1) % STYLES.length;
    btnStyle.textContent = "Style: " + currentStyle().label;
    applyTiming();
  }

  function applyTiming() {
    const mode = currentStyle().id;
    for (const cell of cells) {
      const u = cell.c / Math.max(1, cols - 1);
      const v = cell.r / Math.max(1, rows - 1);
      let inFrac = 0, outFrac = 0;
      if (mode === "scanline") {
        inFrac = v;
        outFrac = 1 - v;
      } else if (mode === "iris") {
        const d = clamp(Math.hypot(u - 0.5, v - 0.5) / 0.71, 0, 1);
        inFrac = d;
        outFrac = 1 - d;
      } else if (mode === "luma") {
        inFrac = 1 - (cell.norm || 0);
        outFrac = cell.norm || 0;
      } else if (mode === "cascade") {
        inFrac = u * 0.65 + v * 0.35;
        outFrac = (1 - u) * 0.65 + (1 - v) * 0.35;
      } else {
        const s = Math.abs(u - 0.5) * 2;
        inFrac = s;
        outFrac = 1 - s;
      }
      cell.inDelay = inFrac * (INTRO_SECONDS * 0.72);
      cell.outDelay = outFrac * (OUTRO_SECONDS * 0.7);
    }
  }

  // ---------- Build Clean Aligned ASCII Grid ----------
  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
    const nextW = Math.max(2, Math.round(W * dpr) & ~1);
    const nextH = Math.max(2, Math.round(H * dpr) & ~1);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    dirty = true;
    if (!image || !image.width || !image.height) return;

    ctx.font = `700 20px ${FONT}`;
    const measured10 = ctx.measureText("MMMMMMMMMM").width;
    const charAspect = (measured10 > 80 && measured10 < 160) ? measured10 / 200 : 0.6;

    const topRect = !topBar.hidden && topBar.getBoundingClientRect ? topBar.getBoundingClientRect() : null;
    const botRect = (menuVisible && !controls.hidden && controls.getBoundingClientRect) ? controls.getBoundingClientRect() : null;
    const topPad = topRect && topRect.height > 0 ? Math.ceil(topRect.height + 20) : 56;
    const bottomPad = botRect && botRect.height > 0 ? Math.ceil(botRect.height + 24) : (menuVisible ? (W < 640 ? 120 : 98) : 24);

    const availW = W * 0.92;
    const availH = Math.max(120, H - topPad - bottomPad);
    const imgAspect = image.width / image.height;
    drawW = Math.min(availW, availH * imgAspect);
    drawH = drawW / imgAspect;

    const isTall = imgAspect < 0.75;
    const targetSize = W < 520 ? (isTall ? 5.6 : 6.2) : (isTall ? 6.2 : CHAR_SIZE);
    rows = clamp(Math.round(drawH / targetSize), 40, 150);
    cols = Math.max(20, Math.round((rows * imgAspect) / charAspect));
    cellH = drawH / rows;
    cellW = drawW / cols;
    fontPx = Math.max(4.5, Math.min(cellH * 1.05, (cellW / charAspect) * 0.96));
    offsetX = (W - drawW) / 2;
    offsetY = topPad + (availH - drawH) / 2;

    // 2x2 supersampled downscale for exact color/luminance alignment
    const off = document.createElement("canvas");
    off.width = cols * 2;
    off.height = rows * 2;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(image, 0, 0, cols * 2, rows * 2);
    const px = octx.getImageData(0, 0, cols * 2, rows * 2).data;

    // Build aligned soft underlayer (normal + inverted) so every character sits on its exact pixel
    underCanvas = document.createElement("canvas");
    underCanvas.width = cols;
    underCanvas.height = rows;
    const uctx = underCanvas.getContext("2d");
    const uImg = uctx.createImageData(cols, rows);

    underCanvasInv = document.createElement("canvas");
    underCanvasInv.width = cols;
    underCanvasInv.height = rows;
    const uctxInv = underCanvasInv.getContext("2d");
    const uImgInv = uctxInv.createImageData(cols, rows);

    const sample = new Float32Array(cols * rows * 4);
    let br = 0, bg = 0, bb = 0, bn = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sr = 0, sg = 0, sb = 0, sa = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const j = ((r * 2 + dy) * (cols * 2) + (c * 2 + dx)) * 4;
            sr += px[j]; sg += px[j + 1]; sb += px[j + 2]; sa += px[j + 3];
          }
        }
        const k = (r * cols + c) * 4;
        const R = sr * 0.25, G = sg * 0.25, B = sb * 0.25, A = sa * 0.25;
        sample[k] = R; sample[k + 1] = G; sample[k + 2] = B; sample[k + 3] = A;

        uImg.data[k] = R; uImg.data[k + 1] = G; uImg.data[k + 2] = B; uImg.data[k + 3] = A;
        uImgInv.data[k] = 255 - R; uImgInv.data[k + 1] = 255 - G; uImgInv.data[k + 2] = 255 - B; uImgInv.data[k + 3] = A;

        if ((r === 0 || r === rows - 1 || c === 0 || c === cols - 1) && A >= 40) {
          br += R; bg += G; bb += B; bn++;
        }
      }
    }
    uctx.putImageData(uImg, 0, 0);
    uctxInv.putImageData(uImgInv, 0, 0);

    borderTint = bn > 0 ? [br / bn, bg / bn, bb / bn] : [16, 18, 24];

    const lumAt = (c, r) => {
      const k = (clamp(r, 0, rows - 1) * cols + clamp(c, 0, cols - 1)) * 4;
      const r0 = sample[k], g0 = sample[k + 1], b0 = sample[k + 2];
      return (0.78 * (0.299 * r0 + 0.587 * g0 + 0.114 * b0) + 0.22 * Math.max(r0, g0, b0)) / 255;
    };

    cells = [];
    grid = Array.from({ length: rows }, () => new Array(cols).fill(null));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = (r * cols + c) * 4;
        if (sample[k + 3] < 40) continue;
        const R = sample[k], G = sample[k + 1], B = sample[k + 2];
        const l = lumAt(c, r);
        const nb = (lumAt(c - 1, r) + lumAt(c + 1, r) + lumAt(c, r - 1) + lumAt(c, r + 1)) * 0.25;
        const diff = l - nb;
        const edge = Math.abs(diff) > 0.025 ? diff * 0.20 : 0;
        const lum = clamp(l + edge, 0, 1);

        const cell = { c, r, R, G, B, lum, norm: lum, inDelay: 0, outDelay: 0, seed: hash(r, c, 7) };
        cells.push(cell);
        grid[r][c] = cell;
      }
    }

    if (cells.length) {
      const sorted = cells.map((k) => k.lum).sort((a, b) => a - b);
      const lo = sorted[Math.floor(sorted.length * 0.02)] || 0;
      const hi = sorted[Math.floor(sorted.length * 0.98)] || 1;
      for (const k of cells) {
        k.norm = clamp((k.lum - lo) / (hi - lo || 1), 0, 1);
      }
    }

    applyTiming();
    applyTheme();
    buildEyes();
  }

  function applyTheme() {
    document.body.dataset.theme = theme;
    btnTheme.textContent = theme === "dark" ? "Dark" : "Light";
    btnInvert.textContent = inverted ? "Invert: On" : "Invert";
    btnInvert.classList.toggle("strong", inverted);
    const dark = theme === "dark";

    for (const cell of cells) {
      const { norm = 0, R, G, B } = cell;
      const nUse = inverted ? 1 - norm : norm;
      const cNorm = clamp((nUse - 0.5) * contrast + 0.5, 0, 1);
      const rSrc = inverted ? 255 - R : R;
      const gSrc = inverted ? 255 - G : G;
      const bSrc = inverted ? 255 - B : B;

      const luma = 0.299 * rSrc + 0.587 * gSrc + 0.114 * bSrc;
      const vr = clamp(luma + (rSrc - luma) * vibrance, 0, 255);
      const vg = clamp(luma + (gSrc - luma) * vibrance, 0, 255);
      const vb = clamp(luma + (bSrc - luma) * vibrance, 0, 255);

      if (dark) {
        const raw = Math.pow(cNorm, 0.80) * brightness;
        const tone = clamp(raw / (1 + Math.max(0, raw - 0.85) * 0.6), 0, 1);
        cell.ch = RAMP[clamp(Math.round(tone * (RAMP.length - 1)), 0, RAMP.length - 1)];
        const boost = (0.76 + 0.56 * tone) * brightness;
        const r = clamp(vr * boost + 10 * tone, 0, 245) | 0;
        const g = clamp(vg * boost + 10 * tone, 0, 245) | 0;
        const b = clamp(vb * boost + 10 * tone, 0, 245) | 0;
        cell.color = `rgb(${r},${g},${b})`;
      } else {
        const tone = clamp(Math.pow(1 - cNorm, 0.84), 0, 1);
        cell.ch = RAMP[clamp(Math.round(tone * (RAMP.length - 1)), 0, RAMP.length - 1)];
        const dim = clamp((0.76 - 0.28 * tone) / Math.max(0.65, brightness * 0.85), 0.18, 0.92);
        const r = clamp(vr * dim, 0, 198) | 0;
        const g = clamp(vg * dim, 0, 198) | 0;
        const b = clamp(vb * dim, 0, 198) | 0;
        cell.color = `rgb(${r},${g},${b})`;
      }
    }
    dirty = true;
  }

  function buildEyes() {
    eyes = (settings.eyes || []).map((e) => {
      const cx = e.x * cols, cy = e.y * rows;
      const rx = Math.max((e.w * cols) / 2, 1.5);
      const ry = Math.max((e.h * rows) / 2, 1.5);
      const list = [];
      for (let r = Math.floor(cy - ry); r <= Math.ceil(cy + ry); r++) {
        for (let c = Math.floor(cx - rx); c <= Math.ceil(cx + rx); c++) {
          const cell = grid[r] && grid[r][c];
          if (!cell) continue;
          const u = (c - cx) / rx, v = (r - cy) / ry;
          if (u * u + v * v <= 1) { cell.eye = { u, v }; list.push(cell); }
        }
      }
      let lid = list[0] || null;
      let bestLum = -1;
      for (let r = Math.round(cy - ry - 2); r <= Math.round(cy - ry); r++) {
        for (let c = Math.round(cx - 1); c <= Math.round(cx + 1); c++) {
          const cand = grid[r] && grid[r][c];
          if (cand && cand.lum > bestLum) { bestLum = cand.lum; lid = cand; }
        }
      }
      for (const cell of list) cell.eye.lid = lid;
      return { cells: list, cx, cy, rx, ry };
    });
  }

  function blinkAmount(t) {
    const period = 4.2;
    const n = Math.floor(t / period);
    const local = t - n * period - hash(n, 3) * 1.5;
    const one = (x) => (x > 0 && x < 0.22 ? Math.sin((x / 0.22) * Math.PI) : 0);
    return Math.max(one(local), hash(n, 9) > 0.7 ? one(local - 0.3) : 0);
  }

  // ---------- Render Loop ----------
  const bloom = document.createElement("canvas");
  const bctx = bloom.getContext("2d");

  function frame(now) {
    requestAnimationFrame(frame);
    const t = (now - startTime) / 1000;
    const recording = recorder && recorder.state === "recording";
    const outroStart = INTRO_SECONDS + HOLD_SECONDS;
    const inIntro = t < INTRO_SECONDS;
    const inOutro = (recording || playOutro) && t >= outroStart;
    const outroDone = playOutro && !recording && t >= VIDEO_SECONDS + 0.1;

    if (outroDone) {
      playOutro = false;
      startTime = now - INTRO_SECONDS * 1000;
      dirty = true;
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      if (t - ripples[i].t > 1.8) ripples.splice(i, 1);
    }

    const activeAnim = twinkle || inIntro || inOutro || playOutro || ripples.length > 0 || recording;
    if (!dirty && !activeAnim) return;
    dirty = false;

    const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
    const dark = theme === "dark";

    // Edge-matched studio radial backdrop so the portrait melts cleanly into its surroundings
    const tr = inverted ? 255 - borderTint[0] : borderTint[0];
    const tg = inverted ? 255 - borderTint[1] : borderTint[1];
    const tb = inverted ? 255 - borderTint[2] : borderTint[2];
    const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.1, W * 0.5, H * 0.45, Math.max(W, H) * 0.75);
    const edgeColor = dark
      ? `rgb(${(6 + tr * 0.08) | 0},${(7 + tg * 0.08) | 0},${(10 + tb * 0.08) | 0})`
      : `rgb(${(242 - (255 - tr) * 0.04) | 0},${(243 - (255 - tg) * 0.04) | 0},${(245 - (255 - tb) * 0.04) | 0})`;
    if (dark) {
      bgGrad.addColorStop(0, `rgb(${(12 + tr * 0.12) | 0},${(14 + tg * 0.12) | 0},${(18 + tb * 0.12) | 0})`);
      bgGrad.addColorStop(1, edgeColor);
    } else {
      bgGrad.addColorStop(0, "#ffffff");
      bgGrad.addColorStop(1, edgeColor);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
    if (!cells.length) return;

    // Subtle aligned photo underlayer (13% opacity) locked to (offsetX, offsetY, drawW, drawH)
    const uLayer = inverted ? underCanvasInv : underCanvas;
    if (uLayer) {
      const revealAlpha = inIntro ? easeOut(clamp(t / INTRO_SECONDS, 0, 1)) : (inOutro ? 1 - easeOut(clamp((t - outroStart) / OUTRO_SECONDS, 0, 1)) : 1);
      ctx.save();
      ctx.globalAlpha = revealAlpha * (dark ? 0.13 : 0.09);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(uLayer, offsetX, offsetY, drawW, drawH);
      ctx.restore();
    }

    const eyeMidX = offsetX + (eyes.length ? eyes.reduce((s, e) => s + e.cx, 0) / eyes.length : cols * 0.5) * cellW;
    const eyeMidY = offsetY + (eyes.length ? eyes[0].cy : rows * 0.4) * cellH;
    const targetX = twinkle && mouse.active ? clamp((mouse.x - eyeMidX) / 260, -1, 1) : 0;
    const targetY = twinkle && mouse.active ? clamp((mouse.y - eyeMidY) / 260, -1, 1) : 0;
    gaze.x += (targetX - gaze.x) * 0.12;
    gaze.y += (targetY - gaze.y) * 0.12;
    const blink = twinkle ? blinkAmount(t) : 0;

    ctx.font = `700 ${fontPx}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    let lastStyle = "";
    const twinkles = [];
    const mode = currentStyle().id;

    for (const cell of cells) {
      if (cell.ch === " ") continue;

      const pin = easeOut(clamp((t - cell.inDelay) / 0.42, 0, 1));
      if (pin <= 0) continue;

      const pout = inOutro ? easeOut(clamp((t - (outroStart + cell.outDelay)) / 0.42, 0, 1)) : 0;
      const alpha = pin * (1 - pout);
      if (alpha <= 0.01) continue;

      let ch = cell.ch;
      let color = cell.color;
      let x = offsetX + (cell.c + 0.5) * cellW;
      let y = offsetY + (cell.r + 0.5) * cellH;

      if (pin < 1) {
        const shift = (1 - pin) * 5;
        if (mode === "scanline") y -= shift;
        else if (mode === "cascade") x -= shift;
      }
      if (pout > 0) {
        const shift = pout * 5;
        if (mode === "scanline") y -= shift;
        else if (mode === "cascade") x += shift;
      }

      let sparkle = 0;
      if (twinkle && !(calib && !calib.done) && !inIntro && !inOutro) {
        if (cell.eye) {
          const dist2 = cell.eye.u * cell.eye.u + cell.eye.v * cell.eye.v;
          if (dist2 < 0.72) {
            const gx = Math.round(gaze.x);
            const gy = eyes.length && eyes[0].ry >= 3.5 ? Math.round(gaze.y) : 0;
            const src = grid[cell.r - gy]?.[cell.c - gx];
            if (src && src.eye) { ch = src.ch; color = src.color; }
          }
          const lidLine = -1 + 2.2 * blink;
          if (cell.eye.v < lidLine - 0.35 && cell.eye.lid) { ch = cell.eye.lid.ch; color = cell.eye.lid.color; }
          else if (cell.eye.v < lidLine + 0.35 && blink > 0.05 && cell.eye.lid) { ch = "-"; color = cell.eye.lid.color; }
        }
        if (hash(cell.c, cell.r, Math.floor(t * 5)) > 0.994) {
          sparkle = 0.5;
        }
      }

      for (const rp of ripples) {
        const radius = (t - rp.t) * 380;
        const rdx = x - rp.x, rdy = y - rp.y, rd = Math.hypot(rdx, rdy);
        const band = 1 - Math.abs(rd - radius) / 40;
        if (band > 0) {
          const k = band * band * (1 - (t - rp.t) / 1.8);
          x += (rdx / (rd || 1)) * k * 5;
          y += (rdy / (rd || 1)) * k * 5;
          sparkle = Math.max(sparkle, k * 0.45);
        }
      }

      const styleKey = color + "|" + alpha.toFixed(2);
      if (styleKey !== lastStyle) {
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        lastStyle = styleKey;
      }
      ctx.fillText(ch, x, y);
      if (sparkle > 0.04) twinkles.push(ch, x, y, sparkle * alpha);
    }

    if (twinkles.length) {
      ctx.fillStyle = dark ? "#ffffff" : "#000000";
      for (let i = 0; i < twinkles.length; i += 4) {
        ctx.globalAlpha = Math.min(1, twinkles[i + 3]);
        ctx.fillText(twinkles[i], twinkles[i + 1], twinkles[i + 2]);
      }
    }
    ctx.globalAlpha = 1;

    // Feather outer 14px border of the portrait rectangle into the studio backdrop
    if (drawW > 40 && drawH > 40) {
      const fSize = 14;
      const edgeZero = dark ? "rgba(6,7,10,0)" : "rgba(242,243,245,0)";
      const gTop = ctx.createLinearGradient(0, offsetY, 0, offsetY + fSize);
      gTop.addColorStop(0, edgeColor); gTop.addColorStop(1, edgeZero);
      ctx.fillStyle = gTop; ctx.fillRect(offsetX - 1, offsetY - 1, drawW + 2, fSize + 1);

      const gBot = ctx.createLinearGradient(0, offsetY + drawH - fSize, 0, offsetY + drawH);
      gBot.addColorStop(0, edgeZero); gBot.addColorStop(1, edgeColor);
      ctx.fillStyle = gBot; ctx.fillRect(offsetX - 1, offsetY + drawH - fSize, drawW + 2, fSize + 1);

      const gLeft = ctx.createLinearGradient(offsetX, 0, offsetX + fSize, 0);
      gLeft.addColorStop(0, edgeColor); gLeft.addColorStop(1, edgeZero);
      ctx.fillStyle = gLeft; ctx.fillRect(offsetX - 1, offsetY - 1, fSize + 1, drawH + 2);

      const gRight = ctx.createLinearGradient(offsetX + drawW - fSize, 0, offsetX + drawW, 0);
      gRight.addColorStop(0, edgeZero); gRight.addColorStop(1, edgeColor);
      ctx.fillStyle = gRight; ctx.fillRect(offsetX + drawW - fSize, offsetY - 1, fSize + 1, drawH + 2);
    }

    if (dark && glowEnabled) {
      const bw = Math.max(4, Math.ceil(W / 4)), bh = Math.max(4, Math.ceil(H / 4));
      if (bloom.width !== bw || bloom.height !== bh) { bloom.width = bw; bloom.height = bh; }
      bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = 0.13;
      ctx.drawImage(bloom, -1, -1, W + 2, H + 2);
      ctx.restore();
    }

    if (debug || (calib && !calib.done)) {
      ctx.globalAlpha = debug ? 0.35 : 0.28;
      ctx.drawImage(image, offsetX, offsetY, drawW, drawH);
      ctx.globalAlpha = 1;
      if (debug) {
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 1;
        for (const e of eyes) {
          ctx.beginPath();
          ctx.ellipse(offsetX + e.cx * cellW, offsetY + e.cy * cellH, e.rx * cellW, e.ry * cellH, 0, 0, 6.29);
          ctx.stroke();
        }
      }
    }
  }

  // ---------- Photo Loading & Eye Calibration ----------
  function onPortraitReady(msg) {
    welcome.hidden = true;
    welcome.style.display = "none";
    topBar.hidden = false;
    topBar.style.display = "flex";
    controls.hidden = false;
    controls.style.display = "flex";
    if (msg) showToast(msg, 3500);
  }

  function normalizeImage(img) {
    const MAX_DIM = 1280;
    const longest = Math.max(img.width, img.height);
    const scale = longest > MAX_DIM ? MAX_DIM / longest : 1;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  function load(src, newSettings, revokeObjUrl = false, fallbackFile = null, msg = null) {
    const token = ++activeLoadToken;
    const img = new Image();
    img.onload = () => {
      if (token !== activeLoadToken) return;
      try {
        if (!img.width || !img.height) throw new Error("Empty image dimensions");
        image = normalizeImage(img);
        if (newSettings) settings = newSettings;
        playOutro = false;
        advanceStyle();
        startTime = performance.now();
        onPortraitReady(msg || `Style: <b>${currentStyle().label}</b>`);
        build();
      } catch (err) {
        if (fallbackFile) {
          const reader = new FileReader();
          reader.onload = () => load(reader.result, newSettings, false, null, msg);
          reader.readAsDataURL(fallbackFile);
        } else {
          showToast("Could not render ASCII portrait: " + (err && err.message ? err.message : err), 6000);
        }
      } finally {
        if (revokeObjUrl) setTimeout(() => URL.revokeObjectURL(src), 3000);
      }
    };
    img.onerror = () => {
      if (revokeObjUrl) URL.revokeObjectURL(src);
      showToast("Could not decode this photo format. Try a JPG, PNG, or WebP photo.", 6000);
    };
    img.src = src;
  }

  async function decodeBitmap(file) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      return await createImageBitmap(file);
    }
  }

  async function loadFile(file) {
    if (!file) return;
    const looksLikeImage = (file.type && file.type.startsWith("image/")) ||
                           /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name || "") ||
                           !file.type;
    if (!looksLikeImage) {
      showToast("Please choose an image file (JPG, PNG, or WebP).", 4500);
      return;
    }
    showToast("Converting photo...", 0);
    calib = null;
    playOutro = false;
    const nextSettings = { eyes: [] };

    if (typeof createImageBitmap === "function") {
      try {
        const bmp = await decodeBitmap(file);
        if (bmp && bmp.width > 0 && bmp.height > 0) {
          image = normalizeImage(bmp);
          if (bmp.close) bmp.close();
          settings = nextSettings;
          advanceStyle();
          startTime = performance.now();
          onPortraitReady(`Style: <b>${currentStyle().label}</b>`);
          build();
          return;
        }
      } catch {
        // Fall through to URL.createObjectURL
      }
    }

    try {
      const objUrl = URL.createObjectURL(file);
      load(objUrl, nextSettings, true, file, `Style: <b>${currentStyle().label}</b>`);
    } catch (err) {
      const reader = new FileReader();
      reader.onload = () => load(reader.result, nextSettings, false, null, "");
      reader.onerror = () => showToast("Failed to read photo: " + (err && err.message ? err.message : ""), 5000);
      reader.readAsDataURL(file);
    }
  }

  const CALIB_STEPS = [
    "the centre of the eye on the <b>left</b>",
    "the centre of the eye on the <b>right</b>",
    "the <b>bottom of the chin</b>"
  ];
  function startCalib() {
    if (!image) return;
    calib = { pts: [] };
    playOutro = false;
    startTime = performance.now() - INTRO_SECONDS * 1000;
    dirty = true;
    showToast(`Step 1/3: tap ${CALIB_STEPS[0]}.`);
  }
  function calibClick(x, y) {
    calib.pts.push([clamp((x - offsetX) / drawW, 0, 1), clamp((y - offsetY) / drawH, 0, 1)]);
    const n = calib.pts.length;
    if (n < 3) { showToast(`Step ${n + 1}/3: tap ${CALIB_STEPS[n]}.`); return; }
    const [[lx, ly], [rx, ry]] = calib.pts;
    const dx = Math.max(0.04, Math.abs(rx - lx));
    const aspect = image.width / image.height;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const ew = r3(clamp(dx * 0.38, 0.025, 0.14));
    const eh = r3(clamp(dx * 0.38 * aspect * 0.42, 0.015, 0.1));
    settings = { eyes: [{ x: r3(lx), y: r3(ly), w: ew, h: eh }, { x: r3(rx), y: r3(ry), w: ew, h: eh }] };
    calib = null;
    twinkle = true;
    btnTwinkle.textContent = "Twinkle: On";
    btnTwinkle.classList.add("strong");
    buildEyes();
    dirty = true;
    showToast("Eyes calibrated &amp; Twinkle enabled.", 3000);
  }

  // ---------- Exports: PNG, JPG, PDF, Video, Share ----------
  function dataUrlToUint8(dataUrl) {
    const binStr = atob(dataUrl.split(",")[1]);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    return bytes;
  }

  function triggerDownload(url, filename, revokeAfter = false) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (revokeAfter) setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function shareFileIfPossible(blob, filename) {
    if (!navigator.share || typeof File === "undefined") return false;
    try {
      const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) return false;
      await navigator.share({ files: [file], title: "ASCII Studio Portrait" });
      return true;
    } catch {
      return false;
    }
  }

  function paintSnapshotFrame() {
    playOutro = false;
    dirty = true;
    startTime = Math.min(startTime, performance.now() - INTRO_SECONDS * 1000);
    frame(performance.now());
  }

  function exportImage(mime, ext) {
    if (!image) return;
    paintSnapshotFrame();

    const filename = `ascii-portrait.${ext}`;
    const dataUrl = canvas.toDataURL(mime, 0.95);
    lastExportDataUrl = dataUrl;
    lastExportMime = mime;
    lastExportName = filename;

    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) triggerDownload(URL.createObjectURL(blob), filename, true);
        else triggerDownload(dataUrl, filename);
      }, mime, 0.95);
    } else {
      triggerDownload(dataUrl, filename);
    }

    if (isMobile) {
      saveModalImg.src = dataUrl;
      btnModalDl.href = dataUrl;
      btnModalDl.download = filename;
      btnModalShare.hidden = !(navigator.share && typeof File !== "undefined");
      saveModal.hidden = false;
    } else {
      showToast(`Saved <b>${filename}</b>`, 2500);
    }
  }

  function downloadPDF() {
    if (!image) return;
    paintSnapshotFrame();

    const dataUrl = canvas.toDataURL("image/jpeg", 0.95);
    const jpgBytes = dataUrlToUint8(dataUrl);
    const w = canvas.width, h = canvas.height;
    const pw = +(w * 0.75).toFixed(2);
    const ph = +(h * 0.75).toFixed(2);
    const enc = new TextEncoder();
    const chunks = [];
    let pos = 0;
    const pushBytes = (u8) => { chunks.push(u8); pos += u8.length; };
    const pushStr = (s) => pushBytes(enc.encode(s));

    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    const offsets = [0];
    offsets.push(pos); pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    offsets.push(pos); pushStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
    offsets.push(pos); pushStr(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
    offsets.push(pos); pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`);
    pushBytes(jpgBytes);
    pushStr("\nendstream\nendobj\n");
    const content = `q\n${pw} 0 0 ${ph} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets.push(pos); pushStr(`5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);

    const xrefStart = pos;
    pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (let i = 1; i < offsets.length; i++) pushStr(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
    pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const blob = new Blob(chunks, { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, "ascii-portrait.pdf", true);

    if (isMobile) {
      showToast(
        `PDF ready:<div class="toast-actions">
          <button class="dock-btn strong" id="toast-share-pdf" type="button">Share / Save PDF</button>
          <a class="dock-btn" href="${url}" target="_blank" rel="noopener">Open PDF</a>
        </div>`,
        15000
      );
      const btn = document.getElementById("toast-share-pdf");
      if (btn) btn.addEventListener("click", () => shareFileIfPossible(blob, "ascii-portrait.pdf"));
    } else {
      showToast("Saved <b>ascii-portrait.pdf</b>", 2500);
    }
  }

  let recorder = null;
  let recStream = null;
  let recTimer = null;
  let recTicker = null;

  function stopVideoExport() {
    clearTimeout(recTimer);
    clearInterval(recTicker);
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  function toggleVideoExport() {
    if (!image) return;
    if (recorder && recorder.state === "recording") {
      stopVideoExport();
      return;
    }
    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) {
      showToast("Video recording is unsupported in this browser. Try Chrome, Safari, or Firefox.", 5500);
      return;
    }

    const candidates = [
      { mime: "video/mp4;codecs=avc1", ext: "mp4" },
      { mime: "video/mp4", ext: "mp4" },
      { mime: "video/webm;codecs=vp9", ext: "webm" },
      { mime: "video/webm;codecs=vp8", ext: "webm" },
      { mime: "video/webm", ext: "webm" }
    ];
    const chosen = candidates.find((c) => {
      try { return MediaRecorder.isTypeSupported(c.mime); } catch { return false; }
    }) || { mime: "", ext: "webm" };

    try {
      recStream = canvas.captureStream(30);
      recorder = chosen.mime
        ? new MediaRecorder(recStream, { mimeType: chosen.mime, videoBitsPerSecond: 6000000 })
        : new MediaRecorder(recStream);
    } catch (err) {
      showToast("Video recorder failed: " + err.message, 5000);
      return;
    }

    const chunks = [];
    const ext = chosen.ext;
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
    recorder.onstop = () => {
      clearTimeout(recTimer);
      clearInterval(recTicker);
      if (recStream) recStream.getTracks().forEach((t) => t.stop());
      recStream = null;
      btnVideo.classList.remove("recording");
      btnVideo.textContent = "Video";
      const currentRec = recorder;
      recorder = null;
      playOutro = false;
      startTime = performance.now() - INTRO_SECONDS * 1000;
      dirty = true;

      const blob = new Blob(chunks, { type: (currentRec && currentRec.mimeType) || `video/${ext}` });
      if (!blob.size) {
        showToast("Video recording returned empty data. Try PNG, JPG, or PDF.", 5500);
        return;
      }
      const url = URL.createObjectURL(blob);
      const filename = `ascii-portrait.${ext}`;
      triggerDownload(url, filename, true);
      showToast(
        `Video ready (<b>${filename}</b>):<div class="toast-actions">
          <button class="dock-btn strong" id="toast-share-vid" type="button">Share / Save</button>
          <a class="dock-btn" href="${url}" download="${filename}">Download</a>
        </div>`,
        15000
      );
      const btn = document.getElementById("toast-share-vid");
      if (btn) btn.addEventListener("click", () => shareFileIfPossible(blob, filename));
    };

    playOutro = true;
    startTime = performance.now();
    dirty = true;
    recorder.start(200);
    const startedAt = performance.now();
    btnVideo.classList.add("recording");
    const updateLabel = () => {
      const left = Math.max(0, VIDEO_SECONDS - (performance.now() - startedAt) / 1000);
      btnVideo.innerHTML = `<span class="rec-dot"></span> Stop (${left.toFixed(1)}s)`;
    };
    updateLabel();
    recTicker = setInterval(updateLabel, 150);
    recTimer = setTimeout(stopVideoExport, VIDEO_SECONDS * 1000);
    showToast(`Recording ${currentStyle().label} intro &amp; outro...`, 2500);
  }

  async function shareCurrentPortrait() {
    if (!image) return;
    paintSnapshotFrame();
    const dataUrl = canvas.toDataURL("image/png");
    const blob = new Blob([dataUrlToUint8(dataUrl)], { type: "image/png" });
    const shared = await shareFileIfPossible(blob, "ascii-portrait.png");
    if (!shared) {
      if (navigator.clipboard && window.location && window.location.href && window.location.protocol !== "file:") {
        navigator.clipboard.writeText(window.location.href).catch(() => {});
        showToast("Link copied! Click <b>PNG</b>, <b>JPG</b>, <b>PDF</b>, or <b>Video</b> to save the portrait.", 3500);
      } else {
        exportImage("image/png", "png");
      }
    }
  }

  // ---------- Event Listeners ----------
  btnModalShare.addEventListener("click", async () => {
    if (!lastExportDataUrl) return;
    const blob = new Blob([dataUrlToUint8(lastExportDataUrl)], { type: lastExportMime });
    await shareFileIfPossible(blob, lastExportName);
  });
  btnModalClose.addEventListener("click", () => { saveModal.hidden = true; });
  saveModal.addEventListener("click", (e) => { if (e.target === saveModal) saveModal.hidden = true; });

  btnHide.addEventListener("click", () => {
    menuVisible = !menuVisible;
    controls.hidden = !menuVisible;
    controls.style.display = menuVisible ? "flex" : "none";
    btnHide.textContent = menuVisible ? "Hide" : "Controls";
    build();
  });

  btnStyle.addEventListener("click", () => {
    if (!image) return;
    advanceStyle();
    playOutro = true;
    startTime = performance.now();
    dirty = true;
  });

  btnReplay.addEventListener("click", () => {
    if (!image) return;
    playOutro = true;
    startTime = performance.now();
    dirty = true;
  });

  btnTwinkle.addEventListener("click", () => {
    twinkle = !twinkle;
    btnTwinkle.textContent = twinkle ? "Twinkle: On" : "Twinkle: Off";
    btnTwinkle.classList.toggle("strong", twinkle);
    dirty = true;
  });

  btnGlow.addEventListener("click", () => {
    glowEnabled = !glowEnabled;
    btnGlow.textContent = glowEnabled ? "Glow: On" : "Glow: Off";
    btnGlow.classList.toggle("strong", glowEnabled);
    dirty = true;
  });

  btnInvert.addEventListener("click", () => {
    inverted = !inverted;
    applyTheme();
  });

  brightSlider.addEventListener("input", () => {
    brightness = parseFloat(brightSlider.value) || 1.08;
    applyTheme();
  });
  contrastSlider.addEventListener("input", () => {
    contrast = parseFloat(contrastSlider.value) || 1.06;
    applyTheme();
  });
  colorSlider.addEventListener("input", () => {
    const val = parseFloat(colorSlider.value);
    vibrance = Number.isNaN(val) ? 1.05 : val;
    applyTheme();
  });

  btnUpload.addEventListener("click", () => { picker.value = ""; });
  btnCalib.addEventListener("click", startCalib);
  btnTheme.addEventListener("click", () => {
    theme = theme === "dark" ? "paper" : "dark";
    saveTheme(theme);
    applyTheme();
  });
  btnPng.addEventListener("click", () => exportImage("image/png", "png"));
  btnJpg.addEventListener("click", () => exportImage("image/jpeg", "jpg"));
  btnPdf.addEventListener("click", downloadPDF);
  btnVideo.addEventListener("click", toggleVideoExport);
  btnShare.addEventListener("click", shareCurrentPortrait);

  let lastHandledFile = null;
  const handlePickedFile = () => {
    const f = picker.files && picker.files[0];
    if (!f || f === lastHandledFile) return;
    lastHandledFile = f;
    picker.value = "";
    setTimeout(() => { lastHandledFile = null; }, 500);
    loadFile(f);
  };
  picker.addEventListener("change", handlePickedFile);
  picker.addEventListener("input", handlePickedFile);

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth++;
    document.body.classList.add("dragging");
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove("dragging");
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove("dragging");
    if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
  });

  window.addEventListener("pointermove", (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  });
  document.addEventListener("pointerleave", () => { mouse.active = false; });
  window.addEventListener("blur", () => { mouse.active = false; });
  window.addEventListener("pointerdown", (e) => {
    if (e.target.closest && e.target.closest("#welcome, #top-bar, #controls, #toast, #save-modal")) return;
    if (calib) { calibClick(e.clientX, e.clientY); return; }
    ripples.push({ x: e.clientX, y: e.clientY, t: (performance.now() - startTime) / 1000 });
    dirty = true;
  });
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === "t") btnTheme.click();
    if (k === "i") btnInvert.click();
    if (k === "r") btnReplay.click();
    if (k === "d") { debug = !debug; dirty = true; }
    if (k === "c") startCalib();
    if (k === "h" && image) btnHide.click();
    if (k === "escape" && calib) { calib = null; dirty = true; showToast(""); }
  });

  let resizeTimer;
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 150); });

  build();
  applyTheme();
  requestAnimationFrame(frame);
})();
