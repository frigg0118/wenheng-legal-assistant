#!/usr/bin/env python3
"""Build the browser-facing document index from the retained source snapshots."""

from __future__ import annotations

import hashlib
import json
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
KB_DIR = ROOT / "knowledge-base"
DOC_DIR = KB_DIR / "documents"
UPSTREAM_REPO = "https://github.com/LawRefBook/Laws"
UPSTREAM_COMMIT = "8d57497a5ccc2961de01be76bde61f8a34dd3589"
RETRIEVED_AT = "2026-12-29"

# file name, display title, source path in the upstream collection, document type, supported topics
DOCUMENTS = [
    ("labor-contract-law-2012", "中华人民共和国劳动合同法（2012年修正）", "社会法/劳动合同法(2012-12-28).md", "法律", ["labor"]),
    ("labor-law-2018", "中华人民共和国劳动法（2018年修正）", "社会法/劳动法(2018-12-29).md", "法律", ["labor"]),
    ("labor-contract-regulation-2008", "中华人民共和国劳动合同法实施条例", "行政法规/劳动合同法实施条例(2008-09-18).md", "行政法规", ["labor"]),
    ("labor-dispute-arbitration-law-2007", "中华人民共和国劳动争议调解仲裁法", "诉讼与非诉讼程序法/劳动争议调解仲裁法(2007-12-29).md", "法律", ["labor"]),
    ("labor-interpretation-i-2020", "最高人民法院关于审理劳动争议案件适用法律问题的解释（一）", "司法解释/最高人民法院关于审理劳动争议案件适用法律问题的解释（一）(2020-12-29).md", "司法解释", ["labor"]),
    ("labor-interpretation-ii-2025", "最高人民法院关于审理劳动争议案件适用法律问题的解释（二）", "司法解释/最高人民法院关于审理劳动争议案件适用法律问题的解释（二）(2025-07-31).md", "司法解释", ["labor"]),
    ("civil-code-general-2020", "中华人民共和国民法典·总则", "民法典/总则.md", "法律", ["loan", "contract", "marriage", "inheritance"]),
    ("civil-code-contract-2020", "中华人民共和国民法典·合同编", "民法典/合同编.md", "法律", ["loan", "lease", "contract", "consumer"]),
    ("civil-code-marriage-2020", "中华人民共和国民法典·婚姻家庭编", "民法典/婚姻家庭编.md", "法律", ["marriage"]),
    ("civil-code-inheritance-2020", "中华人民共和国民法典·继承编", "民法典/继承编.md", "法律", ["inheritance"]),
    ("civil-code-personality-2020", "中华人民共和国民法典·人格权编", "民法典/人格权编.md", "法律", ["privacy", "marriage"]),
    ("civil-code-tort-2020", "中华人民共和国民法典·侵权责任编", "民法典/侵权责任编.md", "法律", ["traffic", "privacy"]),
    ("marriage-interpretation-i-2020", "最高人民法院关于适用《民法典》婚姻家庭编的解释（一）", "司法解释/最高人民法院关于适用《民法典》婚姻家庭编的解释（一）(2020-12-29).md", "司法解释", ["marriage"]),
    ("marriage-interpretation-ii-2025", "最高人民法院关于适用《民法典》婚姻家庭编的解释（二）", "司法解释/最高人民法院关于适用《民法典》婚姻家庭编的解释（二）(2025-01-15).md", "司法解释", ["marriage"]),
    ("contract-interpretation-2023", "最高人民法院关于适用《民法典》合同编通则若干问题的解释", "司法解释/最高人民法院关于适用《民法典》合同编通则若干问题的解释(2023-12-04).md", "司法解释", ["contract", "consumer", "lease"]),
    ("inheritance-interpretation-i-2020", "最高人民法院关于适用《民法典》继承编的解释（一）", "司法解释/最高人民法院关于适用《民法典》继承编的解释（一）(2020-12-29).md", "司法解释", ["inheritance"]),
    ("private-lending-interpretation-2020", "最高人民法院关于审理民间借贷案件适用法律若干问题的规定（2020年修正）", "司法解释/最高人民法院关于审理民间借贷案件适用法律若干问题的规定(2020-12-29).md", "司法解释", ["loan"]),
    ("consumer-protection-law-2013", "中华人民共和国消费者权益保护法（2013年修正）", "民法商法/消费者权益保护法(2013-10-25).md", "法律", ["consumer"]),
    ("consumer-protection-regulation-2024", "中华人民共和国消费者权益保护法实施条例", "行政法规/消费者权益保护法实施条例(2024-03-15).md", "行政法规", ["consumer"]),
    ("food-safety-law-2025", "中华人民共和国食品安全法（2025年修正）", "行政法/食品安全法(2025-09-12).md", "法律", ["consumer"]),
    ("food-safety-interpretation-i-2020", "最高人民法院关于审理食品安全民事纠纷案件适用法律若干问题的解释（一）", "司法解释/最高人民法院关于审理食品安全民事纠纷案件适用法律若干问题的解释（一）(2020-12-08).md", "司法解释", ["consumer"]),
    ("anti-domestic-violence-law-2015", "中华人民共和国反家庭暴力法", "社会法/反家庭暴力法(2015-12-27).md", "法律", ["marriage", "privacy"]),
    ("minors-protection-law-2024", "中华人民共和国未成年人保护法（2024年修正）", "社会法/未成年人保护法(2024-04-26).md", "法律", ["privacy", "marriage"]),
    ("personal-information-protection-law-2021", "中华人民共和国个人信息保护法", "行政法/个人信息保护法(2021-08-20).md", "法律", ["privacy"]),
    ("road-traffic-safety-law-2021", "中华人民共和国道路交通安全法（2021年修正）", "行政法/道路交通安全法(2021-04-29).md", "法律", ["traffic"]),
    ("road-traffic-regulation-2017", "中华人民共和国道路交通安全法实施条例（2017年修订）", "行政法规/道路交通安全法实施条例(2017-10-07).md", "行政法规", ["traffic"]),
    ("traffic-damages-interpretation-2020", "最高人民法院关于审理道路交通事故损害赔偿案件适用法律若干问题的解释（2020年修正）", "司法解释/最高人民法院关于审理道路交通事故损害赔偿案件适用法律若干问题的解释(2020-12-29).md", "司法解释", ["traffic"]),
    ("traffic-damages-interpretation-ii-2026", "最高人民法院关于审理道路交通事故损害赔偿案件适用法律若干问题的解释（二）", "司法解释/最高人民法院关于审理道路交通事故损害赔偿案件适用法律若干问题的解释（二）(2026-05-06).md", "司法解释", ["traffic"]),
    ("civil-procedure-law-2023", "中华人民共和国民事诉讼法（2023年修正）", "诉讼与非诉讼程序法/民事诉讼法(2023-09-01).md", "法律", ["contract", "labor", "traffic"]),
    ("public-security-law-2025", "中华人民共和国治安管理处罚法（2025年修订）", "行政法/治安管理处罚法(2025-06-27).md", "法律", ["privacy", "marriage"]),
    ("criminal-law-2023", "中华人民共和国刑法（2023年修正）", "刑法/刑法(2023-12-29).md", "法律", ["privacy"]),
]

