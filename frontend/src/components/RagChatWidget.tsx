import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, Bot, ExternalLink, HelpCircle, History, Lock, MapPin, MessageSquare, Mic, MicOff, Plus, Send, ShieldCheck, Store, Trash2, X } from 'lucide-react';
import { RedHeadBoatSpinner } from './AnimatedRedHeadBoat';
import { QiuLogo } from './QiuLogo';
import { ApiError, apiGet, apiPostJson } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMember } from '../context/MemberContext';
import { useLang } from '../context/LanguageContext';
import { EntityDetailRagModal, type BoothDetailTarget } from './EntityDetailRagModal';
import { createVoiceRecognizer, isVoiceRecognitionSupported, screenReader } from '../utils/screenReaderAgent';

interface BoothSummaryItem {
  id: number;
  booth_code: string;
  name_zh: string;
  name_en: string;
  category: string;
  zone: string;
  description_zh: string;
  description_en: string;
  highlights_zh: string;
  highlights_en: string;
  image_url?: string | null;
  video_url?: string | null;
}

interface ChatItem {
  id?: number;
  clientKey?: string;
  question: string;
  answer: string;
  sources: string[];
  blocked_by_rbac: boolean;
  cached?: boolean;
  pending?: boolean;
  streaming?: boolean;
  isNew?: boolean;
}

interface ChatSessionSummary {
  session_id: string;
  title: string;
  message_count: number;
  updated_at: string;
}

