import { initPwa } from './pwa.js?v=28';
/**
 * flying mom - Main Application Coordinator
 * Bootstraps modules, manages live clock ticker, weather updates,
 * lazy-loaded map, multi-tab sync, and mobile bottom navigation.
 */

import { determineCurrentStatus, STATUS_TYPES, getDirectionParticle } from './location-engine.js?v=28';
import { getCurrentOrNextJourney } from './journey.js?v=28';
import { fetchCurrentWeather, fetchDestinationWeather, fetchDestinationStayForecast, clearWeatherCache } from './weather.js?v=28';
import { formatLocationTime, formatTzDateTime, formatMetaTime, formatInTz } from './timezone.js';
import { initMap, updateMapWithStatus, resetToWorldView, focusCurrentLocation } from './map.js?v=28';
import { initCalendar, prevCalendarMonth, nextCalendarMonth, goToTodayCalendar, renderCalendar } from './calendar.js?v=28';
import { initReportSection, renderReportSection } from './report.js?v=28';
import { initStorageSync, getSavedMonths, getMonthSchedule, saveMonthSchedule } from './storage.js?v=28';
import { initManagerListeners, openManagerModal } from './manager.js?v=28';
import { initThemeSwitcher } from './theme.js';
import { initKimCrewInteractive } from './kimcrew-interactive.js?v=28';
import { checkAndImportShareHash } from './qr-share.js?v=28';
import { computeReturnCountdown, initFlightTrackerModal, parseTrackableFlightNumber, renderFlightNumberChipsHtml } from './flight-tracker.js?v=28';

let liveClockInterval = null;
let mapInitialized = false;
let lastRenderedStatusKey = '';

function getStatusKey(statusData) {
  if (!statusData) return '';
  return [
    statusData.status || '',
    statusData.badgeText || '',
    statusData.cityHighlight || '',
    statusData.flight?.number || '',
    statusData.flight?.departure || '',
    statusData.nextFlight?.number || '',
    statusData.nextFlight?.departure || ''
  ].join('|');
}

/**
 * Initialize application on DOM ready
 */
export async function initApp() {
  if (window.__flyingMomAppInitialized) return;
  window.__flyingMomAppInitialized = true;

  // Bind delegated flight tracking chip & modal listeners
  initFlightTrackerModal();

  // Immediately render Journey Card to prevent card shift on initial load / refresh
  updateJourneyCard(new Date());

  // Migrate existing schedules with 'korea' timeBasis to 'local' ("각 공항 현지 시간")
  try {
    const savedMonths = getSavedMonths();
    for (const m of savedMonths) {
      const s = getMonthSchedule(m);
      if (s && s.timeBasis === 'korea') {
        s.timeBasis = 'local';
        saveMonthSchedule(s);
      }
    }
  } catch (err) {
    console.warn('Migration error:', err);
  }

  // Initialize Theme Switcher
  initThemeSwitcher();

  // Initialize Kim Crew interactive physics mascots
  initKimCrewInteractive();

  // Initialize PWA and Chrome Install Controller
  initPwa();

  // Initialize storage cross-tab synchronization
  initStorageSync(() => {
    refreshAllViews();
  });

  // Initialize Schedule Manager event listeners (includes QR share & scan)
  initManagerListeners();

  // Initialize Flight Calendar
  initCalendar();

  // Initialize Flight Report & Visited Cities Passport Stamp Collection
  initReportSection();

  // Setup Lazy-load Map with IntersectionObserver
  setupLazyMap();

  // Setup Map Action Buttons
  setupMapActions();

  // Setup Calendar Month Navigation
  setupCalendarNav();

  // Setup Bottom Navigation Bar (Mobile)
  setupBottomNav();

  // Setup Screen Refresh Button
  setupScreenRefresh();

  // Auto-import shared schedule if opened from QR code / shared link (#share=...)
  await checkAndImportShareHash();
  window.addEventListener('hashchange', () => {
    checkAndImportShareHash();
  });

  // Initial Full Render
  await refreshAllViews();

  // Start live tick (every 30 seconds for clock, status transitions, and flight/commute progress)
  liveClockInterval = setInterval(() => {
    updateLiveTick();
  }, 30000);

  // Immediately refresh when returning to the PWA/tab from background
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refreshAllViews();
    }
  });
}

/**
 * Setup lazy loading of map when container is in or near viewport
 */
function setupLazyMap() {
  const mapContainer = document.getElementById('map-canvas');
  if (!mapContainer) return;

  const triggerInit = () => {
    if (mapInitialized) return;
    mapInitialized = true;
    initMap('map-canvas').then(() => {
      const now = new Date();
      const status = determineCurrentStatus(now);
      updateMapWithStatus(status);
    });
  };

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          observer.disconnect();
          triggerInit();
          break;
        }
      }
    }, { rootMargin: '300px' });

    observer.observe(mapContainer);

    // Safety fallback: if viewport observer takes time or doesn't fire, initialize after 500ms
    setTimeout(() => {
      if (!mapInitialized) {
        observer.disconnect();
        triggerInit();
      }
    }, 500);
  } else {
    triggerInit();
  }
}

