import { MarketInsight } from '../src/domain/types';

export const INITIAL_MARKET_INSIGHTS: MarketInsight[] = [
  {
    id: 'insight-closing-20261117',
    type: 'CLOSING_BELL',
    title: 'Closing Bell 17/11: Dòng tiền xoay trục về Ngân hàng & Công nghệ, giữ nhịp trên 1.265 điểm',
    summary:
      'VN-Index hồi phục thuyết phục cuối phiên nhờ lực cầu chủ động tại nhóm Ngân hàng (OCB, MBB) và Công nghệ (FPT), trong khi HPG tiếp tục củng cố mặt bằng giá sau khi hoàn tất mục tiêu ngắn hạn.',
    publishStatus: 'PUBLISHED',
    sessionDate: '2026-11-17',
    scheduledWindow: '15:15–17:00',
    dataCutoffTime: '15:00 · 17/11/2026',
    dataSessionTag: 'CUOI_PHIEN',
    dataSource: 'HSX / HNX / FiinTrade',
    author: 'Hoàng Dự',
    authorRole: 'Giám đốc Tư vấn Đầu tư',
    createdAt: '2026-11-17T08:20:00.000Z',
    indexSnapshot: {
      vnIndex: 1268.45,
      vnIndexChange: 9.82,
      vnIndexChangePct: 0.78,
      vn30: 1334.10,
      vn30Change: 11.40,
      vn30ChangePct: 0.86,
      totalLiquidityBillionVnd: 18450,
      advancersCount: 238,
      declinersCount: 162,
      unchangedCount: 64,
      foreignNetBillionVnd: -145,
      supportZones: '1.250 – 1.255',
      resistanceZones: '1.280 – 1.288',
    },
    macroGlobalVietnam:
      'Lợi suất trái phiếu Chính phủ Mỹ kỳ hạn 10 năm đi ngang quanh 4.28% giúp áp lực tỷ giá USD/VND hạ nhiệt nhẹ. Trong nước, tín dụng hệ thống tính đến trung tuần tháng 11 tiếp tục cải thiện ở nhóm ngân hàng bán lẻ và doanh nghiệp vừa.',
    vnIndexVn30Analysis:
      'VN-Index đóng cửa ở mức 1.268,45 điểm (+9,82 điểm), lấy lại hoàn toàn đường MA20 ngày. VN30 tăng +0,86% nhờ sức kéo từ nhóm cổ phiếu ngân hàng và bán lẻ, xác nhận xu hướng ngắn hạn chuyển sang cân bằng tích cực.',
    liquidityBreadthAnalysis:
      'Giá trị khớp lệnh trên HSX đạt 18.450 tỷ đồng, tăng 12% so với bình quân 5 phiên gần nhất. Độ rộng thị trường nghiêng về phe mua với 238 mã tăng so với 162 mã giảm, dòng tiền lan tỏa tốt hơn trong phiên chiều.',
    sectorFlowForeignAnalysis:
      'Dòng tiền tập trung rõ rệt vào Ngân hàng (+1,4% toàn ngành), Công nghệ (+1,1%) và Thép giữ nhịp ổn định. Khối ngoại bán ròng nhẹ -145 tỷ đồng, thu hẹp đáng kể so với chuỗi bán ròng đầu tuần.',
    supportResistanceNote:
      'Vùng hỗ trợ gần 1.250–1.255 điểm tiếp tục đóng vai trò bệ đỡ tin cậy. Vùng kháng cự ngắn hạn 1.280–1.288 điểm là khu vực cần thanh khoản xác nhận trên 20.000 tỷ đồng để bứt phá.',
    positiveScenario: {
      title: 'Kịch bản tích cực: Bứt phá vùng 1.275',
      triggerCondition: 'VN-Index mở rộng đà tăng vượt 1.275 điểm kèm thanh khoản khớp lệnh > 20.000 tỷ VND',
      targetZone: '1.288 – 1.295 điểm',
      actionPlan: 'Nâng tỷ trọng các cổ phiếu đang giữ nền giá khỏe trong danh mục như OCB và FPT.',
    },
    negativeScenario: {
      title: 'Kịch bản tiêu cực: Rũ bỏ kiểm định 1.250',
      triggerCondition: 'Áp lực chốt lời xuất hiện tại vùng 1.275 khiến chỉ số đóng cửa dưới 1.258 điểm',
      targetZone: '1.245 – 1.250 điểm',
      actionPlan: 'Hạ bớt margin ngắn hạn, ưu tiên giữ tỷ trọng tiền mặt tối thiểu 30% chờ cân bằng.',
    },
    tradingStrategy:
      'Duy trì tỷ trọng cổ phiếu mục tiêu 65–70%. Không mua đuổi khi chỉ số tiến sát 1.280 điểm; ưu tiên giải ngân từng phần ở các nhịp rung lắc tại cổ phiếu có điểm mua tối ưu và tỷ lệ Rủi ro/Lợi nhuận tốt.',
    recommendationReviewNote:
      'OCB vận động sát vùng mua tối ưu 10.20–10.60 với nền tích lũy chặt; HPG đã đạt giá mục tiêu 29.00 và duy trì sức mạnh; FPT hồi phục từ vùng hỗ trợ 95.00.',
    upcomingEvents: '',
    weeklyPerformanceNote: '',
    linkedRecommendationIds: ['rec-ocb-202611', 'rec-hpg-202611', 'rec-fpt-202611'],
    scenarioVerification: {
      status: 'UNVERIFIED',
    },
  },
  {
    id: 'insight-weekly-20261115',
    type: 'WEEKLY_OUTLOOK',
    title: 'Weekly Outlook Tuần 46: Tái tích lũy quanh 1.250–1.280, chọn lọc cổ phiếu quý 4',
    summary:
      'Tổng kết tuần giao dịch với nhịp kiểm định thành công vùng hỗ trợ 1.250 điểm và định hướng phân bổ vốn vào nhóm Ngân hàng, Thép đầu tư công và Bất động sản khu dân cư.',
    publishStatus: 'PUBLISHED',
    sessionDate: '2026-11-15',
    scheduledWindow: 'Cuối tuần',
    dataCutoffTime: '15:00 · 15/11/2026 (Chốt tuần)',
    dataSessionTag: 'CUOI_TUAN',
    dataSource: 'HSX / HNX / Thống kê Hoàng Dự',
    author: 'Hoàng Dự',
    authorRole: 'Giám đốc Tư vấn Đầu tư',
    createdAt: '2026-11-15T09:00:00.000Z',
    indexSnapshot: {
      vnIndex: 1258.63,
      vnIndexChange: 14.20,
      vnIndexChangePct: 1.14,
      vn30: 1322.70,
      vn30Change: 16.10,
      vn30ChangePct: 1.23,
      totalLiquidityBillionVnd: 17120,
      advancersCount: 256,
      declinersCount: 148,
      unchangedCount: 58,
      foreignNetBillionVnd: -480,
      supportZones: '1.245 – 1.255',
      resistanceZones: '1.280 – 1.295',
    },
    macroGlobalVietnam:
      'Lạm phát Mỹ (CPI) khớp dự báo thị trường giúp kỳ vọng lãi suất ổn định hơn. Tại Việt Nam, giải ngân vốn đầu tư công tăng tốc trong hai tháng cuối năm tiếp tục hỗ trợ nhóm vật liệu xây dựng và ngân hàng thương mại.',
    vnIndexVn30Analysis:
      'Khung tuần ghi nhận nến rút chân tích cực tại MA20 tuần, VN-Index tăng +1,14% và VN30 dẫn dắt với mức tăng +1,23%. Cấu trúc đáy sau cao hơn đáy trước vẫn được bảo toàn.',
    liquidityBreadthAnalysis:
      'Thanh khoản bình quân tuần đạt 17.120 tỷ đồng/phiên, cải thiện dần về cuối tuần cho thấy lực bán giá thấp đã suy yếu rõ rệt.',
    sectorFlowForeignAnalysis:
      'Dòng tiền theo tuần ghi nhận sự luân chuyển lành mạnh giữa Ngân hàng, Thép và Bất động sản có dự án mở bán thực tế. Khối ngoại vẫn bán ròng 480 tỷ cả tuần nhưng cường độ giảm 40% so với tuần trước.',
    supportResistanceNote:
      'Hỗ trợ chiến lược tuần tại 1.245–1.255 điểm; vùng kháng cự quan trọng 1.280–1.295 điểm.',
    positiveScenario: {
      title: 'Kịch bản tích cực: Mở rộng sóng hồi về 1.290',
      triggerCondition: 'VN-Index giữ vững trên 1.260 và dòng tiền ngân hàng – công nghệ lan tỏa đồng thuận',
      targetZone: '1.285 – 1.295 điểm',
      actionPlan: 'Duy trì nắm giữ cổ phiếu dẫn dắt và nâng mức chặn lãi theo xu hướng.',
    },
    negativeScenario: {
      title: 'Kịch bản tiêu cực: Điều chỉnh về biên dưới hộp giá',
      triggerCondition: 'Khối ngoại bán ròng đột biến > 800 tỷ/phiên khiến VN-Index thủng 1.245',
      targetZone: '1.225 – 1.235 điểm',
      actionPlan: 'Thu gọn danh mục về dưới 40% cổ phiếu, tuyệt đối tuân thủ giá cắt lỗ.',
    },
    tradingStrategy:
      'Chiến lược trọng tâm tuần mới là giao dịch theo biên độ chọn lọc: giải ngân có kỷ luật ở vùng hỗ trợ kỹ thuật, tránh phân bổ dàn trải quá 5 mã trong danh mục.',
    recommendationReviewNote:
      'Các khuyến nghị HPG và MBB hoàn thành mục tiêu chốt lời; NLG giữ nhịp tăng ổn định +4,3%; VCB đã thực thi cắt lỗ đúng kỷ luật để bảo toàn vốn.',
    upcomingEvents:
      'Thứ 4: Đáo hạn hợp đồng tương lai VN30 tháng 11. Thứ 5: Công bố số liệu PMI sản xuất và cập nhật tiến độ giải ngân đầu tư công.',
    weeklyPerformanceNote:
      'Hiệu suất hệ thống tiếp tục duy trì kỷ luật chốt lời/cắt lỗ rõ ràng, tỷ lệ thành công giữ ở mức cao nhờ loại bỏ sớm các vị thế vi phạm ngưỡng hỗ trợ.',
    linkedRecommendationIds: ['rec-hpg-202611', 'rec-nlg-202610', 'rec-ocb-202611'],
    scenarioVerification: {
      status: 'POSITIVE_HIT',
      actualCloseIndex: 1268.45,
      actualIndexChangePct: 0.78,
      actualSummary:
        'Phiên đầu tuần 17/11 VN-Index giữ vững trên 1.260 và bứt lên 1.268,45 điểm với sự đồng thuận của nhóm Ngân hàng – Công nghệ.',
      verifiedAt: '2026-11-17T08:30:00.000Z',
    },
  },
  {
    id: 'insight-morning-20261117',
    type: 'MORNING_BRIEF',
    title: 'Morning Brief 17/11: Chứng khoán Mỹ ổn định, VN-Index chờ lực cầu vùng 1.258',
    summary:
      'Thị trường quốc tế diễn biến cân bằng, giá dầu Brent giữ dưới 73 USD/thùng hỗ trợ tâm lý đầu phiên. Theo dõi khả năng hấp thụ cung tại vùng 1.260–1.265.',
    publishStatus: 'PUBLISHED',
    sessionDate: '2026-11-17',
    scheduledWindow: '07:30–08:45',
    dataCutoffTime: '08:15 · 17/11/2026',
    dataSessionTag: 'TRUOC_PHIEN',
    dataSource: 'Bloomberg / TradingView / VNDirect',
    author: 'Hoàng Dự',
    authorRole: 'Giám đốc Tư vấn Đầu tư',
    createdAt: '2026-11-17T01:15:00.000Z',
    indexSnapshot: {
      vnIndex: 1258.63,
      vnIndexChange: 4.12,
      vnIndexChangePct: 0.33,
      vn30: 1322.70,
      vn30Change: 5.05,
      vn30ChangePct: 0.38,
      supportZones: '1.248 – 1.255',
      resistanceZones: '1.272 – 1.280',
    },
    macroGlobalVietnam:
      'S&P 500 tăng nhẹ +0,35%, chỉ số DXY hạ về 105.6 điểm, lợi suất TPCP Mỹ 10Y ở mức 4.28%. Giá vàng thế giới ổn định quanh 2.585 USD/oz, dầu Brent giao dịch 72.1 USD/thùng.',
    vnIndexVn30Analysis:
      'Trạng thái mở cửa dự kiến kiểm định quanh tham chiếu 1.258 điểm. VN30 đang tích lũy hẹp với kỳ vọng nhóm Ngân hàng tầm trung giữ nhịp cho thị trường chung.',
    liquidityBreadthAnalysis: '',
    sectorFlowForeignAnalysis: '',
    supportResistanceNote:
      'Hỗ trợ trong ngày: 1.248–1.255 điểm. Kháng cự gần: 1.272–1.280 điểm.',
    positiveScenario: {
      title: 'Kịch bản tích cực: Hấp thụ cung và vượt 1.265',
      triggerCondition: 'Lực cầu đầu phiên sáng nâng thanh khoản cao hơn cùng thời điểm phiên trước > 15%',
      targetZone: '1.272 – 1.278 điểm',
      actionPlan: 'Canh giải ngân từng phần vào các mã trong vùng mua như OCB, FPT.',
    },
    negativeScenario: {
      title: 'Kịch bản tiêu cực: Lùi về kiểm định 1.250',
      triggerCondition: 'Cung giá thấp gia tăng từ nhóm bất động sản và chứng khoán sau 10:00',
      targetZone: '1.248 – 1.252 điểm',
      actionPlan: 'Quan sát phản ứng tại 1.250 điểm, chưa vội mở vị thế mới nếu thanh khoản yếu.',
    },
    tradingStrategy:
      'Ưu tiên quan sát 30 phút đầu phiên để đánh giá độ rộng dòng tiền. Chỉ mở vị thế mới tại vùng giá khuyến nghị và tuân thủ giới hạn rủi ro dưới 6% mỗi lệnh.',
    recommendationReviewNote: '',
    upcomingEvents:
      '20:30 tối nay (giờ VN): Công bố dữ liệu nhà ở mới tại Mỹ và phát biểu của thành viên Fed.',
    weeklyPerformanceNote: '',
    linkedRecommendationIds: ['rec-ocb-202611', 'rec-fpt-202611'],
    scenarioVerification: {
      status: 'POSITIVE_HIT',
      actualCloseIndex: 1268.45,
      actualIndexChangePct: 0.78,
      actualSummary:
        'Kết phiên 17/11 VN-Index đạt 1.268,45 điểm với thanh khoản cải thiện +12% và nhóm Ngân hàng giữ nhịp tích cực.',
      verifiedAt: '2026-11-17T08:25:00.000Z',
    },
  },
  {
    id: 'insight-midday-20261117',
    type: 'MIDDAY_PULSE',
    title: 'Midday Pulse 17/11: Phiên sáng giằng co nhẹ, Ngân hàng giữ sắc xanh nâng đỡ chỉ số',
    summary:
      'Kết thúc phiên sáng (số liệu tạm tính), VN-Index tăng nhẹ nhờ lực đỡ tại cổ phiếu ngân hàng tầm trung trong khi thanh khoản duy trì ở mức trung bình khá.',
    publishStatus: 'PUBLISHED',
    sessionDate: '2026-11-17',
    scheduledWindow: '11:30–12:30',
    dataCutoffTime: '11:30 · 17/11/2026 (Tạm chốt phiên sáng)',
    dataSessionTag: 'TRONG_PHIEN',
    dataSource: 'HSX Intraday / FiinTrade',
    author: 'Hoàng Dự',
    authorRole: 'Giám đốc Tư vấn Đầu tư',
    createdAt: '2026-11-17T04:45:00.000Z',
    indexSnapshot: {
      vnIndex: 1262.18,
      vnIndexChange: 3.55,
      vnIndexChangePct: 0.28,
      vn30: 1326.85,
      vn30Change: 4.15,
      vn30ChangePct: 0.31,
      totalLiquidityBillionVnd: 8420,
      advancersCount: 204,
      declinersCount: 171,
      unchangedCount: 72,
      foreignNetBillionVnd: -62,
      supportZones: '1.254 – 1.258',
      resistanceZones: '1.270 – 1.275',
    },
    macroGlobalVietnam: '',
    vnIndexVn30Analysis:
      'Tạm dừng phiên sáng tại 1.262,18 điểm (+3,55 điểm). VN30 giữ sắc xanh nhẹ với độ phân hóa rõ rệt giữa nhóm Ngân hàng và nhóm Bất động sản.',
    liquidityBreadthAnalysis:
      'Thanh khoản khớp lệnh phiên sáng đạt 8.420 tỷ đồng (chỉ mang tính tạm tính nửa phiên), số mã tăng chiếm ưu thế nhẹ 204/171.',
    sectorFlowForeignAnalysis:
      'Nhóm Ngân hàng hút tiền tốt nhất buổi sáng; Công nghệ giao dịch ổn định quanh tham chiếu. Khối ngoại bán ròng nhẹ 62 tỷ đồng.',
    supportResistanceNote:
      'Phiên chiều cần giữ vững 1.258 điểm để duy trì đà tiến lên vùng kháng cự 1.270–1.275.',
    positiveScenario: {
      title: 'Kịch bản phiên chiều: Tăng tốc khi dòng tiền vào thêm',
      triggerCondition: 'Thanh khoản phiên chiều vượt 10.000 tỷ đồng và nhóm tài chính lan tỏa',
      targetZone: '1.268 – 1.275 điểm',
      actionPlan: 'Nắm giữ vị thế sẵn có, theo dõi điểm bứt phá của OCB.',
    },
    negativeScenario: {
      title: 'Kịch bản phiên chiều: Suy yếu về tham chiếu',
      triggerCondition: 'Lực cầu suy giảm đầu giờ chiều, áp lực bán gia tăng sau 14:00',
      targetZone: '1.254 – 1.258 điểm',
      actionPlan: 'Không gia tăng tỷ trọng trong phiên chiều nếu độ rộng đảo chiều.',
    },
    tradingStrategy:
      'Giữ kỷ luật vị thế đã mở, chờ xác nhận đóng cửa phiên chiều trước khi nâng tỷ trọng mới.',
    recommendationReviewNote:
      'OCB tăng nhẹ +0,7% lên 10.55; FPT giao dịch hẹp quanh 95.20 với thanh khoản tiết giảm.',
    upcomingEvents: '',
    weeklyPerformanceNote: '',
    linkedRecommendationIds: ['rec-ocb-202611', 'rec-fpt-202611'],
    scenarioVerification: {
      status: 'UNVERIFIED',
    },
  },
];
