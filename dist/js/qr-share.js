/**
 * flying mom - QR Code Schedule Share & Instant Scan Registration Module
 *
 * Zero-backend family schedule sharing:
 * - Compact schedule serialization + Deflate-raw compression + Base64URL encoding
 * - Generates scannable URL QR codes (#share=...) readable by both native phone cameras
 *   and the built-in in-app QR scanner (camera stream + gallery QR image)
 * - Instantly validates and registers schedules upon scan or shared link open
 */

import { saveMonthSchedule, getMonthSchedule, validateMonthSchedule } from './storage.js?v=18';
import { showToast, showConfirm } from './ui-feedback.js?v=18';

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
// Compact Encoding / Compression / Decoding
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
  // iso: 'YYYY-MM-DDTHH:mm'
  const clean = String(iso || '').trim();
  if (clean.startsWith(`${monthStr}-`) && clean.length === 16) {
    // Same month -> 'DDHHmm' (6 chars)
    return clean.slice(8, 10) + clean.slice(11, 13) + clean.slice(14, 16);
  }
  // Cross-month -> 'YYYYMMDDHHmm' (12 chars)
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
 * Serializes and compresses a monthly schedule bundle into a compact token ('z:...' or 'p:...').
 */
export async function encodeScheduleToShareToken(schedule) {
  const month = String(schedule.month || '').trim();
  const compact = {
    v: 1,
    m: month,
    h: String(schedule.home || 'ICN').trim().toUpperCase(),
    b: schedule.timeBasis === 'korea' ? 'k' : 'l',
    f: (schedule.flights || []).map(f => [
      String(f.number || '').trim().toUpperCase(),
      String(f.from || '').trim().toUpperCase(),
      String(f.to || '').trim().toUpperCase(),
      packDateTime(f.departure, month),
      packDateTime(f.arrival, month)
    ])
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(compact));
  try {
    const compressed = await deflateRaw(jsonBytes);
    if (compressed && compressed.length < jsonBytes.length) {
      return `z:${bytesToBase64Url(compressed)}`;
    }
  } catch (_) {}

  return `p:${bytesToBase64Url(jsonBytes)}`;
}

