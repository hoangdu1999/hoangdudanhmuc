import React, { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { Lock, ShieldCheck, X } from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from '../firebase/client';
import { checkIsFirestoreAdmin } from '../firebase/firestoreService';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
    >
      <div className="pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white shadow-[0_24px_60px_rgba(0,0,0,0.22)] ring-1 ring-black/[0.06] sm:rounded-[28px]">
        <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#007AFF]/12 text-[#007AFF]">
              <Lock className="h-4 w-4" />
            </span>
            <h2 id="admin-login-title" className="font-display text-base font-bold text-[#1D1D1F]">
              Đăng nhập Quản trị viên
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ đăng nhập"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] text-[#6E6E73] transition-colors hover:bg-black/[0.1] hover:text-[#1D1D1F]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 sm:p-6">
          <div className="rounded-2xl bg-[#F5F5F7] p-4 text-xs leading-relaxed text-[#6E6E73]">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-[#007AFF]">
              <ShieldCheck className="h-4 w-4" />
              Xác thực quản trị qua Google &amp; Firebase Firestore
            </div>
            Mọi thao tác thêm, sửa, đóng vị thế, xóa và cấu hình cảnh báo sẽ được lưu trữ vĩnh viễn trên cơ sở dữ liệu đám mây Firebase Firestore.
          </div>

          {error && (
            <div className="rounded-2xl bg-[#FF3B30]/10 px-4 py-3 text-xs font-semibold text-[#D70015]">
              {error}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleSignIn}
              className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-full bg-[#007AFF] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M21.35 11.1H12v3.2h5.35c-.25 1.4-1.6 4.1-5.35 4.1-3.2 0-5.85-2.65-5.85-5.9S8.8 6.6 12 6.6c1.85 0 3.1.8 3.8 1.45l2.6-2.5C16.75 4 14.6 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.65-3.65 8.65-8.8 0-.6-.05-1.05-.3-1.1z"
                />
              </svg>
              {submitting ? 'Đang xác thực với Google...' : 'Đăng nhập bằng Google'}
            </button>
            <p className="text-center text-xs text-[#86868B]">
              Tài khoản quản trị được cấp phép:{' '}
              <span className="font-semibold text-[#1D1D1F]">{ADMIN_EMAIL}</span>
            </p>
          </div>

          <div className="flex justify-end border-t border-black/[0.06] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-full bg-black/[0.06] px-5 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.1]"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
