import React, { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Globe,
  MapPin,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useLang } from '../context/LanguageContext';

interface WeatherData {
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  weatherCode: number;
  locationZh: string;
  locationEn: string;
  isUserLocation: boolean;
  fetchedAt: number;
}

const DEFAULT_COORDS = {
  lat: 3.0738,
  lon: 101.6075,
  locationZh: '双威 · 吉隆坡',
  locationEn: 'Sunway · KL',
};

const WEATHER_CACHE_KEY = 'teochew_live_weather_v1';
const CACHE_TTL_MS = 10 * 60 * 1000;

function formatUtcOffset(date: Date): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}

function formatHeritageTimeZone(iana: string, utcOffset: string, lang: 'zh' | 'en'): string {
  const mapZh: Record<string, string> = {
    'Asia/Kuala_Lumpur': '马来西亚时间 · 东八区',
    'Asia/Singapore': '新加坡时间 · 东八区',
    'Asia/Shanghai': '北京时间 · 东八区',
    'Asia/Hong_Kong': '香港时间 · 东八区',
    'Asia/Taipei': '台北时间 · 东八区',
  };
  const mapEn: Record<string, string> = {
    'Asia/Kuala_Lumpur': `Malaysia Time · ${utcOffset}`,
    'Asia/Singapore': `Singapore Time · ${utcOffset}`,
    'Asia/Shanghai': `Beijing Time · ${utcOffset}`,
    'Asia/Hong_Kong': `Hong Kong Time · ${utcOffset}`,
    'Asia/Taipei': `Taipei Time · ${utcOffset}`,
  };
  if (lang === 'en') {
    if (mapEn[iana]) return mapEn[iana];
    const city = (iana.split('/').pop() || iana).replace(/_/g, ' ');
    return `${city} · ${utcOffset}`;
  }
  if (mapZh[iana]) return mapZh[iana];
  const city = (iana.split('/').pop() || iana).replace(/_/g, ' ');
  return `${city} · ${utcOffset}`;
}

const CN_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

function toChineseDigits(num: number, padTwo = true): string {
  const str = padTwo ? String(num).padStart(2, '0') : String(num);
  return str.replace(/\d/g, (d) => CN_DIGITS[Number(d)] ?? d);
}

const LUNAR_DAY_NAMES = [
  '',
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

interface ShichenCulturalInfo {
  branch: string;
  zh: string;
  en: string;
}

const SHICHEN_LIST: ReadonlyArray<ShichenCulturalInfo> = [
  { branch: '子', zh: '子时', en: 'Zi' },
  { branch: '丑', zh: '丑时', en: 'Chou' },
  { branch: '寅', zh: '寅时', en: 'Yin' },
  { branch: '卯', zh: '卯时', en: 'Mao' },
  { branch: '辰', zh: '辰时', en: 'Chen' },
  { branch: '巳', zh: '巳时', en: 'Si' },
  { branch: '午', zh: '午时', en: 'Wu' },
  { branch: '未', zh: '未时', en: 'Wei' },
  { branch: '申', zh: '申时', en: 'Shen' },
  { branch: '酉', zh: '酉时', en: 'You' },
  { branch: '戌', zh: '戌时', en: 'Xu' },
  { branch: '亥', zh: '亥时', en: 'Hai' },
];

const EN_MONTHS = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
] as const;

const ZH_MONTHS = [
  '一月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '十一月', '十二月',
] as const;

const EN_WEEKDAYS = [
  'SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY',
] as const;

const ZH_WEEKDAYS = [
  '星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六',
] as const;

function getTeochewLunarInfo(date: Date, lang: 'zh' | 'en') {
  const hour = date.getHours();
  const shichenIdx = Math.floor(((hour + 1) % 24) / 2);
  const shichen = SHICHEN_LIST[shichenIdx] || SHICHEN_LIST[0];
  const halfMark = hour % 2 === 1 ? '初' : '正';

  let lunarYearName = '';
  let lunarMonth = '';
  let lunarDay = '';
  let lunarCore = '';
  try {
    const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).formatToParts(date);
    lunarYearName = parts.find((p) => (p.type as string) === 'yearName')?.value || '';
    lunarMonth = parts.find((p) => p.type === 'month')?.value || '';
    const dayRaw = parts.find((p) => p.type === 'day')?.value || '';
    const dayNum = Number.parseInt(dayRaw, 10);
    lunarDay = Number.isFinite(dayNum) && LUNAR_DAY_NAMES[dayNum] ? LUNAR_DAY_NAMES[dayNum] : dayRaw;
    lunarCore = `${lunarYearName ? `${lunarYearName}年` : ''}${lunarMonth}${lunarDay}`;
  } catch {
    lunarCore = '';
  }

  return {
    branch: shichen.branch,
    halfMark,
    shichenLabel: `${shichen.zh}${halfMark}`,
    lunarYearMonth: `${lunarYearName ? `${lunarYearName}年` : ''} ${lunarMonth}`.trim(),
    lunarDay: lunarDay || '',
    lunarDisplay: lunarCore
      ? lang === 'en'
        ? `Lunar ${lunarCore} · ${shichen.zh}${halfMark} (${shichen.en})`
        : `农历${lunarCore} · ${shichen.zh}${halfMark}`
      : lang === 'en'
        ? `${shichen.zh}${halfMark} (${shichen.en})`
        : `${shichen.zh}${halfMark}`,
  };
}

