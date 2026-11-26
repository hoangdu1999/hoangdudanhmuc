export interface ParsedAiDraft {
  thesis: string;
  risks: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

function cleanText(text: string): string {
  return text
    .replace(/^```(?:json|markdown|text)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

export function clampAiDraftLengths(draft: ParsedAiDraft): ParsedAiDraft {
  return {
    thesis: draft.thesis.trim().slice(0, 4000),
    risks: draft.risks.trim().slice(0, 2000),
  };
}

export function parseAiThesisAndRisks(rawText: string): ParsedAiDraft {
  const normalized = cleanText(rawText);
  if (!normalized) {
    throw new Error('AI không trả về nội dung phân tích. Vui lòng thử lại.');
  }

  // 1. Preferred tagged format: [LUAN_DIEM]...[/LUAN_DIEM] and [RUI_RO]...[/RUI_RO]
  const tagThesisMatch = normalized.match(
    /\[LUAN_DIEM\]([\s\S]*?)\[\/LUAN_DIEM\]/i
  );
  const tagRisksMatch = normalized.match(/\[RUI_RO\]([\s\S]*?)\[\/RUI_RO\]/i);
  if (tagThesisMatch && tagRisksMatch) {
    return clampAiDraftLengths({
      thesis: tagThesisMatch[1],
      risks: tagRisksMatch[1],
    });
  }

  // 2. JSON fallback if the model returned JSON
  if (normalized.startsWith('{') && normalized.endsWith('}')) {
    try {
      const parsed = JSON.parse(normalized) as {
        thesis?: string;
        risks?: string;
        luanDiem?: string;
        ruiRo?: string;
      };
      const thesis = parsed.thesis ?? parsed.luanDiem ?? '';
      const risks = parsed.risks ?? parsed.ruiRo ?? '';
      if (thesis.trim() && risks.trim()) {
        return clampAiDraftLengths({ thesis, risks });
      }
    } catch {
      // Fall through to heading parser
    }
  }

  // 3. Vietnamese heading split fallback
  const riskHeadingRegex =
    /(?:^|\n)\s*(?:#{1,3}\s*|\*{0,2})?(?:Rủi ro cần lưu ý|Rủi ro chính|Rủi ro)(?:\*{0,2})\s*[:\-]?\s*/i;
  const splitParts = normalized.split(riskHeadingRegex);
  if (splitParts.length >= 2) {
    const rawThesis = splitParts[0].replace(
      /^(?:\s*(?:#{1,3}\s*|\*{0,2})?(?:Luận điểm đầu tư|Luận điểm chính|Luận điểm)(?:\*{0,2})\s*[:\-]?\s*)/i,
      ''
    );
    const rawRisks = splitParts.slice(1).join('\n');
    if (rawThesis.trim() && rawRisks.trim()) {
      return clampAiDraftLengths({
        thesis: rawThesis,
        risks: rawRisks,
      });
    }
  }

  // 4. Last resort: return whole text as thesis with default risk prompt note
  return clampAiDraftLengths({
    thesis: normalized,
    risks: 'Theo dõi biến động thị trường chung, thanh khoản ngành và áp lực bán ròng của khối ngoại.',
  });
}

export function extractGroundingSources(
  chunks: Array<{ web?: { uri?: string; title?: string } }> | undefined
): GroundingSource[] {
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    const title = chunk.web?.title?.trim() || uri;
    sources.push({ title, uri });
    if (sources.length >= 6) break;
  }
  return sources;
}
