/**
 * flying mom - Journey (여정) Tracker
 * Groups flights into round-trip or multi-leg journeys between Korea and overseas.
 * Displays CURRENT JOURNEY or NEXT JOURNEY in Korea Standard Time (KST).
 */

import {
  isKoreaBase,
  getAirport,
  getHomeBase,
  calculateCommuteMinutes,
  getBriefingSettings,
  getPostArrivalSettings,
  getDepartureBufferMinutes
} from './airports.js?v=29';
import { getSortedFlightTimeline } from './location-engine.js?v=29';
import { formatInTz, formatKoreanMonthDayWeekday } from './timezone.js';
import { getSkdCodeInfo, isSkdExceptionCode } from './skd-codes.js?v=29';

const KOREA_TZ = 'Asia/Seoul';

const CITY_SHORT_MAP = {
  '샌프란시스코': '샌프란',
  '로스앤젤레스': 'LA',
  '프랑크푸르트': '프랑크',
  '호놀룰루': '하와이',
  '라스베이거스': '베이거스',
  '블라디보스토크': '블라디',
  '쿠알라룸푸르': '쿠알라',
  '부에노스아이레스': '부에노스',
  '아디스아바바': '아디스',
  '요하네스버그': '요하네스'
};

/**
 * Returns a compact (2~4 chars) city name for calendar display to prevent ellipsis (...) truncation.
 */
export function getShortCityName(cityName, airportCode = '') {
  if (!cityName) return airportCode || '';
  const base = cityName.split('/')[0].trim();
  if (CITY_SHORT_MAP[base]) return CITY_SHORT_MAP[base];
  if (base.length > 4) {
    return airportCode ? airportCode.toUpperCase() : base.slice(0, 3);
  }
  return base;
}

/**
 * Parses flights into distinct journeys.
 * A journey begins when leaving Korea (ICN/GMP) and ends upon return to Korea (ICN/GMP).
 * If customFlights is passed, uses that array; otherwise uses the full global sorted timeline.
 */
export function extractJourneys(customFlights = null) {
  const timeline = customFlights || getSortedFlightTimeline();
  if (timeline.length === 0) return [];

  const journeys = [];
  let currentLegs = [];
  let isInOverseasJourney = false;

  for (let i = 0; i < timeline.length; i++) {
    const flight = timeline[i];

    // Handle Standby (STBY) and all SKD exception duties as isolated single-item entries
    if (isSkdExceptionCode(flight.number)) {
      if (currentLegs.length > 0) {
        journeys.push(buildJourneyObject(currentLegs));
        currentLegs = [];
        isInOverseasJourney = false;
      }
      journeys.push(buildJourneyObject([flight]));
      continue;
    }

    const departsKorea = isKoreaBase(flight.from);
    const arrivesKorea = isKoreaBase(flight.to);

    // If flight starts from Korea
    if (departsKorea && !arrivesKorea) {
      if (currentLegs.length > 0) {
        // Previous journey was not closed with return to Korea
        journeys.push(buildJourneyObject(currentLegs));
        currentLegs = [];
      }
      currentLegs.push(flight);
      isInOverseasJourney = true;
    } else if (isInOverseasJourney) {
      // Continuation of an ongoing overseas journey
      currentLegs.push(flight);
      if (arrivesKorea) {
        // Journey ended upon return to Korea
        journeys.push(buildJourneyObject(currentLegs));
        currentLegs = [];
        isInOverseasJourney = false;
      }
    } else if (departsKorea && arrivesKorea) {
      // Domestic flight (e.g. GMP -> CJU -> GMP)
      journeys.push(buildJourneyObject([flight]));
    } else {
      // Detached flight or return flight
      currentLegs.push(flight);
      if (arrivesKorea) {
        journeys.push(buildJourneyObject(currentLegs));
        currentLegs = [];
        isInOverseasJourney = false;
      }
    }
  }

  // Handle open journey without return leg
  if (currentLegs.length > 0) {
    journeys.push(buildJourneyObject(currentLegs));
  }

  // Assign distinct rotating color palette index (0..5) to each journey for visual distinction
  let colorCounter = 0;
  for (const j of journeys) {
    if (j.isSpecialDuty) {
      j.colorIndex = -1;
      const cat = (j.skdCategory || 'STANDBY').toLowerCase();
      j.colorClass = `journey-color-${cat}`;
    } else {
      const idx = colorCounter % 6;
      j.colorIndex = idx;
      j.colorClass = `journey-color-${idx}`;
      colorCounter++;
    }
  }

  return journeys;
}

