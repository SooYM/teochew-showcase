import React from 'react';
import { EventGallerySection } from '../components/EventGallerySection';

interface PublicGalleryPageProps {
  onNavigate: (path: string) => void;
  onOpenGuide?: () => void;
}

export function PublicGalleryPage({ onNavigate, onOpenGuide }: PublicGalleryPageProps) {
  return (
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-4 sm:px-6">
      <EventGallerySection onNavigate={onNavigate} onOpenGuide={onOpenGuide} />
    </main>
  );
}
