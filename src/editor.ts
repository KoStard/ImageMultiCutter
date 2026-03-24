export interface Rect {
  x: number; y: number; w: number; h: number;
}

export interface Viewport {
  offsetX: number;
  offsetY: number;
  zoom: number;
}

// w/h ratio: null = free, e.g. 1.414 for A4 landscape, 0.707 for A4 portrait
export class CanvasEditor {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private img: HTMLImageElement | null = null;
  private viewport: Viewport = { offsetX: 0, offsetY: 0, zoom: 1 };
  private selection: Rect | null = null;
  private dragging = false;
  private dragStart = { x: 0, y: 0 };
  private panning = false;
  private panStart = { x: 0, y: 0 };
  private moving = false;
  private moveOffset = { x: 0, y: 0 };
  private resizing = false;
  private resizeHandle: string | null = null;
  private resizeAnchor = { x: 0, y: 0 };
  private lastEscTime = 0;
  private existingRects: Rect[] = [];
  private aspectRatio: number | null = null; // w/h ratio, null = free

  onSelectionChange?: (rect: Rect | null) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.setupEvents();
    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());
  }

  private resizeCanvas() {
    const parent = this.canvas.parentElement!;
    this.canvas.width = parent.clientWidth;
    this.canvas.height = parent.clientHeight;
    this.draw();
  }

  setImage(img: HTMLImageElement) {
    this.img = img;
    this.existingRects = [];
    this.selection = null;
    this.resizeCanvas();
    this.fitToView();
  }

  fitToView() {
    if (!this.img) return;
    const scaleX = this.canvas.width / this.img.width;
    const scaleY = this.canvas.height / this.img.height;
    this.viewport.zoom = Math.min(scaleX, scaleY) * 0.95;
    this.viewport.offsetX = (this.canvas.width - this.img.width * this.viewport.zoom) / 2;
    this.viewport.offsetY = (this.canvas.height - this.img.height * this.viewport.zoom) / 2;
    this.draw();
  }

  zoomBy(factor: number) {
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    const oldZoom = this.viewport.zoom;
    this.viewport.zoom = Math.max(0.05, Math.min(20, oldZoom * factor));
    const ratio = this.viewport.zoom / oldZoom;
    this.viewport.offsetX = cx - (cx - this.viewport.offsetX) * ratio;
    this.viewport.offsetY = cy - (cy - this.viewport.offsetY) * ratio;
    this.draw();
  }

  addExistingRect(r: Rect) {
    this.existingRects.push(r);
    this.draw();
  }

  removeExistingRect(index: number) {
    this.existingRects.splice(index, 1);
    this.draw();
  }

  getSelection(): Rect | null { return this.selection; }

  clearSelection() {
    this.selection = null;
    this.draw();
    this.onSelectionChange?.(null);
  }

  setAspectRatio(ratio: number | null) {
    this.aspectRatio = ratio;
    if (ratio && this.selection && this.img) {
      const s = this.selection;
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      let w = s.w, h = s.h;
      if (w / h > ratio) w = h * ratio; else h = w / ratio;
      s.x = Math.max(0, Math.min(this.img.width - w, Math.round(cx - w / 2)));
      s.y = Math.max(0, Math.min(this.img.height - h, Math.round(cy - h / 2)));
      s.w = Math.round(w);
      s.h = Math.round(h);
      this.onSelectionChange?.(s);
      this.draw();
    }
  }

  // Convert screen coords to image coords
  private screenToImage(sx: number, sy: number) {
    return {
      x: (sx - this.viewport.offsetX) / this.viewport.zoom,
      y: (sy - this.viewport.offsetY) / this.viewport.zoom,
    };
  }

  private imageToScreen(ix: number, iy: number) {
    return {
      x: ix * this.viewport.zoom + this.viewport.offsetX,
      y: iy * this.viewport.zoom + this.viewport.offsetY,
    };
  }

  private hitTestSelection(sx: number, sy: number): 'move' | string | null {
    if (!this.selection) return null;
    const s = this.selection;
    const p = this.screenToImage(sx, sy);
    const grab = 8 / this.viewport.zoom; // handle size in image pixels

    const nearL = Math.abs(p.x - s.x) < grab;
    const nearR = Math.abs(p.x - (s.x + s.w)) < grab;
    const nearT = Math.abs(p.y - s.y) < grab;
    const nearB = Math.abs(p.y - (s.y + s.h)) < grab;
    const inX = p.x >= s.x - grab && p.x <= s.x + s.w + grab;
    const inY = p.y >= s.y - grab && p.y <= s.y + s.h + grab;

    if (nearT && nearL) return 'nw';
    if (nearT && nearR) return 'ne';
    if (nearB && nearL) return 'sw';
    if (nearB && nearR) return 'se';
    if (nearT && inX) return 'n';
    if (nearB && inX) return 's';
    if (nearL && inY) return 'w';
    if (nearR && inY) return 'e';

    if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return 'move';
    return null;
  }

  private static handleCursors: Record<string, string> = {
    nw: 'nwse-resize', se: 'nwse-resize',
    ne: 'nesw-resize', sw: 'nesw-resize',
    n: 'ns-resize', s: 'ns-resize',
    w: 'ew-resize', e: 'ew-resize',
    move: 'move',
  };

  private updateCursor(sx: number, sy: number) {
    if (this.panning) { this.canvas.style.cursor = 'grabbing'; return; }
    if (this.moving) { this.canvas.style.cursor = 'grabbing'; return; }
    if (this.resizing) { this.canvas.style.cursor = CanvasEditor.handleCursors[this.resizeHandle!]; return; }
    const hit = this.hitTestSelection(sx, sy);
    this.canvas.style.cursor = hit ? CanvasEditor.handleCursors[hit] : 'crosshair';
  }

  private setupEvents() {
    const c = this.canvas;

    // Double-escape to cancel selection
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') { this.lastEscTime = 0; return; }
      const now = Date.now();
      if (now - this.lastEscTime < 500) {
        this.clearSelection();
        this.lastEscTime = 0;
      } else {
        this.lastEscTime = now;
      }
    });

    c.addEventListener('mousedown', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (e.button === 1 || e.altKey || e.metaKey) {
        this.panning = true;
        this.panStart = { x: x - this.viewport.offsetX, y: y - this.viewport.offsetY };
        c.style.cursor = 'grabbing';
        return;
      }

      const hit = this.hitTestSelection(x, y);

      if (hit && hit !== 'move') {
        // Start resizing
        this.resizing = true;
        this.resizeHandle = hit;
        const s = this.selection!;
        // Anchor is the opposite corner/edge
        this.resizeAnchor = {
          x: hit.includes('e') ? s.x : s.x + s.w,
          y: hit.includes('s') ? s.y : s.y + s.h,
        };
        return;
      }

      if (hit === 'move') {
        this.moving = true;
        const p = this.screenToImage(x, y);
        this.moveOffset = { x: p.x - this.selection!.x, y: p.y - this.selection!.y };
        c.style.cursor = 'grabbing';
        return;
      }

      this.dragging = true;
      this.dragStart = { x, y };
      this.selection = null;
    });

    c.addEventListener('mousemove', (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (this.panning) {
        this.viewport.offsetX = x - this.panStart.x;
        this.viewport.offsetY = y - this.panStart.y;
        this.draw();
        return;
      }

      if (this.resizing && this.selection && this.img) {
        const p = this.screenToImage(x, y);
        const a = this.resizeAnchor;
        const h = this.resizeHandle!;
        const s = this.selection;

        let x1: number, y1: number, x2: number, y2: number;

        if (!this.aspectRatio) {
          // Free mode: side handles move one axis only
          if (h === 'n' || h === 's') {
            x1 = s.x; x2 = s.x + s.w;
            y1 = Math.min(a.y, p.y); y2 = Math.max(a.y, p.y);
          } else if (h === 'w' || h === 'e') {
            y1 = s.y; y2 = s.y + s.h;
            x1 = Math.min(a.x, p.x); x2 = Math.max(a.x, p.x);
          } else {
            x1 = Math.min(a.x, p.x); y1 = Math.min(a.y, p.y);
            x2 = Math.max(a.x, p.x); y2 = Math.max(a.y, p.y);
          }
        } else {
          // Constrained mode: all handles enforce ratio from anchor
          // Determine primary axis from handle type
          if (h === 'n' || h === 's') {
            const ch = Math.abs(p.y - a.y);
            const cw = ch * this.aspectRatio;
            x1 = a.x - cw / 2; x2 = a.x + cw / 2;
            // Keep centered on original x midpoint
            const mid = s.x + s.w / 2;
            x1 = mid - cw / 2; x2 = mid + cw / 2;
            y1 = Math.min(a.y, p.y); y2 = Math.max(a.y, p.y);
          } else if (h === 'w' || h === 'e') {
            const cw = Math.abs(p.x - a.x);
            const ch = cw / this.aspectRatio;
            x1 = Math.min(a.x, p.x); x2 = Math.max(a.x, p.x);
            const mid = s.y + s.h / 2;
            y1 = mid - ch / 2; y2 = mid + ch / 2;
          } else {
            // Corner
            x1 = Math.min(a.x, p.x); y1 = Math.min(a.y, p.y);
            x2 = Math.max(a.x, p.x); y2 = Math.max(a.y, p.y);
            const cw = x2 - x1, ch = y2 - y1;
            if (cw > 0 && ch > 0) {
              if (cw / ch > this.aspectRatio) {
                const nw = ch * this.aspectRatio;
                if (p.x < a.x) x1 = x2 - nw; else x2 = x1 + nw;
              } else {
                const nh = cw / this.aspectRatio;
                if (p.y < a.y) y1 = y2 - nh; else y2 = y1 + nh;
              }
            }
          }
        }

        // Clamp to image bounds, then re-enforce ratio if needed
        x1 = Math.max(0, x1); y1 = Math.max(0, y1);
        x2 = Math.min(this.img.width, x2); y2 = Math.min(this.img.height, y2);
        if (this.aspectRatio) {
          let cw = x2 - x1, ch = y2 - y1;
          if (cw > 0 && ch > 0) {
            if (cw / ch > this.aspectRatio) cw = ch * this.aspectRatio;
            else ch = cw / this.aspectRatio;
            // Shrink toward anchor side
            if (h.includes('w') || (h === 'n' || h === 's')) { x2 = x1 + cw; } else { x1 = x2 - cw; }
            // For side handles that computed from anchor
            if (h === 'n') y1 = y2 - ch; else y2 = y1 + ch;
            if (h === 'w') x1 = x2 - cw; else if (h === 'e') x2 = x1 + cw;
          }
        }
        x1 = Math.round(x1); y1 = Math.round(y1);
        x2 = Math.round(x2); y2 = Math.round(y2);

        this.selection = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        if (this.selection.w > 0 && this.selection.h > 0) {
          this.onSelectionChange?.(this.selection);
        }
        this.draw();
        return;
      }

      if (this.moving && this.selection && this.img) {
        const p = this.screenToImage(x, y);
        this.selection.x = Math.max(0, Math.min(this.img.width - this.selection.w, Math.round(p.x - this.moveOffset.x)));
        this.selection.y = Math.max(0, Math.min(this.img.height - this.selection.h, Math.round(p.y - this.moveOffset.y)));
        this.onSelectionChange?.(this.selection);
        this.draw();
        return;
      }

      if (this.dragging) {
        const sx = Math.min(this.dragStart.x, x);
        const sy = Math.min(this.dragStart.y, y);
        let sw = Math.abs(x - this.dragStart.x);
        let sh = Math.abs(y - this.dragStart.y);

        // Enforce aspect ratio constraint
        if (this.aspectRatio && sh > 0) {
          const targetW = sh * this.aspectRatio;
          if (targetW <= sw) {
            sw = targetW; // constrain width
          } else {
            sh = sw / this.aspectRatio; // constrain height
          }
        }

        const topLeft = this.screenToImage(sx, sy);
        const bottomRight = this.screenToImage(sx + sw, sy + sh);

        if (this.img) {
          let ix = Math.max(0, topLeft.x);
          let iy = Math.max(0, topLeft.y);
          let iw = Math.min(bottomRight.x, this.img.width) - ix;
          let ih = Math.min(bottomRight.y, this.img.height) - iy;
          if (this.aspectRatio && iw > 0 && ih > 0) {
            if (iw / ih > this.aspectRatio) iw = ih * this.aspectRatio;
            else ih = iw / this.aspectRatio;
          }
          this.selection = {
            x: Math.round(ix), y: Math.round(iy),
            w: Math.round(iw), h: Math.round(ih),
          };
          if (this.selection.w > 0 && this.selection.h > 0) {
            this.onSelectionChange?.(this.selection);
          }
        }
        this.draw();
      }

      if (!this.dragging && !this.moving) {
        this.updateCursor(x, y);
      }
    });

    const endDrag = (e: MouseEvent) => {
      this.dragging = false;
      this.panning = false;
      this.moving = false;
      this.resizing = false;
      this.resizeHandle = null;
      const rect = c.getBoundingClientRect();
      this.updateCursor(e.clientX - rect.left, e.clientY - rect.top);
    };
    c.addEventListener('mouseup', endDrag);
    c.addEventListener('mouseleave', endDrag);

    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const rect = c.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const oldZoom = this.viewport.zoom;
      this.viewport.zoom = Math.max(0.05, Math.min(20, oldZoom * factor));
      const ratio = this.viewport.zoom / oldZoom;
      this.viewport.offsetX = mx - (mx - this.viewport.offsetX) * ratio;
      this.viewport.offsetY = my - (my - this.viewport.offsetY) * ratio;
      this.draw();
    }, { passive: false });
  }

  private draw() {
    const { ctx, canvas, img, viewport } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Checkerboard background
    ctx.fillStyle = '#1a1d27';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (!img) return;

    ctx.save();
    ctx.translate(viewport.offsetX, viewport.offsetY);
    ctx.scale(viewport.zoom, viewport.zoom);

    // Draw image
    ctx.drawImage(img, 0, 0);

    // Draw existing subimage rects
    ctx.lineWidth = 2 / viewport.zoom;
    for (const r of this.existingRects) {
      ctx.strokeStyle = 'rgba(81, 207, 102, 0.7)';
      ctx.fillStyle = 'rgba(81, 207, 102, 0.08)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }

    // Draw current selection
    if (this.selection && this.selection.w > 0 && this.selection.h > 0) {
      const s = this.selection;
      ctx.strokeStyle = 'rgba(108, 140, 255, 0.9)';
      ctx.fillStyle = 'rgba(108, 140, 255, 0.12)';
      ctx.lineWidth = 2 / viewport.zoom;
      ctx.setLineDash([6 / viewport.zoom, 4 / viewport.zoom]);
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeRect(s.x, s.y, s.w, s.h);
      ctx.setLineDash([]);

      // Resize handles
      const hs = 6 / viewport.zoom;
      ctx.fillStyle = '#6c8cff';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1 / viewport.zoom;
      const handles = [
        [s.x, s.y], [s.x + s.w, s.y],
        [s.x, s.y + s.h], [s.x + s.w, s.y + s.h],
        [s.x + s.w / 2, s.y], [s.x + s.w / 2, s.y + s.h],
        [s.x, s.y + s.h / 2], [s.x + s.w, s.y + s.h / 2],
      ];
      for (const [hx, hy] of handles) {
        ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
        ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
      }
    }

    ctx.restore();
  }
}
