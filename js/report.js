/**
 * flying mom - Flight Report & Visited Cities Passport Stamp Collection
 *
 * Pure client-side analytics & world collection:
 * - Monthly / Yearly / All-Time flight KPIs (flights, hours, distance km, Earth laps)
 * - Home vs. Overseas stay day ratio bar
 * - Korea/Pacific-centered SVG World Map with Great Circle arcs & interactive pins
 * - Visited City Passport Stamps with country flags, local greetings, time difference & live local time
 */

import { getAllSavedSchedules, getSavedMonths } from './storage.js?v=16';
import { getAirport, isKoreaBase, calculateDistanceKm, getHomeBase } from './airports.js?v=16';
import { getSortedFlightTimeline, interpolateGreatCircle } from './location-engine.js?v=16';
import { extractJourneys } from './journey.js?v=16';
import { formatInTz, formatTzDateTime } from './timezone.js';
import { isSkdExceptionCode } from './skd-codes.js?v=16';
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
    const diffHours = Math.round((diffMin / 60) * 2) / 2; // round to nearest 0.5h (e.g. India +5:30 -> -3.5h)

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

  const savedMonths = getSavedMonths(); // sorted ascending
  const savedYears = Array.from(new Set(savedMonths.map(m => m.slice(0, 4)))).sort();

  const targetMonth = options.targetMonth || currentKstMonth;
  const targetYear = options.targetYear || currentKstYear;

  // Determine matching saved months for this scope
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

  // Deduplicate flights in case of overlapping month boundaries
  const seenFlightKeys = new Set();
  const flights = [];
  for (const f of realFlights) {
    const key = `${f.number}|${f.from}|${f.to}|${f.departure}`;
    if (!seenFlightKeys.has(key)) {
      seenFlightKeys.add(key);
      flights.push(f);
    }
  }

  let totalMinutes = 0;
  let totalDistanceKm = 0;
  let internationalFlights = 0;
  let domesticFlights = 0;

  const cityMap = new Map();
  const overseasCountrySet = new Set();

  for (const f of flights) {
    const depAp = f.depAirport || getAirport(f.from);
    const arrAp = f.arrAirport || getAirport(f.to);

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

    // Track visited destination cities (exclude home bases ICN/GMP)
    if (arrAp && !isKoreaBase(arrAp.code)) {
      const code = arrAp.code.toUpperCase();
      const cityName = arrAp.city.split('/')[0].trim();
      const country = arrAp.country || '';
      const arrKstDate = formatInTz(f.arrUtc, KOREA_TZ, { formatType: 'iso' }).slice(0, 10);

      if (country && country !== '대한민국') {
        overseasCountrySet.add(country);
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
          lat: arrAp.lat,
          lng: arrAp.lng,
          tz: arrAp.tz || KOREA_TZ,
          flag: culture.flag,
          greeting: culture,
          visitCount: 0,
          lastVisitedDate: arrKstDate,
          distanceFromSeoulKm: distFromSeoul,
          tzDiffHours: tzInfo.diffHours,
          tzDiffText: tzInfo.text,
          localTimeStr: localNow.timeStr,
          isDomestic: country === '대한민국'
        });
      }

      const entry = cityMap.get(code);
      entry.visitCount += 1;
      if (arrKstDate > entry.lastVisitedDate) {
        entry.lastVisitedDate = arrKstDate;
      }
    }
  }

  // Sort visited cities: overseas first, then most visited, then most recently visited
  const visitedCities = Array.from(cityMap.values()).sort((a, b) => {
    if (a.isDomestic !== b.isDomestic) return a.isDomestic ? 1 : -1;
    if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
    return b.lastVisitedDate.localeCompare(a.lastVisitedDate);
  });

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

  // Build readable scope label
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
    internationalFlights,
    domesticFlights,
    totalMinutes: Math.round(totalMinutes),
    totalDurationText: formatTotalDuration(totalMinutes),
    totalDistanceKm: roundedDistanceKm,
    earthLaps,
    uniqueCityCount: visitedCities.length,
    uniqueCountryCount: overseasCountrySet.size,
    totalCalendarDays,
    awayDays,
    homeDays,
    awayPercent,
    homePercent,
    visitedCities
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pacific / Korea-Centered SVG World Map Renderer
// ─────────────────────────────────────────────────────────────────────────────

const SVG_W = 720;
const SVG_H = 310;
const LON_MIN = -30;
const LON_SPAN = 360; // -30° .. +330° (Europe left, Korea center, Americas right)
const LAT_MAX = 78;
const LAT_MIN = -56;