/**
 * Traditional Malaysian Chinese Tear-Off Daily Wall Calendar (通胜跑马日历).
 * Features classic red top header (Year · ENGLISH MONTH · 中文月), bold red day numeral,
 * and bottom Tongsheng red-bordered split box (Lunar Date | Weekday).
 */
function MalaysianTearOffCalendar({
  date,
  lunarYearMonth,
  lunarDay,
  compact = false,
}: {
  date: Date;
  lunarYearMonth: string;
  lunarDay: string;
  compact?: boolean;
}) {
  const year = date.getFullYear();
  const monthIdx = date.getMonth();
  const day = date.getDate();
  const weekdayIdx = date.getDay();

  if (compact) {
    return (
      <div
        className="flex h-10 shrink-0 items-stretch overflow-hidden rounded-[8px] border shadow-xs select-none"
        style={{
          borderColor: '#C8232C',
          backgroundColor: 'var(--bg-surface)',
        }}
        title={`${year} ${EN_MONTHS[monthIdx]} ${day} · ${lunarYearMonth} ${lunarDay} · ${ZH_WEEKDAYS[weekdayIdx]}`}
      >
        {/* Left mini tear-off day block (exact 40px height) */}
        <div className="flex w-[40px] flex-col items-center justify-between">
          <span
            className="flex h-[13px] w-full items-center justify-center text-[8px] font-black leading-none text-white"
            style={{ backgroundColor: '#D62828' }}
          >
            {ZH_MONTHS[monthIdx]}
          </span>
          <span
            className="flex flex-1 items-center justify-center font-serif text-[19px] font-black leading-none tracking-tight"
            style={{ color: '#D62828' }}
          >
            {day}
          </span>
        </div>
        {/* Right Tongsheng red-bordered metadata stack (exact 40px height) */}
        <div
          className="flex flex-col justify-between border-l px-1.5 py-0.5 text-center leading-none"
          style={{ borderColor: 'rgba(214, 40, 40, 0.35)' }}
        >
          <span className="text-[9px] font-extrabold tracking-tight" style={{ color: '#D62828' }}>
            {year} · {ZH_WEEKDAYS[weekdayIdx].replace('星期', '周')}
          </span>
          <span
            className="rounded-[3px] px-1 py-0.5 text-[9.5px] font-black leading-none text-white"
            style={{ backgroundColor: '#D62828' }}
          >
            {lunarDay || '农历'}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex w-[138px] shrink-0 flex-col overflow-hidden rounded-[8px] border shadow-xs select-none"
      style={{
        borderColor: '#C8232C',
        backgroundColor: 'var(--bg-surface)',
      }}
      title={`${year} ${EN_MONTHS[monthIdx]} ${day} · ${lunarYearMonth} ${lunarDay} · ${ZH_WEEKDAYS[weekdayIdx]}`}
    >
      {/* Classic tear-off calendar top binding strip */}
      <div
        className="flex items-center justify-between border-b px-1.5 py-0.5 text-[9px] font-black tracking-tight"
        style={{
          borderColor: 'rgba(214, 40, 40, 0.30)',
          color: '#D62828',
          background: 'linear-gradient(180deg, rgba(214, 40, 40, 0.10) 0%, transparent 100%)',
        }}
      >
        <span>{year}</span>
        <span className="font-serif tracking-wider">{EN_MONTHS[monthIdx]}</span>
        <span>{ZH_MONTHS[monthIdx]}</span>
      </div>

      {/* Iconic Giant Red Day Number */}
      <div
        className="py-1 text-center font-serif text-[30px] font-black leading-none tracking-tight"
        style={{ color: '#D62828' }}
      >
        {day}
      </div>

      {/* Bottom Tongsheng Red-Bordered 2×2 Grid (Lunar | Weekday — pixel-aligned heights) */}
      <div
        className="mx-1 mb-1 grid grid-cols-2 overflow-hidden rounded-[3px] border"
        style={{ borderColor: '#D62828' }}
      >
        <span
          className="flex h-[16px] items-center justify-center truncate border-r px-0.5 text-[8px] font-extrabold leading-none"
          style={{ borderColor: '#D62828', color: '#D62828' }}
        >
          {lunarYearMonth || '农历'}
        </span>
        <span
          className="flex h-[16px] items-center justify-center truncate px-0.5 text-[7.5px] font-extrabold tracking-tight leading-none"
          style={{ color: '#D62828' }}
        >
          {EN_WEEKDAYS[weekdayIdx]}
        </span>
        <span
          className="flex h-[19px] items-center justify-center border-r border-white/35 text-[10px] font-black leading-none text-white"
          style={{ backgroundColor: '#D62828' }}
        >
          {lunarDay || '—'}
        </span>
        <span
          className="flex h-[19px] items-center justify-center text-[10px] font-black leading-none text-white"
          style={{ backgroundColor: '#D62828' }}
        >
          {ZH_WEEKDAYS[weekdayIdx]}
        </span>
      </div>
    </div>
  );
}

function describeWmoCode(code: number, lang: 'zh' | 'en'): { label: string; icon: React.ReactNode } {
  const cls = 'h-4 w-4 sm:h-5 sm:w-5 shrink-0';
  if (code === 0) {
    return { label: lang === 'en' ? 'Clear' : '晴朗', icon: <Sun className={`${cls} text-amber-500`} /> };
  }
  if (code === 1 || code === 2) {
    return { label: lang === 'en' ? 'Partly Cloudy' : '多云间晴', icon: <CloudSun className={`${cls} text-amber-500`} /> };
  }
  if (code === 3) {
    return { label: lang === 'en' ? 'Overcast' : '阴天', icon: <Cloud className={`${cls} text-slate-400`} /> };
  }
  if (code === 45 || code === 48) {
    return { label: lang === 'en' ? 'Foggy' : '有雾', icon: <CloudFog className={`${cls} text-slate-400`} /> };
  }
  if (code >= 51 && code <= 57) {
    return { label: lang === 'en' ? 'Drizzle' : '毛毛雨', icon: <CloudDrizzle className={`${cls} text-sky-500`} /> };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: lang === 'en' ? 'Rain' : '阵雨', icon: <CloudRain className={`${cls} text-sky-500`} /> };
  }
  if (code >= 95) {
    return { label: lang === 'en' ? 'Thunderstorm' : '雷阵雨', icon: <CloudLightning className={`${cls} text-amber-600`} /> };
  }
  return { label: lang === 'en' ? 'Cloudy' : '多云', icon: <Cloud className={`${cls} text-slate-400`} /> };
}

