/**
 * flying mom - Mom's Flight Passport (엄마의 비행 여권)
 *
 * Pure client-side analytics & interactive visited-world map:
 * - Monthly / Yearly / All-Time flight KPIs (flights, hours, distance km, Earth laps)
 * - Home vs. Overseas stay day ratio bar
 * - Real OpenFreeMap + MapLibre GL + Leaflet interactive world map (identical crisp engine as main map)
 *   with Great Circle routes, flag pins, world-wrap Pacific support, and zoom/pan controls
 * - Visited City Passport Stamps with country flags, local greetings, time difference & live local time
 */

import { getSavedMonths } from './storage.js?v=24';
import { getAirport, isKoreaBase, calculateDistanceKm, getHomeBase } from './airports.js?v=24';
import { getSortedFlightTimeline, generateGreatCirclePath } from './location-engine.js?v=24';
import { extractJourneys } from './journey.js?v=24';
import { formatInTz, formatTzDateTime } from './timezone.js';
import { isSkdExceptionCode } from './skd-codes.js?v=24';
import { loadMapLibraries } from './map.js?v=24';
import { CUSTOM_MAP_STYLE } from './map-style.js';
import { NATURAL_EARTH_WORLD } from './natural-earth.js';
import { getCurrentThemeConfig, onThemeChange } from './theme.js';

const KOREA_TZ = 'Asia/Seoul';
const EARTH_CIRCUMFERENCE_KM = 40075;
const ICN_COORDS = { lat: 37.4602, lng: 126.4407 };

/**
 * Country -> Flag Emoji & Kid-Friendly Local Greeting Dictionary
 */
const COUNTRY_CULTURE_MAP = {
  '대한민국': { flag: '🇰🇷', native: '안녕하세요!', pron: '안녕하세요', meaning: '반가운 우리 집' },
  '일본': { flag: '🇯🇵', native: 'こんにちは!', pron: '곤니치와', meaning: '안녕하세요' },
  '중국': { flag: '🇨🇳', native: '你好!', pron: '니하오', meaning: '안녕하세요' },
  '홍콩': { flag: '🇭🇰', native: '你好!', pron: '네이호우', meaning: '안녕하세요' },
  '마카오': { flag: '🇲🇴', native: '你好!', pron: '네이호우', meaning: '안녕하세요' },
  '대만': { flag: '🇹🇼', native: '你好!', pron: '니하오', meaning: '안녕하세요' },
  '태국': { flag: '🇹🇭', native: 'สวัสดี!', pron: '싸와디', meaning: '안녕하세요' },
  '베트남': { flag: '🇻🇳', native: 'Xin chào!', pron: '신짜오', meaning: '안녕하세요' },
  '싱가포르': { flag: '🇸🇬', native: 'Hello!', pron: '헬로', meaning: '안녕하세요' },
  '말레이시아': { flag: '🇲🇾', native: 'Selamat pagi!', pron: '슬라맛 빠기', meaning: '좋은 아침이에요' },
  '필리핀': { flag: '🇵🇭', native: 'Kumusta!', pron: '꾸무스타', meaning: '안녕하세요' },
  '인도네시아': { flag: '🇮🇩', native: 'Halo!', pron: '할로', meaning: '안녕하세요' },
  '라오스': { flag: '🇱🇦', native: 'Sabaidee!', pron: '사바이디', meaning: '안녕하세요' },
  '캄보디아': { flag: '🇰🇭', native: 'Choum reap suor!', pron: '쭘립쑤어', meaning: '안녕하세요' },
  '몽골': { flag: '🇲🇳', native: 'Сайн байна уу!', pron: '사인 바이노', meaning: '안녕하세요' },
  '인도': { flag: '🇮🇳', native: 'Namaste!', pron: '나마스테', meaning: '안녕하세요' },
  '네팔': { flag: '🇳🇵', native: 'Namaste!', pron: '나마스테', meaning: '안녕하세요' },
  '우즈베키스탄': { flag: '🇺🇿', native: 'Salom!', pron: '살롬', meaning: '안녕하세요' },
  '카자흐스탄': { flag: '🇰🇿', native: 'Сәлем!', pron: '살렘', meaning: '안녕하세요' },
  '미국': { flag: '🇺🇸', native: 'Hello!', pron: '헬로', meaning: '안녕하세요' },
  '캐나다': { flag: '🇨🇦', native: 'Hello! / Bonjour!', pron: '헬로 · 봉주르', meaning: '안녕하세요' },
  '멕시코': { flag: '🇲🇽', native: '¡Hola!', pron: '올라', meaning: '안녕하세요' },
  '브라질': { flag: '🇧🇷', native: 'Olá!', pron: '올라', meaning: '안녕하세요' },
  '영국': { flag: '🇬🇧', native: 'Hello!', pron: '헬로', meaning: '안녕하세요' },
  '프랑스': { flag: '🇫🇷', native: 'Bonjour!', pron: '봉주르', meaning: '안녕하세요' },
  '독일': { flag: '🇩🇪', native: 'Hallo!', pron: '할로', meaning: '안녕하세요' },
  '이탈리아': { flag: '🇮🇹', native: 'Ciao!', pron: '차오', meaning: '안녕!' },
  '스페인': { flag: '🇪🇸', native: '¡Hola!', pron: '올라', meaning: '안녕하세요' },
  '포르투갈': { flag: '🇵🇹', native: 'Olá!', pron: '올라', meaning: '안녕하세요' },
  '네덜란드': { flag: '🇳🇱', native: 'Hallo!', pron: '할로', meaning: '안녕하세요' },
  '스위스': { flag: '🇨🇭', native: 'Grüezi!', pron: '그뤼에치', meaning: '안녕하세요' },
  '오스트리아': { flag: '🇦🇹', native: 'Servus!', pron: '제어부스', meaning: '안녕하세요' },
  '체코': { flag: '🇨🇿', native: 'Ahoj!', pron: '아호이', meaning: '안녕!' },
  '헝가리': { flag: '🇭🇺', native: 'Szia!', pron: '시어', meaning: '안녕!' },
  '폴란드': { flag: '🇵🇱', native: 'Cześć!', pron: '체시치', meaning: '안녕!' },
  '튀르키예': { flag: '🇹🇷', native: 'Merhaba!', pron: '메르하바', meaning: '안녕하세요' },
  '터키': { flag: '🇹🇷', native: 'Merhaba!', pron: '메르하바', meaning: '안녕하세요' },
  '그리스': { flag: '🇬🇷', native: 'Yassas!', pron: '야사스', meaning: '안녕하세요' },
  '핀란드': { flag: '🇫🇮', native: 'Moi!', pron: '모이', meaning: '안녕!' },
  '노르웨이': { flag: '🇳🇴', native: 'Hei!', pron: '헤이', meaning: '안녕!' },
  '스웨덴': { flag: '🇸🇪', native: 'Hej!', pron: '헤이', meaning: '안녕!' },
  '덴마크': { flag: '🇩🇰', native: 'Hej!', pron: '하이', meaning: '안녕!' },
  '러시아': { flag: '🇷🇺', native: 'Привет!', pron: '프리벳', meaning: '안녕!' },
  '아랍에미리트': { flag: '🇦🇪', native: 'Marhaba!', pron: '마르하바', meaning: '안녕하세요' },
  '카타르': { flag: '🇶🇦', native: 'Marhaba!', pron: '마르하바', meaning: '안녕하세요' },
  '사우디아라비아': { flag: '🇸🇦', native: 'Marhaba!', pron: '마르하바', meaning: '안녕하세요' },
  '이스라엘': { flag: '🇮🇱', native: 'Shalom!', pron: '샬롬', meaning: '안녕하세요' },
  '이집트': { flag: '🇪🇬', native: 'Ahlan!', pron: '아흘란', meaning: '안녕하세요' },
  '에티오피아': { flag: '🇪🇹', native: 'Selam!', pron: '셀람', meaning: '안녕하세요' },
  '남아프리카공화국': { flag: '🇿🇦', native: 'Sawubona!', pron: '사우보나', meaning: '안녕하세요' },
  '호주': { flag: '🇦🇺', native: "G'day!", pron: '그데이', meaning: '좋은 하루!' },
  '오스트레일리아': { flag: '🇦🇺', native: "G'day!", pron: '그데이', meaning: '좋은 하루!' },
  '뉴질랜드': { flag: '🇳🇿', native: 'Kia ora!', pron: '키아 오라', meaning: '안녕하세요' },
  '괌': { flag: '🇬🇺', native: 'Hafa Adai!', pron: '하파 아데이', meaning: '안녕하세요' },
  '사이판': { flag: '🇲🇵', native: 'Hafa Adai!', pron: '하파 아데이', meaning: '안녕하세요' },
  '북마리아나제도': { flag: '🇲🇵', native: 'Hafa Adai!', pron: '하파 아데이', meaning: '안녕하세요' },
  '피지': { flag: '🇫🇯', native: 'Bula!', pron: '불라', meaning: '안녕하세요' }
};