function projectToSvg(lat, lng) {
  let shiftedLng = lng;
  while (shiftedLng < LON_MIN) shiftedLng += 360;
  while (shiftedLng >= LON_MIN + 360) shiftedLng -= 360;

  const x = ((shiftedLng - LON_MIN) / LON_SPAN) * SVG_W;
  const clampedLat = Math.max(LAT_MIN, Math.min(LAT_MAX, lat));
  const y = ((LAT_MAX - clampedLat) / (LAT_MAX - LAT_MIN)) * SVG_H;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

let cachedLandPathsHtml = null;

function getLandPathsHtml() {
  if (cachedLandPathsHtml) return cachedLandPathsHtml;

  const paths = [];
  for (const feature of NATURAL_EARTH_WORLD.features) {
    const coords = feature?.geometry?.coordinates?.[0];
    if (!Array.isArray(coords) || coords.length < 3) continue;
    const pts = coords.map(([lng, lat]) => {
      const [x, y] = projectToSvg(lat, lng);
      return `${x},${y}`;
    });
    paths.push(`<polygon class="report-world-land" points="${pts.join(' ')}" />`);
  }
  cachedLandPathsHtml = paths.join('');
  return cachedLandPathsHtml;
}

function buildGreatCircleSvgPath(fromLat, fromLng, toLat, toLng, steps = 28) {
  const cmds = [];
  let prevX = null;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const pt = interpolateGreatCircle([fromLat, fromLng], [toLat, toLng], f);
    const [x, y] = projectToSvg(pt.lat, pt.lng);
    if (prevX === null || Math.abs(x - prevX) > SVG_W * 0.45) {
      cmds.push(`M ${x} ${y}`);
    } else {
      cmds.push(`L ${x} ${y}`);
    }
    prevX = x;
  }
  return cmds.join(' ');
}

