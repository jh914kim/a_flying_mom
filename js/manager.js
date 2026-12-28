import { initHomeManager } from './home-manager.js?v=27';
/**
 * flying mom - Schedule Manager Modal & Editor
 * Fullscreen mobile responsive editor, photo OCR import, text paste parser,
 * JSON backup/restore with deep verification, row numbering, uncertainty highlights,
 * field jump-on-error, and confirmation guard checkbox.
 */

import {
  saveMonthSchedule,
  deleteMonthSchedule,
  getMonthSchedule,
  getSavedMonths,
  validateMonthSchedule,
  sortFlightsChronologically,
  exportFullBackup,
  validateFullBackup,
  importFullBackup
} from './storage.js?v=27';
import { searchAirports, getAirport } from './airports.js?v=27';
import { parseFlightTime, formatInTz } from './timezone.js';
import { recognizeSchedulePhoto, recognizeKoreanAirNewPhoto, parseScheduleText } from './ocr.js?v=27';
import { refreshAllViews } from './app.js?v=27';
import { applyTheme } from './theme.js';
import { getSkdCodeInfo, isSkdExceptionCode, isStandbySkdCode } from './skd-codes.js?v=27';
import { showToast, showConfirm } from './ui-feedback.js?v=27';
import { initQrShare, openQrExportModal, openQrScanModal } from './qr-share.js?v=27';

let currentEditingMonth = ''; // 'YYYY-MM'
let flightRows = []; // [{ number, from, to, departure, arrival, isUncertain }]
let isModalOpen = false;

/**
 * Synchronize current input field values from DOM into flightRows array
 */
function syncDOMToFlightRows() {
  for (let i = 0; i < flightRows.length; i++) {
    const numEl = document.getElementById(`flt-num-${i}`);
    const fromEl = document.getElementById(`flt-from-${i}`);
    const toEl = document.getElementById(`flt-to-${i}`);
    const depEl = document.getElementById(`flt-dep-${i}`);
    const arrEl = document.getElementById(`flt-arr-${i}`);

    if (numEl) flightRows[i].number = numEl.value.trim().toUpperCase();
    if (fromEl) flightRows[i].from = fromEl.value.trim().toUpperCase();
    if (toEl) flightRows[i].to = toEl.value.trim().toUpperCase();
    if (depEl) flightRows[i].departure = depEl.value.trim();
    if (arrEl) flightRows[i].arrival = arrEl.value.trim();
  }
}

/**
 * Open the Schedule Management Modal
 */
export function openManagerModal(defaultMonth = null) {
  const modal = document.getElementById('manager-modal');
  if (!modal) return;

  const currentMonthStr = formatInTz(new Date(), 'Asia/Seoul', { formatType: 'iso' }).slice(0, 7);

  currentEditingMonth = defaultMonth || currentMonthStr;

  // Initialize input values
  const monthInput = document.getElementById('mgmt-month-input');
  if (monthInput) monthInput.value = currentEditingMonth;

  loadMonthIntoEditor(currentEditingMonth);

  modal.classList.add('is-active');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  isModalOpen = true;
}

/**
 * Close the modal
 */
