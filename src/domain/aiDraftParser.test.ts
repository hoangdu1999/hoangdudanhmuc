import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractGroundingSources,
  parseAiThesisAndRisks,
} from './aiDraftParser';

test('parseAiThesisAndRisks parses tagged [LUAN_DIEM] and [RUI_RO] blocks cleanly', () => {
  const sample = `
[LUAN_DIEM]
• Doanh thu xuất khẩu tăng trưởng 22% YoY trong quý gần nhất.
• Định giá P/E dự phóng ở mức 11.5x, thấp hơn trung bình 5 năm.
[/LUAN_DIEM]

[RUI_RO]
• Biến động tỷ giá USD/VND và chi phí nguyên liệu đầu vào tăng.
[/RUI_RO]
`;

  const parsed = parseAiThesisAndRisks(sample);
  assert.ok(parsed.thesis.includes('Doanh thu xuất khẩu'));
  assert.ok(parsed.risks.includes('Biến động tỷ giá'));
});

test('parseAiThesisAndRisks handles Vietnamese headings and clamps to Firestore blueprint limits', () => {
  const longThesis = 'A'.repeat(4500);
  const longRisks = 'B'.repeat(2500);
  const raw = `Luận điểm đầu tư:\n${longThesis}\n\nRủi ro cần lưu ý:\n${longRisks}`;

  const parsed = parseAiThesisAndRisks(raw);
  assert.equal(parsed.thesis.length, 4000);
  assert.equal(parsed.risks.length, 2000);
});

test('parseAiThesisAndRisks handles JSON fallback output', () => {
  const raw = JSON.stringify({
    thesis: 'Tăng trưởng tín dụng đạt 16% và NIM phục hồi.',
    risks: 'Rủi ro nợ xấu bán lẻ tăng nhẹ.',
  });
  const parsed = parseAiThesisAndRisks(raw);
  assert.equal(parsed.thesis, 'Tăng trưởng tín dụng đạt 16% và NIM phục hồi.');
  assert.equal(parsed.risks, 'Rủi ro nợ xấu bán lẻ tăng nhẹ.');
});

test('extractGroundingSources deduplicates and limits to 6 valid links', () => {
  const sources = extractGroundingSources([
    { web: { uri: 'https://cafef.vn/1', title: 'CafeF' } },
    { web: { uri: 'https://cafef.vn/1', title: 'CafeF Duplicate' } },
    { web: { uri: 'https://vietstock.vn/2', title: 'Vietstock' } },
    {},
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].title, 'CafeF');
  assert.equal(sources[1].uri, 'https://vietstock.vn/2');
});
