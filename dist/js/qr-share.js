/**
 * flying mom - QR Code Schedule Share & High-Reliability Scan Module
 *
 * High-recognition optimizations:
 * 1. Ultra-compact v2 pipe-delimited payload + Deflate-raw compression (~25-35% smaller QR matrix)
 *    with full backwards compatibility for v1 JSON tokens
 * 2. Crisp integer-scaled QR canvas + tap-to-enlarge fullscreen mode + optional compact (no-URL) QR mode
 * 3. Hybrid multi-pass scanner:
 *    - Native BarcodeDetector + universal jsQR combined (never stuck if one engine misses)
 *    - Alternates high-res center-reticle crop, full frame, and contrast-stretched grayscale pass
 *      (dramatically improves phone-screen-to-phone-camera scanning & glare handling)
 *    - Camera controls: continuous autofocus constraint, zoom (1x / 1.5x / 2x), camera lens switch, torch
 *    - Multi-pass gallery QR image decoder (1000px -> 1600px -> center crop -> contrast stretch)
 */

import { saveMonthSchedule, getMonthSchedule, validateMonthSchedule } from './storage.js?v=26';
import { showToast, showConfirm } from './ui-feedback.js?v=26';

const QR_GEN_URLS = [
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js',
  'https://unpkg.com/qrcode-generator@1.4.4/qrcode.min.js'
];

const JSQR_URLS = [
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js',
  'https://unpkg.com/jsqr@1.4.0/dist/jsQR.js'
];

const SHARE_HASH_PREFIX = '#share=';

// ─────────────────────────────────────────────────────────────────────────────
// Script Lazy Loaders
// ─────────────────────────────────────────────────────────────────────────────

function loadScriptSequential(urls, checkGlobal) {
  if (checkGlobal()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let idx = 0;
    const tryNext = () => {
      if (checkGlobal()) {
        resolve();
        return;
      }
      if (idx >= urls.length) {
        reject(new Error('QR 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해주세요.'));
        return;
      }
      const src = urls[idx++];
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (checkGlobal()) {
          resolve();
        } else {
          existing.addEventListener('load', () => resolve(), { once: true });
          existing.addEventListener('error', tryNext, { once: true });
        }
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => {
        if (checkGlobal()) resolve();
        else tryNext();
      };
      script.onerror = tryNext;
      document.head.appendChild(script);
    };
    tryNext();
  });
}

async function ensureQrGenerator() {
  await loadScriptSequential(QR_GEN_URLS, () => typeof window !== 'undefined' && typeof window.qrcode === 'function');
  return window.qrcode;
}

