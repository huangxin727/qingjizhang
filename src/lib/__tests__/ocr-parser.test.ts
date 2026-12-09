import { describe, it, expect } from "vitest";
import { parseAllPaymentOcrCards, parsePaymentOcrText } from "../payment-ocr-parser";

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
});
