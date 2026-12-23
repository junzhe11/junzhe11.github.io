// 证书和相册使用同一套灯箱。缩略图本身是 a 链接，不支持 dialog 时直接打开原图。
window.Journey.initGallery = function initGallery(signal) {
  "use strict";

  const dialog = document.querySelector(".lightbox");
  const image = document.createElement("img");
  image.className = "large-image";
  const frame = dialog.querySelector(".image-window");
  const zoom = dialog.querySelector(".zoom-toggle");
  const caption = dialog.querySelector(".image-caption");
  const count = dialog.querySelector(".image-count");
  const gallery = document.querySelector(".gallery");
  const filters = document.querySelectorAll("[data-filter]");
  const links = [...document.querySelectorAll(".photo-link")];
  let visibleLinks = links;
  let current = 0;

  // 按主题筛选后，灯箱也只在当前这组照片内切换。
  filters.forEach(button => {
    button.addEventListener("click", () => {
      const group = button.dataset.filter;
      filters.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      gallery.dataset.category = group;
      gallery.querySelectorAll("figure").forEach(figure => {
        figure.hidden = group !== "all" && figure.dataset.group !== group;
      });
      visibleLinks = links.filter(link => !link.closest("figure").hidden);
    }, { signal });
  });

  // 先按容器尺寸算出整张图的显示比例，再放大两倍。溢出的部分可滚动查看。
  function setZoom(enlarge) {
    if (enlarge && !image.naturalWidth) return;
    frame.classList.toggle("zoomed", enlarge);
    zoom.setAttribute("aria-pressed", String(enlarge));
    zoom.setAttribute("aria-label", enlarge ? "还原图片" : "放大图片");
    zoom.querySelector("span").textContent = enlarge ? "还原" : "放大";
    if (enlarge) {
      const fit = Math.min(frame.clientWidth / image.naturalWidth, frame.clientHeight / image.naturalHeight);
      const scale = image.classList.contains("small-certificate") ? Math.min(2, fit) : fit;
      image.style.width = Math.round(image.naturalWidth * scale * 2) + "px";
      frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2;
      frame.scrollTop = (frame.scrollHeight - frame.clientHeight) / 2;
    } else {
      image.style.removeProperty("width");
    }
  }
  function toggleZoom() {
    setZoom(!frame.classList.contains("zoomed"));
  }
  zoom.addEventListener("click", toggleZoom, { signal });
  image.addEventListener("click", toggleZoom, { signal });
  window.addEventListener("resize", () => {
    if (dialog.open) setZoom(false);
  }, { signal });

  function displayPhoto(index) {
    setZoom(false);
    current = (index + visibleLinks.length) % visibleLinks.length;
    const link = visibleLinks[current];
    const small = link.querySelector("img");
    image.classList.toggle("upside-down", small.classList.contains("upside-down"));
    image.classList.toggle("small-certificate", small.classList.contains("small-certificate"));
    image.alt = small.alt;
    image.src = link.href;
    if (!image.isConnected) frame.append(image);
    caption.textContent = link.dataset.caption;
    count.textContent = String(current + 1).padStart(2, "0") + " / " + String(visibleLinks.length).padStart(2, "0");
  }

  links.forEach(link => {
    link.addEventListener("click", event => {
      // 仍允许 Ctrl + 单击在新标签页打开图片。
      if (!dialog.showModal || event.defaultPrevented || event.button !== 0 ||
          event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
          link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      event.preventDefault();
      displayPhoto(visibleLinks.indexOf(link));
      dialog.showModal();
    }, { signal });
  });

  dialog.querySelector(".close-lightbox").addEventListener("click", () => dialog.close(), { signal });
  dialog.querySelector(".previous").addEventListener("click", () => displayPhoto(current - 1), { signal });
  dialog.querySelector(".next").addEventListener("click", () => displayPhoto(current + 1), { signal });
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target.classList.contains("lightbox-stage")) dialog.close();
  }, { signal });
  dialog.addEventListener("keydown", event => {
    // Escape 由原生 dialog 处理。
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      displayPhoto(current + (event.key === "ArrowRight" ? 1 : -1));
    }
  }, { signal });

  window.Journey.onSwipe(image, signal,
    () => !frame.classList.contains("zoomed"),
    step => displayPhoto(current + step));
};
