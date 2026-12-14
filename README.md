# ascii

**ASCII Studio** — convert any photo (portraits, Snapchat/filter photos, and text images) into crisp, studio-grade ASCII art directly in your browser and export as **PNG**, **JPG**, **PDF**, or **Video** with Intro & Outro animations.

Created by **Ayaan Majeed Pasha** (GitHub: [@ayaanamp](https://github.com/ayaanamp)).

Runs 100% locally in plain HTML, CSS, and JavaScript—no external dependencies, no build step, and no photo ever leaves your device.

---

## Features

- **100% Client-Side & Private:** Everything runs locally in your browser via HTML5 `<canvas>`.
- **Pixel-Locked Character Alignment:** Measures the browser's true monospace glyph width, caps font size per cell, respects EXIF image orientation, and aligns characters directly with the photo's background, face, eyes, and text—with soft edge feathering and an edge-matched studio backdrop.
- **Live Grading Before Export:** Tune **Bright**, **Contrast**, **Color** (set `0` for monochrome), **Glow**, **Invert** (for dark-on-light text images), and **Twinkle**.
- **5 Intro & Outro Styles:** Automatically cycles style on each new upload (**Iris**, **Scanline**, **Develop**, **Cascade**, **Curtain**) and includes both Intro and Outro in recorded videos.
- **Eye Blinking & Gaze Tracking:** Optional 3-tap eye & chin calibration (`Eyes` / `C`).
- **One-Click Exports:** Save as **PNG**, **JPG**, **PDF**, **Video** (6s `.mp4` or `.webm`), or **Share** directly on mobile.

---

## How to Run Locally

1. Clone or download this folder:
   ```bash
   git clone https://github.com/ayaanamp/ascii.git
   cd ascii
   ```
2. Open **`index.html`** directly in Chrome, Safari, Firefox, or Edge.
   - Or run a local HTTP server:
     ```bash
     python -m http.server 8080
     ```
     Then visit `http://localhost:8080`.

---

## Step-by-Step Usage

1. **Upload a photo:** Click **Select Photo** or drag and drop any `JPG`, `PNG`, or `WebP` image.
2. **Adjust look:** Tune **Bright**, **Contrast**, **Color**, **Glow**, **Invert** (`I`, great for dark-text-on-white screenshots), **Twinkle**, or **Dark / Light** (`T`).
3. **Preview animations:** Click **Style** to switch Intro/Outro style or **Replay** (`R`) to watch the Intro → Hold → Outro sequence.
4. **Calibrate eyes *(optional)*:** Click **Eyes** (`C`) and tap the left eye, right eye, and chin on the faint photo guide.
5. **Export:** Click **PNG**, **JPG**, **PDF**, **Video**, or **Share**. Press `H` (or **Hide**) to view full-bleed ASCII art.

### Shortcuts

| Key | Action |
|---|---|
| `C` | Calibrate eyes & chin |
| `T` | Toggle Dark / Light theme |
| `I` | Invert luminance (helpful for text screenshots) |
| `R` | Replay Intro & Outro |
| `H` | Hide / show controls |
| `D` | Toggle debug overlay |
| `Esc` | Cancel calibration |

---

## How to Customize

1. **ASCII ramp, resolution, or video timing (`app.js`):** Edit `RAMP`, `CHAR_SIZE`, `INTRO_SECONDS`, `HOLD_SECONDS`, and `OUTRO_SECONDS` at the top of `app.js`.
2. **Colors & dock styles (`styles.css`):** Edit CSS variables under `:root` and `body[data-theme="paper"]`.
3. **Default slider values (`index.html`):** Edit `value` on `#bright-slider`, `#contrast-slider`, or `#color-slider`.

---

## Deploy Anywhere

This project has zero build steps—push to GitHub (`main` branch) and connect directly to:

- **GitHub Pages:** **Settings → Pages → Build and deployment → Source: GitHub Actions** (`.github/workflows/deploy-pages.yml` is included).
- **Netlify / Vercel / Cloudflare Pages:** Connect the repo with an empty build command and publish/output directory `.`.

---

## Author & Files

Created completely by **Ayaan Majeed Pasha** ([@ayaanamp](https://github.com/ayaanamp)).

- `index.html` — Studio page layout and controls
- `styles.css` — Responsive dark/light themes and floating dock
- `app.js` — 2×2 supersampled ASCII converter, dynamic font alignment, 5 Intro/Outro styles, eye calibration, and PNG/JPG/PDF/Video exporters
- `favicon.svg` & `manifest.webmanifest` — App icon and PWA manifest
- `.github/workflows/deploy-pages.yml`, `.nojekyll`, `.gitignore`, `LICENSE` — GitHub & deployment configuration
