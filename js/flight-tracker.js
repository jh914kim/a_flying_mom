/**
 * flying mom - Return D-Day Countdown & External Live Flight Tracker Links
 * Computes return-to-Korea countdown when Mom is overseas or in flight,
 * and generates direct external links to Flightradar24, FlightAware, Incheon Airport, and Google Flight Status.
 */

import { formatInTz } from './timezone.js?v=29';
import { isSkdExceptionCode } from './skd-codes.js?v=29';
import { showToast } from './ui-feedback.js?v=29';

const KOREA_TZ = 'Asia/Seoul';

const IATA_TO_ICAO = {
  KE: 'KAL',
  OZ: 'AAR',
  '7C': 'JJA',
  LJ: 'JNA',
  TW: 'TWB',
  BX: 'ABL',
  ZE: 'ESR',
  RS: 'ASV',
  YP: 'APZ',
  RF: 'EOK',
  JL: 'JAL',
  NH: 'ANA',
  AA: 'AAL',
  DL: 'DAL',
  UA: 'UAL',
  AF: 'AFR',
  LH: 'DLH',
  BA: 'BAW',
  KL: 'KLM',
  SQ: 'SIA',
  CX: 'CPA',
  EK: 'UAE',
  QR: 'QTR',
  TK: 'THY',
  QF: 'QFA',
  VN: 'HVN',
  CI: 'CAL',
  BR: 'EVA',
  MU: 'CES',
  CZ: 'CSN',
  CA: 'CCA',
  TG: 'THA',
  PR: 'PAL',
  AC: 'ACA'
};

/**
 * Parses a commercial flight number (e.g. "KE907", "KE017", "OZ106") into airline + number components.
 * Returns null for non-flight SKD duty codes (STBY, ATDO, GRD1, etc.).
 */
export function parseTrackableFlightNumber(rawFlightNumber) {
  if (!rawFlightNumber || typeof rawFlightNumber !== 'string') return null;
  const cleaned = rawFlightNumber.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned || isSkdExceptionCode(cleaned)) return null;

  const match = cleaned.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])0*(\d{1,4})([A-Z]?)$/);
  if (!match) return null;

  const airlineIata = match[1];
  const numberNoZero = match[2];
  const suffix = match[3] || '';
  const airlineIcao = IATA_TO_ICAO[airlineIata] || airlineIata;

  return {
    raw: cleaned,
    display: cleaned,
    airlineIata,
    airlineIcao,
    numberNoZero,
    suffix,
    fr24Slug: `${airlineIata.toLowerCase()}${numberNoZero}${suffix.toLowerCase()}`,
    flightAwareSlug: `${airlineIcao}${numberNoZero}${suffix}`
  };
}

/**
 * Builds direct external flight tracking URLs for a given flight number.
 */
export function buildFlightTrackerLinks(flightNumber, meta = {}) {
  const parsed = parseTrackableFlightNumber(flightNumber);
  if (!parsed) return null;

  const toCode = String(meta.to || '').trim().toUpperCase();
  const fromCode = String(meta.from || '').trim().toUpperCase();
  const isArrivingIcn = toCode === 'ICN';
  const icnUrl = isArrivingIcn
    ? 'https://www.airport.kr/ap_ko/872/subview.do'
    : 'https://www.airport.kr/ap_ko/869/subview.do';
  const icnSublabel = isArrivingIcn
    ? '인천공항 도착 터미널·게이트·수하물 확인'
    : (fromCode === 'ICN'
      ? '인천공항 출발 터미널·탑승구·지연 확인'
      : '인천공항 공식 출도착 운항정보 조회');

  return {
    parsed,
    links: [
      {
        id: 'fr24',
        name: 'Flightradar24',
        subtitle: '실시간 비행기 위치 · 고도 · 항로 추적',
        icon: '📡',
        url: `https://www.flightradar24.com/data/flights/${encodeURIComponent(parsed.fr24Slug)}`
      },
      {
        id: 'flightaware',
        name: 'FlightAware',
        subtitle: '실시간 운항 상태 · 지연 · 예상 도착 시각',
        icon: '🛫',
        url: `https://www.flightaware.com/live/flight/${encodeURIComponent(parsed.flightAwareSlug)}`
      },
      {
        id: 'icn',
        name: isArrivingIcn ? '인천공항 도착 조회' : '인천공항 출도착 조회',
        subtitle: icnSublabel,
        icon: '🏢',
        url: icnUrl
      },
      {
        id: 'google',
        name: '구글 실시간 항공편 검색',
        subtitle: '게이트 · 터미널 · 지연 여부 빠른 요약',
        icon: '🔍',
        url: `https://www.google.com/search?q=${encodeURIComponent(`${parsed.display} 항공편`)}`
      }
    ]
  };
}

