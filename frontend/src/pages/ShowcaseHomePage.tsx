import React from 'react';
import { ConventionBanner } from '../components/ConventionBanner';
import { PublicShowcaseSections } from '../components/PublicShowcaseSections';
import type { BootstrapData } from '../types';

interface ShowcaseHomePageProps {
  bootstrap: BootstrapData;
  onNavigate: (path: string) => void;
}

export function ShowcaseHomePage({ bootstrap, onNavigate }: ShowcaseHomePageProps) {
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-4 sm:px-6">
      <ConventionBanner
        settings={bootstrap.settings}
        modeTitle="2027年马潮联全国代表大会 · 展演、日程与智能图库"
        modeSubtitle="虚拟展位展示 · 活动介绍与完整日程 · 精彩图库与智能人脸排序"
      />
      <PublicShowcaseSections bootstrap={bootstrap} onNavigate={onNavigate} />
    </main>
  );
}