function renderWorldCollectionSvg(visitedCities, selectedCityCode = null) {
  const theme = getCurrentThemeConfig();
  const primary = theme.primaryColor || '#1A73E8';
  const arcColor = theme.flightPathColor || '#8AB4F8';
  const home = getHomeBase();
  const [hx, hy] = projectToSvg(home.lat, home.lng);

  // Subtle graticule lines
  const gridLines = [];
  for (const lat of [-30, 0, 30, 60]) {
    const [, gy] = projectToSvg(lat, 0);
    gridLines.push(`<line class="report-world-grid" x1="0" y1="${gy}" x2="${SVG_W}" y2="${gy}" />`);
  }

  // Flight arcs from Korea base to each visited city
  const arcsHtml = visitedCities.map(c => {
    const d = buildGreatCircleSvgPath(home.lat, home.lng, c.lat, c.lng);
    const isSel = selectedCityCode === c.code;
    return `<path class="report-world-arc ${isSel ? 'is-selected' : ''}" data-city-code="${c.code}" d="${d}" stroke="${isSel ? primary : arcColor}" />`;
  }).join('');

  // City pins
  const pinsHtml = visitedCities.map(c => {
    const [cx, cy] = projectToSvg(c.lat, c.lng);
    const isSel = selectedCityCode === c.code;
    const r = isSel ? 7 : Math.min(6.5, 4 + Math.log2(c.visitCount + 1));
    const labelY = cy < 26 ? cy + 16 : cy - 10;
    return `
      <g class="report-world-pin ${isSel ? 'is-selected' : ''}" data-city-code="${c.code}" role="button" tabindex="0" aria-label="${c.city} (${c.country}) ${c.visitCount}회 방문">
        ${isSel ? `<circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="${primary}" opacity="0.22" />` : ''}
        <circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="${primary}" stroke="#ffffff" stroke-width="1.8" />
        <text class="report-world-pin-label ${isSel ? 'is-selected' : ''}" x="${cx}" y="${labelY}" text-anchor="middle">${c.city}</text>
      </g>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${SVG_W} ${SVG_H}" class="report-world-svg" role="img" aria-label="엄마가 다녀온 나라들 세계 지도">
      <rect class="report-world-ocean" x="0" y="0" width="${SVG_W}" height="${SVG_H}" rx="12" />
      ${gridLines.join('')}
      ${getLandPathsHtml()}
      <g class="report-world-arcs">${arcsHtml}</g>
      <g class="report-world-home-pin">
        <circle cx="${hx}" cy="${hy}" r="5" fill="#10b981" stroke="#ffffff" stroke-width="1.8" />
        <text class="report-world-home-label" x="${hx}" y="${hy + 15}" text-anchor="middle">한국</text>
      </g>
      <g class="report-world-pins">${pinsHtml}</g>
    </svg>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// Interactive UI Controller
// ─────────────────────────────────────────────────────────────────────────────

let currentScope = 'month';
let currentTargetMonth = null;
let currentTargetYear = null;
let selectedCityCode = null;
let reportInitialized = false;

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

export function initReportSection() {
  if (reportInitialized) return;
  reportInitialized = true;

  onThemeChange(() => {
    renderReportSection();
  });

  renderReportSection();
}

export function renderReportSection() {
  const container = document.getElementById('report-section');
  if (!container) return;

  ensureDefaultTargets();

  const report = computeFlightReport({
    scope: currentScope,
    targetMonth: currentTargetMonth,
    targetYear: currentTargetYear,
    now: new Date()
  });

  // Clear selected city if it does not exist in current report view
  if (selectedCityCode && !report.visitedCities.some(c => c.code === selectedCityCode)) {
    selectedCityCode = null;
  }

  const showPeriodNav = currentScope === 'month' || currentScope === 'year';

  const earthText = report.earthLaps >= 0.1
    ? `지구 약 ${report.earthLaps}바퀴`
    : (report.totalDistanceKm > 0 ? '하늘길 기록 중' : '-');

  const flightsSub = report.totalFlights > 0
    ? `국제선 ${report.internationalFlights} · 국내선 ${report.domesticFlights}`
    : '등록된 비행 없음';

  const citySub = report.uniqueCountryCount > 0
    ? `해외 ${report.uniqueCountryCount}개국 방문`
    : (report.uniqueCityCount > 0 ? '국내 도시 방문' : '여권 도장 대기 중');

  const bodyHtml = !report.hasData
    ? `
      <div class="report-empty-box">
        <div class="report-empty-icon" aria-hidden="true">🛂</div>
        <p class="report-empty-title">${report.periodLabel} 비행 기록이 아직 없어요</p>
        <p class="subtext">스케줄 관리에서 비행 일정을 등록하면 비행 통계와 엄마가 다녀온 나라 도장판이 자동으로 채워집니다.</p>
      </div>
    `
    : `
      <!-- 4 KPI Summary Cards -->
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
          <span class="report-kpi-label">방문 도시 · 국가</span>
          <strong class="report-kpi-value">${report.uniqueCityCount}<span class="report-kpi-unit">곳</span></strong>
          <span class="report-kpi-sub">${citySub}</span>
        </div>
      </div>

      <!-- Home vs. Overseas Stay Ratio Bar -->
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

      <!-- World Map Collection -->
      ${report.visitedCities.length > 0 ? `
      <div class="report-world-box">
        <div class="report-sub-header">
          <h3 class="report-sub-title">🗺️ 엄마가 다녀온 나라들</h3>
          <span class="report-sub-hint">도시 핀이나 도장 카드를 눌러 항로를 강조해 보세요</span>
        </div>
        <div class="report-world-canvas" id="report-world-canvas">
          ${renderWorldCollectionSvg(report.visitedCities, selectedCityCode)}
        </div>
      </div>

      <!-- Passport Stamp Collection Grid -->
      <div class="report-stamps-box">
        <div class="report-sub-header">
          <h3 class="report-sub-title">🛂 방문 도시 여권 도장판</h3>
          <span class="report-sub-hint">${report.visitedCities.length}개 도시 수집</span>
        </div>
        <div class="report-stamps-grid">
          ${report.visitedCities.map(c => {
            const isSel = selectedCityCode === c.code;
            return `
              <button type="button" class="passport-stamp-card ${isSel ? 'is-selected' : ''}" data-stamp-code="${c.code}">
                <div class="stamp-card-top">
                  <span class="stamp-flag" aria-hidden="true">${c.flag}</span>
                  <div class="stamp-city-meta">
                    <span class="stamp-city-name">${c.city}</span>
                    <span class="stamp-country-code">${c.country || ''} · ${c.code}</span>
                  </div>
                  <span class="stamp-count-seal">${c.visitCount}회</span>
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
      ` : ''}
    `;

  container.innerHTML = `
    <div class="report-card">
      <div class="report-header">
        <div class="report-title-group">
          <h2 class="report-main-title">비행 리포트 · 여권 도장판</h2>
          <span class="report-period-badge">${report.periodLabel}</span>
        </div>
        <div class="report-controls">
          <div class="report-scope-tabs" role="tablist" aria-label="리포트 기간 선택">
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
      ${bodyHtml}
    </div>
  `;

  // Bind scope tabs
  container.querySelectorAll('[data-report-scope]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextScope = btn.getAttribute('data-report-scope');
      if (nextScope && nextScope !== currentScope) {
        currentScope = nextScope;
        selectedCityCode = null;
        renderReportSection();
      }
    });
  });

  // Bind period prev/next
  container.querySelector('#btn-report-prev')?.addEventListener('click', () => {
    if (currentScope === 'month') {
      currentTargetMonth = shiftMonthStr(currentTargetMonth, -1);
    } else if (currentScope === 'year') {
      currentTargetYear = String(parseInt(currentTargetYear, 10) - 1);
    }
    selectedCityCode = null;
    renderReportSection();
  });

  container.querySelector('#btn-report-next')?.addEventListener('click', () => {
    if (currentScope === 'month') {
      currentTargetMonth = shiftMonthStr(currentTargetMonth, 1);
    } else if (currentScope === 'year') {
      currentTargetYear = String(parseInt(currentTargetYear, 10) + 1);
    }
    selectedCityCode = null;
    renderReportSection();
  });

  // Interactive city selection (sync map pins <-> stamp cards)
  const toggleCitySelection = (code) => {
    selectedCityCode = selectedCityCode === code ? null : code;
    renderReportSection();
  };

  container.querySelectorAll('[data-stamp-code]').forEach(card => {
    card.addEventListener('click', () => {
      toggleCitySelection(card.getAttribute('data-stamp-code'));
    });
  });

  container.querySelectorAll('.report-world-pin').forEach(pin => {
    pin.addEventListener('click', () => {
      toggleCitySelection(pin.getAttribute('data-city-code'));
    });
    pin.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleCitySelection(pin.getAttribute('data-city-code'));
      }
    });
  });
}
