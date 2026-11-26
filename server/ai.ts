import { GoogleGenAI } from '@google/genai';
import { PerformanceReport, Recommendation } from '../src/domain/types';
import { calculateReturnPct } from '../src/domain/rules';
import {
  extractGroundingSources,
  GroundingSource,
  parseAiThesisAndRisks,
} from '../src/domain/aiDraftParser';
import { fetchStockQuote } from './marketData';

export type AiTaskMode =
  | 'STOCK_SUMMARY'
  | 'UPDATE_SUGGESTION'
  | 'SOCIAL_POST'
  | 'PORTFOLIO_REPORT';

export interface AiDraftThesisInput {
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

export interface AiDraftThesisResult {
  thesis: string;
  risks: string;
  sources: GroundingSource[];
  generatedAt: string;
  livePrice?: number;
  priceSource?: string;
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Chưa tìm thấy GEMINI_API_KEY trong cấu hình môi trường máy chủ (Settings > Secrets).'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    return new Error(
      'Khóa GEMINI_API_KEY chưa hợp lệ hoặc chưa có quyền truy cập. Vui lòng kiểm tra trong Settings > Secrets.'
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error(
      'Đã chạm giới hạn lượt gọi Gemini API (429). Vui lòng thử lại sau ít phút hoặc nâng cấp hạn mức trong Settings > Secrets.'
    );
  }
  return err instanceof Error ? err : new Error(raw);
}

export async function generateRecommendationAiAssist(params: {
  mode: AiTaskMode;
  recommendation?: Recommendation;
  report?: PerformanceReport;
}): Promise<string> {
  const ai = getClient();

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
      prompt = `Dựa trên dữ liệu khuyến nghị dưới đây, hãy tóm tắt nhanh trong 4 gạch đầu dòng súc tích (Luận điểm chính, Định giá & Kỹ thuật, Vị thế giá hiện tại, Điểm cần theo dõi):
${context}`;
    } else if (params.mode === 'UPDATE_SUGGESTION') {
      prompt = `Dựa trên diễn biến giá và chỉ báo kỹ thuật hiện tại của ${r.ticker}, hãy đề xuất hành động cập nhật khuyến nghị (ví dụ: giữ nguyên, dời điểm cắt lỗ lên hòa vốn, chốt lời một phần, hoặc nâng mục tiêu) kèm lý do ngắn gọn bằng tiếng Việt:
${context}`;
    } else {
      prompt = `Soạn một bài đăng truyền thông đầu tư chuyên nghiệp theo phong cách Hoàng Dự Khuyến Nghị để đăng lên Telegram / Facebook cộng đồng nhà đầu tư (có tiêu đề rõ ràng, tóm tắt mức giá khuyến nghị/vùng mua/mục tiêu/cắt lỗ, 3 ý luận điểm ngắn và lưu ý miễn trừ trách nhiệm ở cuối). Không dùng emoji quá đà:
${context}`;
    }
  } else {
    throw new Error('Thiếu dữ liệu đầu vào để AI phân tích.');
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Bạn là chuyên gia phân tích tài chính cao cấp của Hoàng Dự Khuyến Nghị. Luôn trả lời bằng tiếng Việt mạch lạc, chuẩn xác, khách quan và bám sát số liệu được cung cấp.',
      },
    });
    return (response.text ?? '').trim();
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export async function generateRealtimeThesisAndRisks(
  input: AiDraftThesisInput
): Promise<AiDraftThesisResult> {
  const ticker = input.ticker.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(ticker)) {
    throw new Error('Mã cổ phiếu phải từ 2–6 ký tự hợp lệ trước khi tạo phân tích AI.');
  }

  const ai = getClient();
  const nowIso = new Date().toISOString();
  const vnTime = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());

  // Fetch real-time quote from market data if available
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
    // Non-fatal if Yahoo quote fails; Google Search Grounding provides live web context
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

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        systemInstruction:
          'Bạn là Giám đốc Phân tích Cổ phiếu Việt Nam. Luôn dùng tìm kiếm thời gian thực (Google Search) để cập nhật bối cảnh mới nhất của mã cổ phiếu trên sàn HOSE/HNX/UPCOM, viết ngắn gọn, khách quan, sắc bén và tuân thủ đúng thẻ [LUAN_DIEM]...[/LUAN_DIEM] và [RUI_RO]...[/RUI_RO].',
      },
    });

    const parsed = parseAiThesisAndRisks(response.text ?? '');
    const groundingChunks = response.candidates?.[0]?.groundingMetadata
      ?.groundingChunks as
      | Array<{ web?: { uri?: string; title?: string } }>
      | undefined;
    const sources = extractGroundingSources(groundingChunks);

    return {
      thesis: parsed.thesis,
      risks: parsed.risks,
      sources,
      generatedAt: nowIso,
      livePrice,
      priceSource,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}
