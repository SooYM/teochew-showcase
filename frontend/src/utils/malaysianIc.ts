export const MALAYSIAN_STATE_CODES: Record<string, string> = {
  '01': 'Johor', '21': 'Johor', '22': 'Johor', '23': 'Johor', '24': 'Johor',
  '02': 'Kedah', '25': 'Kedah', '26': 'Kedah', '27': 'Kedah',
  '03': 'Kelantan', '28': 'Kelantan', '29': 'Kelantan',
  '04': 'Melaka', '30': 'Melaka',
  '05': 'Negeri Sembilan', '31': 'Negeri Sembilan', '59': 'Negeri Sembilan',
  '06': 'Pahang', '32': 'Pahang', '33': 'Pahang',
  '07': 'Pulau Pinang', '34': 'Pulau Pinang', '35': 'Pulau Pinang',
  '08': 'Perak', '36': 'Perak', '37': 'Perak', '38': 'Perak', '39': 'Perak',
  '09': 'Perlis', '40': 'Perlis',
  '10': 'Selangor', '41': 'Selangor', '42': 'Selangor', '43': 'Selangor', '44': 'Selangor',
  '11': 'Terengganu', '45': 'Terengganu', '46': 'Terengganu',
  '12': 'Sabah', '47': 'Sabah', '48': 'Sabah', '49': 'Sabah',
  '13': 'Sarawak', '50': 'Sarawak', '51': 'Sarawak', '52': 'Sarawak', '53': 'Sarawak',
  '14': 'W.P. Kuala Lumpur', '54': 'W.P. Kuala Lumpur', '55': 'W.P. Kuala Lumpur', '56': 'W.P. Kuala Lumpur', '57': 'W.P. Kuala Lumpur',
  '15': 'W.P. Labuan', '58': 'W.P. Labuan',
  '16': 'W.P. Putrajaya',
  '60': 'Brunei', '61': 'Indonesia', '62': 'Cambodia/Laos/Vietnam', '63': 'Laos',
  '64': 'Myanmar', '65': 'Philippines', '66': 'Singapore', '67': 'Thailand', '68': 'Vietnam',
  '71': 'Foreign-born (Pre-2001)', '72': 'Foreign-born',
  '74': 'China', '75': 'India', '76': 'Pakistan', '77': 'Saudi Arabia', '78': 'Sri Lanka', '79': 'Bangladesh',
  '82': 'Unknown State', '83': 'Asia-Pacific', '84': 'South America', '85': 'Africa',
  '86': 'Europe', '87': 'Britain/Ireland', '88': 'Middle East', '89': 'Far East',
  '90': 'Caribbean', '91': 'North America', '92': 'Soviet/Eastern Europe', '93': 'Other',
  '98': 'Stateless', '99': 'Unspecified',
};

/** Auto-formats raw digits as YYMMDD-XX-YYYY */
export function formatMalaysianIc(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  if (digits.length <= 6) return digits;
  if (digits.length <= 8) return `${digits.slice(0, 6)}-${digits.slice(6)}`;
  return `${digits.slice(0, 6)}-${digits.slice(6, 8)}-${digits.slice(8)}`;
}

export interface ParsedMalaysianIc {
  valid: boolean;
  gender: 'Male' | 'Female' | null;
  state: string | null;
  error: string | null;
}

export function parseMalaysianIc(raw: string): ParsedMalaysianIc {
  const trimmed = raw.trim();
  const match = /^(\d{2})(\d{2})(\d{2})-(\d{2})-(\d{4})$/.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      gender: null,
      state: null,
      error: '格式须为 YYMMDD-XX-YYYY（例：800101-14-5566）',
    };
  }

  const mm = Number(match[2]);
  const dd = Number(match[3]);
  const stateCode = match[4];
  const serial = match[5];

  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) {
    return {
      valid: false,
      gender: null,
      state: null,
      error: '身份证前 6 位出生日期（YYMMDD）无效',
    };
  }

  const state = MALAYSIAN_STATE_CODES[stateCode];
  if (!state) {
    return {
      valid: false,
      gender: null,
      state: null,
      error: `州属代码 ${stateCode} 无效`,
    };
  }

  const lastDigit = Number(serial[serial.length - 1]);
  const gender: 'Male' | 'Female' = lastDigit % 2 === 0 ? 'Female' : 'Male';
  return { valid: true, gender, state, error: null };
}
