// 与导航脚本共用当前文档。每个成功挂载的页面只产生一个浏览事件。
(() => {
  "use strict";
  const production = location.origin === "https://junzhe11.github.io";
  // 保留初次载入的预览标志，局部换页去掉查询参数后也不计入访问。
  const preview = new URLSearchParams(location.search).get("preview") === "1";
  const idKey = "journey.visit.id.v1";
  const pauseKey = "journey.visit.paused.v1";
  const interval = 120000;
  const fields = ["uv", "pv", "online"];
  const format = new Intl.NumberFormat("zh-CN");
  let visitorId;
  let latest;
  let preferenceStore;
  let paused = read(pauseKey) === "1";

  function read(key) {
    for (const type of ["sessionStorage", "localStorage"]) {
      try {
        const value = window[type].getItem(key);
        if (value !== null) return value;
      } catch { /* 被浏览器禁用时继续尝试另一种存储。 */ }
    }
    return null;
  }

  function save(key, value) {
    for (const type of ["localStorage", "sessionStorage"]) {
      try {
        window[type].setItem(key, value);
        if (type === "localStorage") {
          try { sessionStorage.removeItem(key); } catch { /* 会话存储不可用。 */ }
        }
        return type;
      } catch { /* 存储只读或已满，降级到会话或内存。 */ }
    }
    return "memory";
  }

  function browserId() {
    if (!visitorId) {
      const existing = read(idKey);
      if (/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(existing)) {
        visitorId = existing;
      } else {
        visitorId = crypto.randomUUID();
        save(idKey, visitorId);
      }
    }
    return visitorId;
  }

  // 在浏览器内归类，不把原始 User-Agent 等信息作为统计字段上传。
  function deviceType() {
    const ua = navigator.userAgent;
    if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ||
        (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "tablet";
    return /Mobile|iPhone|iPod|Windows Phone/i.test(ua) ? "mobile" : "desktop";
  }

  window.Journey.initStats = function initStats(file, signal) {
    const bar = document.querySelector(".visit-strip");
    if (!bar || !/^(index|about|journey|life|future)\.html$/.test(file)) return;
    const page = file.slice(0, -5);
    const totals = bar.querySelector(".visit-totals");
    const button = bar.querySelector(".visit-info");
    const panel = bar.querySelector(".visit-privacy");
    const choice = panel.querySelector("input");
    const feedback = panel.querySelector(".visit-choice");
    const counts = fields.map(key => totals.querySelector('[data-count="' + key + '"]'));
    let timer, lastSent = 0, revision = 0;
    let nextView = true;
    const canTrack = production && !preview && typeof window.crypto?.randomUUID === "function";

    function paint(data) {
      fields.forEach((key, i) => {
        counts[i].textContent = data ? format.format(data[key]) : "—";
      });
    }
    function showChoice() {
      choice.checked = paused;
      let text = paused ? "已停用，后续仅获取公共统计数据。" : "";
      if (!production || preview) text = "预览访问不计入统计。";
      else if (!canTrack) text = "此浏览器不支持生成随机标识，访问不计入统计。";
      else if (preferenceStore === "sessionStorage") text += "本次设置仅在此标签页中生效。";
      else if (preferenceStore === "memory") text += "浏览器无法保存偏好，刷新后设置会失效。";
      feedback.textContent = text;
    }

    // 不阻塞导航。快速切页时允许已发送的上报完成，只忽略迟到的界面更新。
    async function refresh() {
      clearTimeout(timer);
      if (signal.aborted || !production || document.hidden) return;
      const token = ++revision;
      lastSent = Date.now();
      timer = setTimeout(refresh, interval);
      try {
        const record = canTrack && !paused;
        const eventId = record && nextView ? crypto.randomUUID() : null;
        nextView = false;
        const result = record ? await window.JourneyAPI.rpc("journey_visit", {
          visitor_id: browserId(), event_id: eventId, page_name: page, device_type: deviceType()
        }) : await window.JourneyAPI.rpc("journey_totals", {});
        if (signal.aborted || token !== revision) return;
        if (!fields.every(key => Number.isSafeInteger(result?.[key]) && result[key] >= 0)) {
          throw new Error("统计返回值无效");
        }
        latest = result;
        totals.removeAttribute("title");
        paint(latest);
      } catch {
        if (signal.aborted || token !== revision) return;
        totals.title = "暂时无法更新访问统计";
        paint(latest);
      }
    }

    function resume() {
      clearTimeout(timer);
      if (signal.aborted || !production || document.hidden) return;
      const delay = interval - (Date.now() - lastSent);
      if (lastSent && delay > 0) timer = setTimeout(refresh, delay);
      else refresh();
    }

    button.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", String(!panel.hidden));
    }, {signal});
    choice.addEventListener("change", () => {
      paused = choice.checked;
      preferenceStore = save(pauseKey, paused ? "1" : "0");
      showChoice();
      // 本页已处理过，切换偏好不会额外增加浏览量。
      refresh();
    }, {signal});
    window.addEventListener("storage", event => {
      if (event.key !== pauseKey && event.key !== null) return;
      paused = read(pauseKey) === "1";
      showChoice();
      refresh();
    }, {signal});
    signal.addEventListener("abort", () => clearTimeout(timer), {once:true});
    document.addEventListener("visibilitychange", resume, {signal});
    window.addEventListener("pagehide", () => clearTimeout(timer), {signal});
    window.addEventListener("pageshow", resume, {signal});

    showChoice();
    button.hidden = false;
    if (production) {
      totals.hidden = false;
      paint(latest);
      refresh();
    }
  };
})();
