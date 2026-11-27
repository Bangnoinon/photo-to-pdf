// =============================================================
//  utils.js — ฟังก์ชันช่วยเล็ก ๆ ที่ไม่ยุ่งกับหน้าจอ (จึงทดสอบง่าย)
// =============================================================

// ระดับขนาดไฟล์: maxEdge = ด้านยาวสุดของรูป (พิกเซล), jpeg = ความคมชัด 0–1
const QUALITY = {
  high:   { maxEdge: 2400, jpeg: 0.92 },
  medium: { maxEdge: 1800, jpeg: 0.82 },
  small:  { maxEdge: 1200, jpeg: 0.7 },
};

// ทำชื่อไฟล์ให้ปลอดภัย: เอาอักขระต้องห้ามออก แล้วเติม .pdf
function cleanFileName(name, fallback = 'เอกสาร') {
  let base = String(name || '').trim().replace(/\.pdf$/i, '');
  base = base.replace(/[\\/:*?"<>|]/g, '-');   // อักขระที่ Windows/มือถือไม่ยอมให้ใช้
  if (!base) base = fallback;
  return base + '.pdf';
}

// แปลงจำนวน byte เป็นข้อความอ่านง่าย เช่น "250 KB", "3.4 MB"
function formatSize(bytes) {
  const kb = bytes / 1024;
  if (kb < 1024) return Math.max(1, Math.round(kb)) + ' KB';
  return (kb / 1024).toFixed(1) + ' MB';
}

// ย่อขนาดให้ด้านยาวไม่เกิน maxEdge (ไม่ขยายรูปที่เล็กอยู่แล้ว)
function scaledSize(w, h, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

if (typeof module !== 'undefined') module.exports = { QUALITY, cleanFileName, formatSize, scaledSize };
