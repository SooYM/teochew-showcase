import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Edit3, X } from 'lucide-react';
import { apiPostJson } from '../services/api';
import { useAuth } from './AuthContext';

interface EditModeContextValue {
  canEdit: boolean;
  editMode: boolean;
  setEditMode: (v: boolean) => void;
  toggleEditMode: () => void;
  siteCopy: Record<string, string>;
  getCopy: (key: string, fallback: string) => string;
  saveCopy: (key: string, value: string) => Promise<void>;
}

const EditModeContext = createContext<EditModeContextValue>({
  canEdit: false,
  editMode: false,
  setEditMode: () => {},
  toggleEditMode: () => {},
  siteCopy: {},
  getCopy: (_k, fallback) => fallback,
  saveCopy: async () => {},
});

interface EditModeProviderProps {
  initialSettings?: Record<string, string>;
  onSettingsUpdated?: (nextSettings: Record<string, string>) => void;
  children: React.ReactNode;
}

export function EditModeProvider({
  initialSettings,
  onSettingsUpdated,
  children,
}: EditModeProviderProps) {
  const { user: staff } = useAuth();
  const canEdit = staff !== null && ['superadmin', 'admin'].includes(staff.role);

  const [editMode, setEditModeState] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('teochew_admin_edit_mode') === '1';
    } catch {
      return false;
    }
  });
  const [siteCopy, setSiteCopy] = useState<Record<string, string>>(initialSettings || {});

  useEffect(() => {
    if (initialSettings) {
      setSiteCopy(initialSettings);
    }
  }, [initialSettings]);

  useEffect(() => {
    if (!canEdit && editMode) {
      setEditModeState(false);
    }
  }, [canEdit, editMode]);

  const setEditMode = useCallback((v: boolean) => {
    setEditModeState(v);
    try {
      sessionStorage.setItem('teochew_admin_edit_mode', v ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  const toggleEditMode = useCallback(() => {
    setEditMode(!editMode);
  }, [editMode, setEditMode]);

  const getCopy = useCallback(
    (key: string, fallback: string) => {
      const val = siteCopy[key];
      return typeof val === 'string' && val.trim() !== '' ? val : fallback;
    },
    [siteCopy]
  );

  const saveCopy = useCallback(
    async (key: string, value: string) => {
      const res = await apiPostJson<{ settings: Record<string, string> }>('/api/admin/site-copy', {
        key,
        value,
      });
      if (res.settings) {
        setSiteCopy(res.settings);
        onSettingsUpdated?.(res.settings);
      } else {
        setSiteCopy((prev) => ({ ...prev, [key]: value }));
      }
    },
    [onSettingsUpdated]
  );

  const activeEditMode = canEdit && editMode;

  return (
    <EditModeContext.Provider
      value={{
        canEdit,
        editMode: activeEditMode,
        setEditMode,
        toggleEditMode,
        siteCopy,
        getCopy,
        saveCopy,
      }}
    >
      {children}
      {canEdit &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="no-print fixed bottom-5 left-5 z-[90] flex items-center gap-2">
            <button
              type="button"
              onClick={toggleEditMode}
              className={`tc-btn tc-btn-sm shadow-lg ${activeEditMode ? 'tc-btn-primary' : 'tc-btn-secondary'}`}
              style={{
                border: activeEditMode ? '2px solid #C5A15A' : '1.5px solid var(--accent-gold, #C5A15A)',
              }}
              title={activeEditMode ? '退出页面文案编辑模式' : '开启页面文案编辑模式（点击任意虚线文字修改）'}
            >
              {activeEditMode ? <Check className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
              <span>{activeEditMode ? '编辑模式已开启（点击虚线文字修改）' : '页面编辑模式'}</span>
              {activeEditMode && <X className="ml-0.5 h-3.5 w-3.5 opacity-80" />}
            </button>
          </div>,
          document.body
        )}
    </EditModeContext.Provider>
  );
}

export function useEditMode(): EditModeContextValue {
  return useContext(EditModeContext);
}
