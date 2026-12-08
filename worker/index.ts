import firebaseConfig from '../firebase-applet-config.json';
import { fetchStockQuote, fetchVerifiedMarketQuoteVnd } from '../server/marketData';
import {
  extractGroundingSources,
  GroundingSource,
  parseAiThesisAndRisks,
} from '../src/domain/aiDraftParser';
import {
  computeDashboardSummary,
  computePerformanceReport,
} from '../src/domain/analytics';
import { calculateReturnPct } from '../src/domain/rules';
import {
  AlertDeliveryResult,
  AlertLog,
  AlertTriggerType,
  MarketInsight,
  NotificationConfig,
  PerformanceReport,
  Recommendation,
} from '../src/domain/types';

interface SeedSnapshotBundle {
  recommendations: Recommendation[];
  alerts: AlertLog[];
  notificationConfig: NotificationConfig;
  insights: MarketInsight[];
}

async function loadSeedBundle(
  request: Request,
  env: Env
): Promise<SeedSnapshotBundle> {
  const assetUrl = new URL('/__seed/snapshot.json', request.url);
  const res = await env.ASSETS.fetch(new Request(assetUrl.toString()));
  if (!res.ok) {
    throw new Error('Không thể đọc dữ liệu khởi tạo tĩnh từ ASSETS.');
  }
  return (await res.json()) as SeedSnapshotBundle;
}

type AiTaskMode =
  | 'STOCK_SUMMARY'
  | 'UPDATE_SUGGESTION'
  | 'SOCIAL_POST'
  | 'PORTFOLIO_REPORT';

interface AiDraftThesisInput {
  ticker: string;
  companyName?: string;
  exchange?: string;
  sector?: string;
  action?: 'MUA' | 'BAN';
  basePrice?: number;
  currentPrice?: number;
  targetPrice?: number;
  stopLossPrice?: number;
  buyZoneMin?: number;
  buyZoneMax?: number;
}

interface AiDraftThesisResult {
  thesis: string;
  risks: string;
  sources: GroundingSource[];
  generatedAt: string;
  livePrice?: number;
  priceSource?: string;
}

const DEFAULT_ADMIN_EMAIL = 'hoangdu612@gmail.com';
const TOKEN_PAYLOAD = 'vbse-admin-session-v1';

function jsonResponse(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function constantTimeEqualStrings(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const viewA = new Uint8Array(hashA);
  const viewB = new Uint8Array(hashB);
  let diff = viewA.length ^ viewB.length;
  for (let i = 0; i < viewA.length; i++) {
    diff |= viewA[i] ^ viewB[i];
  }
  return diff === 0;
}

async function createStatelessAdminToken(secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(TOKEN_PAYLOAD)
  );
  return `hmac.${bytesToHex(new Uint8Array(sig))}`;
}

async function verifyStatelessAdminToken(
  token: string,
  secret: string
): Promise<boolean> {
  if (!token.startsWith('hmac.')) return false;
  const sigBytes = hexToBytes(token.slice(5));
  if (!sigBytes) return false;
  const key = await importHmacKey(secret);
  return crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    new TextEncoder().encode(TOKEN_PAYLOAD)
  );
}

async function verifyFirebaseAdminToken(
  token: string,
  adminEmail: string
): Promise<boolean> {
  const apiKey = firebaseConfig.apiKey;
  if (!apiKey) return false;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    return Boolean(
      user &&
        user.emailVerified &&
        typeof user.email === 'string' &&
        user.email.toLowerCase() === adminEmail.toLowerCase()
    );
  } catch {
    return false;
  }
}

async function isAuthorizedAdmin(request: Request, env: Env): Promise<boolean> {
  const token = extractBearerToken(request);
  if (!token) return false;

  const adminEmail = env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL;
  if (env.ADMIN_PASSCODE && token.startsWith('hmac.')) {
    const validHmac = await verifyStatelessAdminToken(token, env.ADMIN_PASSCODE);
    if (validHmac) return true;
  }
  return verifyFirebaseAdminToken(token, adminEmail);
}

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