ALIASES = {
    "《劳动合同法》": ["labor-contract-law-2012"],
    "《劳动法》": ["labor-law-2018"],
    "《劳动合同法实施条例》": ["labor-contract-regulation-2008"],
    "《劳动争议调解仲裁法》": ["labor-dispute-arbitration-law-2007"],
    "《最高人民法院关于审理劳动争议案件适用法律问题的解释（一）》": ["labor-interpretation-i-2020"],
    "《最高人民法院关于审理劳动争议案件适用法律问题的解释（二）》": ["labor-interpretation-ii-2025"],
    "《民法典》": [
        "civil-code-general-2020",
        "civil-code-contract-2020",
        "civil-code-marriage-2020",
        "civil-code-inheritance-2020",
        "civil-code-personality-2020",
        "civil-code-tort-2020",
    ],
    "《最高人民法院关于适用〈民法典〉婚姻家庭编的解释（一）》": ["marriage-interpretation-i-2020"],
    "《最高人民法院关于适用《民法典》婚姻家庭编的解释（一）》": ["marriage-interpretation-i-2020"],
    "《最高人民法院关于适用〈民法典〉婚姻家庭编的解释（二）》": ["marriage-interpretation-ii-2025"],
    "《最高人民法院关于适用《民法典》婚姻家庭编的解释（二）》": ["marriage-interpretation-ii-2025"],
    "《最高人民法院关于适用〈民法典〉合同编通则若干问题的解释》": ["contract-interpretation-2023"],
    "《最高人民法院关于适用《民法典》合同编通则若干问题的解释》": ["contract-interpretation-2023"],
    "《最高人民法院关于适用〈民法典〉继承编的解释（一）》": ["inheritance-interpretation-i-2020"],
    "《最高人民法院关于适用《民法典》继承编的解释（一）》": ["inheritance-interpretation-i-2020"],
    "《最高人民法院关于审理民间借贷案件适用法律若干问题的规定》": ["private-lending-interpretation-2020"],
    "《消费者权益保护法》": ["consumer-protection-law-2013"],
    "《消费者权益保护法实施条例》": ["consumer-protection-regulation-2024"],
    "《食品安全法》": ["food-safety-law-2025"],
    "《最高人民法院关于审理食品安全民事纠纷案件适用法律若干问题的解释（一）》": ["food-safety-interpretation-i-2020"],
    "《反家庭暴力法》": ["anti-domestic-violence-law-2015"],
    "《未成年人保护法》": ["minors-protection-law-2024"],
    "《个人信息保护法》": ["personal-information-protection-law-2021"],
    "《道路交通安全法》": ["road-traffic-safety-law-2021"],
    "《道路交通安全法实施条例》": ["road-traffic-regulation-2017"],
    "《最高人民法院关于审理道路交通事故损害赔偿案件适用法律若干问题的解释》": ["traffic-damages-interpretation-2020"],
    "《最高人民法院关于审理道路交通事故损害赔偿案件适用法律若干问题的解释（二）》": ["traffic-damages-interpretation-ii-2026"],
    "《民事诉讼法》": ["civil-procedure-law-2023"],
    "《治安管理处罚法》": ["public-security-law-2025"],
    "《刑法》": ["criminal-law-2023"],
}


