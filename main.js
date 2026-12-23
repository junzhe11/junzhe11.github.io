// 公共导航、首页风景和滚动效果。所有脚本都用 defer，执行时 HTML 已解析完成。
(() => {
  "use strict";

  const header = document.querySelector(".site-header");
  const menu = document.querySelector(".menu-toggle");
  const navigation = document.querySelector(".navigation");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 665px)");

  // 同时维护可见状态和无障碍属性。键盘用户按 Escape 后能回到菜单按钮。
  function setMenu(open) {
    if (navigation.classList.contains("open") === open) return;
    navigation.classList.toggle("open", open);
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "收起导航" : "展开导航");
  }

  menu.addEventListener("click", () => {
    const open = !navigation.classList.contains("open");
    setMenu(open);
    if (open) navigation.querySelector("a").focus({ preventScroll: true });
  });
  document.addEventListener("click", event => {
    if (navigation.classList.contains("open") && !menu.contains(event.target)) setMenu(false);
  });
  document.addEventListener("focusin", event => {
    if (!header.contains(event.target)) setMenu(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && navigation.classList.contains("open")) {
      setMenu(false);
      menu.focus();
    }
  });
  narrow.addEventListener("change", () => setMenu(false));
  window.addEventListener("pageshow", () => setMenu(false));

  // 页眉只绑定一次。正文每次换页都会收到一个新的 signal，离开时一起解绑。
  window.Journey = { setMenu, initEffects, onSwipe };

  // 只接管单指横滑。若浏览器把快速横滑识别为惯性滚动，下一次点按会被它吃掉。
  function onSwipe(area, signal, canStart, change) {
    let start = null;
    area.addEventListener("touchstart", event => {
      start = event.touches.length === 1 && canStart(event.target) ? event.touches[0] : null;
    }, { passive: true, signal });

    function horizontal(touch, threshold) {
      const dx = touch.clientX - start.clientX;
      const dy = touch.clientY - start.clientY;
      return Math.abs(dx) > threshold && Math.abs(dx) > Math.abs(dy) * 1.6;
    }

    area.addEventListener("touchmove", event => {
      if (start && event.cancelable && horizontal(event.touches[0], 6)) event.preventDefault();
    }, { passive: false, signal });
    area.addEventListener("touchend", event => {
      const end = event.changedTouches[0];
      if (start && end && horizontal(end, 44)) change(end.clientX < start.clientX ? 1 : -1);
      start = null;
    }, { passive: true, signal });
    area.addEventListener("touchcancel", () => { start = null; }, { passive: true, signal });
  }

  // 成长页的无声短片独立播放。这里仅操作当前正文里的 video。
  function initCampusVideo(dialog, signal) {
    const cover = document.querySelector(".video-cover");
    const video = dialog.querySelector("video");
    const close = dialog.querySelector(".close-video");
    const status = dialog.querySelector('[role="status"]');
    let scrollTop;

    function release() {
      video.pause();
      // 卸下片源会把视频重置到 0，并中止尚未完成的读取。
      if (video.hasAttribute("src")) {
        video.removeAttribute("src");
        video.load();
      }
      dialog.classList.remove("closing");
      if (dialog.open) dialog.close();
    }

    function finish() {
      if (signal.aborted || !video.hasAttribute("src")) return;
      release();
      cover.focus({ preventScroll: true });
      window.scrollTo({ top: scrollTop, behavior: "instant" });
    }

    function dismiss() {
      if (!dialog.open || dialog.classList.contains("closing")) return;
      // 有些浏览器在全屏中仍把 Esc 交给 dialog。第一次只退出视频全屏。
      if (document.fullscreenElement === video) {
        document.exitFullscreen().catch(() => { /* 浏览器可能已自行退出 */ });
        return;
      }
      if (video.webkitDisplayingFullscreen) return;
      video.pause();
      dialog.classList.add("closing");
      const fade = dialog.getAnimations()[0];
      // 减少动态效果时不会创建动画，直接关闭即可。
      if (fade) fade.finished.then(finish, finish);
      else finish();
    }

    cover.addEventListener("click", () => {
      if (dialog.open) return;
      scrollTop = window.scrollY;
      status.textContent = "";
      dialog.showModal();
      close.focus({ preventScroll: true });
      video.src = video.dataset.src;
      video.play().catch(error => {
        if (error.name === "NotAllowedError" && dialog.open) status.textContent = "请点视频下方的播放键。";
      });
    }, { signal });
    video.addEventListener("playing", () => { status.textContent = ""; }, { signal });
    video.addEventListener("error", () => {
      if (dialog.open) status.textContent = "无法播放短片，请检查本地 MP4 文件或浏览器的视频支持。";
    }, { signal });
    close.addEventListener("click", dismiss, { signal });
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dismiss();
    }, { signal });
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      dismiss();
    }, { signal });
    // 连按 Esc 时浏览器可能直接关闭窗口，跳过淡出动画。
    dialog.addEventListener("close", () => {
      if (!dialog.open) finish();
    }, { signal });

    // 切页时立即清理，不让关闭动画把下一页的滚动位置和焦点改回去。
    signal.addEventListener("abort", release, { once: true });
    window.addEventListener("pagehide", release, { signal });
    cover.disabled = false;
  }

  function initEffects(signal) {
    const hero = document.querySelector(".hero");
    const film = document.getElementById("campus-video");
    if (film) initCampusVideo(film, signal);

    // 三张照片已写在首页，切换时无需重新下载。取余把上一张、下一张连成一个环。
    function initScenes() {
      const scenes = [...hero.querySelectorAll(".scene")];
      const number = hero.querySelector(".counter b");
      const bar = hero.querySelector(".progress i");
      const status = hero.querySelector('[role="status"]');
      let current = 0;

      function changeScene(step) {
        current = (current + step + scenes.length) % scenes.length;
        scenes.forEach((scene, index) => {
          scene.classList.toggle("on", index === current);
          scene.setAttribute("aria-hidden", String(index !== current));
        });
        hero.dataset.slide = current;
        number.textContent = String(current + 1).padStart(2, "0");
        bar.style.width = (current + 1) / scenes.length * 100 + "%";
        const photo = scenes[current].querySelector("img") || scenes[current];
        status.textContent = "第 " + (current + 1) + " 张，" + photo.alt;
      }

      hero.querySelectorAll("[data-step]").forEach(button => {
        button.addEventListener("click", () => changeScene(Number(button.dataset.step)), { signal });
      });
      document.addEventListener("keydown", event => {
        if (event.altKey || event.ctrlKey || event.metaKey || navigation.classList.contains("open")) return;
        if (hero.getBoundingClientRect().bottom < innerHeight / 2) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          changeScene(event.key === "ArrowRight" ? 1 : -1);
        }
      }, { signal });

      onSwipe(hero, signal, target => !target.closest("a, button"), changeScene);
    }
    if (hero.classList.contains("home-hero")) initScenes();

    // 只在支持 IntersectionObserver 时隐藏待入屏的内容。出现一次后即停止观察。
    const content = document.querySelectorAll(".reveal");
    if (!reduced.matches && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("arrived");
          entry.target.classList.remove("waiting");
          observer.unobserve(entry.target);
        });
      }, { rootMargin: "0px 0px -4% 0px" });

      signal.addEventListener("abort", () => observer.disconnect(), { once: true });
      content.forEach(element => {
        element.classList.add("waiting");
        observer.observe(element);
      });
      reduced.addEventListener("change", () => {
        if (reduced.matches) {
          observer.disconnect();
          content.forEach(element => element.classList.remove("waiting"));
        }
      }, { signal });
    }

    const timeline = document.querySelector(".timeline");
    const track = document.querySelector(".timeline-track");
    const nodes = [...document.querySelectorAll(".milestone")];

    // 从第一颗圆点量到最后一颗。用视口约 2/3 高的位置作为阅读进度线。
    function updateTimeline() {
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const distance = last.offsetTop - first.offsetTop;
      const position = innerHeight * 0.68 - track.getBoundingClientRect().top;
      const progress = reduced.matches || !distance ? 1 : Math.min(1, Math.max(0, position / distance));
      track.style.height = distance + "px";
      track.style.setProperty("--progress", progress);
      nodes.forEach(node => {
        const reached = reduced.matches || node.offsetTop - first.offsetTop <= position;
        node.classList.toggle("reached", reached);
      });
    }

    // 浏览器一帧内可能多次触发 scroll。合并到下一帧处理，避免反复改动布局。
    let pending = 0;
    function updatePage() {
      pending = 0;
      header.classList.toggle("scrolled", scrollY > 38);
      const offset = reduced.matches ? 0 : Math.max(0, Math.min(scrollY, hero.offsetHeight)) * 0.13;
      hero.style.setProperty("--drift", offset + "px");
      if (timeline) updateTimeline();
    }
    function scheduleUpdate() {
      if (!pending && !signal.aborted) pending = requestAnimationFrame(updatePage);
    }
    signal.addEventListener("abort", () => cancelAnimationFrame(pending), { once: true });
    window.addEventListener("scroll", scheduleUpdate, { passive: true, signal });
    window.addEventListener("resize", scheduleUpdate, { signal });
    window.addEventListener("pageshow", scheduleUpdate, { signal });
    reduced.addEventListener("change", scheduleUpdate, { signal });
    if (timeline && "ResizeObserver" in window) {
      const observer = new ResizeObserver(scheduleUpdate);
      observer.observe(timeline);
      signal.addEventListener("abort", () => observer.disconnect(), { once: true });
    }
    updatePage();
  }
})();
