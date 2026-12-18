import React, { useState } from 'react';
import { Building2, CheckCircle2 } from 'lucide-react';
import { RedHeadBoatSpinner } from '../components/AnimatedRedHeadBoat';
import { useMember } from '../context/MemberContext';
import { useLang } from '../context/LanguageContext';
import { FloatingInput } from '../components/FloatingInput';
import type { Affiliate } from '../types';

interface SocietySelectPageProps {
  affiliates: Affiliate[];
  onDone: () => void;
}

export function SocietySelectPage({ affiliates, onDone }: SocietySelectPageProps) {
  const { member, completeSocietyOnboarding } = useMember();
  const { t } = useLang();

  const [choice, setChoice] = useState('');
  const [customName, setCustomName] = useState('');
  const [phone, setPhone] = useState(member?.phone || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalSociety = choice === '__custom__' ? customName.trim() : choice.trim();
    if (!finalSociety) {
      setError(t('请选择或填写您所属的会馆名称', 'Please select or enter your society name'));
      return;
    }
    setError('');
    setBusy(true);
    try {
      await completeSocietyOnboarding(finalSociety, phone.trim());
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('保存所属会馆失败', 'Failed to save society'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[78vh] max-w-lg items-center justify-center px-4 py-10">
      <section className="tc-card mono-enter w-full space-y-5 p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}
          >
            <Building2 className="h-7 w-7" />
          </div>
          <h1 className="mono-display mt-4 text-2xl font-extrabold" style={{ color: 'var(--text-primary)' }}>
            {t('请选择您所属的会馆', 'Select Your Teochew Society')}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {t(
              `欢迎 ${member?.display_name || ''}！请先选择您所属的会馆并确认联系手机，系统将自动以您的电邮与手机号匹配属会代表已提交的批量报名资料。`,
              `Welcome ${member?.display_name || ''}! Choose your society and confirm your mobile number so we can match your representative's bulk registration automatically.`
            )}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[10px] border px-3.5 py-2.5 text-xs font-semibold"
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
          <div>
            <label className="mb-1.5 block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
              {t('所属会馆 / 属会（【附件1】）*', 'Affiliate Society *')}
            </label>
            <select
              className="tc-input"
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
              required
            >
              <option value="">{t('— 请选择您所属的会馆 —', '— Choose your society —')}</option>
              {affiliates.map((a, idx) => (
                <option key={a.id} value={a.name_zh}>
                  {a.sort_order || idx + 1}. {a.name_zh}
                </option>
              ))}
              <option value="__custom__">{t('其他会馆（手动输入名称）', 'Other Society (Enter Manually)')}</option>
            </select>
          </div>

          {choice === '__custom__' && (
            <FloatingInput
              label={t('手动输入所属会馆名称', 'Enter Society Name')}
              requiredMark
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              required
            />
          )}

          <FloatingInput
            label={t('联系手机号码（用于自动匹配属会批量报名）', 'Mobile Number (matches bulk registration)')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />

          <button type="submit" disabled={busy} className="tc-btn tc-btn-primary w-full py-3">
            {busy ? <RedHeadBoatSpinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>
              {busy
                ? t('正在保存并匹配报名资料...', 'Saving & matching registration...')
                : t('确认所属会馆并进入系统', 'Confirm Society & Continue')}
            </span>
          </button>
        </form>
      </section>
    </main>
  );
}
