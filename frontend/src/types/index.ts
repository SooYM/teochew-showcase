export type Lang = 'zh' | 'en';
export type ThemeMode = 'light' | 'dark';
export type TextScale = 'normal' | 'large' | 'xl';
export type ActiveTab = 'booths' | 'events' | 'gallery' | 'admin';

export interface AdminUser {
  id: number;
  email: string;
  display_name: string;
  role: 'superadmin' | 'admin';
}

export interface BoothCategory {
  id: number;
  code: string;
  name_zh: string;
  name_en: string;
  sort_order: number;
}

export interface BoothZone {
  id: number;
  code: string;
  name_zh: string;
  name_en: string;
  floor_label: string;
  sort_order: number;
}

export interface Booth {
  id: number;
  booth_code: string;
  category_id: number;
  zone_id: number;
  category_code: string;
  category_name_zh: string;
  category_name_en: string;
  zone_code: string;
  zone_name_zh: string;
  zone_name_en: string;
  floor_label: string;
  name_zh: string;
  name_en: string;
  description_zh: string;
  description_en: string;
  highlights_zh: string;
  highlights_en: string;
  exhibitor_org: string;
  contact_info: string;
  video_url: string | null;
  is_featured: number;
  sort_order: number;
}

export interface EventDay {
  id: number;
  day_code: string;
  event_date: string;
  label_zh: string;
  label_en: string;
  sort_order: number;
}

export interface EventVenue {
  id: number;
  venue_code: string;
  name_zh: string;
  name_en: string;
  level_label: string;
  address_zh: string;
  address_en: string;
}

export interface EventItem {
  id: number;
  event_code: string;
  day_id: number;
  venue_id: number;
  day_code: string;
  event_date: string;
  day_label_zh: string;
  day_label_en: string;
  venue_code: string;
  venue_name_zh: string;
  venue_name_en: string;
  level_label: string;
  address_zh: string;
  address_en: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  start_time: string;
  end_time: string;
  category_tag: string;
  is_featured: number;
  sort_order: number;
}

export interface EventMetaMap {
  [key: string]: { zh: string; en: string };
}

export interface FaceCluster {
  id: number;
  cluster_code: string;
  label: string | null;
  face_count: number;
  sample_photo_id: number | null;
  sample_box_x: number | null;
  sample_box_y: number | null;
  sample_box_w: number | null;
  sample_box_h: number | null;
}

export interface PhotoFace {
  id: number;
  cluster_id: number | null;
  cluster_code: string | null;
  cluster_label: string | null;
  box_x: number;
  box_y: number;
  box_w: number;
  box_h: number;
  confidence: number;
  similarity: number | null;
  matched: boolean;
}

export interface GalleryPhoto {
  id: number;
  title: string;
  caption: string | null;
  uploader_name: string;
  event_id: number | null;
  booth_id: number | null;
  event_title_zh: string | null;
  event_title_en: string | null;
  booth_code: string | null;
  booth_name_zh: string | null;
  booth_name_en: string | null;
  image_url: string;
  image_width: number;
  image_height: number;
  face_count: number;
  created_at: string;
  faces: PhotoFace[];
  match_similarity: number | null;
  is_face_match: boolean;
  matched_face_id: number | null;
}
