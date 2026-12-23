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
  const list = document.querySelector(".messages");
  const status = document.getElementById("message-status");
  const storageNote = document.getElementById("storage-note");
  const key = "zys.journey.messages.v1";
  let canSave = true;

  // 隐私模式、磁盘配额或损坏的记录都可能妨碍读写。保留已有数据，不强行覆盖。
  function useTemporaryMode() {
    canSave = false;
    storageNote.textContent = "当前浏览器无法读写本地留言。新留言只在这里临时显示，切页或刷新后会消失，也不会发送给我。";
  }

  function readMessages() {
    try {
      const saved = localStorage.getItem(key);
      if (saved === null) return [];
      const items = JSON.parse(saved);
      const valid = Array.isArray(items) && items.every(item =>
        item && typeof item.name === "string" && typeof item.text === "string" &&
        Number.isFinite(item.date) && !Number.isNaN(new Date(item.date).getTime())
      );
      if (!valid) throw new Error("留言数据格式异常");
      return items;
    } catch {
      useTemporaryMode();
      return [];
    }
  }

  function renderMessages() {
    list.replaceChildren();
    messages.forEach(item => {
      // textContent 会将 HTML 标签当成普通文字，昵称和留言都不能变成可执行代码。
      const row = document.createElement("li");
      const author = document.createElement("h3");
      const body = document.createElement("p");
      const time = document.createElement("time");
      const date = new Date(item.date);
      author.textContent = item.name;
      body.textContent = item.text;
      time.dateTime = date.toISOString();
      time.textContent = date.toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
      row.append(author, body, time);
      list.append(row);
    });
  }

  let messages = readMessages();
  renderMessages();

  function updateCount() {
    counter.textContent = message.value.length + " / " + message.maxLength;
  }
  form.addEventListener("input", event => {
    event.target.removeAttribute("aria-invalid");
    status.textContent = "";
    updateCount();
  }, { signal });

  form.addEventListener("submit", event => {
    event.preventDefault();
    const name = nickname.value.trim();
    const text = message.value.trim();
    // required 不会排除只输入空格的情况，所以在去掉首尾空白后再检查。
    for (const field of [nickname, message]) {
      if (!field.value.trim() || field.value.length > field.maxLength) {
        status.textContent = field === nickname ? "请输入 1 至 20 个字符的昵称。" : "请输入 1 至 300 个字符的留言。";
        field.setAttribute("aria-invalid", "true");
        field.focus();
        return;
      }
    }

    // 提交前再读取一次，保留其他标签页刚保存的留言。
    if (canSave) {
      const latest = readMessages();
      if (canSave) messages = latest;
    }
    messages.unshift({ name, text, date: Date.now() });
    if (canSave) {
      try {
        localStorage.setItem(key, JSON.stringify(messages));
      } catch {
        useTemporaryMode();
      }
    }
    renderMessages();
    form.reset();
    updateCount();
    status.textContent = canSave
      ? "留言已保存在当前浏览器中。"
      : "留言已临时显示，未能保存。切页或刷新后会消失。";
  }, { signal });
  // 默认禁止没有脚本的表单把姓名和留言作为 GET 参数发送。
  form.querySelector('[type="submit"]').disabled = false;
  updateCount();
};
