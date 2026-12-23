// 此文件只负责展示授权后的聚合数据。是否允许查询和删除由服务端决定。
(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const text = (id, value) => { byId(id).textContent = value; };
  const create = (tag, value, css) => {
    const el = document.createElement(tag);
    if (value != null) el.textContent = value;
    if (css) el.className = css;
    return el;
  };
  const pageNames = {index:"首页", about:"关于我", journey:"成长足迹", life:"热爱与生活", future:"写给未来"};
  const deviceNames = {desktop:"电脑", mobile:"手机", tablet:"平板"};
  const formatter = new Intl.NumberFormat("zh-CN");
  const short = new Intl.NumberFormat("zh-CN", {notation:"compact", maximumFractionDigits:1});
  const dates = new Intl.DateTimeFormat("zh-CN", {
    timeZone:"Asia/Shanghai", month:"2-digit", day:"2-digit", year:"numeric",
    hour:"2-digit", minute:"2-digit", hourCycle:"h23"
  });
  const timeText = raw => {
    const date = new Date(raw);
    return Number.isFinite(date.getTime()) ? dates.format(date) : "时间未知";
  };
  const valid = n => Number.isSafeInteger(n) && n >= 0;
  const count = n => valid(n) ? formatter.format(n) : "—";
  const metricKeys = ["uv","pv","today_uv","today_pv","online"];
  const ranges = [...document.querySelectorAll("[data-days]")];
  const view = byId("admin-view");
  const dialog = byId("confirm-delete");
  const batch = 10;
  let generation = 0, period = 7, datesData = [], busy = false;
  let offset = 0, total = 0, deleting = null;

  // 柱图和数据表使用同一份数据。零浏览不画假柱，缺失数据不当作零。
  function drawTrend() {
    for (const b of ranges) b.setAttribute("aria-pressed", String(+b.dataset.days === period));
    const series = datesData.slice(-period);
    const chart = byId("trend-chart");
    const rows = byId("trend-rows");
    rows.replaceChildren();
    byId("chart-table").hidden = series.length === 0;
    for (const item of series.slice().reverse()) {
      const row = create("tr");
      const day = create("th", item.day);
      day.scope = "row";
      row.append(day, create("td", count(item.uv)), create("td", count(item.pv)));
      rows.append(row);
    }
    const max = Math.max(0,...series.flatMap(d=>[d.pv,d.uv]).filter(valid));
    if (max === 0) {
      chart.replaceChildren(create("p",series.length ? "这段时间还没有访问记录。" : "暂时没有趋势数据。","empty"));
      return;
    }
    const plot = create("div", null, period > 7 ? "plot month" : "plot");
    const grid = create("div", null, "plot-grid");
    const columns = create("div", null, "columns");
    const readout = create("p");
    readout.id = "chart-readout";
    const unit = 10 ** Math.floor(Math.log10(max / 4));
    const step = Math.max(1,Math.ceil(max / (4*unit)) * unit);
    const ticks = Math.ceil(max / step);
    const top = step * ticks;
    for (let i=0; i<=ticks; i++) {
      const line = create("div", null, "tick");
      line.style.bottom = (i / ticks * 100) + "%";
      line.setAttribute("aria-hidden","true");
      line.append(create("i",short.format(i * step)));
      grid.append(line);
    }
    series.forEach((d,index) => {
      const day = create("button", null, "day");
      day.type = "button";
      const label = d.day + "　访客 " + count(d.uv) + "　浏览 " + count(d.pv);
      day.setAttribute("aria-label",label);
      day.tabIndex = index === series.length-1 ? 0 : -1;
      const show = () => { readout.textContent = label; };
      if (index === series.length-1) show();
      for (const n of [d.uv,d.pv]) {
        const bar = create("i", null, "bar");
        bar.style.height = valid(n) ? (100*n/top) + "%" : "0";
        day.append(bar);
      }
      const last = series.length-1;
      if (period === 7 || index === last || (index % 6 === 0 && last - index >= 4)) {
        const tick = create("time",d.day.slice(5).replace("-","/"));
        tick.dateTime = d.day;
        day.append(tick);
      }
      day.addEventListener("pointerenter",show);
      day.addEventListener("click",show);
      day.addEventListener("focus",()=>{
        for (const el of columns.children) el.tabIndex = el===day ? 0 : -1;
        show();
      });
      day.addEventListener("keydown",event=>{
        if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
        event.preventDefault();
        const dest = {ArrowLeft:index-1, ArrowRight:index+1, Home:0, End:last}[event.key];
        columns.children[Math.max(0,Math.min(dest,last))].focus();
      });
      columns.append(day);
    });
    grid.append(columns);
    plot.append(readout,grid);
    chart.replaceChildren(plot);
  }
  for (const b of ranges) b.addEventListener("click",()=>{
    if (view.hidden) return;
    period = +b.dataset.days;
    drawTrend();
  });

  function drawPages(entries) {
    const pages = byId("pages");
    pages.replaceChildren();
    const sorted = entries.filter(d=>Object.hasOwn(pageNames,d.page) && valid(d.pv)).sort((a,b)=>b.pv-a.pv);
    if (!sorted.length) { pages.append(create("li","暂无页面数据。","empty")); return; }
    const top = Math.max(1,sorted[0].pv);
    for (const d of sorted) {
      const item = create("li");
      const rail = create("div",null,"rail");
      const bar = create("i");
      bar.style.width = (100*d.pv/top)+"%";
      rail.append(bar);
      item.append(create("span",pageNames[d.page]),rail, create("b",count(d.pv)));
      pages.append(item);
    }
  }

  function drawDevices(entries) {
    const devices = byId("devices");
    const rows = entries.filter(d=>Object.hasOwn(deviceNames,d.device) && valid(d.pv));
    const sum = rows.reduce((n,d)=>n+d.pv,0);
    if (!sum) { devices.replaceChildren(create("p","还没有设备访问记录。","empty")); return; }
    const meter = create("div",null,"meter");
    meter.setAttribute("aria-hidden","true");
    devices.replaceChildren(meter);
    for (const d of rows) {
      const pct = d.pv/sum*100;
      const segment = create("i",null,d.device);
      segment.style.width = pct + "%";
      meter.append(segment);
      const row = create("div",null,"split");
      const name = create("span");
      name.append(create("i",null,"device-dot " + d.device),deviceNames[d.device]);
      row.append(name,create("small",count(d.pv)+" 次"),create("b",pct.toFixed(1)+"%"));
      devices.append(row);
    }
  }

  function lock(next) {
    busy = next;
    byId("refresh").disabled = busy;
    byId("previous").disabled = busy || offset === 0;
    byId("next").disabled = busy || offset + batch >= total;
    byId("guestbook").setAttribute("aria-busy", String(busy));
    for (const button of byId("messages").querySelectorAll("button")) button.disabled = busy;
  }

  function drawMessages(page, startAt) {
    if (!page || !Array.isArray(page.items) || !valid(page.total)) throw Error("留言格式异常");
    const list = byId("messages");
    offset = startAt;
    total = page.total;
    text("message-total", count(total)+" 条");
    text("message-state",!total ? "还没有公开留言。" : "");
    list.replaceChildren();
    for (const msg of page.items) {
      const row = create("li");
      const head = create("div",null,"message-head");
      const stamp = create("time",timeText(msg.created_at));
      stamp.dateTime = msg.created_at;
      const remove = create("button","删除");
      remove.type = "button";
      remove.setAttribute("aria-label","删除 " + msg.nickname + " 的留言");
      remove.addEventListener("click",()=>{
        if (busy || view.hidden) return;
        deleting = msg.id;
        text("delete-preview",msg.nickname + "\n" + msg.body);
        dialog.showModal();
      });
      // 昵称及留言按纯文本处理，不能将其拼接为 HTML。
      head.append(create("strong",msg.nickname),stamp,remove);
      row.append(head,create("p",msg.body));
      list.append(row);
    }
    byId("pagination").hidden = total <= batch;
    text("page", (1 + Math.floor(offset / batch)) + " / " + Math.max(1,Math.ceil(total/batch)));
  }
  async function move(delta) {
    const target = offset + delta * batch;
    if (busy || view.hidden || target < 0 || target >= total) return;
    const ticket = generation;
    lock(true);
    text("message-state","正在读取留言…");
    try {
      let next = await window.JourneyAdmin.messages(target);
      if (ticket !== generation) return;
      let startAt = target;
      if (target && !next.items.length) {
        // 同一时间有人从其他设备删除最后一页时，返回首页。
        next = await window.JourneyAdmin.messages(0);
        startAt = 0;
      }
      if (ticket !== generation) return;
      drawMessages(next,startAt);
      byId("messages-head").focus({preventScroll:true});
      byId("guestbook").scrollIntoView({block:"start"});
    } catch {
      if (ticket === generation) text("message-state","无法读取这一页，已保留原来的留言，请稍后重试。");
    } finally {
      if (ticket === generation) lock(false);
    }
  }
  byId("previous").addEventListener("click",()=>move(-1));
  byId("next").addEventListener("click",()=>move(1));
  byId("cancel-delete").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("close",()=>{
    deleting = null;
    text("delete-preview","");
  });

  async function reload(id) {
    if (busy || view.hidden) return;
    const ticket = generation;
    lock(true);
    let removed = false;
    const notice = id ? "message-state" : "admin-status";
    text(notice, id ? "正在删除留言…" : "正在刷新…");
    try {
      if (id) {
        removed = await window.JourneyAdmin.remove(id);
        if (ticket !== generation) return;
        if (!removed) {
          text(notice,"没有删除记录，请刷新确认留言是否仍然存在。");
          return;
        }
        text(notice,"留言已删除，正在更新列表…");
      }
      await window.JourneyAdmin.reload();
      if (removed && !view.hidden && generation === ticket+1) text(notice,"留言已删除。");
    } catch {
      if (ticket === generation) {
        text(notice, removed ? "留言已删除，请刷新以更新列表。" :
          (id ? "无法确认删除结果，请先刷新列表。" : "刷新失败，请稍后再试。"));
      }
    } finally {
      if (ticket === generation) lock(false);
    }
  }
  byId("delete-message").addEventListener("click",()=>{
    const id = deleting;
    dialog.close();
    if (id) reload(id);
  });
  byId("refresh").addEventListener("click",()=>reload(null));

  function start(data) {
    const opening = view.hidden;
    generation++;
    if (dialog.open) dialog.close();
    text("admin-status","");
    text("as-of",timeText(data.as_of) + " 更新");
    for (const key of metricKeys) text(key.replace("_","-"),count(data[key]));
    datesData = (data.days || []).filter(d=>typeof d.day === "string");
    drawTrend();
    drawPages(data.pages || []);
    drawDevices(data.devices || []);
    drawMessages(data.messages,0);
    lock(false);
    byId("login-view").hidden = true;
    view.hidden = false;
    if (opening) byId("dashboard-title").focus({preventScroll:true});
  }
  function stop() {
    generation++;
    view.hidden = true;
    if (dialog.open) dialog.close();
    deleting = null;
    datesData = [];
    total = offset = 0;
    period = 7;
    byId("chart-table").open = false;
    for (const id of ["admin-status","as-of","trend-chart","trend-rows","pages","devices","message-total",
       "messages","message-state","page","delete-preview", ...metricKeys.map(key=>key.replace("_","-"))]) {
      byId(id).replaceChildren();
    }
    lock(false);
    byId("login-view").hidden = false;
  }
  window.JourneyDashboard = {start, stop};
})();