def build() -> dict:
    manifest_documents = []
    for doc_id, title, source_path, document_type, topics in DOCUMENTS:
        local_path = DOC_DIR / f"{doc_id}.md"
        if not local_path.exists():
            raise FileNotFoundError(f"Missing retained document: {local_path}")
        raw = local_path.read_bytes()
        text = raw.decode("utf-8")
        manifest_documents.append(
            {
                "id": doc_id,
                "title": title,
                "documentType": document_type,
                "topics": topics,
                "localPath": f"knowledge-base/documents/{doc_id}.md",
                "upstreamPath": source_path,
                "upstreamUrl": f"{UPSTREAM_REPO}/blob/{UPSTREAM_COMMIT}/{source_path}",
                "sha256": hashlib.sha256(raw).hexdigest(),
                "bytes": len(raw),
                "characters": len(text),
                "lines": text.count("\n") + 1,
                "retrievedAt": RETRIEVED_AT,
            }
        )

    manifest = {
        "schemaVersion": "1.0",
        "generatedAt": date.today().isoformat(),
        "knowledgeBase": {
            "name": "问衡法律知识库",
            "version": "2026.12",
            "language": "zh-CN",
            "documentCount": len(manifest_documents),
            "totalBytes": sum(item["bytes"] for item in manifest_documents),
            "totalCharacters": sum(item["characters"] for item in manifest_documents),
            "sourceStrategy": "保留公开法律法规与司法解释的全文快照；应用层仅引用映射到这些文档的条文。",
            "upstreamCollection": {
                "repository": UPSTREAM_REPO,
                "commit": UPSTREAM_COMMIT,
                "collectionDescription": "LawRefBook/Laws 将国家法律法规数据库、国家行政法规库、国务院公报、最高人民法院等公开文本整理为 Markdown。",
            },
            "officialDatabase": "https://flk.npc.gov.cn/",
            "verificationMethod": "逐文件保存 SHA-256；引用映射到对应文档后，可直接在网站中打开本地原文快照。",
        },
        "aliases": ALIASES,
        "documents": manifest_documents,
    }
    (KB_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    public_documents = {
        item["id"]: {
            "id": item["id"],
            "title": item["title"],
            "documentType": item["documentType"],
            "file": item["localPath"].split("/")[-1],
            "localHref": f"./{item['localPath']}",
            "sha256": item["sha256"],
        }
        for item in manifest_documents
    }

    js = f"""(function () {{
  "use strict";
  const documents = {json.dumps(public_documents, ensure_ascii=False)};
  const aliases = {json.dumps(ALIASES, ensure_ascii=False)};

  function civilCodeDocument(article) {{
    const numbers = String(article || "").match(/\\d+/g)?.map(Number) || [];
    if (numbers.some((number) => number >= 463 && number <= 988)) return "civil-code-contract-2020";
    if (numbers.some((number) => number >= 989 && number <= 1039)) return "civil-code-personality-2020";
    if (numbers.some((number) => number >= 1040 && number <= 1118)) return "civil-code-marriage-2020";
    if (numbers.some((number) => number >= 1119 && number <= 1163)) return "civil-code-inheritance-2020";
    if (numbers.some((number) => number >= 1164 && number <= 1260)) return "civil-code-tort-2020";
    return "civil-code-general-2020";
  }}

  function resolve(name, article) {{
    const candidates = aliases[String(name || "").replace(/\\s+/g, "")] || [];
    if (!candidates.length) return null;
    const documentId = name === "《民法典》" ? civilCodeDocument(article) : candidates[0];
    return documents[documentId] ? {{ ...documents[documentId] }} : null;
  }}

  window.WENHENG_DOCUMENTS = {{
    version: {json.dumps(manifest["knowledgeBase"]["version"], ensure_ascii=False)},
    manifestHref: "./knowledge-base/manifest.json",
    documentCount: {len(manifest_documents)},
    totalCharacters: {manifest["knowledgeBase"]["totalCharacters"]},
    documents,
    aliases,
    resolve,
  }};
}})();
"""
    (ROOT / "documents.js").write_text(js, encoding="utf-8")
    return manifest


if __name__ == "__main__":
    result = build()
    info = result["knowledgeBase"]
    print(
        f"Built {info['documentCount']} documents, "
        f"{info['totalCharacters']:,} characters, {info['totalBytes']:,} bytes"
    )
