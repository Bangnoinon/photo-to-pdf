// =============================================================
//  app.js — "สมอง" ของแอป
//  เก็บรายการรูป, วาดการ์ดแต่ละหน้า, ตอบสนองเมื่อกดปุ่ม,
//  และสั่งสร้าง PDF ด้วยฟังก์ชันจาก pdf.js
// =============================================================

// ---------- 1) ข้อมูลของแอป (state) ----------
// แต่ละหน้า = { id, file, thumb, rotation }
//   file     : ไฟล์รูปต้นฉบับ
//   thumb    : รูปย่อ (สำหรับแสดงบนจอ ไม่ใช้ทำ PDF)
//   rotation : มุมที่หมุน 0 / 90 / 180 / 270
let pages = [];
let nextId = 1;
let lastPdf = null;   // PDF ล่าสุดที่สร้าง { blob, name }
let busy = false;     // กำลังสร้าง PDF อยู่หรือไม่

// ค่าตั้งค่า (โหลดจากที่เคยบันทึกไว้ในเครื่อง ถ้ามี)
const settings = Object.assign(
  { pageSize: 'a4', margin: 'small', quality: 'medium' },
  JSON.parse(localStorage.getItem('settings') || '{}')
);

// ---------- 2) หยิบส่วนต่าง ๆ ของหน้าเว็บมาเก็บไว้ใช้ ----------
const $ = (sel) => document.querySelector(sel);
const emptyView = $('#empty');
const pagesArea = $('#pages-area');
const pagesList = $('#pages');
const pageCount = $('#page-count');
const dock = $('#dock');
const makeBtn = $('#make-btn');
const result = $('#result');
const fileNameInput = $('#file-name');
const galleryInput = $('#gallery-input');
const cameraInput = $('#camera-input');

// ---------- 3) เพิ่มรูป ----------
async function addFiles(fileList) {
  const files = [...fileList].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
  if (files.length === 0) return;

  let failed = 0;
  for (const file of files) {
    try {
      const thumb = await makeThumb(file, 0);
      pages.push({ id: nextId++, file, thumb, rotation: 0, isNew: true });
    } catch (err) {
      failed++;   // เช่น ไฟล์ HEIC บนเบราว์เซอร์ที่เปิดไม่ได้
    }
  }
  if (failed) toast(`เปิดรูปไม่ได้ ${failed} รูป ลองแปลงเป็น JPG ก่อน`);
  clearResult();
  render();
}

// สร้างรูปย่อ (ด้านยาวไม่เกิน 480px) และหมุนตามมุมที่กำหนด
async function makeThumb(file, rotation) {
  const bmp = await createImageBitmap(file);
  const { w, h } = scaledSize(bmp.width, bmp.height, 480);
  const canvas = drawRotated(bmp, w, h, rotation);
  bmp.close();
  return { url: canvas.toDataURL('image/jpeg', 0.8), w: canvas.width, h: canvas.height };
}

// วาดรูปลงผืนผ้าใบ (canvas) ขนาด w×h พร้อมหมุน และปูพื้นขาว
// (พื้นขาวสำคัญ: รูป PNG ที่โปร่งใสจะได้ไม่กลายเป็นสีดำใน PDF)
function drawRotated(source, w, h, rotation) {
  const sideways = rotation === 90 || rotation === 270;
  const canvas = document.createElement('canvas');
  canvas.width = sideways ? h : w;
  canvas.height = sideways ? w : h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);   // ย้ายจุดหมุนไปกลางภาพ
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(source, -w / 2, -h / 2, w, h);
  return canvas;
}

// ---------- 4) จัดการหน้า: เลื่อน / หมุน / ลบ ----------
function move(id, dir) {
  const i = pages.findIndex((p) => p.id === id);
  const j = i + dir;
  if (j < 0 || j >= pages.length) return;
  [pages[i], pages[j]] = [pages[j], pages[i]];   // สลับตำแหน่งกัน
  clearResult();
  render();
  // ให้โฟกัสตามปุ่มเดิมไป (ช่วยคนใช้คีย์บอร์ด)
  pagesList.querySelector(`[data-id="${id}"] [data-act="${dir < 0 ? 'left' : 'right'}"]`)?.focus();
}

async function rotate(id) {
  const page = pages.find((p) => p.id === id);
  page.rotation = (page.rotation + 90) % 360;
  page.thumb = await makeThumb(page.file, page.rotation);
  clearResult();
  render();
  pagesList.querySelector(`[data-id="${id}"] [data-act="rotate"]`)?.focus();
}

function remove(id) {
  pages = pages.filter((p) => p.id !== id);
  clearResult();
  render();
  if (pages.length) toast('ลบหน้าแล้ว');
}