function loadCachedWeather(): WeatherData | null {
  try {
    const raw = window.sessionStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherData;
    if (typeof parsed?.fetchedAt === 'number' && Date.now() - parsed.fetchedAt < CACHE_TTL_MS) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Authentic Chinese carved-stone vermilion intaglio seal (白文朱印) with organic ink-pad edges,
 * hand-carved outer frame, vertical column divider, and classical serif/seal characters.
 */
function ChineseStoneSeal({
  branch,
  halfMark,
  size = 46,
}: {
  branch: string;
  halfMark: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="shrink-0 select-none"
      style={{ transform: 'rotate(-1.5deg)' }}
    >
      <defs>
        <filter id="tc-seal-ink" x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.14" numOctaves="3" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.9" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g filter="url(#tc-seal-ink)">
        {/* Outer hand-carved vermilion seal rim */}
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="3"
          fill="none"
          stroke="#E03831"
          strokeWidth="2.4"
          strokeOpacity="0.92"
        />
        {/* Solid cinnabar intaglio body with inner white breathing gap */}
        <rect x="7" y="7" width="50" height="50" rx="2" fill="#E03831" fillOpacity="0.93" />
        {/* Traditional carved vertical column divider (right column: shichen, left column: 潮/half) */}
        <line x1="32" y1="9" x2="32" y2="55" stroke="#FFFBF2" strokeWidth="1.9" strokeOpacity="0.92" />
        {/* Right column (traditional top-to-bottom): earthly branch + 時 */}
        <text
          x="44.5"
          y="27"
          textAnchor="middle"
          fill="#FFFBF2"
          fontSize="18"
          fontWeight="900"
          fontFamily="'STKaiti', 'KaiTi', 'Noto Serif SC', 'Songti SC', serif"
        >
          {branch}
        </text>
        <text
          x="44.5"
          y="48"
          textAnchor="middle"
          fill="#FFFBF2"
          fontSize="16"
          fontWeight="900"
          fontFamily="'STKaiti', 'KaiTi', 'Noto Serif SC', 'Songti SC', serif"
        >
          時
        </text>
        {/* Left column (traditional top-to-bottom): 潮 + 初/正 */}
        <text
          x="19.5"
          y="27"
          textAnchor="middle"
          fill="#FFFBF2"
          fontSize="17"
          fontWeight="900"
          fontFamily="'STKaiti', 'KaiTi', 'Noto Serif SC', 'Songti SC', serif"
        >
          潮
        </text>
        <text
          x="19.5"
          y="48"
          textAnchor="middle"
          fill="#FFFBF2"
          fontSize="16"
          fontWeight="900"
          fontFamily="'STKaiti', 'KaiTi', 'Noto Serif SC', 'Songti SC', serif"
        >
          {halfMark}
        </text>
      </g>
    </svg>
  );
}

export function LiveInfoBar() {
  const { lang, t } = useLang();
  const [now, setNow] = useState<Date>(() => new Date());
  const [weather, setWeather] = useState<WeatherData | null>(() =>
    typeof window !== 'undefined' ? loadCachedWeather() : null
  );
  const [loadingWeather, setLoadingWeather] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const timeZoneName = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kuala_Lumpur';
    } catch {
      return 'Asia/Kuala_Lumpur';
    }
  }, []);

  const fetchWeather = async (
    lat: number,
    lon: number,
    locationZh: string,
    locationEn: string,
    isUserLocation: boolean
  ) => {
    setLoadingWeather(true);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code&timezone=auto`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          apparent_temperature?: number;
          weather_code?: number;
        };
      };
      const cur = json.current;
      if (!cur || typeof cur.temperature_2m !== 'number') return;
      const next: WeatherData = {
        temperature: Math.round(cur.temperature_2m),
        apparentTemperature: Math.round(cur.apparent_temperature ?? cur.temperature_2m),
        humidity: Math.round(cur.relative_humidity_2m ?? 0),
        weatherCode: Number(cur.weather_code ?? 0),
        locationZh,
        locationEn,
        isUserLocation,
        fetchedAt: Date.now(),
      };
      setWeather(next);
      try {
        window.sessionStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    } catch {
      // Keep previous cached weather if offline
    } finally {
      setLoadingWeather(false);
    }
  };

  useEffect(() => {
    if (!weather) {
      void fetchWeather(
        DEFAULT_COORDS.lat,
        DEFAULT_COORDS.lon,
        DEFAULT_COORDS.locationZh,
        DEFAULT_COORDS.locationEn,
        false
      );
    }
    const refreshId = window.setInterval(() => {
      void fetchWeather(
        DEFAULT_COORDS.lat,
        DEFAULT_COORDS.lon,
        DEFAULT_COORDS.locationZh,
        DEFAULT_COORDS.locationEn,
        false
      );
    }, CACHE_TTL_MS);
    return () => window.clearInterval(refreshId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLocateWeather = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      void fetchWeather(
        DEFAULT_COORDS.lat,
        DEFAULT_COORDS.lon,
        DEFAULT_COORDS.locationZh,
        DEFAULT_COORDS.locationEn,
        false
      );
      return;
    }
    setLoadingWeather(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void fetchWeather(
          pos.coords.latitude,
          pos.coords.longitude,
          '当前位置',
          'Current Location',
          true
        );
      },
      () => {
        void fetchWeather(
          DEFAULT_COORDS.lat,
          DEFAULT_COORDS.lon,
          DEFAULT_COORDS.locationZh,
          DEFAULT_COORDS.locationEn,
          false
        );
      },
      { timeout: 6000, maximumAge: 300000 }
    );
  };

  const timeParts = useMemo(() => {
    const h = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();
    const hhmmRaw = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const ssRaw = String(s).padStart(2, '0');
    return {
      raw: `${hhmmRaw}:${ssRaw}`,
      hhmm: `${toChineseDigits(h, false)}：${toChineseDigits(m, true)}`,
      ss: toChineseDigits(s, true),
    };
  }, [now]);

  const utcOffset = useMemo(() => formatUtcOffset(now), [now]);
  const heritageTz = useMemo(
    () => formatHeritageTimeZone(timeZoneName, utcOffset, lang),
    [timeZoneName, utcOffset, lang]
  );
  const lunar = useMemo(
    () => getTeochewLunarInfo(now, lang),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), lang]
  );
  const weatherMeta = weather ? describeWmoCode(weather.weatherCode, lang) : null;

  return (
    <section
      className="no-print border-b"
      style={{
        borderColor: 'var(--accent-gold-border, var(--border-default))',
        background: 'var(--glass-fill)',
        color: 'var(--text-secondary)',
      }}
      aria-label={t('潮韵实时时刻、农历与天气', 'Teochew live clock, lunar date, time zone and weather')}
    >
      {/* Single streamlined uniform-height bar across mobile, tablet, and desktop */}
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 py-1.5 sm:gap-4 sm:px-5">
        {/* Left: Compact Tear-Off Calendar + Carved Seal + Chinese Numeral Clock & Heritage Timezone */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
          <MalaysianTearOffCalendar
            date={now}
            lunarYearMonth={lunar.lunarYearMonth}
            lunarDay={lunar.lunarDay}
            compact
          />

          <div
            className="flex h-10 min-w-0 items-center gap-2 border-l pl-2.5 sm:gap-2.5 sm:pl-3.5"
            style={{ borderColor: 'rgba(197, 161, 90, 0.42)' }}
            title={t(`传统时辰：${lunar.shichenLabel} · ${timeZoneName} (${utcOffset})`, `Traditional Shichen: ${lunar.shichenLabel} · ${timeZoneName} (${utcOffset})`)}
          >
            <ChineseStoneSeal branch={lunar.branch} halfMark={lunar.halfMark} size={38} />
            <div className="flex min-w-0 flex-col justify-center gap-0.5">
              <div className="flex items-baseline whitespace-nowrap leading-none" title={timeParts.raw}>
                <span className="text-sm font-black tracking-normal sm:text-base" style={{ color: 'var(--text-primary)' }}>
                  {timeParts.hhmm}
                </span>
                <span className="text-[11px] font-extrabold sm:text-xs" style={{ color: 'var(--brand-primary)' }}>
                  ：{timeParts.ss}
                </span>
              </div>
              <div className="flex items-center gap-1 truncate text-[10px] font-bold sm:text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <Globe className="hidden h-3 w-3 shrink-0 sm:inline" style={{ color: 'var(--accent-gold, #C5A15A)' }} />
                <span className="truncate">{heritageTz}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Streamlined Live Weather + Compact Locate Button (aligned to same 40px height) */}
        <div className="flex h-10 shrink-0 items-center gap-2 sm:gap-3">
          {weather && weatherMeta ? (
            <div
              className="flex items-center gap-1.5 sm:gap-2"
              title={t(
                `体感 ${weather.apparentTemperature}°C · 湿度 ${weather.humidity}%`,
                `Feels like ${weather.apparentTemperature}°C · Humidity ${weather.humidity}%`
              )}
            >
              {weatherMeta.icon}
              <div className="flex flex-col">
                <div className="flex items-baseline gap-1.5 whitespace-nowrap leading-none">
                  <span className="text-sm font-black tabular-nums sm:text-base" style={{ color: 'var(--text-primary)' }}>
                    {weather.temperature}°C
                  </span>
                  <span className="hidden text-xs font-extrabold sm:inline" style={{ color: 'var(--brand-primary)' }}>
                    {weatherMeta.label}
                  </span>
                </div>
                <span className="hidden whitespace-nowrap text-[10.5px] font-semibold md:inline" style={{ color: 'var(--text-muted)' }}>
                  {lang === 'en' ? weather.locationEn : weather.locationZh}
                  {weather.humidity > 0 ? ` · ${t('湿度', 'Humidity')} ${weather.humidity}%` : ''}
                </span>
              </div>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              <CloudSun className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{t('获取天气…', 'Weather...')}</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleLocateWeather}
            disabled={loadingWeather}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-colors hover:bg-[var(--bg-hover)] sm:px-3"
            style={{
              borderColor: 'var(--accent-gold-border, var(--border-strong))',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
            title={t('使用当前位置更新实时天气', 'Update weather using my current location')}
            aria-label={t('定位更新天气', 'Locate and refresh weather')}
          >
            {loadingWeather ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MapPin className="h-3.5 w-3.5" style={{ color: 'var(--brand-primary)' }} />
            )}
            <span className="hidden lg:inline">{t('定位天气', 'My Weather')}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