export function closeManagerModal() {
  const modal = document.getElementById('manager-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  isModalOpen = false;
  window.dispatchEvent(new CustomEvent('managerModalClosed'));
}

/**
 * Loads an existing month schedule from localStorage into the editor
 */
export function loadMonthIntoEditor(yearMonth) {
  currentEditingMonth = yearMonth;

  // Keep download button label concise
  const downloadLabel = document.getElementById('btn-download-month-label');
  if (downloadLabel) {
    downloadLabel.textContent = '파일 내려받기';
  }

  const existing = getMonthSchedule(yearMonth);
  const timeBasisSelect = document.getElementById('mgmt-timebasis-select');
  const homeSelect = document.getElementById('mgmt-home-select');
  const confirmCheck = document.getElementById('mgmt-confirm-check');
  const saveBtn = document.getElementById('mgmt-save-btn');

  if (confirmCheck) confirmCheck.checked = false;
  if (saveBtn) saveBtn.disabled = true;

  if (existing) {
    // Default timeBasis to 'local' ("각 공항 현지 시간")
    const basis = existing.timeBasis === 'korea' ? 'local' : (existing.timeBasis || 'local');
    if (timeBasisSelect) timeBasisSelect.value = basis;
    if (homeSelect) homeSelect.value = existing.home || 'ICN';
    flightRows = (existing.flights || []).map(f => ({
      ...f,
      isUncertain: { number: false, from: false, to: false, departure: false, arrival: false }
    }));
  } else {
    // Blank state for new month: default timeBasis to local
    if (timeBasisSelect) timeBasisSelect.value = 'local';
    flightRows = [];
  }

  renderFlightRows();
}

/**
 * Renders flight rows table/cards
 */
export function renderFlightRows() {
  const container = document.getElementById('mgmt-flight-rows-container');
  if (!container) return;

  container.innerHTML = '';

  if (flightRows.length === 0) {
    container.innerHTML = `
      <div class="empty-editor-notice">
        <p>비행 일정이 비어 있습니다. 사진을 업로드하거나 직접 추가해주세요.</p>
        <div class="empty-editor-actions">
          <button type="button" class="btn btn-outline" id="btn-add-first-row">+ 첫 비행 직접 추가</button>
        </div>
      </div>
    `;

    document.getElementById('btn-add-first-row')?.addEventListener('click', () => {
      addNewRow();
    });

    return;
  }

  flightRows.forEach((row, idx) => {
    const rowEl = createFlightRowElement(row, idx);
    container.appendChild(rowEl);
  });
}

/**
 * Creates single flight row DOM element with 1, 2, 3 numbering and uncertain highlight
 */
function createFlightRowElement(row, idx) {
  const card = document.createElement('div');
  const unc = row.isUncertain || {};
  const hasAnyUncertain = Boolean(unc.number || unc.from || unc.to || unc.departure || unc.arrival);
  const hasMissingOrInvalid =
    !row.number ||
    !row.from || !getAirport(row.from) ||
    !row.to || !getAirport(row.to) ||
    !row.departure ||
    !row.arrival;

  const skdInfo = getSkdCodeInfo(row.number);
  const rowTypeLabel = skdInfo ? `${skdInfo.shortLabel}(${skdInfo.code})` : '비행';

  card.className = `mgmt-row-card${hasMissingOrInvalid ? ' row-error' : ''}`;
  card.id = `flight-row-${idx}`;

  card.innerHTML = `
    <div class="mgmt-row-header">
      <div class="mgmt-row-header-left">
        <span class="row-num-badge">${idx + 1}번 ${rowTypeLabel}</span>
        <div class="mgmt-flt-num-inline">
          <label for="flt-num-${idx}">편명</label>
          <input type="text" id="flt-num-${idx}" class="form-input form-input-compact ${unc.number ? 'highlight-uncertain' : ''} ${!row.number ? 'field-error' : ''}" 
                 value="${row.number || ''}" placeholder="예: 272" maxlength="10">
        </div>
        ${hasAnyUncertain ? '<span class="uncertain-badge" style="font-size:11px; background:#FEF7E0; color:#B06000; border:1px solid #FBC02D; border-radius:4px; padding:2px 6px; font-weight:600;">확인 필요</span>' : ''}
      </div>
      <button type="button" class="btn-delete-row" data-idx="${idx}" title="삭제" aria-label="${idx + 1}번 비행 삭제">
        <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>
    <div class="mgmt-row-body">
      <!-- 출발 라인: 출발 공항 + 출발 날짜/시각 -->
      <div class="mgmt-flight-line">
        <div class="form-group autocomplete-wrapper mgmt-col-airport">
          <label for="flt-from-${idx}">출발 공항</label>
          <input type="text" id="flt-from-${idx}" class="form-input form-input-compact ${unc.from ? 'highlight-uncertain' : ''} ${(!row.from || !getAirport(row.from)) ? 'field-error' : ''}" 
                 value="${row.from || ''}" placeholder="예: ICN" maxlength="3" uppercase>
          <div class="autocomplete-dropdown" id="dropdown-from-${idx}"></div>
        </div>
        <div class="form-group mgmt-col-datetime">
          <label for="flt-dep-${idx}">출발 날짜/시각</label>
          <input type="datetime-local" id="flt-dep-${idx}" class="form-input form-input-compact ${unc.departure ? 'highlight-uncertain' : ''} ${!row.departure ? 'field-error' : ''}" 
                 value="${row.departure || ''}">
        </div>
      </div>
      <!-- 도착 라인: 도착 공항 + 도착 날짜/시각 -->
      <div class="mgmt-flight-line">
        <div class="form-group autocomplete-wrapper mgmt-col-airport">
          <label for="flt-to-${idx}">도착 공항</label>
          <input type="text" id="flt-to-${idx}" class="form-input form-input-compact ${unc.to ? 'highlight-uncertain' : ''} ${(!row.to || !getAirport(row.to)) ? 'field-error' : ''}" 
                 value="${row.to || ''}" placeholder="예: SEA" maxlength="3" uppercase>
          <div class="autocomplete-dropdown" id="dropdown-to-${idx}"></div>
        </div>
        <div class="form-group mgmt-col-datetime">
          <label for="flt-arr-${idx}">도착 날짜/시각</label>
          <input type="datetime-local" id="flt-arr-${idx}" class="form-input form-input-compact ${unc.arrival ? 'highlight-uncertain' : ''} ${!row.arrival ? 'field-error' : ''}" 
                 value="${row.arrival || ''}">
        </div>
      </div>
    </div>
  `;

  // Attach input listeners
  const numInput = card.querySelector(`#flt-num-${idx}`);
  numInput.oninput = (e) => {
    flightRows[idx].number = e.target.value.toUpperCase();
    flightRows[idx].isUncertain.number = false;
    numInput.classList.remove('highlight-uncertain', 'field-error');
  };

  const fromInput = card.querySelector(`#flt-from-${idx}`);
  setupAirportAutocomplete(fromInput, card.querySelector(`#dropdown-from-${idx}`), (code) => {
    flightRows[idx].from = code;
    flightRows[idx].isUncertain.from = false;
    fromInput.classList.remove('highlight-uncertain', 'field-error');
  });

  const toInput = card.querySelector(`#flt-to-${idx}`);
  setupAirportAutocomplete(toInput, card.querySelector(`#dropdown-to-${idx}`), (code) => {
    flightRows[idx].to = code;
    flightRows[idx].isUncertain.to = false;
    toInput.classList.remove('highlight-uncertain', 'field-error');
  });

  const depInput = card.querySelector(`#flt-dep-${idx}`);
  depInput.onchange = (e) => {
    flightRows[idx].departure = e.target.value;
    flightRows[idx].isUncertain.departure = false;
    depInput.classList.remove('highlight-uncertain', 'field-error');
  };

  const arrInput = card.querySelector(`#flt-arr-${idx}`);
  arrInput.onchange = (e) => {
    flightRows[idx].arrival = e.target.value;
    flightRows[idx].isUncertain.arrival = false;
    arrInput.classList.remove('highlight-uncertain', 'field-error');
  };

  // Delete button
  const delBtn = card.querySelector('.btn-delete-row');
  delBtn.onclick = () => {
    syncDOMToFlightRows();
    flightRows.splice(idx, 1);
    renderFlightRows();
  };

  return card;
}

/**
 * Setup lightweight airport autocomplete dropdown
 */
function setupAirportAutocomplete(inputEl, dropdownEl, onSelect) {
  if (!inputEl || !dropdownEl) return;

  const handleInput = () => {
    const val = inputEl.value.trim().toUpperCase();
    inputEl.value = val;
    onSelect(val);

    if (val.length < 1) {
      dropdownEl.style.display = 'none';
      return;
    }

    const matches = searchAirports(val, 6);
    if (matches.length === 0) {
      dropdownEl.style.display = 'none';
      return;
    }

    dropdownEl.innerHTML = '';
    for (const a of matches) {
      const item = document.createElement('div');
      item.className = 'autocomplete-item';
      item.innerHTML = `<strong>${a.code}</strong> · ${a.city} <span class="country-sub">(${a.country})</span>`;
      item.onmousedown = (e) => {
        e.preventDefault();
        inputEl.value = a.code;
        onSelect(a.code);
        dropdownEl.style.display = 'none';
      };
      dropdownEl.appendChild(item);
    }
    dropdownEl.style.display = 'block';
  };

  inputEl.addEventListener('input', handleInput);
  inputEl.addEventListener('focus', handleInput);
  inputEl.addEventListener('blur', () => {
    setTimeout(() => { dropdownEl.style.display = 'none'; }, 200);
  });
}

/**
 * Add new empty row to editor
 */
export function addNewRow() {
  syncDOMToFlightRows();

  const [y, m] = currentEditingMonth.split('-');
  const defaultDep = `${y}-${m}-01T09:00`;
  const defaultArr = `${y}-${m}-01T12:00`;

  flightRows.push({
    number: '',
    from: 'ICN',
    to: '',
    departure: defaultDep,
    arrival: defaultArr,
    isUncertain: { number: false, from: false, to: false, departure: false, arrival: false }
  });

  renderFlightRows();

  // Scroll to bottom
  const container = document.getElementById('mgmt-flight-rows-container');
  if (container) {
    container.lastElementChild?.scrollIntoView({ behavior: 'smooth' });
  }
}

/**
 * Sort flight rows in editor chronologically
 */
export function sortEditorRows() {
  syncDOMToFlightRows();
  if (flightRows.length <= 1) {
    showToast('정렬할 비행 일정이 충분하지 않습니다.', 'info');
    return;
  }
  const timeBasis = document.getElementById('mgmt-timebasis-select')?.value || 'local';
  flightRows = sortFlightsChronologically(flightRows, timeBasis);
  renderFlightRows();
  showToast('출발 시각 기준으로 시간순 정렬했습니다.', 'success');
}

/**
 * Validates form inputs and jumps to the first error with visual focus and toast message.
 * Returns { valid: boolean, warnings: string[] }
 */
function validateAndHighlightErrors() {
  // Clear previous error styles
  document.querySelectorAll('.field-error, .row-error').forEach(el => {
    el.classList.remove('field-error', 'row-error');
  });

  if (flightRows.length === 0) {
    showToast('등록할 비행 일정이 최소 1개 이상 필요합니다.', 'warning');
    return { valid: false, warnings: [] };
  }

  const timeBasis = document.getElementById('mgmt-timebasis-select')?.value || 'local';
  const warnings = [];
  const seenKeys = new Map();

  for (let i = 0; i < flightRows.length; i++) {
    const row = flightRows[i];
    const rowCard = document.getElementById(`flight-row-${i}`);
    const isSpecial = isSkdExceptionCode(row.number);

    const markError = (inputId, message) => {
      if (rowCard) rowCard.classList.add('row-error');
      const input = document.getElementById(inputId);
      if (input) {
        input.classList.add('field-error');
        input.focus();
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      showToast(`${i + 1}번 일정 오류: ${message}`, 'error', 4500);
    };

    if (!row.number || !row.number.trim()) {
      markError(`flt-num-${i}`, '편명을 입력해주세요 (예: KE907).');
      return { valid: false, warnings: [] };
    }

    if (!row.from || !/^[A-Za-z]{3}$/.test(row.from.trim()) || !getAirport(row.from.trim())) {
      markError(`flt-from-${i}`, '유효한 출발 공항 IATA 3자리 코드를 입력해주세요 (예: ICN).');
      return { valid: false, warnings: [] };
    }

    if (!row.to || !/^[A-Za-z]{3}$/.test(row.to.trim()) || !getAirport(row.to.trim())) {
      markError(`flt-to-${i}`, '유효한 도착 공항 IATA 3자리 코드를 입력해주세요 (예: LHR).');
      return { valid: false, warnings: [] };
    }

    if (row.from.trim().toUpperCase() === row.to.trim().toUpperCase() && !isSpecial) {
      markError(`flt-to-${i}`, '출발 공항과 도착 공항이 동일합니다.');
      return { valid: false, warnings: [] };
    }

    const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    if (!row.departure || !isoRegex.test(row.departure)) {
      markError(`flt-dep-${i}`, '출발 날짜/시각을 올바르게 선택해주세요.');
      return { valid: false, warnings: [] };
    }

    if (!row.arrival || !isoRegex.test(row.arrival)) {
      markError(`flt-arr-${i}`, '도착 날짜/시각을 올바르게 선택해주세요.');
      return { valid: false, warnings: [] };
    }

    // UTC arrival-after-departure & flight duration sanity check
    const depRes = parseFlightTime(row.departure, row.from.trim().toUpperCase(), timeBasis);
    const arrRes = parseFlightTime(row.arrival, row.to.trim().toUpperCase(), timeBasis);
    if (depRes.date && arrRes.date) {
      const diffMs = arrRes.date.getTime() - depRes.date.getTime();
      if (!isSpecial && diffMs <= 0) {
        markError(`flt-arr-${i}`, '도착 시각이 출발 시각보다 빠르거나 같습니다. 날짜 또는 시간 기준을 확인해주세요.');
        return { valid: false, warnings: [] };
      }
      if (isSpecial && diffMs < 0) {
        markError(`flt-arr-${i}`, '종료 시각이 시작 시각보다 빠릅니다.');
        return { valid: false, warnings: [] };
      }
      if (!isSpecial && diffMs > 20 * 60 * 60 * 1000) {
        const hours = (diffMs / (60 * 60 * 1000)).toFixed(1);
        warnings.push(`${i + 1}번 비행(${row.number}, ${row.from}→${row.to})의 비행시간이 약 ${hours}시간으로 매우 깁니다.`);
      }
    }

    // Duplicate flight detection
    const dupKey = `${row.number.trim().toUpperCase()}|${row.from.trim().toUpperCase()}|${row.to.trim().toUpperCase()}|${row.departure.trim()}`;
    if (seenKeys.has(dupKey)) {
      markError(`flt-num-${i}`, `${seenKeys.get(dupKey) + 1}번 행과 동일한 일정(${row.number}, ${row.departure})이 중복되어 있습니다.`);
      return { valid: false, warnings: [] };
    }
    seenKeys.set(dupKey, i);
  }

  // Validate standby duties do not conflict with active flight schedules
  for (let i = 0; i < flightRows.length; i++) {
    const row = flightRows[i];
    if (isStandbySkdCode(row.number)) {
      const stbyDate = (row.departure || '').slice(0, 10);
      for (let j = 0; j < flightRows.length; j++) {
        if (i === j) continue;
        const other = flightRows[j];
        if (isSkdExceptionCode(other.number)) continue;
        const otherDepDate = (other.departure || '').slice(0, 10);
        const otherArrDate = (other.arrival || '').slice(0, 10);
        if (stbyDate && (stbyDate === otherDepDate || stbyDate === otherArrDate)) {
          const rowCard = document.getElementById(`flight-row-${i}`);
          const input = document.getElementById(`flt-dep-${i}`);
          if (rowCard) rowCard.classList.add('row-error');
          if (input) {
            input.classList.add('field-error');
            input.focus();
            input.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          showToast(`${i + 1}번 일정 오류: 대기(${row.number}) 일정이 ${other.number} 비행(${otherDepDate})과 같은 날짜에 겹칩니다.`, 'error', 4500);
          return { valid: false, warnings: [] };
        }
      }
    }
  }

  return { valid: true, warnings };
}

/**
 * Save schedule handler
 */
export async function handleSaveSchedule() {
  syncDOMToFlightRows();

  const confirmCheck = document.getElementById('mgmt-confirm-check');
  if (!confirmCheck || !confirmCheck.checked) {
    showToast('하단의 "공항, 출발·도착 날짜와 시간 기준을 확인했어요" 확인란에 체크해주세요.', 'warning');
    return;
  }

  // If user removed all rows and wants to save:
  if (flightRows.length === 0) {
    const confirmed = await showConfirm({
      title: '일정 삭제 확인',
      message: `등록된 비행 일정이 없습니다. ${currentEditingMonth}의 일정을 삭제(비움) 처리할까요?`,
      confirmText: '삭제하기',
      cancelText: '취소',
      danger: true
    });
    if (confirmed) {
      deleteMonthSchedule(currentEditingMonth);
      closeManagerModal();
      refreshAllViews();
      showToast(`${currentEditingMonth} 일정이 삭제되었습니다.`, 'success');
    }
    return;
  }

  const validation = validateAndHighlightErrors();
  if (!validation.valid) {
    return;
  }

  if (validation.warnings.length > 0) {
    const proceed = await showConfirm({
      title: '비행시간 확인 필요',
      message: `${validation.warnings.join('\n')}\n\n날짜나 시간 기준에 이상이 없다면 그대로 등록할까요?`,
      confirmText: '그대로 등록',
      cancelText: '다시 확인'
    });
    if (!proceed) return;
  }

  const timeBasisSelect = document.getElementById('mgmt-timebasis-select');
  const homeSelect = document.getElementById('mgmt-home-select');

  const schedulePayload = {
    month: currentEditingMonth,
    home: homeSelect ? homeSelect.value : 'ICN',
    timeBasis: timeBasisSelect ? timeBasisSelect.value : 'local',
    flights: flightRows
  };

  const result = saveMonthSchedule(schedulePayload);
  if (result.success) {
    closeManagerModal();
    refreshAllViews();
    showToast(`${currentEditingMonth} 일정(${flightRows.length}건)이 안전하게 저장되었습니다.`, 'success');
  } else {
    showToast(`저장 실패: ${result.errors[0]}`, 'error', 5000);
  }
}

/**
 * Export current month schedule as JSON file for sending to kid's phone
 */
export function handleDownloadMonthJson() {
  syncDOMToFlightRows();

  const existing = getMonthSchedule(currentEditingMonth);
  let flightsToExport = [];

  if (flightRows.length > 0) {
    flightsToExport = flightRows.map(f => ({
      number: (f.number || '').trim().toUpperCase(),
      from: (f.from || '').trim().toUpperCase(),
      to: (f.to || '').trim().toUpperCase(),
      departure: (f.departure || '').trim(),
      arrival: (f.arrival || '').trim()
    }));
  } else if (existing && existing.flights && existing.flights.length > 0) {
    flightsToExport = existing.flights;
  }

  if (flightsToExport.length === 0) {
    showToast(`내려받을 ${currentEditingMonth} 비행 일정이 없습니다. 일정을 먼저 추가해주세요.`, 'warning');
    return;
  }

  const timeBasisSelect = document.getElementById('mgmt-timebasis-select');
  const homeSelect = document.getElementById('mgmt-home-select');

  const bundle = {
    app: 'aflyingmom',
    version: '1.0',
    month: currentEditingMonth,
    home: (homeSelect?.value || existing?.home || 'ICN').toUpperCase(),
    timeBasis: (timeBasisSelect?.value || existing?.timeBasis || 'local'),
    exportedAt: new Date().toISOString(),
    flights: flightsToExport
  };

  try {
    const jsonStr = JSON.stringify(bundle, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flyingmom-schedule-${currentEditingMonth}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast(`${currentEditingMonth} 일정 파일(${bundle.flights.length}건)을 내려받았습니다. 가족에게 전송해보세요!`, 'success', 4200);
  } catch (err) {
    console.error('JSON export error:', err);
    showToast(`파일 다운로드 실패: ${err.message}`, 'error');
  }
}

/**
 * Export full backup (all saved months + home base + commute/briefing settings + theme)
 */
export function handleDownloadFullBackup() {
  const months = getSavedMonths();
  const backup = exportFullBackup();
  const todayStr = formatInTz(new Date(), 'Asia/Seoul', { formatType: 'iso' }).slice(0, 10);

  try {
    const jsonStr = JSON.stringify(backup, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flyingmom-full-backup-${todayStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast(`전체 백업 완료 (${months.length}개월 일정 + 집/이동시간/테마 설정 포함)`, 'success', 4200);
  } catch (err) {
    console.error('Full backup export error:', err);
    showToast(`전체 백업 실패: ${err.message}`, 'error');
  }
}

/**
 * Import monthly schedule OR full backup from JSON file
 */
export async function handleUploadMonthJson(file) {
  if (!file) return;

  try {
    const text = await file.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      showToast('올바른 JSON 파일 형식이 아닙니다. 비행일정(.json) 파일인지 확인해주세요.', 'error', 4200);
      return;
    }

    if (!data || typeof data !== 'object') {
      showToast('파일 내용이 비어있거나 형식이 올바르지 않습니다.', 'error');
      return;
    }

    // Auto-detect Full Backup file
    if (data.type === 'full_backup') {
      const check = validateFullBackup(data);
      if (!check.valid) {
        showToast(`전체 백업 파일 오류: ${check.errors[0]}`, 'error', 5000);
        return;
      }

      const confirmed = await showConfirm({
        title: '전체 백업 복원',
        message: `전체 백업 파일(${check.monthCount}개월 · 총 ${check.flightCount}건 + 집 위치·설정·테마)을 복원할까요?\n동일한 월의 기존 일정과 설정은 백업 내용으로 덮어씁니다.`,
        confirmText: '복원하기',
        cancelText: '취소'
      });
      if (!confirmed) return;

      const res = importFullBackup(data);
      if (!res.success) {
        showToast(`복원 실패: ${res.errors[0]}`, 'error', 5000);
        return;
      }

      if (res.theme) {
        applyTheme(res.theme, true);
      }

      if (isModalOpen) {
        loadMonthIntoEditor(currentEditingMonth);
      }
      refreshAllViews();
      showToast(`전체 백업이 복원되었습니다! (${res.monthCount}개월 · ${res.flightCount}건)`, 'success', 4500);
      return;
    }

    // Standard single-month JSON import
    if (!data.home) data.home = 'ICN';
    if (!data.timeBasis || !['local', 'korea'].includes(data.timeBasis)) {
      data.timeBasis = 'local';
    }

    const validation = validateMonthSchedule(data);
    if (!validation.valid) {
      showToast(`일정 파일 오류: ${validation.errors[0]}`, 'error', 5000);
      return;
    }

    const existing = getMonthSchedule(data.month);
    const flightCount = data.flights.length;
    const parts = data.month.split('-');
    const monthKor = parts.length === 2 ? `${parts[0]}년 ${parseInt(parts[1], 10)}월` : data.month;

    const confirmMsg = existing
      ? `${monthKor} 일정(${flightCount}건)을 등록할까요?\n기존에 등록된 같은 달 일정은 새 일정으로 덮어씁니다.`
      : `${monthKor} 비행 일정(${flightCount}건)을 등록할까요?`;

    const confirmed = await showConfirm({
      title: '월별 일정 불러오기',
      message: confirmMsg,
      confirmText: '등록하기',
      cancelText: '취소'
    });
    if (!confirmed) return;

    const saveResult = saveMonthSchedule(data);
    if (!saveResult.success) {
      showToast(`저장 실패: ${saveResult.errors[0]}`, 'error', 5000);
      return;
    }

    // If modal is open, reload into editor
    if (isModalOpen) {
      const monthInput = document.getElementById('mgmt-month-input');
      if (monthInput) monthInput.value = data.month;
      loadMonthIntoEditor(data.month);
    }

    // Refresh calendar & all views
    refreshAllViews();

    showToast(`${monthKor} 비행 일정(${flightCount}건)이 등록되었습니다!`, 'success', 4000);
  } catch (err) {
    console.error('JSON upload error:', err);
    showToast(`파일을 읽는 도중 오류가 발생했습니다: ${err.message}`, 'error');
  }
}

/**
 * Text Paste Modal helpers
 */
function openTextPasteModal() {
  const modal = document.getElementById('text-paste-modal');
  const textarea = document.getElementById('text-paste-textarea');
  if (!modal) return;
  modal.classList.add('is-active');
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');
  setTimeout(() => textarea?.focus(), 60);
}

function closeTextPasteModal() {
  const modal = document.getElementById('text-paste-modal');
  if (!modal) return;
  modal.classList.remove('is-active');
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}

function handleApplyTextPaste() {
  const textarea = document.getElementById('text-paste-textarea');
  const rawText = (textarea?.value || '').trim();
  if (!rawText) {
    showToast('붙여넣은 스케줄 텍스트가 비어 있습니다.', 'warning');
    textarea?.focus();
    return;
  }

  const parsed = parseScheduleText(rawText, currentEditingMonth);
  if (!parsed || parsed.length === 0) {
    showToast('텍스트에서 비행 일정을 찾지 못했습니다. 편명·공항코드·시각 형식을 확인해주세요.', 'warning', 4500);
    return;
  }

  // Auto-update editing month if text explicitly contained YYYY-MM or YYYY년 M월
  const ymMatch = rawText.match(/(20\d{2})\s*[년\-\/\.]\s*(0?[1-9]|1[0-2])/);
  if (ymMatch) {
    const detectedYm = `${ymMatch[1]}-${String(parseInt(ymMatch[2], 10)).padStart(2, '0')}`;
    if (detectedYm !== currentEditingMonth) {
      currentEditingMonth = detectedYm;
      const monthInput = document.getElementById('mgmt-month-input');
      if (monthInput) monthInput.value = detectedYm;
    }
  }

  const confirmCheck = document.getElementById('mgmt-confirm-check');
  const saveBtn = document.getElementById('mgmt-save-btn');
  if (confirmCheck) confirmCheck.checked = false;
  if (saveBtn) saveBtn.disabled = true;

  flightRows = parsed;
  renderFlightRows();
  closeTextPasteModal();
  if (textarea) textarea.value = '';
  showToast(`텍스트에서 ${parsed.length}건의 일정을 불러왔습니다. 노란색 항목을 검토 후 등록해주세요.`, 'success', 4200);
}

/**
 * Setup all manager modal event listeners (OCR upload, text paste modal, backup/restore)
 */
export function initManagerListeners() {
  const managerModal = document.getElementById('manager-modal');
  const textPasteModal = document.getElementById('text-paste-modal');

  // Modal open buttons
  document.querySelectorAll('[data-action="open-manager"]').forEach(btn => {
    btn.onclick = () => openManagerModal();
  });

  // Modal close buttons
  document.querySelectorAll('[data-action="close-manager"]').forEach(btn => {
    btn.onclick = () => closeManagerModal();
  });

  // Close manager modal on backdrop click or Escape key (only when topmost)
  managerModal?.addEventListener('click', (e) => {
    if (e.target === managerModal) {
      closeManagerModal();
    }
  });
  textPasteModal?.addEventListener('click', (e) => {
    if (e.target === textPasteModal) {
      closeTextPasteModal();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const confirmModal = document.getElementById('app-confirm-modal');
    if (confirmModal && confirmModal.classList.contains('is-active')) return;
    const qrExportModal = document.getElementById('qr-export-modal');
    if (qrExportModal && qrExportModal.classList.contains('is-active')) return;
    const qrScanModal = document.getElementById('qr-scan-modal');
    if (qrScanModal && qrScanModal.classList.contains('is-active')) return;
    const homeModal = document.getElementById('home-modal');
    if (homeModal && homeModal.classList.contains('is-active')) return;
    if (textPasteModal && textPasteModal.classList.contains('is-active')) {
      closeTextPasteModal();
      return;
    }
    if (isModalOpen) {
      closeManagerModal();
    }
  });

  // QR Share & Instant Scan Registration
  initQrShare((registeredSchedule) => {
    if (isModalOpen && registeredSchedule?.month) {
      const monthInputEl = document.getElementById('mgmt-month-input');
      if (monthInputEl) monthInputEl.value = registeredSchedule.month;
      loadMonthIntoEditor(registeredSchedule.month);
      closeManagerModal();
    }
    refreshAllViews();
  });

  document.getElementById('btn-open-qr-export')?.addEventListener('click', () => {
    syncDOMToFlightRows();
    const existing = getMonthSchedule(currentEditingMonth);
    const timeBasisSelect = document.getElementById('mgmt-timebasis-select');
    const homeSelect = document.getElementById('mgmt-home-select');

    const flightsForQr = flightRows.length > 0
      ? flightRows.map(f => ({
          number: (f.number || '').trim().toUpperCase(),
          from: (f.from || '').trim().toUpperCase(),
          to: (f.to || '').trim().toUpperCase(),
          departure: (f.departure || '').trim(),
          arrival: (f.arrival || '').trim()
        }))
      : (existing?.flights || []);

    openQrExportModal({
      month: currentEditingMonth,
      home: (homeSelect?.value || existing?.home || 'ICN').toUpperCase(),
      timeBasis: timeBasisSelect?.value || existing?.timeBasis || 'local',
      flights: flightsForQr
    });
  });

  document.getElementById('btn-open-qr-scan')?.addEventListener('click', () => {
    openQrScanModal();
  });

  // Month change input
  const monthInput = document.getElementById('mgmt-month-input');
  if (monthInput) {
    monthInput.onchange = (e) => {
      loadMonthIntoEditor(e.target.value);
    };
  }

  // Add Row button
  document.getElementById('btn-add-row')?.addEventListener('click', () => {
    addNewRow();
  });

  // Sort rows chronologically
  document.getElementById('btn-sort-rows')?.addEventListener('click', () => {
    sortEditorRows();
  });

  // Clear all rows in editor
  document.getElementById('btn-clear-rows')?.addEventListener('click', async () => {
    if (flightRows.length === 0) return;
    const confirmed = await showConfirm({
      title: '편집 목록 비우기',
      message: '현재 편집 중인 비행 일정을 모두 비울까요? (저장하기 전까지는 기존 일정이 유지됩니다)',
      confirmText: '비우기',
      cancelText: '취소',
      danger: true
    });
    if (confirmed) {
      flightRows = [];
      renderFlightRows();
      showToast('편집 중인 목록을 비웠습니다.', 'info');
    }
  });

  // Text Paste Modal controls
  document.getElementById('btn-open-text-paste')?.addEventListener('click', () => {
    openTextPasteModal();
  });
  document.getElementById('btn-close-text-paste')?.addEventListener('click', () => {
    closeTextPasteModal();
  });
  document.getElementById('btn-cancel-text-paste')?.addEventListener('click', () => {
    closeTextPasteModal();
  });
  document.getElementById('btn-apply-text-paste')?.addEventListener('click', () => {
    handleApplyTextPaste();
  });

  // Confirmation Checkbox triggers save button enabled state
  const confirmCheck = document.getElementById('mgmt-confirm-check');
  const saveBtn = document.getElementById('mgmt-save-btn');
  if (confirmCheck && saveBtn) {
    confirmCheck.onchange = (e) => {
      saveBtn.disabled = !e.target.checked;
    };
    saveBtn.onclick = () => handleSaveSchedule();
  }

  // Home location modal trigger (binds btn-open-home-modal inside initHomeManager)
  initHomeManager();

  // Delete current month
  document.getElementById('btn-delete-month')?.addEventListener('click', async () => {
    const confirmed = await showConfirm({
      title: '월별 일정 삭제',
      message: `정말로 ${currentEditingMonth} 일정을 삭제할까요? 삭제 후에는 복원할 수 없습니다.`,
      confirmText: '삭제하기',
      cancelText: '취소',
      danger: true
    });
    if (confirmed) {
      const ok = deleteMonthSchedule(currentEditingMonth);
      if (ok) {
        loadMonthIntoEditor(currentEditingMonth);
        closeManagerModal();
        refreshAllViews();
        showToast(`${currentEditingMonth} 일정이 삭제되었습니다.`, 'success');
      }
    }
  });

  // Download Month JSON (Parent -> Kid)
  document.getElementById('btn-download-month-json')?.addEventListener('click', () => {
    handleDownloadMonthJson();
  });

  // Download Full Backup JSON (All months + settings)
  document.getElementById('btn-download-full-backup')?.addEventListener('click', () => {
    handleDownloadFullBackup();
  });

  // Upload Month or Full Backup JSON in modal
  const jsonInput = document.getElementById('mgmt-json-input');
  if (jsonInput) {
    jsonInput.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (file) {
        await handleUploadMonthJson(file);
        jsonInput.value = '';
      }
    };
  }

  // Photo OCR upload (Standard Table & Korean Air New Format)
  const photoInput = document.getElementById('mgmt-photo-input');
  const kalPhotoInput = document.getElementById('mgmt-kal-photo-input');
  const ocrProgressContainer = document.getElementById('ocr-progress-container');
  const ocrProgressBar = document.getElementById('ocr-progress-bar');
  const ocrProgressText = document.getElementById('ocr-progress-text');

  function bindPhotoOcrInput(inputEl, recognizerFn, label) {
    if (!inputEl) return;
    inputEl.onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      if (ocrProgressContainer) {
        ocrProgressContainer.style.display = 'block';
        if (ocrProgressBar) ocrProgressBar.style.width = '5%';
        if (ocrProgressText) ocrProgressText.textContent = `[${label}] 사진을 불러오는 중...`;
        try {
          ocrProgressContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (_) {}
      }
      await new Promise(r => setTimeout(r, 20));

      try {
        const { flights, detectedYearMonth } = await recognizerFn(
          file,
          currentEditingMonth,
          (progress, text) => {
            if (ocrProgressBar) ocrProgressBar.style.width = `${Math.round(progress * 100)}%`;
            if (ocrProgressText) ocrProgressText.textContent = text;
          }
        );

        if (detectedYearMonth && detectedYearMonth !== currentEditingMonth) {
          currentEditingMonth = detectedYearMonth;
          const monthInput = document.getElementById('mgmt-month-input');
          if (monthInput) monthInput.value = detectedYearMonth;
        }

        const confirmCheck = document.getElementById('mgmt-confirm-check');
        const saveBtn = document.getElementById('mgmt-save-btn');
        if (confirmCheck) confirmCheck.checked = false;
        if (saveBtn) saveBtn.disabled = true;

        if (flights.length === 0) {
          flightRows = [];
          renderFlightRows();
          showToast(`${label}에서 비행 스케줄을 인식하지 못했습니다. 수동 추가(+ 비행 추가)를 이용해주세요.`, 'warning', 4500);
        } else {
          flightRows = flights;
          renderFlightRows();
          showToast(`${label}에서 ${flights.length}건의 일정을 인식했습니다. 노란색 항목을 검토 후 등록해주세요.`, 'success', 4500);
        }
      } catch (err) {
        console.error('OCR Error:', err);
        showToast(`${label} 실패: ${err.message}`, 'error', 5000);
      } finally {
        if (ocrProgressContainer) ocrProgressContainer.style.display = 'none';
        inputEl.value = '';
      }
    };
  }

  bindPhotoOcrInput(photoInput, recognizeSchedulePhoto, '사진 인식');
  bindPhotoOcrInput(kalPhotoInput, recognizeKoreanAirNewPhoto, 'PDF SKD 인식');
}
