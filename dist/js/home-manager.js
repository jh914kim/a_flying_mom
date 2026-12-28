/**
 * flying mom - Home Location Manager
 * Manages user-defined home location, address geocoding via Kakao Postcode, GPS lookup, and Leaflet interactive map picker.
 */

import {
  getHomeBase,
  saveHomeBase,
  resetHomeBase,
  GWACHEON_BASE,
  calculateAutoCommuteMinutes,
  getCommuteOverrides,
  saveCommuteOverrides,
  clearCommuteOverrides,
  getBriefingSettings,
  saveBriefingSettings,
  resetBriefingSettings,
  DEFAULT_BRIEFING_SETTINGS,
  getPostArrivalSettings,
  savePostArrivalSettings,
  resetPostArrivalSettings,
  DEFAULT_POST_ARRIVAL_SETTINGS,
  getDepartureBufferMinutes,
  saveDepartureBufferMinutes,
  resetDepartureBufferMinutes,
  DEFAULT_DEPARTURE_BUFFER_MINUTES
} from './airports.js?v=29';
import { getCurrentThemeConfig } from './theme.js';
import { showToast, showConfirm } from './ui-feedback.js?v=29';

function updateHomeCommutePreview(lat, lng) {
  const previewEl = document.getElementById('home-commute-preview');
  if (!previewEl || isNaN(lat) || isNaN(lng)) return;

  const icnAuto = calculateAutoCommuteMinutes({ lat, lng }, { code: 'ICN', lat: 37.4602, lng: 126.4407 });
  const gmpAuto = calculateAutoCommuteMinutes({ lat, lng }, { code: 'GMP', lat: 37.5583, lng: 126.7906 });

  const icnInput = document.getElementById('input-commute-icn');
  const gmpInput = document.getElementById('input-commute-gmp');
  const icnManual = icnInput && icnInput.value.trim() !== '' ? parseInt(icnInput.value, 10) : null;
  const gmpManual = gmpInput && gmpInput.value.trim() !== '' ? parseInt(gmpInput.value, 10) : null;

  if (icnInput) icnInput.placeholder = `자동 ${icnAuto}분`;
  if (gmpInput) gmpInput.placeholder = `자동 ${gmpAuto}분`;

  const icnText = (Number.isFinite(icnManual) && icnManual >= 10)
    ? `${icnManual}분(직접)`
    : `약 ${icnAuto}분`;
  const gmpText = (Number.isFinite(gmpManual) && gmpManual >= 10)
    ? `${gmpManual}분(직접)`
    : `약 ${gmpAuto}분`;

  previewEl.textContent = `인천공항(T2) ${icnText} · 김포공항 ${gmpText}`;
}

let pickerMap = null;
let pickerMarker = null;

/**
 * Initializes home location manager event listeners
 */
export function initHomeManager() {
  const modal = document.getElementById('home-modal');
  const btnOpen = document.getElementById('btn-open-home-modal');
  const btnClose = document.getElementById('btn-close-home-modal');
  const btnCancel = document.getElementById('btn-cancel-home');
  const btnSave = document.getElementById('btn-save-home');
  const btnReset = document.getElementById('btn-reset-home-default');
  const btnGps = document.getElementById('btn-home-gps');
  const btnDaum = document.getElementById('btn-daum-postcode');
  const addrInput = document.getElementById('input-home-address');
  const latInput = document.getElementById('input-home-lat');
  const lngInput = document.getElementById('input-home-lng');
  const icnInput = document.getElementById('input-commute-icn');
  const gmpInput = document.getElementById('input-commute-gmp');

  btnOpen?.addEventListener('click', () => {
    openHomeModal();
  });

  btnClose?.addEventListener('click', () => {
    closeHomeModal();
  });

  btnCancel?.addEventListener('click', () => {
    closeHomeModal();
  });

  btnSave?.addEventListener('click', () => {
    handleSaveHome();
  });

  btnReset?.addEventListener('click', () => {
    handleResetHome();
  });

  // Clicking either the address input box or the "주소 검색" button triggers Kakao Postcode
  addrInput?.addEventListener('click', () => {
    handleDaumPostcode();
  });

  btnDaum?.addEventListener('click', () => {
    handleDaumPostcode();
  });

  btnGps?.addEventListener('click', () => {
    handleGpsLocation();
  });

  // Coordinate manual inputs change listener
  const updateFromCoords = () => {
    const lat = parseFloat(latInput?.value);
    const lng = parseFloat(lngInput?.value);
    if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      updatePickerMarker(lat, lng, false);
      if (pickerMap) {
        pickerMap.panTo([lat, lng]);
      }
    }
  };

  latInput?.addEventListener('change', updateFromCoords);
  lngInput?.addEventListener('change', updateFromCoords);

  const refreshPreview = () => {
    const lat = parseFloat(latInput?.value);
    const lng = parseFloat(lngInput?.value);
    if (!isNaN(lat) && !isNaN(lng)) {
      updateHomeCommutePreview(lat, lng);
    }
  };
  icnInput?.addEventListener('input', refreshPreview);
  gmpInput?.addEventListener('input', refreshPreview);

  // Close on backdrop click & Escape key
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) {
      closeHomeModal();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.classList.contains('is-active')) {
      const confirmModal = document.getElementById('app-confirm-modal');
      if (confirmModal && confirmModal.classList.contains('is-active')) return;
      closeHomeModal();
    }
  });
}