function buildJourneyObject(flights) {
  if (!flights || flights.length === 0) return null;

  const firstFlight = flights[0];
  const lastFlight = flights[flights.length - 1];

  const departsKorea = isKoreaBase(firstFlight.from);
  const arrivesKorea = isKoreaBase(lastFlight.to);

  // Populate formatted local airport strings on each flight leg
  for (const f of flights) {
    if (!f.depAirport) f.depAirport = getAirport(f.from);
    if (!f.arrAirport) f.arrAirport = getAirport(f.to);
    const depLocalTz = (f.depAirport && f.depAirport.tz) ? f.depAirport.tz : KOREA_TZ;
    const arrLocalTz = (f.arrAirport && f.arrAirport.tz) ? f.arrAirport.tz : KOREA_TZ;
    if (!f.depLocalLabel) f.depLocalLabel = formatKoreanMonthDayWeekday(f.depUtc, depLocalTz);
    if (!f.arrLocalLabel) f.arrLocalLabel = formatKoreanMonthDayWeekday(f.arrUtc, arrLocalTz);
    if (!f.depLocalTime) {
      const depIso = formatInTz(f.depUtc, depLocalTz, { formatType: 'iso' });
      f.depLocalTime = depIso.slice(11, 16);
      f.depLocalDate = depIso.slice(0, 10);
    }
    if (!f.arrLocalTime) {
      const arrIso = formatInTz(f.arrUtc, arrLocalTz, { formatType: 'iso' });
      f.arrLocalTime = arrIso.slice(11, 16);
      f.arrLocalDate = arrIso.slice(0, 10);
    }
  }

  const skdInfo = flights.length === 1 ? getSkdCodeInfo(firstFlight.number) : null;
  const isSpecialDuty = Boolean(skdInfo);
  const isStandby = Boolean(skdInfo && skdInfo.category === 'STANDBY');
  const skdCategory = skdInfo ? skdInfo.category : null;

  // Path nodes (e.g. ['ICN', 'LHR', 'ICN'])
  const routeNodes = [firstFlight.from];
  for (const f of flights) {
    if (routeNodes[routeNodes.length - 1] !== f.to) {
      routeNodes.push(f.to);
    }
  }

  // Flight numbers
  const flightNumbers = flights.map(f => f.number).filter(Boolean);

  // Overseas destinations (excluding Korean bases) with country
  const overseasDestinations = [];
  for (const f of flights) {
    if (!isKoreaBase(f.to)) {
      const ap = f.arrAirport || getAirport(f.to);
      const city = ap ? ap.city.split('/')[0] : f.to;
      const country = ap && ap.country ? ap.country : '';
      const label = country ? `${city} (${country})` : city;
      if (!overseasDestinations.includes(label)) overseasDestinations.push(label);
    }
  }

  const defaultDest = firstFlight.arrAirport
    ? `${firstFlight.arrAirport.city.split('/')[0]}${firstFlight.arrAirport.country ? ` (${firstFlight.arrAirport.country})` : ''}`
    : firstFlight.to;

  const startUtc = firstFlight.depUtc;
  const endUtc = arrivesKorea ? lastFlight.arrUtc : lastFlight.arrUtc;

  const startKstIso = formatInTz(startUtc, KOREA_TZ, { formatType: 'iso' });
  const startKstDate = startKstIso.slice(0, 10);
  const endKstIso = endUtc ? formatInTz(endUtc, KOREA_TZ, { formatType: 'iso' }) : startKstIso;
  const endKstDate = endKstIso.slice(0, 10);

  // Compute all spanned calendar dates in KST
  const allSpannedKstDates = [];
  const cur = new Date(startKstDate + 'T00:00:00');
  const targetEnd = new Date(endKstDate + 'T00:00:00');
  while (cur <= targetEnd) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    allSpannedKstDates.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }

  // Calculate duration label (e.g. 2박 3일 or 당일 왕복)
  const diffDays = Math.round((targetEnd.getTime() - new Date(startKstDate + 'T00:00:00').getTime()) / (1000 * 60 * 60 * 24));
  let durationLabel = diffDays <= 0 ? '당일 왕복' : `${diffDays}박 ${diffDays + 1}일`;
  if (isSpecialDuty) durationLabel = skdInfo.shortLabel || '특수 일정';

  // Find primary destination city, country, airport, and scheduled arrival time
  let mainCity = '';
  let mainCountry = '';
  let mainDestAirport = null;
  let mainDestArrUtc = null;
  for (const f of flights) {
    if (!isKoreaBase(f.to)) {
      const ap = f.arrAirport || getAirport(f.to);
      if (ap) {
        mainCity = ap.city.split('/')[0];
        mainCountry = ap.country || '';
        mainDestAirport = ap;
        mainDestArrUtc = f.arrUtc || null;
        break;
      }
    }
  }
  if (!mainCity && firstFlight.arrAirport) {
    mainCity = firstFlight.arrAirport.city.split('/')[0];
    mainCountry = firstFlight.arrAirport.country || '';
    if (!isSpecialDuty) {
      mainDestAirport = firstFlight.arrAirport;
      mainDestArrUtc = firstFlight.arrUtc || null;
    }
  }
  if (!mainCity) mainCity = firstFlight.to;

  const shortCity = isSpecialDuty ? skdInfo.code : getShortCityName(mainCity, firstFlight.to);

  const depKstShortLabel = formatKoreanMonthDayWeekday(startUtc, KOREA_TZ);
  const endKstShortLabel = endUtc ? formatKoreanMonthDayWeekday(endUtc, KOREA_TZ) : '';
  const periodLabel = (startKstDate === endKstDate)
    ? `${depKstShortLabel} · ${durationLabel}`
    : `${depKstShortLabel} ~ ${endKstShortLabel} · ${durationLabel}`;

  const startCity = firstFlight.depAirport ? firstFlight.depAirport.city.split('/')[0] : firstFlight.from;
  const mainRouteTitle = isSpecialDuty
    ? `${skdInfo.label} (${skdInfo.code})`
    : (departsKorea && arrivesKorea && flights.length > 1)
      ? `${startCity} ↔ ${mainCity}${mainCountry ? ` (${mainCountry})` : ''}`
      : `${startCity} ➔ ${mainCity}${mainCountry ? ` (${mainCountry})` : ''}`;

  const formatShortKstDateTime = (utcDate) => {
    if (!utcDate) return '';
    const mdw = formatKoreanMonthDayWeekday(utcDate, KOREA_TZ); // e.g. "12월 28일 (월)"
    const hhmm = formatInTz(utcDate, KOREA_TZ, { formatType: 'iso' }).slice(11, 16);
    const compactDate = mdw.replace(/(\d+)월\s*(\d+)일/, '$1/$2');
    return `${compactDate} ${hhmm}`;
  };

  const home = getHomeBase();
  const homeName = home?.name || '우리 집';
  let homeDepartureUtc = null;
  let homeDepartureKstShort = '';
  let homeDepartureBreakdown = '';
  let homeArrivalUtc = null;
  let homeArrivalKstShort = '';
  let homeArrivalBreakdown = '';

  if (!isSpecialDuty) {
    if (departsKorea && firstFlight?.depUtc) {
      const isDomesticDep = isKoreaBase(firstFlight.to) || (firstFlight.arrAirport && firstFlight.arrAirport.country === '대한민국');
      const briefingSettings = getBriefingSettings();
      const briefingMins = isDomesticDep ? briefingSettings.domesticMinutes : briefingSettings.internationalMinutes;
      const depAp = firstFlight.depAirport || getAirport(firstFlight.from);
      const commuteMins = calculateCommuteMinutes(home, depAp);
      const depBufferMins = getDepartureBufferMinutes();
      homeDepartureUtc = new Date(firstFlight.depUtc.getTime() - (briefingMins + commuteMins + depBufferMins) * 60 * 1000);
      homeDepartureKstShort = formatShortKstDateTime(homeDepartureUtc);
      homeDepartureBreakdown = depBufferMins > 0
        ? `브리핑 ${briefingMins}분 전 + 이동 ${commuteMins}분 + 출근 여유 ${depBufferMins}분 반영`
        : `브리핑 ${briefingMins}분 전 + 공항 이동 ${commuteMins}분 반영`;
    }
    if (arrivesKorea && lastFlight?.arrUtc) {
      const isDomesticArr = isKoreaBase(lastFlight.from) || (lastFlight.depAirport && lastFlight.depAirport.country === '대한민국');
      const postArrivalSettings = getPostArrivalSettings();
      const postArrMins = isDomesticArr ? postArrivalSettings.domesticMinutes : postArrivalSettings.internationalMinutes;
      const arrAp = lastFlight.arrAirport || getAirport(lastFlight.to);
      const commuteMins = calculateCommuteMinutes(home, arrAp);
      homeArrivalUtc = new Date(lastFlight.arrUtc.getTime() + (postArrMins + commuteMins) * 60 * 1000);
      homeArrivalKstShort = formatShortKstDateTime(homeArrivalUtc);
      const postLabel = isDomesticArr ? '퇴근 준비' : '입국 수속';
      homeArrivalBreakdown = `${postLabel} ${postArrMins}분 + 귀가 이동 ${commuteMins}분 반영`;
    }
  }

  return {
    _id: `journey-${firstFlight.from}-${firstFlight.departure}-${lastFlight.to}-${lastFlight.arrival}`,
    flights,
    routeSummary: routeNodes.join(' ➔ '),
    mainRouteTitle,
    flightNumbers: flightNumbers.join(', '),
    destinations: overseasDestinations.length > 0 ? overseasDestinations.join(', ') : defaultDest,
    mainCity,
    shortCity,
    mainCountry,
    mainDestAirport,
    mainDestArrUtc,
    startCity,
    departsKorea,
    arrivesKorea,
    startUtc,
    endUtc,
    startKstDate,
    endKstDate,
    durationLabel,
    diffDays,
    isStandby,
    isSpecialDuty,
    skdInfo,
    skdCategory,
    isSameDay: startKstDate === endKstDate,
    allSpannedKstDates,
    depKstShortLabel,
    endKstShortLabel,
    periodLabel,
    depKstFormatted: formatInTz(startUtc, KOREA_TZ, { formatType: 'full' }),
    arrKstFormatted: arrivesKorea && endUtc ? formatInTz(endUtc, KOREA_TZ, { formatType: 'full' }) : '귀국편 미등록',
    hasReturnFlight: arrivesKorea,
    homeName,
    homeDepartureUtc,
    homeDepartureKstShort,
    homeDepartureBreakdown,
    homeArrivalUtc,
    homeArrivalKstShort,
    homeArrivalBreakdown
  };
}

