export interface Affiliate {
  id: number;
  code: string;
  name_zh: string;
  name_en?: string | null;
  region?: string | null;
  default_email?: string | null;
  invite_token: string;
  is_active?: number;
  sort_order?: number;
}

export interface HotelPackage {
  code: 'A1' | 'A2' | 'B1' | 'B2';
  label: string;
  rate_rm: number;
}

export interface ActivityOption {
  id: string;
  seq: number;
  label: string;
  exclusive_group?: string;
  image_url?: string | null;
}

export interface MealOption {
  id: string;
  label: string;
  options: string[];
}

export interface SubEventInfo {
  code: 'banquet_a' | 'banquet_b' | 'forum_ai';
  title: string;
  date: string;
  time: string;
  venue: string;
}

export interface BootstrapData {
  csrf_token: string;
  settings: Record<string, string>;
  affiliates: Affiliate[];
  catalog: {
    convention_positions: string[];
    accommodation_types: string[];
    hotel_packages: HotelPackage[];
    checkin_dates: Record<string, string>;
    checkout_dates: Record<string, string>;
    activities: ActivityOption[];
    meals: MealOption[];
    sub_events: Record<'banquet_a' | 'banquet_b' | 'forum_ai', SubEventInfo>;
    observer_fee_rm: number;
  };
}

export interface DelegateInput {
  id?: number;
  name_zh: string;
  name_en: string;
  gender: 'Male' | 'Female';
  id_type: 'ic' | 'passport';
  ic_number: string;
  phone: string;
  email?: string;
  affiliate_position: string;
  convention_position: string;
  accommodation_type: string;
  hotel_package: string;
  roommate_name?: string;
  checkin_date: string;
  checkout_date: string;
  nights: number;
  arrival_flight: string;
  arrival_date: string;
  arrival_time: string;
  departure_flight: string;
  departure_date: string;
  departure_time: string;
  activities: Record<string, '参与' | '不参与'>;
  meals: Record<string, string>;
  face_descriptor?: number[] | null;
  face_enrolled?: boolean;
}

export interface RegistrationReceipt {
  id: number;
  registration_id: number;
  original_name: string;
  stored_name: string;
  mime_type: string;
  file_size: number;
  ocr_amount_rm: string | number | null;
  ocr_raw_text?: string | null;
  created_at: string;
}

export interface ConventionRegistration {
  id: number;
  reference_no: string;
  edit_token: string;
  affiliate_id: number | null;
  affiliate_name: string;
  contact_name_zh: string;
  contact_name_en: string;
  contact_phone: string;
  contact_email: string;
  count_central_committee: number;
  count_youth_committee: number;
  count_women_committee: number;
  count_observers: number;
  count_total_delegates: number;
  registration_fee_rm: string | number;
  hotel_a1_nights: number;
  hotel_a2_nights: number;
  hotel_b1_nights: number;
  hotel_b2_nights: number;
  hotel_fee_rm: string | number;
  grand_total_rm: string | number;
  receipt_original_name: string | null;
  receipt_stored_name: string | null;
  receipts?: RegistrationReceipt[];
  receipt_ocr_total_rm?: number;
  pending_payment_rm?: number;
  overpaid_rm?: number;
  remarks: string | null;
  status: 'submitted' | 'verified' | 'pending_payment' | 'cancelled';
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
  delegates?: DelegateInput[];
}

export interface EventRsvpRecord {
  id: number;
  reference_no: string;
  event_code: 'banquet_a' | 'banquet_b' | 'forum_ai';
  name_zh: string;
  name_en: string;
  organization: string;
  title: string;
  phone: string;
  attending: number;
  attendee_count: number;
  status: string;
  created_at: string;
}

export interface AdminUser {
  id: number;
  email: string;
  display_name: string;
  role: 'superadmin' | 'admin' | 'attendance_officer' | 'viewer';
  onboarding_completed: boolean;
  last_login_at: string | null;
}