// Special city overrides (e.g. Hawaii -> Aloha!)
const CITY_CULTURE_OVERRIDES = {
  HNL: { flag: '🌺', native: 'Aloha!', pron: '알로하', meaning: '하와이 인사' },
  OGG: { flag: '🌺', native: 'Aloha!', pron: '알로하', meaning: '하와이 인사' },
  GUM: { flag: '🇬🇺', native: 'Hafa Adai!', pron: '하파 아데이', meaning: '괌 인사' },
  SPN: { flag: '🇲🇵', native: 'Hafa Adai!', pron: '하파 아데이', meaning: '사이판 인사' },
  CJU: { flag: '🍊', native: '혼저옵서예!', pron: '혼저옵서예', meaning: '제주 인사' }
};

export function getCountryCulture(country, airportCode = '') {
  const code = String(airportCode || '').toUpperCase();
  if (CITY_CULTURE_OVERRIDES[code]) {
    return CITY_CULTURE_OVERRIDES[code];
  }
  const key = String(country || '').trim();
  if (COUNTRY_CULTURE_MAP[key]) {
    return COUNTRY_CULTURE_MAP[key];
  }
  return { flag: '🌍', native: 'Hello!', pron: '헬로', meaning: '반가워요' };
}

/**
 * Computes timezone hour offset difference relative to Korea (Asia/Seoul) at `now`.
 * Positive = ahead of Korea, Negative = behind Korea (e.g. London winter = -9).
 */
export function getTzOffsetDiffFromKorea(targetTz, now = new Date()) {
  if (!targetTz || targetTz === KOREA_TZ) {
    return { diffHours: 0, text: '시차 없음' };
  }
  try {
    const getOffsetMinutes = (tz) => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(now);
      const m = {};
      for (const p of parts) {
        if (p.type !== 'literal') m[p.type] = parseInt(p.value, 10);
      }
      const asUtc = Date.UTC(m.year, m.month - 1, m.day, m.hour, m.minute);
      const actualUtcMin = Math.floor(now.getTime() / 60000) * 60000;
      return Math.round((asUtc - actualUtcMin) / 60000);
    };

    const diffMin = getOffsetMinutes(targetTz) - getOffsetMinutes(KOREA_TZ);
    const diffHours = Math.round((diffMin / 60) * 2) / 2;

    if (diffHours === 0) {
      return { diffHours: 0, text: '시차 없음' };
    }
    const absH = Math.abs(diffHours);
    const labelH = Number.isInteger(absH) ? `${absH}시간` : `${Math.floor(absH)}시간 30분`;
    return {
      diffHours,
      text: diffHours < 0 ? `한국보다 ${labelH} 느림` : `한국보다 ${labelH} 빠름`
    };
  } catch (_) {
    return { diffHours: 0, text: '시차 정보 없음' };
  }
}

/**
 * Formats total minutes into Korean hours/minutes string
 */