/**
 * Computes return-to-Korea D-Day & countdown when Mom is overseas or in flight.
 * Returns null if not currently away on a journey with a known return flight.
 */
export function computeReturnCountdown(journeyRes, statusData, now = new Date()) {
  if (!journeyRes || journeyRes.type !== 'CURRENT_JOURNEY' || !journeyRes.journey) {
    return null;
  }
  const status = statusData?.status;
  if (status !== 'OVERSEAS_STAY' && status !== 'IN_FLIGHT') {
    return null;
  }

  const journey = journeyRes.journey;
  if (!journey.hasReturnFlight || !journey.endUtc) {
    return null;
  }

  const nowTs = now.getTime();
  const returnTs = journey.endUtc.getTime();
  const remainingMs = returnTs - nowTs;
  if (remainingMs <= 0) {
    return null;
  }

  // KST calendar day difference for D-Day label
  const nowKstDate = formatInTz(now, KOREA_TZ, { formatType: 'iso' }).slice(0, 10);
  const retKstDate = formatInTz(journey.endUtc, KOREA_TZ, { formatType: 'iso' }).slice(0, 10);
  const nowDayMs = Date.UTC(
    Number(nowKstDate.slice(0, 4)),
    Number(nowKstDate.slice(5, 7)) - 1,
    Number(nowKstDate.slice(8, 10))
  );
  const retDayMs = Date.UTC(
    Number(retKstDate.slice(0, 4)),
    Number(retKstDate.slice(5, 7)) - 1,
    Number(retKstDate.slice(8, 10))
  );
  const dayDiff = Math.max(0, Math.round((retDayMs - nowDayMs) / (1000 * 60 * 60 * 24)));
  const dDayLabel = dayDiff === 0 ? 'D-Day' : `D-${dayDiff}`;

  // Human-friendly remaining duration
  const totalMinutes = Math.max(1, Math.round(remainingMs / (1000 * 60)));
  const totalHours = Math.floor(totalMinutes / 60);
  const remMins = totalMinutes % 60;

  let remainingLabel = '';
  if (totalHours >= 24) {
    const roundedHours = Math.round(remainingMs / (1000 * 60 * 60));
    remainingLabel = `약 ${roundedHours}시간`;
  } else if (totalHours > 0 && remMins > 0) {
    remainingLabel = `약 ${totalHours}시간 ${remMins}분`;
  } else if (totalHours > 0) {
    remainingLabel = `약 ${totalHours}시간`;
  } else {
    remainingLabel = `약 ${remMins}분`;
  }

  const lastFlight = Array.isArray(journey.flights) && journey.flights.length > 0
    ? journey.flights[journey.flights.length - 1]
    : null;

  return {
    dDayLabel,
    dayDiff,
    remainingMs,
    remainingLabel,
    text: `엄마 귀국까지 ${dDayLabel} (${remainingLabel})`,
    shortText: `귀국 ${dDayLabel} · ${remainingLabel}`,
    arrKstFormatted: journey.arrKstFormatted,
    returnFlightNumber: lastFlight?.number || null,
    returnFlightFrom: lastFlight?.from || '',
    returnFlightTo: lastFlight?.to || ''
  };
}

/**
 * Renders clickable flight number chip(s) HTML for a list of flight objects or strings.
 * Non-trackable SKD duty codes are rendered as plain text spans.
 */