/**
 * Opens the home location modal and populates with current data
 */
export function openHomeModal() {
  const modal = document.getElementById('home-modal');
  if (!modal) return;

  const currentHome = getHomeBase();
  const commuteOverrides = getCommuteOverrides();
  const briefingSettings = getBriefingSettings();
  const postArrivalSettings = getPostArrivalSettings();

  const nameInput = document.getElementById('input-home-name');
  const addrInput = document.getElementById('input-home-address');
  const detailInput = document.getElementById('input-home-address-detail');
  const latInput = document.getElementById('input-home-lat');
  const lngInput = document.getElementById('input-home-lng');
  const icnInput = document.getElementById('input-commute-icn');
  const gmpInput = document.getElementById('input-commute-gmp');
  const domBriefInput = document.getElementById('input-briefing-domestic');
  const intlBriefInput = document.getElementById('input-briefing-international');
  const domPostArrInput = document.getElementById('input-post-arrival-domestic');
  const intlPostArrInput = document.getElementById('input-post-arrival-international');
  const depBufferInput = document.getElementById('input-departure-buffer');
  const displayName = document.getElementById('home-display-name');
  const displayAddress = document.getElementById('home-display-address');
  const currentBadge = document.getElementById('home-current-badge');

  if (nameInput) nameInput.value = currentHome.name || '우리 집';
  if (addrInput) addrInput.value = currentHome.address || '';
  if (detailInput) detailInput.value = '';
  if (latInput) latInput.value = Number(currentHome.lat).toFixed(6);
  if (lngInput) lngInput.value = Number(currentHome.lng).toFixed(6);

  if (icnInput) icnInput.value = typeof commuteOverrides.ICN === 'number' ? String(commuteOverrides.ICN) : '';
  if (gmpInput) gmpInput.value = typeof commuteOverrides.GMP === 'number' ? String(commuteOverrides.GMP) : '';
  if (domBriefInput) domBriefInput.value = String(briefingSettings.domesticMinutes ?? DEFAULT_BRIEFING_SETTINGS.domesticMinutes);
  if (intlBriefInput) intlBriefInput.value = String(briefingSettings.internationalMinutes ?? DEFAULT_BRIEFING_SETTINGS.internationalMinutes);
  if (domPostArrInput) domPostArrInput.value = String(postArrivalSettings.domesticMinutes ?? DEFAULT_POST_ARRIVAL_SETTINGS.domesticMinutes);
  if (intlPostArrInput) intlPostArrInput.value = String(postArrivalSettings.internationalMinutes ?? DEFAULT_POST_ARRIVAL_SETTINGS.internationalMinutes);
  if (depBufferInput) depBufferInput.value = String(getDepartureBufferMinutes());

  if (displayName) displayName.textContent = currentHome.name || '우리 집';
  if (displayAddress) displayAddress.textContent = currentHome.address || '대한민국';

  updateHomeCommutePreview(currentHome.lat, currentHome.lng);

  const isCustom = localStorage.getItem('flyingmom_home_base') !== null;
  if (currentBadge) {
    currentBadge.textContent = isCustom ? '사용자 등록 위치' : '기본값 (과천 본가)';
  }

  modal.classList.add('is-active');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');

  // Initialize or re-center interactive picker map
  setTimeout(() => {
    setupPickerMap(currentHome.lat, currentHome.lng);
  }, 150);
}

/**
 * Closes the home location modal
 */
