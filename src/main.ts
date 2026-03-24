import { CanvasEditor, Rect } from './editor';
import { PreviewViewer } from './preview';
import { cropToCanvas, canvasToBlob, downloadBlob, downloadAllAsZip } from './crop';
import { saveRecent, loadRecent, imageFromDataUrl, saveCrops, loadCrops } from './storage';

interface SubImage {
  rect: Rect;
  thumbUrl: string;
  blob: Blob;
  name: string;
}

let currentImg: HTMLImageElement | null = null;
let currentName = '';
let subimages: SubImage[] = [];
let editingIndex = -1;
let editor: CanvasEditor;
let preview: PreviewViewer;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function init() {
  const mainCanvas = $<HTMLCanvasElement>('main-canvas');
  const previewCanvas = $<HTMLCanvasElement>('preview-canvas');
  const previewContainer = $('preview-container');

  editor = new CanvasEditor(mainCanvas);
  preview = new PreviewViewer(previewCanvas, previewContainer);

  setupUpload();
  setupToolbar();
  setupPreviewControls();
  renderRecent();

  // Lightbox controls
  $('lightbox-close').addEventListener('click', closeLightbox);
  $('lightbox').addEventListener('click', (e) => { if (e.target === $('lightbox')) closeLightbox(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('lightbox').classList.contains('hidden')) closeLightbox(); });

  // Restore editor from URL hash
  const hashMatch = location.hash.match(/^#edit=(.+)/);
  if (hashMatch) {
    const name = decodeURIComponent(hashMatch[1]);
    const recent = loadRecent().find(r => r.name.replace(/\.[^.]+$/, '') === name);
    if (recent) {
      imageFromDataUrl(recent.fullDataUrl).then(img => openEditor(img, recent.name));
    }
  }
}

function setupUpload() {
  const dropZone = $('drop-zone');
  const fileInput = $<HTMLInputElement>('file-input');

  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const file = e.dataTransfer?.files[0];
    if (file?.type.startsWith('image/')) loadFile(file);
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files?.[0]) loadFile(fileInput.files[0]);
  });
}

function loadFile(file: File) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => openEditor(img, file.name);
    img.src = reader.result as string;
  };
  reader.readAsDataURL(file);
}

function openEditor(img: HTMLImageElement, name: string) {
  currentImg = img;
  currentName = name.replace(/\.[^.]+$/, '');
  subimages = [];

  $('upload-section').classList.add('hidden');
  $('editor-section').classList.remove('hidden');
  $('image-info').textContent = `${name} — ${img.width}×${img.height}`;
  location.hash = `edit=${encodeURIComponent(currentName)}`;

  // Double rAF ensures the browser has fully laid out the unhidden section
  requestAnimationFrame(() => requestAnimationFrame(() => {
    editor.setImage(img);
    editor.onSelectionChange = onSelectionChange;
    restoreCrops();
  }));

  saveRecent(name, img);
  renderSubimages();
  hidePreview();
}

function goBack() {
  $('upload-section').classList.remove('hidden');
  $('editor-section').classList.add('hidden');
  currentImg = null;
  subimages = [];
  history.replaceState(null, '', location.pathname);
  renderRecent();
}

function onSelectionChange(rect: Rect | null) {
  if (!rect || !currentImg || rect.w < 2 || rect.h < 2) {
    hidePreview();
    return;
  }
  $('preview-section').classList.remove('hidden');
  preview.setSource(currentImg, rect);
  $('preview-info').textContent = `${rect.w}×${rect.h} from (${rect.x}, ${rect.y})`;
}

function hidePreview() {
  $('preview-section').classList.add('hidden');
}

async function addSubimage() {
  if (editingIndex >= 0) {
    await updateEditedSubimage();
    editingIndex = -1;
    editor.clearSelection();
    hidePreview();
    $('btn-add-subimage').textContent = '+ Add Subimage';
    return;
  }
  const rect = editor.getSelection();
  if (!rect || !currentImg) return;

  const canvas = cropToCanvas(currentImg, rect);
  const blob = await canvasToBlob(canvas);
  const thumbUrl = canvas.toDataURL('image/png');
  const idx = subimages.length + 1;
  const name = `${currentName}_crop_${idx}.png`;

  subimages.push({ rect: { ...rect }, thumbUrl, blob, name });
  editor.addExistingRect(rect);
  editor.clearSelection();
  hidePreview();
  renderSubimages();
  persistCrops();
  editingIndex = -1;
  $('btn-add-subimage').textContent = '+ Add Subimage';
}

function removeSubimage(index: number) {
  subimages.splice(index, 1);
  editor.removeExistingRect(index);
  subimages.forEach((s, i) => { s.name = `${currentName}_crop_${i + 1}.png`; });
  editingIndex = -1;
  $('btn-add-subimage').textContent = '+ Add Subimage';
  editor.clearSelection();
  hidePreview();
  renderSubimages();
  persistCrops();
}

function persistCrops() {
  saveCrops(currentName, subimages.map(s => s.rect));
}

