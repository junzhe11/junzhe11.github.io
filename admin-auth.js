// 静态管理页不存放特权密钥。登录采用 Supabase Auth 的一次性邮件凭证。
// 服务端检查已验证邮箱、登录方式、有效会话与首次绑定的用户 UUID。
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const form = $("login-form"), input = $("admin-email"), send = $("send-link");
  const info = $("login-status"), slot = $("verify-slot");
  const api = window.JourneyAPI, view = window.JourneyDashboard;
  const fragment = new URLSearchParams(location.hash.slice(1));
  const callback = fragment.get("access_token");
  const badLink = fragment.has("error") || new URLSearchParams(location.search).has("error");
  if (location.hash || location.search) history.replaceState(null, "", location.pathname);
  for (const key of [...fragment.keys()]) fragment.delete(key);

  const home = "https://junzhe11.github.io";
  if (!api || !view || window.self !== window.top || location.origin !== home) {
    send.disabled = true;
    info.textContent = "请直接在正式网站打开管理后台。";
    return;
  }
  let token = null, expires = 0, expiryTimer, waitTimer;
  const sessionKey = "journey.owner.tab.journey-web";
  function forget(reason) {
    clearTimeout(expiryTimer);
    token = null;
    expires = 0;
    try { sessionStorage.removeItem(sessionKey); } catch { /* 不持久化 */ }
    view.stop();
    input.value = "";
    slot.replaceChildren();
    slot.hidden = true;
    info.textContent = reason;
    send.disabled = false;
    input.disabled = false;
    clearTimeout(waitTimer);
  }
  // 只用令牌里的过期时间提前关闭界面。权限始终以服务端返回为准。
  function expiry(t) {
    try {
      const part = t.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
      return Number(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), x => x.charCodeAt(0)))).exp)*1000;
    } catch { return 0; }
  }
  async function command(operation, params={}) {
    const current = token;
    if (!current || Date.now() >= expires) {
      forget("登录已过期，请重新验证邮箱。");
      throw new Error("expired");
    }
    try {
      const result = await api.rpc("journey_admin",{operation,...params},current);
      if (current !== token) throw new Error("ended");
      return result;
    } catch (err) {
      if (token === current && [401,403].includes(err.status)) {
        forget("当前会话没有管理权限，请用站主邮箱重新登录。");
      }
      throw err;
    }
  }
  async function reload() {
    const data = await command("summary");
    if (token) view.start(data);
  }
  window.JourneyAdmin = Object.freeze({
    reload,
    messages: offset => command("messages",{skip_count:offset}),
    remove: id => command("delete",{item_id:id})
  });
  async function login(access) {
    const until = expiry(access);
    if (!Number.isFinite(until) || until <= Date.now()) {
      forget("验证已过期，请重新申请登录邮件。");
      return;
    }
    input.disabled = send.disabled = true;
    info.textContent = "正在核对管理权限…";
    expires = until;
    token = access;
    try {
      await reload();
      if (token !== access) return;
      try { sessionStorage.setItem(sessionKey,access); } catch { /* 当前页面内仍可使用 */ }
      expiryTimer = setTimeout(() => forget("登录已过期，请重新验证邮箱。"),until-Date.now());
      info.textContent = "";
      slot.replaceChildren();
      slot.hidden = true;
    } catch {
      if (!token) return;
      forget("管理数据暂时无法加载，请检查网络后重试。");
    }
  }
  $("sign-out").addEventListener("click",async () => {
    const prior = token;
    forget("已退出当前会话。");
    input.focus();
    if (prior) {
      try { await api.auth("logout",{},prior); }
      catch { if (!token) info.textContent = "已清除本页登录信息，服务端退出未确认。"; }
    }
  });
  window.addEventListener("pageshow", e => {
    if (e.persisted && token) {
      view.stop();
      login(token);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && token && Date.now()>=expires) forget("登录已过期，请重新验证邮箱。");
  });

  function mailError(error) {
    if (error.teamOnly || error.code === "email_address_not_authorized")
      return "项目的默认邮件服务只向团队成员发信，请检查团队成员邮箱。";
    if (error.status===429 || error.code==="over_email_send_rate_limit")
      return "发送次数已达限制，请先查看刚收到的邮件，稍后再试。";
    if (error.status===422) return "邮箱不可用，请检查管理员邮箱与项目发信设置。";
    return "暂时无法发送邮件，请检查网络与邮箱设置后重试。";
  }

  function offerVerification(email) {
    slot.hidden = false;
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "已有邮件？验证登录";
    const explanation = document.createElement("p");
    explanation.textContent = "请点击最新邮件中的登录按钮，直接进入本站管理后台。也可复制未使用的原始链接或输入邮件验证码，在这里验证。请勿分享登录凭证。";
    const verify = document.createElement("form");
    verify.method = "post";
    const label = document.createElement("label");
    label.htmlFor = "mail-proof";
    label.textContent = "邮件验证码或一次性登录链接";
    const proof = document.createElement("input");
    proof.id = "mail-proof";
    proof.type = "password";
    proof.autocomplete = "one-time-code";
    proof.required = true;
    proof.maxLength = 4096;
    const confirm = document.createElement("button");
    confirm.type = "submit";
    confirm.textContent = "验证并登录";
    verify.append(label,proof,confirm);
    details.append(summary,explanation,verify);
    slot.replaceChildren(details);
    verify.addEventListener("submit",async e=>{
      e.preventDefault();
      if (confirm.disabled) return;
      const value = proof.value.trim();
      let body;
      try {
        if (/^[0-9]{6,10}$/.test(value)) body={type:"email",email,token:value};
        else {
          const link = new URL(value);
          const hash = link.searchParams.get("token");
          if (link.origin !== api.base || link.pathname !== "/auth/v1/verify" ||
              !["email","signup","magiclink"].includes(link.searchParams.get("type")) ||
              !hash || !/^[A-Za-z0-9_-]{24,180}$/.test(hash)) throw new Error("invalid");
          body = {type:"email",token_hash:hash};
        }
      } catch {
        info.textContent="请使用最新收到的原始邮件链接或验证码。";
        return;
      }
      proof.value="";
      confirm.disabled=true;
      info.textContent="正在验证…";
      try {
        const auth=await api.auth("verify",body);
        if (!auth?.access_token) throw new Error("no session");
        await login(auth.access_token);
      } catch { info.textContent="验证失败，请检查邮件是否过期或已使用。"; }
      finally { confirm.disabled=false; }
    });
    return details;
  }

  const owner = "15517505000@163.com"; // 同联系页公开地址，仅用于避免误发。
  const details = offerVerification(owner);
  form.addEventListener("submit",async event => {
    event.preventDefault();
    if (send.disabled) return;
    if (input.value.trim().toLowerCase() !== owner) {
      info.textContent="请使用本站管理员邮箱。";
      return;
    }
    send.disabled=true;
    info.textContent="正在申请登录邮件…";
    try {
      await api.auth("otp",{email:owner,create_user:true});
      info.textContent="请打开最新邮件，点击按钮进入管理后台。若未收到，请检查垃圾邮件。";
      const step=slot.contains(details) ? details : offerVerification(owner);
      step.open=true;
      waitTimer=setTimeout(()=>{if(!token) send.disabled=false;},61000);
    } catch (err) {
      info.textContent=mailError(err);
      send.disabled=false;
    }
  });
  let existing;
  try { existing=sessionStorage.getItem(sessionKey); } catch { /* 当前标签页内存登录 */ }
  if (callback || existing) login(callback || existing);
  else if (badLink) info.textContent="登录链接无效或已过期，请重新申请。";
})();
