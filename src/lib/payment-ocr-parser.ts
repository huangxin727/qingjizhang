export interface ParsedPaymentOcr {
  amountYuan: number | null;
  type: "expense" | "income";
  accountHint: string;
  categoryHint: string;
  merchant: string;
}

export interface ParsedPaymentCard extends ParsedPaymentOcr {
  amountYuan: number;
  label: string;
}

const CATEGORY_RULES: Array<{ category: string; keywords: string[] }> = [
  {
    category: "餐饮",
    keywords: [
      "餐饮", "餐饮美食", "食品酒水", "饭店", "餐厅", "面馆", "小吃", "火锅", "烧烤", "食堂", "快餐", "美食", "聚餐", "晚餐", "午餐", "早餐", "夜宵",
      "咖啡", "瑞幸", "星巴克", "库迪", "Manner", "奶茶", "喜茶", "霸王茶姬", "蜜雪", "奈雪", "茶百道", "古茗", "茶颜悦色", "一点点", "沪上阿姨", "书亦", "益禾堂",
      "麦当劳", "肯德基", "汉堡", "必胜客", "塔斯汀", "华莱士", "萨莉亚", "海底捞", "杨国福", "张亮", "麻辣烫", "米线", "粉面", "饺子", "包子", "烧腊", "煲仔", "甜品", "蛋糕", "饮品", "鲜奶", "酸奶", "水果", "百果园", "零食", "零食很忙", "好想来", "赵一鸣", "良品铺子", "绝味", "周黑鸭",
      "外卖", "美团", "饿了么", "淘宝闪购", "大众点评", "盒马", "叮咚", "朴朴", "小象超市", "全家", "罗森", "7-11", "美宜佳", "便利店", "烘焙", "面包",
    ],
  },
  {
    category: "交通",
    keywords: [
      "交通出行", "出行", "乘车码", "滴滴", "打车", "出租车", "网约车", "顺风车", "高德", "曹操出行", "T3出行", "嘀嗒", "花小猪", "如祺", "享道",
      "地铁", "公交", "通卡", "交通卡", "羊城通", "岭南通", "一卡通", "12306", "铁路", "火车", "高铁", "动车", "航空", "机票", "南航", "国航", "东航",
      "加油", "中石化", "中石油", "停车", "泊车", "洗车", "高速", "ETC", "充电", "特来电", "星星充电", "单车", "哈啰", "青桔",
    ],
  },
  {
    category: "购物",
    keywords: [
      "服饰装扮", "数码电器", "美容美发", "淘宝", "天猫", "京东", "拼多多", "唯品会", "得物", "抖音", "小红书", "闲鱼", "1688", "网易严选", "小米", "华为", "Apple", "苹果",
      "超市", "沃尔玛", "山姆", "永辉", "大润发", "屈臣氏", "名创优品", "无印良品", "优衣库", "迪卡侬", "泡泡玛特", "丝芙兰", "百货", "商城", "服饰", "鞋",
    ],
  },
  {
    category: "日用",
    keywords: [
      "日用百货", "生活日用", "日用", "家居家装", "母婴亲子", "宠物",
      "理发", "美发", "洗衣", "干洗", "快递", "顺丰", "菜鸟", "中通", "圆通", "申通", "韵达", "极兔", "丰巢", "打印", "复印",
    ],
  },
  {
    category: "居住",
    keywords: [
      "住房物业", "房租", "租房", "自如", "链家", "贝壳", "物业", "水费", "电费", "水电", "燃气", "天然气", "供暖", "宽带",
      "话费", "流量", "充值缴费", "国家电网", "南方电网", "中国移动", "中国联通", "中国电信",
    ],
  },
  {
    category: "医疗",
    keywords: [
      "医疗健康", "医院", "药房", "药店", "诊所", "门诊", "口腔", "牙科", "体检", "挂号", "医保", "医疗", "大药房",
      "美团买药", "京东健康", "阿里健康", "老百姓大药房", "益丰", "大参林", "海王星辰", "一心堂",
    ],
  },
  {
    category: "娱乐",
    keywords: [
      "文体娱乐", "休闲玩乐", "运动户外", "电影", "影院", "影城", "猫眼", "淘票票", "KTV", "剧本杀", "密室", "台球", "网吧", "网咖",
      "健身", "游泳", "羽毛球", "温泉", "按摩", "足浴", "SPA", "门票", "景区",
      "酒店", "民宿", "华住", "全季", "亚朵", "如家", "汉庭", "携程", "飞猪", "去哪儿",
      "Steam", "游戏", "会员", "腾讯视频", "爱奇艺", "优酷", "芒果TV", "哔哩哔哩", "网易云", "QQ音乐", "百度网盘", "iCloud",
    ],
  },
  {
    category: "学习",
    keywords: ["教育培训", "书店", "图书", "微信读书", "樊登", "知乎", "课程", "培训", "教育", "考试", "报名", "学费", "驾校", "极客", "得到", "文具"],
  },
  {
    category: "人情",
    keywords: ["人情往来", "亲友代付", "发红包", "礼金", "份子钱", "送礼", "花店", "鲜花"],
  },
];