function formatTotalDuration(totalMinutes) {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

/**
 * Pure computation of flight report & visited city collection for a given scope.
 * @param {{ scope?: 'month'|'year'|'all', targetMonth?: string|null, targetYear?: string|null, now?: Date }} options
 */
export function computeFlightReport(options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const scope = ['month', 'year', 'all'].includes(options.scope) ? options.scope : 'month';

  const nowKstIso = formatInTz(now, KOREA_TZ, { formatType: 'iso' });
  const currentKstMonth = nowKstIso.slice(0, 7);
  const currentKstYear = nowKstIso.slice(0, 4);

  const savedMonths = getSavedMonths();
  const savedYears = Array.from(new Set(savedMonths.map(m => m.slice(0, 4)))).sort();

  const targetMonth = options.targetMonth || currentKstMonth;
  const targetYear = options.targetYear || currentKstYear;

  let matchedMonths = [];
  if (scope === 'month') {
    matchedMonths = savedMonths.includes(targetMonth) ? [targetMonth] : [];
  } else if (scope === 'year') {
    matchedMonths = savedMonths.filter(m => m.startsWith(`${targetYear}-`));
  } else {
    matchedMonths = [...savedMonths];
  }

  const allTimeline = getSortedFlightTimeline();
  const realFlights = allTimeline.filter(f => {
    if (isSkdExceptionCode(f.number)) return false;
    const depKstMonth = formatInTz(f.depUtc, KOREA_TZ, { formatType: 'iso' }).slice(0, 7);
    if (scope === 'month') {
      return f.month === targetMonth || depKstMonth === targetMonth;
    }
    if (scope === 'year') {
      return (f.month && f.month.startsWith(`${targetYear}-`)) || depKstMonth.startsWith(`${targetYear}-`);
    }
    return true;
  });

  // Deduplicate flights across month boundaries
  const seenFlightKeys = new Set();
  const flights = [];
  for (const f of realFlights) {
    const key = `${f.number}|${f.from}|${f.to}|${f.departure}`;
    if (!seenFlightKeys.has(key)) {
      seenFlightKeys.add(key);
      flights.push(f);
    }
  }

  const nowTs = now.getTime();
  let totalMinutes = 0;
  let totalDistanceKm = 0;
  let internationalFlights = 0;
  let domesticFlights = 0;
  let completedFlights = 0;
  let plannedFlights = 0;

  const cityMap = new Map();
  const overseasCountrySet = new Set();
  const visitedOverseasCountrySet = new Set();

  for (const f of flights) {
    const depAp = f.depAirport || getAirport(f.from);
    const arrAp = f.arrAirport || getAirport(f.to);
    const isCompletedFlight = f.arrUtc.getTime() <= nowTs;

    if (isCompletedFlight) completedFlights++;
    else plannedFlights++;

    const durMs = f.arrUtc.getTime() - f.depUtc.getTime();
    if (durMs > 0 && durMs <= 24 * 60 * 60 * 1000) {
      totalMinutes += durMs / 60000;
    }

    if (depAp && arrAp) {
      totalDistanceKm += calculateDistanceKm(depAp.lat, depAp.lng, arrAp.lat, arrAp.lng);
    }

    const fromKr = isKoreaBase(f.from) || (depAp && depAp.country === '대한민국');
    const toKr = isKoreaBase(f.to) || (arrAp && arrAp.country === '대한민국');
    if (fromKr && toKr) {
      domesticFlights++;
    } else {
      internationalFlights++;
    }

    // Track visited & planned destination cities (exclude home bases ICN/GMP)
    if (arrAp && !isKoreaBase(arrAp.code)) {
      const code = arrAp.code.toUpperCase();
      const cityName = arrAp.city.split('/')[0].trim();
      const country = arrAp.country || '';
      const arrKstDate = formatInTz(f.arrUtc, KOREA_TZ, { formatType: 'iso' }).slice(0, 10);

      if (country && country !== '대한민국') {
        overseasCountrySet.add(country);
        if (isCompletedFlight) {
          visitedOverseasCountrySet.add(country);
        }
      }

      if (!cityMap.has(code)) {
        const culture = getCountryCulture(country, code);
        const tzInfo = getTzOffsetDiffFromKorea(arrAp.tz, now);
        const localNow = formatTzDateTime(now, arrAp.tz || KOREA_TZ);
        const distFromSeoul = Math.round(calculateDistanceKm(ICN_COORDS.lat, ICN_COORDS.lng, arrAp.lat, arrAp.lng));

        cityMap.set(code, {
          code,
          city: cityName,
          fullCity: arrAp.city,
          country,
          countryEn: arrAp.countryEn || '',
          lat: arrAp.lat,
          lng: arrAp.lng,
          tz: arrAp.tz || KOREA_TZ,
          flag: culture.flag,
          greeting: culture,
          visitCount: 0,
          completedCount: 0,
          plannedCount: 0,
          isPlannedOnly: true,
          lastVisitedDate: arrKstDate,
          lastCompletedDate: null,
          nextPlannedDate: null,
          distanceFromSeoulKm: distFromSeoul,
          tzDiffHours: tzInfo.diffHours,
          tzDiffText: tzInfo.text,
          localTimeStr: localNow.timeStr,
          isDomestic: country === '대한민국'
        });
      }

      const entry = cityMap.get(code);
      entry.visitCount += 1;
      if (isCompletedFlight) {
        entry.completedCount += 1;
        entry.isPlannedOnly = false;
        if (!entry.lastCompletedDate || arrKstDate > entry.lastCompletedDate) {
          entry.lastCompletedDate = arrKstDate;
        }
      } else {
        entry.plannedCount += 1;
        if (!entry.nextPlannedDate || arrKstDate < entry.nextPlannedDate) {
          entry.nextPlannedDate = arrKstDate;
        }
      }
      if (arrKstDate > entry.lastVisitedDate) {
        entry.lastVisitedDate = arrKstDate;
      }
    }
  }

  // Sort: Visited (color) cities first, Planned-only (grayscale) cities after
  const visitedCities = Array.from(cityMap.values()).sort((a, b) => {
    if (a.isPlannedOnly !== b.isPlannedOnly) return a.isPlannedOnly ? 1 : -1;
    if (a.isDomestic !== b.isDomestic) return a.isDomestic ? 1 : -1;
    if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
    if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
    return b.lastVisitedDate.localeCompare(a.lastVisitedDate);
  });

  const visitedCityCount = visitedCities.filter(c => !c.isPlannedOnly).length;
  const plannedOnlyCityCount = visitedCities.filter(c => c.isPlannedOnly).length;

  // Compute Home vs. Away (flight/overseas) days across matched registered months
  const totalCalendarDaysSet = new Set();
  for (const ym of matchedMonths) {
    const [y, m] = ym.split('-').map(Number);
    const dim = new Date(y, m, 0).getDate();
    for (let d = 1; d <= dim; d++) {
      totalCalendarDaysSet.add(`${ym}-${String(d).padStart(2, '0')}`);
    }
  }

  const awayDaysSet = new Set();
  const allJourneys = extractJourneys();
  for (const j of allJourneys) {
    if (j.isSpecialDuty) continue;
    for (const dStr of j.allSpannedKstDates) {
      if (totalCalendarDaysSet.has(dStr)) {
        awayDaysSet.add(dStr);
      }
    }
  }

  const totalCalendarDays = totalCalendarDaysSet.size;
  const awayDays = awayDaysSet.size;
  const homeDays = Math.max(0, totalCalendarDays - awayDays);
  const awayPercent = totalCalendarDays > 0 ? Math.round((awayDays / totalCalendarDays) * 100) : 0;
  const homePercent = totalCalendarDays > 0 ? Math.max(0, 100 - awayPercent) : 0;

  const roundedDistanceKm = Math.round(totalDistanceKm);
  const earthLaps = Number((roundedDistanceKm / EARTH_CIRCUMFERENCE_KM).toFixed(1));

  let periodLabel = '전체 누적';
  if (scope === 'month') {
    const [y, m] = targetMonth.split('-');
    periodLabel = `${y}년 ${parseInt(m, 10)}월`;
  } else if (scope === 'year') {
    periodLabel = `${targetYear}년`;
  } else if (savedMonths.length > 0) {
    periodLabel = `전체 누적 (${savedMonths.length}개월)`;
  }

  return {
    scope,
    targetMonth,
    targetYear,
    periodLabel,
    savedMonths,
    savedYears,
    hasData: flights.length > 0,
    totalFlights: flights.length,
    completedFlights,
    plannedFlights,
    internationalFlights,
    domesticFlights,
    totalMinutes: Math.round(totalMinutes),
    totalDurationText: formatTotalDuration(totalMinutes),
    totalDistanceKm: roundedDistanceKm,
    earthLaps,
    uniqueCityCount: visitedCities.length,
    visitedCityCount,
    plannedOnlyCityCount,
    uniqueCountryCount: overseasCountrySet.size,
    visitedCountryCount: visitedOverseasCountrySet.size,
    totalCalendarDays,
    awayDays,
    homeDays,
    awayPercent,
    homePercent,
    visitedCities
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Real Interactive Vector World Map (OpenFreeMap + MapLibre GL + Leaflet)
// ─────────────────────────────────────────────────────────────────────────────

let passportMapInstance = null;
let passportMapInitPromise = null;
let passportMapLayers = [];
let lastVisitedCities = [];

function clearPassportMapLayers() {
  if (!passportMapInstance) return;
  for (const layer of passportMapLayers) {
    try {
      passportMapInstance.removeLayer(layer);
    } catch (_) {}
  }
  passportMapLayers = [];
}

async function ensurePassportMapReady() {
  if (passportMapInstance) {
    passportMapInstance.invalidateSize();
    return passportMapInstance;
  }
  if (passportMapInitPromise) {
    return passportMapInitPromise;
  }

  passportMapInitPromise = (async () => {
    const canvasEl = document.getElementById('passport-map-canvas');
    if (!canvasEl) return null;

    await loadMapLibraries();
    if (!window.L) return null;

    const L = window.L;
    passportMapInstance = L.map('passport-map-canvas', {
      center: [26, 128],
      zoom: 2,
      minZoom: 1,
      maxZoom: 10,
      zoomControl: false,
      worldCopyJump: true,
      attributionControl: false
    });

    L.control.zoom({ position: 'bottomright' }).addTo(passportMapInstance);

    let vectorSuccess = false;
    if (L.maplibreGL && window.maplibregl) {
      try {
        L.maplibreGL({
          style: CUSTOM_MAP_STYLE
        }).addTo(passportMapInstance);
        vectorSuccess = true;
      } catch (err) {
        console.warn('Passport map vector layer fallback:', err);
      }
    }

    if (!vectorSuccess) {
      canvasEl.style.backgroundColor = '#CDE5F5';
      L.geoJSON(NATURAL_EARTH_WORLD, {
        style: {
          fillColor: '#F6F5EF',
          weight: 1,
          color: '#ABBFA9',
          fillOpacity: 1
        }
      }).addTo(passportMapInstance);
    }

    return passportMapInstance;
  })().finally(() => {
    passportMapInitPromise = null;
  });

  return passportMapInitPromise;
}

function createPassportHomeIcon(L) {
  return L.divIcon({
    className: 'passport-map-home-icon',
    html: `<div class="passport-home-dot" title="우리 집 (한국)">🏠</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  });
}

function createPassportCityIcon(L, city, isSelected, primaryColor) {
  const plannedClass = city.isPlannedOnly ? 'is-planned' : '';
  const plannedTag = city.isPlannedOnly ? '<span class="passport-pin-planned-tag">예정</span>' : '';
  return L.divIcon({
    className: 'passport-map-city-icon',
    html: `
      <div class="passport-city-pin ${plannedClass} ${isSelected ? 'is-selected' : ''}" style="--pin-accent: ${city.isPlannedOnly ? '#64748b' : primaryColor};">
        <span class="passport-pin-flag" aria-hidden="true">${city.flag}</span>
        <span class="passport-pin-label">${city.city}</span>
        ${plannedTag}
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
}

function resetPassportMapCamera(visitedCities) {
  if (!passportMapInstance || !window.L) return;
  if (!visitedCities || visitedCities.length === 0) {
    passportMapInstance.setView([26, 128], 2);
    return;
  }

  // Check if all visited cities are near East/SE Asia (within reasonable longitude span)
  const home = getHomeBase();
  const allLats = [home.lat, ...visitedCities.map(c => c.lat)];
  const allLngs = [home.lng, ...visitedCities.map(c => c.lng)];
  const hasAmericas = visitedCities.some(c => c.lng < -30);
  const hasEurope = visitedCities.some(c => c.lng > -30 && c.lng < 55);

  if (!hasAmericas && !hasEurope) {
    // Regional Asia/Oceania view fits cleanly
    const bounds = window.L.latLngBounds(
      [Math.min(...allLats) - 4, Math.min(...allLngs) - 6],
      [Math.max(...allLats) + 4, Math.max(...allLngs) + 6]
    );
    passportMapInstance.fitBounds(bounds, { padding: [24, 24], maxZoom: 5 });
  } else {
    // Global view centered nicely around Korea/Asia so both Europe & Pacific routes are visible
    passportMapInstance.setView([26, 128], 2);
  }
}

async function syncPassportMap(visitedCities, selectedCode, cameraMode = 'keep') {
  lastVisitedCities = visitedCities;
  const map = await ensurePassportMapReady();
  if (!map || !window.L) return;

  const L = window.L;
  const theme = getCurrentThemeConfig();
  const primary = theme.primaryColor || '#1A73E8';
  const arcColor = theme.flightPathColor || '#60A5FA';
  const home = getHomeBase();

  clearPassportMapLayers();

  // 1. Draw Great Circle routes from home to each city (gray dotted for planned-only cities)
  for (const c of visitedCities) {
    const isSel = selectedCode === c.code;
    const isPlanned = Boolean(c.isPlannedOnly);
    const segments = generateGreatCirclePath([home.lat, home.lng], [c.lat, c.lng], 48);
    const lineColor = isPlanned
      ? (isSel ? '#475569' : '#94a3b8')
      : (isSel ? primary : arcColor);

    for (const seg of segments) {
      if (seg.length < 2) continue;
      const poly = L.polyline(seg, {
        color: lineColor,
        weight: isSel ? 3.4 : (isPlanned ? 1.8 : 2.2),
        opacity: selectedCode
          ? (isSel ? 0.96 : 0.28)
          : (isPlanned ? 0.65 : 0.85),
        dashArray: isSel ? (isPlanned ? '6, 5' : null) : (isPlanned ? '3, 6' : '5, 5')
      }).addTo(map);
      passportMapLayers.push(poly);
    }
  }

  // 2. Draw Korea home marker (+ world copies)
  const homeIcon = createPassportHomeIcon(L);
  for (const lngOffset of [0, -360, 360]) {
    const hm = L.marker([home.lat, home.lng + lngOffset], {
      icon: homeIcon,
      zIndexOffset: 500
    }).bindPopup(`<b>${home.name || '우리 집'}</b><br>출발 거점 (한국)`);
    hm.addTo(map);
    passportMapLayers.push(hm);
  }

  // 3. Draw city flag pins (+ world copies)
  let selectedCityObj = null;
  for (const c of visitedCities) {
    const isSel = selectedCode === c.code;
    if (isSel) selectedCityObj = c;

    const icon = createPassportCityIcon(L, c, isSel, primary);
    const visitSummaryText = c.isPlannedOnly
      ? `방문 예정 (${c.plannedCount}회)`
      : (c.plannedCount > 0 ? `${c.completedCount}회 방문 · 예정 ${c.plannedCount}회` : `${c.completedCount}회 방문`);
    const popupHtml = `
      <div class="passport-map-popup">
        <strong>${c.flag} ${c.city} (${c.code})</strong><br>
        <span>${c.country} · ${visitSummaryText}</span><br>
        <span>"${c.greeting.native}" (${c.greeting.pron})</span><br>
        <span>🕒 ${c.localTimeStr} · ${c.tzDiffText}</span>
      </div>
    `;

    for (const lngOffset of [0, -360, 360]) {
      const marker = L.marker([c.lat, c.lng + lngOffset], {
        icon,
        zIndexOffset: isSel ? 1200 : (c.isPlannedOnly ? 600 : 750)
      });
      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        selectedCityCode = selectedCityCode === c.code ? null : c.code;
        renderReportSection({ cameraMode: selectedCityCode ? 'focus' : 'fit' });
      });
      marker.addTo(map);
      passportMapLayers.push(marker);
    }
  }

  // 4. Camera update
  setTimeout(() => {
    if (!passportMapInstance) return;
    passportMapInstance.invalidateSize();
    if (cameraMode === 'focus' && selectedCityObj) {
      const targetZoom = Math.max(4, Math.min(5, passportMapInstance.getZoom() || 4));
      passportMapInstance.setView([selectedCityObj.lat, selectedCityObj.lng], targetZoom, { animate: true });
    } else if (cameraMode === 'fit') {
      resetPassportMapCamera(visitedCities);
    }
  }, 60);
}

// ─────────────────────────────────────────────────────────────────────────────
// Interactive UI Controller (Persistent Map Scaffold)
// ─────────────────────────────────────────────────────────────────────────────

let currentScope = 'month';
let currentTargetMonth = null;
let currentTargetYear = null;
let selectedCityCode = null;
let reportInitialized = false;
let scaffoldMounted = false;
let mapAutoFittedOnce = false;

function shiftMonthStr(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function ensureDefaultTargets() {
  const nowKstIso = formatInTz(new Date(), KOREA_TZ, { formatType: 'iso' });
  const kstMonth = nowKstIso.slice(0, 7);
  const kstYear = nowKstIso.slice(0, 4);
  const savedMonths = getSavedMonths();

  if (!currentTargetMonth) {
    if (savedMonths.includes(kstMonth)) {
      currentTargetMonth = kstMonth;
    } else if (savedMonths.length > 0) {
      currentTargetMonth = savedMonths[savedMonths.length - 1];
    } else {
      currentTargetMonth = kstMonth;
    }
  }
  if (!currentTargetYear) {
    const savedYears = Array.from(new Set(savedMonths.map(m => m.slice(0, 4)))).sort();
    if (savedYears.includes(kstYear)) {
      currentTargetYear = kstYear;
    } else if (savedYears.length > 0) {
      currentTargetYear = savedYears[savedYears.length - 1];
    } else {
      currentTargetYear = kstYear;
    }
  }
}

function ensurePassportScaffold(container) {
  if (scaffoldMounted && document.getElementById('passport-map-canvas')) {
    return;
  }

  container.innerHTML = `
    <div class="report-card">
      <div id="passport-header-slot"></div>
      <div id="passport-empty-slot"></div>
      <div id="passport-summary-slot"></div>
      <div class="report-world-box" id="passport-map-box" style="display: none;">
        <div class="report-sub-header">
          <h3 class="report-sub-title">🗺️ 엄마가 다녀온 나라들</h3>
          <div class="passport-map-actions">
            <span class="report-sub-hint">지도를 확대·이동하거나 도장을 눌러보세요</span>
            <button type="button" class="btn-passport-world" id="btn-passport-map-world" title="방문한 나라 전체 보기" aria-label="방문한 나라 전체 보기">전체 보기</button>
          </div>
        </div>
        <div class="passport-map-canvas" id="passport-map-canvas"></div>
      </div>
      <div id="passport-stamps-slot"></div>
    </div>
  `;

  document.getElementById('btn-passport-map-world')?.addEventListener('click', () => {
    selectedCityCode = null;
    renderReportSection({ cameraMode: 'fit' });
  });

  scaffoldMounted = true;
}

export function initReportSection() {
  if (reportInitialized) return;
  reportInitialized = true;

  onThemeChange(() => {
    renderReportSection({ cameraMode: 'keep' });
  });

  renderReportSection({ cameraMode: 'fit' });
}

const STAMP_MONTHS_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const STAMP_INK_PALETTE = [
  '#b91c1c', // Crimson Red
  '#1e3a8a', // Passport Navy
  '#0f766e', // Deep Emerald
  '#6d28d9', // Royal Violet
  '#9a3412'  // Terracotta Burgundy
];
const STAMP_ROTATIONS = [-8, -5, 5, -6, 7, -4, 6];

function hashCityCode(code) {
  let h = 0;
  const s = String(code || 'XXX');
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

function formatPassportStampDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string' || isoDate.length < 10) return 'ARRIVED';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  const mon = STAMP_MONTHS_EN[(parseInt(m, 10) || 1) - 1] || 'JAN';
  return `${d} ${mon} ${y}`;
}

function renderPassportInkStampSvg(city) {
  const hash = hashCityCode(city.code);
  const shapeIdx = hash % 4;
  const inkColor = STAMP_INK_PALETTE[hash % STAMP_INK_PALETTE.length];
  const angle = STAMP_ROTATIONS[hash % STAMP_ROTATIONS.length];
  const dateText = formatPassportStampDate(city.lastCompletedDate || city.lastVisitedDate);
  const countText = city.plannedCount > 0
    ? `${city.completedCount}회 · +예정`
    : `${city.completedCount}회 방문`;
  const code = String(city.code || '').toUpperCase();
  const topLabel = city.isDomestic ? 'DOMESTIC' : 'IMMIGRATION';

  let svgMarkup = '';
  if (shapeIdx === 0) {
    svgMarkup = `
      <svg class="passport-ink-svg is-circle" viewBox="0 0 92 92" width="76" height="76" aria-hidden="true">
        <circle cx="46" cy="46" r="42" fill="none" stroke="currentColor" stroke-width="2.6"/>
        <circle cx="46" cy="46" r="36.5" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.5 2"/>
        <line x1="15" y1="33" x2="77" y2="33" stroke="currentColor" stroke-width="1"/>
        <line x1="15" y1="59" x2="77" y2="59" stroke="currentColor" stroke-width="1"/>
        <text x="46" y="25.5" text-anchor="middle" font-size="7.5" font-weight="800" letter-spacing="1.2" fill="currentColor">★ ARRIVED ★</text>
        <text x="46" y="45.5" text-anchor="middle" font-size="14.5" font-weight="900" letter-spacing="2" fill="currentColor">${code}</text>
        <text x="46" y="55" text-anchor="middle" font-size="7.2" font-weight="800" letter-spacing="0.4" fill="currentColor">${dateText}</text>
        <text x="46" y="71.5" text-anchor="middle" font-size="7.8" font-weight="800" fill="currentColor">${countText}</text>
      </svg>
    `;
  } else if (shapeIdx === 1) {
    svgMarkup = `
      <svg class="passport-ink-svg is-rect" viewBox="0 0 112 72" width="92" height="60" aria-hidden="true">
        <polygon points="10,3 102,3 109,10 109,62 102,69 10,69 3,62 3,10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
        <polygon points="12.5,7 99.5,7 105,12.5 105,59.5 99.5,65 12.5,65 7,59.5 7,12.5" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 2"/>
        <line x1="11" y1="23" x2="101" y2="23" stroke="currentColor" stroke-width="1"/>
        <line x1="11" y1="51" x2="101" y2="51" stroke="currentColor" stroke-width="1"/>
        <path d="M16 17.5 L20.5 15 L19 12.5 L21 12.5 L23.5 15 L26.5 15 C27.2 15 27.6 15.4 27.6 15.8 C27.6 16.2 27.2 16.6 26.5 16.6 L23.5 16.6 L21 19.2 L19 19.2 L20.5 16.6 L16 17.5 Z" fill="currentColor"/>
        <text x="63" y="18" text-anchor="middle" font-size="7.6" font-weight="800" letter-spacing="1" fill="currentColor">${topLabel}</text>
        <text x="56" y="38.5" text-anchor="middle" font-size="15" font-weight="900" letter-spacing="2.2" fill="currentColor">${code}</text>
        <text x="56" y="47.5" text-anchor="middle" font-size="7.4" font-weight="800" letter-spacing="0.5" fill="currentColor">${dateText}</text>
        <text x="56" y="61" text-anchor="middle" font-size="7.6" font-weight="800" fill="currentColor">ENTRY · ${countText}</text>
      </svg>
    `;
  } else if (shapeIdx === 2) {
    svgMarkup = `
      <svg class="passport-ink-svg is-oval" viewBox="0 0 114 74" width="94" height="62" aria-hidden="true">
        <ellipse cx="57" cy="37" rx="53" ry="33" fill="none" stroke="currentColor" stroke-width="2.6"/>
        <ellipse cx="57" cy="37" rx="47.5" ry="27.5" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.5 2"/>
        <line x1="18" y1="25" x2="96" y2="25" stroke="currentColor" stroke-width="1"/>
        <line x1="18" y1="49" x2="96" y2="49" stroke="currentColor" stroke-width="1"/>
        <text x="57" y="20.5" text-anchor="middle" font-size="7.2" font-weight="800" letter-spacing="1.1" fill="currentColor">PASSPORT CONTROL</text>
        <text x="57" y="38.5" text-anchor="middle" font-size="14.5" font-weight="900" letter-spacing="2" fill="currentColor">${code}</text>
        <text x="57" y="46.5" text-anchor="middle" font-size="7.2" font-weight="800" letter-spacing="0.4" fill="currentColor">${dateText}</text>
        <text x="57" y="59.5" text-anchor="middle" font-size="7.6" font-weight="800" fill="currentColor">✈ ${countText}</text>
      </svg>
    `;
  } else {
    svgMarkup = `
      <svg class="passport-ink-svg is-rect" viewBox="0 0 112 72" width="92" height="60" aria-hidden="true">
        <rect x="3" y="3" width="106" height="66" rx="9" fill="none" stroke="currentColor" stroke-width="2.6"/>
        <rect x="7.5" y="7.5" width="97" height="57" rx="6" fill="none" stroke="currentColor" stroke-width="1.1"/>
        <line x1="12" y1="23" x2="100" y2="23" stroke="currentColor" stroke-width="1" stroke-dasharray="2 2"/>
        <line x1="12" y1="50" x2="100" y2="50" stroke="currentColor" stroke-width="1" stroke-dasharray="2 2"/>
        <text x="56" y="18" text-anchor="middle" font-size="7.8" font-weight="800" letter-spacing="1.6" fill="currentColor">✈ ARRIVAL ✈</text>
        <text x="56" y="38.5" text-anchor="middle" font-size="15" font-weight="900" letter-spacing="2.2" fill="currentColor">${code}</text>
        <text x="56" y="47" text-anchor="middle" font-size="7.4" font-weight="800" letter-spacing="0.5" fill="currentColor">${dateText}</text>
        <text x="56" y="60.5" text-anchor="middle" font-size="7.8" font-weight="800" fill="currentColor">★ ${countText} ★</text>
      </svg>
    `;
  }

  return `
    <div class="passport-ink-stamp" style="--stamp-ink: ${inkColor}; --stamp-rot: ${angle}deg;" title="${city.city} 입국 도장 (${dateText})">
      ${svgMarkup}
    </div>
  `;
}

export function renderReportSection(options = {}) {
  const container = document.getElementById('report-section');
  if (!container) return;

  ensurePassportScaffold(container);
  ensureDefaultTargets();

  const report = computeFlightReport({
    scope: currentScope,
    targetMonth: currentTargetMonth,
    targetYear: currentTargetYear,
    now: new Date()
  });

  if (selectedCityCode && !report.visitedCities.some(c => c.code === selectedCityCode)) {
    selectedCityCode = null;
  }

  const showPeriodNav = currentScope === 'month' || currentScope === 'year';

  // 1. Header Slot
  const headerSlot = document.getElementById('passport-header-slot');
  if (headerSlot) {
    headerSlot.innerHTML = `
      <div class="report-header">
        <div class="report-title-group">
          <span class="passport-title-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="4" y="2.5" width="16" height="19" rx="2.5"/>
              <circle cx="12" cy="10.5" r="3.5"/>
              <line x1="8.5" y1="10.5" x2="15.5" y2="10.5"/>
              <path d="M12 7a5 5 0 0 1 0 7 5 5 0 0 1 0-7z"/>
              <line x1="9" y1="17.5" x2="15" y2="17.5"/>
            </svg>
          </span>
          <h2 class="report-main-title">엄마의 비행 여권</h2>
          <span class="report-period-badge">${report.periodLabel}</span>
        </div>
        <div class="report-controls">
          <div class="report-scope-tabs" role="tablist" aria-label="여권 기록 기간 선택">
            <button type="button" role="tab" class="report-scope-tab ${currentScope === 'month' ? 'is-active' : ''}" data-report-scope="month" aria-selected="${currentScope === 'month'}">월간</button>
            <button type="button" role="tab" class="report-scope-tab ${currentScope === 'year' ? 'is-active' : ''}" data-report-scope="year" aria-selected="${currentScope === 'year'}">연간</button>
            <button type="button" role="tab" class="report-scope-tab ${currentScope === 'all' ? 'is-active' : ''}" data-report-scope="all" aria-selected="${currentScope === 'all'}">전체</button>
          </div>
          ${showPeriodNav ? `
          <div class="report-period-nav">
            <button type="button" class="btn-icon" id="btn-report-prev" title="이전 기간" aria-label="이전 기간">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 18 9 12 15 6"/>
              </svg>
            </button>
            <button type="button" class="btn-icon" id="btn-report-next" title="다음 기간" aria-label="다음 기간">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 18 15 12 9 6"/>
              </svg>
            </button>
          </div>
          ` : ''}
        </div>
      </div>
    `;

    headerSlot.querySelectorAll('[data-report-scope]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextScope = btn.getAttribute('data-report-scope');
        if (nextScope && nextScope !== currentScope) {
          currentScope = nextScope;
          selectedCityCode = null;
          renderReportSection({ cameraMode: 'fit' });
        }
      });
    });

    headerSlot.querySelector('#btn-report-prev')?.addEventListener('click', () => {
      if (currentScope === 'month') {
        currentTargetMonth = shiftMonthStr(currentTargetMonth, -1);
      } else if (currentScope === 'year') {
        currentTargetYear = String(parseInt(currentTargetYear, 10) - 1);
      }
      selectedCityCode = null;
      renderReportSection({ cameraMode: 'fit' });
    });

    headerSlot.querySelector('#btn-report-next')?.addEventListener('click', () => {
      if (currentScope === 'month') {
        currentTargetMonth = shiftMonthStr(currentTargetMonth, 1);
      } else if (currentScope === 'year') {
        currentTargetYear = String(parseInt(currentTargetYear, 10) + 1);
      }
      selectedCityCode = null;
      renderReportSection({ cameraMode: 'fit' });
    });
  }

  const emptySlot = document.getElementById('passport-empty-slot');
  const summarySlot = document.getElementById('passport-summary-slot');
  const mapBox = document.getElementById('passport-map-box');
  const stampsSlot = document.getElementById('passport-stamps-slot');

  if (!report.hasData) {
    if (emptySlot) {
      emptySlot.innerHTML = `
        <div class="report-empty-box">
          <div class="report-empty-icon" aria-hidden="true">🛂</div>
          <p class="report-empty-title">${report.periodLabel} 비행 여권 도장이 아직 없어요</p>
          <p class="subtext">스케줄 관리에서 비행 일정을 등록하면 엄마의 비행 기록과 다녀온 나라 여권 도장이 자동으로 채워집니다.</p>
        </div>
      `;
    }
    if (summarySlot) summarySlot.innerHTML = '';
    if (mapBox) mapBox.style.display = 'none';
    if (stampsSlot) stampsSlot.innerHTML = '';
    return;
  }

  if (emptySlot) emptySlot.innerHTML = '';

  const earthText = report.earthLaps >= 0.1
    ? `지구 약 ${report.earthLaps}바퀴`
    : (report.totalDistanceKm > 0 ? '하늘길 기록 중' : '-');

  const flightsSub = report.plannedFlights > 0
    ? `완료 ${report.completedFlights}편 · 예정 ${report.plannedFlights}편`
    : `국제선 ${report.internationalFlights} · 국내선 ${report.domesticFlights}`;

  const citySub = report.plannedOnlyCityCount > 0
    ? (report.visitedCountryCount > 0
      ? `해외 ${report.visitedCountryCount}개국 · 예정 ${report.plannedOnlyCityCount}곳`
      : `예정 ${report.plannedOnlyCityCount}곳 대기 중`)
    : (report.visitedCountryCount > 0
      ? `해외 ${report.visitedCountryCount}개국 방문`
      : (report.visitedCityCount > 0 ? '국내 도시 방문' : '여권 도장 대기 중'));

  const stampHintText = report.plannedOnlyCityCount > 0
    ? `다녀온 곳 ${report.visitedCityCount}곳 · 예정 ${report.plannedOnlyCityCount}곳`
    : `${report.visitedCityCount}개 도시 수집`;

  // 2. KPI + Ratio Bar Slot
  if (summarySlot) {
    summarySlot.innerHTML = `
      <div class="report-summary-stack">
        <div class="report-kpi-grid">
          <div class="report-kpi-card">
            <span class="report-kpi-label">총 비행 편수</span>
            <strong class="report-kpi-value">${report.totalFlights}<span class="report-kpi-unit">편</span></strong>
            <span class="report-kpi-sub">${flightsSub}</span>
          </div>
          <div class="report-kpi-card">
            <span class="report-kpi-label">총 비행 시간</span>
            <strong class="report-kpi-value">${report.totalDurationText}</strong>
            <span class="report-kpi-sub">실제 비행 구간 합산</span>
          </div>
          <div class="report-kpi-card">
            <span class="report-kpi-label">총 비행 거리</span>
            <strong class="report-kpi-value">${report.totalDistanceKm.toLocaleString()}<span class="report-kpi-unit">km</span></strong>
            <span class="report-kpi-sub">🌍 ${earthText}</span>
          </div>
          <div class="report-kpi-card">
            <span class="report-kpi-label">모은 여권 도장</span>
            <strong class="report-kpi-value">${report.visitedCityCount}<span class="report-kpi-unit">곳</span></strong>
            <span class="report-kpi-sub">${citySub}</span>
          </div>
        </div>

        ${report.totalCalendarDays > 0 ? `
        <div class="report-ratio-box">
          <div class="report-ratio-header">
            <span class="report-ratio-title">집 · 비행/해외 체류 비율</span>
            <span class="report-ratio-meta">등록 ${report.totalCalendarDays}일 기준</span>
          </div>
          <div class="report-ratio-bar" role="img" aria-label="집 ${report.homeDays}일 (${report.homePercent}%), 비행 및 해외 체류 ${report.awayDays}일 (${report.awayPercent}%)">
            <div class="report-ratio-fill-home" style="width: ${report.homePercent}%;"></div>
            <div class="report-ratio-fill-away" style="width: ${report.awayPercent}%;"></div>
          </div>
          <div class="report-ratio-legend">
            <span class="report-legend-home"><i class="ratio-dot dot-home"></i>우리 집 · 한국 <strong>${report.homeDays}일</strong> (${report.homePercent}%)</span>
            <span class="report-legend-away"><i class="ratio-dot dot-away"></i>비행 · 해외 체류 <strong>${report.awayDays}일</strong> (${report.awayPercent}%)</span>
          </div>
        </div>
        ` : ''}
      </div>
    `;
  }

  // 3. Real Interactive World Map Box
  if (report.visitedCities.length > 0) {
    if (mapBox) mapBox.style.display = 'block';
    const cameraMode = options.cameraMode || (!mapAutoFittedOnce ? 'fit' : 'keep');
    mapAutoFittedOnce = true;
    syncPassportMap(report.visitedCities, selectedCityCode, cameraMode);

    // 4. Passport Stamps Grid
    if (stampsSlot) {
      stampsSlot.innerHTML = `
        <div class="report-stamps-box">
          <div class="report-sub-header">
            <h3 class="report-sub-title">🛂 방문 도시 여권 도장판</h3>
            <span class="report-sub-hint">${stampHintText}</span>
          </div>
          <div class="report-stamps-grid">
            ${report.visitedCities.map(c => {
              const isSel = selectedCityCode === c.code;
              const isPlanned = Boolean(c.isPlannedOnly);
              const plannedSealText = c.plannedCount > 1 ? `예정 ${c.plannedCount}회` : '예정';
              const inkStampHtml = isPlanned
                ? `<span class="stamp-count-seal is-planned">${plannedSealText}</span>`
                : renderPassportInkStampSvg(c);
              return `
                <button type="button" class="passport-stamp-card ${isPlanned ? 'is-planned' : 'is-stamped'} ${isSel ? 'is-selected' : ''}" data-stamp-code="${c.code}">
                  <div class="stamp-card-top">
                    <span class="stamp-flag" aria-hidden="true">${c.flag}</span>
                    <div class="stamp-city-meta">
                      <span class="stamp-city-name">${c.city}</span>
                      <span class="stamp-country-code">${c.country || ''} · ${c.code}</span>
                    </div>
                    ${inkStampHtml}
                  </div>
                  <div class="stamp-greeting-box">
                    <span class="stamp-greeting-native">"${c.greeting.native}"</span>
                    <span class="stamp-greeting-pron">${c.greeting.pron} · ${c.greeting.meaning}</span>
                  </div>
                  <div class="stamp-card-footer">
                    <span class="stamp-tz-pill">🕒 ${c.localTimeStr} · ${c.tzDiffText}</span>
                    <span class="stamp-dist-text">${c.distanceFromSeoulKm.toLocaleString()} km</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;

      stampsSlot.querySelectorAll('[data-stamp-code]').forEach(card => {
        card.addEventListener('click', () => {
          const code = card.getAttribute('data-stamp-code');
          selectedCityCode = selectedCityCode === code ? null : code;
          renderReportSection({ cameraMode: selectedCityCode ? 'focus' : 'fit' });
        });
      });
    }
  } else {
    if (mapBox) mapBox.style.display = 'none';
    if (stampsSlot) stampsSlot.innerHTML = '';
  }
}
