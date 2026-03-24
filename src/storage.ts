const STORAGE_KEY = 'imc_recent_images';
const CROPS_KEY = 'imc_subimage_rects';
const MAX_RECENT = 5;
const THUMB_SIZE = 160;

interface StoredRect { x: number; y: number; w: number; h: number; }

interface StoredImage {
  name: string;
  dataUrl: string; // thumbnail
  fullDataUrl: string;
  timestamp: number;
}

function getStored(): StoredImage[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch { return []; }
}

export function saveRecent(name: string, img: HTMLImageElement): void {
  const c = document.createElement('canvas');
  const scale = Math.min(THUMB_SIZE / img.width, THUMB_SIZE / img.height, 1);
  c.width = img.width * scale;
  c.height = img.height * scale;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const thumb = c.toDataURL('image/jpeg', 0.7);

  // Full image - limit to avoid localStorage quota
  const fc = document.createElement('canvas');
  const fScale = Math.min(2000 / img.width, 2000 / img.height, 1);
  fc.width = img.width * fScale;
  fc.height = img.height * fScale;
  fc.getContext('2d')!.drawImage(img, 0, 0, fc.width, fc.height);
  const full = fc.toDataURL('image/jpeg', 0.8);

  const items = getStored().filter(i => i.name !== name);
  items.unshift({ name, dataUrl: thumb, fullDataUrl: full, timestamp: Date.now() });
  while (items.length > MAX_RECENT) items.pop();

  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* quota */ }
}

export function loadRecent(): StoredImage[] {
  return getStored();
}

export function imageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function getCropsMap(): Record<string, StoredRect[]> {
  try { return JSON.parse(localStorage.getItem(CROPS_KEY) || '{}'); } catch { return {}; }
}

export function saveCrops(imageName: string, rects: StoredRect[]): void {
  const map = getCropsMap();
  if (rects.length) map[imageName] = rects;
  else delete map[imageName];
  try { localStorage.setItem(CROPS_KEY, JSON.stringify(map)); } catch { /* quota */ }
}

export function loadCrops(imageName: string): StoredRect[] {
  return getCropsMap()[imageName] || [];
}