const BOILERPLATE_LINES = new Set([
  "支付成功",
  "付款成功",
  "交易成功",
  "收款成功",
  "转入成功",
  "转出成功",
  "还款成功",
  "退款成功",
  "完成",
  "返回商家",
  "微信支付",
  "支付宝",
  "付款方式",
  "支付方式",
  "扣款方式",
  "收款方",
  "当前状态",
  "支付时间",
  "交易单号",
  "商户单号",
  "账单详情",
  "账单服务",
  "查看账单",
  "全部账单",
  "开发票",
  "领优惠",
  "摇优惠",
  "全部",
  "扫",
  "商品",
  "商户全称",
  "收单机构",
  "支付说明",
  "转入说明",
  "扣费凭证",
  "微信支付凭证",
  "通过零钱扣款",
  "使用零钱支付",
  "交易详情",
  "我的账单",
  "支付服务",
  "管理扣费项目",
  "支付助手",
  "支付消息",
  "服务消息",
  "大额消费",
  "自动扣款",
  "花呗付款",
  "分期付款",
  "查看详情",
  "查看详情 >",
  "账单分类",
  "商品说明",
  "创建时间",
  "对方账户",
  "订单号",
  "蚂蚁森林",
  "蚂蚁积分",
  "付款详情",
  "账单",
]);

const PAYMENT_CONTEXT_PATTERN =
  /(支付|付款|收款|账单|交易|消费|转账|实付|应付|零钱|微信|支付宝|花呗|余额宝|账户余额|蚂蚁|银行|信用卡|储蓄卡|群收款|财付通|订单|收款方|商户|凭证|退款|红包)/;

const NON_MONETARY_LINE_PATTERN =
  /(%|KB|MB|GB|TB|km|公里|米|℃|°|评分|星|版本|iOS|Android|http|www\.|\.com|\.cn|\d+\.\d+\.\d+)/i;

function normalizeText(input: string): string {
  const base = input
    // Normalize typographic minus / dash variants to ASCII '-'
    .replace(/[\u2212\u2013\u2014\u2012\u2015\uFF0D]/g, "-")
    // Normalize full-width digits and dot
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/．/g, ".")
    // Fix stray spaces around decimal dot like "1 . 00" or "1. 00"
    .replace(/(\d)\s*\.\s*(\d{1,2})(?!\d)/g, "$1.$2")
    // Fix OCR misreading decimal dot as comma on currency lines like "¥ 47,34"
    .replace(/([¥￥]\s*[-+]?\s*[0-9]{1,5}),([0-9]{2})(?!\d)/g, "$1.$2");

  // Only normalize OCR misreads of '¥' (Y, V, 羊, 半, *) when the screen actually has payment context
  if (PAYMENT_CONTEXT_PATTERN.test(base)) {
    return base.replace(
      /(^|[\s:：])([YV羊半*])\s*([0-9]{1,7}(?:,[0-9]{3})*\.[0-9]{1,2})(?!\d)/g,
      "$1¥$3"
    );
  }
  return base;
}

const AMOUNT_REGEX_YUAN = /[¥￥]\s*[-+]?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/;
const SKIP_AMOUNT_LINE_PATTERN =
  /(优惠|立减|满减|折扣|原价|红包|抵扣|免减|商品总价|订单总额|总计|共\s*[¥￥]|均摊为|待付金额|待支付|支出\s*[¥￥]|收入\s*[¥￥]|本月支出|统计支出|较上月|较去年|总支出|总收入|最高立减|立享|返现|积分|能量|花呗分期|免息)/;
const ACTUAL_PAID_PATTERN =
  /(?:已支付|实付款|实付金额|实际支付|实付)\s*[:：]?\s*[¥￥]?\s*[-+]?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/;
const PER_SHARE_PATTERN =
  /(?:本人应付|每份金额|每人应付)\s*[:：]?\s*[¥￥]?\s*[-+]?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/;

