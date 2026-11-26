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

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-12">
        {/* Configuration Panel */}
        <form
          onSubmit={handleSave}
          className="apple-widget space-y-5 rounded-[24px] p-5 sm:p-6 xl:col-span-5"
        >
          <div>
            <h2 className="font-display text-[19px] font-bold tracking-tight text-[#1D1D1F]">
              Cấu hình gửi cảnh báo tự động
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#86868B]">
              Gửi thông báo ngay lập tức qua Email và Telegram khi giá chạm Mục tiêu hoặc Cắt lỗ.
            </p>
          </div>

          {feedback && (
            <div className="rounded-2xl bg-[#007AFF]/10 px-4 py-3 text-xs font-semibold text-[#007AFF]">
              {feedback}
            </div>
          )}

          {/* Trigger Rules (iOS Grouped List) */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold tracking-wider text-[#86868B] uppercase">
              Quy tắc kích hoạt tự động
            </div>
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7]">
              <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#1D1D1F]">
                <span>
                  Khi cổ phiếu <strong className="text-[#1E8E3E]">Đạt mục tiêu</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnTargetHit}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnTargetHit: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#007AFF]"
                />
              </label>
              <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#1D1D1F]">
                <span>
                  Khi cổ phiếu <strong className="text-[#D70015]">Chạm mức cắt lỗ</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnStopLoss}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnStopLoss: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#007AFF]"
                />
              </label>
              <label className="flex min-h-[46px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#1D1D1F]">
                <span>
                  Khi giá điều chỉnh <strong className="text-[#007AFF]">Vào vùng mua tối ưu</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnBuyZone}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnBuyZone: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#007AFF]"
                />
              </label>
            </div>
          </div>

          {/* Telegram Config */}
          <div className="space-y-3 border-t border-black/[0.06] pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold text-[#1D1D1F]">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#007AFF]/12 text-[#007AFF]">
                  <Send className="h-3.5 w-3.5" />
                </span>
                Kênh Telegram Bot
              </span>
              <label className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-full bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F]">
                <input
                  type="checkbox"
                  checked={form.telegramEnabled}
                  onChange={(e) =>
                    setForm({ ...form, telegramEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#007AFF]"
                />
                Kích hoạt
              </label>
            </div>
            <div>
              <label htmlFor="tg-token" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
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
                className="font-mono-num min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] placeholder:text-[#86868B] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
              />
            </div>
            <div>
              <label htmlFor="tg-chat" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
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
                className="font-mono-num min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] placeholder:text-[#86868B] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          {/* Email SMTP Config */}
          <div className="space-y-3 border-t border-black/[0.06] pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold text-[#1D1D1F]">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#34C759]/14 text-[#1E8E3E]">
                  <Mail className="h-3.5 w-3.5" />
                </span>
                Kênh thư điện tử (Email)
              </span>
              <label className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-full bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F]">
                <input
                  type="checkbox"
                  checked={form.emailEnabled}
                  onChange={(e) =>
                    setForm({ ...form, emailEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#007AFF]"
                />
                Kích hoạt
              </label>
            </div>
            <div>
              <label htmlFor="email-recipients" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                Địa chỉ thư điện tử người nhận (cách nhau bởi dấu phẩy)
              </label>
              <input
                id="email-recipients"
                type="text"
                value={form.emailRecipients}
                onChange={(e) =>
                  setForm({ ...form, emailRecipients: e.target.value })
                }
                placeholder="nhadautu@hoangdu.vn, khachhang@gmail.com"
                className="min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] placeholder:text-[#86868B] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label htmlFor="smtp-host" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  Máy chủ gửi thư
                </label>
                <input
                  id="smtp-host"
                  type="text"
                  value={form.smtpHost}
                  onChange={(e) => setForm({ ...form, smtpHost: e.target.value })}
                  className="min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="smtp-port" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  Cổng kết nối
                </label>
                <input
                  id="smtp-port"
                  type="number"
                  value={form.smtpPort}
                  onChange={(e) =>
                    setForm({ ...form, smtpPort: Number(e.target.value) || 587 })
                  }
                  className="font-mono-num min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="smtp-user" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  Tài khoản gửi thư
                </label>
                <input
                  id="smtp-user"
                  type="text"
                  value={form.smtpUser}
                  onChange={(e) => setForm({ ...form, smtpUser: e.target.value })}
                  className="min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="smtp-pass" className="mb-1.5 block text-xs font-semibold text-[#6E6E73]">
                  Mật khẩu ứng dụng
                </label>
                <input
                  id="smtp-pass"
                  type="password"
                  value={form.smtpPass}
                  onChange={(e) => setForm({ ...form, smtpPass: e.target.value })}
                  className="min-h-[44px] w-full rounded-2xl border-0 bg-[#F5F5F7] px-3.5 py-2.5 text-base text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] w-full rounded-full bg-[#007AFF] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0066D6] disabled:opacity-50 sm:w-auto sm:text-xs"
            >
              {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
            </button>
          </div>
        </form>

        {/* Alert History & Live Test */}
        <div className="apple-widget space-y-4 rounded-[24px] p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display flex items-center gap-2 text-[19px] font-bold tracking-tight text-[#1D1D1F]">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF3B30]/12 text-[#FF3B30]">
                  <Bell className="h-4 w-4" />
                </span>
                Nhật ký cảnh báo tự động
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#86868B]">
                Ghi nhận tức thời mọi sự kiện chạm Mục tiêu, Cắt lỗ và kết quả gửi qua Email / Telegram
              </p>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <select
                value={testRecId}
                onChange={(e) => setTestRecId(e.target.value)}
                aria-label="Chọn mã cổ phiếu để gửi cảnh báo thử"
                className="min-h-[40px] flex-1 rounded-full border-0 bg-[#F5F5F7] px-4 py-1.5 text-sm font-semibold text-[#1D1D1F] focus:bg-white focus:ring-2 focus:ring-[#007AFF]/30 focus:outline-none sm:flex-initial sm:text-xs"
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
                className="min-h-[40px] rounded-full bg-[#007AFF]/12 px-4 py-2 text-xs font-semibold text-[#007AFF] whitespace-nowrap transition-colors hover:bg-[#007AFF]/20 disabled:opacity-50"
              >
                {testing ? 'Đang gửi...' : 'Gửi thử cảnh báo'}
              </button>
            </div>
          </div>

          {alerts.length === 0 ? (
            <div className="rounded-2xl bg-[#F5F5F7] p-8 text-center text-sm text-[#86868B]">
              Chưa có cảnh báo nào được kích hoạt. Khi giá cổ phiếu chạm Mục tiêu hoặc Cắt lỗ, cảnh báo sẽ xuất hiện ngay tại đây.
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#F5F5F7]">
              {alerts.map((alert) => (
                <div key={alert.id} className="px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-[#1D1D1F]">
                        {alert.ticker}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          alert.triggerType === 'TARGET_HIT'
                            ? 'bg-[#34C759]/14 text-[#1E8E3E]'
                            : alert.triggerType === 'STOP_LOSS'
                              ? 'bg-[#FF3B30]/14 text-[#D70015]'
                              : 'bg-[#007AFF]/12 text-[#007AFF]'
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
                      <span className="font-mono-num text-xs text-[#6E6E73]">
                        Giá {alert.triggerPrice.toFixed(2)} (Mốc{' '}
                        {alert.thresholdPrice.toFixed(2)})
                      </span>
                    </div>
                    <span className="font-mono-num text-[11px] font-medium text-[#86868B]">
                      {new Date(alert.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </div>

                  <p className="mt-1.5 text-sm leading-relaxed text-[#1D1D1F]">{alert.message}</p>

                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6E6E73]">
                    {alert.deliveries.map((d) => {
                      const channelLabel =
                        d.channel === 'IN_APP'
                          ? 'Hệ thống'
                          : d.channel === 'TELEGRAM'
                            ? 'Telegram'
                            : 'Email';
                      return (
                        <div key={d.channel} className="flex items-center gap-1.5">
                          <span className="font-semibold text-[#1D1D1F]">
                            {channelLabel}:
                          </span>
                          <span
                            className={
                              d.status === 'SENT'
                                ? 'font-semibold text-[#1E8E3E]'
                                : d.status === 'FAILED'
                                  ? 'font-semibold text-[#D70015]'
                                  : 'text-[#86868B]'
                            }
                          >
                            {d.status === 'SENT'
                              ? 'Đã gửi'
                              : d.status === 'FAILED'
                                ? 'Thất bại'
                                : 'Chưa bật kênh'}
                          </span>
                          <span className="text-[#86868B]">({d.detail})</span>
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