// ---------- 5) วาดหน้าจอใหม่ตามข้อมูลล่าสุด ----------
function render() {
  const has = pages.length > 0;
  emptyView.hidden = has;
  pagesArea.hidden = !has;
  dock.hidden = !has;
  pageCount.textContent = `${pages.length} หน้า`;
  makeBtn.disabled = !has || busy;

  pagesList.innerHTML = '';
  pages.forEach((page, index) => pagesList.appendChild(pageCard(page, index)));
  pages.forEach((p) => { p.isNew = false; });
  updateSummary();
}

// สร้างการ์ดของหนึ่งหน้า
function pageCard(page, index) {
  // คำนวณสัดส่วนกระดาษและตำแหน่งรูป ด้วยสูตรเดียวกับตอนทำ PDF จริง
  const L = computeLayout(page.thumb.w, page.thumb.h, settings.pageSize, settings.margin);
  const pct = (v, total) => (v / total) * 100 + '%';

  const li = document.createElement('li');
  li.className = 'page' + (page.isNew ? ' is-new' : '');
  li.dataset.id = page.id;
  li.innerHTML = `
    <div class="sheet" style="aspect-ratio:${L.pageW} / ${L.pageH};
         --x:${pct(L.x, L.pageW)}; --y:${pct(L.pageH - L.y - L.h, L.pageH)};
         --w:${pct(L.w, L.pageW)}; --h:${pct(L.h, L.pageH)}">
      <img src="${page.thumb.url}" alt="หน้า ${index + 1}">
      <span class="page-num">${index + 1}</span>
    </div>
    <div class="tools">
      <button class="tool" data-act="left" aria-label="ย้ายหน้า ${index + 1} ไปก่อนหน้า" ${index === 0 ? 'disabled' : ''}><svg class="ic"><use href="#i-left"/></svg></button>
      <button class="tool" data-act="right" aria-label="ย้ายหน้า ${index + 1} ไปถัดไป" ${index === pages.length - 1 ? 'disabled' : ''}><svg class="ic"><use href="#i-right"/></svg></button>
      <button class="tool" data-act="rotate" aria-label="หมุนหน้า ${index + 1}"><svg class="ic"><use href="#i-rotate"/></svg></button>
      <button class="tool delete" data-act="delete" aria-label="ลบหน้า ${index + 1}"><svg class="ic"><use href="#i-trash"/></svg></button>
    </div>`;
  return li;
}

// ข้อความสรุปการตั้งค่า เช่น "A4 · ขอบแคบ · ปานกลาง"
function updateSummary() {
  const size = { a4: 'A4', letter: 'Letter', fit: 'พอดีรูป' }[settings.pageSize];
  const margin = { none: 'ไม่มีขอบ', small: 'ขอบแคบ', large: 'ขอบกว้าง' }[settings.margin];
  const quality = { high: 'คมชัด', medium: 'ปานกลาง', small: 'เล็กสุด' }[settings.quality];
  $('#settings-summary').textContent = `${size} · ${margin} · ${quality}`;
}

// ---------- 6) สร้าง PDF ----------
async function makePdf() {
  if (!pages.length || busy) return;
  busy = true;
  makeBtn.disabled = true;
  clearResult();

  try {
    const q = QUALITY[settings.quality];
    const pdfPages = [];
    // ทำทีละหน้า (ไม่ทำพร้อมกัน) เพื่อไม่ให้มือถือหน่วยความจำเต็ม
    for (let i = 0; i < pages.length; i++) {
      makeBtn.textContent = `กำลังสร้างหน้า ${i + 1}/${pages.length}…`;
      const { jpeg, imgW, imgH } = await imageToJpeg(pages[i], q.maxEdge, q.jpeg);
      pdfPages.push({ jpeg, imgW, imgH, layout: computeLayout(imgW, imgH, settings.pageSize, settings.margin) });
    }
    const bytes = buildPdf(pdfPages);
    const name = cleanFileName(fileNameInput.value, defaultName());
    lastPdf = { blob: new Blob([bytes], { type: 'application/pdf' }), name };
    showResult();
  } catch (err) {
    console.error(err);
    toast('สร้าง PDF ไม่สำเร็จ ลองเลือกขนาดไฟล์ "เล็กสุด" แล้วกดอีกครั้ง');
  } finally {
    busy = false;
    makeBtn.disabled = false;
    makeBtn.textContent = 'สร้าง PDF';
  }
}

// แปลงรูปหนึ่งหน้าเป็น JPEG ขนาดตามระดับคุณภาพที่เลือก
async function imageToJpeg(page, maxEdge, quality) {
  const bmp = await createImageBitmap(page.file);
  const { w, h } = scaledSize(bmp.width, bmp.height, maxEdge);
  const canvas = drawRotated(bmp, w, h, page.rotation);
  bmp.close();
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', quality));
  const jpeg = new Uint8Array(await blob.arrayBuffer());
  return { jpeg, imgW: canvas.width, imgH: canvas.height };
}

