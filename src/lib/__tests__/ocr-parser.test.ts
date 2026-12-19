import { describe, it, expect } from "vitest";
import {
  parseAllPaymentOcrCards,
  parseCardFromLabel,
  parsePaymentOcrText,
} from "../payment-ocr-parser";

describe("Payment Screenshot OCR Parser", () => {
  it("parses WeChat Pay screenshot text accurately", () => {
    const sample = `
      17:30
      支付成功
      瑞幸咖啡
      ￥19.90
      已优惠 ¥3.00
      付款方式
      微信支付 零钱
      完成
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(19.9);
    expect(result.accountHint).toBe("微信");
    expect(result.merchant).toBe("瑞幸咖啡");
    expect(result.categoryHint).toBe("餐饮");
  });

  it("parses Alipay screenshot text accurately", () => {
    const sample = `
      付款成功
      收款方：滴滴出行
      ¥ 42.50
      支付宝 花呗
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(42.5);
    expect(result.accountHint).toBe("支付宝");
    expect(result.merchant).toBe("滴滴出行");
    expect(result.categoryHint).toBe("交通");
  });

  it("parses WeChat bill detail with Unicode minus sign", () => {
    const sample = `
      19:04
      !! 5GA 66
      全部账单
      扫
      广州市现磨咖啡
      −9.90
      当前状态 支付成功
      支付时间 2026年12月5日 13:23:35
      商品 商户陈治江
      支付方式 零钱通
      本服务由财付通提供
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(9.9);
    expect(result.accountHint).toBe("微信");
    expect(result.merchant).toBe("广州市现磨咖啡");
    expect(result.categoryHint).toBe("餐饮");
  });

  it("extracts personal paid amount instead of group total in WeChat group split", () => {
    const sample = `
      14:58
      已接单
      80
      黄嘉盛发起的群收款
      共¥1027.20，均摊为5份，每份金额¥205.44
      习酒+ktv+晚餐+打车（ktv来回）+椰子水
      已支付¥205.44
      1人未支付，3人已支付
      廖侨锋 待支付 ¥205.44
      陈佳欣 已支付 ¥205.44
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(205.44);
    expect(result.accountHint).toBe("微信");
    expect(result.merchant).toBe("习酒+ktv+晚餐+打车（ktv来回）+椰子水");
    expect(result.categoryHint).toBe("餐饮");
  });

  it("handles WeChat minimal transfer screen with OCR ¥ misread as Y or spaced dot", () => {
    const sample = `
      16:54
      70
      支付成功
      (**滢)
      Y1. 00
      完成
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(1);
    expect(result.accountHint).toBe("微信");
    expect(result.merchant).toBe("(**滢)");
  });

  it("picks the bottom-most latest card in WeChat 服务通知 feed screenshots", () => {
    const sample = `
      01:38
      20
      服务通知
      收款方
      交易状态 支付成功，对方已收款
      查看账单详情
      昨天 18:49
      滴滴出行 | 打车骑行公交租车代驾
      订单待支付提醒
      待付金额 28.40
      用车时间 2026-12-05 18:58:29
      进入小程序查看
      昨天 19:44
      微信支付
      微信支付凭证
      使用零钱支付
      ¥ 4.90
      账单详情
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(4.9);
    expect(result.accountHint).toBe("微信");
    expect(result.categoryHint).not.toBe("交通");
  });

  it("handles dark-mode 服务通知 even when dim timestamps are dropped by OCR", () => {
    const sample = `
      01:38
      服务通知
      滴滴出行 | 打车骑行公交租车代驾
      订单待支付提醒
      待付金额 28.40
      进入小程序查看
      微信支付
      微信支付凭证
      使用零钱支付
      ¥ 4.90
      账单详情
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(4.9);
    expect(result.accountHint).toBe("微信");
    expect(result.categoryHint).not.toBe("交通");
  });

  it("returns null on non-payment screens containing ordinary decimals, dates, or versions", () => {
    const chatOrSettingsSample = `
      12:36
      5G 80
      设置与关于
      当前周期 11.10 - 12.09
      版本 v2.19
      电池健康 98.50%
      缓存大小 12.80 MB
      今日天气 23.50℃
      评分 4.95分
      8.163.107.105
    `;
    const result = parsePaymentOcrText(chatOrSettingsSample);
    expect(result.amountYuan).toBeNull();
  });

  it("picks bottom card in WeChat Pay official account feed with single timestamp divider", () => {
    const sample = `
      02:44
      微信支付
      使用零钱支付
      ¥ 13.00
      交易详情 >
      昨天 22:36
      广州地铁 APP 过闸交易
      扣费凭证
      通过零钱扣款
      ¥ 4.00
      扣费项目 广州地铁 APP 微信免密支付
      乘车时间 2026-12-06 22:11:36
      管理扣费项目
      我的账单
      支付服务
      优惠
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(4);
    expect(result.accountHint).toBe("微信");
    expect(result.categoryHint).toBe("交通");
    expect(result.merchant).toBe("广州地铁 APP 过闸交易");
  });

  it("recovers amount when WeChatSans bold ¥ is misread as arbitrary glyph like 丰 or £", () => {
    const sample = `
      16:54
      支付成功
      (**滢)
      丰1.00
      完成
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.amountYuan).toBe(1);
    expect(result.accountHint).toBe("微信");
  });

  it("extracts all bills in a multi-card WeChat Pay feed ordered newest-first", () => {
    const sample = `
      02:44
      微信支付
      使用零钱支付
      ¥ 13.00
      交易详情 >
      昨天 22:36
      广州地铁 APP 过闸交易
      扣费凭证
      通过零钱扣款
      ¥ 4.00
      扣费项目 广州地铁 APP 微信免密支付
      乘车时间 2026-12-06 22:11:36
      管理扣费项目
      我的账单
      支付服务
      优惠
    `;
    const cards = parseAllPaymentOcrCards(sample);
    expect(cards.length).toBe(2);
    // Newest (bottom) card first
    expect(cards[0].amountYuan).toBe(4);
    expect(cards[0].categoryHint).toBe("交通");
    expect(cards[0].label).toContain("¥4.00");
    // Older (top) card second
    expect(cards[1].amountYuan).toBe(13);
    expect(cards[1].accountHint).toBe("微信");
    expect(cards[1].label).toContain("¥13.00");
  });

  it("parses Alipay payment success screen with 账户余额 and ignores promo red-packet banner", () => {
    const sample = `
      09:12
      支付成功
      19.90元
      收款方 瑞幸咖啡
      付款方式 账户余额
      蚂蚁积分 +10
      最高立减 88.00元
      完成
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(19.9);
    expect(result.accountHint).toBe("支付宝");
    expect(result.categoryHint).toBe("餐饮");
    expect(result.merchant).toBe("瑞幸咖啡");
  });

  it("parses Alipay bill detail screen using 商品说明 and 账单分类", () => {
    const sample = `
      账单详情
      山姆会员商店
      -128.50
      交易成功
      付款方式 花呗
      商品说明 山姆日常采购
      账单分类 日用百货
      创建时间 2026-12-09 09:10:00
    `;
    const result = parsePaymentOcrText(sample);
    expect(result.type).toBe("expense");
    expect(result.amountYuan).toBe(128.5);
    expect(result.accountHint).toBe("支付宝");
    expect(result.merchant).toBe("山姆日常采购");
  });

  it("extracts multiple bills from Alipay 支付助手 message feed", () => {
    const sample = `
      09:15
      支付助手
      昨天 18:30
      付款成功
      ¥4.00
      付款方式 余额宝
      收款方 广州地铁乘车码
      查看详情
      今天 08:45
      付款成功
      ¥19.90
      付款方式 花呗
      收款方 瑞幸咖啡
      查看详情
    `;
    const cards = parseAllPaymentOcrCards(sample);
    expect(cards.length).toBe(2);
    expect(cards[0].amountYuan).toBe(19.9);
    expect(cards[0].accountHint).toBe("支付宝");
    expect(cards[0].categoryHint).toBe("餐饮");
    expect(cards[1].amountYuan).toBe(4);
    expect(cards[1].accountHint).toBe("支付宝");
    expect(cards[1].categoryHint).toBe("交通");
  });

  it("extracts multiple bills from Alipay 账单 list while ignoring monthly summary totals", () => {
    const sample = `
      账单
      2026年12月
      支出 ¥328.50
      收入 ¥0.00
      瑞幸咖啡
      餐饮美食
      今天 08:45
      -19.90
      广州地铁乘车码
      交通出行
      昨天 18:30
      -4.00
    `;
    const cards = parseAllPaymentOcrCards(sample);
    expect(cards.length).toBe(2);
    expect(cards[0].amountYuan).toBe(19.9);
    expect(cards[0].categoryHint).toBe("餐饮");
    expect(cards[1].amountYuan).toBe(4);
    expect(cards[1].categoryHint).toBe("交通");
  });

  it("parses Alipay 支付消息 feed with newest-at-top, bank card payment method, and skips monthly summary", () => {
    const sample = `
      12:24
      服务消息
      支付消息
      12月统计支出
      本月支出 ¥1267.03，较上月降低 >
      1
      大额消费
      0
      自动扣款
      8
      花呗付款
      0
      分期付款
      美团
      昨天 20:31
      付款成功
      ¥ 47.34
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
      淘宝闪购
      昨天 12:48
      付款成功
      ¥ 25.90
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
      余额宝
      星期四 12:49
      转入成功
      ¥ 2898.16
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
      转入说明 余额宝-单次转入
      花呗
      星期四 09:50
      付款成功
      ¥ 1004.92
      查看详情 >
    `;
    const cards = parseAllPaymentOcrCards(sample);
    expect(cards.length).toBe(4);

    // Top card (newest): 美团 ¥47.34 via 招商银行储蓄卡 -> 银行卡 / 餐饮 / 支出
    expect(cards[0].type).toBe("expense");
    expect(cards[0].amountYuan).toBe(47.34);
    expect(cards[0].merchant).toBe("美团");
    expect(cards[0].categoryHint).toBe("餐饮");
    expect(cards[0].accountHint).toBe("银行卡");

    // Second card: 淘宝闪购 ¥25.90 via 招商银行储蓄卡 -> 银行卡 / 餐饮 / 支出
    expect(cards[1].type).toBe("expense");
    expect(cards[1].amountYuan).toBe(25.9);
    expect(cards[1].merchant).toBe("淘宝闪购");
    expect(cards[1].categoryHint).toBe("餐饮");
    expect(cards[1].accountHint).toBe("银行卡");

    // Third card: 余额宝 转入成功 ¥2898.16 -> 支出 (not income!) / 银行卡
    expect(cards[2].type).toBe("expense");
    expect(cards[2].amountYuan).toBe(2898.16);
    expect(cards[2].accountHint).toBe("银行卡");

    // Fourth card: 花呗 ¥1004.92 -> 支出 / 支付宝
    expect(cards[3].type).toBe("expense");
    expect(cards[3].amountYuan).toBe(1004.92);
    expect(cards[3].accountHint).toBe("支付宝");
  });

  it("never misclassifies WeChat 对方已收款 as income and respects explicit bank/credit payment methods", () => {
    const wechatTransferOut = `
      15:20
      微信支付
      支付成功，对方已收款
      收款方 瑞幸咖啡
      ¥ 18.00
      付款方式 交通银行储蓄卡(8821)
      查看账单详情
    `;
    const res1 = parsePaymentOcrText(wechatTransferOut);
    expect(res1.type).toBe("expense");
    expect(res1.amountYuan).toBe(18);
    expect(res1.accountHint).toBe("银行卡");
    expect(res1.categoryHint).toBe("餐饮");

    const creditCardPay = `
      付款成功
      收款方 华润万家超市
      ¥ 65.80
      付款方式 招商银行信用卡(1234)
      支付宝
    `;
    const res2 = parsePaymentOcrText(creditCardPay);
    expect(res2.type).toBe("expense");
    expect(res2.accountHint).toBe("信用卡");
    expect(res2.categoryHint).toBe("购物");
  });

  it("recovers first card in Alipay 支付消息 even when Card 1 timestamp is dropped or merged on one line", () => {
    const droppedTimestampSample = `
      12:24
      服务消息
      支付消息
      12月统计支出
      本月支出 ¥1267.03，较上月降低 >
      1 大额消费 0 自动扣款 8 花呗付款 0 分期付款
      美团
      付款成功
      ¥ 47.34
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
      淘宝闪购
      昨天 12:48
      付款成功
      ¥ 25.90
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
    `;
    const cards1 = parseAllPaymentOcrCards(droppedTimestampSample);
    expect(cards1.length).toBe(2);
    expect(cards1[0].amountYuan).toBe(47.34);
    expect(cards1[0].merchant).toBe("美团");
    expect(cards1[0].categoryHint).toBe("餐饮");
    expect(cards1[0].accountHint).toBe("银行卡");
    expect(cards1[1].amountYuan).toBe(25.9);

    const mergedLineSample = `
      12:24
      服务消息
      支付消息
      美团 昨天 20:31 ..
      付款成功
      ¥ 47.34
      付款方式 招商银行储蓄卡(6083)
      淘宝闪购 昨天 12:48 ..
      付款成功
      ¥ 25.90
      付款方式 招商银行储蓄卡(6083)
    `;
    const cards2 = parseAllPaymentOcrCards(mergedLineSample);
    expect(cards2.length).toBe(2);
    expect(cards2[0].amountYuan).toBe(47.34);
    expect(cards2[0].merchant).toBe("美团");
    expect(cards2[0].categoryHint).toBe("餐饮");
    expect(cards2[1].amountYuan).toBe(25.9);
    expect(cards2[1].merchant).toBe("淘宝闪购");
  });

  it("produces identical results across iOS Vision OCR jitter variations of the same screenshot", () => {
    const v1Clean = `
      12:24
      服务消息
      支付消息
      12月统计支出
      本月支出 ¥1267.03，较上月降低 >
      1
      大额消费
      美团
      昨天 20:31
      付款成功
      ¥ 47.34
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
      淘宝闪购
      昨天 12:48
      付款成功
      ¥ 25.90
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
    `;

    // All timestamps dropped + payment method split onto 2 lines
    const v2NoTimestampsSplitMethod = `
      12:25
      服务消息
      支付消息
      12月统计支出
      本月支出 ¥1267.03，较上月降低 >
      美团
      付款成功
      ¥ 47.34
      查看详情 >
      付款方式
      招商银行储蓄卡(6083)
      淘宝闪购
      付款成功
      ¥ 25.90
      查看详情 >
      付款方式
      招商银行储蓄卡(6083)
    `;

    // Timestamps merged with merchant names & stray dots
    const v3MergedTimestamps = `
      12:25
      服务消息
      支付消息
      美团 昨天 20:31 ..
      付款成功
      ¥47.34
      付款方式 招商银行储蓄卡(6083)
      淘宝闪购 昨天 12:48 ...
      付款成功
      ¥25.90
      付款方式 招商银行储蓄卡(6083)
    `;

    const r1 = parseAllPaymentOcrCards(v1Clean);
    const r2 = parseAllPaymentOcrCards(v2NoTimestampsSplitMethod);
    const r3 = parseAllPaymentOcrCards(v3MergedTimestamps);

    expect(r1).toEqual(r2);
    expect(r1).toEqual(r3);
    expect(r1[0].label).toContain("银行卡");
  });

  it("reconstructs transaction details cleanly from picker labels (fallback for Shortcut confirm)", () => {
    const c1 = parseCardFromLabel("支出 ¥47.34 · 餐饮 · 美团（银行卡）");
    expect(c1).toMatchObject({
      type: "expense",
      amountYuan: 47.34,
      categoryHint: "餐饮",
      merchant: "美团",
      accountHint: "银行卡",
    });

    const c2 = parseCardFromLabel("支出 ¥13.00 · 其他支出（微信） (#2)");
    expect(c2).toMatchObject({
      type: "expense",
      amountYuan: 13,
      categoryHint: "其他支出",
      merchant: "",
      accountHint: "微信",
    });

    const c3 = parseCardFromLabel("收入 ¥200.00 · 退款/报销 · 淘宝（支付宝）");
    expect(c3).toMatchObject({
      type: "income",
      amountYuan: 200,
      categoryHint: "退款/报销",
      merchant: "淘宝",
      accountHint: "支付宝",
    });
  });

  it("handles scrolled Alipay 支付消息 and scrolled bill lists even when top page headers are off-screen", () => {
    const scrolledAlipay = `
      美团
      昨天 20:31
      付款成功
      ¥ 47,34
      查看详情 >
      付款方式 招商银行储畜卡(6083)
      淘宝闪购
      付款成功
      ¥ 25.90
      查看详情 >
      付款方式 招商银行储蓄卡(6083)
    `;
    const cards = parseAllPaymentOcrCards(scrolledAlipay);
    expect(cards.length).toBe(2);
    expect(cards[0].amountYuan).toBe(47.34);
    expect(cards[0].merchant).toBe("美团");
    expect(cards[0].accountHint).toBe("银行卡");
    expect(cards[1].amountYuan).toBe(25.9);
    expect(cards[1].merchant).toBe("淘宝闪购");
  });

  it("ignores bottom Alipay points/coupon banners (e.g. DQ冰淇淋蛋糕优惠券) and split 付款方式/余额宝", () => {
    const sample = `
      18:43
      骑士 送餐中
      38
      服务消息
      支付消息
      12月统计支出
      本月支出 ¥ 1448.95，较上月降低 >
      1
      大额消费
      0
      自动扣款
      8
      花呗付款
      0
      分期付款
      闪购
      淘宝闪购
      15:18
      付款成功
      ¥ 20.40
      查看详情 >
      付款方式
      余额宝
      阿里云
      昨天 22:57
      付款成功
      ¥ 19.90
      查看详情 >
      付款方式
      余额宝
      阿里云
      昨天 00:31
      付款成功
      ¥ 0.02
      查看详情 >
      付款方式
      余额宝
      支付...
      +10积分 | 69积分可兑DQ冰淇淋蛋糕优惠券 >
    `;
    const cards = parseAllPaymentOcrCards(sample);
    expect(cards.length).toBe(3);

    expect(cards[0]).toMatchObject({
      type: "expense",
      amountYuan: 20.4,
      merchant: "淘宝闪购",
      categoryHint: "餐饮",
      accountHint: "支付宝",
    });

    expect(cards[1]).toMatchObject({
      type: "expense",
      amountYuan: 19.9,
      merchant: "阿里云",
      categoryHint: "其他支出",
      accountHint: "支付宝",
    });

    expect(cards[2]).toMatchObject({
      type: "expense",
      amountYuan: 0.02,
      merchant: "阿里云",
      categoryHint: "其他支出",
      accountHint: "支付宝",
    });
  });
});
