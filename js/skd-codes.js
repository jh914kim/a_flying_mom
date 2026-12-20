/**
 * flying mom - Airline SKD Exception Code Registry (KE & OZ)
 * Centralizes recognition, validation, labels, default bases, and UI badges
 * for non-flight schedule codes (Days Off, Stand-by, Vacation, Sick Leave,
 * Office/Visa/Union duties, Flight Cancel, and Violations).
 */

const SKD_CODE_ENTRIES = [
  // ── DAYS OFF (휴무일) ──
  { code: 'ATDO', category: 'OFF', label: '패턴 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'ADO',  category: 'OFF', label: '사전 배정 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'DO',   category: 'OFF', label: '당월 배정 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'PDO',  category: 'OFF', label: '사전 요청 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'CDO',  category: 'OFF', label: '보상 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'RCDO', category: 'OFF', label: '보상 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'LDO',  category: 'OFF', label: '전년 부족 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'DAFF', category: 'OFF', label: 'DAY OFF', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'DARQ', category: 'OFF', label: 'DAY OFF', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'DAR1', category: 'OFF', label: '사전 요청 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'DAF5', category: 'OFF', label: '보상 Day off', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },
  { code: 'DAF3', category: 'OFF', label: 'DAY OFF', shortLabel: '휴무', icon: '🏠', defaultBase: 'ICN' },

  // ── STAND-BY (공항대기 / 자택대기 / 장거리 STBY) ──
  { code: 'SA',   category: 'STANDBY', label: 'GMP 공항대기 A', shortLabel: '공항대기', icon: '⏰', defaultBase: 'GMP', atAirport: true },
  { code: 'SB',   category: 'STANDBY', label: 'GMP 공항대기 B', shortLabel: '공항대기', icon: '⏰', defaultBase: 'GMP', atAirport: true },
  { code: 'SC',   category: 'STANDBY', label: 'GMP 공항대기 C', shortLabel: '공항대기', icon: '⏰', defaultBase: 'GMP', atAirport: true },
  { code: 'SD',   category: 'STANDBY', label: 'GMP 공항대기 D', shortLabel: '공항대기', icon: '⏰', defaultBase: 'GMP', atAirport: true },
  { code: 'IA',   category: 'STANDBY', label: 'ICN 공항대기 A', shortLabel: '공항대기', icon: '⏰', defaultBase: 'ICN', atAirport: true },
  { code: 'IB',   category: 'STANDBY', label: 'ICN 공항대기 B', shortLabel: '공항대기', icon: '⏰', defaultBase: 'ICN', atAirport: true },
  { code: 'IC',   category: 'STANDBY', label: 'ICN 공항대기 C', shortLabel: '공항대기', icon: '⏰', defaultBase: 'ICN', atAirport: true },
  { code: 'ID',   category: 'STANDBY', label: 'ICN 공항대기 D', shortLabel: '공항대기', icon: '⏰', defaultBase: 'ICN', atAirport: true },
  { code: 'IE',   category: 'STANDBY', label: 'ICN 공항대기 E', shortLabel: '공항대기', icon: '⏰', defaultBase: 'ICN', atAirport: true },
  { code: 'RF',   category: 'STANDBY', label: '자택 대기', shortLabel: '자택대기', icon: '⏰', defaultBase: 'ICN', atAirport: false },
  { code: 'STBY', category: 'STANDBY', label: '비행근무 투입 대기', shortLabel: '대기 근무', icon: '⏰', defaultBase: 'ICN', atAirport: true },
  { code: 'CT3',  category: 'STANDBY', label: '장거리 전담 대기', shortLabel: '장거리대기', icon: '⏰', defaultBase: 'ICN', atAirport: false },
  { code: 'CT4',  category: 'STANDBY', label: '장거리 전담 대기', shortLabel: '장거리대기', icon: '⏰', defaultBase: 'ICN', atAirport: false },
  { code: 'CT6',  category: 'STANDBY', label: '장거리 전담 대기', shortLabel: '장거리대기', icon: '⏰', defaultBase: 'ICN', atAirport: false },
  { code: 'LARS', category: 'STANDBY', label: '장거리 STBY', shortLabel: '장거리대기', icon: '⏰', defaultBase: 'ICN', atAirport: false },

  // ── VACATION (휴가 / 휴직) ──
  { code: 'HUJ',  category: 'VACATION', label: '휴직', shortLabel: '휴직', icon: '🌿', defaultBase: 'ICN' },
  { code: 'RESR', category: 'VACATION', label: '일반 휴직', shortLabel: '휴직', icon: '🌿', defaultBase: 'ICN' },
  { code: 'REST', category: 'VACATION', label: '일반 휴직', shortLabel: '휴직', icon: '🌿', defaultBase: 'ICN' },
  { code: 'FVC',  category: 'VACATION', label: '가족돌봄 휴가', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },
  { code: 'FMLV', category: 'VACATION', label: '가족돌봄 휴가', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },
  { code: 'FMFF', category: 'VACATION', label: '가족돌봄 휴직', shortLabel: '휴직', icon: '🌿', defaultBase: 'ICN' },
  { code: 'PVC',  category: 'VACATION', label: '무급 생리휴가', shortLabel: '생휴', icon: '🌿', defaultBase: 'ICN' },
  { code: 'DAR2', category: 'VACATION', label: '생리휴가', shortLabel: '생휴', icon: '🌿', defaultBase: 'ICN' },
  { code: 'DAR4', category: 'VACATION', label: '생리휴가', shortLabel: '생휴', icon: '🌿', defaultBase: 'ICN' },
  { code: 'YVC',  category: 'VACATION', label: '연차휴가 (사전 신청)', shortLabel: '연차', icon: '🌿', defaultBase: 'ICN' },
  { code: 'ANLV', category: 'VACATION', label: '연차휴가', shortLabel: '연차', icon: '🌿', defaultBase: 'ICN' },
  { code: 'YVL',  category: 'VACATION', label: '연차휴가 (당월 신청)', shortLabel: '연차', icon: '🌿', defaultBase: 'ICN' },
  { code: 'ANL5', category: 'VACATION', label: '연차휴가', shortLabel: '연차', icon: '🌿', defaultBase: 'ICN' },
  { code: 'YVS',  category: 'VACATION', label: '연차휴가 (병가 대체)', shortLabel: '연차', icon: '🌿', defaultBase: 'ICN' },
  { code: 'ANL3', category: 'VACATION', label: '연차휴가', shortLabel: '연차', icon: '🌿', defaultBase: 'ICN' },
  { code: 'HVK',  category: 'VACATION', label: '난임치료 휴가 (유급)', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },
  { code: 'SPLV', category: 'VACATION', label: '난임 휴가', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },
  { code: 'HVL',  category: 'VACATION', label: '난임치료 휴가 (무급)', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },
  { code: 'SPLR', category: 'VACATION', label: '난임 휴가', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },
  { code: 'MAV',  category: 'VACATION', label: '산후보호 휴가', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },
  { code: 'TLOD', category: 'VACATION', label: '산후휴가', shortLabel: '휴가', icon: '🌿', defaultBase: 'ICN' },

  // ── SICK LEAVE (병가 / 미확정 SKD) ──
  { code: 'INJ',  category: 'SICK', label: '병가 (공상)', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'SIC2', category: 'SICK', label: '산재 (업무상재해)', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'SICA', category: 'SICK', label: '산재 (출퇴근재해)', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'INE',  category: 'SICK', label: '병가 (항공성 중이염)', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'CKLV', category: 'SICK', label: '공상 병가', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'ILL',  category: 'SICK', label: '병가 (사상)', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'CKL3', category: 'SICK', label: '사상 병가', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'SIC3', category: 'SICK', label: '사상 휴직', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },
  { code: 'UFS',  category: 'SICK', label: 'SKD 미확정 (익일)', shortLabel: '미확정', icon: '❓', defaultBase: 'ICN' },
  { code: 'DFS',  category: 'SICK', label: 'SKD 미확정 (당일)', shortLabel: '미확정', icon: '❓', defaultBase: 'ICN' },
  { code: 'TEMP', category: 'SICK', label: '임시 병가 조치', shortLabel: '병가', icon: '🩺', defaultBase: 'ICN' },

  // ── 기타 지상근무 / 교육 (사무실 / 비자 / 노조 / 본사 교육) ──
  { code: 'GRD',  category: 'DUTY', label: '김포공항 본사 교육', shortLabel: '본사교육', icon: '📚', defaultBase: 'GMP' },
  { code: 'GRD1', category: 'DUTY', label: '김포공항 본사 교육', shortLabel: '본사교육', icon: '📚', defaultBase: 'GMP' },
  { code: 'GRD2', category: 'DUTY', label: '김포공항 본사 교육', shortLabel: '본사교육', icon: '📚', defaultBase: 'GMP' },
  { code: 'GRD3', category: 'DUTY', label: '김포공항 본사 교육', shortLabel: '본사교육', icon: '📚', defaultBase: 'GMP' },
  { code: 'GRD4', category: 'DUTY', label: '김포공항 본사 교육', shortLabel: '본사교육', icon: '📚', defaultBase: 'GMP' },
  { code: 'OFC',  category: 'DUTY', label: '사무실 지원', shortLabel: '지상근무', icon: '📋', defaultBase: 'ICN' },
  { code: 'SEND', category: 'DUTY', label: '업무 파견', shortLabel: '지상근무', icon: '📋', defaultBase: 'ICN' },
  { code: 'ITV',  category: 'DUTY', label: 'VISA 인터뷰', shortLabel: '인터뷰', icon: '📋', defaultBase: 'ICN' },
  { code: 'VISA', category: 'DUTY', label: '미국 VISA 인터뷰', shortLabel: '인터뷰', icon: '📋', defaultBase: 'ICN' },
  { code: 'UNI',  category: 'DUTY', label: '노동조합 활동', shortLabel: '노조활동', icon: '📋', defaultBase: 'ICN' },
  { code: 'LABR', category: 'DUTY', label: '노동조합', shortLabel: '노조활동', icon: '📋', defaultBase: 'ICN' },

  // ── FLIGHT CANCEL (비행 취소) ──
  { code: 'CXI',  category: 'CANCEL', label: '비행 취소 (교통비 지급)', shortLabel: '비행취소', icon: '🚫', defaultBase: 'ICN' },
  { code: 'CNSU', category: 'CANCEL', label: 'CNXL 후 근무', shortLabel: '비행취소', icon: '🚫', defaultBase: 'ICN' },
  { code: 'CXG',  category: 'CANCEL', label: '비행 취소 (교통비 미지급)', shortLabel: '비행취소', icon: '🚫', defaultBase: 'ICN' },
  { code: 'CNXL', category: 'CANCEL', label: '비행 취소 (FLT CNXL)', shortLabel: '비행취소', icon: '🚫', defaultBase: 'ICN' },

  // ── VIOLATION (특이사항) ──
  { code: 'PUN',  category: 'VIOLATION', label: '처벌', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'ABST', category: 'VIOLATION', label: '정직', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'ABS',  category: 'VIOLATION', label: '비행 결근', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'BMSS', category: 'VIOLATION', label: 'MISS 후 대체근무', shortLabel: '대체근무', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'CMSS', category: 'VIOLATION', label: '당일출근 비근무', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'RMSS', category: 'VIOLATION', label: 'MISS (각종사유)', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'WMSS', category: 'VIOLATION', label: '천재지변 대체근무', shortLabel: '대체근무', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'SMSS', category: 'VIOLATION', label: '당일미출근 비근무', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'PMSS', category: 'VIOLATION', label: '여권/ID/교범 미소지', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'MISS', category: 'VIOLATION', label: 'MISS FLT', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'ATB',  category: 'VIOLATION', label: '브리핑 지각', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'LATE', category: 'VIOLATION', label: '지각', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' },
  { code: 'ABD',  category: 'VIOLATION', label: '대기 근무 미수행', shortLabel: '특이사항', icon: '⚠️', defaultBase: 'ICN' }
];

export const SKD_CODE_MAP = new Map(SKD_CODE_ENTRIES.map(e => [e.code, e]));

/**
 * Normalizes a raw OCR or user-entered SKD code (e.g. "T_STBY" -> "STBY", "T_DO" -> "DO", "STBY확인요망" -> "STBY").
 */
export function normalizeSkdCode(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim().toUpperCase();
  if (/STBY|STANDBY|STBI/.test(s)) return 'STBY';
  // Strip Korean / whitespace / punctuation around code token
  const cleaned = s.replace(/[^A-Z0-9_]/g, '');
  if (!cleaned) return '';
  if (SKD_CODE_MAP.has(cleaned)) return cleaned;
  // Handle Korean Air "T_" prefix (e.g. T_DO, T_ADO, T_YVC, T_STBY, T_IA)
  if (cleaned.startsWith('T_')) {
    const stripped = cleaned.slice(2);
    if (SKD_CODE_MAP.has(stripped)) return stripped;
  }
  if (cleaned.startsWith('T') && cleaned.length >= 3) {
    const stripped = cleaned.slice(1);
    if (SKD_CODE_MAP.has(stripped)) return stripped;
  }
  return cleaned;
}

/**
 * Returns SKD code metadata object if the code is a known exception code, else null.
 */
export function getSkdCodeInfo(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toUpperCase();
  if (!s) return null;
  // Guard: never mistake a standard airline flight number (e.g. "SA 123", "IA 401", "KE 114Z") for a 2-letter SKD code
  if (/^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\s*\d{2,4}[A-Z]?$/.test(s)) return null;
  if (/STBY|STANDBY|STBI/.test(s)) return SKD_CODE_MAP.get('STBY');

  // Direct exact match or T_-prefixed exact match
  const cleaned = s.replace(/[^A-Z0-9_]/g, '');
  if (SKD_CODE_MAP.has(cleaned)) return SKD_CODE_MAP.get(cleaned);
  if (cleaned.startsWith('T_') && SKD_CODE_MAP.has(cleaned.slice(2))) {
    return SKD_CODE_MAP.get(cleaned.slice(2));
  }
  // Handle common OCR slips on small calendar bars ("T_DO"->"TDO", "ATDO"->"ATO"/"ATD0"/"AT0O", "GRD1"->"GRDI"/"GRDL")
  if (cleaned === 'TDO') return SKD_CODE_MAP.get('DO');
  if (['ATO', 'ATD0', 'AT0O', 'AIDO', 'ATDQ'].includes(cleaned)) return SKD_CODE_MAP.get('ATDO');
  if (['AD0', 'ADQ'].includes(cleaned)) return SKD_CODE_MAP.get('ADO');
  if (['PD0', 'PDQ'].includes(cleaned)) return SKD_CODE_MAP.get('PDO');
  if (/^(?:T_?)?GRD[0-9IL]?$/.test(cleaned)) {
    const grdNorm = cleaned.replace(/^T_?/, '').replace(/[IL]$/, '1');
    return SKD_CODE_MAP.get(grdNorm) || {
      code: grdNorm,
      category: 'DUTY',
      label: '김포공항 본사 교육',
      shortLabel: '본사교육',
      icon: '📚',
      defaultBase: 'GMP'
    };
  }

  // Token-based match for strings like "IA 확인요망" or "DAY OFF (ADO)"
  const tokens = s.split(/[^A-Z0-9_]+/).filter(Boolean);
  for (const tok of tokens) {
    if (SKD_CODE_MAP.has(tok)) return SKD_CODE_MAP.get(tok);
    if (tok.startsWith('T_') && SKD_CODE_MAP.has(tok.slice(2))) {
      return SKD_CODE_MAP.get(tok.slice(2));
    }
  }
  return null;
}

/**
 * True if the given flight number / duty code is any registered SKD exception code.
 */
export function isSkdExceptionCode(raw) {
  return Boolean(getSkdCodeInfo(raw));
}

/**
 * True if the code is a standby-category code (STBY, IA..IE, SA..SD, RF, CT3/4/6, LARS).
 */
export function isStandbySkdCode(raw) {
  const info = getSkdCodeInfo(raw);
  return Boolean(info && info.category === 'STANDBY');
}

/**
 * True if the code is a Day Off code (ATDO, ADO, DO, PDO, CDO, RCDO, LDO, DAFF, etc.).
 */
export function isDayOffSkdCode(raw) {
  const info = getSkdCodeInfo(raw);
  return Boolean(info && info.category === 'OFF');
}
