import { Rect } from './editor';

export class PreviewViewer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;
  private img: HTMLImageElement | null = null;
  private rect: Rect | null = null;
  private zoom = 1;
  private offsetX = 0;
  private offsetY = 0;
  private panning = false;
  private panStart = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, container: HTMLElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.container = container;
    this.setupEvents();
  }

  setSource(img: HTMLImageElement, rect: Rect) {
    this.img = img;
    this.rect = rect;
    this.fitToView();
  }

  fitToView() {
    if (!this.rect) return;
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.zoom = Math.min(cw / this.rect.w, ch / this.rect.h) * 0.95;
    this.offsetX = (cw - this.rect.w * this.zoom) / 2;
    this.offsetY = (ch - this.rect.h * this.zoom) / 2;
    this.draw();
  }

  zoomBy(factor: number) {
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    const old = this.zoom;
    this.zoom = Math.max(0.1, Math.min(30, old * factor));
    const ratio = this.zoom / old;
    this.offsetX = cx - (cx - this.offsetX) * ratio;
    this.offsetY = cy - (cy - this.offsetY) * ratio;
    this.draw();
  }

  private setupEvents() {
    this.container.addEventListener('mousedown', (e) => {
      this.panning = true;
      this.panStart = { x: e.clientX - this.offsetX, y: e.clientY - this.offsetY };
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.panning) return;
      this.offsetX = e.clientX - this.panStart.x;
      this.offsetY = e.clientY - this.panStart.y;
      this.draw();
    });
    window.addEventListener('mouseup', () => { this.panning = false; });
    this.container.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    }, { passive: false });
  }

  private draw() {
    const { ctx, canvas, img, rect } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!img || !rect) return;
    ctx.save();
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.zoom, this.zoom);
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    ctx.restore();
  }
}
