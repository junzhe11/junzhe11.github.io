// 公开的项目地址和发布密钥。访问权限由数据库角色及站主会话决定。
(() => {
  "use strict";
  const base = "https://prmkmtpfsypvyhfypltn.supabase.co";
  const apikey = "sb_publishable_BS4RTW2JcevZKo4hsj2ekw_JvUpiBrf";
  async function send(path, body, token) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const headers = { apikey, "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    try {
      const res = await fetch(base + path, {
        method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
        redirect: "error", headers, signal: controller.signal, body: JSON.stringify(body)
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw Object.assign(new Error("服务请求未成功"), {
          status: res.status, code: String(error.error_code || error.code || ""),
          teamOnly: /not authorized|not allowed to send|team member/i.test(error.msg || error.message || "")
        });
      }
      if (res.status === 204 || res.headers.get("content-length") === "0") return null;
      const value = await res.text();
      return value ? JSON.parse(value) : null;
    } finally { clearTimeout(timeout); }
  }

  const rpc = (name, data, token) => {
    if (!["journey_visit","journey_totals","journey_admin"].includes(name)) throw new Error("无此接口");
    return send("/rest/v1/rpc/" + name, data, token);
  };
  const auth = (method, data, token) => {
    const endpoints = {
      otp: "/otp?redirect_to=" + encodeURIComponent("https://junzhe11.github.io/admin.html"),
      verify: "/verify", logout: "/logout?scope=local"
    };
    if (!Object.hasOwn(endpoints, method)) throw new Error("无此接口");
    return send("/auth/v1" + endpoints[method], data, token);
  };
  window.JourneyAPI = Object.freeze({rpc,auth,base,apikey});
})();