export function closeHomeModal() {
  const modal = document.getElementById('home-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

/**
 * Initializes Leaflet map inside the modal
 */
function setupPickerMap(lat, lng) {
  const canvasEl = document.getElementById('home-picker-map');
  if (!canvasEl || !window.L) return;

  const L = window.L;

  if (!pickerMap) {
    pickerMap = L.map('home-picker-map', {
      center: [lat, lng],
      zoom: 14,
      zoomControl: true,
      attributionControl: false
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      subdomains: ['a', 'b', 'c']
    }).addTo(pickerMap);

    // Map click moves marker
    pickerMap.on('click', (e) => {
      const { lat: clickedLat, lng: clickedLng } = e.latlng;
      updatePickerMarker(clickedLat, clickedLng, true);
      reverseGeocode(clickedLat, clickedLng);
    });
  } else {
    pickerMap.invalidateSize();
    pickerMap.setView([lat, lng], 14);
  }

  updatePickerMarker(lat, lng, false);
}

/**
 * Updates marker on the picker map
 */
function updatePickerMarker(lat, lng, syncInputs = true) {
  if (!pickerMap || !window.L) return;
  const L = window.L;
  const theme = getCurrentThemeConfig();

  const homeSvg = `
    <div style="width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; background: #ffffff; border: 2.5px solid ${theme.primaryColor || '#1a73e8'}; border-radius: 50%; box-shadow: 0 3px 8px rgba(0,0,0,0.3);">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${theme.primaryColor || '#1a73e8'}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
        <polyline points="9 22 9 12 15 12 15 22"/>
      </svg>
    </div>
  `;

  const customIcon = L.divIcon({
    className: 'picker-home-marker',
    html: homeSvg,
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });

  if (pickerMarker) {
    pickerMarker.setLatLng([lat, lng]);
  } else {
    pickerMarker = L.marker([lat, lng], {
      icon: customIcon,
      draggable: true
    }).addTo(pickerMap);

    pickerMarker.on('dragend', () => {
      const pos = pickerMarker.getLatLng();
      updatePickerMarker(pos.lat, pos.lng, true);
      reverseGeocode(pos.lat, pos.lng);
    });
  }

  if (syncInputs) {
    const latInput = document.getElementById('input-home-lat');
    const lngInput = document.getElementById('input-home-lng');
    if (latInput) latInput.value = Number(lat).toFixed(6);
    if (lngInput) lngInput.value = Number(lng).toFixed(6);
  }
  updateHomeCommutePreview(lat, lng);
}

/**
 * Generates smart address candidates for geocoding.
 */
function generateAddressCandidates(raw) {
  const clean = raw.trim();
  const candidates = [];

  // 1. Korean road names: attach numbers/길/로 (과천대로 8길 -> 과천대로8길)
  const normRoad = clean.replace(/([가-힣]+(?:대로|로|길))\s+(\d+(?:번?길)?)/g, '$1$2');
  if (normRoad !== clean) {
    candidates.push(normRoad);
  }
  candidates.push(clean);

  // 2. Strip trailing building/house number
  const noNum = normRoad.replace(/\s+\d+(?:-\d+)?$/, '').trim();
  if (noNum && noNum !== normRoad && !candidates.includes(noNum)) {
    candidates.push(noNum);
  }

  // 3. Strip sub-road (e.g. '과천대로8길' -> '과천대로')
  const primaryRoad = noNum.replace(/\d+번?길$/, '').trim();
  if (primaryRoad && primaryRoad !== noNum && !candidates.includes(primaryRoad)) {
    candidates.push(primaryRoad);
  }

  // 4. Try words slice if multi-word
  const words = clean.split(/\s+/);
  if (words.length >= 3) {
    const sub = words.slice(-2).join(' ').replace(/([가-힣]+(?:대로|로|길))\s+(\d+(?:번?길)?)/g, '$1$2');
    if (!candidates.includes(sub)) {
      candidates.push(sub);
    }
  }

  return candidates;
}

/**
 * Geocode query via Nominatim and return {lat, lng} or null
 */
async function geocodeAddress(query) {
  const candidates = generateAddressCandidates(query);

  for (const cand of candidates) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cand)}&limit=1`;
      const resp = await fetch(url, {
        headers: { 'Accept-Language': 'ko,en' }
      });
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data) && data.length > 0) {
          return {
            lat: parseFloat(data[0].lat),
            lng: parseFloat(data[0].lon)
          };
        }
      }
    } catch (e) {
      // Continue next candidate
    }
  }
  return null;
}

/**
 * Daum / Kakao Postcode official address search integration
 */
export function handleDaumPostcode() {
  if (!window.daum || !window.daum.Postcode) {
    showToast('카카오 주소 검색 모듈을 불러오는 중입니다. 잠시 후 다시 시도해주세요.', 'warning');
    return;
  }

  new window.daum.Postcode({
    oncomplete: async (data) => {
      // Full road or jibun address
      const roadAddr = data.roadAddress || data.jibunAddress;
      const extraAddr = data.buildingName ? ` (${data.buildingName})` : '';
      const fullDisplayAddr = roadAddr + extraAddr;

      const addrInput = document.getElementById('input-home-address');
      const detailInput = document.getElementById('input-home-address-detail');

      if (addrInput) addrInput.value = fullDisplayAddr;
      if (detailInput) detailInput.focus();

      // Geocode and update coordinates and map
      let coords = await geocodeAddress(roadAddr);

      // Fallback 1: try jibun address if road address geocoding failed
      if (!coords && data.jibunAddress) {
        coords = await geocodeAddress(data.jibunAddress);
      }

      // Fallback 2: try sigungu + bname (e.g. 과천시 갈현동)
      if (!coords && (data.sigungu || data.sido)) {
        const fallbackRegion = `${data.sido || ''} ${data.sigungu || ''} ${data.bname || ''}`.trim();
        if (fallbackRegion) {
          coords = await geocodeAddress(fallbackRegion);
        }
      }

      if (coords && !isNaN(coords.lat) && !isNaN(coords.lng)) {
        updatePickerMarker(coords.lat, coords.lng, true);
        if (pickerMap) {
          pickerMap.setView([coords.lat, coords.lng], 16);
        }
      }
    }
  }).open();
}

/**
 * Reverse geocode coords into human readable address
 */
async function reverseGeocode(lat, lng) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
    const resp = await fetch(url, {
      headers: { 'Accept-Language': 'ko,en' }
    });
    if (!resp.ok) return;
    const data = await resp.json();
    if (data && data.display_name) {
      const addrInput = document.getElementById('input-home-address');
      if (addrInput && !addrInput.value) {
        addrInput.value = data.display_name;
      }
    }
  } catch (e) {
    // Graceful fallback
  }
}

/**
 * Get device GPS coordinates
 */
function handleGpsLocation() {
  if (!navigator.geolocation) {
    showToast('사용 중인 브라우저 또는 기기에서 GPS 위치 기능을 지원하지 않습니다.', 'error');
    return;
  }

  const btnGps = document.getElementById('btn-home-gps');
  const originalText = btnGps?.innerHTML;
  if (btnGps) {
    btnGps.disabled = true;
    btnGps.innerHTML = '현재 위치를 찾는 중...';
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (btnGps) {
        btnGps.disabled = false;
        btnGps.innerHTML = originalText;
      }
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      updatePickerMarker(lat, lng, true);
      if (pickerMap) {
        pickerMap.setView([lat, lng], 15);
      }
      reverseGeocode(lat, lng);
      showToast('현재 위치 좌표가 설정되었습니다. 명칭과 이동시간을 확인한 뒤 [저장하기]를 눌러주세요.', 'success');
    },
    () => {
      if (btnGps) {
        btnGps.disabled = false;
        btnGps.innerHTML = originalText;
      }
      showToast('현재 위치를 가져오지 못했습니다. 위치 권한을 확인하거나 지도를 직접 터치해 지정해주세요.', 'warning', 4200);
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

/**
 * Save home location, commute time overrides, and briefing lead times
 */
function handleSaveHome() {
  const nameInput = document.getElementById('input-home-name');
  const addrInput = document.getElementById('input-home-address');
  const detailInput = document.getElementById('input-home-address-detail');
  const latInput = document.getElementById('input-home-lat');
  const lngInput = document.getElementById('input-home-lng');
  const icnInput = document.getElementById('input-commute-icn');
  const gmpInput = document.getElementById('input-commute-gmp');
  const domBriefInput = document.getElementById('input-briefing-domestic');
  const intlBriefInput = document.getElementById('input-briefing-international');
  const domPostArrInput = document.getElementById('input-post-arrival-domestic');
  const intlPostArrInput = document.getElementById('input-post-arrival-international');
  const depBufferInput = document.getElementById('input-departure-buffer');

  const name = (nameInput?.value || '').trim() || '우리 집';
  const baseAddr = (addrInput?.value || '').trim();
  const detailAddr = (detailInput?.value || '').trim();

  let address = baseAddr;
  if (detailAddr) {
    address = baseAddr ? `${baseAddr} ${detailAddr}` : detailAddr;
  }

  const lat = parseFloat(latInput?.value);
  const lng = parseFloat(lngInput?.value);

  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    showToast('유효한 위도와 경도 좌표를 지정해주세요. (지도 터치 또는 주소 검색 이용)', 'error');
    return;
  }

  const icnRaw = (icnInput?.value || '').trim();
  const gmpRaw = (gmpInput?.value || '').trim();
  const overrides = {};
  if (icnRaw !== '') {
    const icnVal = Number(icnRaw);
    if (!Number.isFinite(icnVal) || icnVal < 10 || icnVal > 240) {
      showToast('인천공항 이동시간은 10~240분 사이로 입력하거나 비워두세요(자동 계산).', 'error');
      icnInput?.focus();
      return;
    }
    overrides.ICN = Math.round(icnVal);
  }
  if (gmpRaw !== '') {
    const gmpVal = Number(gmpRaw);
    if (!Number.isFinite(gmpVal) || gmpVal < 10 || gmpVal > 240) {
      showToast('김포공항 이동시간은 10~240분 사이로 입력하거나 비워두세요(자동 계산).', 'error');
      gmpInput?.focus();
      return;
    }
    overrides.GMP = Math.round(gmpVal);
  }

  const domBrief = Number((domBriefInput?.value || '').trim() || DEFAULT_BRIEFING_SETTINGS.domesticMinutes);
  const intlBrief = Number((intlBriefInput?.value || '').trim() || DEFAULT_BRIEFING_SETTINGS.internationalMinutes);
  if (!Number.isFinite(domBrief) || domBrief < 15 || domBrief > 240 || !Number.isFinite(intlBrief) || intlBrief < 15 || intlBrief > 300) {
    showToast('브리핑 시작 시간은 국내선 15~240분, 국제선 15~300분 사이로 입력해주세요.', 'error');
    return;
  }

  const domPostArrRaw = (domPostArrInput?.value || '').trim();
  const intlPostArrRaw = (intlPostArrInput?.value || '').trim();
  const domPostArr = domPostArrRaw === '' ? DEFAULT_POST_ARRIVAL_SETTINGS.domesticMinutes : Number(domPostArrRaw);
  const intlPostArr = intlPostArrRaw === '' ? DEFAULT_POST_ARRIVAL_SETTINGS.internationalMinutes : Number(intlPostArrRaw);
  if (!Number.isFinite(domPostArr) || domPostArr < 0 || domPostArr > 120 || !Number.isFinite(intlPostArr) || intlPostArr < 0 || intlPostArr > 180) {
    showToast('도착 후 준비·입국 수속 시간은 국내선 0~120분, 국제선 0~180분 사이로 입력해주세요.', 'error');
    return;
  }

  const depBufferRaw = (depBufferInput?.value || '').trim();
  const depBuffer = depBufferRaw === '' ? DEFAULT_DEPARTURE_BUFFER_MINUTES : Number(depBufferRaw);
  if (!Number.isFinite(depBuffer) || depBuffer < 0 || depBuffer > 120) {
    showToast('출근 여유시간은 0~120분 사이로 입력해주세요.', 'error');
    depBufferInput?.focus();
    return;
  }

  const city = name;
  const homeData = {
    code: 'HOME',
    name: name,
    address: address || `${name} (대한민국)`,
    city: city,
    cityEn: 'Home',
    country: '대한민국',
    countryEn: 'South Korea',
    lat: lat,
    lng: lng,
    tz: 'Asia/Seoul'
  };

  saveCommuteOverrides(overrides);
  saveBriefingSettings({
    domesticMinutes: domBrief,
    internationalMinutes: intlBrief
  });
  savePostArrivalSettings({
    domesticMinutes: domPostArr,
    internationalMinutes: intlPostArr
  });
  saveDepartureBufferMinutes(depBuffer);
  const ok = saveHomeBase(homeData);
  if (ok) {
    closeHomeModal();
    showToast(`집 위치("${name}")와 이동·브리핑·출근 여유 설정이 저장되었습니다.`, 'success');
  } else {
    showToast('저장 중 오류가 발생했습니다.', 'error');
  }
}

/**
 * Reset home location, commute overrides, briefing lead times, post-arrival buffer, and departure buffer to defaults
 */
async function handleResetHome() {
  const confirmed = await showConfirm({
    title: '기본값 복원',
    message: '집 위치(과천 본가)와 공항 이동·브리핑·입국 수속·출근 여유 시간을 모두 기본값으로 복원할까요?',
    confirmText: '복원하기',
    cancelText: '취소'
  });
  if (confirmed) {
    clearCommuteOverrides();
    resetBriefingSettings();
    resetPostArrivalSettings();
    resetDepartureBufferMinutes();
    resetHomeBase();
    openHomeModal();
    showToast('집 위치 및 출퇴근·브리핑 설정이 기본값으로 복원되었습니다.', 'success');
  }
}
