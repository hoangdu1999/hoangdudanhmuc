import React, { useEffect, useState } from 'react';
import { Bell, Mail, Send } from 'lucide-react';
import { AlertLog, NotificationConfig, Recommendation } from '../domain/types';

interface NotificationsViewProps {
  alerts: AlertLog[];
  config: NotificationConfig;
  recommendations: Recommendation[];
  onSaveConfig: (config: NotificationConfig) => Promise<void>;
  onSendTest: (recommendationId?: string) => Promise<void>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  alerts,
  config,
  recommendations,
  onSaveConfig,
  onSendTest,
}) => {
  const [form, setForm] = useState<NotificationConfig>(config);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testRecId, setTestRecId] = useState<string>(
    recommendations[0]?.id ?? ''
  );
  const [feedback, setFeedback] = useState<string>('');

  useEffect(() => {
    setForm(config);
  }, [config]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    try {
      await onSaveConfig(form);
      setFeedback('Đã lưu cấu hình cảnh báo Email & Telegram.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback('');
    try {
      await onSendTest(testRecId || undefined);
      setFeedback('Đã kích hoạt gửi cảnh báo kiểm tra. Kiểm tra nhật ký bên dưới.');
    } finally {
      setTesting(false);
    }
  };

  const inputCls =
    'apple-input min-h-[42px] w-full rounded-[12px] px-3.5 py-2 text-sm';

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-12">
        {/* Apple Settings Style Configuration Panel */}
        <form
          onSubmit={handleSave}
          className="apple-card space-y-5 rounded-[22px] p-5 sm:p-6 xl:col-span-5"
        >
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-white">
              Cấu hình gửi cảnh báo tự động
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1A6]">
              Gửi thông báo ngay lập tức qua Email và Telegram khi giá chạm Mục tiêu hoặc Cắt lỗ.
            </p>
          </div>

          {feedback && (
            <div className="rounded-2xl border border-[#30D158]/30 bg-[#30D158]/14 px-4 py-3 text-xs font-semibold text-[#30D158]">
              {feedback}
            </div>
          )}

          {/* Trigger Rules (iOS Grouped Inset List) */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#A1A1A6]">
              Quy tắc kích hoạt tự động
            </div>
            <div className="apple-well divide-y divide-white/[0.08] overflow-hidden rounded-2xl">
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#F5F5F7]">
                <span>
                  Khi cổ phiếu <strong className="text-[#30D158]">Đạt mục tiêu</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnTargetHit}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnTargetHit: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#30D158]"
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#F5F5F7]">
                <span>
                  Khi cổ phiếu <strong className="text-[#FF453A]">Chạm mức cắt lỗ</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnStopLoss}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnStopLoss: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#30D158]"
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#F5F5F7]">
                <span>
                  Khi giá điều chỉnh <strong className="text-[#0A84FF]">Vào vùng mua tối ưu</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnBuyZone}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnBuyZone: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#30D158]"
                />
              </label>
            </div>
          </div>

          {/* Telegram Config */}
          <div className="space-y-3 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold text-white">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0A84FF]/18 text-[#0A84FF]">
                  <Send className="h-3.5 w-3.5" />
                </span>
                Kênh Telegram Bot
              </span>
              <label className="apple-well flex min-h-[32px] cursor-pointer items-center gap-2 rounded-full px-3 text-xs font-semibold text-[#F5F5F7]">
                <input
                  type="checkbox"
                  checked={form.telegramEnabled}
                  onChange={(e) =>
                    setForm({ ...form, telegramEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#30D158]"
                />
                Kích hoạt
              </label>
            </div>
            <div>
              <label htmlFor="tg-token" className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                Bot Token (từ @BotFather)
              </label>
              <input
                id="tg-token"
                type="password"
                value={form.telegramBotToken}
                onChange={(e) =>
                  setForm({ ...form, telegramBotToken: e.target.value })
                }
                placeholder="123456789:ABCdefGHIjklMNO..."
                className={`${inputCls} font-mono-num`}
              />
            </div>
            <div>
              <label htmlFor="tg-chat" className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                Chat ID / Channel ID
              </label>
              <input
                id="tg-chat"
                type="text"
                value={form.telegramChatId}
                onChange={(e) =>
                  setForm({ ...form, telegramChatId: e.target.value })
                }
                placeholder="-1001234567890"
                className={`${inputCls} font-mono-num`}
              />
            </div>
          </div>

          {/* Email SMTP Config */}
          <div className="space-y-3 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold text-white">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#30D158]/18 text-[#30D158]">
                  <Mail className="h-3.5 w-3.5" />
                </span>
                Kênh thư điện tử (Email SMTP)
              </span>
              <label className="apple-well flex min-h-[32px] cursor-pointer items-center gap-2 rounded-full px-3 text-xs font-semibold text-[#F5F5F7]">
                <input
                  type="checkbox"
                  checked={form.emailEnabled}
                  onChange={(e) =>
                    setForm({ ...form, emailEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#30D158]"
                />
                Kích hoạt
              </label>
            </div>
            <div>
              <label htmlFor="email-recipients" className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                Địa chỉ email người nhận (cách nhau bởi dấu phẩy)
              </label>
              <input
                id="email-recipients"
                type="text"
                value={form.emailRecipients}
                onChange={(e) =>
                  setForm({ ...form, emailRecipients: e.target.value })
                }
                placeholder="nhadautu@hoangdu.vn, khachhang@gmail.com"
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label htmlFor="smtp-host" className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                  Máy chủ SMTP
                </label>
                <input
                  id="smtp-host"
                  type="text"
                  value={form.smtpHost}
                  onChange={(e) => setForm({ ...form, smtpHost: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="smtp-port" className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                  Cổng
                </label>
                <input
                  id="smtp-port"
                  type="number"
                  value={form.smtpPort}
                  onChange={(e) =>
                    setForm({ ...form, smtpPort: Number(e.target.value) || 587 })
                  }
                  className={`${inputCls} font-mono-num`}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="smtp-user" className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                  Tài khoản gửi thư
                </label>
                <input
                  id="smtp-user"
                  type="text"
                  value={form.smtpUser}
                  onChange={(e) => setForm({ ...form, smtpUser: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="smtp-pass" className="mb-1.5 block text-xs font-semibold text-[#A1A1A6]">
                  Mật khẩu ứng dụng
                </label>
                <input
                  id="smtp-pass"
                  type="password"
                  value={form.smtpPass}
                  onChange={(e) => setForm({ ...form, smtpPass: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="apple-btn-primary min-h-[42px] w-full rounded-full px-6 py-2 text-xs font-semibold disabled:opacity-50 sm:w-auto"
            >
              {saving ? 'Đang lưu...' : 'Lưu cấu hình cảnh báo'}
            </button>
          </div>
        </form>

        {/* Alert History & Live Test */}
        <div className="apple-card space-y-4 rounded-[22px] p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="font-display flex items-center gap-2.5 text-lg font-bold tracking-tight text-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/18 text-[#0A84FF]">
                  <Bell className="h-4 w-4" />
                </span>
                Nhật ký cảnh báo tự động
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#A1A1A6]">
                Ghi nhận tức thời mọi sự kiện chạm Mục tiêu, Cắt lỗ và kết quả gửi qua Email / Telegram
              </p>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <select
                value={testRecId}
                onChange={(e) => setTestRecId(e.target.value)}
                aria-label="Chọn mã cổ phiếu để gửi cảnh báo thử"
                className="apple-input min-h-[38px] flex-1 rounded-full px-3.5 py-1.5 text-xs font-semibold sm:flex-initial"
              >
                {recommendations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.ticker}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={testing}
                onClick={handleTest}
                className="apple-btn-tinted inline-flex min-h-[38px] items-center rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
              >
                {testing ? 'Đang gửi...' : 'Gửi thử'}
              </button>
            </div>
          </div>

          {alerts.length === 0 ? (
            <div className="apple-well rounded-2xl p-8 text-center text-sm text-[#A1A1A6]">
              Chưa có cảnh báo nào được kích hoạt. Khi giá cổ phiếu chạm Mục tiêu hoặc Cắt lỗ, cảnh báo sẽ xuất hiện ngay tại đây.
            </div>
          ) : (
            <div className="apple-well divide-y divide-white/[0.08] overflow-hidden rounded-2xl">
              {alerts.map((alert) => (
                <div key={alert.id} className="px-4 py-4 hover:bg-white/[0.03]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {alert.ticker}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          alert.triggerType === 'TARGET_HIT'
                            ? 'bg-[#30D158]/16 text-[#30D158]'
                            : alert.triggerType === 'STOP_LOSS'
                              ? 'bg-[#FF453A]/16 text-[#FF453A]'
                              : 'bg-[#0A84FF]/16 text-[#0A84FF]'
                        }`}
                      >
                        {alert.triggerType === 'TARGET_HIT'
                          ? 'Chốt lời'
                          : alert.triggerType === 'STOP_LOSS'
                            ? 'Cắt lỗ'
                            : alert.triggerType === 'BUY_ZONE'
                              ? 'Vào vùng mua'
                              : 'Kiểm tra hệ thống'}
                      </span>
                      <span className="font-mono-num text-xs text-[#A1A1A6]">
                        Giá {alert.triggerPrice.toFixed(2)} (Mốc{' '}
                        {alert.thresholdPrice.toFixed(2)})
                      </span>
                    </div>
                    <span className="font-mono-num text-[11px] font-medium text-[#8E8E93]">
                      {new Date(alert.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </div>

                  <p className="mt-1.5 text-sm leading-relaxed text-[#F5F5F7]">{alert.message}</p>

                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#A1A1A6]">
                    {alert.deliveries.map((d) => {
                      const channelLabel =
                        d.channel === 'IN_APP'
                          ? 'Hệ thống'
                          : d.channel === 'TELEGRAM'
                            ? 'Telegram'
                            : 'Email';
                      return (
                        <div key={d.channel} className="flex items-center gap-1.5">
                          <span className="font-semibold text-white">
                            {channelLabel}:
                          </span>
                          <span
                            className={
                              d.status === 'SENT'
                                ? 'font-semibold text-[#30D158]'
                                : d.status === 'FAILED'
                                  ? 'font-semibold text-[#FF453A]'
                                  : 'text-[#8E8E93]'
                            }
                          >
                            {d.status === 'SENT'
                              ? 'Đã gửi'
                              : d.status === 'FAILED'
                                ? 'Thất bại'
                                : 'Chưa bật kênh'}
                          </span>
                          <span className="text-[#8E8E93]">({d.detail})</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
