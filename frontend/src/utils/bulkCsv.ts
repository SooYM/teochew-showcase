import type { BootstrapData, DelegateInput } from '../types';
import { computeNights, createEmptyDelegate } from '../components/DelegateModal';
import { formatMalaysianIc, parseMalaysianIc } from './malaysianIc';

/** RFC 4180 CSV parser supporting quoted fields, commas, and UTF-8 BOM. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  return rows;
}

function escapeCsv(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function triggerCsvDownload(filename: string, headers: string[], rows: string[][]): void {
  const lines = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const DELEGATE_HEADERS = [
  '中文全名*',
  '英文全名(Same as IC)*',
  '性别(Male/Female)*',
  '身份证号码*',
  '手机号码*',
  '属会职位',
  '大会职位*',
  '住宿(选择酒店住宿配套/与其他同行者共房/住宿自理)*',
  '酒店配套(A1/A2/B1/B2)',
  '入住日期(2027-08-15/16/17)',
  '退房日期(2027-08-17/18)',
  '抵达班机',
  '抵达日期',
  '抵达时间',
  '回程班机',
  '回程日期',
  '回程时间',
  '参与活动编号(逗号分隔如 7,12,14,18)',
  '荤素(荤食/素食)',
  '8月16日午餐(大会安排/自理)',
  '8月16日晚宴(大会安排/自理)',
  '8月17日午餐(大会安排/自理)',
  '8月17日晚宴(大会安排/自理)',
];

export function downloadDelegateTemplate(): void {
  triggerCsvDownload('teochew_2027_delegates_bulk_template.csv', DELEGATE_HEADERS, []);
}

export function parseDelegatesCsv(
  text: string,
  catalog: BootstrapData['catalog']
): { delegates: DelegateInput[]; warnings: string[] } {
  const rows = parseCsv(text);
  if (rows.length <= 1) {
    return { delegates: [], warnings: ['CSV 文件没有数据行，请保留表头并在第 2 行起填写代表资料'] };
  }

  const warnings: string[] = [];
  const delegates: DelegateInput[] = [];
  const validPositions = new Set(catalog.convention_positions);
  const validAcc = new Set(catalog.accommodation_types);
  const validCheckin = new Set(Object.keys(catalog.checkin_dates));
  const validCheckout = new Set(Object.keys(catalog.checkout_dates));

  const pkgByCode = new Map(catalog.hotel_packages.map((p) => [p.code.toUpperCase(), p.label]));

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rowNo = i + 1;
    const base = createEmptyDelegate(catalog);

    const nameZh = r[0] || '';
    const nameEn = r[1] || '';
    const rawGender = (r[2] || '').toLowerCase();
    let gender: 'Male' | 'Female' =
      rawGender === 'female' || rawGender === '女' || rawGender === 'f' ? 'Female' : 'Male';
    const rawId = (r[3] || '').trim();
    const looksLikeIc = /^\d{6}-?\d{2}-?\d{4}$/.test(rawId);
    const idType: 'ic' | 'passport' = looksLikeIc || rawId === '' ? 'ic' : 'passport';
    let ic = rawId;
    if (idType === 'ic' && rawId) {
      ic = formatMalaysianIc(rawId);
      const parsed = parseMalaysianIc(ic);
      if (parsed.valid && parsed.gender) {
        gender = parsed.gender;
      } else {
        warnings.push(`第 ${rowNo} 行（${nameZh || '未命名'}）：${parsed.error || '身份证格式无效'}`);
      }
    } else if (idType === 'passport') {
      ic = rawId.toUpperCase();
    }
    const phone = r[4] || '';
    const affPos = r[5] || '';
    const convPos = validPositions.has(r[6] || '') ? r[6] : catalog.convention_positions[0];
    if (r[6] && !validPositions.has(r[6])) {
      warnings.push(`第 ${rowNo} 行：大会职位“${r[6]}”未匹配，已默认设为 ${convPos}`);
    }

    const rawAcc = (r[7] || '').trim();
    const bookedLabel = catalog.accommodation_types[0] || '选择酒店住宿配套';
    let accType = '住宿自理';
    if (validAcc.has(rawAcc)) {
      accType = rawAcc;
    } else if (rawAcc === '选择酒店住宿配套' || rawAcc === '已线上预订酒店') {
      accType = bookedLabel;
    } else if (rawAcc.includes('共房')) {
      accType = '与其他同行者共房';
    }
    let hotelPkg = '';
    let checkin = '';
    let checkout = '';
    let nights = 0;

    const normalizeCsvDate = (raw: string): string => {
      const s = raw.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const slash = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
      if (slash) return `${slash[1]}-${slash[2].padStart(2, '0')}-${slash[3].padStart(2, '0')}`;
      const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
      return s;
    };

    if (accType !== '住宿自理') {
      const rawPkg = (r[8] || '').trim();
      const upperCode = rawPkg.slice(0, 2).toUpperCase();
      hotelPkg = pkgByCode.get(upperCode) || catalog.hotel_packages[0]?.label || '';
      const normIn = normalizeCsvDate(r[9] || '');
      const normOut = normalizeCsvDate(r[10] || '');
      checkin = validCheckin.has(normIn) ? normIn : '2027-08-15';
      checkout = validCheckout.has(normOut) ? normOut : '2027-08-17';
      if (checkout < checkin) checkout = '2027-08-17';
      nights = computeNights(checkin, checkout);
    }

    // Activities (comma/semicolon separated numbers 1..18)
    const actStr = r[17] || '';
    const seqSet = new Set(
      actStr
        .split(/[,;，、\s]+/)
        .map((s) => parseInt(s, 10))
        .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 18)
    );
    if (seqSet.has(8) && seqSet.has(9)) {
      seqSet.delete(9);
      warnings.push(`第 ${rowNo} 行（${nameZh || '未命名'}）：同时勾选了半日游（A）与（B），已自动保留（A）`);
    }
    const activities = { ...base.activities };
    for (const act of catalog.activities) {
      activities[act.id] = seqSet.has(act.seq) ? '参与' : '不参与';
    }

    // Meals
    const meals = { ...base.meals };
    const mealCols = [
      { id: 'diet_type', val: r[18], valid: ['荤食', '素食'] },
      { id: 'aug16_lunch', val: r[19], valid: ['大会安排', '自理'] },
      { id: 'aug16_dinner', val: r[20], valid: ['大会安排', '自理'] },
      { id: 'aug17_lunch', val: r[21], valid: ['大会安排', '自理'] },
      { id: 'aug17_dinner', val: r[22], valid: ['大会安排', '自理'] },
    ];
    for (const m of mealCols) {
      if (m.val && m.valid.includes(m.val)) {
        meals[m.id] = m.val;
      }
    }

    if (!nameZh && !nameEn) {
      warnings.push(`第 ${rowNo} 行：中英文姓名均为空，已跳过`);
      continue;
    }

    delegates.push({
      ...base,
      name_zh: nameZh || nameEn,
      name_en: nameEn || nameZh,
      gender,
      id_type: idType,
      ic_number: ic,
      phone,
      affiliate_position: affPos,
      convention_position: convPos,
      accommodation_type: accType,
      hotel_package: hotelPkg,
      checkin_date: checkin,
      checkout_date: checkout,
      nights,
      arrival_flight: r[11] || '',
      arrival_date: r[12] || '',
      arrival_time: r[13] || '',
      departure_flight: r[14] || '',
      departure_date: r[15] || '',
      departure_time: r[16] || '',
      activities,
      meals,
    });
  }

  return { delegates, warnings };
}

export interface GuestRsvpDraft {
  name_zh: string;
  name_en: string;
  organization: string;
  title: string;
  phone: string;
  attending: boolean;
  attendee_count: string;
}

const RSVP_HEADERS = [
  '中文姓名*',
  '英文姓名*',
  '代表单位*',
  '职称*',
  '联系手机号码*',
  '是否出席(出席/不出席)*',
  '出席人数(出席时填数字)',
];

export function downloadRsvpTemplate(): void {
  triggerCsvDownload('teochew_2027_event_rsvp_bulk_template.csv', RSVP_HEADERS, [
    ['黄志强', 'WONG CHEE KEONG', '雪隆潮州会馆', '会长', '012-3456789', '出席', '2'],
    ['林丽华', 'LIM LI HUA', '雪隆潮州会馆', '妇女组主任', '016-2223344', '出席', '1'],
  ]);
}

export function parseRsvpCsv(text: string): { guests: GuestRsvpDraft[]; warnings: string[] } {
  const rows = parseCsv(text);
  if (rows.length <= 1) {
    return { guests: [], warnings: ['CSV 文件没有数据行'] };
  }
  const guests: GuestRsvpDraft[] = [];
  const warnings: string[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const nameZh = r[0] || '';
    const nameEn = r[1] || '';
    if (!nameZh && !nameEn) {
      warnings.push(`第 ${i + 1} 行：姓名为空，已跳过`);
      continue;
    }
    const rawAttend = (r[5] || '出席').trim();
    const attending = !(rawAttend === '不出席' || rawAttend.toLowerCase() === 'no' || rawAttend === '0');
    const cnt = attending ? String(Math.max(1, parseInt(r[6] || '1', 10) || 1)) : '0';
    guests.push({
      name_zh: nameZh || nameEn,
      name_en: nameEn || nameZh,
      organization: r[2] || '',
      title: r[3] || '',
      phone: r[4] || '',
      attending,
      attendee_count: cnt,
    });
  }
  return { guests, warnings };
}
