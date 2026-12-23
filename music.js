// 页眉与生活页共用一个 HTML5 audio，按钮只控制它，不再生成合成音频。
(() => {
  "use strict";

  const audio = document.getElementById("music");
  const notice = document.querySelector(".music-notice");
  const headerButton = document.querySelector(".music-toggle");
  const key = "zys.journey.music.v1";
  let channel = null;
  let lastVolume = 0.8;

  // 只在当前标签页的会话内记忆位置。存储被禁用时，播放和暂停仍可正常工作。
  function saveSettings() {
    try {
      sessionStorage.setItem(key, JSON.stringify({
        time: audio.ended ? 0 : audio.currentTime,
        volume: audio.volume,
        muted: audio.muted,
        loop: audio.loop
      }));
    } catch {
      // file 协议下浏览器可能限制存储，忽略即可。
    }
  }

  function restoreSettings() {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(key));
    } catch {
      return;
    }
    if (!saved) return;
    if (Number.isFinite(saved.time) && saved.time >= 0 && saved.time < audio.duration) {
      audio.currentTime = saved.time;
    }
    if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 1) {
      audio.volume = saved.volume;
    }
    audio.muted = saved.muted === true;
    audio.loop = saved.loop !== false;
    // 只在真正打开或刷新文档时恢复设置，是否播放由用户决定。
  }

  function updateButtons() {
    const playing = !audio.paused && !audio.ended;
    document.querySelectorAll(".music-toggle, #play").forEach(button => {
      button.classList.toggle("is-playing", playing);
      button.setAttribute("aria-pressed", String(playing));
      const title = (playing ? "暂停" : "播放") + "《行则将至》";
      button.setAttribute("aria-label", title);
      button.title = title;
    });
  }

  async function togglePlayback() {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    notice.textContent = "";
    try {
      await audio.play();
    } catch (error) {
      if (error.name !== "AbortError") notice.textContent = "暂时不能播放，请检查本地 WAV 文件或浏览器音频权限。";
      updateButtons();
    }
  }

  // 同源标签页允许通信时，新开始播放的标签页通知其他标签页暂停。
  try {
    channel = new BroadcastChannel("zys.journey.audio");
    channel.onmessage = event => {
      if (event.data === "playing") audio.pause();
    };
  } catch {
    // 不支持跨标签通信的浏览器仍然只使用本页的一个 audio。
  }
  headerButton.addEventListener("click", togglePlayback);
  audio.addEventListener("play", updateButtons);
  audio.addEventListener("playing", () => {
    updateButtons();
    channel?.postMessage("playing");
  });
  audio.addEventListener("pause", () => {
    updateButtons();
    saveSettings();
  });
  audio.addEventListener("ended", updateButtons);
  audio.addEventListener("error", () => {
    notice.textContent = "音乐暂时无法读取，请检查 WAV 文件。";
    updateButtons();
  });
  // 只有真正离开文档才触发 pagehide。局部切页始终保留原来的音源和播放进度。
  window.addEventListener("pagehide", () => {
    if (!audio.paused) audio.pause();
    if (audio.readyState >= 1) saveSettings();
  });

  audio.volume = lastVolume;
  if (audio.readyState >= 1) restoreSettings();
  else audio.addEventListener("loadedmetadata", restoreSettings, { once: true });
  window.addEventListener("pageshow", updateButtons);
  updateButtons();

  // 下方控件只存在于 life.html。音频时间以秒为单位，转换成 分:秒 显示。
  window.Journey.initMusicControls = function initMusicControls(signal) {
    const seek = document.getElementById("seek");
    const volume = document.getElementById("volume");
    const mute = document.getElementById("mute");
    const loop = document.getElementById("loop");
    const time = document.getElementById("current-time");
    const total = document.getElementById("total-time");
    const play = document.getElementById("play");

    function formatTime(seconds) {
      const minutes = Math.floor(seconds / 60);
      return minutes + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
    }

    function updateTime() {
      if (!Number.isFinite(audio.duration) || !audio.duration) return;
      const current = audio.currentTime;
      seek.max = audio.duration;
      seek.disabled = false;
      seek.value = current;
      seek.style.setProperty("--fill", current / audio.duration * 100 + "%");
      seek.setAttribute("aria-valuetext", formatTime(current));
      const label = formatTime(audio.ended ? Math.round(audio.duration) : current);
      if (time.textContent !== label) time.textContent = label;
    }

    function updateOptions() {
      const silent = audio.muted || audio.volume === 0;
      if (audio.volume > 0) lastVolume = audio.volume;
      volume.value = audio.volume;
      const percent = Math.round(audio.volume * 100) + "%";
      volume.style.setProperty("--fill", percent);
      volume.setAttribute("aria-valuetext", percent);
      mute.setAttribute("aria-pressed", String(silent));
      mute.setAttribute("aria-label", silent ? "取消静音" : "静音");
      loop.setAttribute("aria-pressed", String(audio.loop));
      loop.title = audio.loop ? "关闭单曲循环" : "开启单曲循环";
      loop.querySelector("span").textContent = audio.loop ? "循环" : "单次";
    }

    play.addEventListener("click", togglePlayback, { signal });
    audio.addEventListener("timeupdate", updateTime, { signal });
    audio.addEventListener("volumechange", updateOptions, { signal });
    audio.addEventListener("loadedmetadata", initialize, { signal });
    window.addEventListener("pageshow", initialize, { signal });
    seek.addEventListener("input", () => {
      audio.currentTime = Number(seek.value);
      updateTime();
    }, { signal });
    volume.addEventListener("input", () => {
      audio.volume = Number(volume.value);
      audio.muted = false;
      updateOptions();
    }, { signal });
    mute.addEventListener("click", () => {
      if (audio.volume === 0) {
        audio.volume = lastVolume;
        audio.muted = false;
      } else {
        audio.muted = !audio.muted;
      }
      updateOptions();
    }, { signal });
    loop.addEventListener("click", () => {
      audio.loop = !audio.loop;
      updateOptions();
    }, { signal });

    function initialize() {
      if (Number.isFinite(audio.duration)) total.textContent = formatTime(Math.round(audio.duration));
      updateTime();
      updateOptions();
      updateButtons();
    }
    initialize();
  };
})();