function extractAmountYuan(lines: string[], hasPaymentCtx?: boolean): number | null {
  const full = lines.join("\n");
  const isPaymentPage = hasPaymentCtx ?? PAYMENT_CONTEXT_PATTERN.test(full);

  // Pass 0a: Explicit actual-paid amount ("已支付¥205.44", "实付 ¥39.90")
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(ACTUAL_PAID_PATTERN);
    if (m) {
      const val = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) return val;
    }
    if (/^(?:已支付|实付款|实付金额|实际支付|实付)$/.test(line) && lines[i + 1]) {
      const nextMatch = lines[i + 1].match(
        /^[¥￥]?\s*[-+]?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)\s*元?$/
      );
      if (nextMatch) {
        const val = Number(nextMatch[1].replace(/,/g, ""));
        if (Number.isFinite(val) && val > 0) return val;
      }
    }
  }

  // Pass 0b: Per-person / split share amount ("每份金额¥205.44", "本人应付¥205.44")
  for (const line of lines) {
    const m = line.match(PER_SHARE_PATTERN);
    if (m) {
      const val = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }

  // Pass 1: Explicit ¥ / ￥ prefixed amounts (ignoring discount & group-total lines)
  for (const line of lines) {
    if (SKIP_AMOUNT_LINE_PATTERN.test(line)) continue;
    const m = line.match(AMOUNT_REGEX_YUAN);
    if (m) {
      const val = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }

  // Guard: without any payment context AND without ¥/￥, never guess bare numbers as money
  if (!isPaymentPage) {
    return null;
  }

  // Pass 2: Standalone signed or decimal monetary line like "-9.90", "- 9.90", "38.50", "38.50元"
  for (const line of lines) {
    if (SKIP_AMOUNT_LINE_PATTERN.test(line)) continue;
    if (NON_MONETARY_LINE_PATTERN.test(line)) continue;
    if (line.includes(":") || line.includes("：") || line.includes("%")) continue;
    const m = line.match(/^[-+]?\s*([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{1,2})\s*元?$/);
    if (m) {
      const val = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }

  // Pass 3: Inline decimal amount on verified payment pages (tolerant of any WeChatSans '¥' OCR misread like 丰4.00 / £1.00 / #4.00)
  for (const line of lines) {
    if (SKIP_AMOUNT_LINE_PATTERN.test(line)) continue;
    if (NON_MONETARY_LINE_PATTERN.test(line)) continue;
    if (/^\d{4}[-/年]/.test(line)) continue;
    const m = line.match(/(?:^|[^\d.])([0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2})(?:\s*元|\b|$)/);
    if (m) {
      const val = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }

  // Pass 4: Any "XX元" pattern (only on payment-context pages)
  for (const line of lines) {
    if (SKIP_AMOUNT_LINE_PATTERN.test(line)) continue;
    if (NON_MONETARY_LINE_PATTERN.test(line)) continue;
    const m = line.match(/([0-9]{1,6}(?:\.[0-9]{1,2})?)\s*元/);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > 0) return val;
    }
  }

  return null;
}

function classifyAccountText(text: string): string {
  if (/信用卡|贷记卡|白条/.test(text)) return "信用卡";
  if (
    /储蓄卡|储畜卡|储蓄|借记卡|银行|招商|工商|建设|农业|中国银行|交通银行|邮储|中信|浦发|民生|兴业|平安|光大|广发|华夏|云闪付|Apple\s*Pay/i.test(
      text
    )
  ) {
    return "银行卡";
  }
  if (/零钱通|零钱|微信/.test(text)) return "微信";
  if (/余额宝|账户余额|花呗|支付宝|小荷包|亲情卡|蚂蚁/.test(text)) return "支付宝";
  return "";
}

function detectAccountHint(lines: string[]): string {
  // Phase 1: Explicit payment-method line has highest priority
  // e.g. "付款方式 招商银行储蓄卡(6083)", "支付方式 零钱通", "通过零钱扣款", "使用零钱支付"
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const inlineMethod = line.match(
      /^(?:付款方式|支付方式|扣款方式|交易方式|支付渠道)[:：\s]+(.+)$/
    );
    if (inlineMethod && inlineMethod[1]) {
      const hit = classifyAccountText(inlineMethod[1]);
      if (hit) return hit;
    }
    if (/^(?:付款方式|支付方式|扣款方式|交易方式|支付渠道)$/.test(line) && lines[i + 1]) {
      const hit = classifyAccountText(lines[i + 1]);
      if (hit) return hit;
    }
    const viaMatch = line.match(/(?:使用|通过)\s*(.+?)\s*(?:支付|扣款|付款)/);
    if (viaMatch && viaMatch[1]) {
      const hit = classifyAccountText(viaMatch[1]);
      if (hit) return hit;
    }
  }

  // Phase 2: Card-level fallback when no explicit payment-method line is present
  const fullText = lines.join("\n");
  if (/信用卡|贷记卡/.test(fullText)) return "信用卡";
  if (
    /储蓄卡|借记卡|招商银行|工商银行|建设银行|农业银行|中国银行|交通银行|邮储银行|中信银行|浦发银行|民生银行|兴业银行|平安银行|光大银行|广发银行/.test(
      fullText
    )
  ) {
    return "银行卡";
  }
  if (/支付宝|花呗|余额宝|账户余额|蚂蚁|芝麻|亲情卡|小荷包|支付助手|支付消息|账单分类|商品说明|对方账户/.test(fullText)) {
    return "支付宝";
  }
  if (/微信支付|零钱通|零钱|财付通|群收款/.test(fullText)) return "微信";
  if (/支付成功[\s\S]*完成/.test(fullText)) return "微信";
  if (/银行/.test(fullText)) return "银行卡";
  return "";
}

function detectGlobalAppAccountHint(fullText: string): string {
  if (/支付宝|支付助手|支付消息|蚂蚁|账单分类/.test(fullText)) return "支付宝";
  if (/微信支付|服务通知|财付通|我的账单[\s\S]*支付服务/.test(fullText)) return "微信";
  return "";
}

function isStatusBarOrNoise(line: string): boolean {
  if (line.length < 2 || line.length > 36) return true;
  if (BOILERPLATE_LINES.has(line)) return true;
  if (isChatTimestampDivider(line)) return true;
  if (/^[¥￥\-+]?\s*[0-9.,]+(?:\s*元)?$/.test(line)) return true;
  if (/^\d{1,2}:\d{2}/.test(line)) return true;
  if (/^\d{4}[-/年]\d{1,2}/.test(line)) return true;
  if (/^\d+月统计支出/.test(line)) return true;
  // iOS status bar noise: "!! 5GA 66", "5G 80%", "LTE", "Wi-Fi", etc.
  if (/(?:5GA|5G|4G|3G|LTE|Wi-?Fi)/i.test(line)) return true;
  if (/^[!！:：·•.|/\\\s\dA-Za-z%]+$/.test(line) && !/[A-Za-z]{4,}/.test(line)) return true;
  if (/^(已优惠|立减|支付方式|付款方式|扣款方式|转入说明|查看详情|使用|通过|本服务由|对订单|在此商户|发起群|申请电子|本月支出)/i.test(line)) return true;
  if (/微信支付|支付宝|银行卡|储蓄卡|信用卡|零钱/.test(line)) return true;
  return false;
}

function findAmountLineIndex(lines: string[]): number {
  for (let i = 0; i < lines.length; i++) {
    if (ACTUAL_PAID_PATTERN.test(lines[i])) return i;
  }
  for (let i = 0; i < lines.length; i++) {
    if (PER_SHARE_PATTERN.test(lines[i])) return i;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SKIP_AMOUNT_LINE_PATTERN.test(line)) continue;
    if (AMOUNT_REGEX_YUAN.test(line)) return i;
    if (!line.includes(":") && !line.includes("：") && !line.includes("%")) {
      if (/^[-+]?\s*[0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{1,2}\s*元?$/.test(line)) return i;
    }
  }
  return -1;
}

function extractMerchant(lines: string[]): string {
  // Pass 1: Explicit labeled line like "收款方：瑞幸咖啡", "商品说明 瑞幸咖啡生椰拿铁"
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const inline = line.match(/^(?:收款方|付款给|商家|商户名称|商品说明|对方账户)[:：\s]+(.+)$/);
    if (inline && inline[1].trim().length >= 2) {
      return inline[1].trim().slice(0, 40);
    }
    if (/^(?:收款方|付款给|商品说明|商户名称)$/.test(line) && lines[i + 1]) {
      const next = lines[i + 1].trim();
      if (!isStatusBarOrNoise(next)) {
        return next.slice(0, 40);
      }
    }
  }

  // Pass 2: Line immediately above the detected amount (WeChat / Alipay standard layout)
  const amountIdx = findAmountLineIndex(lines);
  if (amountIdx > 0) {
    for (let j = amountIdx - 1; j >= Math.max(0, amountIdx - 3); j--) {
      const cleaned = stripTrailingTimestamp(lines[j])
        .replace(/^(\S{2,8})\s+\1$/, "$1")
        .trim();
      if (cleaned && !isStatusBarOrNoise(cleaned)) {
        return cleaned.slice(0, 40);
      }
    }
  }

  // Pass 3: Fallback to first clean meaningful line
  for (const line of lines) {
    const cleaned = stripTrailingTimestamp(line)
      .replace(/^(\S{2,8})\s+\1$/, "$1")
      .trim();
    if (cleaned && !isStatusBarOrNoise(cleaned)) {
      return cleaned.slice(0, 40);
    }
  }

  return "";
}

