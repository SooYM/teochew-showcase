import React, { useEffect, useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react';
import { api } from '../services/api';
import { createVoiceRecognizer, isVoiceRecognitionSupported, voiceover } from '../utils/voiceEngine';
import type { ActiveTab, Lang } from '../types';

interface Props {
  lang: Lang;
  activeTab: ActiveTab;
}

interface ChatTurn {
  id: string;
  question: string;
  answer: string;
  sources: string[];
}

export const RagChatWidget: React.FC<Props> = ({ lang, activeTab }) => {
  const [open, setOpen] = useState(false);
  const [sessionId] = useState(() => {
    const saved = sessionStorage.getItem('teochew_showcase_chat_sid');
    if (saved) return saved;
    const next = `sc_${Date.now().toString(36)}`;
    sessionStorage.setItem('teochew_showcase_chat_sid', next);
    return next;
  });
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .getChatHistory(sessionId)
      .then((res) => {
        setMessages(
          res.messages.map((m) => ({
            id: String(m.id),
            question: m.question,
            answer: m.answer,
            sources: m.sources,
          }))
        );
      })
      .catch(() => undefined);
  }, [sessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const q = (ev as CustomEvent<{ question?: string }>).detail?.question;
      setOpen(true);
      if (q) {
        void sendQuestion(q, true);
      }
    };
    window.addEventListener('showcase:ask-ai', handler);
    return () => window.removeEventListener('showcase:ask-ai', handler);
  }, [lang, sessionId]);

  const sendQuestion = async (raw: string, speakReply = false) => {
    const q = raw.trim();
    if (!q || sending) return;
    setSending(true);
    setInput('');
    const tempId = `tmp_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempId, question: q, answer: lang === 'zh' ? '正在检索实时资料...' : 'Searching live directory...', sources: [] },
    ]);
    try {
      const res = await api.askChat(q, lang, sessionId);
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, answer: res.answer, sources: res.sources } : m))
      );
      if (speakReply) {
        voiceover.speak(res.answer, lang);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, answer: msg } : m)));
    } finally {
      setSending(false);
    }
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = createVoiceRecognizer(
      lang,
      (transcript) => {
        setInput(transcript);
        void sendQuestion(transcript, true);
      },
      (isOn) => setListening(isOn)
    );
    recRef.current = rec;
    rec?.start();
  };

  const prompts =
    activeTab === 'booths'
      ? lang === 'zh'
        ? ['有哪些虚拟展位？', 'AI 创新展区在哪里？', '工夫茶和潮汕美食展位介绍']
        : ['List the virtual booths', 'Where is the AI Innovation Zone?', 'Tea and culinary booths']
      : activeTab === 'events'
        ? lang === 'zh'
          ? ['三大重点活动时间和地点？', '大会日期和主会场在哪里？', '半日游有哪些安排？']
          : ['What are the featured events?', 'Convention dates and venue?', 'Half-day tour details?']
        : lang === 'zh'
          ? ['怎么用自拍找我的合照？', '目前图库有多少张照片？', '如何现场拍照上传并自动聚类？']
          : ['How does selfie face sorting work?', 'How many photos are in the gallery?', 'How do I capture and cluster photos?'];

  return (
    <>
      {open && (
        <div className="glass-card chat-panel" role="dialog" aria-label="AI Assistant">
          <div className="chat-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="badge badge-red">
                <Sparkles size={13} /> AI
              </span>
              <strong style={{ fontSize: '0.94rem' }}>
                {lang === 'zh' ? '大会智能导览助手' : 'Convention AI Assistant'}
              </strong>
            </div>
            <button type="button" className="btn btn-pill" style={{ minHeight: 34, padding: '0 10px' }} onClick={() => setOpen(false)} aria-label="Close AI chat">
              <X size={16} />
            </button>
          </div>

          <div className="chat-messages">
            {messages.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="chat-bubble chat-bubble-ai">
                  {lang === 'zh'
                    ? '您好！我是三大模块智能助手，可为您即时查询虚拟展位、活动日程与智能图库操作。您也可以直接按麦克风语音提问。'
                    : 'Hello! Ask me about Virtual Booths, Event Information, or Smart Photo Gallery facial clustering. You can also use the microphone for voice questions.'}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {prompts.map((p) => (
                    <button key={p} type="button" className="chip" onClick={() => void sendQuestion(p)}>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <React.Fragment key={m.id}>
                <div className="chat-bubble chat-bubble-user">{m.question}</div>
                <div className="chat-bubble chat-bubble-ai">
                  <div>{m.answer}</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 6, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {m.sources.map((s) => (
                        <span key={s} className="badge">{s}</span>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn btn-pill"
                      style={{ minHeight: 30, padding: '0 10px', fontSize: '0.74rem' }}
                      onClick={() => voiceover.speak(m.answer, lang)}
                      title={lang === 'zh' ? '朗读回答' : 'Read aloud'}
                    >
                      <Volume2 size={13} />
                      {lang === 'zh' ? '朗读' : 'Speak'}
                    </button>
                  </div>
                </div>
              </React.Fragment>
            ))}
            <div ref={endRef} />
          </div>

          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
          >
            {isVoiceRecognitionSupported() && (
              <button
                type="button"
                className={`btn btn-pill ${listening ? 'btn-primary' : ''}`}
                style={{ minHeight: 40, padding: '0 11px' }}
                onClick={toggleMic}
                aria-label={listening ? 'Stop voice input' : 'Voice input'}
                title={lang === 'zh' ? '语音提问' : 'Voice input'}
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={lang === 'zh' ? '询问展位、日程或图库...' : 'Ask about booths, events, or gallery...'}
              style={{
                flex: 1,
                minHeight: 40,
                padding: '0 12px',
                borderRadius: 999,
                border: '1px solid var(--border-strong)',
                background: 'var(--surface-strong)',
                color: 'var(--text-primary)',
                fontFamily: 'inherit',
                fontSize: '0.86rem',
              }}
            />
            <button type="submit" className="btn btn-primary btn-pill" style={{ minHeight: 40, padding: '0 12px' }} disabled={sending || !input.trim()} aria-label="Send">
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        className="btn btn-primary chat-fab"
        onClick={() => setOpen((v) => !v)}
        aria-label={lang === 'zh' ? '打开 AI 助手' : 'Open AI Assistant'}
      >
        <Bot size={20} />
        <span>{lang === 'zh' ? 'AI 助手' : 'AI Chat'}</span>
      </button>
    </>
  );
};
