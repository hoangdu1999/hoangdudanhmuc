import nodemailer from 'nodemailer';
import {
  AlertDeliveryResult,
  AlertLog,
  AlertTriggerType,
  NotificationConfig,
  Recommendation,
} from '../src/domain/types';
import { calculateReturnPct } from '../src/domain/rules';

function formatTriggerLabel(triggerType: AlertTriggerType): string {
  switch (triggerType) {
    case 'TARGET_HIT':
      return 'CHỐT LỜI';
    case 'STOP_LOSS':
      return 'CẮT LỖ';
    case 'BUY_ZONE':
      return 'VÀO VÙNG MUA';
    case 'TEST':
      return 'KIỂM TRA KẾT NỐI';
  }
}

export function buildAlertMessage(
  rec: Pick<
    Recommendation,
    'ticker' | 'companyName' | 'action' | 'basePrice' | 'targetPrice' | 'stopLossPrice'
  >,
  triggerType: AlertTriggerType,
  triggerPrice: number,
  thresholdPrice: number
): string {
  const ret = calculateReturnPct(rec.action, rec.basePrice, triggerPrice);
  const retStr = `${ret >= 0 ? '+' : ''}${ret.toFixed(2)}%`;
  const label = formatTriggerLabel(triggerType);
  return `[Hoàng Dự] ${rec.ticker} (${rec.action}) ${label} tại ${triggerPrice.toFixed(
    2
  )} (Mốc: ${thresholdPrice.toFixed(2)}) | Hiệu suất: ${retStr}`;
}

async function sendTelegramAlert(
  config: NotificationConfig,
  text: string
): Promise<AlertDeliveryResult> {
  if (!config.telegramEnabled) {
    return {
      channel: 'TELEGRAM',
      status: 'RECORDED_ONLY',
      detail: 'Kênh Telegram đang tắt trong cấu hình.',
    };
  }
  if (!config.telegramBotToken.trim() || !config.telegramChatId.trim()) {
    return {
      channel: 'TELEGRAM',
      status: 'RECORDED_ONLY',
      detail: 'Thiếu Telegram Bot Token hoặc Chat ID.',
    };
  }

  try {
    const endpoint = `https://api.telegram.org/bot${config.telegramBotToken.trim()}/sendMessage`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        chat_id: config.telegramChatId.trim(),
        text,
        parse_mode: 'HTML',
      }),
    });

    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      return {
        channel: 'TELEGRAM',
        status: 'FAILED',
        detail: data.description || `Telegram HTTP ${res.status}`,
      };
    }

    return {
      channel: 'TELEGRAM',
      status: 'SENT',
      detail: `Đã gửi tới Chat ID ${config.telegramChatId.trim()}`,
    };
  } catch (err) {
    return {
      channel: 'TELEGRAM',
      status: 'FAILED',
      detail: err instanceof Error ? err.message : 'Lỗi kết nối Telegram API',
    };
  }
}

async function sendEmailAlert(
  config: NotificationConfig,
  subject: string,
  textBody: string,
  htmlBody: string
): Promise<AlertDeliveryResult> {
  if (!config.emailEnabled) {
    return {
      channel: 'EMAIL',
      status: 'RECORDED_ONLY',
      detail: 'Kênh Email đang tắt trong cấu hình.',
    };
  }
  const recipients = config.emailRecipients
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return {
      channel: 'EMAIL',
      status: 'RECORDED_ONLY',
      detail: 'Chưa nhập danh sách Email người nhận.',
    };
  }

  if (!config.smtpHost.trim() || !config.smtpUser.trim() || !config.smtpPass.trim()) {
    return {
      channel: 'EMAIL',
      status: 'RECORDED_ONLY',
      detail: 'Thiếu thông số máy chủ SMTP (Host / User / Password).',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.smtpHost.trim(),
      port: Number(config.smtpPort) || 587,
      secure: Boolean(config.smtpSecure),
      auth: {
        user: config.smtpUser.trim(),
        pass: config.smtpPass.trim(),
      },
      connectionTimeout: 6000,
    });

    await transporter.sendMail({
      from: config.fromEmail.trim() || config.smtpUser.trim(),
      to: recipients.join(', '),
      subject,
      text: textBody,
      html: htmlBody,
    });

    return {
      channel: 'EMAIL',
      status: 'SENT',
      detail: `Đã gửi tới ${recipients.length} người nhận (${recipients[0]})`,
    };
  } catch (err) {
    return {
      channel: 'EMAIL',
      status: 'FAILED',
      detail: err instanceof Error ? err.message : 'Lỗi gửi SMTP Email',
    };
  }
}