function matchExpenseCategory(text: string): string | null {
  const lower = text.toLowerCase();
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      return rule.category;
    }
  }
  return null;
}

function inferCategory(lines: string[], merchant: string, type: "expense" | "income"): string {
  const fullText = lines.join("\n");
  if (type === "income") {
    if (/工资|薪资|发薪/.test(fullText)) return "工资";
    if (/奖金|年终奖|分红/.test(fullText)) return "奖金";
    if (/退款|退回|报销/.test(fullText)) return "退款/报销";
    if (/理财|收益|利息|余额宝收益/.test(fullText)) return "理财";
    return "其他收入";
  }

  // Priority 1: Explicit "账单分类" label on Alipay/WeChat bill detail pages
  for (let i = 0; i < lines.length; i++) {
    const inline = lines[i].match(/^账单分类[:：\s]+(.+)$/);
    if (inline && inline[1]) {
      const hit = matchExpenseCategory(inline[1]);
      if (hit) return hit;
    }
    if (lines[i] === "账单分类" && lines[i + 1]) {
      const hit = matchExpenseCategory(lines[i + 1]);
      if (hit) return hit;
    }
  }

  // Priority 2: Extracted merchant name (avoids pollution from payment method like 交通银行 or page chrome)
  if (merchant) {
    const merchantHit = matchExpenseCategory(merchant);
    if (merchantHit) return merchantHit;
  }

  // Priority 3: Remaining card lines excluding payment-method, bank-card, and promo/points ad banners
  const filteredLines = lines.filter(
    (l) =>
      !/^(?:付款方式|支付方式|扣款方式|交易方式|支付渠道|使用|通过|支付\.\.\.)/.test(l) &&
      !/(?:储蓄卡|储畜卡|借记卡|信用卡|银行)/.test(l) &&
      !/(?:积分|优惠券|可兑|立减|满减|领优惠|摇优惠|蚂蚁森林|能量|免费领|点击领取|免息|分期|专享|抽奖|福利)/.test(
        l
      )
  );
  const bodyHit = matchExpenseCategory(filteredLines.join("\n"));
  if (bodyHit) return bodyHit;

  return "其他支出";
}