function buildAlertMessage(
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

async function sendHttpEmailAlert(
  config: NotificationConfig,
  subject: string,
  textBody: string,
  htmlBody: string,
  resendApiKey?: string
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

  if (!resendApiKey) {
    return {
      channel: 'EMAIL',
      status: 'RECORDED_ONLY',
      detail:
        'Cloudflare Workers gửi Email qua HTTP API. Thêm biến RESEND_API_KEY trong Workers Secrets nếu cần gửi Email tự động.',
    };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        from: config.fromEmail.trim() || 'Hoang Du VBSE <onboarding@resend.dev>',
        to: recipients,
        subject,
        text: textBody,
        html: htmlBody,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      return {
        channel: 'EMAIL',
        status: 'FAILED',
        detail: `HTTP Email ${res.status}: ${errBody.slice(0, 140)}`,
      };
    }

    return {
      channel: 'EMAIL',
      status: 'SENT',
      detail: `Đã gửi tới ${recipients.length} người nhận (${recipients[0]})`,
    };
  } catch (err) {
    return {
      channel: 'EMAIL',
      status: 'FAILED',
      detail: err instanceof Error ? err.message : 'Lỗi gửi HTTP Email',
    };
  }
}

async function dispatchWorkerAlert(
  config: NotificationConfig,
  rec: Recommendation,
  triggerType: AlertTriggerType,
  triggerPrice: number,
  thresholdPrice: number,
  resendApiKey?: string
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
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #2c2c2e; border-radius: 14px; overflow: hidden; background: #1c1c1e; color: #f5f5f7;">
      <div style="background: #0a84ff; color: #ffffff; padding: 16px 20px;">
        <div style="font-size: 12px; opacity: 0.9;">HOÀNG DỰ VBSE · CẢNH BÁO TỰ ĐỘNG</div>
        <h2 style="margin: 4px 0 0; font-size: 18px;">${rec.ticker} — ${label}</h2>
      </div>
      <div style="padding: 20px;">
        <p style="margin: 0 0 12px;"><strong>${rec.companyName}</strong> (${rec.exchange} · ${rec.sector})</p>
        <p style="margin: 4px 0;">Khuyến nghị: <strong>${rec.action}</strong> | Giá KN: <strong>${rec.basePrice.toFixed(2)}</strong></p>
        <p style="margin: 4px 0;">Giá kích hoạt: <strong>${triggerPrice.toFixed(2)}</strong> | Mốc: <strong>${thresholdPrice.toFixed(2)}</strong></p>
        <p style="margin: 4px 0;">Hiệu suất: <strong style="color: ${retPct >= 0 ? '#30d158' : '#ff453a'};">${retPct >= 0 ? '+' : ''}${retPct.toFixed(2)}%</strong></p>
      </div>
    </div>
  `;

  const [telegramResult, emailResult] = await Promise.all([
    sendTelegramAlert(config, telegramHtml),
    sendHttpEmailAlert(
      config,
      `[Hoàng Dự Cảnh báo] ${rec.ticker} (${rec.action}) ${label} tại ${triggerPrice.toFixed(2)}`,
      plainMsg,
      emailHtml,
      resendApiKey
    ),
  ]);

  return {
    id: `alert-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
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

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: {
      groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function normalizeGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    return new Error(
      'Khóa GEMINI_API_KEY chưa hợp lệ hoặc chưa có quyền truy cập. Vui lòng kiểm tra trong Cloudflare Workers Secrets.'
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error(
      'Đã chạm giới hạn lượt gọi Gemini API (429). Vui lòng thử lại sau ít phút.'
    );
  }
  return err instanceof Error ? err : new Error(raw);
}

async function callGeminiGenerateContent(
  env: Env,
  params: {
    prompt: string;
    systemInstruction: string;
    useGoogleSearch?: boolean;
  }
): Promise<{
  text: string;
  groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
}> {
  if (!env.GEMINI_API_KEY) {
    throw new Error(
      'Chưa cấu hình khóa GEMINI_API_KEY trên Cloudflare Worker (Workers & Pages > hoangdu-vbse > Settings > Variables and Secrets).'
    );
  }

  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: params.systemInstruction }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: params.prompt }],
            },
          ],
          ...(params.useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
        }),
      }
    );

    const data = (await res.json()) as GeminiGenerateResponse;
    if (!res.ok || data.error) {
      const detail =
        data.error?.status || data.error?.message || `HTTP ${res.status}`;
      throw new Error(detail);
    }

    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    return {
      text,
      groundingChunks: candidate?.groundingMetadata?.groundingChunks,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

async function runWorkerAiAssist(
  env: Env,
  params: {
    mode: AiTaskMode;
    recommendation?: Recommendation;
    report?: PerformanceReport;
  }
): Promise<string> {
  let prompt = '';
  if (params.mode === 'PORTFOLIO_REPORT' && params.report) {
    const { overview, bySector } = params.report;
    prompt = `Bạn là Trưởng bộ phận Phân tích Chứng khoán tại Hoàng Dự Khuyến Nghị. Hãy viết một bản tóm tắt điều hành ngắn gọn (3-4 đoạn gạch đầu dòng rõ ràng, tiếng Việt chuyên nghiệp) dựa trên số liệu thực tế sau:
- Tổng khuyến nghị: ${overview.total} (Đang mở: ${overview.open}, Đã chốt lời: ${overview.targetHit}, Đã cắt lỗ: ${overview.stopLoss})
- Tỷ lệ thành công (Win rate): ${overview.winRatePct}%
- Lợi nhuận trung bình: ${overview.avgReturnPct}% (Trung vị: ${overview.medianReturnPct}%)
- Payoff Ratio: ${overview.payoffRatio}x | Ngày nắm giữ TB: ${overview.avgHoldingDays} ngày
- Mã tốt nhất: ${overview.bestTicker ?? 'N/A'} (${overview.bestReturnPct ?? 0}%) | Mã kém nhất: ${overview.worstTicker ?? 'N/A'} (${overview.worstReturnPct ?? 0}%)
- Top ngành: ${bySector
      .slice(0, 3)
      .map((s) => `${s.sector}: TB ${s.avgReturnPct}% (Win ${s.winRatePct}%)`)
      .join('; ')}

Hãy đưa ra nhận xét thực chất về điểm mạnh, ngành dẫn dắt và 2 đề xuất quản trị rủi ro cho giai đoạn tiếp theo.`;
  } else if (params.recommendation) {
    const r = params.recommendation;
    const ret = calculateReturnPct(r.action, r.basePrice, r.currentPrice);
    const context = `Mã: ${r.ticker} (${r.companyName} - ${r.exchange}, Ngành: ${r.sector})
Khuyến nghị: ${r.action} | Trạng thái: ${r.status}
Giá khuyến nghị: ${r.basePrice} | Giá hiện tại: ${r.currentPrice} (${ret >= 0 ? '+' : ''}${ret}%)
Vùng mua: ${r.buyZoneMin} - ${r.buyZoneMax} | Mục tiêu: ${r.targetPrice} | Cắt lỗ: ${r.stopLossPrice}
Chỉ báo kỹ thuật: RSI(14)=${r.technicals.rsi14}, MACD=${r.technicals.macdSignal}, MA20=${r.technicals.ma20}, MA50=${r.technicals.ma50}, P/E=${r.technicals.pe}, ROE=${r.technicals.roe}%
Luận điểm: ${r.thesis}
Rủi ro: ${r.risks}`;

    if (params.mode === 'STOCK_SUMMARY') {
      prompt = `Dựa trên dữ liệu khuyến nghị dưới đây, hãy tóm tắt nhanh trong 4 gạch đầu dòng súc tích (Luận điểm chính, Định giá & Kỹ thuật, Vị thế giá hiện tại, Điểm cần theo dõi):\n${context}`;
    } else if (params.mode === 'UPDATE_SUGGESTION') {
      prompt = `Dựa trên diễn biến giá và chỉ báo kỹ thuật hiện tại của ${r.ticker}, hãy đề xuất hành động cập nhật khuyến nghị (ví dụ: giữ nguyên, dời điểm cắt lỗ lên hòa vốn, chốt lời một phần, hoặc nâng mục tiêu) kèm lý do ngắn gọn bằng tiếng Việt:\n${context}`;
    } else {
      prompt = `Soạn một bài đăng truyền thông đầu tư chuyên nghiệp theo phong cách Hoàng Dự Khuyến Nghị để đăng lên Telegram / Facebook cộng đồng nhà đầu tư (có tiêu đề rõ ràng, tóm tắt mức giá khuyến nghị/vùng mua/mục tiêu/cắt lỗ, 3 ý luận điểm ngắn và lưu ý miễn trừ trách nhiệm ở cuối). Không dùng emoji quá đà:\n${context}`;
    }
  } else {
    throw new Error('Thiếu dữ liệu đầu vào để AI phân tích.');
  }

  const response = await callGeminiGenerateContent(env, {
    prompt,
    systemInstruction:
      'Bạn là chuyên gia phân tích tài chính cao cấp của Hoàng Dự Khuyến Nghị. Luôn trả lời bằng tiếng Việt mạch lạc, chuẩn xác, khách quan và bám sát số liệu được cung cấp.',
  });
  return response.text;
}

async function runWorkerDraftThesis(
  env: Env,
  input: AiDraftThesisInput
): Promise<AiDraftThesisResult> {
  const ticker = input.ticker.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(ticker)) {
    throw new Error('Mã cổ phiếu phải từ 2–6 ký tự hợp lệ trước khi tạo phân tích AI.');
  }

  const nowIso = new Date().toISOString();
  const vnTime = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());

  let livePrice: number | undefined;
  let priceSource: string | undefined;
  try {
    const quote = await fetchStockQuote({
      ticker,
      currentPrice: Number(input.currentPrice || input.basePrice || 20),
    } as Recommendation);
    if (quote.live) {
      livePrice = quote.price;
      priceSource = quote.source;
    }
  } catch {
    // Fallback to Google Search grounding context
  }

  const priceLines = [
    livePrice ? `Giá khớp lệnh thời gian thực (${priceSource}): ${livePrice} nghìn đồng` : '',
    input.basePrice ? `Giá khuyến nghị dự kiến: ${input.basePrice}` : '',
    input.currentPrice ? `Giá hiện tại nhập trên form: ${input.currentPrice}` : '',
    input.targetPrice ? `Giá mục tiêu: ${input.targetPrice}` : '',
    input.stopLossPrice ? `Mức cắt lỗ: ${input.stopLossPrice}` : '',
    input.buyZoneMin && input.buyZoneMax
      ? `Vùng mua: ${input.buyZoneMin} - ${input.buyZoneMax}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = `Thời điểm hiện tại (giờ Việt Nam): ${vnTime}.
Hãy tìm kiếm thông tin thị trường chứng khoán Việt Nam MỚI NHẤT theo thời gian thực về cổ phiếu ${ticker}${
    input.companyName ? ` (${input.companyName})` : ''
  } trên sàn ${input.exchange || 'HOSE'}, thuộc ngành ${input.sector || 'Chứng khoán Việt Nam'}, chiều khuyến nghị: ${
    input.action === 'BAN' ? 'BÁN' : 'MUA'
  }.
${priceLines ? `\nThông số giao dịch tham chiếu:\n${priceLines}\n` : ''}
Yêu cầu:
1. Sử dụng dữ liệu thời gian thực từ Google Search (kết quả kinh doanh quý gần nhất, tin tức doanh nghiệp mới nhất, triển vọng ngành, định giá P/E hoặc P/B hiện tại, dòng tiền/kỹ thuật gần đây). Không bịa đặt số liệu chưa kiểm chứng; nếu thông số nào không tìm thấy rõ, nêu nhận định định tính chuẩn xác.
2. Viết súc tích, chuyên nghiệp bằng tiếng Việt, phù hợp hiển thị trong phiếu khuyến nghị đầu tư chứng khoán.
3. BẮT BUỘC trả về đúng định dạng 2 thẻ sau (không thêm văn bản ngoài 2 thẻ):

[LUAN_DIEM]
(Viết 3–4 gạch đầu dòng ngắn gọn, rõ số liệu mới nhất về động lực tăng trưởng/KQKD, triển vọng ngành, định giá & xu hướng giá hiện tại; tối đa 900 ký tự)
[/LUAN_DIEM]

[RUI_RO]
(Viết 2–3 ý súc tích về rủi ro đặc thù của cổ phiếu/ngành và rủi ro thị trường hiện hữu cần lưu ý; tối đa 500 ký tự)
[/RUI_RO]`;

  const response = await callGeminiGenerateContent(env, {
    prompt,
    useGoogleSearch: true,
    systemInstruction:
      'Bạn là Giám đốc Phân tích Cổ phiếu Việt Nam. Luôn dùng tìm kiếm thời gian thực (Google Search) để cập nhật bối cảnh mới nhất của mã cổ phiếu trên sàn HOSE/HNX/UPCOM, viết ngắn gọn, khách quan, sắc bén và tuân thủ đúng thẻ [LUAN_DIEM]...[/LUAN_DIEM] và [RUI_RO]...[/RUI_RO].',
  });

  const parsed = parseAiThesisAndRisks(response.text);
  const sources = extractGroundingSources(response.groundingChunks);

  return {
    thesis: parsed.thesis,
    risks: parsed.risks,
    sources,
    generatedAt: nowIso,
    livePrice,
    priceSource,
  };
}

async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;
  const method = request.method.toUpperCase();

  console.log(
    JSON.stringify({
      message: 'api_request',
      method,
      path: pathname,
    })
  );

  if (method === 'GET' && pathname === '/api/health') {
    return jsonResponse({
      ok: true,
      runtime: 'cloudflare-workers',
      timestamp: new Date().toISOString(),
    });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const isAdmin = await isAuthorizedAdmin(request, env);
    return jsonResponse({ isAdmin });
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    if (!env.ADMIN_PASSCODE) {
      return jsonResponse(
        { error: 'Vui lòng đăng nhập Quản trị viên bằng tài khoản Google.' },
        401
      );
    }
    const body = (await request.json().catch(() => ({}))) as { passcode?: string };
    const matches =
      typeof body.passcode === 'string' &&
      body.passcode.trim().length > 0 &&
      (await constantTimeEqualStrings(body.passcode.trim(), env.ADMIN_PASSCODE));
    if (!matches) {
      return jsonResponse({ error: 'Mật khẩu quản trị không chính xác.' }, 401);
    }
    const token = await createStatelessAdminToken(env.ADMIN_PASSCODE);
    return jsonResponse({ token, isAdmin: true });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && pathname === '/api/recommendations/seed-snapshot') {
    const [isAdmin, seed] = await Promise.all([
      isAuthorizedAdmin(request, env),
      loadSeedBundle(request, env),
    ]);
    if (isAdmin) {
      return jsonResponse({
        recommendations: seed.recommendations,
        alerts: seed.alerts,
        notificationConfig: seed.notificationConfig,
      });
    }
    return jsonResponse({
      recommendations: seed.recommendations.filter(
        (r) => r.publishStatus === 'PUBLISHED'
      ),
      alerts: [],
    });
  }

  if (method === 'GET' && pathname === '/api/market-insights/seed-snapshot') {
    const [isAdmin, seed] = await Promise.all([
      isAuthorizedAdmin(request, env),
      loadSeedBundle(request, env),
    ]);
    const insights = isAdmin
      ? seed.insights
      : seed.insights.filter((i) => i.publishStatus === 'PUBLISHED');
    return jsonResponse({ insights });
  }

  if (method === 'GET' && pathname === '/api/recommendations') {
    const [isAdmin, seed] = await Promise.all([
      isAuthorizedAdmin(request, env),
      loadSeedBundle(request, env),
    ]);
    const visibleRecs = isAdmin
      ? seed.recommendations
      : seed.recommendations.filter((r) => r.publishStatus === 'PUBLISHED');
    return jsonResponse({
      recommendations: visibleRecs,
      summary: computeDashboardSummary(seed.recommendations),
      isAdmin,
    });
  }

  if (method === 'GET' && pathname === '/api/analytics') {
    const seed = await loadSeedBundle(request, env);
    const report = computePerformanceReport(seed.recommendations, {
      quarter: searchParams.get('quarter') ?? 'ALL',
      sector: searchParams.get('sector') ?? 'ALL',
      analyst: searchParams.get('analyst') ?? 'ALL',
      closedOnly: searchParams.get('closedOnly') === 'true',
    });
    return jsonResponse({ report });
  }

  // Protected Admin Endpoints
  const isAdmin = await isAuthorizedAdmin(request, env);
  if (!isAdmin) {
    return jsonResponse(
      { error: 'Yêu cầu quyền Quản trị viên (Admin) để thực hiện thao tác này.' },
      401
    );
  }

  if (method === 'POST' && pathname === '/api/market/quotes') {
    const body = (await request.json().catch(() => ({}))) as {
      items?: Array<{ id: string; ticker: string; currentPrice: number }>;
    };
    if (!Array.isArray(body.items)) {
      return jsonResponse({ error: 'Danh sách mã cổ phiếu không hợp lệ.' }, 400);
    }

    const validItems = body.items
      .filter((item) => Boolean(item && item.id && item.ticker))
      .slice(0, 60);

    const quotes = await Promise.all(
      validItems.map(async (item) => {
        const quote = await fetchStockQuote({
          ticker: item.ticker,
          currentPrice: Number(item.currentPrice) || 10,
        } as Recommendation);
        return {
          id: item.id,
          ticker: quote.ticker,
          price: quote.price,
          source: quote.source,
        };
      })
    );

    return jsonResponse({ quotes });
  }

  if (method === 'POST' && pathname === '/api/market/client-quotes') {
    const body = (await request.json().catch(() => ({}))) as {
      tickers?: string[];
    };
    if (!Array.isArray(body.tickers)) {
      return jsonResponse({ error: 'Danh sách mã chứng khoán không hợp lệ.' }, 400);
    }

    // Clamp to 22 tickers per Worker invocation to stay safely under Cloudflare's 50-subrequest limit
    const uniqueTickers = Array.from(
      new Set(
        body.tickers
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().toUpperCase())
          .filter((t) => /^[A-Z0-9]{2,12}$/.test(t))
      )
    ).slice(0, 22);

    const results = await Promise.all(
      uniqueTickers.map((ticker) => fetchVerifiedMarketQuoteVnd(ticker))
    );

    const quotes: Record<string, { priceVnd: number; source: string }> = {};
    for (const r of results) {
      if (r && r.priceVnd > 0) {
        quotes[r.ticker] = { priceVnd: r.priceVnd, source: r.source };
      }
    }

    return jsonResponse({
      quotes,
      syncedAt: new Date().toISOString(),
    });
  }

  if (method === 'POST' && pathname === '/api/notifications/dispatch') {
    const body = (await request.json().catch(() => ({}))) as {
      config?: NotificationConfig;
      recommendation?: Recommendation;
      triggerType?: AlertTriggerType;
      triggerPrice?: number;
      thresholdPrice?: number;
    };

    if (!body.config || !body.recommendation || !body.triggerType) {
      return jsonResponse({ error: 'Thiếu dữ liệu gửi cảnh báo.' }, 400);
    }

    const alert = await dispatchWorkerAlert(
      body.config,
      body.recommendation,
      body.triggerType,
      Number(body.triggerPrice ?? body.recommendation.currentPrice),
      Number(body.thresholdPrice ?? body.recommendation.targetPrice),
      env.RESEND_API_KEY
    );
    return jsonResponse({ alert });
  }

  if (method === 'POST' && pathname === '/api/ai/assist') {
    const body = (await request.json().catch(() => ({}))) as {
      mode?: AiTaskMode;
      recommendationId?: string;
      recommendation?: Recommendation;
      report?: PerformanceReport;
    };

    if (!body.mode) {
      return jsonResponse({ error: 'Thiếu chế độ phân tích AI.' }, 400);
    }

    if (body.mode === 'PORTFOLIO_REPORT') {
      const seed = body.report ? null : await loadSeedBundle(request, env);
      const effectiveReport =
        body.report ?? computePerformanceReport(seed?.recommendations ?? []);
      const content = await runWorkerAiAssist(env, {
        mode: body.mode,
        report: effectiveReport,
      });
      return jsonResponse({ content });
    }

    const seed = body.recommendation ? null : await loadSeedBundle(request, env);
    const rec =
      body.recommendation ??
      seed?.recommendations.find((r) => r.id === body.recommendationId);
    if (!rec) {
      return jsonResponse({ error: 'Không tìm thấy cổ phiếu để phân tích.' }, 404);
    }
    const content = await runWorkerAiAssist(env, {
      mode: body.mode,
      recommendation: rec,
    });
    return jsonResponse({ content });
  }

  if (method === 'POST' && pathname === '/api/ai/draft-thesis') {
    const body = (await request.json().catch(() => ({}))) as Partial<AiDraftThesisInput>;
    const result = await runWorkerDraftThesis(env, {
      ticker: body.ticker ?? '',
      companyName: body.companyName,
      exchange: body.exchange,
      sector: body.sector,
      action: body.action === 'BAN' ? 'BAN' : 'MUA',
      basePrice: Number(body.basePrice) || undefined,
      currentPrice: Number(body.currentPrice) || undefined,
      targetPrice: Number(body.targetPrice) || undefined,
      stopLossPrice: Number(body.stopLossPrice) || undefined,
      buyZoneMin: Number(body.buyZoneMin) || undefined,
      buyZoneMax: Number(body.buyZoneMax) || undefined,
    });
    return jsonResponse(result);
  }

  return jsonResponse({ error: 'Không tìm thấy đường dẫn API.' }, 404);
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Lỗi máy chủ không xác định.';
        console.error(
          JSON.stringify({
            message: 'api_request_failed',
            method: request.method,
            path: url.pathname,
            error: message,
          })
        );
        return jsonResponse({ error: message }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
