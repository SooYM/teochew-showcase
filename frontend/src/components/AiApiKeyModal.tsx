import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Eye, EyeOff, KeyRound, Trash2, X } from 'lucide-react';
import { apiGet, apiPostJson } from '../services/api';
import { useLang } from '../context/LanguageContext';

interface AiApiKeyModalProps {
  open: boolean;
  onClose: () => void;
}

interface AiConfigRes {
  ok: boolean;
  llm_provider: 'local' | 'gemini' | 'openai';
  llm_model: string;
  has_api_key: boolean;
  masked_key: string;
}

export function AiApiKeyModal({ open, onClose }: AiApiKeyModalProps) {
  const { t } = useLang();
  const [provider, setProvider] = useState<'local' | 'gemini' | 'openai'>('gemini');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setNotice('');
    setError('');
    setApiKey('');
    apiGet<AiConfigRes>('/api/showcase/ai-config')
      .then((res) => {
        setProvider(res.llm_provider || 'local');
        setModel(res.llm_model || '');
        setHasKey(Boolean(res.has_api_key));
        setMaskedKey(res.masked_key || '');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load AI config'));
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiPostJson<AiConfigRes>('/api/showcase/ai-config', {
        llm_provider: provider,
        llm_model: model.trim(),
        llm_api_key: apiKey.trim(),
      });
      setHasKey(Boolean(res.has_api_key));
      setMaskedKey(res.masked_key || '');
      setApiKey('');
      setNotice(t('AI API Key 配置已保存，AI 助手已即时生效。', 'AI API key saved and active for the AI Assistant.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiPostJson<AiConfigRes>('/api/showcase/ai-config', {
        llm_provider: 'local',
        llm_model: '',
        clear_api_key: true,
      });
      setProvider(res.llm_provider);
      setModel('');
      setHasKey(false);
      setMaskedKey('');
      setApiKey('');
      setNotice(t('已清除 API Key 并切换回本地 RAG 知识库模式。', 'API key cleared; reverted to local RAG mode.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear key');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={t('AI API Key 设置', 'AI API Key Settings')}
      onClick={onClose}
    >
      <div
        className="tc-card mono-modal-in w-full max-w-lg p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
            >
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
                {t('AI 助手 API Key 设置', 'AI Assistant API Key')}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {t('配置 Gemini 或 OpenAI API Key 启用云端大模型问答与语音转写', 'Configure Gemini or OpenAI API key for cloud LLM responses')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="tc-btn tc-btn-secondary tc-btn-sm min-h-[40px] min-w-[40px] !px-2"
            aria-label={t('关闭', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
              {t('AI 提供商', 'AI Provider')}
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'local' | 'gemini' | 'openai')}
              className="tc-input w-full"
            >
              <option value="gemini">Google Gemini (gemini-2.5-flash / flash-lite)</option>
              <option value="openai">OpenAI (gpt-4o-mini / gpt-4o)</option>
              <option value="local">{t('本地 RAG 知识库（免 API Key）', 'Local RAG Only (No API Key)')}</option>
            </select>
          </div>

          {provider !== 'local' && (
            <>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    API Key
                  </label>
                  {hasKey && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                      style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {t(`已配置 (${maskedKey})`, `Configured (${maskedKey})`)}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      hasKey
                        ? t('留空保持现有 Key，或粘贴新 API Key 替换', 'Leave blank to keep existing key, or paste new key')
                        : provider === 'gemini'
                          ? 'AIzaSy...'
                          : 'sk-...'
                    }
                    className="tc-input w-full pr-11"
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1.5"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label={showKey ? 'Hide key' : 'Show key'}
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  {t('模型名称（选填，留空自动使用推荐默认模型）', 'Model Name (optional, defaults automatically)')}
                </label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'}
                  className="tc-input w-full"
                />
              </div>
            </>
          )}

          {notice && (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs font-bold"
              style={{ backgroundColor: 'var(--success-soft)', borderColor: 'var(--success-border)', color: 'var(--success)' }}
            >
              {notice}
            </div>
          )}
          {error && (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs font-bold"
              style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger-border)', color: 'var(--danger)' }}
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {hasKey ? (
              <button type="button" onClick={handleClearKey} disabled={saving} className="tc-btn tc-btn-danger tc-btn-sm">
                <Trash2 className="h-4 w-4" />
                <span>{t('清除 Key', 'Clear Key')}</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="tc-btn tc-btn-secondary tc-btn-sm">
                {t('关闭', 'Close')}
              </button>
              <button type="submit" disabled={saving} className="tc-btn tc-btn-primary tc-btn-sm">
                <KeyRound className="h-4 w-4" />
                <span>{saving ? t('保存中...', 'Saving...') : t('保存配置', 'Save API Key')}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