function detectTransactionType(lines: string[]): "expense" | "income" {
  const fullText = lines.join("\n");

  // Explicit refund is always income
  if (/退款成功|已退款|退款到账/.test(fullText)) {
    return "income";
  }

  const hasNegativeSigned = lines.some(
    (l) => !SKIP_AMOUNT_LINE_PATTERN.test(l) && /^-\s*[0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2}$/.test(l)
  );
  const hasPositiveSigned = lines.some(
    (l) => !SKIP_AMOUNT_LINE_PATTERN.test(l) && /^\+\s*[0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2}$/.test(l)
  );

  if (hasNegativeSigned && !hasPositiveSigned) return "expense";
  if (hasPositiveSigned && !hasNegativeSigned) return "income";

  // Explicit outgoing payment / transfer-out signals override any ambiguous phrases like "对方已收款"
  if (
    /付款成功|支付成功|扣费凭证|扣款成功|扣款凭证|对方已收款|已付款|转出成功|转入成功|付款方式|使用.+支付|通过.+扣款/.test(
      fullText
    )
  ) {
    return "expense";
  }

  // Genuine incoming money signals (never matching "对方已收款")
  if (/收款成功|收款到账|已存入零钱|收到转账|向你转账|入账成功|已收钱|收钱码收款|二维码收款/.test(fullText)) {
    return "income";
  }

  return "expense";
}

function isChatTimestampDivider(line: string): boolean {
  // WeChat 服务通知 / 微信支付 chat stream time dividers (tolerant of missing space & fullwidth colon)
  return (
    /^(?:昨天|今天|前天|星期[一二三四五六日天]|周[一二三四五六日天])\s*\d{1,2}[:：]\d{2}$/.test(line) ||
    /^\d{1,2}月\d{1,2}日\s*\d{1,2}[:：]\d{2}$/.test(line) ||
    /^\d{4}年\d{1,2}月\d{1,2}日\s*\d{1,2}[:：]\d{2}$/.test(line) ||
    /^\d{1,2}[:：]\d{2}$/.test(line)
  );
}

function stripTrailingTimestamp(line: string): string {
  return line
    .replace(
      /\s*(?:昨天|今天|前天|星期[一二三四五六日天]|周[一二三四五六日天])\s*\d{1,2}[:：]\d{2}.*$/,
      ""
    )
    .replace(/\s*[·.…]{2,}$/, "")
    .trim();
}

function isFeedCardBoundary(line: string): boolean {
  // Even in dark mode when dim gray timestamps aren't OCR'd, these mark card boundaries in 服务通知 / 微信支付 / 支付宝支付助手
  return (
    isChatTimestampDivider(line) ||
    /^(?:微信支付|微信支付凭证|扣费凭证|付款成功通知|支付成功通知|进入小程序查看|查看账单详情|交易详情\s*>?|查看详情\s*>?|付款成功|收款到账)$/.test(
      line
    )
  );
}

/**
 * In WeChat「服务通知」or「微信支付」chat-stream screens, multiple notification cards appear vertically
 * with the newest payment card at the bottom. Slice to the bottom-most card that contains
 * a valid amount so older cards above never pollute amount, merchant, or category.
 */
