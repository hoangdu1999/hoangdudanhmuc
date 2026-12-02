import React, { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { Lock, ShieldCheck, X } from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from '../firebase/client';
import { checkIsFirestoreAdmin } from '../firebase/firestoreService';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setError('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const isAdmin = await checkIsFirestoreAdmin(result.user);
      if (!isAdmin) {
        const signedEmail = result.user.email || 'tài khoản này';
        await signOut(auth);
        setError(
          `Tài khoản ${signedEmail} chưa được cấp quyền Quản trị viên. Vui lòng đăng nhập bằng tài khoản quản trị (${ADMIN_EMAIL}).`
        );
        return;
      }
      await onSuccess();
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setError('Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.');
      } else if (code === 'auth/popup-blocked') {
        setError('Trình duyệt đang chặn cửa sổ bật lên (popup). Vui lòng cho phép popup rồi thử lại.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể đăng nhập bằng Google vào lúc này.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="apple-sheet-backdrop fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
    >
      <div className="apple-sheet-panel pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[26px] sm:rounded-[26px]">
        <div className="mx-auto mt-2.5 h-1.5 w-9 rounded-full bg-white/20 sm:hidden" />
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/18 text-[#0A84FF]">
              <Lock className="h-4 w-4" />
            </span>
            <h2 id="admin-login-title" className="font-display text-base font-bold text-white">
              Đăng nhập Quản trị viên
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ đăng nhập"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.1] text-[#A1A1A6] transition-colors hover:bg-white/[0.18] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          <div className="apple-well rounded-2xl p-4 text-xs leading-relaxed text-[#A1A1A6]">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-[#0A84FF]">
              <ShieldCheck className="h-4 w-4" />
              Xác thực quản trị qua Google &amp; Firebase Firestore
            </div>
            Mọi thao tác thêm, sửa, đóng vị thế, quản trị khách hàng và cấu hình cảnh báo sẽ được lưu trữ trực tiếp trên Firebase Firestore.
          </div>

          {error && (
            <div className="rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/14 px-4 py-3 text-xs font-semibold text-[#FF453A]">
              {error}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleSignIn}
              className="apple-btn-primary flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M21.35 11.1H12v3.2h5.35c-.25 1.4-1.6 4.1-5.35 4.1-3.2 0-5.85-2.65-5.85-5.9S8.8 6.6 12 6.6c1.85 0 3.1.8 3.8 1.45l2.6-2.5C16.75 4 14.6 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.65-3.65 8.65-8.8 0-.6-.05-1.05-.3-1.1z"
                />
              </svg>
              {submitting ? 'Đang xác thực với Google...' : 'Đăng nhập bằng Google'}
            </button>
            <p className="text-center text-xs text-[#8E8E93]">
              Tài khoản quản trị được cấp phép:{' '}
              <span className="font-semibold text-white">{ADMIN_EMAIL}</span>
            </p>
          </div>

          <div className="flex justify-end border-t border-white/[0.08] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="apple-btn-secondary min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
