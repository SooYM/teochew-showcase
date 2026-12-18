import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiGet, apiPostJson } from '../services/api';

export interface MemberUser {
  id: number;
  member_code: string;
  email: string;
  display_name: string;
  name_en: string;
  phone: string;
  affiliate_name: string;
  rep_status?: 'none' | 'pending' | 'approved' | 'rejected';
  rep_affiliate_name?: string;
  rep_notes?: string;
  rep_requested_at?: string | null;
  qr_token: string;
  role: 'member';
  onboarding_completed: boolean;
  last_login_at: string | null;
}

export interface AttendanceLog {
  id: number;
  member_id: number;
  member_code: string;
  display_name: string;
  affiliate_name: string;
  session_name: string;
  method: string;
  similarity_score: string | number | null;
  checked_in_at: string;
}

export interface MatchedDelegation {
  delegate_id: number;
  registration_id: number;
  reference_no: string;
  edit_token?: string;
  is_batch_owner?: boolean;
  can_edit_self?: boolean;
  affiliate_name: string;
  name_zh: string;
  name_en: string;
  convention_position: string;
  accommodation_type: string;
  hotel_package: string;
  checkin_date: string | null;
  checkout_date: string | null;
  nights: number;
  registration_status: string;
  face_enrolled: boolean;
  match_reason: 'email+phone' | 'phone' | 'email';
}

interface MemberContextValue {
  member: MemberUser | null;
  faceEnrolled: boolean;
  attendanceLogs: AttendanceLog[];
  matchedDelegations: MatchedDelegation[];
  loading: boolean;
  login: (email: string, password: string) => Promise<MemberUser>;
  register: (payload: {
    email: string;
    display_name: string;
    name_en: string;
    phone: string;
    affiliate_name?: string;
    apply_as_rep?: boolean;
    rep_notes?: string;
    password: string;
  }) => Promise<MemberUser>;
  completeSocietyOnboarding: (affiliateName: string, phone: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const MemberContext = createContext<MemberContextValue | null>(null);

export function MemberProvider({ children }: { children: React.ReactNode }) {
  const [member, setMember] = useState<MemberUser | null>(null);
  const [faceEnrolled, setFaceEnrolled] = useState(false);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [matchedDelegations, setMatchedDelegations] = useState<MatchedDelegation[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const res = await apiGet<{
        authenticated: boolean;
        member: MemberUser | null;
        face_enrolled?: boolean;
        attendance_logs?: AttendanceLog[];
        matched_delegations?: MatchedDelegation[];
      }>('/api/member/me');
      setMember(res.authenticated ? res.member : null);
      setFaceEnrolled(Boolean(res.face_enrolled));
      setAttendanceLogs(res.attendance_logs || []);
      setMatchedDelegations(res.matched_delegations || []);
    } catch {
      setMember(null);
      setFaceEnrolled(false);
      setAttendanceLogs([]);
      setMatchedDelegations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiPostJson<{
      member: MemberUser;
      face_enrolled?: boolean;
      attendance_logs?: AttendanceLog[];
    }>('/api/member/login', { email, password });
    setMember(res.member);
    setFaceEnrolled(Boolean(res.face_enrolled));
    setAttendanceLogs(res.attendance_logs || []);
    void refresh();
    return res.member;
  };

  const register = async (payload: {
    email: string;
    display_name: string;
    name_en: string;
    phone: string;
    affiliate_name?: string;
    apply_as_rep?: boolean;
    rep_notes?: string;
    password: string;
  }) => {
    const res = await apiPostJson<{ member: MemberUser }>('/api/member/register', payload);
    setMember(res.member);
    setFaceEnrolled(false);
    setAttendanceLogs([]);
    setMatchedDelegations([]);
    return res.member;
  };

  const completeSocietyOnboarding = async (affiliateName: string, phone: string) => {
    const res = await apiPostJson<{
      member: MemberUser;
      matched_delegations?: MatchedDelegation[];
    }>('/api/member/profile', { affiliate_name: affiliateName, phone });
    setMember(res.member);
    setMatchedDelegations(res.matched_delegations || []);
    await refresh();
  };

  const logout = async () => {
    await apiPostJson('/api/member/logout', {});
    setMember(null);
    setFaceEnrolled(false);
    setAttendanceLogs([]);
    setMatchedDelegations([]);
  };

  return (
    <MemberContext.Provider
      value={{
        member,
        faceEnrolled,
        attendanceLogs,
        matchedDelegations,
        loading,
        login,
        register,
        completeSocietyOnboarding,
        logout,
        refresh,
      }}
    >
      {children}
    </MemberContext.Provider>
  );
}

export function useMember(): MemberContextValue {
  const ctx = useContext(MemberContext);
  if (!ctx) throw new Error('useMember must be used inside MemberProvider');
  return ctx;
}