export function renderFlightNumberChipsHtml(items) {
  if (!Array.isArray(items) || items.length === 0) return '';

  const seen = new Set();
  const chips = [];
  for (const item of items) {
    const num = typeof item === 'string' ? item : item?.number;
    if (!num) continue;
    const cleanNum = String(num).trim().toUpperCase();
    const from = typeof item === 'object' ? (item.from || '') : '';
    const to = typeof item === 'object' ? (item.to || '') : '';
    const key = `${cleanNum}|${from}|${to}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const parsed = parseTrackableFlightNumber(cleanNum);
    if (!parsed) {
      chips.push(`<span class="flight-code-plain">${cleanNum}</span>`);
    } else {
      const routeAttr = from && to ? `data-track-route="${from}→${to}"` : '';
      chips.push(
        `<button type="button" class="flight-track-chip" data-track-flight="${parsed.display}" data-track-from="${from}" data-track-to="${to}" ${routeAttr} title="${parsed.display} 실시간 운항 정보 보기">${parsed.display}<span class="flight-track-chip-arrow" aria-hidden="true">↗</span></button>`
      );
    }
  }

  return chips.join('');
}

let modalBound = false;
let currentModalFlightNumber = '';

export function closeFlightTrackerModal() {
  const modal = document.getElementById('flight-tracker-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

export function openFlightTrackerModal(flightNumber, meta = {}) {
  const built = buildFlightTrackerLinks(flightNumber, meta);
  if (!built) {
    showToast('실시간 추적을 지원하지 않는 일정 코드입니다.', 'info');
    return;
  }

  initFlightTrackerModal();

  const modal = document.getElementById('flight-tracker-modal');
  const titleEl = document.getElementById('flight-tracker-title');
  const subtitleEl = document.getElementById('flight-tracker-subtitle');
  const listEl = document.getElementById('flight-tracker-links');
  if (!modal || !listEl) return;

  currentModalFlightNumber = built.parsed.display;
  const routeText = meta.route || (meta.from && meta.to ? `${meta.from} → ${meta.to}` : '');

  if (titleEl) {
    titleEl.textContent = `✈️ ${built.parsed.display} 실시간 운항 추적`;
  }
  if (subtitleEl) {
    subtitleEl.textContent = routeText
      ? `${routeText} · 지연, 게이트, 실시간 비행 위치를 외부 사이트에서 바로 확인합니다.`
      : '지연, 게이트, 실시간 비행 위치를 외부 사이트에서 바로 확인합니다.';
  }

  listEl.innerHTML = built.links.map(link => `
    <a class="flight-tracker-link-card" href="${link.url}" target="_blank" rel="noopener noreferrer">
      <span class="flight-tracker-link-icon" aria-hidden="true">${link.icon}</span>
      <span class="flight-tracker-link-body">
        <strong class="flight-tracker-link-name">${link.name}</strong>
        <span class="flight-tracker-link-sub">${link.subtitle}</span>
      </span>
      <span class="flight-tracker-link-ext" aria-hidden="true">↗</span>
    </a>
  `).join('');

  modal.classList.add('is-active');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');
}

/**
 * Binds global delegated click listener for [data-track-flight] chips and modal close/copy buttons.
 */
export function initFlightTrackerModal() {
  if (modalBound) return;
  modalBound = true;

  const modal = document.getElementById('flight-tracker-modal');
  document.getElementById('btn-close-flight-tracker')?.addEventListener('click', closeFlightTrackerModal);
  document.getElementById('btn-done-flight-tracker')?.addEventListener('click', closeFlightTrackerModal);
  document.getElementById('btn-copy-flight-number')?.addEventListener('click', async () => {
    if (!currentModalFlightNumber) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(currentModalFlightNumber);
      } else {
        const ta = document.createElement('textarea');
        ta.value = currentModalFlightNumber;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(`편명 ${currentModalFlightNumber} 복사 완료! 공항 조회창에 바로 붙여넣으세요.`, 'success');
    } catch (_) {
      showToast(`편명: ${currentModalFlightNumber}`, 'info');
    }
  });

  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeFlightTrackerModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.classList.contains('is-active')) {
      closeFlightTrackerModal();
    }
  });

  // Global delegated click handler for any flight tracking chip across Status, Journey, and Calendar cards
  document.addEventListener('click', (e) => {
    const chip = e.target.closest?.('[data-track-flight]');
    if (!chip) return;
    e.preventDefault();
    e.stopPropagation();
    const num = chip.getAttribute('data-track-flight');
    const from = chip.getAttribute('data-track-from') || '';
    const to = chip.getAttribute('data-track-to') || '';
    const route = chip.getAttribute('data-track-route') || '';
    openFlightTrackerModal(num, { from, to, route });
  });
}