/**
 * Setup map header control buttons
 */
function setupMapActions() {
  document.getElementById('btn-map-world')?.addEventListener('click', () => {
    resetToWorldView();
  });

  document.getElementById('btn-map-locate')?.addEventListener('click', () => {
    focusCurrentLocation();
  });
}

/**
 * Setup calendar navigation buttons
 */
function setupCalendarNav() {
  document.getElementById('btn-cal-prev')?.addEventListener('click', () => {
    prevCalendarMonth();
  });

  document.getElementById('btn-cal-today')?.addEventListener('click', () => {
    goToTodayCalendar();
  });

  document.getElementById('btn-cal-next')?.addEventListener('click', () => {
    nextCalendarMonth();
  });
}

/**
 * Smoothly scrolls the window so the target card board is centered on the screen.
 * Accounts for fixed top header and bottom navigation bar.
 */
function scrollToCardCenter(element) {
  if (!element) return;
  const header = document.querySelector('.app-header');
  const bottomNav = document.querySelector('.bottom-nav');
  const headerHeight = header ? header.offsetHeight : 0;
  const bottomNavHeight = bottomNav ? bottomNav.offsetHeight : 60;

  const rect = element.getBoundingClientRect();
  const elementHeight = rect.height;
  const viewportHeight = window.innerHeight;

  const visibleHeight = viewportHeight - headerHeight - bottomNavHeight;

  let targetScrollY;
  if (elementHeight >= visibleHeight) {
    // If the card is taller than visible area, align its top right below the header
    targetScrollY = window.scrollY + rect.top - headerHeight - 12;
  } else {
    // Perfectly center the card in the visible space between header and bottom nav
    const visibleCenter = headerHeight + (visibleHeight / 2);
    const elementCenter = rect.top + (elementHeight / 2);
    targetScrollY = window.scrollY + (elementCenter - visibleCenter);
  }

  const maxScroll = Math.max(0, document.documentElement.scrollHeight - viewportHeight);
  targetScrollY = Math.max(0, Math.min(targetScrollY, maxScroll));

  window.scrollTo({
    top: targetScrollY,
    behavior: 'smooth'
  });
}

/**
 * Setup mobile 5-item bottom bar (홈, 위치, 달력, 리포트, 관리)
 */