function narrowToLatestNotificationCard(lines: string[]): string[] {
  const full = lines.join("\n");
  const midPageDividers = lines.filter((l, idx) => idx >= 2 && isChatTimestampDivider(l)).length;
  const isFeedScreen =
    /服务通知/.test(full) ||
    /我的账单[\s\S]*支付服务/.test(full) ||
    midPageDividers >= 1;
  if (!isFeedScreen) return lines;

  // Prefer slicing from the last timestamp divider first (cleanly keeps the whole bottom card including merchant title)
  for (let i = lines.length - 1; i >= 2; i--) {
    if (isChatTimestampDivider(lines[i])) {
      const slice = lines.slice(i + 1);
      if (slice.length > 0 && extractAmountYuan(slice) !== null) {
        return slice;
      }
    }
  }

  // Fallback when dim timestamps were dropped by OCR (e.g. dark mode): slice at card boundaries
  const boundaryIndices: number[] = [];
  for (let i = 2; i < lines.length; i++) {
    if (isFeedCardBoundary(lines[i])) {
      boundaryIndices.push(i);
    }
  }

  for (let k = boundaryIndices.length - 1; k >= 0; k--) {
    const idx = boundaryIndices[k];
    const includeBoundary = /^(?:微信支付|微信支付凭证|扣费凭证|付款成功通知|支付成功通知)$/.test(
      lines[idx]
    );
    const slice = lines.slice(includeBoundary ? idx : idx + 1);
    if (slice.length > 0 && extractAmountYuan(slice) !== null) {
      return slice;
    }
  }
  return lines;
}

function parseSingleCardLines(lines: string[], inheritedPaymentCtx?: boolean): ParsedPaymentOcr {
  const type = detectTransactionType(lines);
  const amountYuan = extractAmountYuan(lines, inheritedPaymentCtx);
  const accountHint = detectAccountHint(lines);
  const merchant = extractMerchant(lines);
  const categoryHint = inferCategory(lines, merchant, type);

  return {
    amountYuan,
    type,
    accountHint,
    categoryHint,
    merchant,
  };
}

function splitBillListRows(lines: string[]): string[][] | null {
  // Alipay / WeChat "账单" list screen: multiple standalone signed amounts like "-19.90", "+100.00"
  const signedAmountIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SKIP_AMOUNT_LINE_PATTERN.test(line)) continue;
    if (/^[-+]\s*[0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2}$/.test(line)) {
      signedAmountIndices.push(i);
    }
  }
  if (signedAmountIndices.length < 2) return null;

  const chunks: string[][] = [];
  for (let k = 0; k < signedAmountIndices.length; k++) {
    const end = signedAmountIndices[k] + 1;
    const prevEnd = k > 0 ? signedAmountIndices[k - 1] + 1 : 0;
    const start = Math.max(prevEnd, signedAmountIndices[k] - 3);
    const slice = lines.slice(start, end);
    if (slice.length > 0) chunks.push(slice);
  }
  return chunks;
}

function isCardStatusLine(line: string): boolean {
  if (/^(?:当前状态|交易状态|备注|说明)/.test(line)) return false;
  if (line.length > 24) return false;
  return /(?:^|[\s:：])(付款成功|支付成功|转入成功|转出成功|还款成功|退款成功|收款成功|交易成功)(?:$|[\s¥￥·>])/.test(
    line
  );
}

function splitChunkIfMultipleBills(chunk: string[]): string[][] {
  // Count distinct explicit ¥/￥ monetary lines (ignoring discounts/totals) in this chunk
  const amountLineIndices: number[] = [];
  for (let i = 0; i < chunk.length; i++) {
    const l = chunk[i];
    if (SKIP_AMOUNT_LINE_PATTERN.test(l)) continue;
    if (AMOUNT_REGEX_YUAN.test(l) || /^[-+]\s*[0-9]{1,6}(?:,[0-9]{3})*\.[0-9]{2}$/.test(l)) {
      amountLineIndices.push(i);
    }
  }
  if (amountLineIndices.length < 2) return [chunk];

  // Sub-split at card boundaries between the multiple amounts (handles dropped dim timestamps in feeds)
  const subBoundaries: number[] = [];
  for (let i = 1; i < chunk.length; i++) {
    if (isFeedCardBoundary(chunk[i]) || isCardStatusLine(chunk[i])) {
      subBoundaries.push(i);
    }
  }
  if (subBoundaries.length > 0) {
    const subChunks: string[][] = [];
    let cursor = 0;
    for (const idx of subBoundaries) {
      const includeBoundary =
        /^(?:微信支付|微信支付凭证|扣费凭证|付款成功通知|支付成功通知|付款成功|转入成功|收款到账)$/.test(
          chunk[idx]
        ) || isCardStatusLine(chunk[idx]);
      const splitAt = includeBoundary ? idx : idx + 1;
      if (splitAt > cursor) {
        const part = chunk.slice(cursor, splitAt);
        if (part.length > 0 && extractAmountYuan(part, true) !== null) {
          subChunks.push(part);
          cursor = splitAt;
        }
      }
    }
    if (cursor < chunk.length) {
      const tail = chunk.slice(cursor);
      if (tail.length > 0 && extractAmountYuan(tail, true) !== null) {
        subChunks.push(tail);
      }
    }
    if (subChunks.length >= 2) return subChunks;
  }

  // Last-resort split by amount anchors when even status & timestamp lines were dropped by OCR
  const starts: number[] = [0];
  for (let k = 1; k < amountLineIndices.length; k++) {
    const prevAmt = amountLineIndices[k - 1];
    const curAmt = amountLineIndices[k];
    const candidate = Math.max(prevAmt + 1, curAmt - 2);
    if (candidate > starts[starts.length - 1]) {
      starts.push(candidate);
    }
  }
  const byAmount: string[][] = [];
  for (let k = 0; k < starts.length; k++) {
    const s = starts[k];
    const e = k + 1 < starts.length ? starts[k + 1] : chunk.length;
    const part = chunk.slice(s, e);
    if (part.length > 0) byAmount.push(part);
  }
  return byAmount.length >= 2 ? byAmount : [chunk];
}