async function ensureJsQr() {
  await loadScriptSequential(JSQR_URLS, () => typeof window !== 'undefined' && typeof window.jsQR === 'function');
  return window.jsQR;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ultra-Compact v2 Encoding / Compression / Backwards-Compatible Decoding
// ─────────────────────────────────────────────────────────────────────────────

function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url) {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const binary = atob(normalized + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('이 브라우저는 압축된 QR 링크 해독을 지원하지 않습니다. 최신 브라우저에서 열어주세요.');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

function packDateTime(iso, monthStr) {
  const clean = String(iso || '').trim();
  if (clean.startsWith(`${monthStr}-`) && clean.length === 16) {
    return clean.slice(8, 10) + clean.slice(11, 13) + clean.slice(14, 16);
  }
  return clean.replace(/[-T:]/g, '');
}

function unpackDateTime(packed, monthStr) {
  const s = String(packed || '').trim();
  if (s.length === 6) {
    return `${monthStr}-${s.slice(0, 2)}T${s.slice(2, 4)}:${s.slice(4, 6)}`;
  }
  if (s.length === 12) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}`;
  }
  return s;
}

/**
 * Serializes a monthly schedule into ultra-compact v2 pipe-delimited format,
 * then compresses with deflate-raw + Base64URL ('z:...' or 'p:...').
 * Format:
 *   2|YYYY-MM|ICN|l
 *   KE907,ICN,LHR,021130,021640
 */
export async function encodeScheduleToShareToken(schedule) {
  const month = String(schedule.month || '').trim();
  const home = String(schedule.home || 'ICN').trim().toUpperCase();
  const basis = schedule.timeBasis === 'korea' ? 'k' : 'l';

  const lines = [`2|${month}|${home}|${basis}`];
  for (const f of (schedule.flights || [])) {
    const num = String(f.number || '').trim().toUpperCase().replace(/[,\n|]/g, '');
    const from = String(f.from || '').trim().toUpperCase();
    const to = String(f.to || '').trim().toUpperCase();
    const dep = packDateTime(f.departure, month);
    const arr = packDateTime(f.arrival, month);
    lines.push(`${num},${from},${to},${dep},${arr}`);
  }

  const rawBytes = new TextEncoder().encode(lines.join('\n'));
  try {
    const compressed = await deflateRaw(rawBytes);
    if (compressed && compressed.length < rawBytes.length) {
      return `z:${bytesToBase64Url(compressed)}`;
    }
  } catch (_) {}

  return `p:${bytesToBase64Url(rawBytes)}`;
}

/**
 * Extracts and decodes a schedule object from a full share URL, hash, or raw token.
 * Supports both v2 pipe-delimited format and v1 JSON format.
 */
export async function decodeScheduleFromShareInput(rawInput) {
  const text = String(rawInput || '').trim();
  if (!text) {
    throw new Error('공유 데이터가 비어 있습니다.');
  }

  let token = text;
  const shareIdx = text.indexOf('#share=');
  if (shareIdx !== -1) {
    token = text.slice(shareIdx + SHARE_HASH_PREFIX.length);
  } else {
    const queryIdx = text.indexOf('share=');
    if (queryIdx !== -1) {
      token = text.slice(queryIdx + 'share='.length);
    }
  }
  token = decodeURIComponent(token.split('&')[0].trim());

  let rawBytes;
  if (token.startsWith('z:')) {
    const compressed = base64UrlToBytes(token.slice(2));
    rawBytes = await inflateRaw(compressed);
  } else if (token.startsWith('p:')) {
    rawBytes = base64UrlToBytes(token.slice(2));
  } else {
    throw new Error('flying mom 비행 일정 QR 코드가 아닙니다.');
  }

  const decodedText = new TextDecoder().decode(rawBytes).trim();

  // v2 ultra-compact pipe-delimited format
  if (decodedText.startsWith('2|')) {
    const lines = decodedText.split('\n').filter(Boolean);
    const header = lines[0].split('|');
    if (header.length < 4 || !header[1]) {
      throw new Error('손상된 QR 일정 헤더입니다.');
    }
    const month = header[1].trim();
    const home = (header[2] || 'ICN').trim().toUpperCase();
    const timeBasis = header[3] === 'k' ? 'korea' : 'local';
    const flights = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',');
      if (cols.length < 5) continue;
      flights.push({
        number: cols[0].trim().toUpperCase(),
        from: cols[1].trim().toUpperCase(),
        to: cols[2].trim().toUpperCase(),
        departure: unpackDateTime(cols[3], month),
        arrival: unpackDateTime(cols[4], month)
      });
    }
    return { month, home, timeBasis, flights };
  }

  // v1 JSON format (backwards compatibility)
  const compact = JSON.parse(decodedText);
  if (!compact || compact.v !== 1 || !compact.m || !Array.isArray(compact.f)) {
    throw new Error('지원하지 않거나 손상된 QR 일정 형식입니다.');
  }

  const month = String(compact.m).trim();
  return {
    month,
    home: String(compact.h || 'ICN').trim().toUpperCase(),
    timeBasis: compact.b === 'k' ? 'korea' : 'local',
    flights: compact.f.map(row => ({
      number: String(row[0] || '').trim().toUpperCase(),
      from: String(row[1] || '').trim().toUpperCase(),
      to: String(row[2] || '').trim().toUpperCase(),
      departure: unpackDateTime(row[3], month),
      arrival: unpackDateTime(row[4], month)
    }))
  };
}

/**
 * Builds the full shareable URL containing the encoded schedule in the hash fragment.
 */
export async function buildShareUrl(schedule) {
  const token = await encodeScheduleToShareToken(schedule);
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return {
    token,
    url: `${baseUrl}${SHARE_HASH_PREFIX}${token}`
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// High-Clarity QR Canvas Renderer
// ─────────────────────────────────────────────────────────────────────────────

function renderQrToCanvas(qrcodeFactory, payloadText, canvasEl, targetPx = 640) {
  // Auto-select smallest QR version (0) with ECC Level 'L' for minimum density & best phone focus
  const qr = qrcodeFactory(0, 'L');
  qr.addData(payloadText, 'Byte');
  qr.make();

  const moduleCount = qr.getModuleCount();
  const quietZone = 4;
  const totalModules = moduleCount + quietZone * 2;
  const cellSize = Math.max(4, Math.floor(targetPx / totalModules));
  const size = totalModules * cellSize;

  canvasEl.width = size;
  canvasEl.height = size;
  const ctx = canvasEl.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#000000';
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect((col + quietZone) * cellSize, (row + quietZone) * cellSize, cellSize, cellSize);
      }
    }
  }
  return { moduleCount, size };
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared Registration Handler (QR Scan & Shared URL Auto-Import)
// ─────────────────────────────────────────────────────────────────────────────

let onScheduleRegisteredCallback = null;

export async function registerFromSharePayload(rawText, options = {}) {
  const { source = 'qr' } = options;

  let schedule;
  try {
    schedule = await decodeScheduleFromShareInput(rawText);
  } catch (err) {
    showToast(err.message || 'QR 일정 코드를 읽을 수 없습니다.', 'error', 4200);
    return { success: false };
  }

  const validation = validateMonthSchedule(schedule);
  if (!validation.valid) {
    showToast(`일정 데이터 오류: ${validation.errors[0]}`, 'error', 4800);
    return { success: false };
  }

  const parts = schedule.month.split('-');
  const monthKor = parts.length === 2 ? `${parts[0]}년 ${parseInt(parts[1], 10)}월` : schedule.month;
  const count = schedule.flights.length;
  const existing = getMonthSchedule(schedule.month);

  if (existing && Array.isArray(existing.flights) && existing.flights.length > 0) {
    const confirmed = await showConfirm({
      title: `${monthKor} 일정 덮어쓰기`,
      message: `${monthKor}에 이미 등록된 일정(${existing.flights.length}건)이 있습니다.\n새로 스캔한 일정(${count}건)으로 교체할까요?`,
      confirmText: '새 일정으로 등록',
      cancelText: '취소'
    });
    if (!confirmed) {
      return { success: false, cancelled: true };
    }
  }

  const saveRes = saveMonthSchedule(schedule);
  if (!saveRes.success) {
    showToast(`저장 실패: ${saveRes.errors[0]}`, 'error', 4800);
    return { success: false };
  }

  if (typeof onScheduleRegisteredCallback === 'function') {
    onScheduleRegisteredCallback(schedule);
  }

  const prefix = source === 'url' ? '공유 링크로' : 'QR 인식으로';
  showToast(`${prefix} ${monthKor} 비행 일정(${count}건)이 바로 등록되었습니다!`, 'success', 4500);
  return { success: true, schedule };
}

// ─────────────────────────────────────────────────────────────────────────────
// QR Export Modal Controller (등록된 사람: 고선명·큰 QR 생성)
// ─────────────────────────────────────────────────────────────────────────────

let lastGeneratedShareUrl = '';
let lastGeneratedToken = '';
let lastGeneratedMonth = '';
let qrCompactMode = false; // false = Full URL (works with native camera), true = App-only super-compact QR

async function redrawExportQr() {
  const canvas = document.getElementById('qr-export-canvas');
  const statusEl = document.getElementById('qr-export-status');
  const modeBtn = document.getElementById('btn-qr-compact-mode');
  if (!canvas || !lastGeneratedToken) return;

  const qrcodeFactory = await ensureQrGenerator();
  const urlTooLong = new TextEncoder().encode(lastGeneratedShareUrl).length > 2400;
  const useCompact = qrCompactMode || urlTooLong;
  const payload = useCompact ? lastGeneratedToken : lastGeneratedShareUrl;

  renderQrToCanvas(qrcodeFactory, payload, canvas, 680);
  canvas.style.display = 'block';

  if (modeBtn) {
    modeBtn.classList.toggle('is-active', useCompact);
    modeBtn.textContent = useCompact ? '기본 카메라 호환 QR로 전환' : '인식이 안 될 때 · 큰 QR 모드';
    modeBtn.disabled = urlTooLong;
  }

  if (statusEl) {
    statusEl.textContent = useCompact
      ? '패턴을 큼직하게 단순화한 앱 전용 QR입니다. 상대방 앱의 [QR 스캔 등록]으로 찍어주세요. (QR을 누르면 전체화면 확대)'
      : '상대방 폰의 기본 카메라나 앱의 [QR 스캔 등록]으로 찍으면 바로 등록됩니다. (QR을 누르면 전체화면 확대)';
    statusEl.style.display = 'block';
  }
}

export async function openQrExportModal(schedule) {
  const modal = document.getElementById('qr-export-modal');
  if (!modal) return;

  const canvas = document.getElementById('qr-export-canvas');
  const statusEl = document.getElementById('qr-export-status');
  const titleEl = document.getElementById('qr-export-meta');
  const shareBtn = document.getElementById('btn-qr-native-share');

  if (!schedule || !Array.isArray(schedule.flights) || schedule.flights.length === 0) {
    showToast('QR로 공유할 비행 일정이 없습니다. 일정을 먼저 추가하거나 등록해주세요.', 'warning');
    return;
  }

  const validation = validateMonthSchedule(schedule);
  if (!validation.valid) {
    showToast(`일정 오류를 먼저 수정해주세요: ${validation.errors[0]}`, 'error', 4500);
    return;
  }

  const parts = schedule.month.split('-');
  const monthKor = parts.length === 2 ? `${parts[0]}년 ${parseInt(parts[1], 10)}월` : schedule.month;
  if (titleEl) {
    titleEl.textContent = `${monthKor} · 총 ${schedule.flights.length}건 일정`;
  }
  if (statusEl) {
    statusEl.textContent = 'QR 코드를 생성하고 있습니다...';
    statusEl.style.display = 'block';
  }
  if (canvas) {
    canvas.style.display = 'none';
  }

  qrCompactMode = false;
  modal.classList.add('is-active');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');

  try {
    const { url, token } = await buildShareUrl(schedule);
    lastGeneratedShareUrl = url;
    lastGeneratedToken = token;
    lastGeneratedMonth = schedule.month;

    if (shareBtn) {
      shareBtn.style.display = typeof navigator.share === 'function' ? 'inline-flex' : 'none';
    }

    await redrawExportQr();
  } catch (err) {
    console.error('QR generation error:', err);
    if (statusEl) {
      statusEl.textContent = `QR 생성 실패: ${err.message}`;
    }
    showToast(`QR 코드 생성 실패: ${err.message}`, 'error', 4500);
  }
}

export function closeQrExportModal() {
  const frame = document.getElementById('qr-canvas-frame');
  frame?.classList.remove('is-fullscreen');
  const modal = document.getElementById('qr-export-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

// ─────────────────────────────────────────────────────────────────────────────
// High-Reliability Hybrid QR Scanner (멀티패스·중앙 크롭·대비 보정·줌·렌즈 전환)
// ─────────────────────────────────────────────────────────────────────────────

let scanStream = null;
let scanRafId = null;
let isScanningActive = false;
let barcodeDetectorInstance = null;
let barcodeDetectorChecked = false;
let scanProcessingLock = false;

let availableVideoDevices = [];
let currentDeviceIndex = -1;
let currentZoomLevel = 1;
let torchEnabled = false;

function stopQrCamera() {
  isScanningActive = false;
  torchEnabled = false;
  if (scanRafId) {
    cancelAnimationFrame(scanRafId);
    scanRafId = null;
  }
  if (scanStream) {
    for (const track of scanStream.getTracks()) {
      try { track.stop(); } catch (_) {}
    }
    scanStream = null;
  }
  const videoEl = document.getElementById('qr-scan-video');
  if (videoEl) {
    videoEl.srcObject = null;
    videoEl.style.transform = '';
  }
  const reticle = document.getElementById('qr-scan-reticle');
  reticle?.classList.remove('is-detected');
}

/**
 * Applies contrast stretching on grayscale image data to make phone-screen QR codes
 * (glare, blue tint, over/under exposure) crisp for jsQR.
 */
function enhanceContrastGrayscale(imgData) {
  const data = imgData.data;
  const len = data.length;
  let minLum = 255;
  let maxLum = 0;

  // Sample luminance min/max
  for (let i = 0; i < len; i += 16) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
  }

  const range = Math.max(24, maxLum - minLum);
  const scale = 255 / range;

  for (let i = 0; i < len; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    let stretched = Math.round((lum - minLum) * scale);
    if (stretched < 0) stretched = 0;
    else if (stretched > 255) stretched = 255;
    // Slight S-curve boost around midpoint for sharper black/white separation
    const v = stretched < 115 ? Math.max(0, stretched - 18) : (stretched > 140 ? Math.min(255, stretched + 18) : stretched);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
  return imgData;
}

async function getNativeBarcodeDetector() {
  if (barcodeDetectorChecked) return barcodeDetectorInstance;
  barcodeDetectorChecked = true;
  if ('BarcodeDetector' in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')) {
        barcodeDetectorInstance = new window.BarcodeDetector({ formats: ['qr_code'] });
      }
    } catch (_) {}
  }
  return barcodeDetectorInstance;
}

function getHiddenCanvas() {
  return document.getElementById('qr-scan-hidden-canvas') || document.createElement('canvas');
}

/**
 * Runs jsQR on a cropped or full region of sourceEl with optional contrast enhancement.
 */
function runJsQrPass(jsQR, sourceEl, sx, sy, sw, sh, maxDim, enhanceContrast = false) {
  const canvas = getHiddenCanvas();
  const scale = Math.min(1, maxDim / Math.max(sw, sh, 1));
  const cw = Math.max(1, Math.round(sw * scale));
  const ch = Math.max(1, Math.round(sh * scale));
  canvas.width = cw;
  canvas.height = ch;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, cw, ch);
  const imgData = ctx.getImageData(0, 0, cw, ch);
  if (enhanceContrast) {
    enhanceContrastGrayscale(imgData);
  }
  const code = jsQR(imgData.data, cw, ch, { inversionAttempts: 'attemptBoth' });
  return code && code.data ? code.data : null;
}

/**
 * Scans a single video frame using a rotating multi-pass strategy:
 * - Always tries native BarcodeDetector first if available (fast C++ hardware decoder)
 * - Also runs jsQR passes (high-res center reticle crop -> full frame -> contrast-enhanced center crop)
 *   so phones where native BarcodeDetector misses screen-to-screen QR still succeed quickly.
 */
async function detectQrFromVideoFrame(videoEl, frameCounter) {
  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  if (!vw || !vh) return null;

  // 1. Native BarcodeDetector (when available)
  const detector = await getNativeBarcodeDetector();
  if (detector) {
    try {
      const codes = await detector.detect(videoEl);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return codes[0].rawValue;
      }
    } catch (_) {}
  }

  // 2. Hybrid jsQR passes (loaded asynchronously in background)
  const jsQR = typeof window !== 'undefined' && typeof window.jsQR === 'function' ? window.jsQR : null;
  if (!jsQR) return null;

  const minSide = Math.min(vw, vh);
  // Center square crop matching the on-screen viewfinder reticle (72% of shorter side)
  const cropSide = Math.round(minSide * 0.76);
  const cropX = Math.round((vw - cropSide) / 2);
  const cropY = Math.round((vh - cropSide) / 2);

  const pass = frameCounter % 3;
  if (pass === 0) {
    // Pass 0: High-resolution center crop (best for dense QR codes & close-up focus)
    return runJsQrPass(jsQR, videoEl, cropX, cropY, cropSide, cropSide, 760, false);
  }
  if (pass === 1) {
    // Pass 1: Contrast-enhanced grayscale center crop (best for glaring/dim phone screens)
    return runJsQrPass(jsQR, videoEl, cropX, cropY, cropSide, cropSide, 680, true);
  }
  // Pass 2: Full frame scan (best when user holds QR slightly off-center or far away)
  return runJsQrPass(jsQR, videoEl, 0, 0, vw, vh, 860, false);
}

/**
 * Multi-pass decoder for static gallery QR images (handles screenshots & camera photos).
 */
async function detectQrFromImage(imgEl) {
  const iw = imgEl.naturalWidth;
  const ih = imgEl.naturalHeight;
  if (!iw || !ih) return null;

  const detector = await getNativeBarcodeDetector();
  if (detector) {
    try {
      const codes = await detector.detect(imgEl);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return codes[0].rawValue;
      }
    } catch (_) {}
  }

  const jsQR = await ensureJsQr();
  const minSide = Math.min(iw, ih);
  const cropSide = Math.round(minSide * 0.75);
  const cropX = Math.round((iw - cropSide) / 2);
  const cropY = Math.round((ih - cropSide) / 2);

  const attempts = [
    () => runJsQrPass(jsQR, imgEl, 0, 0, iw, ih, 1000, false),
    () => runJsQrPass(jsQR, imgEl, 0, 0, iw, ih, 1600, false),
    () => runJsQrPass(jsQR, imgEl, cropX, cropY, cropSide, cropSide, 1000, false),
    () => runJsQrPass(jsQR, imgEl, 0, 0, iw, ih, 1100, true),
    () => runJsQrPass(jsQR, imgEl, cropX, cropY, cropSide, cropSide, 1000, true)
  ];

  for (const fn of attempts) {
    const found = fn();
    if (found) return found;
  }
  return null;
}

async function applyCameraZoom(level) {
  currentZoomLevel = level;
  const videoEl = document.getElementById('qr-scan-video');
  const zoomBtn = document.getElementById('btn-qr-zoom');
  if (zoomBtn) {
    zoomBtn.textContent = `확대 ${level.toFixed(1)}x`;
  }

  let appliedHardwareZoom = false;
  if (scanStream) {
    const track = scanStream.getVideoTracks()[0];
    if (track && typeof track.getCapabilities === 'function') {
      try {
        const caps = track.getCapabilities();
        if (caps.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
          const clamped = Math.max(caps.zoom.min, Math.min(caps.zoom.max, level));
          await track.applyConstraints({ advanced: [{ zoom: clamped }] });
          appliedHardwareZoom = true;
        }
      } catch (_) {}
    }
  }

  // Fallback CSS visual preview zoom if hardware zoom isn't exposed
  if (videoEl) {
    videoEl.style.transform = appliedHardwareZoom ? '' : `scale(${level})`;
  }
}

async function toggleCameraTorch() {
  if (!scanStream) return;
  const track = scanStream.getVideoTracks()[0];
  const torchBtn = document.getElementById('btn-qr-torch');
  if (!track || typeof track.getCapabilities !== 'function') return;

  try {
    const caps = track.getCapabilities();
    if (!caps.torch) {
      showToast('이 기기에서는 카메라 플래시 제어를 지원하지 않습니다.', 'info');
      return;
    }
    torchEnabled = !torchEnabled;
    await track.applyConstraints({ advanced: [{ torch: torchEnabled }] });
    if (torchBtn) {
      torchBtn.classList.toggle('is-active', torchEnabled);
      torchBtn.textContent = torchEnabled ? '라이트 ON' : '라이트';
    }
  } catch (_) {
    torchEnabled = false;
    showToast('플래시를 켤 수 없습니다.', 'warning');
  }
}

async function updateCameraToolbarCapabilities() {
  const torchBtn = document.getElementById('btn-qr-torch');
  const switchBtn = document.getElementById('btn-qr-switch-cam');
  const zoomBtn = document.getElementById('btn-qr-zoom');

  if (zoomBtn) {
    zoomBtn.textContent = `확대 ${currentZoomLevel.toFixed(1)}x`;
  }

  if (scanStream) {
    const track = scanStream.getVideoTracks()[0];
    let hasTorch = false;
    if (track && typeof track.getCapabilities === 'function') {
      try {
        const caps = track.getCapabilities();
        hasTorch = Boolean(caps.torch);
        // Enable continuous autofocus if supported (critical for Android close-up QR focus)
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
      } catch (_) {}
    }
    if (torchBtn) {
      torchBtn.style.display = hasTorch ? 'inline-flex' : 'none';
      torchBtn.classList.remove('is-active');
      torchBtn.textContent = '라이트';
    }
  }

  // Enumerate rear cameras so users on multi-lens phones can switch if ultra-wide won't focus
  if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter(d => d.kind === 'videoinput');
      availableVideoDevices = videoInputs;
      if (switchBtn) {
        switchBtn.style.display = videoInputs.length > 1 ? 'inline-flex' : 'none';
      }
    } catch (_) {}
  }
}

async function handleDetectedQrRaw(rawValue) {
  if (scanProcessingLock || !rawValue) return;
  scanProcessingLock = true;

  // Immediate tactile + visual confirmation
  try { navigator.vibrate?.(70); } catch (_) {}
  const reticle = document.getElementById('qr-scan-reticle');
  reticle?.classList.add('is-detected');

  stopQrCamera();

  const res = await registerFromSharePayload(rawValue, { source: 'qr' });
  scanProcessingLock = false;

  if (res.success || res.cancelled) {
    closeQrScanModal();
  } else {
    startQrCamera();
  }
}

async function startQrCamera(preferredDeviceId = null) {
  const videoEl = document.getElementById('qr-scan-video');
  const statusEl = document.getElementById('qr-scan-status');
  const cameraWrap = document.getElementById('qr-scan-camera-wrap');
  const toolbar = document.getElementById('qr-camera-toolbar');
  if (!videoEl) return;

  stopQrCamera();
  scanProcessingLock = false;
  currentZoomLevel = 1;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (statusEl) {
      statusEl.textContent = '이 환경에서는 실시간 카메라를 열 수 없어요. 아래 [앨범에서 QR 사진 선택]을 이용해주세요.';
    }
    if (cameraWrap) cameraWrap.style.display = 'none';
    if (toolbar) toolbar.style.display = 'none';
    return;
  }

  if (cameraWrap) cameraWrap.style.display = 'block';
  if (toolbar) toolbar.style.display = 'flex';
  if (statusEl) statusEl.textContent = '카메라를 켜는 중입니다...';

  // Always preload jsQR in parallel for hybrid scanning reliability across all phones
  ensureJsQr().catch(() => {});

  const videoConstraints = preferredDeviceId
    ? {
        deviceId: { exact: preferredDeviceId },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      }
    : {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      };

  try {
    scanStream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false
    });

    videoEl.srcObject = scanStream;
    videoEl.setAttribute('playsinline', 'true');
    await videoEl.play();

    await updateCameraToolbarCapabilities();

    // Sync currentDeviceIndex with active track
    const activeTrack = scanStream.getVideoTracks()[0];
    const activeId = activeTrack?.getSettings?.().deviceId;
    if (activeId && availableVideoDevices.length > 0) {
      const idx = availableVideoDevices.findIndex(d => d.deviceId === activeId);
      if (idx !== -1) currentDeviceIndex = idx;
    }

    isScanningActive = true;
    if (statusEl) {
      statusEl.textContent = '네모 칸 안에 QR을 비추세요. 초점이 안 맞으면 조금 떨어져 [확대 1.5x]를 눌러보세요.';
    }

    let lastFrameAt = 0;
    let frameCounter = 0;
    const scanLoop = async (ts) => {
      if (!isScanningActive) return;
      if (ts - lastFrameAt >= 130 && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        lastFrameAt = ts;
        frameCounter++;
        try {
          const detected = await detectQrFromVideoFrame(videoEl, frameCounter);
          if (detected) {
            await handleDetectedQrRaw(detected);
            return;
          }
        } catch (_) {}
      }
      if (isScanningActive) {
        scanRafId = requestAnimationFrame(scanLoop);
      }
    };

    scanRafId = requestAnimationFrame(scanLoop);
  } catch (err) {
    console.warn('Camera access failed:', err);
    if (cameraWrap) cameraWrap.style.display = 'none';
    if (toolbar) toolbar.style.display = 'none';
    if (statusEl) {
      statusEl.textContent = '카메라 권한이 거부되었거나 사용할 수 없어요. 아래 [앨범에서 QR 사진 선택]을 이용해주세요.';
    }
  }
}

async function handleQrImageFile(file) {
  if (!file) return;
  const statusEl = document.getElementById('qr-scan-status');
  if (statusEl) statusEl.textContent = '선택한 사진에서 QR 코드를 정밀 분석하고 있습니다...';

  try {
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('이미지 파일을 불러올 수 없습니다.'));
      img.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const detected = await detectQrFromImage(img);
    if (!detected) {
      if (statusEl) statusEl.textContent = '사진에서 QR 코드를 찾지 못했습니다. [QR 이미지 저장]으로 저장한 원본 이미지를 선택해보세요.';
      showToast('사진에서 QR 코드를 인식하지 못했습니다.', 'warning');
      return;
    }

    await handleDetectedQrRaw(detected);
  } catch (err) {
    console.error('QR image decode error:', err);
    showToast(`QR 사진 인식 실패: ${err.message}`, 'error');
  }
}

export function openQrScanModal() {
  const modal = document.getElementById('qr-scan-modal');
  if (!modal) return;

  modal.classList.add('is-active');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');

  startQrCamera();
}

export function closeQrScanModal() {
  stopQrCamera();
  const modal = document.getElementById('qr-scan-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

// ─────────────────────────────────────────────────────────────────────────────
// Initialization & Auto-Import from #share=... Hash
// ─────────────────────────────────────────────────────────────────────────────

let qrListenersInitialized = false;

export function initQrShare(onRegistered) {
  if (typeof onRegistered === 'function') {
    onScheduleRegisteredCallback = onRegistered;
  }
  if (qrListenersInitialized) return;
  qrListenersInitialized = true;

  const exportModal = document.getElementById('qr-export-modal');
  const scanModal = document.getElementById('qr-scan-modal');

  // Export modal actions
  document.getElementById('btn-close-qr-export')?.addEventListener('click', closeQrExportModal);
  document.getElementById('btn-done-qr-export')?.addEventListener('click', closeQrExportModal);
  exportModal?.addEventListener('click', (e) => {
    if (e.target === exportModal) closeQrExportModal();
  });

  // Tap QR frame to toggle fullscreen zoom for effortless scanning
  document.getElementById('qr-canvas-frame')?.addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('is-fullscreen');
  });

  // Toggle compact (app-only, larger modules) QR mode
  document.getElementById('btn-qr-compact-mode')?.addEventListener('click', () => {
    qrCompactMode = !qrCompactMode;
    redrawExportQr();
  });

  document.getElementById('btn-qr-copy-link')?.addEventListener('click', async () => {
    if (!lastGeneratedShareUrl) return;
    try {
      await navigator.clipboard.writeText(lastGeneratedShareUrl);
      showToast('공유 링크를 복사했습니다. 카카오톡이나 메시지로 보내보세요!', 'success');
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = lastGeneratedShareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('공유 링크를 복사했습니다.', 'success');
    }
  });

  document.getElementById('btn-qr-download-img')?.addEventListener('click', () => {
    const canvas = document.getElementById('qr-export-canvas');
    if (!canvas || canvas.width === 0) return;
    const link = document.createElement('a');
    link.download = `flyingmom-qr-${lastGeneratedMonth || 'schedule'}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('QR 이미지를 저장했습니다. 가족에게 사진으로 보내보세요!', 'success');
  });

  document.getElementById('btn-qr-native-share')?.addEventListener('click', async () => {
    if (!lastGeneratedShareUrl || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({
        title: `flying mom ${lastGeneratedMonth} 비행 일정`,
        text: `${lastGeneratedMonth} 엄마 비행 일정입니다. 링크를 누르면 바로 등록돼요!`,
        url: lastGeneratedShareUrl
      });
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        showToast('공유를 완료하지 못했습니다. 링크 복사를 이용해보세요.', 'warning');
      }
    }
  });

  // Scan modal actions
  document.getElementById('btn-close-qr-scan')?.addEventListener('click', closeQrScanModal);
  document.getElementById('btn-cancel-qr-scan')?.addEventListener('click', closeQrScanModal);
  scanModal?.addEventListener('click', (e) => {
    if (e.target === scanModal) closeQrScanModal();
  });

  // Zoom cycling (1.0x -> 1.5x -> 2.0x -> 1.0x)
  document.getElementById('btn-qr-zoom')?.addEventListener('click', () => {
    const levels = [1, 1.5, 2];
    const nextIdx = (levels.indexOf(currentZoomLevel) + 1) % levels.length;
    applyCameraZoom(levels[nextIdx]);
  });

  // Torch toggle
  document.getElementById('btn-qr-torch')?.addEventListener('click', () => {
    toggleCameraTorch();
  });

  // Switch camera lens (helpful on multi-lens Android phones)
  document.getElementById('btn-qr-switch-cam')?.addEventListener('click', () => {
    if (availableVideoDevices.length <= 1) return;
    currentDeviceIndex = (currentDeviceIndex + 1) % availableVideoDevices.length;
    const targetDevice = availableVideoDevices[currentDeviceIndex];
    startQrCamera(targetDevice.deviceId);
  });

  const qrImgInput = document.getElementById('qr-scan-file-input');
  if (qrImgInput) {
    qrImgInput.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (file) {
        await handleQrImageFile(file);
        qrImgInput.value = '';
      }
    };
  }

  // Escape key closes topmost QR modal
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const confirmModal = document.getElementById('app-confirm-modal');
    if (confirmModal && confirmModal.classList.contains('is-active')) return;
    const frame = document.getElementById('qr-canvas-frame');
    if (frame && frame.classList.contains('is-fullscreen')) {
      frame.classList.remove('is-fullscreen');
      return;
    }
    if (scanModal && scanModal.classList.contains('is-active')) {
      closeQrScanModal();
    } else if (exportModal && exportModal.classList.contains('is-active')) {
      closeQrExportModal();
    }
  });
}

/**
 * Checks window.location.hash for '#share=...' on app boot or hashchange
 * and registers the schedule automatically (for native camera QR scans & shared links).
 */
export async function checkAndImportShareHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith(SHARE_HASH_PREFIX)) return false;

  try {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  } catch (_) {}

  const res = await registerFromSharePayload(hash, { source: 'url' });
  return Boolean(res && res.success);
}