function setupBottomNav() {
  const btnNavHome = document.getElementById('nav-btn-home') || document.getElementById('nav-btn-overview');
  const btnNavLocation = document.getElementById('nav-btn-location');
  const btnNavCalendar = document.getElementById('nav-btn-calendar');
  const btnNavReport = document.getElementById('nav-btn-report');
  const btnNavManage = document.getElementById('nav-btn-manage');

  btnNavHome?.addEventListener('click', () => {
    const statusSection = document.getElementById('status-section');
    if (statusSection) {
      scrollToCardCenter(statusSection);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setActiveNav(btnNavHome);
  });

  btnNavLocation?.addEventListener('click', () => {
    const mapSection = document.getElementById('map-section');
    if (mapSection) {
      scrollToCardCenter(mapSection);
    }
    setActiveNav(btnNavLocation);
  });

  btnNavCalendar?.addEventListener('click', () => {
    const calTarget = document.getElementById('calendar-card') || document.getElementById('calendar-section');
    if (calTarget) {
      scrollToCardCenter(calTarget);
    }
    setActiveNav(btnNavCalendar);
  });

  btnNavReport?.addEventListener('click', () => {
    const reportEl = document.getElementById('report-section');
    if (reportEl) {
      scrollToCardCenter(reportEl);
    }
    setActiveNav(btnNavReport);
  });

  btnNavManage?.addEventListener('click', () => {
    openManagerModal();
    setActiveNav(btnNavManage);
  });

  // Helper to sync active nav with scroll position
  function updateScrollActiveNav() {
    const modal = document.getElementById('manager-modal');
    if (modal && modal.classList.contains('is-active')) {
      return;
    }

    const header = document.querySelector('.app-header');
    const bottomNav = document.querySelector('.bottom-nav');
    const headerHeight = header ? header.offsetHeight : 0;
    const bottomNavHeight = bottomNav ? bottomNav.offsetHeight : 60;
    const visibleMid = headerHeight + (window.innerHeight - headerHeight - bottomNavHeight) / 2;

    const mapEl = document.getElementById('map-section');
    const calEl = document.getElementById('calendar-card') || document.getElementById('calendar-section');
    const reportEl = document.getElementById('report-section');

    const mapRect = mapEl ? mapEl.getBoundingClientRect() : null;
    const calRect = calEl ? calEl.getBoundingClientRect() : null;
    const reportRect = reportEl ? reportEl.getBoundingClientRect() : null;

    if (reportRect && reportRect.top <= visibleMid) {
      setActiveNav(btnNavReport);
    } else if (calRect && calRect.top <= visibleMid) {
      setActiveNav(btnNavCalendar);
    } else if (mapRect && mapRect.top <= visibleMid) {
      setActiveNav(btnNavLocation);
    } else {
      setActiveNav(btnNavHome);
    }
  }

  let scrollTicking = false;
  window.addEventListener('scroll', () => {
    if (!scrollTicking) {
      window.requestAnimationFrame(() => {
        updateScrollActiveNav();
        scrollTicking = false;
      });
      scrollTicking = true;
    }
  }, { passive: true });

  window.addEventListener('managerModalClosed', () => {
    updateScrollActiveNav();
  });

  window.addEventListener('homeBaseChanged', async () => {
    await refreshAllViews();
  });
}

function setActiveNav(activeBtn) {
  document.querySelectorAll('.bottom-nav-item').forEach(btn => btn.classList.remove('active'));
  activeBtn?.classList.add('active');
}

/**
 * Setup Screen Refresh Button on Status Card Top-Right
 */
function setupScreenRefresh() {
  const btnRefresh = document.getElementById('btn-screen-refresh');
  if (!btnRefresh) return;

  btnRefresh.addEventListener('click', async () => {
    btnRefresh.classList.add('is-spinning');
    try {
      clearWeatherCache();
      await refreshAllViews();
    } catch (err) {
      console.error('Refresh views error:', err);
    } finally {
      setTimeout(() => {
        btnRefresh.classList.remove('is-spinning');
      }, 600);
    }
  });
}

/**
 * Refreshes current status, integrated card, map, journey card, calendar, and flight report
 */
export async function refreshAllViews() {
  const now = new Date();
  const statusData = determineCurrentStatus(now);

  // 1. Update CURRENT / NEXT JOURNEY card immediately (synchronous, 0ms)
  updateJourneyCard(now, statusData);

  // 2. Update Map with current status (always updates overlay text and caches status)
  updateMapWithStatus(statusData);

  // 3. Update Calendar View
  renderCalendar();

  // 4. Update Flight Report & Visited Cities Collection
  renderReportSection();

  // 5. Update Integrated Current Status Card (async weather fetch)
  await updateStatusCard(statusData, now);
}

/**
 * Fast live tick without re-fetching network resources unless status transitions
 */
function updateLiveTick() {
  const now = new Date();
  const statusData = determineCurrentStatus(now);
  const nextStatusKey = getStatusKey(statusData);

  // If status, active flight, or duty transitioned, perform full refresh immediately
  if (lastRenderedStatusKey && nextStatusKey !== lastRenderedStatusKey) {
    refreshAllViews();
    return;
  }

  // 1. Meta live clock
  const metaLiveTimeEl = document.getElementById('meta-live-time-text');
  const metaTimes = formatMetaTime(now);
  if (metaLiveTimeEl) metaLiveTimeEl.textContent = metaTimes.liveStr;

  // 2. Digital clocks
  const destTimeEl = document.getElementById('status-dest-time');
  const destDateEl = document.getElementById('status-dest-date');
  const homeTimeEl = document.getElementById('status-home-time');

  const koreaTimes = formatTzDateTime(now, 'Asia/Seoul');
  const targetTz = statusData.airport && statusData.airport.tz ? statusData.airport.tz : 'Asia/Seoul';
  const targetTimes = formatTzDateTime(now, targetTz);

  if (statusData.status === STATUS_TYPES.IN_FLIGHT || statusData.status === STATUS_TYPES.OVERSEAS_STAY) {
    if (destTimeEl) destTimeEl.textContent = targetTimes.timeStr;
    if (destDateEl) destDateEl.textContent = targetTimes.dateStr;
    if (homeTimeEl) homeTimeEl.textContent = koreaTimes.timeStr;
  } else {
    if (destTimeEl) destTimeEl.textContent = koreaTimes.timeStr;
    if (destDateEl) destDateEl.textContent = koreaTimes.dateStr;
  }

  // 3. In-flight / Commute / Briefing / Post-Arrival live description & progress updates
  const descEl = document.getElementById('status-card-desc');
  if (
    descEl &&
    (statusData.status === STATUS_TYPES.COMMUTE_DEPARTURE ||
      statusData.status === STATUS_TYPES.COMMUTE_RETURN ||
      statusData.status === STATUS_TYPES.BRIEFING ||
      statusData.status === STATUS_TYPES.POST_ARRIVAL)
  ) {
    descEl.textContent = statusData.description;
  }

  const remainingEl = document.getElementById('status-remaining-time');
  if (statusData.status === STATUS_TYPES.IN_FLIGHT) {
    const progressFill = document.getElementById('status-progress-fill');
    const pct = Math.min(100, Math.max(0, Math.round((statusData.progress || 0) * 100)));
    if (progressFill) progressFill.style.width = `${pct}%`;
    if (remainingEl) {
      remainingEl.textContent = statusData.remainingTimeText || '';
      remainingEl.style.display = 'inline-block';
    }
  } else {
    if (remainingEl) {
      remainingEl.textContent = '';
      remainingEl.style.display = 'none';
    }
  }

  // 4. Update Return D-Day countdown & live flight tracking bar
  updateStatusReturnAndTrackBar(statusData, now);

  // 5. Update map position & overlay during active motion (in flight or commute) or briefing/post-arrival countdown
  if (
    mapInitialized &&
    (statusData.status === STATUS_TYPES.IN_FLIGHT ||
      statusData.status === STATUS_TYPES.COMMUTE_DEPARTURE ||
      statusData.status === STATUS_TYPES.COMMUTE_RETURN ||
      statusData.status === STATUS_TYPES.BRIEFING ||
      statusData.status === STATUS_TYPES.POST_ARRIVAL)
  ) {
    updateMapWithStatus(statusData, true);
  }
}

/**
 * Updates the Return D-Day countdown pill & clickable live flight tracking pill on the Status Card.
 */
function updateStatusReturnAndTrackBar(statusData, now) {
  const barEl = document.getElementById('status-return-bar');
  const countdownEl = document.getElementById('status-return-countdown');
  const trackSlotEl = document.getElementById('status-track-flight-slot');
  if (!barEl) return;

  const journeyRes = getCurrentOrNextJourney(now);
  const countdown = computeReturnCountdown(journeyRes, statusData, now);

  let hasCountdown = false;
  if (countdown && countdownEl) {
    countdownEl.textContent = `🏠 ${countdown.text}`;
    countdownEl.title = `한국 도착 예정: ${countdown.arrKstFormatted}`;
    countdownEl.style.display = 'inline-flex';
    hasCountdown = true;
  } else if (countdownEl) {
    countdownEl.textContent = '';
    countdownEl.style.display = 'none';
  }

  let hasTrackFlight = false;
  if (trackSlotEl) {
    const activeFlight = statusData?.flight && parseTrackableFlightNumber(statusData.flight.number)
      ? statusData.flight
      : null;
    const upcomingFlight = !activeFlight && statusData?.nextFlight && parseTrackableFlightNumber(statusData.nextFlight.number)
      ? statusData.nextFlight
      : null;
    const targetFlight = activeFlight || upcomingFlight;

    if (targetFlight) {
      const num = String(targetFlight.number).trim().toUpperCase();
      const from = targetFlight.from || '';
      const to = targetFlight.to || '';
      const route = from && to ? `${from}→${to}` : '';
      const prefix = activeFlight ? '📡 실시간 추적' : '📡 실시간 조회';
      trackSlotEl.innerHTML = `<button type="button" class="flight-track-chip is-status-pill" data-track-flight="${num}" data-track-from="${from}" data-track-to="${to}" data-track-route="${route}" title="${num} 실시간 운항 정보 보기">${prefix} · <strong>${num}</strong><span class="flight-track-chip-arrow" aria-hidden="true">↗</span></button>`;
      trackSlotEl.style.display = 'inline-flex';
      hasTrackFlight = true;
    } else {
      trackSlotEl.innerHTML = '';
      trackSlotEl.style.display = 'none';
    }
  }

  barEl.style.display = (hasCountdown || hasTrackFlight) ? 'flex' : 'none';
}

/**
 * Updates the single integrated status card:
 * Status badge, headline with highlighted city, subtitle, in-flight progress bar,
 * local and KST digital times with dates, weather icon, temp, description, and update time.
 */
async function updateStatusCard(statusData, now) {
  lastRenderedStatusKey = getStatusKey(statusData);

  // 1. Top Meta Strip (Live Clock)
  const metaLiveTimeEl = document.getElementById('meta-live-time-text');
  const metaTimes = formatMetaTime(now);
  if (metaLiveTimeEl) metaLiveTimeEl.textContent = metaTimes.liveStr;

  // 2. Status Badge Pill
  const badgePill = document.getElementById('status-badge-pill');
  const badgeTextEl = document.getElementById('status-badge-text');
  if (badgePill && badgeTextEl) {
    badgeTextEl.textContent = statusData.badgeText || '예정상 비행 중';
    badgePill.className = `status-badge-pill badge-${statusData.badgeType || 'flight'}`;
  }

  // 3. Headline & Subtitle
  const titleEl = document.getElementById('status-card-title');
  const descEl = document.getElementById('status-card-desc');
  if (titleEl) {
    if (statusData.status === STATUS_TYPES.IN_FLIGHT) {
      if (statusData.isReturningToKorea) {
        titleEl.innerHTML = `엄마는 <span class="status-city-highlight">한국</span>으로 오고 있어요`;
      } else if (statusData.cityHighlight) {
        const dir = getDirectionParticle(statusData.cityHighlight);
        titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${statusData.cityHighlight}</span>${dir} 날아가고 있어요`;
      } else {
        titleEl.textContent = statusData.title || '엄마의 일정을 확인하는 중...';
      }
    } else if (statusData.status === STATUS_TYPES.OVERSEAS_STAY && statusData.cityHighlight) {
      titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${statusData.cityHighlight}</span>에 머무르고 있어요`;
    } else if (statusData.status === STATUS_TYPES.COMMUTE_DEPARTURE) {
      const depCity = statusData.cityHighlight || '공항';
      const dir = getDirectionParticle(depCity);
      titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${depCity}</span>${dir} 출근 중이에요`;
    } else if (statusData.status === STATUS_TYPES.COMMUTE_RETURN) {
      const homeLabel = statusData.cityHighlight || '우리 집';
      const dir = getDirectionParticle(homeLabel);
      titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${homeLabel}</span>${dir} 퇴근 중이에요`;
    } else if (statusData.status === STATUS_TYPES.BRIEFING) {
      const depCity = statusData.cityHighlight || '공항';
      titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${depCity}</span>에서 브리핑 중이에요`;
    } else if (statusData.status === STATUS_TYPES.POST_ARRIVAL) {
      const arrAirportLabel = statusData.cityHighlight || '공항';
      const tail = statusData.postArrivalHeadlineTail || '에서 입국 수속 중이에요';
      titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${arrAirportLabel}</span>${tail}`;
    } else if (statusData.status === STATUS_TYPES.SPECIAL_DUTY && statusData.cityHighlight) {
      const tail = statusData.dutyHeadlineTail || ' 근무 중이에요';
      titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${statusData.cityHighlight}</span>${tail}`;
    } else if (statusData.status === STATUS_TYPES.HOME) {
      const homeLabel = statusData.cityHighlight || '우리 집';
      titleEl.innerHTML = `엄마는 <span class="status-city-highlight">${homeLabel}</span>에 있어요`;
    } else {
      titleEl.textContent = statusData.title || '엄마의 일정을 확인하는 중...';
    }
  }
  if (descEl) descEl.textContent = statusData.description;

  const remainingEl = document.getElementById('status-remaining-time');
  if (remainingEl) {
    if (statusData.status === STATUS_TYPES.IN_FLIGHT && statusData.remainingTimeText) {
      remainingEl.textContent = statusData.remainingTimeText;
      remainingEl.style.display = 'inline-block';
    } else {
      remainingEl.textContent = '';
      remainingEl.style.display = 'none';
    }
  }

  // 3-2. Return D-Day Countdown & Live Flight Tracking Bar
  updateStatusReturnAndTrackBar(statusData, now);

  // 4. In-flight Progress Bar
  const progressContainer = document.getElementById('status-progress-container');
  const progressFill = document.getElementById('status-progress-fill');
  if (statusData.status === STATUS_TYPES.IN_FLIGHT) {
    if (progressContainer) progressContainer.style.display = 'block';
    const pct = Math.min(100, Math.max(0, Math.round((statusData.progress || 0) * 100)));
    if (progressFill) progressFill.style.width = `${pct}%`;
  } else {
    if (progressContainer) progressContainer.style.display = 'none';
  }

  // 5. Digital Clocks (Left Column)
  const destTimeLabel = document.getElementById('status-dest-time-label');
  const destTimeEl = document.getElementById('status-dest-time');
  const destDateEl = document.getElementById('status-dest-date');
  const homeBlock = document.getElementById('status-home-block');
  const homeTimeEl = document.getElementById('status-home-time');

  const koreaTimes = formatTzDateTime(now, 'Asia/Seoul');
  const targetTz = statusData.airport && statusData.airport.tz ? statusData.airport.tz : 'Asia/Seoul';
  const targetTimes = formatTzDateTime(now, targetTz);

  if (
    statusData.status === STATUS_TYPES.BRIEFING ||
    statusData.status === STATUS_TYPES.POST_ARRIVAL ||
    statusData.status === STATUS_TYPES.COMMUTE_DEPARTURE ||
    statusData.status === STATUS_TYPES.COMMUTE_RETURN ||
    statusData.status === STATUS_TYPES.SPECIAL_DUTY
  ) {
    const depCity = statusData.destCityName || '출발지';
    if (destTimeLabel) destTimeLabel.textContent = `${depCity} · 한국 시각`;
    if (destTimeEl) destTimeEl.textContent = koreaTimes.timeStr;
    if (destDateEl) destDateEl.textContent = koreaTimes.dateStr;
    if (homeBlock) homeBlock.style.display = 'none';
  } else if (statusData.status === STATUS_TYPES.IN_FLIGHT || statusData.status === STATUS_TYPES.OVERSEAS_STAY) {
    const cityName = statusData.destCityName || '현지';
    if (destTimeLabel) destTimeLabel.textContent = `${cityName} 현지 시각`;
    if (destTimeEl) destTimeEl.textContent = targetTimes.timeStr;
    if (destDateEl) destDateEl.textContent = targetTimes.dateStr;

    if (homeBlock) homeBlock.style.display = 'block';
    if (homeTimeEl) homeTimeEl.textContent = koreaTimes.timeStr;
  } else {
    // HOME or UNKNOWN
    const homeLabel = statusData.status === STATUS_TYPES.HOME ? (statusData.cityHighlight || '우리 집') : '한국';
    if (destTimeLabel) destTimeLabel.textContent = `${homeLabel} · 한국 시각`;
    if (destTimeEl) destTimeEl.textContent = koreaTimes.timeStr;
    if (destDateEl) destDateEl.textContent = koreaTimes.dateStr;

    if (homeBlock) homeBlock.style.display = 'none';
  }

  // 6. Weather (Right Column)
  const weatherLabel = document.getElementById('status-weather-label');
  const weatherTempEl = document.getElementById('weather-temp');
  const weatherDescEl = document.getElementById('weather-desc');
  const weatherIconEl = document.getElementById('weather-icon');
  const weatherUpdatedEl = document.getElementById('weather-updated');

  if (weatherLabel) {
    if (statusData.status === STATUS_TYPES.IN_FLIGHT) {
      weatherLabel.textContent = `${statusData.destCityName || '도착지'} · 도착지 현재 날씨`;
    } else if (statusData.status === STATUS_TYPES.COMMUTE_DEPARTURE) {
      weatherLabel.textContent = `${statusData.destCityName || '공항'} · 공항 현재 날씨`;
    } else if (statusData.status === STATUS_TYPES.COMMUTE_RETURN) {
      weatherLabel.textContent = `${statusData.destCityName || '우리 집'} · 현재 날씨`;
    } else if (statusData.status === STATUS_TYPES.BRIEFING) {
      weatherLabel.textContent = `${statusData.destCityName || '출발 공항'} · 공항 현재 날씨`;
    } else if (statusData.status === STATUS_TYPES.POST_ARRIVAL) {
      weatherLabel.textContent = `${statusData.destCityName || '도착 공항'} · 공항 현재 날씨`;
    } else if (statusData.status === STATUS_TYPES.SPECIAL_DUTY) {
      weatherLabel.textContent = `${statusData.destCityName || '근무지'} · 현재 날씨`;
    } else if (statusData.status === STATUS_TYPES.OVERSEAS_STAY) {
      weatherLabel.textContent = `${statusData.destCityName || '현지'} · 현지 현재 날씨`;
    } else if (statusData.status === STATUS_TYPES.HOME) {
      weatherLabel.textContent = `${statusData.cityHighlight || '우리 집'} · 현재 날씨`;
    } else {
      weatherLabel.textContent = '현재 위치 날씨 안내';
    }
  }

  const targetAirport = statusData.weatherAirport;
  if (statusData.status === STATUS_TYPES.UNKNOWN) {
    if (weatherTempEl) weatherTempEl.textContent = '-';
    if (weatherDescEl) weatherDescEl.textContent = '일정 미등록';
    if (weatherIconEl) weatherIconEl.innerHTML = '';
    if (weatherUpdatedEl) weatherUpdatedEl.textContent = '-';
  } else if (targetAirport && typeof targetAirport.lat === 'number') {
    const weather = await fetchCurrentWeather(targetAirport.lat, targetAirport.lng);
    if (weatherTempEl) weatherTempEl.textContent = weather.tempText;
    if (weatherDescEl) weatherDescEl.textContent = weather.desc;
    if (weatherIconEl) weatherIconEl.innerHTML = weather.iconHtml;
    if (weatherUpdatedEl) weatherUpdatedEl.textContent = weather.updatedTime;
  } else {
    if (weatherTempEl) weatherTempEl.textContent = '확인 불가';
    if (weatherDescEl) weatherDescEl.textContent = '위치 정보 없음';
    if (weatherIconEl) weatherIconEl.innerHTML = '';
    if (weatherUpdatedEl) weatherUpdatedEl.textContent = '-';
  }
}

let journeyWeatherSeq = 0;

/**
 * Updates the NEXT JOURNEY / CURRENT JOURNEY card
 */
function updateJourneyCard(now, statusData = null) {
  const cardContainer = document.getElementById('journey-card-container');
  if (!cardContainer) return;

  const res = getCurrentOrNextJourney(now);

  if (res.type === 'NO_JOURNEY' || !res.journey) {
    cardContainer.innerHTML = `
      <div class="journey-empty-card">
        <span class="journey-badge-pill badge-none">여정 안내</span>
        <p class="journey-msg">${res.message || '예정된 여정이 없습니다.'}</p>
        <span class="subtext">한국 출발부터 귀국까지의 여정이 여기에 표시됩니다.</span>
      </div>
    `;
    return;
  }

  const j = res.journey;
  const isCurrent = res.isUnderway;

  const isInKorea = !isCurrent || j.isStandby || (
    statusData && [
      STATUS_TYPES.HOME,
      STATUS_TYPES.COMMUTE_DEPARTURE,
      STATUS_TYPES.BRIEFING,
      STATUS_TYPES.POST_ARRIVAL,
      STATUS_TYPES.COMMUTE_RETURN,
      STATUS_TYPES.SPECIAL_DUTY
    ].includes(statusData.status)
  );

  const destAirport = res.destAirport || j.mainDestAirport || null;
  const destCity = res.destCity || j.mainCity || '';
  const destArrUtc = res.destArrUtc || j.mainDestArrUtc || null;
  const showDestWeather = Boolean(isInKorea && destAirport && typeof destAirport.lat === 'number');
  const destWeatherLabel = destCity ? `도착예정지 날씨 · ${destCity}` : '도착예정지 날씨';
  const flightChipsHtml = renderFlightNumberChipsHtml(j.flights) || j.flightNumbers;

  cardContainer.innerHTML = `
    <div class="journey-active-card ${isCurrent ? 'is-current-journey' : 'is-next-journey'}">
      <div class="journey-card-header">
        <span class="journey-badge-pill ${res.badgeClass}">${res.label}</span>
        <span class="journey-route-text">${j.routeSummary}</span>
      </div>
      <div class="journey-card-body">
        <div class="journey-info-row">
          <div class="journey-info-item">
            <span class="info-label">한국 출발 (KST)</span>
            <span class="info-value">${j.depKstFormatted}</span>
            ${j.homeDepartureKstShort ? `<span class="journey-home-time-sub" title="${j.homeDepartureBreakdown || ''}">🚗 ${j.homeName || '우리 집'} 출발 예정 · <strong>${j.homeDepartureKstShort}</strong></span>` : ''}
          </div>
          <div class="journey-info-item">
            <span class="info-label">한국 도착 예정 (KST)</span>
            <span class="info-value ${!j.hasReturnFlight ? 'text-warning' : ''}">${j.arrKstFormatted}</span>
            ${j.hasReturnFlight && j.homeArrivalKstShort ? `<span class="journey-home-time-sub" title="${j.homeArrivalBreakdown || ''}">🏠 ${j.homeName || '우리 집'} 도착 예상 · <strong>${j.homeArrivalKstShort}</strong></span>` : ''}
          </div>
        </div>
        <div class="journey-info-row secondary-row ${showDestWeather ? 'has-dest-weather' : ''}">
          <div class="journey-info-item">
            <span class="info-label">주요 목적지</span>
            <span class="info-value">${j.destinations}</span>
          </div>
          <div class="journey-info-item">
            <span class="info-label">비행 편명 <span class="journey-track-hint">눌러서 실시간 추적</span></span>
            <div class="info-value journey-flight-chips">${flightChipsHtml}</div>
          </div>
          ${showDestWeather ? `
          <div class="journey-info-item journey-dest-weather-item is-clickable" id="journey-dest-weather-trigger" role="button" tabindex="0" title="눌러서 일정 기간 전체 날씨 보기" aria-label="${destWeatherLabel} 전체 일정 예보 보기">
            <span class="info-label journey-weather-label-row">
              <span>${destWeatherLabel}</span>
              <span class="journey-weather-more-hint">체류기간 전체 ↗</span>
            </span>
            <div class="info-value journey-weather-value" id="journey-dest-weather-value">
              <span class="journey-weather-loading">날씨 조회 중...</span>
            </div>
          </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  if (showDestWeather) {
    const triggerEl = document.getElementById('journey-dest-weather-trigger');
    if (triggerEl) {
      const openModal = () => openJourneyStayWeatherModal(destAirport, destCity, j);
      triggerEl.addEventListener('click', openModal);
      triggerEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openModal();
        }
      });
    }

    const reqId = ++journeyWeatherSeq;
    fetchDestinationWeather(destAirport.lat, destAirport.lng, destArrUtc).then((weather) => {
      if (reqId !== journeyWeatherSeq) return;
      const valEl = document.getElementById('journey-dest-weather-value');
      if (!valEl) return;
      if (weather && weather.available) {
        valEl.innerHTML = `
          <span class="journey-weather-icon">${weather.iconHtml}</span>
          <span class="journey-weather-temp">${weather.tempText}</span>
          <span class="journey-weather-desc">${weather.desc}</span>
        `;
      } else {
        valEl.innerHTML = `<span class="journey-weather-desc">${weather ? weather.tempText : '확인 불가'}</span>`;
      }
    });
  }
}

let journeyWeatherModalBound = false;
let stayWeatherModalSeq = 0;

function closeJourneyWeatherModal() {
  const modal = document.getElementById('journey-weather-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

function ensureJourneyWeatherModalListeners() {
  if (journeyWeatherModalBound) return;
  journeyWeatherModalBound = true;

  const modal = document.getElementById('journey-weather-modal');
  document.getElementById('btn-close-journey-weather')?.addEventListener('click', closeJourneyWeatherModal);
  document.getElementById('btn-done-journey-weather')?.addEventListener('click', closeJourneyWeatherModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeJourneyWeatherModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.classList.contains('is-active')) {
      closeJourneyWeatherModal();
    }
  });
}

/**
 * Computes destination local arrival date & local departure date for a journey.
 */
function resolveDestinationStayDateRange(destAirport, journey) {
  const destTz = destAirport?.tz || 'Asia/Seoul';
  const destCode = (destAirport?.code || '').toUpperCase();
  const legs = Array.isArray(journey?.flights) ? journey.flights : [];

  let arriveUtc = journey?.mainDestArrUtc || journey?.startUtc || null;
  let leaveUtc = null;

  for (const leg of legs) {
    if ((leg.to || '').toUpperCase() === destCode && leg.arrUtc) {
      arriveUtc = leg.arrUtc;
      break;
    }
  }

  for (let i = legs.length - 1; i >= 0; i--) {
    if ((legs[i].from || '').toUpperCase() === destCode && legs[i].depUtc) {
      leaveUtc = legs[i].depUtc;
      break;
    }
  }

  if (!leaveUtc && journey?.hasReturnFlight && journey?.endUtc) {
    leaveUtc = journey.endUtc;
  }

  const startDateStr = arriveUtc ? formatInTz(arriveUtc, destTz, { formatType: 'iso' }).slice(0, 10) : '';
  let endDateStr = leaveUtc ? formatInTz(leaveUtc, destTz, { formatType: 'iso' }).slice(0, 10) : '';

  if (startDateStr && !endDateStr) {
    // Open journey without return leg yet: show arrival day + next 2 days
    const d = new Date(`${startDateStr}T00:00:00Z`);
    if (!isNaN(d.getTime())) {
      d.setUTCDate(d.getUTCDate() + 2);
      endDateStr = d.toISOString().slice(0, 10);
    }
  }

  return { startDateStr, endDateStr: endDateStr || startDateStr, destTz };
}

async function openJourneyStayWeatherModal(destAirport, destCity, journey) {
  ensureJourneyWeatherModalListeners();
  const modal = document.getElementById('journey-weather-modal');
  const titleEl = document.getElementById('journey-weather-modal-title');
  const bodyEl = document.getElementById('journey-weather-modal-body');
  if (!modal || !bodyEl) return;

  const cityLabel = destCity || (destAirport?.city ? destAirport.city.split('/')[0] : destAirport?.code || '도착예정지');
  if (titleEl) {
    titleEl.textContent = `${cityLabel} 일정 전체 날씨`;
  }

  const { startDateStr, endDateStr, destTz } = resolveDestinationStayDateRange(destAirport, journey);
  const periodMeta = journey?.periodLabel ? `${journey.periodLabel}` : `${startDateStr} ~ ${endDateStr}`;

  bodyEl.innerHTML = `
    <div class="stay-weather-header-meta">
      <span>✈️ ${journey?.routeSummary || cityLabel}</span>
      <span>${periodMeta}</span>
    </div>
    <p class="subtext" style="text-align: center; padding: 20px 0;">${cityLabel} 현지 일별 예보를 불러오고 있습니다...</p>
  `;

  modal.classList.add('is-active');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');

  const reqId = ++stayWeatherModalSeq;
  const forecast = await fetchDestinationStayForecast(
    destAirport.lat,
    destAirport.lng,
    destTz,
    startDateStr,
    endDateStr
  );
  if (reqId !== stayWeatherModalSeq) return;

  if (!forecast || !forecast.available) {
    bodyEl.innerHTML = `
      <div class="stay-weather-header-meta">
        <span>✈️ ${journey?.routeSummary || cityLabel}</span>
        <span>${periodMeta}</span>
      </div>
      <div class="stay-weather-empty">${forecast?.error || '날씨 예보를 불러올 수 없습니다.'}</div>
    `;
    return;
  }

  const currentHtml = forecast.current ? `
    <div class="stay-weather-now-box">
      <span class="stay-weather-now-label">지금 ${cityLabel} 현재 날씨</span>
      <div class="stay-weather-now-val">
        <span class="stay-weather-icon">${forecast.current.iconHtml}</span>
        <strong>${forecast.current.tempText}</strong>
        <span>${forecast.current.desc}</span>
      </div>
    </div>
  ` : '';

  const daysHtml = forecast.days.map((d) => {
    if (!d.available) {
      return `
        <div class="stay-weather-day-row is-unavailable">
          <div class="stay-weather-day-left">
            <span class="stay-weather-date">${d.label}</span>
            <span class="stay-weather-role">${d.dayRole}</span>
          </div>
          <div class="stay-weather-unavail-msg">${d.desc}</div>
        </div>
      `;
    }

    const rainHtml = (typeof d.precipProb === 'number' && d.precipProb >= 10)
      ? `<span class="stay-weather-rain">💧 ${d.precipProb}%</span>`
      : '';
    const tempHtml = (d.tempMin !== null && d.tempMax !== null)
      ? `<span class="stay-weather-temp-range"><span class="temp-min">${d.tempMin}°</span> / <strong class="temp-max">${d.tempMax}°</strong></span>`
      : '';

    return `
      <div class="stay-weather-day-row">
        <div class="stay-weather-day-left">
          <span class="stay-weather-date">${d.label}</span>
          <span class="stay-weather-role">${d.dayRole}</span>
        </div>
        <div class="stay-weather-day-mid">
          <span class="stay-weather-icon">${d.iconHtml}</span>
          <span class="stay-weather-desc">${d.desc}</span>
          ${rainHtml}
        </div>
        <div class="stay-weather-day-right">
          ${tempHtml}
        </div>
      </div>
    `;
  }).join('');

  bodyEl.innerHTML = `
    <div class="stay-weather-header-meta">
      <span>✈️ ${journey?.routeSummary || cityLabel}</span>
      <span>${periodMeta} · 현지 날짜 기준</span>
    </div>
    ${currentHtml}
    <div class="stay-weather-days-list">
      ${daysHtml}
    </div>
    ${!forecast.hasAnyForecast ? '<p class="subtext" style="margin: 0; font-size: 0.78rem;">* Open-Meteo 일별 예보는 오늘부터 최대 16일 이내 일정에 대해 제공됩니다.</p>' : ''}
  `;
}

// Start app on DOMContentLoaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
