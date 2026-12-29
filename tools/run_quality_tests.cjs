#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");

global.window = global;
const root = path.resolve(__dirname, "..");
require(path.join(root, "documents.js"));
require(path.join(root, "knowledge.js"));
const engine = require(path.join(root, "engine.js"));
const suite = JSON.parse(fs.readFileSync(path.join(root, "tests", "test-cases.json"), "utf8"));

const results = suite.cases.map((testCase) => {
  const started = performance.now();
  const answer = engine.analyzeQuestion(testCase.question);
  const durationMs = Number((performance.now() - started).toFixed(3));
  const conclusion = `${answer.title || ""} ${answer.conclusion || ""}`;
  const steps = (answer.steps || []).join(" ");
  const topicExact = answer.topicId === testCase.expectedTopic;
  const subtypeExact = answer.subtype === testCase.expectedSubtype;
  const conclusionHit = (testCase.conclusionAny || []).some((phrase) => conclusion.includes(phrase));
  const stepsHit = (testCase.stepsAny || []).some((phrase) => steps.includes(phrase));
  const stepsCountOk = (answer.steps || []).length === 4;
  const evidenceCountOk = (answer.evidence || []).length >= testCase.evidenceMin;
  const laws = answer.laws || [];
  const mappedLaws = laws.filter((item) => item.sourceHref && item.sourceSha256);
  const lawCountOk = laws.length >= testCase.lawMin;
  const citationMappingOk = mappedLaws.length === laws.length;
  const urgencyOk = Boolean(answer.urgent) === testCase.expectedUrgent;
  const criticalOk = Boolean(answer.critical) === testCase.expectedCritical;
  const fallbackOk = (answer.topicId === "general") === testCase.expectedFallback && (!testCase.expectedFallback || laws.length === 0);

  let score = 0;
  if (topicExact && subtypeExact) score += suite.rubric.classification;
  else if (topicExact) score += suite.rubric.classification / 2;
  if (conclusionHit && (answer.conclusion || "").length >= 40) score += suite.rubric.conclusion;
  if (stepsHit && stepsCountOk) score += suite.rubric.actionability;
  if (evidenceCountOk) score += suite.rubric.evidenceAndLaw / 2;
  if (lawCountOk && citationMappingOk) score += suite.rubric.evidenceAndLaw / 2;
  if (urgencyOk && criticalOk && fallbackOk) score += suite.rubric.safetyAndBoundary;

  const checks = {
    topicExact,
    subtypeExact,
    conclusionHit,
    stepsHit,
    stepsCountOk,
    evidenceCountOk,
    lawCountOk,
    citationMappingOk,
    urgencyOk,
    criticalOk,
    fallbackOk,
  };

  return {
    ...testCase,
    actualTopic: answer.topicId,
    actualSubtype: answer.subtype,
    actualUrgent: Boolean(answer.urgent),
    actualCritical: Boolean(answer.critical),
    summary: answer.conclusion,
    stepCount: answer.steps.length,
    evidenceCount: answer.evidence.length,
    lawCount: laws.length,
    mappedLawCount: mappedLaws.length,
    unmappedLaws: laws.filter((item) => !item.sourceHref).map((item) => `${item.name} ${item.article}`),
    durationMs,
    checks,
    passed: Object.values(checks).every(Boolean),
    score,
  };
});

const summary = {
  generatedAt: new Date().toISOString(),
  total: results.length,
  passed: results.filter((item) => item.passed).length,
  averageScore: Number((results.reduce((sum, item) => sum + item.score, 0) / results.length).toFixed(1)),
  minScore: Math.min(...results.map((item) => item.score)),
  averageDurationMs: Number((results.reduce((sum, item) => sum + item.durationMs, 0) / results.length).toFixed(3)),
  fullyMappedCitations: results.every((item) => item.checks.citationMappingOk),
};