/**
 * Splits a multi-card WeChat/Alipay message feed or bill list into individual card line chunks,
 * ordered newest-first so the most recent bill is always at the top of the picker.
 */
function splitFeedCards(lines: string[]): string[][] {
  const full = lines.join("\n");

  // 1) Alipay / WeChat bill list screen (top is already newest) — even if "账单" header scrolled off
  if (!/账单详情/.test(full) && !/服务通知/.test(full) && !/支付消息/.test(full)) {
    const listChunks = splitBillListRows(lines);
    if (listChunks && listChunks.length >= 2) {
      return listChunks;
    }
  }

  function isPrevCardFooterOrHeaderLine(line: string, prevLine?: string): boolean {
    if (
      prevLine &&
      /^(?:付款方式|支付方式|扣款方式|交易方式|支付渠道|转入说明|商品说明)$/.test(prevLine)
    ) {
      return true;
    }
    return (
      /^(?:付款方式|支付方式|扣款方式|转入说明|查看详情|交易详情|大额消费|自动扣款|花呗付款|分期付款|服务消息|支付消息|\d+月统计支出|本月支出|支付\.\.\.)/.test(
        line
      ) ||
      /(?:储蓄卡|储畜卡|借记卡|信用卡|银行|零钱|余额宝-|积分|优惠券)/.test(line) ||
      /^[¥￥]/.test(line) ||
      /^\d+$/.test(line)
    );
  }

  // 2) Alipay「支付消息」feed (newest at TOP)
  // Triggered either by header OR by content signature (2+ status lines + 查看详情/付款方式 when scrolled down).
  const statusIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (isCardStatusLine(lines[i])) {
      statusIndices.push(i);
    }
  }
  const isAlipayPayMessages =
    /支付消息/.test(full) ||
    /\d+月统计支出/.test(full) ||
    /服务消息/.test(full) ||
    (statusIndices.length >= 2 &&
      (/查看详情/.test(full) || /付款方式/.test(full)) &&
      !/支付助手/.test(full) &&
      !/服务通知/.test(full) &&
      !/微信支付/.test(full));

  if (isAlipayPayMessages && statusIndices.length > 0) {
    const cardStarts: number[] = [];
    for (let k = 0; k < statusIndices.length; k++) {
      const sIdx = statusIndices[k];
      const minBound = k > 0 ? statusIndices[k - 1] + 1 : 0;
      let start = sIdx;
      // Walk up to 3 lines above status to capture [Merchant] and [Optional timestamp],
      // stopping immediately at previous card's footer (including split "付款方式" + "余额宝") or header.
      for (let j = sIdx - 1; j >= Math.max(minBound, sIdx - 3); j--) {
        if (isPrevCardFooterOrHeaderLine(lines[j], j > 0 ? lines[j - 1] : undefined)) break;
        start = j;
      }
      cardStarts.push(start);
    }
    const rawChunks: string[][] = [];
    for (let k = 0; k < cardStarts.length; k++) {
      const start = cardStarts[k];
      const end = k + 1 < cardStarts.length ? cardStarts[k + 1] : lines.length;
      const chunk = lines.slice(start, end);
      if (chunk.length > 0) rawChunks.push(chunk);
    }
    return rawChunks.flatMap((c) => splitChunkIfMultipleBills(c)); // top is already newest
  }

  // 3) Chat-style message feed (微信 服务通知 / 微信支付 / 支付宝 支付助手) — bottom is newest
  const midPageDividers = lines.filter((l, idx) => idx >= 2 && isChatTimestampDivider(l)).length;
  const isFeedScreen =
    /服务通知/.test(full) ||
    /支付助手/.test(full) ||
    /我的账单[\s\S]*支付服务/.test(full) ||
    midPageDividers >= 1;

  if (!isFeedScreen) {
    return [lines];
  }

  // Split by timestamp dividers first, then sub-split any chunk that still contains 2+ bills
  // (protects against iOS Vision OCR dropping a dim gray timestamp between two cards).
  const dividerIndices: number[] = [];
  for (let i = 2; i < lines.length; i++) {
    if (isChatTimestampDivider(lines[i])) {
      dividerIndices.push(i);
    }
  }

  if (dividerIndices.length > 0) {
    const rawChunks: string[][] = [];
    const firstChunk = lines.slice(0, dividerIndices[0]);
    if (firstChunk.length > 0) rawChunks.push(firstChunk);
    for (let k = 0; k < dividerIndices.length; k++) {
      const start = dividerIndices[k] + 1;
      const end = k + 1 < dividerIndices.length ? dividerIndices[k + 1] : lines.length;
      const chunk = lines.slice(start, end);
      if (chunk.length > 0) rawChunks.push(chunk);
    }
    const refined = rawChunks.flatMap((c) => splitChunkIfMultipleBills(c));
    return refined.reverse(); // bottom (newest) first
  }

  // Fallback for dark-mode feeds where timestamps were dropped: split at card boundaries
  const boundaryIndices: number[] = [];
  for (let i = 2; i < lines.length; i++) {
    if (isFeedCardBoundary(lines[i])) {
      boundaryIndices.push(i);
    }
  }
  if (boundaryIndices.length > 0) {
    const chunks: string[][] = [];
    const firstChunk = lines.slice(0, boundaryIndices[0]);
    if (firstChunk.length > 0) chunks.push(firstChunk);
    for (let k = 0; k < boundaryIndices.length; k++) {
      const idx = boundaryIndices[k];
      const includeBoundary = /^(?:微信支付|微信支付凭证|扣费凭证|付款成功通知|支付成功通知)$/.test(
        lines[idx]
      );
      const start = includeBoundary ? idx : idx + 1;
      const end = k + 1 < boundaryIndices.length ? boundaryIndices[k + 1] : lines.length;
      const chunk = lines.slice(start, end);
      if (chunk.length > 0) chunks.push(chunk);
    }
    return chunks.reverse();
  }

  return [lines];
}

