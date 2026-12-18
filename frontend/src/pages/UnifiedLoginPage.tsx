import React, { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { RedHeadBoatSpinner } from '../components/AnimatedRedHeadBoat';
import { ApiError, apiGet, apiPostJson } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMember } from '../context/MemberContext';
import { useLang } from '../context/LanguageContext';
import { FloatingInput } from '../components/FloatingInput';
import type { Affiliate } from '../types';

interface UnifiedLoginPageProps {
  onNavigate: (path: string) => void;
  affiliates?: Affiliate[];
}

export function UnifiedLoginPage({ onNavigate, affiliates = [] }: UnifiedLoginPageProps) {
  const { refresh: refreshAdmin } = useAuth();
  const { register: registerMember, refresh: refreshMember } = useMember();
  const { t } = useLang();

  const urlParams = new URLSearchParams(window.location.search);
  const nextPath = urlParams.get('next') || '';

  const [mode, setMode] = useState<'login' | 'register'>(() =>
    urlParams.get('mode') === 'register' ? 'register' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [phone, setPhone] = useState('');
  const [applyAsRep, setApplyAsRep] = useState(false);
  const [repAffiliate, setRepAffiliate] = useState('');
  const [repNotes, setRepNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [oauthNotice, setOauthNotice] = useState('');
  const [oauthInfo, setOauthInfo] = useState<{
    google: { enabled: boolean; callback_url: string };
    facebook: { enabled: boolean; callback_url: string };
  } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get('oauth_error');
    if (errParam) {
      if (errParam === 'cancelled') {
        setError(t('您已取消第三方账号授权，可重试或改用电邮密码登录。', 'Third-party sign-in was cancelled. Retry or use email/password.'));
      } else if (errParam === 'invalid_state') {
        setError(t('登录会话校验已过期，请直接点击按钮重新尝试。', 'OAuth session expired. Please click Sign in again.'));
      } else {
        setError(
          t(
            '第三方登录验证未完成，请重试或改用电邮密码登录。',
            'Third-party sign-in could not be completed. Please retry or use email/password.'
          )
        );
      }
    }
    apiGet<{
      google: { enabled: boolean; callback_url: string };
      facebook: { enabled: boolean; callback_url: string };
    }>('/api/member/oauth/providers')
      .then((res) => setOauthInfo({ google: res.google, facebook: res.facebook }))
      .catch(() => {});
  }, [t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await apiPostJson<{ redirect: string; account_type: string }>('/api/auth/unified-login', {
          email: email.trim(),
          password,
        });
        await Promise.all([refreshAdmin(), refreshMember()]);
        if (nextPath && nextPath.startsWith('/') && res.account_type === 'member') {
          onNavigate(nextPath);
        } else {
          onNavigate(res.redirect || '/portal');
        }
      } else {
        if (applyAsRep && !repAffiliate.trim()) {
          setError(t('申请属会负责人时请选择所属会馆', 'Please select your association to apply as a representative'));
          setBusy(false);
          return;
        }
        await registerMember({
          email: email.trim(),
          display_name: displayName.trim(),
          name_en: nameEn.trim(),
          phone: phone.trim(),
          affiliate_name: applyAsRep ? repAffiliate.trim() : '',
          apply_as_rep: applyAsRep,
          rep_notes: applyAsRep ? repNotes.trim() : '',
          password,
        });
        onNavigate(nextPath && nextPath.startsWith('/') ? nextPath : '/portal');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('登录或注册失败，请检查资料', 'Sign-in failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleOAuth = (provider: 'google' | 'facebook') => {
    setOauthNotice('');
    const cfg = oauthInfo?.[provider];
    if (cfg?.enabled) {
      window.location.href = `/api/member/oauth/${provider}`;
      return;
    }
    const keys =
      provider === 'google'
        ? 'GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET'
        : 'FACEBOOK_APP_ID & FACEBOOK_APP_SECRET';
    setOauthNotice(
      t(
        `尚未在 .env 配置 ${keys}（回调地址：${cfg?.callback_url || `/api/member/oauth/${provider}/callback`}）。`,
        `${keys} not configured in .env (Callback: ${cfg?.callback_url || `/api/member/oauth/${provider}/callback`}).`
      )
    );
  };

  return (
    <main className="mx-auto flex min-h-[78vh] max-w-md items-center justify-center px-4 py-10">
      <section data-tour="login-card" className="tc-card mono-enter w-full p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/images/logo.png"
            alt="雪隆潮州会馆会徽"
            className="h-16 w-16 rounded-full border-[1.5px] bg-white object-contain p-0.5 shadow-sm"
            style={{ borderColor: 'var(--border-strong)' }}
          />
          <h1 className="mono-display mt-3 text-2xl font-extrabold">
            {mode === 'login' ? t('统一账号登录', 'Unified Portal Sign In') : t('注册会员账号', 'Register Member Account')}
          </h1>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {mode === 'login'
              ? t(
                  '会员、大会签到专员及管理员均由此入口登录，系统将按角色自动跳转',
                  'Members, Attendance Officers, and Admins sign in here and route automatically by role'
                )
              : t(
                  '注册后选择所属会馆，即获像素红头船二维码、展位导览、人脸录入与大会图库找照',
                  'Register, choose your society, and unlock Pixel Boat QR, booths, face enrollment & event photo gallery'
                )}
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`tc-btn tc-btn-sm ${mode === 'login' ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
          >
            {t('账号登录', 'Sign In')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`tc-btn tc-btn-sm ${mode === 'register' ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            {t('注册会员', 'Register')}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-[10px] border px-3.5 py-2.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger-border)',
              color: 'var(--danger)',
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <FloatingInput
            type="email"
            label={t('电邮地址（会员 / 签到专员 / 管理员）', 'Email Address (Member / Officer / Admin)')}
            requiredMark
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          {mode === 'register' && (
            <>
              <FloatingInput
                label={t('中文姓名', 'Chinese Name')}
                requiredMark
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
              <FloatingInput
                label={t('英文姓名', 'English Name')}
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
              />
              <FloatingInput
                label={t('手机号码（用于匹配属会报名资料）', 'Mobile Number (matches bulk registration)')}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />

              {/* Optional Club Representative Sign-Up (Subject to Admin Approval) */}
              <div
                className="space-y-3 rounded-[12px] border p-3.5"
                style={{ borderColor: applyAsRep ? 'var(--brand-primary)' : 'var(--border-default)', backgroundColor: 'var(--bg-soft)' }}
              >
                <label className="flex cursor-pointer items-start gap-2.5 text-xs font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  <input
                    type="checkbox"
                    checked={applyAsRep}
                    onChange={(e) => setApplyAsRep(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    {t(
                      '同时申请注册为「属会报名负责人」（批量报名权限，需管理员审核批准）',
                      'Apply as Club / Association Representative (Bulk Registration — requires admin approval)'
                    )}
                  </span>
                </label>
                {applyAsRep && (
                  <div className="space-y-2.5 pt-1">
                    {affiliates.length > 0 ? (
                      <select
                        className="tc-input"
                        value={repAffiliate}
                        onChange={(e) => setRepAffiliate(e.target.value)}
                        required
                      >
                        <option value="">{t('— 请选择所属会馆（必填）—', '— Select Your Association (Required) —')}</option>
                        {affiliates.map((a) => (
                          <option key={a.id} value={a.name_zh}>
                            {a.name_zh}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="tc-input"
                        placeholder={t('请输入所属潮州会馆名称 *', 'Enter Association Name *')}
                        value={repAffiliate}
                        onChange={(e) => setRepAffiliate(e.target.value)}
                        required
                      />
                    )}
                    <input
                      className="tc-input"
                      placeholder={t('属会职务 / 申请说明（如 总务 / 秘书处）', 'Role / Notes (e.g. Secretary / Committee)')}
                      value={repNotes}
                      onChange={(e) => setRepNotes(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          <FloatingInput
            type="password"
            label={t('密码', 'Password')}
            requiredMark
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={mode === 'register' ? 8 : 1}
            required
          />

          <button type="submit" disabled={busy} className="tc-btn tc-btn-primary w-full py-3">
            {busy && <RedHeadBoatSpinner className="h-4 w-4" />}
            <span>
              {busy
                ? t('正在验证...', 'Authenticating...')
                : mode === 'login'
                  ? t('立即登录', 'Sign In')
                  : t('完成注册', 'Create Account')}
            </span>
          </button>
        </form>

        {/* Google & Facebook OAuth 2.0 (works for both Members & Admins matching email!) */}
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-default)' }} />
          <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            {t('第三方快捷登录（含管理员 Google 登录）', 'SOCIAL SIGN IN (MEMBERS & ADMINS)')}
          </span>
          <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-default)' }} />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleOAuth('google')}
            className="tc-btn tc-btn-secondary w-full py-2.5 text-xs"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
              <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z" />
              <path fill="#FBBC05" d="M5.3 14.2c-.2-.7-.4-1.5-.4-2.2s.1-1.5.4-2.2V6.7H1.3C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l4-3.1z" />
              <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C18 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l4 3.1c.9-2.9 3.6-5 6.7-5z" />
            </svg>
            <span>{t('Google 一键登录', 'Sign in with Google')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleOAuth('facebook')}
            className="tc-btn tc-btn-secondary w-full py-2.5 text-xs"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="#1877F2" aria-hidden="true">
              <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.41 0 12.07c0 6.02 4.39 11.01 10.13 11.93v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.54-4.69 1.31 0 2.68.24 2.68.24v2.96h-1.51c-1.49 0-1.95.93-1.95 1.88v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.08 24 18.09 24 12.07z" />
            </svg>
            <span>{t('Facebook 登录', 'Sign in with Facebook')}</span>
          </button>
        </div>

        {oauthNotice && (
          <div
            className="mt-3 rounded-[10px] border px-3.5 py-2.5 text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--warning-soft)',
              borderColor: 'var(--warning-border)',
              color: 'var(--warning)',
            }}
          >
            {oauthNotice}
          </div>
        )}

        <div className="mt-5 flex justify-center">
          <button type="button" onClick={() => onNavigate('/')} className="tc-btn tc-btn-secondary tc-btn-sm">
            {t('返回大会报名首页', 'Back to Convention Registration')}
          </button>
        </div>
      </section>
    </main>
  );
}