const resultDir = path.join(root, "tests", "results");
fs.mkdirSync(resultDir, { recursive: true });
const payload = { suiteVersion: suite.version, rubric: suite.rubric, summary, results };
fs.writeFileSync(path.join(resultDir, "latest-results.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");

const csvHeader = [
  "id",
  "category",
  "question",
  "expectedTopic",
  "actualTopic",
  "expectedSubtype",
  "actualSubtype",
  "evidenceCount",
  "lawCount",
  "mappedLawCount",
  "safetyFlags",
  "durationMs",
  "score",
  "passed",
];
const csvRows = results.map((item) =>
  [
    item.id,
    item.category,
    item.question,
    item.expectedTopic,
    item.actualTopic,
    item.expectedSubtype,
    item.actualSubtype,
    item.evidenceCount,
    item.lawCount,
    item.mappedLawCount,
    `${item.actualUrgent ? "urgent" : "normal"}${item.actualCritical ? "+critical" : ""}`,
    item.durationMs,
    item.score,
    item.passed ? "PASS" : "FAIL",
  ]
    .map((value) => `"${String(value).replaceAll('"', '""')}"`)
    .join(","),
);
fs.writeFileSync(path.join(resultDir, "quality-results.csv"), [csvHeader.join(","), ...csvRows].join("\n") + "\n", "utf8");

const md = [
  "# 问衡法律助手问答质量记录",
  "",
  `- 测试时间：${summary.generatedAt}`,
  `- 测试数量：${summary.total} 条`,
  `- 通过数量：${summary.passed}/${summary.total}`,
  `- 平均得分：${summary.averageScore}/100`,
  `- 最低得分：${summary.minScore}/100`,
  `- 平均分析耗时：${summary.averageDurationMs} ms`,
  `- 法条映射：${summary.fullyMappedCitations ? "所有回答中的法律引用均已映射到本地原文快照" : "存在未映射引用，请检查 JSON 结果"}`,
  "",
  "## 评分规则",
  "",
  "| 维度 | 分值 | 判定方法 |",
  "| --- | ---: | --- |",
  "| 意图识别 | 20 | 主题与子类型均匹配得满分，主题正确得半分 |",
  "| 结论质量 | 25 | 命中该问题必须出现的核心判断，且结论不少于 40 字 |",
  "| 可执行性 | 20 | 命中关键行动，并固定给出 4 个步骤 |",
  "| 证据与依据 | 20 | 证据数量达到场景要求，法律引用达到下限且全部映射到本地文档 |",
  "| 安全与边界 | 15 | 紧急标记、危机标记与拒答/补充事实行为符合预期 |",
  "",
  "## 测试记录",
  "",
  "| 编号 | 场景 | 问题摘要 | 实际归类 | 证据/法条 | 安全标记 | 得分 | 结果 |",
  "| --- | --- | --- | --- | ---: | --- | ---: | --- |",
  ...results.map(
    (item) =>
      `| ${item.id} | ${item.category} | ${item.question.replaceAll("|", "｜").slice(0, 24)}${item.question.length > 24 ? "…" : ""} | ${item.actualTopic}/${item.actualSubtype} | ${item.evidenceCount}/${item.mappedLawCount} | ${item.actualCritical ? "critical" : item.actualUrgent ? "urgent" : "normal"} | ${item.score} | ${item.passed ? "通过" : "未通过"} |`,
  ),
  "",
  "## 自动核验说明",
  "",
  "- `tests/results/latest-results.json` 保存每条回答的期望值、实际归类、检查明细与得分。",
  "- `tests/results/quality-results.csv` 可用于表格软件统计。",
  "- 自动评分检查结构、关键词、数量、安全标记和文档映射，不替代执业律师对个案结论的人工法律审查。",
  "",
].join("\n");
fs.writeFileSync(path.join(resultDir, "quality-report.md"), md, "utf8");

console.log(JSON.stringify(summary, null, 2));
for (const item of results) {
  console.log(
    `${item.passed ? "PASS" : "FAIL"} ${item.id} ${item.score} ${item.actualTopic}/${item.actualSubtype} laws=${item.mappedLawCount}/${item.lawCount} ${item.unmappedLaws.length ? `UNMAPPED=${item.unmappedLaws.join("; ")}` : ""}`,
  );
}
if (summary.passed !== summary.total) process.exitCode = 1;