function makeChatSessionId(): string {
  return `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function RagChatWidget() {
  const { user: admin } = useAuth();
  const { member } = useMember();
  const { lang, t } = useLang();

  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [open, setOpen] = useState(false);
  const [showIdleNudge, setShowIdleNudge] = useState(false);
  const [voiceModeActive, setVoiceModeActive] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.voiceActive === '1'
  );
  const [nudgeDismissedPath, setNudgeDismissedPath] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => makeChatSessionId());
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [booths, setBooths] = useState<BoothSummaryItem[]>([]);
  const [activeBooth, setActiveBooth] = useState<BoothDetailTarget | null>(null);
  const [input, setInput] = useState('');
  const [liveVoiceTranscript, setLiveVoiceTranscript] = useState('');
  const [chatListening, setChatListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const streamTimerRef = useRef<number | null>(null);
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const chatVoiceRecRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const speakNextAnswerRef = useRef<{ speak: boolean; awaitFeedback: boolean }>({ speak: false, awaitFeedback: false });
  const localCacheRef = useRef<Map<string, { answer: string; sources: string[]; blocked_by_rbac: boolean }>>(new Map());

  useEffect(() => {
    const syncPath = () => {
      const next = window.location.pathname;
      setPathname((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('popstate', syncPath);
    const id = window.setInterval(syncPath, 800);
    return () => {
      window.removeEventListener('popstate', syncPath);
      window.clearInterval(id);
    };
  }, []);

  // Detect current screen so the assistant can answer about the active view and tailor idle nudges
  const currentScreen = (() => {
    const p = pathname.toLowerCase();
    if (p.startsWith('/admin')) {
      return {
        label: '秘书处管理后台',
        nudge: '核实报名单据或查看统计有疑问？点我快速查询',
        prompts: [
          '目前大会已报名多少位代表？总费用多少？',
          '目前人脸签到与大会图库照片有多少？',
          '三大重点活动的时间和地点是什么？',
        ],
      };
    }
    if (p.startsWith('/portal')) {
      return {
        label: '代表个人中心（报名·展位·图库）',
        nudge: '页面操作、报名付款或找照片有疑问？点我教您',
        prompts: [
          '大会有哪些特色虚拟展位？',
          '大会报名费和酒店配套费用是多少？',
          '如何在大会图库按头像找到我的照片？',
          '我的签到二维码和人脸状态如何？',
        ],
      };
    }
    if (p.startsWith('/login') || p.startsWith('/member-login')) {
      return {
        label: '账号登录页',
        nudge: '不知道怎么登录或忘记账号？点我一步步教您',
        prompts: [
          '属会代表要如何登录并提交报名？',
          '大会报名费和酒店配套费用是多少？',
          '三大重点活动的时间和地点是什么？',
        ],
      };
    }
    if (p.startsWith('/checkin')) {
      return {
        label: '大会现场签到',
        nudge: '现场扫码或刷脸签到遇到问题？点我协助您',
        prompts: [
          '未完成付款的代表可以现场签到吗？',
          '三大重点活动的时间和地点是什么？',
          '大会有哪些特色虚拟展位？',
        ],
      };
    }
    return {
      label: '大会首页 · 展位与日程报名',
      nudge: '想查展位、日程、费用或怎么报名？点我直接问',
      prompts: [
        '大会有哪些特色虚拟展位？',
        '三大重点活动的时间和地点是什么？',
        '大会报名费和酒店配套费用是多少？',
        '如何替属会批量报名和上传汇款单？',
      ],
    };
  })();

  // Auto-minimize chat dialog & dropdowns whenever the user navigates to another tab
  useEffect(() => {
    setOpen(false);
    setSessionsOpen(false);
    setActiveBooth(null);
  }, [pathname]);

  useEffect(() => {
    const onRouteChange = () => {
      setOpen(false);
      setSessionsOpen(false);
      setActiveBooth(null);
    };
    window.addEventListener('teochew:route-change', onRouteChange);
    return () => window.removeEventListener('teochew:route-change', onRouteChange);
  }, []);
  useEffect(() => {
    const onVoiceMode = (ev: Event) => {
      const active = Boolean((ev as CustomEvent<{ active?: boolean }>).detail?.active);
      setVoiceModeActive(active);
      if (active) setShowIdleNudge(false);
    };
    window.addEventListener('teochew:voice-mode-change', onVoiceMode);
    return () => window.removeEventListener('teochew:voice-mode-change', onVoiceMode);
  }, []);

  // Proactive idle nudge: if user stays on a screen for 22s without opening chat (and not using Voice mode), gently offer help
  useEffect(() => {
    setShowIdleNudge(false);
    if (open || voiceModeActive || nudgeDismissedPath === pathname) {
      return;
    }

    let timer: number | null = null;
    const armTimer = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setShowIdleNudge(true);
      }, 22000);
    };

    const onActivity = (ev: Event) => {
      if (ev.type === 'pointerdown' && widgetRef.current?.contains(ev.target as Node)) {
        return;
      }
      setShowIdleNudge(false);
      armTimer();
    };

    armTimer();
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    window.addEventListener('scroll', onActivity, { passive: true });

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('scroll', onActivity);
    };
  }, [pathname, open, voiceModeActive, nudgeDismissedPath]);

  // Allow any button or Voice Command to open the global assistant with a question
  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ prompt?: string }>).detail;
      setOpen(true);
      setShowIdleNudge(false);
      if (detail?.prompt) {
        window.setTimeout(() => {
          void sendQuestion(detail.prompt as string);
        }, 120);
      }
    };
    const voiceInterimHandler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ transcript?: string; isFinal?: boolean }>).detail;
      const text = (detail?.transcript || '').trim();
      if (detail?.isFinal) {
        setLiveVoiceTranscript('');
      } else {
        setLiveVoiceTranscript(text);
      }
    };
    const voiceHandler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ question?: string; speakAnswer?: boolean; awaitFeedback?: boolean }>).detail;
      // Keep chat minimized during voice control so it does not block the page view
      setShowIdleNudge(false);
      setLiveVoiceTranscript('');
      if (detail?.question) {
        speakNextAnswerRef.current = {
          speak: Boolean(detail.speakAnswer),
          awaitFeedback: Boolean(detail.awaitFeedback),
        };
        void sendQuestion(detail.question);
      }
    };
    window.addEventListener('tc:open-chat', handler);
    window.addEventListener('teochew:voice-interim', voiceInterimHandler);
    window.addEventListener('teochew:voice-query', voiceHandler);
    return () => {
      window.removeEventListener('tc:open-chat', handler);
      window.removeEventListener('teochew:voice-interim', voiceInterimHandler);
      window.removeEventListener('teochew:voice-query', voiceHandler);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (streamTimerRef.current !== null) {
        window.clearInterval(streamTimerRef.current);
      }
    };
  }, []);

  const role = admin ? admin.role : member ? 'member' : 'guest';
  const actorKey = admin ? `admin:${admin.id}` : member ? `member:${member.id}` : 'guest';
  const prevActorKeyRef = useRef<string>(actorKey);

  // Immediately wipe all AI chat logs & sessions on logout or account switch
  useEffect(() => {
    const clearClientChat = () => {
      setMessages([]);
      setSessions([]);
      setSessionsOpen(false);
      setLiveVoiceTranscript('');
      setActiveSessionId(makeChatSessionId());
      localCacheRef.current.clear();
      setOpen(false);
    };
    window.addEventListener('teochew:logout', clearClientChat);
    return () => window.removeEventListener('teochew:logout', clearClientChat);
  }, []);

  useEffect(() => {
    if (prevActorKeyRef.current !== actorKey) {
      prevActorKeyRef.current = actorKey;
      setMessages([]);
      setSessions([]);
      setSessionsOpen(false);
      setActiveSessionId(makeChatSessionId());
      localCacheRef.current.clear();
    }
  }, [actorKey]);

  const refreshSessions = async () => {
    try {
      const res = await apiGet<{ sessions: ChatSessionSummary[] }>('/api/chat/sessions');
      setSessions(res.sessions || []);
      return res.sessions || [];
    } catch {
      return [];
    }
  };

  const loadSessionMessages = async (sid: string) => {
    setActiveSessionId(sid);
    setSessionsOpen(false);
    try {
      const res = await apiGet<{ messages: ChatItem[] }>(`/api/chat/history?session_id=${encodeURIComponent(sid)}`);
      setMessages(res.messages || []);
    } catch {
      setMessages([]);
    }
  };

  const startNewSession = () => {
    setActiveSessionId(makeChatSessionId());
    setMessages([]);
    setSessionsOpen(false);
    setError('');
  };

  const handleDeleteSession = async (sid: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiPostJson('/api/chat/sessions/delete', { session_id: sid });
      const remaining = sessions.filter((s) => s.session_id !== sid);
      setSessions(remaining);
      if (sid === activeSessionId) {
        if (remaining.length > 0) {
          void loadSessionMessages(remaining[0].session_id);
        } else {
          startNewSession();
        }
      }
    } catch {
      // ignore
    }
  };
  const roleLabel =
    role === 'superadmin'
      ? '秘书处总管理模式'
      : role === 'admin'
        ? '秘书处管理模式'
        : role === 'member'
          ? '属会代表咨询模式'
          : '大会访客咨询模式';

  const quickPrompts = admin ? currentScreen.prompts : currentScreen.prompts;

  const getFollowUpSuggestions = (last: ChatItem): string[] => {
    const text = `${last.question} ${last.answer}`;
    if (admin) {
      if (/费用|总额|欠款|汇款|收款|单据/.test(text)) {
        return ['如何筛选尚欠待付款的报名批次？', '怎么核实并更新属会报名状态？', '目前人脸签到与图库数量是多少？'];
      }
      if (/签到|人脸|照片|图库/.test(text)) {
        return ['未完成付款的代表可以签到吗？', '统计目前大会总报名人数与总费用', '如何管理虚拟展位图片与视频？'];
      }
      return ['统计目前大会总报名人数与总费用', '三大重点活动的时间和地点是什么？', '目前有哪些特色虚拟展位？'];
    }

    if (/费|酒店|住宿|房|汇款|银行|付款/.test(text)) {
      return ['大会官方汇款银行账号是多少？', '可以先提交报名再补传汇款单吗？', '如何使用 Excel/CSV 批量导入代表？'];
    }
    if (/展位|茶|美食|AI|红头船/.test(text)) {
      return ['三大重点活动的时间和地点是什么？', '半日游（A）和（B）有什么区别？', '大会报名费和酒店配套费用是多少？'];
    }
    if (/活动|日程|晚宴|接风宴|半日游|开幕|大讲堂/.test(text)) {
      return ['半日游（A）和（B）怎么选择？', '大会有哪些特色虚拟展位？', '大会报名费和酒店配套费用是多少？'];
    }
    if (/二维码|人脸|签到|图库|照片/.test(text)) {
      return ['如何在大会图库按人脸智能找照？', '未付款的代表可以现场签到吗？', '三大重点活动的时间和地点是什么？'];
    }
    return ['大会报名费和酒店配套费用是多少？', '三大重点活动的时间和地点是什么？', '大会有哪些特色虚拟展位？'];
  };

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const followUpSuggestions =
    lastMessage && !lastMessage.pending && !lastMessage.streaming && !sending
      ? getFollowUpSuggestions(lastMessage)
      : [];

  useEffect(() => {
    if (!open) return;
    void refreshSessions().then((list) => {
      if (messages.length === 0 && list.length > 0) {
        const latest = list[0].session_id;
        setActiveSessionId(latest);
        apiGet<{ messages: ChatItem[] }>(`/api/chat/history?session_id=${encodeURIComponent(latest)}`)
          .then((res) => setMessages(res.messages || []))
          .catch(() => {});
      }
    });
    if (booths.length === 0) {
      apiGet<{ booths: BoothSummaryItem[] }>('/api/booths')
        .then((res) => setBooths(res.booths || []))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, actorKey, booths.length]);

  const openBoothModal = (b: BoothSummaryItem) => {
    setActiveBooth({
      kind: 'booth',
      id: b.id,
      booth_code: b.booth_code,
      name_zh: b.name_zh,
      name_en: b.name_en,
      zone: b.zone,
      description_zh: b.description_zh,
      description_en: b.description_en,
      highlights_zh: b.highlights_zh,
      highlights_en: b.highlights_en,
      image_url: b.image_url,
      video_url: b.video_url,
    });
  };

  const renderMessageVisuals = (m: ChatItem) => {
    if (m.pending || m.streaming || m.blocked_by_rbac) return null;
    const q = m.question;
    const a = m.answer;
    const combined = `${q} ${a}`;

    // 1. Detect mentioned virtual booths (A01..D02) or explicit booth inquiry
    const mentionedBooths = booths.filter(
      (b) =>
        new RegExp(`\\b${b.booth_code}\\b`, 'i').test(combined) ||
        combined.includes(b.name_zh)
    );
    const boothEntryList =
      mentionedBooths.length > 0
        ? mentionedBooths
        : /展位|摊位|booth|exhibition|虚拟展/i.test(q)
          ? booths.slice(0, 6)
          : [];

    // 2. Detect Admin Live Stats visualization (matches exact backend stats line)
    const adminStatMatch = a.match(
      /(?:大会属会报名单|大会属会报名批次)：(\d+)\s*份，(?:总报名代表|已报名参会代表总计)：(\d+)\s*位（含列席代表\s*(\d+)\s*位），应收总费用：RM\s*([\d.]+)（已核实\s*(\d+)\s*份，待补传汇款单\s*(\d+)\s*份/
    );

    // 3. Detect Fee / Hotel Pricing Chart — ONLY when asking about fees/pricing/hotel packages or answer cites RM rates
    // (Never trigger merely because the venue name "双威度假酒店 / Sunway Resort Hotel" appears in an event answer)
    const showFeeChart =
      !adminStatMatch &&
      (/(?:费用|报名费|多少钱|价格|收费|配套|住宿|房价|fee|price|cost|pricing|package|rate)/i.test(q) ||
        /(?:RM\s*597|RM\s*397|RM\s*150|列席代表报名费)/i.test(a));

    // 4. Detect 3 Key Highlights Timeline Card — when user asks about highlights / featured events / banquets / forum
    const showHighlightCard =
      !adminStatMatch &&
      (/(?:highlight|亮点|重点|三大|接风宴|潮人之夜|大讲堂|周年|晚宴|banquet|forum|keynote)/i.test(q) ||
        (/潮人之夜/.test(a) && /红头船大讲堂/.test(a)));

    // 5. Detect 3-Day Schedule Column Chart — ONLY when asking about schedule/itinerary/agenda/highlights/events
    const showScheduleChart =
      !adminStatMatch &&
      /(?:日程|行程|议程|安排|三天|三日|全部活动|几项|schedule|itinerary|agenda|program|highlight|亮点|重点|event)/i.test(q);

    // 6. Booth Zone Distribution Chart
    const showBoothZoneChart = boothEntryList.length >= 2 && booths.length > 0;
    const zoneCounts: Array<{ label: string; count: number; color: string }> = [];
    if (showBoothZoneChart) {
      const counts = new Map<string, number>();
      booths.forEach((b) => {
        const z = (b.zone.match(/Zone\s*[A-Z]/i)?.[0] || b.booth_code[0] + '区').toUpperCase();
        counts.set(z, (counts.get(z) || 0) + 1);
      });
      const palette = ['#ED1C24', '#21545C', '#C5A15A', '#292824'];
      let i = 0;
      counts.forEach((count, label) => {
        zoneCounts.push({ label, count, color: palette[i % palette.length] });
        i++;
      });
    }

    // 7. Google Maps Quick Navigation Button when user asks for directions / map / how to get there
    const showMapLink = /google\s*map|导航|怎么去|路线|地图|交通|directions?|map|sunway\s*resort/i.test(combined);

    if (!adminStatMatch && !showFeeChart && !showHighlightCard && !showScheduleChart && boothEntryList.length === 0 && !showMapLink) {
      return null;
    }

    return (
      <div className="mt-3 space-y-2.5 border-t pt-3" style={{ borderColor: 'var(--border-default)' }}>
        {showMapLink && (
          <a
            href="https://www.google.com/maps/search/?api=1&query=Sunway+Resort+Hotel+Kuala+Lumpur"
            target="_blank"
            rel="noopener noreferrer"
            className="tc-btn tc-btn-primary tc-btn-sm w-full text-xs"
          >
            <MapPin className="h-4 w-4 shrink-0" />
            <span>打开 Google Maps 导航 · Sunway Resort Hotel</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
        )}
        {/* Admin Live Stats Visual Chart */}
        {adminStatMatch && (() => {
          const totalRegs = Number(adminStatMatch[1]);
          const totalDel = Number(adminStatMatch[2]);
          const totalFees = Number(adminStatMatch[4]);
          const verified = Number(adminStatMatch[5]);
          const pending = Number(adminStatMatch[6]);
          const pct = totalRegs > 0 ? Math.round((verified / totalRegs) * 100) : 0;
          return (
            <div className="rounded-[12px] border p-3" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--info-teal)' }}>
                <BarChart3 className="h-4 w-4" />
                <span>实时大会数据图表</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-[8px] p-2" style={{ backgroundColor: 'var(--bg-soft)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>总代表</div>
                  <div className="text-sm font-extrabold">{totalDel} 位</div>
                </div>
                <div className="rounded-[8px] p-2" style={{ backgroundColor: 'var(--bg-soft)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>应收费用</div>
                  <div className="text-xs font-extrabold" style={{ color: '#ED1C24' }}>RM {totalFees.toFixed(0)}</div>
                </div>
                <div className="rounded-[8px] p-2" style={{ backgroundColor: 'var(--bg-soft)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>待付款</div>
                  <div className="text-sm font-extrabold" style={{ color: 'var(--warning)' }}>{pending} 份</div>
                </div>
              </div>
              <div className="mt-2.5 space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span>审核通过率</span>
                  <span>{verified}/{totalRegs} ({pct}%)</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-soft)' }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: '#21545C' }} />
                </div>
              </div>
            </div>
          );
        })()}

        {/* 3 Key Highlights Timeline Card */}
        {showHighlightCard && (
          <div className="rounded-[12px] border p-3" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--info-teal)' }}>
              <BarChart3 className="h-4 w-4" />
              <span>大会三大重点活动一览</span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                {
                  date: '8月16日 · 6:30 P.M.',
                  title: '接风宴“潮人之夜”',
                  venue: 'Grand Ballroom · Level 15',
                  color: '#ED1C24',
                },
                {
                  date: '8月17日 · 2:00 P.M.',
                  title: '红头船大讲堂：科技赋能传统',
                  venue: 'Lagoon 2 · Level 15',
                  color: '#21545C',
                },
                {
                  date: '8月17日 · 6:30 P.M.',
                  title: '马潮联会及雪隆潮州会馆周年纪念联合晚宴',
                  venue: 'Grand Ballroom · Level 15',
                  color: '#C5A15A',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-2.5 rounded-[8px] p-2"
                  style={{ backgroundColor: 'var(--bg-soft)' }}
                >
                  <span
                    className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <div className="min-w-0">
                    <div className="font-extrabold" style={{ color: 'var(--text-primary)' }}>
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                      {item.date} · {item.venue}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Fee & Hotel Rate Bar Chart */}
        {showFeeChart && (
          <div className="rounded-[12px] border p-3" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--info-teal)' }}>
              <BarChart3 className="h-4 w-4" />
              <span>费用标准对比图（RM）</span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                { label: 'A1/A2 双威度假酒店', val: 597, max: 600, color: '#ED1C24', unit: 'RM 597/晚' },
                { label: 'B1/B2 双威金字塔酒店', val: 397, max: 600, color: '#21545C', unit: 'RM 397/晚' },
                { label: '大会列席代表报名费', val: 150, max: 600, color: '#C5A15A', unit: 'RM 150/人' },
              ].map((bar) => (
                <div key={bar.label} className="space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>{bar.label}</span>
                    <span>{bar.unit}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-soft)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.round((bar.val / bar.max) * 100)}%`, backgroundColor: bar.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3-Day Schedule Column Chart (exact 1:3:2 proportional heights for 3, 9, 6 items) */}
        {showScheduleChart && (
          <div className="rounded-[12px] border p-3" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--info-teal)' }}>
              <BarChart3 className="h-4 w-4" />
              <span>大会三日活动分布图（共 18 项）</span>
            </div>
            <div className="grid grid-cols-3 items-end gap-2 pt-1 text-center text-xs">
              {[
                { day: '8月15日', count: 3, h: 22, color: '#C5A15A' },
                { day: '8月16日', count: 9, h: 66, color: '#ED1C24' },
                { day: '8月17日', count: 6, h: 44, color: '#21545C' },
              ].map((col) => (
                <div key={col.day} className="flex flex-col items-center gap-1">
                  <span className="font-extrabold">{col.count} 项</span>
                  <div className="w-9 rounded-t-[6px]" style={{ height: `${col.h}px`, backgroundColor: col.color }} />
                  <span className="font-bold" style={{ color: 'var(--text-muted)' }}>{col.day}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Booth Zone Distribution Mini-Chart */}
        {showBoothZoneChart && zoneCounts.length > 0 && (
          <div className="rounded-[12px] border p-3" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--info-teal)' }}>
              <BarChart3 className="h-4 w-4" />
              <span>虚拟展位展区分布（共 {booths.length} 个展位）</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {zoneCounts.map((z) => (
                <div key={z.label} className="flex items-center justify-between rounded-[6px] px-2.5 py-1.5" style={{ backgroundColor: 'var(--bg-soft)' }}>
                  <span className="flex items-center gap-1.5 font-bold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: z.color }} />
                    {z.label}
                  </span>
                  <span className="font-extrabold">{z.count} 个</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Clickable Virtual Booth Entry Points */}
        {boothEntryList.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--brand-primary)' }}>
              <Store className="h-4 w-4" />
              <span>点击直达虚拟展位（查看图文与视频介绍）：</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {boothEntryList.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => openBoothModal(b)}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-[10px] border p-2 text-left transition-transform hover:-translate-y-0.5"
                  style={{
                    borderColor: 'var(--accent-gold-border, var(--border-default))',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {b.image_url && (
                      <img
                        src={b.image_url}
                        alt={b.name_zh}
                        className="h-9 w-12 shrink-0 rounded-[6px] object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold text-white"
                          style={{ backgroundColor: '#21545C' }}
                        >
                          {b.booth_code}
                        </span>
                        <span className="truncate text-[11px] font-extrabold" style={{ color: 'var(--text-primary)' }}>
                          {b.name_zh}
                        </span>
                      </div>
                      <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {b.zone}
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-extrabold" style={{ color: '#ED1C24' }}>
                    <span>进入</span>
                    <ExternalLink className="h-3 w-3" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open, liveVoiceTranscript]);

  const sendQuestion = async (qText: string) => {
    const clean = qText.trim();
    if (!clean || sending) return;
    if (streamTimerRef.current !== null) {
      window.clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }

    const clientKey = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setError('');
    setSending(true);
    setInput('');

    // Optimistic user bubble + typing indicator bubble immediately
    setMessages((prev) => [
      ...prev,
      {
        clientKey,
        question: clean,
        answer: '',
        sources: [],
        blocked_by_rbac: false,
        pending: true,
        streaming: false,
        isNew: true,
      },
    ]);

    try {
      const cacheKey = `${role}:${lang}:${clean.toLowerCase().replace(/[\s？?。！!，,]+/g, '')}`;
      const localHit = localCacheRef.current.get(cacheKey);
      const res = localHit
        ? { ...localHit, cached: true }
        : await apiPostJson<{
            answer: string;
            sources: string[];
            blocked_by_rbac: boolean;
            cached?: boolean;
          }>('/api/chat/ask', { question: clean, lang, session_id: activeSessionId });
      void refreshSessions();

      const fullAnswer = res.answer || '';
      const finalSources = res.sources || [];
      const blocked = Boolean(res.blocked_by_rbac);
      const isCached = Boolean(res.cached);
      if (!localHit && !blocked && fullAnswer) {
        localCacheRef.current.set(cacheKey, { answer: fullAnswer, sources: finalSources, blocked_by_rbac: blocked });
      }
      if (speakNextAnswerRef.current.speak && fullAnswer) {
        const shouldAwait = speakNextAnswerRef.current.awaitFeedback;
        speakNextAnswerRef.current = { speak: false, awaitFeedback: false };
        screenReader.speakText(fullAnswer, lang, () => {
          if (shouldAwait) {
            window.dispatchEvent(new CustomEvent('teochew:voice-answer-done'));
          }
        });
      }
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (reducedMotion || fullAnswer.length <= 12 || isCached) {
        setMessages((prev) =>
          prev.map((item) =>
            item.clientKey === clientKey
              ? { ...item, answer: fullAnswer, sources: finalSources, blocked_by_rbac: blocked, cached: isCached, pending: false, streaming: false }
              : item
          )
        );
        setSending(false);
        return;
      }

      // Fast progressive streaming reply
      const step = Math.max(4, Math.ceil(fullAnswer.length / 26));
      let cursor = 0;

      setMessages((prev) =>
        prev.map((item) =>
          item.clientKey === clientKey
            ? { ...item, answer: '', sources: [], blocked_by_rbac: blocked, pending: false, streaming: true }
            : item
        )
      );

      streamTimerRef.current = window.setInterval(() => {
        cursor = Math.min(fullAnswer.length, cursor + step);
        const done = cursor >= fullAnswer.length;
        const slice = fullAnswer.slice(0, cursor);

        setMessages((prev) =>
          prev.map((item) =>
            item.clientKey === clientKey
              ? {
                  ...item,
                  answer: slice,
                  sources: done ? finalSources : [],
                  streaming: !done,
                }
              : item
          )
        );

        if (done) {
          if (streamTimerRef.current !== null) {
            window.clearInterval(streamTimerRef.current);
            streamTimerRef.current = null;
          }
          setSending(false);
        }
      }, 12);
    } catch (err) {
      setMessages((prev) => prev.filter((item) => item.clientKey !== clientKey));
      setError(err instanceof ApiError ? err.message : t('助手暂时无法响应，请重试', 'Assistant unavailable'));
      setSending(false);
    }
  };

  const toggleChatVoice = () => {
    if (chatListening && chatVoiceRecRef.current) {
      chatVoiceRecRef.current.stop();
      chatVoiceRecRef.current = null;
      setChatListening(false);
      setLiveVoiceTranscript('');
      return;
    }
    if (!isVoiceRecognitionSupported()) {
      setError(t('当前浏览器不支持麦克风语音输入，请使用 Chrome / Edge / Safari 或直接打字提问。', 'Voice input is not supported in this browser.'));
      return;
    }
    setError('');
    const rec = createVoiceRecognizer(
      lang,
      (transcript) => {
        setLiveVoiceTranscript('');
        setChatListening(false);
        chatVoiceRecRef.current = null;
        const clean = transcript.trim();
        if (clean) {
          void sendQuestion(clean);
        }
      },
      (listening, errMsg) => {
        setChatListening(listening);
        if (!listening) {
          setLiveVoiceTranscript('');
        }
        if (errMsg) {
          setError(errMsg);
        }
      },
      (interimText) => {
        setLiveVoiceTranscript(interimText);
      },
      screenReader.getLocale()
    );
    chatVoiceRecRef.current = rec;
    rec?.start();
  };

  useEffect(() => {
    if (!open && chatVoiceRecRef.current) {
      chatVoiceRecRef.current.stop();
      chatVoiceRecRef.current = null;
      setChatListening(false);
      setLiveVoiceTranscript('');
    }
  }, [open]);

  useEffect(() => {
    return () => {
      chatVoiceRecRef.current?.stop();
    };
  }, []);

  return (
    <>
      {!open && showIdleNudge && (
        <div
          className="no-print fixed inset-0 z-30 bg-black/45 backdrop-blur-[1.5px] transition-opacity"
          onClick={() => {
            setShowIdleNudge(false);
            setNudgeDismissedPath(pathname);
          }}
          aria-hidden="true"
        />
      )}
      <div ref={widgetRef} className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
        {!open ? (
          <>
            {showIdleNudge && (
              <div
                onClick={() => {
                  setShowIdleNudge(false);
                  setOpen(true);
                }}
                className="tc-msg-send-in relative max-w-[320px] cursor-pointer rounded-[16px] border-2 p-4 shadow-2xl"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: '#C5A15A',
                  color: 'var(--text-primary)',
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setShowIdleNudge(false);
                    setOpen(true);
                  }
                }}
                aria-label="打开大会小助手提问"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowIdleNudge(false);
                    setNudgeDismissedPath(pathname);
                  }}
                  className="absolute right-2.5 top-2.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full"
                  style={{ backgroundColor: 'var(--bg-soft)', color: 'var(--text-primary)' }}
                  aria-label="关闭小助手提示"
                >
                  <X className="h-4 w-4" />
                </button>
                <div className="flex w-full items-start gap-3 pr-7 text-left">
                  <span
                    className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: '#FDECEC', color: '#ED1C24' }}
                  >
                    <HelpCircle className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-base font-extrabold" style={{ color: 'var(--brand-primary)' }}>
                      需要帮忙吗？
                    </div>
                    <p className="mt-1 text-sm font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                      {currentScreen.nudge}
                    </p>
                    <span
                      className="mt-2.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-extrabold"
                      style={{ backgroundColor: '#ED1C24', color: '#FFFFFF' }}
                    >
                      点我立即提问 →
                    </span>
                  </div>
                </div>
                {/* Pointer arrow pointing down directly at the circled 大会小助手 button */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-[9px] right-12 h-4 w-4 rotate-45 border-b-2 border-r-2"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: '#C5A15A',
                  }}
                />
              </div>
            )}
            <div className={showIdleNudge ? 'tc-assistant-circled' : ''}>
              <button
                type="button"
                onClick={() => {
                  setShowIdleNudge(false);
                  setOpen(true);
                }}
                className="tc-btn tc-btn-primary !rounded-full px-5 py-3 text-base shadow-lg"
                aria-label="打开大会小助手"
              >
                <MessageSquare className="h-5 w-5" />
                <span>大会小助手</span>
              </button>
            </div>
          </>
        ) : (
        <div
          className="tc-card tc-chat-dialog mono-modal-in flex w-[min(450px,calc(100vw-20px))] flex-col overflow-hidden"
          style={{ height: 'min(610px, calc(100vh - 84px))', borderColor: '#C5A15A' }}
          role="dialog"
          aria-label="2027 大会在线小助手"
        >
          {/* Header — Maritime Teal (#21545C) + Antique Gold (#C5A15A) for high readability */}
          <div
            className="flex items-center justify-between gap-2 px-4 py-3.5"
            style={{
              background: 'linear-gradient(135deg, #21545C 0%, #183E44 100%)',
              color: '#FFFFFF',
              borderBottom: '2px solid #C5A15A',
            }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-base font-extrabold">
                <Bot className="h-5 w-5 shrink-0" style={{ color: '#C5A15A' }} />
                <span className="truncate">2027 大会在线小助手</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold" style={{ color: '#F2E9D5' }}>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: '#C5A15A' }} />
                <span className="truncate">{roleLabel}</span>
                <span style={{ opacity: 0.65 }}>·</span>
                <span className="truncate" style={{ color: '#F5E7C6' }}>{currentScreen.label}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="tc-btn tc-btn-sm !min-h-[38px] !w-[38px] !p-0"
              style={{ backgroundColor: '#F2E9D5', color: '#292824', border: '1.5px solid #C5A15A' }}
              aria-label="关闭小助手"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Multi-Session Chat Bar (New Chat + Session Switcher) */}
          <div
            className="flex shrink-0 items-center justify-between gap-2 border-b px-3.5 py-2 text-xs"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
          >
            <button
              type="button"
              onClick={() => setSessionsOpen((v) => !v)}
              className="tc-btn tc-btn-secondary tc-btn-sm !min-h-[32px] text-xs"
              aria-expanded={sessionsOpen}
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span>{t(`对话记录 (${sessions.length})`, `Chats (${sessions.length})`)}</span>
            </button>
            <button
              type="button"
              onClick={startNewSession}
              className="tc-btn tc-btn-primary tc-btn-sm !min-h-[32px] text-xs"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>{t('新对话', 'New Chat')}</span>
            </button>
          </div>

          {/* In-Flow Collapsible Sessions Drawer (never overlaps chat bubbles) */}
          {sessionsOpen && (
            <div
              className="max-h-52 shrink-0 overflow-y-auto border-b px-3 py-2.5"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              {sessions.length === 0 ? (
                <div className="px-2 py-3 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('暂无历史对话', 'No saved chat sessions yet')}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {sessions.map((s) => {
                    const isCurrent = s.session_id === activeSessionId;
                    return (
                      <div
                        key={s.session_id}
                        onClick={() => void loadSessionMessages(s.session_id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void loadSessionMessages(s.session_id);
                          }
                        }}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          borderColor: isCurrent ? 'var(--brand-primary)' : 'var(--border-default)',
                          backgroundColor: isCurrent ? 'var(--brand-primary-soft)' : 'var(--bg-soft)',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-extrabold" style={{ color: 'var(--text-primary)' }}>
                            {s.title}
                          </div>
                          <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            {s.message_count} 条记录
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteSession(s.session_id, e)}
                          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-red-500/15"
                          style={{ color: 'var(--brand-primary)' }}
                          title={t('删除此对话', 'Delete this chat session')}
                          aria-label={t(`删除对话 ${s.title}`, `Delete chat ${s.title}`)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Messages — Larger 15px senior-friendly typography */}
          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-[15px]">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-sm font-semibold leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  您好！请问有什么可以帮您？您可以直接点击下方常见问题：
                </p>
                <div className="flex flex-col gap-2">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => sendQuestion(qp)}
                      className="rounded-[12px] border px-3.5 py-2.5 text-left text-sm font-bold transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        borderColor: 'var(--accent-gold-border, var(--border-strong))',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      {qp}
                    </button>
                  ))}
                </div>
                <div
                  className="flex flex-wrap items-center justify-center gap-2 pt-2 text-[11px] font-semibold"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <QiuLogo className="h-5 w-auto" />
                  <span>传媒与数码合作伙伴 · Quest International University</span>
                </div>
              </div>
            )}

            {messages.map((m, idx) => {
              const cleanSources = (m.sources || []).filter(
                (s) => !/LLM|Synthesis|MySQL|RBAC|ONNX|RAG/i.test(s)
              );
              return (
              <div key={m.clientKey || m.id || idx} className="space-y-3.5">
                <div className={`flex justify-end ${m.isNew ? 'tc-msg-send-in' : ''}`}>
                  <div className="tc-chat-bubble user max-w-[85%] text-[15px] font-bold leading-relaxed">
                    <span className="tc-chat-bubble-sender">您</span>
                    <div>{m.question}</div>
                  </div>
                </div>
                <div className={`flex justify-start ${m.isNew ? 'tc-msg-send-in' : ''}`}>
                  <div
                    className="tc-chat-bubble assistant max-w-[94%] text-[15px] leading-relaxed"
                    style={
                      m.blocked_by_rbac
                        ? {
                            backgroundColor: 'var(--warning-soft)',
                            borderColor: 'var(--warning-border)',
                          }
                        : undefined
                    }
                  >
                    <span className="tc-chat-bubble-sender">大会小助手</span>
                    {m.pending ? (
                      <div className="flex items-center gap-2.5 py-1.5" role="status" aria-live="polite">
                        <span className="tc-typing-dots" aria-hidden="true">
                          <span className="tc-typing-dot" />
                          <span className="tc-typing-dot" />
                          <span className="tc-typing-dot" />
                        </span>
                        <span className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
                          正在为您查找资料...
                        </span>
                      </div>
                    ) : (
                      <>
                        {Boolean(m.blocked_by_rbac) && (
                          <div className="mb-1.5 flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--warning)' }}>
                            <Lock className="h-4 w-4" />
                            <span>此资料仅限秘书处查阅</span>
                          </div>
                        )}
                        <div className="whitespace-pre-line">
                          {m.answer}
                          {m.streaming && <span className="tc-stream-cursor" aria-hidden="true" />}
                        </div>
                        {renderMessageVisuals(m)}
                        {cleanSources.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-default)' }}>
                            {cleanSources.map((s) => (
                              <span
                                key={s}
                                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
            {followUpSuggestions.length > 0 && (
              <div className="tc-msg-send-in space-y-1.5 pt-1">
                <div className="text-[10.5px] font-bold" style={{ color: 'var(--text-muted)' }}>
                  猜您还想问（点击快速回复）：
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {followUpSuggestions.map((sg) => (
                    <button
                      key={sg}
                      type="button"
                      onClick={() => void sendQuestion(sg)}
                      className="cursor-pointer rounded-full border px-2.5 py-1 text-left text-[11px] font-semibold transition-all hover:-translate-y-0.5"
                      style={{
                        borderColor: 'var(--accent-gold-border, var(--border-strong))',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--info-teal, var(--text-primary))',
                      }}
                    >
                      {sg}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {error && (
              <div className="rounded-[10px] border px-3 py-2 text-xs font-semibold" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger-border)', color: 'var(--danger)' }}>
                {error}
              </div>
            )}
            {liveVoiceTranscript && (
              <div className="flex justify-end tc-msg-send-in" role="status" aria-live="polite">
                <div
                  className="tc-chat-bubble user max-w-[85%] text-[15px] font-bold leading-relaxed opacity-90"
                  style={{ borderStyle: 'dashed' }}
                >
                  <span className="tc-chat-bubble-sender">🎙️ 正在语音输入…</span>
                  <div>{liveVoiceTranscript}</div>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="flex items-center gap-2 border-t-[1.5px] p-3"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}
          >
            <input
              className="tc-input !py-2.5 text-sm"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                chatListening
                  ? t('正在聆听（普通话 / 粤语 / English）…', 'Listening (Mandarin / Cantonese / English)...')
                  : t('输入或点击麦克风语音提问...', 'Type or tap mic to ask...')
              }
              disabled={sending}
            />
            {isVoiceRecognitionSupported() && (
              <button
                type="button"
                onClick={toggleChatVoice}
                disabled={sending}
                aria-pressed={chatListening}
                className={`tc-btn !min-h-[44px] !min-w-[44px] !px-3 ${chatListening ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
                title={
                  chatListening
                    ? t('点击停止录音并发送', 'Tap to stop recording and send')
                    : t('语音提问（自动支持普通话 / 粤语 / English）', 'Voice input (Mandarin / Cantonese / English)')
                }
                aria-label={chatListening ? t('停止语音输入', 'Stop voice input') : t('开始语音输入', 'Start voice input')}
              >
                {chatListening ? <MicOff className="h-5 w-5 animate-pulse" /> : <Mic className="h-5 w-5" />}
              </button>
            )}
            <button type="submit" disabled={sending || !input.trim()} className="tc-btn tc-btn-primary !min-h-[44px] !px-4">
              {sending ? <RedHeadBoatSpinner className="h-5 w-5" /> : <Send className="h-5 w-5" />}
            </button>
          </form>
        </div>
      )}
      <EntityDetailRagModal target={activeBooth} onClose={() => setActiveBooth(null)} />
    </div>
    </>
  );
}