/**
 * Extracts and decodes a schedule object from a full share URL, hash, or raw token.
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
  // Strip any trailing query/fragment noise
  token = decodeURIComponent(token.split('&')[0].trim());

  let jsonBytes;
  if (token.startsWith('z:')) {
    const compressed = base64UrlToBytes(token.slice(2));
    jsonBytes = await inflateRaw(compressed);
  } else if (token.startsWith('p:')) {
    jsonBytes = base64UrlToBytes(token.slice(2));
  } else {
    throw new Error('flying mom 비행 일정 QR 코드가 아닙니다.');
  }

  const compact = JSON.parse(new TextDecoder().decode(jsonBytes));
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
// QR Canvas Renderer
// ─────────────────────────────────────────────────────────────────────────────

function renderQrToCanvas(qrcodeFactory, payloadText, canvasEl) {
  // Auto-select smallest QR version (0) with ECC Level 'L' for maximum capacity & scan clarity
  const qr = qrcodeFactory(0, 'L');
  qr.addData(payloadText, 'Byte');
  qr.make();

  const moduleCount = qr.getModuleCount();
  const quietZone = 4;
  const totalModules = moduleCount + quietZone * 2;
  const targetPx = 320;
  const cellSize = Math.max(3, Math.floor(targetPx / totalModules));
  const size = totalModules * cellSize;

  canvasEl.width = size;
  canvasEl.height = size;
  const ctx = canvasEl.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#111827';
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

  // If the target month already has flights, ask before overwriting; otherwise register immediately!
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
// QR Export Modal Controller (등록된 사람: QR 생성)
// ─────────────────────────────────────────────────────────────────────────────

let lastGeneratedShareUrl = '';
let lastGeneratedMonth = '';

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

  modal.classList.add('is-active');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');

  try {
    const { url, token } = await buildShareUrl(schedule);
    lastGeneratedShareUrl = url;
    lastGeneratedMonth = schedule.month;

    // Show Web Share button only on supported devices
    if (shareBtn) {
      shareBtn.style.display = typeof navigator.share === 'function' ? 'inline-flex' : 'none';
    }

    const qrcodeFactory = await ensureQrGenerator();
    // Standard QR Byte capacity max is ~2953 bytes (Version 40-L). Prefer full URL; fallback to raw token if URL is too long.
    let qrPayload = url;
    let payloadNote = '아이 폰 기본 카메라나 앱의 [QR 스캔 등록]으로 찍으면 바로 등록됩니다.';
    if (new TextEncoder().encode(url).length > 2600) {
      qrPayload = token;
      payloadNote = '일정이 많아 앱 전용 압축 QR로 생성했습니다. 앱의 [QR 스캔 등록]으로 찍어주세요.';
    }

    renderQrToCanvas(qrcodeFactory, qrPayload, canvas);
    if (canvas) canvas.style.display = 'block';
    if (statusEl) {
      statusEl.textContent = payloadNote;
      statusEl.style.display = 'block';
    }
  } catch (err) {
    console.error('QR generation error:', err);
    if (statusEl) {
      statusEl.textContent = `QR 생성 실패: ${err.message}`;
    }
    showToast(`QR 코드 생성 실패: ${err.message}`, 'error', 4500);
  }
}

export function closeQrExportModal() {
  const modal = document.getElementById('qr-export-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

// ─────────────────────────────────────────────────────────────────────────────
// QR Scanner Modal Controller (등록할 사람: 카메라 & 사진 QR 인식)
// ─────────────────────────────────────────────────────────────────────────────

let scanStream = null;
let scanRafId = null;
let isScanningActive = false;
let barcodeDetectorInstance = null;
let scanProcessingLock = false;

function stopQrCamera() {
  isScanningActive = false;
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
  }
}

async function detectQrFromSource(sourceEl, width, height) {
  // 1. Native BarcodeDetector (Android Chrome / Edge)
  if ('BarcodeDetector' in window) {
    try {
      if (!barcodeDetectorInstance) {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (formats.includes('qr_code')) {
          barcodeDetectorInstance = new window.BarcodeDetector({ formats: ['qr_code'] });
        }
      }
      if (barcodeDetectorInstance) {
        const codes = await barcodeDetectorInstance.detect(sourceEl);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          return codes[0].rawValue;
        }
      }
    } catch (_) {}
  }

  // 2. Universal jsQR fallback (iOS Safari, Firefox, Desktop)
  const jsQR = await ensureJsQr();
  const canvas = document.getElementById('qr-scan-hidden-canvas') || document.createElement('canvas');
  const maxDim = 900;
  const scale = Math.min(1, maxDim / Math.max(width, height, 1));
  const cw = Math.max(1, Math.round(width * scale));
  const ch = Math.max(1, Math.round(height * scale));
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceEl, 0, 0, cw, ch);
  const imgData = ctx.getImageData(0, 0, cw, ch);
  const code = jsQR(imgData.data, cw, ch, { inversionAttempts: 'attemptBoth' });
  return code && code.data ? code.data : null;
}

async function handleDetectedQrRaw(rawValue) {
  if (scanProcessingLock || !rawValue) return;
  scanProcessingLock = true;
  stopQrCamera();

  const res = await registerFromSharePayload(rawValue, { source: 'qr' });
  scanProcessingLock = false;

  if (res.success || res.cancelled) {
    closeQrScanModal();
  } else {
    // Keep modal open and let user retry
    startQrCamera();
  }
}

async function startQrCamera() {
  const videoEl = document.getElementById('qr-scan-video');
  const statusEl = document.getElementById('qr-scan-status');
  const cameraWrap = document.getElementById('qr-scan-camera-wrap');
  if (!videoEl) return;

  stopQrCamera();
  scanProcessingLock = false;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (statusEl) {
      statusEl.textContent = '이 환경에서는 실시간 카메라를 열 수 없어요. 아래 [앨범에서 QR 사진 선택]을 이용해주세요.';
    }
    if (cameraWrap) cameraWrap.style.display = 'none';
    return;
  }

  if (cameraWrap) cameraWrap.style.display = 'block';
  if (statusEl) statusEl.textContent = '카메라를 켜는 중입니다...';

  try {
    // Preload jsQR if native BarcodeDetector is unavailable (e.g. iOS Safari)
    if (!('BarcodeDetector' in window)) {
      ensureJsQr().catch(() => {});
    }

    scanStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    videoEl.srcObject = scanStream;
    videoEl.setAttribute('playsinline', 'true');
    await videoEl.play();

    isScanningActive = true;
    if (statusEl) statusEl.textContent = '네모 칸 안에 QR 코드를 비추면 자동으로 등록됩니다.';

    let lastFrameAt = 0;
    const scanLoop = async (ts) => {
      if (!isScanningActive) return;
      if (ts - lastFrameAt >= 180 && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        lastFrameAt = ts;
        try {
          const detected = await detectQrFromSource(videoEl, videoEl.videoWidth, videoEl.videoHeight);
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
    if (statusEl) {
      statusEl.textContent = '카메라 권한이 거부되었거나 사용할 수 없어요. 아래 [앨범에서 QR 사진 선택] 또는 링크 붙여넣기를 이용해주세요.';
    }
  }
}

async function handleQrImageFile(file) {
  if (!file) return;
  const statusEl = document.getElementById('qr-scan-status');
  if (statusEl) statusEl.textContent = '선택한 사진에서 QR 코드를 읽고 있습니다...';

  try {
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('이미지 파일을 불러올 수 없습니다.'));
      img.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const detected = await detectQrFromSource(img, img.naturalWidth, img.naturalHeight);
    if (!detected) {
      if (statusEl) statusEl.textContent = '사진에서 QR 코드를 찾지 못했습니다. 선명한 QR 이미지를 선택해주세요.';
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

  // Immediately clear hash from URL bar to avoid re-importing on refresh
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  } catch (_) {}

  const res = await registerFromSharePayload(hash, { source: 'url' });
  return Boolean(res && res.success);
}
