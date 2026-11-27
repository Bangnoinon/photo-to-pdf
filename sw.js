// =============================================================
//  sw.js — "Service Worker" ผู้ช่วยเบื้องหลัง ที่ทำให้แอปเปิดได้แม้ไม่มีเน็ต
//  ครั้งแรกที่เปิดแอป มันจะเก็บสำเนาไฟล์ทั้งหมดไว้ในเครื่อง
//  ถ้ามีเน็ต: โหลดไฟล์ใหม่ล่าสุดเสมอ / ถ้าไม่มีเน็ต: ใช้สำเนาที่เก็บไว้
// =============================================================
const CACHE = 'image-to-pdf-v1';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'pdf.js', 'utils.js', 'manifest.json',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

// ติดตั้ง: เก็บสำเนาไฟล์ทั้งหมด
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

// เปิดใช้งาน: ลบสำเนาเวอร์ชันเก่าทิ้ง
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// ทุกครั้งที่แอปขอไฟล์: ลองโหลดจากเน็ตก่อน (ได้ไฟล์ใหม่ล่าสุดเสมอ)
// แล้วเก็บสำเนาไว้ — ถ้าไม่มีเน็ต ค่อยใช้สำเนาในเครื่อง
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin)) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