export async function dispatchRecommendationAlert(
  config: NotificationConfig,
  rec: Recommendation,
  triggerType: AlertTriggerType,
  triggerPrice: number,
  thresholdPrice: number
): Promise<AlertLog> {
  const retPct = calculateReturnPct(rec.action, rec.basePrice, triggerPrice);
  const plainMsg = buildAlertMessage(rec, triggerType, triggerPrice, thresholdPrice);
  const label = formatTriggerLabel(triggerType);

  const telegramHtml = [
    `<b>${label}: ${rec.ticker} (${rec.action})</b>`,
    `Doanh nghiệp: ${rec.companyName}`,
    `Giá hiện tại: <b>${triggerPrice.toFixed(2)}</b> | Mốc cảnh báo: ${thresholdPrice.toFixed(2)}`,
    `Giá khuyến nghị: ${rec.basePrice.toFixed(2)} | Hiệu suất: <b>${
      retPct >= 0 ? '+' : ''
    }${retPct.toFixed(2)}%</b>`,
  ].join('\n');

  const emailHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
      <div style="background: #005A9C; color: #ffffff; padding: 16px 20px;">
        <div style="font-size: 12px; opacity: 0.85; letter-spacing: 0.04em;">HOÀNG DỰ KHUYẾN NGHỊ · CẢNH BÁO TỰ ĐỘNG</div>
        <h2 style="margin: 4px 0 0; font-size: 18px;">${rec.ticker} — ${label}</h2>
      </div>
      <div style="padding: 20px; color: #0f172a;">
        <p style="margin: 0 0 12px;"><strong>${rec.companyName}</strong> (${rec.exchange} · ${rec.sector})</p>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #64748b;">Khuyến nghị:</td><td style="padding: 6px 0; font-weight: 600;">${rec.action}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Giá khuyến nghị:</td><td style="padding: 6px 0;">${rec.basePrice.toFixed(2)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Giá kích hoạt:</td><td style="padding: 6px 0; font-weight: 700;">${triggerPrice.toFixed(2)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Ngưỡng định sẵn:</td><td style="padding: 6px 0;">${thresholdPrice.toFixed(2)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748b;">Hiệu suất:</td><td style="padding: 6px 0; font-weight: 700; color: ${
            retPct >= 0 ? '#059669' : '#E11D48'
          };">${retPct >= 0 ? '+' : ''}${retPct.toFixed(2)}%</td></tr>
        </table>
      </div>
    </div>
  `;

  const [telegramResult, emailResult] = await Promise.all([
    sendTelegramAlert(config, telegramHtml),
    sendEmailAlert(
      config,
      `[Hoàng Dự Cảnh báo] ${rec.ticker} (${rec.action}) ${label} tại ${triggerPrice.toFixed(2)}`,
      plainMsg,
      emailHtml
    ),
  ]);

  return {
    id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    recommendationId: rec.id,
    ticker: rec.ticker,
    companyName: rec.companyName,
    action: rec.action,
    triggerType,
    triggerPrice,
    thresholdPrice,
    returnPct: retPct,
    message: plainMsg,
    createdAt: new Date().toISOString(),
    deliveries: [
      {
        channel: 'IN_APP',
        status: 'SENT',
        detail: 'Đã hiển thị trên Trung tâm Cảnh báo VBSE.',
      },
      telegramResult,
      emailResult,
    ],
  };
}
