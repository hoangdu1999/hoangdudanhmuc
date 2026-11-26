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
    'fin-input min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none';

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-12">
        {/* Configuration Panel */}
        <form
          onSubmit={handleSave}
          className="vbse-card space-y-5 rounded-2xl p-5 sm:p-6 xl:col-span-5"
        >
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#0F172A]">
              Cấu hình gửi cảnh báo tự động
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Gửi thông báo ngay lập tức qua Email và Telegram khi giá chạm Mục tiêu hoặc Cắt lỗ.
            </p>
          </div>

          {feedback && (
            <div className="rounded-xl border border-[#004E8E]/20 bg-[#EFF6FF] px-4 py-3 text-xs font-semibold text-[#004E8E]">
              {feedback}
            </div>
          )}

          {/* Trigger Rules */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              Quy tắc kích hoạt tự động
            </div>
            <div className="divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70">
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#0F172A]">
                <span>
                  Khi cổ phiếu <strong className="text-emerald-700">Đạt mục tiêu</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnTargetHit}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnTargetHit: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#004E8E]"
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#0F172A]">
                <span>
                  Khi cổ phiếu <strong className="text-rose-600">Chạm mức cắt lỗ</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnStopLoss}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnStopLoss: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#004E8E]"
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm text-[#0F172A]">
                <span>
                  Khi giá điều chỉnh <strong className="text-[#004E8E]">Vào vùng mua tối ưu</strong>
                </span>
                <input
                  type="checkbox"
                  checked={form.notifyOnBuyZone}
                  onChange={(e) =>
                    setForm({ ...form, notifyOnBuyZone: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#004E8E]"
                />
              </label>
            </div>
          </div>

          {/* Telegram Config */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004E8E]">
                  <Send className="h-3.5 w-3.5" />
                </span>
                Kênh Telegram Bot
              </span>
              <label className="flex min-h-[32px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.telegramEnabled}
                  onChange={(e) =>
                    setForm({ ...form, telegramEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#004E8E]"
                />
                Kích hoạt
              </label>
            </div>
            <div>
              <label htmlFor="tg-token" className="mb-1.5 block text-xs font-semibold text-slate-700">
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
              <label htmlFor="tg-chat" className="mb-1.5 block text-xs font-semibold text-slate-700">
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
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Mail className="h-3.5 w-3.5" />
                </span>
                Kênh thư điện tử (Email SMTP)
              </span>
              <label className="flex min-h-[32px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.emailEnabled}
                  onChange={(e) =>
                    setForm({ ...form, emailEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#004E8E]"
                />
                Kích hoạt
              </label>
            </div>
            <div>
              <label htmlFor="email-recipients" className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                <label htmlFor="smtp-host" className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                <label htmlFor="smtp-port" className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                <label htmlFor="smtp-user" className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                <label htmlFor="smtp-pass" className="mb-1.5 block text-xs font-semibold text-slate-700">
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
              className="vbse-btn-primary min-h-[42px] w-full rounded-lg px-6 py-2 text-xs font-semibold disabled:opacity-50 sm:w-auto"
            >
              {saving ? 'Đang lưu...' : 'Lưu cấu hình cảnh báo'}
            </button>
          </div>
        </form>

        {/* Alert History & Live Test */}
        <div className="vbse-card space-y-4 rounded-2xl p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#0F172A]">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004E8E]">
                  <Bell className="h-4 w-4" />
                </span>
                Nhật ký cảnh báo tự động
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Ghi nhận tức thời mọi sự kiện chạm Mục tiêu, Cắt lỗ và kết quả gửi qua Email / Telegram
              </p>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <select
                value={testRecId}
                onChange={(e) => setTestRecId(e.target.value)}
                aria-label="Chọn mã cổ phiếu để gửi cảnh báo thử"
                className="fin-input min-h-[38px] flex-1 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-[#0F172A] focus:bg-white focus:outline-none sm:flex-initial"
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
                className="inline-flex min-h-[38px] items-center rounded-lg border border-[#004E8E]/25 bg-[#EFF6FF] px-3.5 py-1.5 text-xs font-semibold text-[#004E8E] whitespace-nowrap transition-colors hover:bg-[#004E8E] hover:text-white disabled:opacity-50"
              >
                {testing ? 'Đang gửi...' : 'Gửi thử cảnh báo'}
              </button>
            </div>
          </div>

          {alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center text-sm text-slate-500">
              Chưa có cảnh báo nào được kích hoạt. Khi giá cổ phiếu chạm Mục tiêu hoặc Cắt lỗ, cảnh báo sẽ xuất hiện ngay tại đây.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
              {alerts.map((alert) => (
                <div key={alert.id} className="px-4 py-4 hover:bg-slate-50/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-[#0F172A]">
                        {alert.ticker}
                      </span>
                      <span
                        className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
                          alert.triggerType === 'TARGET_HIT'
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                            : alert.triggerType === 'STOP_LOSS'
                              ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20'
                              : 'bg-[#EFF6FF] text-[#004E8E]'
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
                      <span className="font-mono-num text-xs text-slate-600">
                        Giá {alert.triggerPrice.toFixed(2)} (Mốc{' '}
                        {alert.thresholdPrice.toFixed(2)})
                      </span>
                    </div>
                    <span className="font-mono-num text-[11px] font-medium text-slate-400">
                      {new Date(alert.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </div>

                  <p className="mt-1.5 text-sm leading-relaxed text-[#0F172A]">{alert.message}</p>

                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    {alert.deliveries.map((d) => {
                      const channelLabel =
                        d.channel === 'IN_APP'
                          ? 'Hệ thống'
                          : d.channel === 'TELEGRAM'
                            ? 'Telegram'
                            : 'Email';
                      return (
                        <div key={d.channel} className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-700">
                            {channelLabel}:
                          </span>
                          <span
                            className={
                              d.status === 'SENT'
                                ? 'font-semibold text-emerald-700'
                                : d.status === 'FAILED'
                                  ? 'font-semibold text-rose-600'
                                  : 'text-slate-400'
                            }
                          >
                            {d.status === 'SENT'
                              ? 'Đã gửi'
                              : d.status === 'FAILED'
                                ? 'Thất bại'
                                : 'Chưa bật kênh'}
                          </span>
                          <span className="text-slate-400">({d.detail})</span>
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
