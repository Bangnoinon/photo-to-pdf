// =============================================================
//  pdf.js — ตัวสร้างไฟล์ PDF แบบเขียนเอง (ไม่ต้องใช้ไลบรารีอื่น)
//
//  ไฟล์ PDF ข้างในคือ "ข้อความ" ที่บอกว่ามีกี่หน้า แต่ละหน้ามีรูปอะไร
//  วางตรงไหน แล้วมีตารางสารบัญ (xref) บอกตำแหน่งของแต่ละชิ้นในไฟล์
//  หน่วยวัดใน PDF คือ "พอยต์" (pt) — 72 พอยต์ = 1 นิ้ว
// =============================================================

// ขนาดกระดาษ [กว้าง, สูง] หน่วยพอยต์
const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] };

// ขอบกระดาษ หน่วยพอยต์ (18pt ≈ 6 มม., 36pt ≈ 12.7 มม.)
const MARGINS = { none: 0, small: 18, large: 36 };

// ด้านยาวของหน้า ในโหมด "พอดีรูป" (เท่ากับด้านยาวของ A4)
const FIT_LONG_EDGE = 842;

// -------------------------------------------------------------
//  computeLayout — คำนวณขนาดหน้า และตำแหน่งที่จะวางรูป
//  imgW, imgH : ขนาดรูป (พิกเซล)
//  pageSize   : 'a4' | 'letter' | 'fit'
//  marginKey  : 'none' | 'small' | 'large'
//  คืนค่า { pageW, pageH, x, y, w, h }  (y นับจากขอบ "ล่าง" ตามแบบ PDF)
// -------------------------------------------------------------
function computeLayout(imgW, imgH, pageSize, marginKey) {
  const m = MARGINS[marginKey] || 0;
  const landscape = imgW > imgH;   // รูปกว้างกว่าสูง = แนวนอน

  if (pageSize === 'fit') {
    // หน้ากระดาษมีสัดส่วนเท่ารูปพอดี แล้วเติมขอบรอบ ๆ
    const scale = FIT_LONG_EDGE / Math.max(imgW, imgH);
    const w = imgW * scale;
    const h = imgH * scale;
    return { pageW: w + 2 * m, pageH: h + 2 * m, x: m, y: m, w, h };
  }

  // A4 / Letter: ถ้ารูปเป็นแนวนอน ก็หมุนกระดาษเป็นแนวนอนตาม
  let [pageW, pageH] = PAGE_SIZES[pageSize] || PAGE_SIZES.a4;
  if (landscape) [pageW, pageH] = [pageH, pageW];

  // ย่อ/ขยายรูปให้พอดีพื้นที่ในขอบ โดยไม่บิดสัดส่วน
  const scale = Math.min((pageW - 2 * m) / imgW, (pageH - 2 * m) / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  // วางไว้ตรงกลางหน้า
  return { pageW, pageH, x: (pageW - w) / 2, y: (pageH - h) / 2, w, h };
}

// -------------------------------------------------------------
//  buildPdf — ประกอบไฟล์ PDF จากรายการหน้า
//  pages: [{ jpeg: Uint8Array, imgW, imgH, layout }]
//  คืนค่า Uint8Array (ข้อมูลไฟล์ PDF ทั้งไฟล์)
// -------------------------------------------------------------
function buildPdf(pages) {
  if (!pages || pages.length === 0) throw new Error('ยังไม่มีรูปให้แปลง');

  const chunks = [];   // ชิ้นส่วนของไฟล์ เรียงต่อกัน
  const offsets = [];  // ตำแหน่ง (byte) ที่แต่ละ object เริ่มต้น
  let length = 0;      // ความยาวไฟล์ที่เขียนไปแล้ว

  // เขียนข้อความ หรือข้อมูลดิบ (bytes) ต่อท้ายไฟล์
  const write = (data) => {
    const bytes = typeof data === 'string' ? latin1(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  // เริ่ม object ใหม่: จดตำแหน่งไว้ใส่ในสารบัญ
  const startObj = (num) => { offsets[num] = length; write(`${num} 0 obj\n`); };
  const n = (v) => Number(v.toFixed(2)); // ปัดทศนิยม 2 ตำแหน่ง

  // หมายเลข object: 1 = แคตตาล็อก, 2 = รายการหน้า,
  // แล้วหน้าละ 3 ชิ้น: (หน้า, รูป, คำสั่งวาด)
  const pageObj = (i) => 3 + i * 3;
  const total = 2 + pages.length * 3;

  write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'); // หัวไฟล์ + อักขระพิเศษบอกว่ามีข้อมูลไบนารี

  startObj(1);
  write('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  startObj(2);
  const kids = pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ');
  write(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((p, i) => {
    const L = p.layout;
    const pObj = pageObj(i), imgObj = pObj + 1, drawObj = pObj + 2;

    // ---- หน้า ----
    startObj(pObj);
    write(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(L.pageW)} ${n(L.pageH)}] ` +
          `/Resources << /XObject << /Im${i} ${imgObj} 0 R >> >> /Contents ${drawObj} 0 R >>\nendobj\n`);

    // ---- รูป (ฝังไฟล์ JPEG ทั้งก้อนลงไปตรง ๆ) ----
    startObj(imgObj);
    write(`<< /Type /XObject /Subtype /Image /Width ${p.imgW} /Height ${p.imgH} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    write(p.jpeg);
    write('\nendstream\nendobj\n');

    // ---- คำสั่งวาด: "ยืดรูปเป็นขนาด w×h แล้ววางที่ x,y" ----
    const draw = `q ${n(L.w)} 0 0 ${n(L.h)} ${n(L.x)} ${n(L.y)} cm /Im${i} Do Q`;
    startObj(drawObj);
    write(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream\nendobj\n`);
  });

  // ---- สารบัญ (xref): ตำแหน่งของทุก object ----
  const xrefAt = length;
  let xref = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= total; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  write(xref);
  write(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  // รวมทุกชิ้นเป็นก้อนเดียว
  const out = new Uint8Array(length);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

// แปลงข้อความเป็น bytes (1 ตัวอักษร = 1 byte)
function latin1(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  return bytes;
}

// ให้ Node (ตอนรันเทสต์) ใช้ฟังก์ชันเหล่านี้ได้ — ในเบราว์เซอร์บรรทัดนี้จะถูกข้าม
if (typeof module !== 'undefined') module.exports = { PAGE_SIZES, MARGINS, computeLayout, buildPdf };