async function restoreCrops() {
  if (!currentImg) return;
  const rects = loadCrops(currentName);
  for (const rect of rects) {
    const canvas = cropToCanvas(currentImg, rect);
    const blob = await canvasToBlob(canvas);
    const thumbUrl = canvas.toDataURL('image/png');
    const idx = subimages.length + 1;
    const name = `${currentName}_crop_${idx}.png`;
    subimages.push({ rect: { ...rect }, thumbUrl, blob, name });
    editor.addExistingRect(rect);
  }
  if (rects.length) renderSubimages();
}

function selectSubimage(index: number) {
  editingIndex = index;
  const s = subimages[index];
  editor.setSelection(s.rect);
  $('btn-add-subimage').textContent = '✓ Update Subimage';
  renderSubimages();
}

async function updateEditedSubimage() {
  if (editingIndex < 0 || !currentImg) return;
  const rect = editor.getSelection();
  if (!rect || rect.w < 2 || rect.h < 2) return;
  const s = subimages[editingIndex];
  s.rect = { ...rect };
  const canvas = cropToCanvas(currentImg, rect);
  s.blob = await canvasToBlob(canvas);
  s.thumbUrl = canvas.toDataURL('image/png');
  editor.updateExistingRect(editingIndex, rect);
  persistCrops();
  renderSubimages();
}

async function downloadSingle(index: number) {
  const s = subimages[index];
  downloadBlob(s.blob, s.name);
}

async function downloadAll() {
  if (!subimages.length) return;
  await downloadAllAsZip(subimages.map(s => ({ blob: s.blob, name: s.name })));
}

function renderSubimages() {
  const list = $('subimages-list');
  const count = $('subimage-count');
  const dlAll = $('btn-download-all');

  count.textContent = `(${subimages.length})`;
  dlAll.classList.toggle('hidden', subimages.length === 0);

  list.innerHTML = subimages.map((s, i) => `
    <div class="subimage-item${i === editingIndex ? ' editing' : ''}" data-index="${i}">
      <img src="${s.thumbUrl}" alt="Crop ${i + 1}" />
      <div class="subimage-meta">
        <div class="name">#${i + 1}</div>
        <div>${s.rect.w}×${s.rect.h}</div>
      </div>
      <div class="subimage-actions">
        <button class="zoom-btn" title="Zoom">🔍</button>
        <button class="dl-btn" title="Download">💾</button>
        <button class="rm-btn danger" title="Remove">✕</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.zoom-btn').forEach((btn, i) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); openLightbox(i); });
  });
  list.querySelectorAll('.dl-btn').forEach((btn, i) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); downloadSingle(i); });
  });
  list.querySelectorAll('.rm-btn').forEach((btn, i) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); removeSubimage(i); });
  });
  list.querySelectorAll('.subimage-item').forEach((el, i) => {
    el.addEventListener('click', () => selectSubimage(i));
  });
}

function openLightbox(index: number) {
  const lb = $('lightbox');
  $<HTMLImageElement>('lightbox-img').src = URL.createObjectURL(subimages[index].blob);
  lb.classList.remove('hidden');
  lb.focus();
}

function closeLightbox() {
  const img = $<HTMLImageElement>('lightbox-img');
  URL.revokeObjectURL(img.src);
  $('lightbox').classList.add('hidden');
}

function renderRecent() {
  const container = $('recent-images');
  const items = loadRecent();
  if (!items.length) { container.innerHTML = ''; return; }

  container.innerHTML = `<h4>Recent Images</h4><div class="recent-grid"></div>`;
  const grid = container.querySelector('.recent-grid')!;

  for (const item of items) {
    const img = document.createElement('img');
    img.className = 'recent-thumb';
    img.src = item.dataUrl;
    img.title = item.name;
    img.addEventListener('click', async () => {
      const full = await imageFromDataUrl(item.fullDataUrl);
      openEditor(full, item.name);
    });
    grid.appendChild(img);
  }
}

function setupToolbar() {
  $('btn-back').addEventListener('click', goBack);
  $('btn-zoom-in').addEventListener('click', () => editor.zoomBy(1.3));
  $('btn-zoom-out').addEventListener('click', () => editor.zoomBy(1 / 1.3));
  $('btn-zoom-fit').addEventListener('click', () => editor.fitToView());
  $('btn-add-subimage').addEventListener('click', addSubimage);
  $('btn-download-all').addEventListener('click', downloadAll);

  // Aspect ratio controls
  const ratioSelect = $<HTMLSelectElement>('ratio-select');
  let isPortrait = false;

  const applyRatio = () => {
    const val = ratioSelect.value;
    if (val === 'free') {
      editor.setAspectRatio(null);
    } else {
      const base = parseFloat(val);
      editor.setAspectRatio(isPortrait ? 1 / base : base);
    }
  };

  ratioSelect.addEventListener('change', applyRatio);
  $('btn-flip-ratio').addEventListener('click', () => {
    isPortrait = !isPortrait;
    $('btn-flip-ratio').textContent = isPortrait ? '▮ Port' : '▬ Land';
    applyRatio();
  });
}

function setupPreviewControls() {
  $('btn-zoom-preview-in').addEventListener('click', () => preview.zoomBy(1.3));
  $('btn-zoom-preview-out').addEventListener('click', () => preview.zoomBy(1 / 1.3));
  $('btn-zoom-preview-fit').addEventListener('click', () => preview.fitToView());
}

init();