// ---------- 7) แชร์ / บันทึก ----------
function showResult() {
  $('#result-name').textContent = lastPdf.name;
  $('#result-meta').textContent = `${pages.length} หน้า · ${formatSize(lastPdf.blob.size)}`;
  result.hidden = false;
  makeBtn.hidden = true;   // ไฟล์พร้อมแล้ว ไม่ต้องกดสร้างซ้ำ (แก้อะไรเมื่อไหร่ ปุ่มจะกลับมาเอง)
  // ซ่อนปุ่มแชร์ ถ้าเครื่องนี้แชร์ไฟล์ไม่ได้ (เช่น เบราว์เซอร์บนคอมบางตัว)
  // แล้วให้ปุ่ม "บันทึก" เป็นปุ่มหลักแทน
  const canShare = canShareFile();
  $('#share-btn').hidden = !canShare;
  $('#save-btn').className = 'btn ' + (canShare ? 'btn-secondary' : 'btn-primary');
}

function clearResult() {
  lastPdf = null;
  result.hidden = true;
  makeBtn.hidden = false;
}

function pdfAsFile() {
  return new File([lastPdf.blob], lastPdf.name, { type: 'application/pdf' });
}

function canShareFile() {
  try { return !!navigator.canShare && navigator.canShare({ files: [pdfAsFile()] }); }
  catch { return false; }
}

async function sharePdf() {
  try {
    await navigator.share({ files: [pdfAsFile()], title: lastPdf.name });
  } catch (err) {
    if (err.name !== 'AbortError') savePdf();   // ผู้ใช้กดยกเลิก = ไม่ต้องทำอะไร
  }
}

function savePdf() {
  const url = URL.createObjectURL(lastPdf.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = lastPdf.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('บันทึกไฟล์แล้ว');
}

// ---------- 8) ข้อความแจ้งเตือนสั้น ๆ ----------
let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

// ชื่อไฟล์เริ่มต้น เช่น "เอกสาร 2026-11-27"
function defaultName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `เอกสาร ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------- 9) ผูกปุ่มต่าง ๆ เข้ากับฟังก์ชัน ----------
// ปุ่ม "เลือกรูป" / "ถ่ายรูป" → ไปกดช่องเลือกไฟล์ที่ซ่อนไว้
document.querySelectorAll('[data-pick]').forEach((btn) => {
  btn.addEventListener('click', () => (btn.dataset.pick === 'camera' ? cameraInput : galleryInput).click());
});
[galleryInput, cameraInput].forEach((input) => {
  input.addEventListener('change', async () => {
    await addFiles(input.files);
    input.value = '';   // ล้างค่า เพื่อให้เลือกรูปเดิมซ้ำได้
  });
});

// ปุ่มบนการ์ด: ใช้ตัวฟังตัวเดียวที่รายการ (ไม่ต้องผูกทุกปุ่ม)
pagesList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const id = Number(btn.closest('.page').dataset.id);
  const act = btn.dataset.act;
  if (act === 'left') move(id, -1);
  if (act === 'right') move(id, 1);
  if (act === 'rotate') rotate(id);
  if (act === 'delete') remove(id);
});

makeBtn.addEventListener('click', makePdf);
$('#share-btn').addEventListener('click', sharePdf);
$('#save-btn').addEventListener('click', savePdf);

// การตั้งค่า: ใส่ค่าที่บันทึกไว้ แล้วคอยฟังเมื่อเปลี่ยน
for (const key of ['pageSize', 'margin', 'quality']) {
  const radio = document.querySelector(`input[name="${key}"][value="${settings[key]}"]`);
  if (radio) radio.checked = true;
  document.querySelectorAll(`input[name="${key}"]`).forEach((r) => r.addEventListener('change', () => {
    settings[key] = r.value;
    localStorage.setItem('settings', JSON.stringify(settings));
    clearResult();
    render();
  }));
}
fileNameInput.placeholder = defaultName();
fileNameInput.addEventListener('input', clearResult);

// บนคอม: ลากไฟล์มาวาง
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  addFiles(e.dataTransfer.files);
});

// บนคอม: กด Ctrl+V วางรูปที่คัดลอกไว้
window.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); addFiles(files); }
});

// เว้นที่ด้านล่างของหน้าให้พอดีกับความสูงของแถบล่างเสมอ (เนื้อหาจะได้ไม่ถูกบัง)
new ResizeObserver(() => {
  document.body.style.paddingBottom = (dock.hidden ? 24 : dock.offsetHeight + 24) + 'px';
}).observe(dock);

// ---------- 10) ให้แอปใช้งานออฟไลน์ได้ (ทำงานเฉพาะเมื่อเปิดผ่านเว็บ) ----------
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js');
}

render();
