import { Rect } from './editor';

export function cropToCanvas(img: HTMLImageElement, rect: Rect): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = rect.w;
  c.height = rect.h;
  c.getContext('2d')!.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  return c;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b!), 'image/png');
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadAllAsZip(items: { blob: Blob; name: string }[]) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.name, item.blob);
  }
  const content = await zip.generateAsync({ type: 'blob' });
  downloadBlob(content, 'subimages.zip');
}
