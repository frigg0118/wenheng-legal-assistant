(function () {
  "use strict";

  const knowledge = window.WENHENG_KNOWLEDGE;
  const STORAGE = {
    sessions: "wenheng_sessions_v1",
    theme: "wenheng_theme_v1",
  };

  const dom = {
    body: document.body,
    sidebar: document.getElementById("sidebar"),
    sidebarClose: document.getElementById("sidebarClose"),
    menuButton: document.getElementById("menuButton"),
    drawerScrim: document.getElementById("drawerScrim"),
    brandHome: document.getElementById("brandHome"),
    newChatButton: document.getElementById("newChatButton"),
    recentList: document.getElementById("recentList"),
    themeButton: document.getElementById("themeButton"),
    helpButton: document.getElementById("helpButton"),
    helpDialog: document.getElementById("helpDialog"),
    helpClose: document.getElementById("helpClose"),
    helpConfirm: document.getElementById("helpConfirm"),
    chatScroll: document.getElementById("chatScroll"),
    homeState: document.getElementById("homeState"),
    messages: document.getElementById("messages"),
    composerDock: document.getElementById("composerDock"),
    chatForm: document.getElementById("chatForm"),
    questionInput: document.getElementById("questionInput"),
    charCount: document.getElementById("charCount"),
    sendButton: document.getElementById("sendButton"),
    voiceButton: document.getElementById("voiceButton"),
    toast: document.getElementById("toast"),
  };

  const state = {
    sessions: loadSessions(),
    currentId: null,
    busy: false,
    recognition: null,
    voiceBase: "",
    toastTimer: null,
    answerCounter: 0,
    answerRegistry: new Map(),
  };

  function loadSessions() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE.sessions) || "[]");
      if (!Array.isArray(value)) return [];
      return value
        .filter((item) => item && typeof item.id === "string" && Array.isArray(item.messages))
        .slice(0, 10);
    } catch (_error) {
      return [];
    }
  }

  function persistSessions() {
    try {
      localStorage.setItem(STORAGE.sessions, JSON.stringify(state.sessions.slice(0, 10)));
    } catch (_error) {
      // The assistant remains fully usable when storage is blocked or full.
    }
  }

  function escapeHTML(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function normalizeQuestion(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  }

  function extractContext(question) {
    const q = normalizeQuestion(question);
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

  function buildContextChips(answer) {
    const chips = [`问题类型：${answer.topicLabel}`];
    if (answer.subtype) chips.push(`具体情形：${answer.subtype}`);
    if (answer.context.amount) chips.push(`提及金额：${answer.context.amount}`);
    if (answer.context.duration) chips.push(`涉及时间：${answer.context.duration}`);
    if (answer.context.evidenceHints.length) chips.push(`证据线索：${answer.context.evidenceHints.join("、")}`);
    if (answer.urgency) chips.push(`处理节奏：${answer.urgency}`);
    return chips.slice(0, 5);
  }

  function formatTime(timestamp) {
    const difference = Date.now() - timestamp;
    if (difference < 60 * 1000) return "刚刚";
    if (difference < 60 * 60 * 1000) return `${Math.floor(difference / 60000)} 分钟前`;
    if (difference < 24 * 60 * 60 * 1000) return `${Math.floor(difference / 3600000)} 小时前`;
    if (difference < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(difference / 86400000)} 天前`;
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  function renderRecents() {
    if (!state.sessions.length) {
      dom.recentList.innerHTML = '<p class="recent-empty">还没有咨询记录。<br />问过的问题会只保存在这台设备。</p>';
      return;
    }
    dom.recentList.innerHTML = state.sessions
      .slice(0, 8)
      .map((session) => {
        const lastAnswer = [...session.messages].reverse().find((message) => message.role === "assistant");
        const glyph = lastAnswer && lastAnswer.answer ? lastAnswer.answer.topicGlyph : "问";
        return `
          <button class="recent-item${state.currentId === session.id ? " active" : ""}" type="button" data-session-id="${escapeHTML(session.id)}">
            <span class="recent-item-icon">${escapeHTML(glyph)}</span>
            <span class="recent-item-copy">
              <strong>${escapeHTML(session.title)}</strong>
              <small>${escapeHTML(formatTime(session.updatedAt))} · ${session.messages.filter((item) => item.role === "user").length} 次提问</small>
            </span>
          </button>`;
      })
      .join("");
  }

  function createSession(firstQuestion) {
    const cleanTitle = firstQuestion.replace(/\s+/g, " ").trim();
    const session = {
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle.length > 22 ? `${cleanTitle.slice(0, 22)}…` : cleanTitle,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
    };
    state.sessions.unshift(session);
    state.currentId = session.id;
    return session;
  }

  function currentSession() {
    return state.sessions.find((session) => session.id === state.currentId) || null;
  }

  function setChatMode(active) {
    dom.homeState.classList.toggle("is-hidden", active);
    dom.body.classList.toggle("chat-active", active);
  }

  function userMessageMarkup(text) {
    return `
      <article class="message user">
        <div class="user-bubble">${escapeHTML(text)}</div>
      </article>`;
  }

  function lawMarkup(laws) {
    if (!laws.length) return "";
    return `
      <section class="answer-section">
        <div class="answer-section-title">
          <h3>相关法律依据</h3>
          <span>LEGAL BASIS</span>
        </div>
        <div class="law-list">
          ${laws
            .map(
              (item, index) => `
                <details class="law-card"${index === 0 ? " open" : ""}>
                  <summary>
                    <span class="law-number">${String(index + 1).padStart(2, "0")}</span>
                    <span>${escapeHTML(item.name)} ${escapeHTML(item.article)}</span>
                  </summary>
                  <p>${escapeHTML(item.gist)}</p>
                </details>`,
            )
            .join("")}
        </div>
        <div class="law-footer">
          <span>条文为要点整理，具体适用请核对完整现行文本及司法解释。</span>
          <a href="${knowledge.officialDatabase}" target="_blank" rel="noopener noreferrer">国家法律法规数据库 ↗</a>
        </div>
      </section>`;
  }

  function renderAnswer(answer, options = {}) {
    const { archived = false } = options;
    const answerId = `answer-${++state.answerCounter}`;
    const chips = buildContextChips(answer);
    const registryItem = { answer, chips };
    state.answerRegistry.set(answerId, registryItem);
    const evidence = answer.evidence || [];
    const laws = answer.laws || [];
    const followUps = answer.followUps || [];

    return `
      <article class="message assistant-row" data-answer-id="${answerId}">
        <div class="assistant-avatar" aria-hidden="true">衡</div>
        <div class="assistant-card">
          <header class="answer-head">
            <div class="answer-identity">
              <strong>问衡 · 法律分析</strong>
              <span class="topic-badge">${escapeHTML(answer.topicLabel)} · ${escapeHTML(answer.subtype || "综合梳理")}</span>
              <span class="urgency-badge${answer.urgent ? " urgent" : ""}">${escapeHTML(answer.urgency || "按步骤处理")}</span>
            </div>
            <span class="answer-head-note">${archived ? "已保存分析" : "根据你的描述生成"}</span>
          </header>
          <div class="answer-body">
            <h2 class="answer-title">${answer.title}</h2>
            <div class="conclusion-box">
              <small>先说结论 · QUICK ANSWER</small>
              <p>${escapeHTML(answer.conclusion)}</p>
            </div>
            <div class="context-chips">
              ${chips.map((chip) => `<span class="context-chip">${escapeHTML(chip)}</span>`).join("")}
            </div>
            <section class="answer-section">
              <div class="answer-section-title">
                <h3>你可以这样做</h3>
                <span>ACTION PLAN</span>
              </div>
              <ol class="steps">
                ${answer.steps.map((step) => `<li>${escapeHTML(step)}</li>`).join("")}
              </ol>
            </section>
            <section class="answer-section">
              <div class="answer-section-title">
                <h3>证据清单</h3>
                <span>可逐项核对</span>
              </div>
              <div class="evidence-list">
                ${evidence
                  .map(
                    (item) => `
                      <label class="evidence-item">
                        <input type="checkbox" />
                        <span class="evidence-check" aria-hidden="true">
                          <svg viewBox="0 0 16 16"><path d="m3.2 8.2 3.1 3.1 6.5-6.6" /></svg>
                        </span>
                        <span>${escapeHTML(item)}</span>
                      </label>`,
                  )
                  .join("")}
              </div>
            </section>
            ${lawMarkup(laws)}
            ${
              followUps.length
                ? `
                  <div class="followup-block">
                    <span>你还可以继续追问</span>
                    <div class="followup-list">
                      ${followUps
                        .map(
                          (question) =>
                            `<button class="followup-button" type="button" data-followup="${escapeHTML(question)}">${escapeHTML(question)}</button>`,
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }
          </div>
          <footer class="answer-footer">
            <span class="answer-footer-note">一般法律信息 · 不替代针对完整材料的执业律师意见</span>
            <div class="answer-actions">
              <button class="answer-action" type="button" data-action="copy">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
                复制分析
              </button>
              <button class="answer-action" type="button" data-action="share">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5" /></svg>
                分享
              </button>
            </div>
          </footer>
        </div>
      </article>`;
  }

  function typingMarkup() {
    return `
      <article class="message assistant-row typing-message" aria-label="正在分析问题">
        <div class="assistant-avatar" aria-hidden="true">衡</div>
        <div class="assistant-card analyzer-card">
          <div class="analyzer-content">
            <div class="analyzer-title">
              <strong>正在梳理你的问题</strong>
              <span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            </div>
            <div class="analyzer-steps">
              <div class="analyzer-step is-active" data-phase="0"><b>01</b>识别问题类型</div>
              <div class="analyzer-step" data-phase="1"><b>02</b>匹配法律依据</div>
              <div class="analyzer-step" data-phase="2"><b>03</b>整理行动清单</div>
            </div>
          </div>
        </div>
      </article>`;
  }

  function sleep(milliseconds) {
    return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
  }

  function scrollToBottom(behavior = "smooth") {
    window.requestAnimationFrame(() => {
      dom.chatScroll.scrollTo({ top: dom.chatScroll.scrollHeight, behavior });
    });
  }

  function resizeInput() {
    dom.questionInput.style.height = "auto";
    const nextHeight = Math.min(dom.questionInput.scrollHeight, 132);
    dom.questionInput.style.height = `${Math.max(42, nextHeight)}px`;
    dom.charCount.textContent = String(dom.questionInput.value.length);
    dom.sendButton.disabled = !dom.questionInput.value.trim() || state.busy;
  }

  function showToast(message) {
    window.clearTimeout(state.toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add("show");
    state.toastTimer = window.setTimeout(() => dom.toast.classList.remove("show"), 2300);
  }

  function setSidebar(open) {
    dom.sidebar.classList.toggle("open", open);
    dom.drawerScrim.classList.toggle("open", open);
    dom.body.classList.toggle("drawer-open", open);
    if (open) {
      window.setTimeout(() => dom.sidebarClose.focus(), 160);
    }
  }

  function startNewChat(options = {}) {
    const { focus = true } = options;
    state.currentId = null;
    state.busy = false;
    dom.messages.innerHTML = "";
    state.answerRegistry.clear();
    setChatMode(false);
    setSidebar(false);
    renderRecents();
    dom.chatScroll.scrollTo({ top: 0, behavior: "smooth" });
    dom.questionInput.value = "";
    resizeInput();
    if (focus) {
      window.setTimeout(() => dom.questionInput.focus(), 120);
    }
  }

  function restoreSession(sessionId) {
    if (state.busy) {
      showToast("请等当前分析完成后再切换记录");
      return;
    }
    const session = state.sessions.find((item) => item.id === sessionId);
    if (!session) return;
    state.currentId = session.id;
    state.answerRegistry.clear();
    dom.messages.innerHTML = session.messages
      .map((message) => (message.role === "user" ? userMessageMarkup(message.text) : renderAnswer(message.answer, { archived: true })))
      .join("");
    setChatMode(true);
    setSidebar(false);
    renderRecents();
    scrollToBottom("auto");
  }

  async function submitQuestion(question) {
    const cleanQuestion = String(question || "").trim();
    if (!cleanQuestion || state.busy) return;
    if (cleanQuestion.length > 1000) {
      showToast("问题请控制在 1000 字以内");
      return;
    }

    let session = currentSession();
    if (!session) session = createSession(cleanQuestion);

    state.busy = true;
    resizeInput();
    dom.questionInput.value = "";
    resizeInput();
    setChatMode(true);
    setSidebar(false);

    session.messages.push({ role: "user", text: cleanQuestion, createdAt: Date.now() });
    dom.messages.insertAdjacentHTML("beforeend", userMessageMarkup(cleanQuestion));
    scrollToBottom();

    const typingWrapper = document.createElement("div");
    typingWrapper.innerHTML = typingMarkup();
    const typingElement = typingWrapper.firstElementChild;
    dom.messages.appendChild(typingElement);
    scrollToBottom();

    const steps = [...typingElement.querySelectorAll(".analyzer-step")];
    await sleep(430);
    steps[0].classList.remove("is-active");
    steps[0].classList.add("is-done");
    steps[1].classList.add("is-active");
    await sleep(480);
    steps[1].classList.remove("is-active");
    steps[1].classList.add("is-done");
    steps[2].classList.add("is-active");
    await sleep(470);

    const answer = analyzeQuestion(cleanQuestion);
    typingElement.remove();
    dom.messages.insertAdjacentHTML("beforeend", renderAnswer(answer));

    session.messages.push({ role: "assistant", answer, createdAt: Date.now() });
    session.updatedAt = Date.now();
    state.sessions = [session, ...state.sessions.filter((item) => item.id !== session.id)].slice(0, 10);
    persistSessions();
    state.busy = false;
    resizeInput();
    renderRecents();
    scrollToBottom();

    const lastCard = dom.messages.lastElementChild;
    if (lastCard) {
      window.setTimeout(() => lastCard.querySelector(".answer-action")?.focus({ preventScroll: true }), 650);
    }
  }

  function answerAsText(entry) {
    const { answer, chips } = entry;
    const lines = [
      "问衡 · 法律分析",
      `${answer.topicLabel}｜${answer.subtype || "综合梳理"}`,
      "",
      "【结论】",
      answer.conclusion,
      "",
      "【建议步骤】",
      ...answer.steps.map((step, index) => `${index + 1}. ${step}`),
      "",
      "【证据清单】",
      ...answer.evidence.map((item) => `□ ${item}`),
    ];
    if (answer.laws.length) {
      lines.push("", "【法律依据】", ...answer.laws.map((item) => `${item.name} ${item.article}：${item.gist}`));
    }
    if (chips.length) lines.push("", `分析标签：${chips.join("；")}`);
    lines.push("", "以上为一般法律信息，不替代执业律师针对完整材料的正式意见。");
    return lines.join("\n");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_error) {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (_copyError) {
        copied = false;
      }
      helper.remove();
      return copied;
    }
  }

  async function handleAnswerAction(button) {
    const row = button.closest("[data-answer-id]");
    if (!row) return;
    const entry = state.answerRegistry.get(row.dataset.answerId);
    if (!entry) return;
    const text = answerAsText(entry);
    const action = button.dataset.action;

    if (action === "copy") {
      const copied = await copyText(text);
      showToast(copied ? "分析已复制到剪贴板" : "复制失败，请手动选择文字");
      return;
    }

    if (action === "share") {
      if (navigator.share) {
        try {
          await navigator.share({
            title: `问衡 · ${entry.answer.topicLabel}`,
            text,
          });
          return;
        } catch (error) {
          if (error && error.name === "AbortError") return;
        }
      }
      const copied = await copyText(text);
      showToast(copied ? "当前浏览器不支持系统分享，已复制全文" : "分享失败，请复制文字");
    }
  }

  function applyTheme(theme, persist = true) {
    const nextTheme = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    document.querySelector('meta[name="theme-color"]').setAttribute("content", nextTheme === "light" ? "#f4eee2" : "#09110f");
    dom.themeButton.setAttribute("aria-label", nextTheme === "light" ? "切换到深色主题" : "切换到浅色主题");
    if (persist) {
      try {
        localStorage.setItem(STORAGE.theme, nextTheme);
      } catch (_error) {
        // Theme still changes for this page view.
      }
    }
  }

  function toggleVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast("当前浏览器暂不支持语音输入，可继续用键盘输入");
      return;
    }

    if (state.recognition) {
      state.recognition.stop();
      return;
    }

    const recognition = new SpeechRecognition();
    state.recognition = recognition;
    state.voiceBase = dom.questionInput.value.trim();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = true;
    dom.voiceButton.classList.add("listening");
    dom.voiceButton.setAttribute("aria-pressed", "true");
    showToast("正在听，请开始说话");

    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        transcript += event.results[index][0].transcript;
      }
      const combined = [state.voiceBase, transcript.trim()].filter(Boolean).join(" ");
      dom.questionInput.value = combined.slice(0, 1000);
      resizeInput();
    };

    recognition.onerror = (event) => {
      const messages = {
        "not-allowed": "未获得麦克风权限，请在浏览器设置中允许后重试",
        "no-speech": "没有听到语音，请再试一次",
        network: "语音服务暂时不可用，请改用键盘输入",
      };
      showToast(messages[event.error] || "语音输入未成功，请再试一次");
    };

    recognition.onend = () => {
      state.recognition = null;
      dom.voiceButton.classList.remove("listening");
      dom.voiceButton.setAttribute("aria-pressed", "false");
      resizeInput();
      dom.questionInput.focus();
    };

    try {
      recognition.start();
    } catch (_error) {
      state.recognition = null;
      dom.voiceButton.classList.remove("listening");
      showToast("语音输入启动失败，请稍后重试");
    }
  }

  function bindEvents() {
    dom.chatForm.addEventListener("submit", (event) => {
      event.preventDefault();
      submitQuestion(dom.questionInput.value);
    });

    dom.questionInput.addEventListener("input", resizeInput);
    dom.questionInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        submitQuestion(dom.questionInput.value);
      }
    });

    dom.newChatButton.addEventListener("click", () => startNewChat());
    dom.brandHome.addEventListener("click", (event) => {
      event.preventDefault();
      startNewChat();
    });

    dom.menuButton.addEventListener("click", () => setSidebar(true));
    dom.sidebarClose.addEventListener("click", () => setSidebar(false));
    dom.drawerScrim.addEventListener("click", () => setSidebar(false));

    dom.recentList.addEventListener("click", (event) => {
      const button = event.target.closest("[data-session-id]");
      if (button) restoreSession(button.dataset.sessionId);
    });

    document.querySelectorAll("[data-prompt]").forEach((button) => {
      button.addEventListener("click", () => {
        const question = button.dataset.prompt;
        dom.questionInput.value = question;
        resizeInput();
        submitQuestion(question);
      });
    });

    document.querySelectorAll("[data-fill]").forEach((button) => {
      button.addEventListener("click", () => {
        dom.questionInput.value = button.dataset.fill;
        resizeInput();
        setSidebar(false);
        dom.chatScroll.scrollTo({ top: dom.chatScroll.scrollHeight, behavior: "smooth" });
        dom.questionInput.focus();
        dom.questionInput.setSelectionRange(dom.questionInput.value.length, dom.questionInput.value.length);
        showToast("问题已填入，可以继续补充金额、时间或证据");
      });
    });

    dom.messages.addEventListener("click", (event) => {
      const followup = event.target.closest("[data-followup]");
      if (followup) {
        submitQuestion(followup.dataset.followup);
        return;
      }
      const action = event.target.closest("[data-action]");
      if (action) handleAnswerAction(action);
    });

    dom.themeButton.addEventListener("click", () => {
      const current = document.documentElement.dataset.theme;
      applyTheme(current === "light" ? "dark" : "light");
    });

    dom.voiceButton.addEventListener("click", toggleVoiceInput);

    const openHelp = () => {
      if (typeof dom.helpDialog.showModal === "function") dom.helpDialog.showModal();
      else dom.helpDialog.setAttribute("open", "");
    };
    const closeHelp = () => {
      if (typeof dom.helpDialog.close === "function") dom.helpDialog.close();
      else dom.helpDialog.removeAttribute("open");
    };
    dom.helpButton.addEventListener("click", openHelp);
    dom.helpClose.addEventListener("click", closeHelp);
    dom.helpConfirm.addEventListener("click", closeHelp);
    dom.helpDialog.addEventListener("click", (event) => {
      if (event.target === dom.helpDialog) closeHelp();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setSidebar(false);
      const target = event.target;
      const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable;
      if (!isTyping && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        startNewChat();
      }
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 840) setSidebar(false);
      resizeInput();
    });
  }

  function initialize() {
    let savedTheme = "dark";
    try {
      savedTheme = localStorage.getItem(STORAGE.theme) || "dark";
    } catch (_error) {
      savedTheme = "dark";
    }
    applyTheme(savedTheme, false);
    renderRecents();
    resizeInput();
    bindEvents();

    if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }
  }

  initialize();
})();