export function parseAllPaymentOcrCards(ocrText: string): ParsedPaymentCard[] {
  const normalized = normalizeText(ocrText);
  const rawLines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const chunks = splitFeedCards(rawLines);
  const fullRaw = rawLines.join("\n");
  const globalAccountHint = detectGlobalAppAccountHint(fullRaw);
  const globalPaymentCtx = PAYMENT_CONTEXT_PATTERN.test(fullRaw);
  const results: ParsedPaymentCard[] = [];
  const usedLabels = new Set<string>();

  for (const chunk of chunks) {
    const parsed = parseSingleCardLines(chunk, globalPaymentCtx);
    if (parsed.amountYuan === null || parsed.amountYuan <= 0) continue;

    const accountHint = parsed.accountHint || globalAccountHint;
    const typeLabel = parsed.type === "income" ? "收入" : "支出";
    const desc = parsed.merchant || parsed.categoryHint;
    const accSuffix = accountHint ? `（${accountHint}）` : "";
    let label = `${typeLabel} ¥${parsed.amountYuan.toFixed(2)} · ${parsed.categoryHint}${
      desc && desc !== parsed.categoryHint ? ` · ${desc}` : ""
    }${accSuffix}`;

    // Guarantee unique label if two cards have identical amount & description
    if (usedLabels.has(label)) {
      let seq = 2;
      while (usedLabels.has(`${label} (#${seq})`)) seq++;
      label = `${label} (#${seq})`;
    }
    usedLabels.add(label);

    results.push({
      ...parsed,
      amountYuan: parsed.amountYuan,
      accountHint,
      label,
    });
  }

  return results;
}

export function parseCardFromLabel(rawLabel: string): ParsedPaymentCard | null {
  const cleaned = rawLabel.trim().replace(/\s*\(#\d+\)\s*$/, "");
  const m = cleaned.match(
    /^(支出|收入)\s*[¥￥]\s*([0-9]+(?:\.[0-9]{1,2})?)\s*·\s*(.+)$/
  );
  if (!m) return null;

  const type: "expense" | "income" = m[1] === "收入" ? "income" : "expense";
  const amountYuan = Number(m[2]);
  if (!Number.isFinite(amountYuan) || amountYuan <= 0) return null;

  let rest = m[3].trim();
  let accountHint = "";
  const accMatch = rest.match(/[（(]([^（）()]+)[）)]\s*$/);
  if (accMatch) {
    accountHint = accMatch[1].trim();
    rest = rest.slice(0, accMatch.index).trim();
  }

  const parts = rest.split(/\s*·\s*/).map((p) => p.trim()).filter(Boolean);
  const categoryHint = parts[0] || (type === "income" ? "其他收入" : "其他支出");
  const merchant = parts.slice(1).join(" · ");

  return {
    type,
    amountYuan,
    categoryHint,
    merchant,
    accountHint,
    label: rawLabel.trim(),
  };
}

export function parsePaymentOcrText(ocrText: string): ParsedPaymentOcr {
  const cards = parseAllPaymentOcrCards(ocrText);
  if (cards.length > 0) {
    const first = cards[0];
    return {
      amountYuan: first.amountYuan,
      type: first.type,
      accountHint: first.accountHint,
      categoryHint: first.categoryHint,
      merchant: first.merchant,
    };
  }
  const normalized = normalizeText(ocrText);
  const rawLines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const lines = narrowToLatestNotificationCard(rawLines);
  return parseSingleCardLines(lines);
}