/**
 * Returns all journeys that intersect with the given yearMonth ('YYYY-MM') in KST.
 */
export function getJourneysForMonth(yearMonth) {
  const allJourneys = extractJourneys();
  return allJourneys.filter(j => j.allSpannedKstDates.some(d => d.startsWith(yearMonth)));
}

/**
 * Returns CURRENT JOURNEY (if currently underway) or NEXT JOURNEY (if upcoming), or null.
 * Evaluates based on nowUtc (defaults to current time).
 */
export function getCurrentOrNextJourney(nowUtc = new Date()) {
  const journeys = extractJourneys();
  if (journeys.length === 0) {
    return {
      type: 'NO_JOURNEY',
      journey: null,
      message: '등록된 여정이 없습니다.'
    };
  }

  const nowTs = nowUtc.getTime();
  // Prefer actual flight journeys over non-flight exception codes (Days Off, Vacation, etc.)
  const flightJourneys = journeys.filter(j => !j.isSpecialDuty);
  const candidateJourneys = flightJourneys.length > 0 ? flightJourneys : journeys;

  const findNextRealDest = (fromIndex) => {
    for (let k = fromIndex; k < candidateJourneys.length; k++) {
      const candidate = candidateJourneys[k];
      if (!candidate.isSpecialDuty && candidate.mainDestAirport && candidate.startUtc.getTime() >= nowTs) {
        return {
          airport: candidate.mainDestAirport,
          city: candidate.mainCity,
          arrUtc: candidate.mainDestArrUtc
        };
      }
    }
    return null;
  };

  // Check if currently inside any journey
  for (let i = 0; i < candidateJourneys.length; i++) {
    const j = candidateJourneys[i];
    const startTs = j.startUtc.getTime();
    const endTs = j.endUtc ? j.endUtc.getTime() : Infinity;

    if (nowTs >= startTs && nowTs <= endTs) {
      const fallbackDest = j.isSpecialDuty ? findNextRealDest(i + 1) : null;
      return {
        type: 'CURRENT_JOURNEY',
        label: 'CURRENT JOURNEY',
        badgeClass: 'badge-current',
        journey: j,
        isUnderway: true,
        destAirport: j.mainDestAirport || (fallbackDest ? fallbackDest.airport : null),
        destCity: j.mainDestAirport ? j.mainCity : (fallbackDest ? fallbackDest.city : ''),
        destArrUtc: j.mainDestAirport ? j.mainDestArrUtc : (fallbackDest ? fallbackDest.arrUtc : null)
      };
    }
  }

  // If not currently inside a journey, find the next upcoming journey
  for (let i = 0; i < candidateJourneys.length; i++) {
    const j = candidateJourneys[i];
    const startTs = j.startUtc.getTime();
    if (startTs > nowTs) {
      const fallbackDest = j.isSpecialDuty ? findNextRealDest(i + 1) : null;
      return {
        type: 'NEXT_JOURNEY',
        label: 'NEXT JOURNEY',
        badgeClass: 'badge-next',
        journey: j,
        isUnderway: false,
        destAirport: j.mainDestAirport || (fallbackDest ? fallbackDest.airport : null),
        destCity: j.mainDestAirport ? j.mainCity : (fallbackDest ? fallbackDest.city : ''),
        destArrUtc: j.mainDestAirport ? j.mainDestArrUtc : (fallbackDest ? fallbackDest.arrUtc : null)
      };
    }
  }

  // If all journeys have already completed in the past
  return {
    type: 'NO_JOURNEY',
    journey: null,
    message: '예정된 다음 여정이 없습니다.'
  };
}
