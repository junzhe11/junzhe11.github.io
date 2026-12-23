// 五个页面的真实链接仍然有效。普通站内点击只更新正文、灯箱和页脚，保留页眉与音乐。
(() => {
  "use strict";
  const app = window.Journey;
  const offline = location.protocol === "file:";
  const folder = new URL("./", location.href);
  const links = [...document.querySelectorAll(".navigation a")];
  const files = links.map(link => link.getAttribute("href"));
  const entry = files.find(file => document.body.classList.contains(file.replace(".html", "-page")));
  let current = entry;
  let lifetime;                 // 管理当前正文的事件和观察器
  let loading;                  // 管理正在进行的导航请求
  let dataPromise;
  let lastURL = location.href;
  let id = history.state?.journey || 1;
  let sequence = id;
  const positions = new Map();

  // 页面脚本只加载一次。每次进入新正文时，按需初始化并同步现有播放器的状态。
  function mount() {
    lifetime = new AbortController();
    const signal = lifetime.signal;
    if (document.querySelector(".lightbox")) app.initGallery(signal);
    if (document.querySelector("#message-form")) app.initMessageBoard(signal);
    if (document.querySelector("#player")) app.initMusicControls(signal);
    app.initEffects(signal);
    // 首载和成功切换正文各挂载一次。页内锚点、相册操作不会重新计数。
    app.initStats?.(current, signal);
  }

  mount();
  if (!entry || !history.pushState || (!offline && !window.fetch)) return;
  history.scrollRestoration = "manual";
  history.replaceState({ journey: id, y: history.state?.y }, "", location.href);

  // 只接受同一目录里的五个文件，也识别首页目录和托管平台的无扩展名地址。
  function route(url) {
    if (url.protocol !== location.protocol || url.host !== location.host) return null;
    if (new URL("./", url).href !== folder.href) return null;
    let file = url.pathname.split("/").pop() || "index.html";
    if (!file.endsWith(".html")) file += ".html";
    if (!files.includes(file)) return null;
    return { file, url, hash: url.hash };
  }

  // file: 不能随意改成本机的另一个文件路径，用 #/life.html#album 记录虚拟页和锚点。
  function address() {
    if (offline && location.hash.startsWith("#/")) {
      return route(new URL(location.hash.slice(2), folder));
    }
    return route(new URL(location.href));
  }
  function displayURL(target) {
    if (!offline) return target.url.href;
    const url = new URL(location.href);
    url.hash = target.file === entry ? target.hash : "#/" + target.file + target.hash;
    return url.href;
  }

  // 本地文件用普通脚本取得由 tools/sync.py 生成的页面片段。HTTP 方式不请求这份副本。
  function localData() {
    if (!dataPromise) {
      dataPromise = new Promise(resolve => {
        const script = document.createElement("script");
        script.src = "js/page-data.js";
        script.onload = () => resolve(app.pages);
        script.onerror = () => resolve(null);
        document.head.append(script);
      });
    }
    return dataPromise;
  }

  async function readPage(target, signal) {
    let source;
    if (offline) {
      const data = await localData();
      source = data?.[target.file];
      if (!source) {
        dataPromise = null;
        throw new Error("本地页面数据缺失");
      }
    } else {
      const response = await fetch(target.url, { signal, mode: "same-origin" });
      const finalURL = new URL(response.url);
      if (!response.ok || route(finalURL)?.file !== target.file) throw new Error("页面请求失败");
      source = await response.text();
      finalURL.hash = target.hash;
      target.url = finalURL;
    }

    // 只取本站已知的内容区域，绝不把目标文档的脚本、页眉或音频加入当前页面。
    const doc = new DOMParser().parseFromString(source, "text/html");
    const main = doc.querySelector("main");
    const dialog = doc.querySelector("dialog.lightbox");
    const footer = doc.querySelector("footer.site-footer");
    const description = doc.querySelector('meta[name="description"]')?.content;
    const pageClass = target.file.replace(".html", "-page");
    const needsDialog = ["about.html", "life.html"].includes(target.file);
    if (doc.body.className !== pageClass || !doc.title || !description || !footer ||
        !main?.querySelector(".hero h1") || needsDialog !== Boolean(dialog) ||
        main.querySelector("script, audio") || footer.querySelector("script, audio") ||
        dialog?.querySelector("script, audio")) throw new Error("页面结构不完整");
    return { main, dialog, footer, description, pageClass, title: doc.title };
  }

  function replacePage(page) {
    const old = document.querySelector("dialog.lightbox");
    if (old?.open) old.close();
    lifetime.abort();
    old?.remove();
    document.title = page.title;
    document.querySelector('meta[name="description"]').content = page.description;
    document.body.className = page.pageClass;
    links.forEach(link => {
      if (link.getAttribute("href") === current) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.querySelector("main").replaceWith(page.main);
    if (page.dialog) page.main.after(page.dialog);
    document.querySelector(".site-footer").replaceWith(page.footer);
    mount();
  }

  const warning = document.createElement("div");
  warning.className = "nav-warning";
  warning.hidden = true;
  warning.setAttribute("role", "alert");
  document.body.append(warning);
  function showError(target) {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "重试";
    retry.onclick = () => visit(target);
    const direct = document.createElement("a");
    direct.href = new URL(target.file + target.hash, folder).href;
    direct.dataset.native = "";
    direct.textContent = "直接打开";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "关闭";
    close.onclick = () => { warning.hidden = true; };
    const message = offline ? "未能读取本地页面，请检查离线数据。" : "页面暂时无法加载，已保留当前内容。";
    warning.replaceChildren(message, retry, direct, close);
    warning.hidden = false;
  }

  function position(hash, y, smooth) {
    let anchor;
    try { anchor = document.getElementById(decodeURIComponent(hash.slice(1))); }
    catch { anchor = null; }
    const behavior = smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant";
    if (Number.isFinite(y)) window.scrollTo({ top: y, behavior: "instant" });
    else if (anchor && anchor !== document.body) {
      anchor.classList.remove("waiting");
      anchor.scrollIntoView({ behavior });
    }
    else window.scrollTo({ top: 0, behavior });
  }

  async function visit(target, back = false, state = null) {
    if (!target) return;
    app.setMenu(false);
    warning.hidden = true;
    loading?.abort();
    const request = new AbortController();
    loading = request;
    const timeout = setTimeout(() => request.abort(), 10000);
    const change = target.file !== current;
    if (change) document.querySelector("main").setAttribute("aria-busy", "true");
    try {
      const page = change ? await readPage(target, request.signal) : null;
      if (loading !== request) return; // 新点击已经取代本次请求
      if (request.signal.aborted) throw new Error("请求超时");

      if (!back || state?.journey !== id) positions.set(id, scrollY);
      if (positions.size > 100) positions.delete(positions.keys().next().value);
      const url = displayURL(target);
      if (back) {
        id = state?.journey || ++sequence;
        sequence = Math.max(sequence, id);
        if (!state?.journey) history.replaceState({ journey: id }, "", location.href);
      } else if (url !== location.href) {
        history.replaceState({ journey: id, y: scrollY }, "", lastURL);
        history.pushState({ journey: ++sequence }, "", url);
        id = sequence;
      }
      lastURL = location.href;
      current = target.file;
      if (page) replacePage(page);
      if (change || target.hash === "#top") document.querySelector("main").focus({ preventScroll: true });
      position(target.hash, back ? positions.get(id) ?? state?.y : null, !change && !back);
    } catch {
      if (loading !== request) return;
      if (back) history.replaceState({ journey: id }, "", lastURL);
      showError(target);
    } finally {
      clearTimeout(timeout);
      if (loading === request) {
        document.querySelector("main").removeAttribute("aria-busy");
        loading = null;
      }
    }
  }

  document.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        link.hasAttribute("download") || link.hasAttribute("data-native") ||
        (link.target && link.target !== "_self") || link.relList.contains("external")) return;
    const href = link.getAttribute("href");
    if (!href) return;
    const url = offline && href.startsWith("#") ? new URL(current + href, folder) : new URL(link.href);
    const target = route(url);
    if (!target) return;
    event.preventDefault();
    visit(target);
  });
  window.addEventListener("popstate", event => visit(address(), true, event.state));
  // 刷新时浏览器可能早于 pagehide 复制历史项，滚动停止时就保存位置。
  let saveTimer;
  function rememberPosition() {
    if (!loading && location.href === lastURL && history.state?.journey === id) {
      history.replaceState({ journey: id, y: scrollY }, "", location.href);
    }
  }
  window.addEventListener("scroll", () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(rememberPosition, 120);
  }, { passive: true });
  window.addEventListener("pagehide", () => clearTimeout(saveTimer));

  const initial = address();
  if (initial && initial.file !== current) visit(initial, true, history.state);
  else if (initial && (initial.hash || Number.isFinite(history.state?.y))) {
    position(initial.hash, history.state?.y, false);
  }
})();
