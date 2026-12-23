// 每次进入“写给未来”时读取留言，离开后解绑该页的事件。
window.Journey.initMessageBoard = function initMessageBoard(signal) {
  "use strict";

  const copy = document.getElementById("copy-qq");
  const manual = document.getElementById("manual-qq");
  const copyResult = document.getElementById("copy-result");
  copy.addEventListener("click", async () => {
    const qq = copy.querySelector("span").textContent;
    try {
      await navigator.clipboard.writeText(qq);
      if (signal.aborted) return;
      manual.hidden = true;
      copyResult.textContent = "QQ 号已复制。";
    } catch {
      if (signal.aborted) return;
      // 浏览器未开放剪贴板时，显示可选中的纯文本，不误报成功。
      copyResult.textContent = "请按 Ctrl+C 或长按选中的号码手动复制。";
      manual.value = qq;
      manual.hidden = false;
      manual.focus();
      manual.select();
    }
  }, { signal });

  const form = document.getElementById("message-form");
  const nickname = document.getElementById("nickname");
  const message = document.getElementById("message");
  const counter = document.getElementById("character-count");
  const list = document.getElementById("wall-list");
  const status = document.getElementById("message-status");
  const submit = form.querySelector('[type="submit"]');
  const state = document.getElementById("wall-state");
  const pager = document.getElementById("wall-pager");
  const previous = document.getElementById("wall-prev");
  const next = document.getElementById("wall-next");
  const pageLabel = document.getElementById("wall-page");
  const old = document.getElementById("local-history");

  // 缓存的旧页面没有公开提示，不能沿用旧表单发送。
  if (!state || !old || !list || !pager || !previous || !next || !pageLabel) {
    document.getElementById("storage-note").textContent = "留言板已升级，请刷新网页后再留言。";
    submit.disabled = true;
    return;
  }

  // 浏览器只持有公开访问密钥。读取、写入字段和频率由数据库限制。
  const {base, apikey} = window.JourneyAPI || {};
  if (!base || !apikey?.startsWith("sb_publishable_")) {
    submit.disabled = true;
    state.textContent = "留言服务暂时不可用，请稍后再试。";
    return;
  }
  const table = "guestbook_messages";
  const endpoint = base + "/rest/v1/" + table + "?select=id,nickname,body,created_at";
  const pageSize = 3;
  let saving = false;
  let rows = [];
  const dateFormat = new Intl.DateTimeFormat("zh-CN", {dateStyle:"medium", timeStyle:"short"});

  function render(target, items) {
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const row = document.createElement("li");
      const author = document.createElement("h3");
      const body = document.createElement("p");
      const time = document.createElement("time");
      const date = new Date(item.created_at);
      if (!Number.isFinite(date.getTime())) continue;
      // 留言只作纯文本显示，永远不把访客内容解析为 HTML。
      author.textContent = item.nickname;
      body.textContent = item.body;
      time.dateTime = date.toISOString();
      time.textContent = dateFormat.format(date);
      row.append(author, body, time);
      fragment.append(row);
    }
    target.replaceChildren(fragment);
  }

  // 旧版承诺了“只在本机”，因此既不迁移也不预填。
  try {
    const saved = JSON.parse(localStorage.getItem("zys.journey.messages.v1") || "[]");
    const local = Array.isArray(saved) ? saved.filter(row => row &&
      typeof row.name === "string" && typeof row.text === "string" && Number.isFinite(row.date)) : [];
    if (local.length) {
      render(old.querySelector("ol"), local.map(row => ({
        nickname: row.name, body: row.text, created_at: row.date
      })));
      old.hidden = false;
    }
  } catch { /* 关闭本地存储也能使用公开留言板。 */ }

  async function request(query, post) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal.addEventListener("abort", stop, {once:true});
    const timeout = setTimeout(stop, 12000);
    try {
      const options = {
        headers: {apikey}, signal: controller.signal, cache: "no-store",
        credentials: "omit", referrerPolicy: "no-referrer"
      };
      if (post) {
        options.method = "POST";
        options.headers["Content-Type"] = "application/json";
        options.headers.Prefer = "return=representation";
        options.body = JSON.stringify(post);
      } else {
        options.headers.Prefer = "count=exact";
      }
      const response = await fetch(endpoint + query, options);
      const count = response.headers.get("Content-Range")?.match(/\/(\d+)$/);
      const total = count ? Number(count[1]) : null;
      // 删除最后一条留言后，原页的起始位置可能已超出范围。
      if (!post && response.status === 416) return {items: [], total};
      if (!response.ok) throw Object.assign(new Error("请求未成功"), {status:response.status});
      const items = await response.json();
      if (!Array.isArray(items) || (post && !items[0]?.id)) throw new Error("响应异常");
      return post ? items : {items, total};
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", stop);
    }
  }

  // 实时事件重读当前页。页码只在取数成功后改变，避免失败时丢失已有内容。
  let revision = 0, reading = false, turning = false, again = false;
  let page = 1, totalPages = null, hasNext = false;
  let probe = false;

  function updatePager() {
    pager.hidden = rows.length === 0;
    previous.disabled = turning || saving || page <= 1;
    next.disabled = turning || saving || !hasNext;
    const label = totalPages === null ? "第 " + page + " 页" : "第 " + page + " / " + totalPages + " 页";
    if (pageLabel.textContent !== label) pageLabel.textContent = label;
  }

  async function readPage(number) {
    const query = "&order=created_at.desc,id.desc&offset=" + ((number - 1) * pageSize) + "&limit=";
    const size = probe ? pageSize + 1 : pageSize;
    const data = await request(query + size);
    // 无法读取总条数时，多取一条探测下一页，始终只显示三条。
    if (data.total === null && size === pageSize && data.items.length === pageSize && !signal.aborted) {
      probe = true;
      return request(query + (pageSize + 1));
    }
    return data;
  }

  async function refresh(target = page, manual = false) {
    if (signal.aborted) return;
    if (reading && !manual) { again = true; return; }
    const start = ++revision;
    reading = true;
    turning = manual;
    if (manual) updatePager();
    try {
      let data;
      for (let attempt = 0; ; attempt++) {
        data = await readPage(target);
        if (signal.aborted || start !== revision) return;
        if (target === 1 || data.items.length) break;
        if (data.total === 0) { target = 1; break; }
        // 一次删除多条时直接退到最后有效页，连续变化时最多再退到首页。
        const last = data.total === null ? target - 1 : Math.ceil(data.total / pageSize);
        target = attempt ? 1 : Math.max(1, Math.min(target - 1, last));
      }
      const visible = data.items.slice(0, pageSize);
      if (JSON.stringify(visible) !== JSON.stringify(rows)) render(list, visible);
      rows = visible;
      page = target;
      totalPages = data.total === null ? null : Math.max(1, Math.ceil(data.total / pageSize));
      hasNext = totalPages === null ? data.items.length > pageSize : page < totalPages;
      state.textContent = rows.length ? "" : "还没有公开留言，欢迎写下第一条。";
      if (manual && rows.length) {
        list.focus({preventScroll:true});
        list.scrollIntoView({block:"start", behavior:"instant"});
      }
    } catch {
      if (!signal.aborted && start === revision)
        state.textContent = "暂时无法更新留言，网络恢复后会自动重试。";
    } finally {
      if (!signal.aborted && start === revision) {
        reading = turning = false;
        updatePager();
        if (again) { again = false; refresh(); }
      }
    }
  }
  previous.addEventListener("click", () => { if (!previous.disabled) refresh(page - 1, true); }, {signal});
  next.addEventListener("click", () => { if (!next.disabled) refresh(page + 1, true); }, {signal});

  function updateCount() {
    counter.textContent = message.value.length + " / " + message.maxLength;
  }
  form.addEventListener("input", event => {
    event.target.removeAttribute("aria-invalid");
    if (!saving) status.textContent = "";
    updateCount();
  }, { signal });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || signal.aborted) return;
    for (const field of [nickname, message]) {
      if (!/[^\s\u200b-\u200d\ufeff]/u.test(field.value) || field.value.length > field.maxLength) {
        status.textContent = field === nickname ? "请输入 1 至 20 个字符的昵称。" : "请输入 1 至 300 个字符的留言。";
        field.setAttribute("aria-invalid", "true");
        field.focus();
        return;
      }
    }
    const post = {nickname:nickname.value.trim(), body:message.value.trim()};
    saving = submit.disabled = true;
    updatePager();
    status.textContent = "正在提交…";
    try {
      const [saved] = await request("", post);
      if (signal.aborted) return;
      // 发言后返回最新一页，上一页的在途响应不能覆盖刚保存的留言。
      revision++;
      reading = turning = again = false;
      const first = page === 1 ? rows.filter(row => row.id !== saved.id) : [];
      hasNext = page > 1 || hasNext || first.length >= pageSize;
      page = 1;
      totalPages = null;
      rows = [saved, ...first].slice(0, pageSize);
      render(list, rows);
      if (nickname.value.trim() === post.nickname && message.value.trim() === post.body) form.reset();
      updateCount();
      status.textContent = "留言已公开。";
      state.textContent = "";
      refresh();
    } catch (error) {
      if (signal.aborted) return;
      const errors = {
        400:"昵称或留言格式不符合要求，请检查后再提交。",
        409:"最近已经发过这条留言了，请查看下方列表。",
        429:"提交过于频繁，请稍等一分钟再试。"
      };
      status.textContent = errors[error.status] || "没能确认是否发表成功。内容已保留，请先查看下方留言再重试。";
      refresh();
    } finally {
      saving = false;
      if (!signal.aborted) {
        submit.disabled = false;
        updatePager();
      }
    }
  }, {signal});
  updateCount();
  submit.disabled = false;
  state.textContent = "正在加载留言…";

  // 订阅插入和删除。禁用 WebSocket 或暂时掉线时，改为定期重读。
  let socket = null, joined = false, ping = 0, retryAfter = 0, lastRead = 0;
  let serial = 1, lastPong = 0;
  const topic = "realtime:journey-public-wall";
  function disconnect() {
    const oldSocket = socket;
    socket = null;
    joined = false;
    if (oldSocket) oldSocket.close();
  }
  function connect() {
    if (socket || signal.aborted || document.hidden || Date.now() < retryAfter || !window.WebSocket) return;
    retryAfter = Date.now() + 30000;
    let ch;
    try {
      ch = new WebSocket(base.replace("https:", "wss:") +
        "/realtime/v1/websocket?apikey=" + encodeURIComponent(apikey) + "&vsn=1.0.0");
    } catch { return; }
    socket = ch;
    ping = lastPong = Date.now();
    ch.onopen = () => {
      if (ch !== socket) return;
      const config = {
        broadcast:{ack:false,self:false}, presence:{enabled:false,key:""}, private:false,
        postgres_changes:[{event:"*",schema:"public",table}]
      };
      ch.send(JSON.stringify({topic,event:"phx_join",payload:{config},ref:"1",join_ref:"1"}));
    };
    ch.onmessage = event => {
      if (ch !== socket || signal.aborted) return;
      let packet;
      try { packet = JSON.parse(event.data); } catch { return; }
      if (packet.event === "phx_reply" && packet.topic === "phoenix") lastPong = Date.now();
      if (packet.topic !== topic) return;
      if (packet.event === "system" && packet.payload?.extension === "postgres_changes") {
        joined = packet.payload.status === "ok";
        if (joined) refresh();
      }
      if (packet.event === "postgres_changes") { joined = true; refresh(); }
      if (packet.event === "phx_error" || packet.event === "phx_close" ||
          (packet.event === "phx_reply" && packet.payload?.status === "error")) disconnect();
    };
    ch.onclose = () => { if (ch === socket) { socket = null; joined = false; } };
  }
  function sync(force = false) {
    if (signal.aborted || document.hidden) { disconnect(); return; }
    const now = Date.now();
    if (socket && now - lastPong > 50000) disconnect();
    connect();
    if (socket?.readyState === 1 && now - ping >= 20000) {
      ping = now;
      socket.send(JSON.stringify({topic:"phoenix",event:"heartbeat",payload:{},ref:String(++serial)}));
    }
    if (force || now - lastRead >= (joined ? 60000 : 6000)) {
      lastRead = now;
      if (!reading) refresh();
    }
  }
  const timer = setInterval(sync, 3000);
  signal.addEventListener("abort", () => { clearInterval(timer); disconnect(); }, {once:true});
  document.addEventListener("visibilitychange", () => sync(true), {signal});
  window.addEventListener("pagehide", disconnect, {signal});
  window.addEventListener("pageshow", () => sync(true), {signal});
  window.addEventListener("online", () => sync(true), {signal});
  sync(true);
};
