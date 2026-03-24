# ✂️ ImageMultiCutter

A browser-based tool for extracting multiple subimages from a single large image. Upload an image, draw selection rectangles, preview crops in real-time, and download them individually or as a ZIP.

**[Live Demo →](https://kostard.github.io/ImageMultiCutter/)**

![Screenshot](https://img.shields.io/badge/status-live-brightgreen)

## Features

- **Draw & crop** — Draw rectangles on any uploaded image to define subimage regions
- **Live preview** — Instantly see the cropped result with independent zoom/pan controls
- **Multiple selections** — Add as many subimages as you need; existing crops are highlighted on the canvas
- **Zoom & pan** — Scroll to zoom, Alt/Cmd+drag or middle-click to pan the main canvas
- **Download options** — Download individual crops as PNG or all at once as a ZIP archive
- **Recent images** — Last 5 images are saved in localStorage for quick re-access
- **Responsive** — Works on desktop and adapts to smaller screens

## Getting Started

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Build for production
npm run build
```

## Usage

1. **Upload** — Drag & drop an image or click to browse
2. **Navigate** — Scroll to zoom, Alt+drag to pan around large images
3. **Select** — Click and drag to draw a selection rectangle
4. **Preview** — The sidebar shows a live preview of the selected region with its own zoom/pan
5. **Add** — Click "+ Add Subimage" to save the crop
6. **Repeat** — Draw more selections; existing crops appear as green overlays
7. **Download** — Download individual crops or use "Download All" for a ZIP

## Tech Stack

- [Vite](https://vitejs.dev/) — Build tool
- [TypeScript](https://www.typescriptlang.org/) — Type safety
- [JSZip](https://stuk.github.io/jszip/) — ZIP generation
- Canvas API — Image rendering and cropping

## Deployment

Automatically deployed to GitHub Pages on push to `main` via GitHub Actions. To set up:

1. Go to repo **Settings → Pages**
2. Set source to **GitHub Actions**
3. Push to `main` — the workflow handles the rest

## License

MIT
