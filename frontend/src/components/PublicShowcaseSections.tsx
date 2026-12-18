import React, { useEffect, useState } from 'react';
import { ArrowRight, Calendar, Images, Store } from 'lucide-react';
import { apiGet } from '../services/api';
import { Reveal } from './Reveal';
import { EditableText } from './EditableText';
import type { BootstrapData } from '../types';

interface PublicShowcaseSectionsProps {
  bootstrap: BootstrapData;
  onNavigate: (path: string) => void;
}

/**
 * Concise homepage directory strip linking to the 3 dedicated public modules:
 * - /events (Event Introducing & 18-Item Schedule)
 * - /booths (Virtual Exhibition & Showcasing Booths)
 * - /gallery (Public Event Photo Gallery & Selfie Search)
 * Keeps the homepage clean and quick to reach Online Registration below.
 */
export function PublicShowcaseSections({ bootstrap, onNavigate }: PublicShowcaseSectionsProps) {
  const [boothCount, setBoothCount] = useState<number | null>(null);
  const [photoCount, setPhotoCount] = useState<number | null>(null);

  useEffect(() => {
    apiGet<{ booths: unknown[] }>('/api/booths')
      .then((res) => setBoothCount((res.booths || []).length))
      .catch(() => {});
    apiGet<{ photos: unknown[] }>('/api/event-photos?mine=0')
      .then((res) => setPhotoCount((res.photos || []).length))
      .catch(() => {});
  }, []);

  const activityCount = (bootstrap.catalog.activities || []).length;

  const destinations = [
    {
      path: '/events',
      tour: 'explore-events',
      cmsPrefix: 'cms_home_events',
      icon: Calendar,
      badge: `共 ${activityCount} 项日程`,
      title: '大会活动与日程',
      desc: '查看 8月15日–17日完整时间轴、三大重点盛会、双威度假酒店会场与住宿配套。',
      cta: '查看活动日程',
      accentBg: 'var(--info-teal-soft)',
      accentColor: 'var(--info-teal)',
    },
    {
      path: '/booths',
      tour: 'explore-booths',
      cmsPrefix: 'cms_home_booths',
      icon: Store,
      badge: boothCount !== null ? `共 ${boothCount} 个展位` : '免登录浏览',
      title: '虚拟展位与展示',
      desc: '按分类或展区浏览潮州文化、美食与科技参展摊位，观看展位图文视频并咨询 AI。',
      cta: '逛虚拟展位',
      accentBg: 'var(--accent-gold-soft)',
      accentColor: 'var(--warning)',
    },
    {
      path: '/gallery',
      tour: 'explore-gallery',
      cmsPrefix: 'cms_home_gallery',
      icon: Images,
      badge: photoCount !== null ? `共 ${photoCount} 张合照` : '免登录找照',
      title: '大会精彩瞬间图库',
      desc: '免登录浏览全体大会合照，上传自拍或点选代表头像即可快速找照、放大并保存原图。',
      cta: '进入大会图库',
      accentBg: 'var(--brand-primary-soft)',
      accentColor: 'var(--brand-primary-on-soft)',
    },
  ];

  return (
    <Reveal>
      <section aria-label="大会公开专区导览" className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        {destinations.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              type="button"
              data-tour={item.tour}
              onClick={() => onNavigate(item.path)}
              className="tc-card group flex cursor-pointer flex-col justify-between gap-4 p-5 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full"
                    style={{ backgroundColor: item.accentBg, color: item.accentColor }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span
                    className="rounded-full px-3 py-1 text-xs font-extrabold"
                    style={{ backgroundColor: item.accentBg, color: item.accentColor }}
                  >
                    {item.badge}
                  </span>
                </div>
                <h2 className="text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  <EditableText cmsKey={`${item.cmsPrefix}_title`} label={`${item.title} · 卡片标题`} defaultText={item.title} />
                </h2>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  <EditableText cmsKey={`${item.cmsPrefix}_desc`} label={`${item.title} · 卡片简介`} defaultText={item.desc} multiline />
                </p>
              </div>
              <div
                className="inline-flex items-center gap-1.5 text-sm font-extrabold"
                style={{ color: item.accentColor }}
              >
                <span>{item.cta}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          );
        })}
      </section>
    </Reveal>
  );
}
