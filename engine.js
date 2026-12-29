(function (root) {
  "use strict";

  const knowledge = root.WENHENG_KNOWLEDGE;
  if (!knowledge) throw new Error("WENHENG_KNOWLEDGE must be loaded before engine.js");

  function normalizeQuestion(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  }

  function extractContext(question) {
    const amountMatch = question.match(/(\d+(?:\.\d+)?)\s*(万|千|百)?\s*(?:元|块|人民币)?/);
    const chineseAmount = question.match(/([一二两三四五六七八九十百千万]+)\s*(?:元|块)/);
    const durationMatch =
      question.match(/(?:\d+(?:\.\d+)?|[一二两三四五六七八九十半]+)\s*(?:个)?(?:年|个月|月|周|天|小时)/) ||
      question.match(/(?:半年|一年|两年|三年|很久|好几年)/);
    const mentionsMoney = /钱|款|费|工资|价格|押金|定金|赔偿|金额|借|还/.test(question) || Boolean(amountMatch);
    const mentionsTime = Boolean(durationMatch) || /今天|昨天|明天|刚刚|刚才|现在|当时|一直|到期|拖延|几年|多久/.test(question);
    const evidenceHints = [];
    const evidenceRules = [
      ["书面合同", /合同|协议|借条|欠条|收据/],
      ["转账/付款", /转账|流水|付款|支付|发票|收据/],
      ["聊天/录音", /聊天|微信|短信|录音|通话/],
      ["照片/视频", /照片|视频|录像|截图|录屏/],
      ["报警/投诉", /报警|投诉|12315|平台介入|交警/],
    ];
    evidenceRules.forEach(([label, pattern]) => {
      if (pattern.test(question)) evidenceHints.push(label);
    });

    return {
      amount: chineseAmount ? chineseAmount[0].replace(/\s+/g, "") : amountMatch && mentionsMoney ? amountMatch[0].replace(/\s+/g, "") : "",
      duration: durationMatch ? durationMatch[0].replace(/\s+/g, "") : "",
      mentionsMoney,
      mentionsTime,
      evidenceHints: evidenceHints.slice(0, 3),
      hasContract: /合同|协议|借条|欠条/.test(question),
      hasTransfer: /转账|流水|付款|支付/.test(question),
      noEvidence: /没有.*(证据|借条|合同)|只有.*(转账|聊天|记录)/.test(question),
      hasAuthority: /报警|投诉|12315|平台|交警|派出所/.test(question),
    };
  }

  function scoreTopic(topic, normalized) {
    let score = 0;
    const matched = [];
    topic.keywords.forEach(([keyword, weight]) => {
      const token = keyword.toLowerCase().replace(/\s+/g, "");
      if (normalized.includes(token)) {
        const phraseBoost = token.length >= 4 ? 1.15 : 1;
        score += weight * phraseBoost;
        matched.push(keyword);
      }
    });

    if (topic.id === "labor" && /(公司|单位|老板|领导|人事|hr).*(工资|合同|辞退|离职|社保|加班)/.test(normalized)) score += 2;
    if (topic.id === "loan" && /(借给|借了|欠款|还钱|借钱)/.test(normalized)) score += 2;
    if (topic.id === "lease" && /(房东|租客|押金|退租|房).*(不退|扣除|违约|维修)/.test(normalized)) score += 2;
    if (topic.id === "consumer" && /(买|购|下单|课程|服务).*(退|假|问题|拒绝)/.test(normalized)) score += 1.5;
    return { topic, score, matched };
  }

  function analyzeQuestion(question) {
    const normalized = normalizeQuestion(question);
    const ranked = knowledge.topics.map((topic) => scoreTopic(topic, normalized)).sort((a, b) => b.score - a.score);
    const best = ranked[0];
    const context = extractContext(question);
    const selected = best && best.score >= 4 ? best.topic : null;

    if (!selected) {
      return {
        topicId: "general",
        topicLabel: "问题待补充",
        topicGlyph: "问",
        matched: [],
        context,
        ...knowledge.fallback(question, context),
      };
    }

    const answer = selected.build(normalized, context);
    return {
      topicId: selected.id,
      topicLabel: selected.label,
      topicGlyph: selected.glyph,
      matched: best.matched.slice(0, 4),
      context,
      ...answer,
    };
  }

  const api = { analyzeQuestion, extractContext, normalizeQuestion, scoreTopic };
  if (root.window) root.window.WenhengEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
