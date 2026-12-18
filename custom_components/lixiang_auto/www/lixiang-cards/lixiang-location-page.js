
// —— 图标回退（内置资源）——
// /local/lixiang-icons 缺失时，img onerror 自动切到集成内置路径。
const __lxIconFallback = (typeof window !== "undefined" && (window.__lxIconFallback = window.__lxIconFallback || function (img) {
  if (img.dataset.lxFb) return;
  img.dataset.lxFb = "1";
  const s = img.getAttribute("src") || "";
  const rel = s.replace(/^\/local\/lixiang-icons\//, "");
  if (rel === s) return;
  img.src = "/lixiang_auto/lixiang-icons/" + rel;
})) || function (img) {};


/**
 * lixiang-location-page —— 车辆位置（二级页，对齐 App）
 *
 * App 实测结构（截图 1260×2844 @3x）：
 *   地图占 64%，车辆图标居中，左下「闪灯/鸣笛」浮动按钮
 *   地址卡：完整地址 + 距您 xx m + 导航按钮
 *   驻车照片：3 路（俯视/前/后）+ 时间 + 重新拍照
 *
 * 实体：
 *   device_tracker.车辆位置（lat/lon）
 *   button.闪灯 / 鸣笛 / 远程拍照
 *   sensor.360 拍照状态 / 拍照信息
 *
 * 能力边界：
 *   ✅ 驻车照片可显示（2026-10-03 打通）：
 *      VSS 拍照时间 → 构造 5 路 OSS key → lixiang_auto.get_svm_photo
 *      换签名 URL → <img>。链路逆向自 5 月抓包。
 *   ✅ 闪灯/鸣笛 可触发
 *   ⚠️ 触发拍照（button.远程拍照）实测 2009 —— 与充电同因，需 JOB 通道
 */

const CARD_TAG = "lixiang-location-page";
const BUILTIN_ICON_BASE = "/lixiang_auto/lixiang-icons";
const DEFAULT_ICON_BASE = "/local/lixiang-icons";   // 用户自定义优先
const BUILTIN_FONT_BASE = "/lixiang_auto/lixiang-fonts";
const DEFAULT_FONT_BASE = "/local/lixiang-fonts";   // 用户自定义优先
let __iconBase = DEFAULT_ICON_BASE;   // setConfig 可覆盖
const __iconFallback = BUILTIN_ICON_BASE;

// ★ 2026-10-14 统一导航助手：**先问外壳**（lx-navigate 事件），被接管就不改 URL。
//   背景：外壳（lixiang-app）只能靠猴补丁拦 history.pushState；一旦 HA 路由
//   抢在它前面处理，子卡片内的"返回/入口"会真的切 HA 视图 → 车主反馈
//   「点击都回到首页」。改为显式事件：外壳在则内部切换，不在则回退 HA 路由。
function lxNavigate(card, path) {
  if (!path || !card) return;
  let handled = false;
  try {
    const ev = new CustomEvent("lx-navigate", {
      detail: { path }, bubbles: true, composed: true, cancelable: true,
    });
    handled = !card.dispatchEvent(ev);          // 被 preventDefault → 父级已接管
  } catch (e) { handled = false; }
  if (handled) return;
  history.pushState(null, "", path);
  card.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true }));
}

// —— 图标基址自动降级（★ 2026-10-14）——
// 为什么需要：快捷按钮等图标是 **JS 赋值**的（img.src = ...），没有 HTML 属性
// 可挂 onerror 回退 → 用户机器上没有 /local/lixiang-icons 时**永久破图**
// （车主实测：别人家的 L8 八个快捷按钮全是破图）。
// 做法：整页只探一次 /local/lixiang-icons（用 Image 探测，**不做 DOM 查询** ——
// HA 卡片在 Shadow DOM 内，document 级选择器查不到；见
// tests/test_frontend_cards.py::test_cards_no_global_dom_query）。
// 探测失败 → 把本模块的图标基址切到集成内置路径。
// 必须放在 __iconBase 声明**之后**（否则 TDZ 抛错，探测静默失效）。
{
  const __toBuiltin = () => { __iconBase = __iconFallback; };
  if (typeof window !== "undefined") {
    if (window.__lxIconBaseMissing) {
      __toBuiltin();
    } else {
      window.__lxIconCbs = window.__lxIconCbs || [];
      window.__lxIconCbs.push(__toBuiltin);
      if (!window.__lxIconProbing) {
        window.__lxIconProbing = true;
        const __p = new Image();
        __p.onerror = () => {
          window.__lxIconBaseMissing = true;
          (window.__lxIconCbs || []).forEach(fn => { try { fn(); } catch (e) { /* 忽略 */ } });
        };
        __p.src = DEFAULT_ICON_BASE + "/ic_home_battery.webp";
      }
    }
  }
}

let __fontBase = DEFAULT_FONT_BASE;

const STYLE = `
  @font-face { font-family:"Licium"; src:url("/local/lixiang-fonts/licium_regular.ttf"); font-weight:400; font-display:swap; }
  @font-face { font-family:"Licium"; src:url("/local/lixiang-fonts/licium_medium.ttf");  font-weight:500; font-display:swap; }
  @font-face { font-family:"LxNum";  src:url("/lixiang_auto/lixiang-fonts/roboto_medium_numbers.ttf"); font-display:swap; }
  lixiang-location-page { display:block;
    --lx-blue:#0A58F6; --lx-t1:#1A1A1A; --lx-t2:#666; --lx-t3:#9A9A9A;
    --lx-green:#34C759; --lx-orange:#FF9500;
    --lx-card:#F7F7F9; --lx-bg:#FFF; --lx-line:#F0F0F2; }
  @media (prefers-color-scheme: dark) {
    lixiang-location-page { --lx-t1:#F2F2F7; --lx-t2:#AEAEB2; --lx-t3:#8E8E93;
            --lx-card:#1C1C1E; --lx-bg:#000; --lx-line:#2C2C2E; --lx-blue:#4C9AFF; }
  }
    .root[data-theme="dark"] { --lx-t1:#F2F2F7; --lx-t2:#AEAEB2; --lx-t3:#8E8E93;
            --lx-card:#1C1C1E; --lx-bg:#000; --lx-line:#2C2C2E; --lx-blue:#4C9AFF; }
    .root[data-theme="light"] { --lx-t1:#1A1A1A; --lx-t2:#666; --lx-t3:#9A9A9A;
            --lx-card:#F7F7F9; --lx-bg:#FFF; --lx-line:#F0F0F2; --lx-blue:#0A58F6; }
  .root { container-type:inline-size; background:var(--lx-bg); color:var(--lx-t1); padding-bottom:20px;
    font-family:"Licium",-apple-system,"PingFang SC",sans-serif; }

  /* ── 地图区 ── */
  .mapwrap { position:relative; height:646px; background:#E8EEF4; overflow:hidden; }
  /* ── 自建地图（高德瓦片，免 key/免登录）── */
  .tiles { position:absolute; inset:0; cursor:grab; touch-action:none; }
  .tiles.grabbing { cursor:grabbing; }
  .tiles img { position:absolute; width:256px; height:256px; user-select:none;
               pointer-events:none; -webkit-user-drag:none; }
  /* ★ 2026-10-03：车标改为【小车图形】（对齐 App）——
     原来是个 36px 大圆点，太大且不像车，无法表达"车辆位置"。
     小车用已有的 icon_car_loc.webp，尺寸收小到 22px。 */
  /* ★ v1.8.1：车标改为自绘俯视车形（原来 22px 位图糊成一团） */
  /* ★ v1.8.2：去掉白描边（车主："有个白边不好看"），尺寸收到原来的 2/3 */
  .puck, #simcar { position:absolute; width:41px; height:41px;
          margin:-20.5px 0 0 -20.5px; pointer-events:none;
          display:flex; align-items:center; justify-content:center;
          filter:drop-shadow(0 2px 4px rgba(0,0,0,.55)); }
  .puck { z-index:4; }
  .tiles { will-change:transform; }
  /* ★ v1.8.3 轨迹点气泡（地址）*/
  .trkpop { position:absolute; z-index:9; max-width:min(84%,300px); padding:9px 12px;
            background:rgba(26,30,36,.95); color:#fff; border-radius:11px;
            font-size:12.5px; line-height:1.45; pointer-events:none; opacity:0;
            transition:opacity .14s, left .1s, top .1s; transform:translate(-50%,-100%);
            box-shadow:0 6px 22px rgba(0,0,0,.35); }
  .trkpop.on { opacity:1; }
  .trkpop:after { content:""; position:absolute; left:50%; bottom:-6px; margin-left:-6px;
            border:6px solid transparent; border-top-color:rgba(26,30,36,.95); border-bottom:0; }
  .trkpop .ad { display:block; margin-top:4px; color:#C3CCD6; font-size:11.5px;
            word-break:break-all; }
  .puck svg, #simcar svg { width:27px; height:41px; display:block; }
  /* ★ v1.8.4：车模用车主提供的俯视位图（41×41 方框内 contain，车长 41px、车宽 ≈18px） */
  .puck img, #simcar img { width:41px; height:41px; object-fit:contain; display:block;
          -webkit-user-drag:none; user-select:none; }
  .mapctl { position:absolute; right:12px; bottom:12px; display:flex;
            flex-direction:column; gap:6px; z-index:5; }
  .mapctl span { width:32px; height:32px; border-radius:8px;
                 background:rgba(255,255,255,.96); display:flex;
                 align-items:center; justify-content:center; font-size:17px;
                 color:#333; cursor:pointer; box-shadow:0 1px 4px rgba(0,0,0,.16);
                 user-select:none; }
  .mapctl span:active { transform:scale(.93); }
  .mapwrap iframe { width:100%; height:100%; border:0; }
  .mapwrap .ph { position:absolute; inset:0; display:flex; flex-direction:column;
                 align-items:center; justify-content:center; gap:10px;
                 font-size:12.5px; color:var(--lx-t3); text-align:center; padding:0 30px; }
  .mapwrap .ph .car { width:44px; height:62px; }
  .back { position:absolute; left:14px; top:14px; width:38px; height:38px;
          border-radius:50%; background:rgba(255,255,255,.95); display:flex;
          align-items:center; justify-content:center; cursor:pointer; z-index:3;
          box-shadow:0 1px 5px rgba(0,0,0,.12); }
  .back img { width:19px; height:19px; opacity:.75; }
  /* 浮动按钮 */
  .floats { position:absolute; left:14px; bottom:14px; display:flex; gap:9px; z-index:3; }
  .fbtn { display:inline-flex; align-items:center; gap:6px; font-size:13px;
          padding:9px 15px; border-radius:22px; background:rgba(255,255,255,.97);
          box-shadow:0 2px 8px rgba(0,0,0,.13); cursor:pointer;
          transition:transform .13s; white-space:nowrap; }
  .fbtn:active { transform:scale(.94); }
  .fbtn img { width:17px; height:17px; }
  .fbtn.busy { opacity:.55; }

  /* ══ v1.8.0：图层 / 行驶轨迹 / 模拟动画 ══ */
  .topctl { position:absolute; right:14px; top:14px; display:flex; gap:8px; z-index:6; }
  .tbtn { display:inline-flex; align-items:center; gap:5px; height:34px; padding:0 14px;
          border-radius:17px; background:rgba(255,255,255,.97); font-size:13px;
          color:#222; box-shadow:0 2px 8px rgba(0,0,0,.14); cursor:pointer;
          white-space:nowrap; transition:transform .12s; }
  .tbtn:active { transform:scale(.94); }
  .tbtn.on { background:#1B1F27; color:#fff; }
  .fbtn.on { background:#1B1F27; color:#fff; }
  .fbtn.on img { filter:brightness(0) invert(1); }
  #trackcv { position:absolute; inset:0; width:100%; height:100%;
             pointer-events:none; z-index:3; display:none; }
  #trackcv.on { display:block; }
  #simcar { z-index:7; display:none; }
  #simcar svg { transform-origin:50% 50%; }
  #simcar.on { display:block; }
  /* 轨迹顶栏：时段 + 关闭 */
  .trk-hd { position:absolute; left:14px; right:14px; top:14px; z-index:8;
            display:none; align-items:center; gap:10px; }
  .trk-hd.on { display:flex; }
  .trk-hd .sp { display:inline-flex; gap:3px; padding:4px; border-radius:20px;
                background:rgba(255,255,255,.97); box-shadow:0 2px 8px rgba(0,0,0,.14); }
  .trk-hd .sp i { font-style:normal; font-size:12.5px; padding:5px 11px;
                  border-radius:16px; color:#444; cursor:pointer; white-space:nowrap; }
  .trk-hd .sp i.on { background:#1B1F27; color:#fff; }
  /* 退出按钮：与页面返回按钮同款（38px 白圆 + 1px 描边 + 返回箭头） */
  .trk-hd .x { width:38px; height:38px; border-radius:50%;
               background:rgba(255,255,255,.95); border:1px solid #E3E3E8;
               display:flex; align-items:center; justify-content:center;
               cursor:pointer; box-shadow:0 1px 5px rgba(0,0,0,.12); flex:0 0 auto; }
  .trk-hd .x:active { transform:scale(.93); }
  .trk-hd .x img { width:19px; height:19px; opacity:.75; }
  .trk-hd .sp { margin-left:auto; }
  /* 轨迹底栏：统计 + 模拟 */
  .trk-ft { position:absolute; left:12px; right:12px; bottom:12px; z-index:8;
            display:none; flex-direction:column; gap:7px; }
  .trk-ft.on { display:flex; }
  .trk-ft .card { background:rgba(255,255,255,.97); border-radius:14px;
                  box-shadow:0 2px 10px rgba(0,0,0,.16); padding:9px 13px; }
  .trk-ft .stat { display:flex; gap:13px; font-size:12px; color:#666; flex-wrap:wrap;
                  align-items:baseline; }
  .trk-ft .stat b { font-family:"LxNum",sans-serif; font-size:15px; color:#111;
                    font-weight:600; margin-right:2px; }
  .trk-ft .stat .m { color:#00B3A4; }
  .trk-ft .ops { display:flex; align-items:center; gap:5px; }
  .trk-ft .pb { flex:1; height:34px; border-radius:10px; background:#1B1F27; color:#fff;
                font-size:13px; display:flex; align-items:center; justify-content:center;
                gap:6px; cursor:pointer; user-select:none; }
  .trk-ft .pb.off { background:#E6E6EA; color:#9A9A9A; }
  .trk-ft .pb .ic { width:16px; height:16px; margin-right:2px; }
  .trk-ft .pb.off .ic { fill:#9A9A9A; }
  .trk-ft .pb2 { width:30px; height:34px; border-radius:10px; background:#F0F0F2;
                 display:flex; align-items:center; justify-content:center; cursor:pointer; }
  .trk-ft .pb2:active { transform:scale(.93); }
  .trk-ft .pb2 svg { width:16px; height:16px; }
  .trk-ft .spd { display:flex; gap:3px; padding:3px; border-radius:9px; background:#F0F0F2; }
  .trk-ft .spd i { font-style:normal; font-size:11px; padding:4px 6px;
                   border-radius:7px; color:#555; cursor:pointer; }
  .trk-ft .spd i.on { background:#1B1F27; color:#fff; }
  /* 无卫星图提示 */
  .notip { position:absolute; left:50%; bottom:80px; transform:translateX(-50%) translateY(6px);
           background:rgba(20,22,28,.86); color:#fff; font-size:12px; padding:7px 14px;
           border-radius:16px; opacity:0; pointer-events:none; transition:.18s; z-index:9; }
  .notip.on { opacity:1; transform:translateX(-50%) translateY(0); }
  /* v1.8.0：轨迹模式下隐藏与本页无关的浮层 */
  .mapwrap.trkmode .floats .fbtn:not(#btn-layer) { display:none; }
  .mapwrap.trkmode .mapctl { display:none; }
  .mapwrap.trkmode .puck { display:none !important; }
  .mapwrap.trkmode .tbtn#btn-track { display:none; }
  .mapwrap.trkmode .back { display:none; }

  /* ── 地址卡 ── */
  .addr { padding:16px 20px 14px; display:flex; align-items:flex-start; gap:12px; }
  .addr .tx { flex:1; min-width:0; }
  .addr .a { font-size:16px; font-weight:500; line-height:1.4; }
  .addr .d { font-size:13px; color:var(--lx-t3); margin-top:6px; }
  .nav { width:46px; height:46px; border-radius:50%; background:var(--lx-card);
         display:flex; align-items:center; justify-content:center; cursor:pointer;
         flex:0 0 auto; transition:transform .13s; }
  .nav:active { transform:scale(.92); }
  .nav img { width:22px; height:22px; }

  /* ── 驻车照片 ── */
  .sec { padding:12px 0 0; border-top:8px solid var(--lx-card); }
  .sechd { display:flex; align-items:center; gap:10px; padding:14px 20px 10px; }
  .sechd .t { font-size:16px; font-weight:500; }
  .sechd .ts { font-size:12.5px; color:var(--lx-t3); margin-top:3px; }
  .sechd .ra { margin-left:auto; display:inline-flex; align-items:center; gap:6px;
               font-size:13px; padding:8px 14px; border-radius:20px;
               background:var(--lx-card); cursor:pointer; }
  .sechd .ra img { width:16px; height:16px; }
  .photos { display:flex; gap:10px; padding:0 20px 6px; overflow-x:auto;
            scrollbar-width:none; }
  .photos::-webkit-scrollbar { display:none; }
  .ph { flex:0 0 auto; width:150px; height:100px; border-radius:12px;
        background:#2A2A2E; position:relative; overflow:hidden;
        display:flex; align-items:flex-end; }
  .ph img { width:100%; height:100%; object-fit:cover; }
  .ph .lbl { position:absolute; left:8px; top:8px; font-size:11px; color:#fff;
             background:rgba(0,0,0,.45); padding:2px 7px; border-radius:6px; }
  .ph { cursor:pointer; }
  .ph:active { transform:scale(.97); }
  .ph .zoom { position:absolute; right:6px; bottom:6px; width:20px; height:20px;
              border-radius:50%; background:rgba(0,0,0,.5); color:#fff;
              display:flex; align-items:center; justify-content:center;
              font-size:12px; line-height:1; }
  /* ── 照片大图查看（点缩略图打开）── */
  .lightbox { position:fixed; inset:0; background:rgba(0,0,0,.92); z-index:9999;
              display:none; flex-direction:column; }
  .lightbox.on { display:flex; }
  .lightbox .lbhd { display:flex; align-items:center; gap:10px;
                    padding:14px 18px; color:#fff; font-size:15px; }
  .lightbox .lbx { margin-left:auto; font-size:22px; cursor:pointer;
                   width:32px; height:32px; display:flex; align-items:center;
                   justify-content:center; border-radius:50%;
                   background:rgba(255,255,255,.14); }
  .lightbox .lbbody { flex:1; display:flex; align-items:center;
                      justify-content:center; padding:0 14px 22px; }
  .lightbox img { max-width:100%; max-height:100%; object-fit:contain;
                  border-radius:10px; }
  .lightbox .lbnav { display:flex; gap:8px; justify-content:center;
                     padding:0 0 18px; }
  .lightbox .lbnav span { padding:7px 15px; border-radius:18px;
                          background:rgba(255,255,255,.14); color:#fff;
                          font-size:13px; cursor:pointer; }
  .lightbox .lbnav span.on { background:var(--lx-blue); }
  .ph .none { position:absolute; inset:0; display:flex; align-items:center;
              justify-content:center; font-size:11px; color:rgba(255,255,255,.5);
              text-align:center; padding:0 10px; line-height:1.5; }
  .tip { padding:10px 20px 0; font-size:11.5px; color:var(--lx-t3); line-height:1.6; }
  .toast { position:fixed; left:50%; bottom:90px; transform:translate(-50%,14px);
           background:rgba(0,0,0,.84); color:#fff; font-size:13px; padding:10px 18px;
           border-radius:11px; opacity:0; pointer-events:none; transition:.22s; z-index:9; }
  .toast.show { opacity:1; transform:translate(-50%,0); }
  .toast.ok { background:rgba(28,150,70,.92); }
  .toast.err { background:rgba(200,40,40,.92); }
  /* 无障碍：键盘焦点 + 动效偏好 */
  [role="button"]:focus-visible, [role="switch"]:focus-visible,
  .btn:focus-visible, button:focus-visible {
    outline:2.5px solid var(--lx-blue); outline-offset:2px; border-radius:8px; }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration:.01ms !important;
      transition-duration:.01ms !important; } }

    /* ── 手机断点（≤480px）── */
    @container (max-width: 480px) {
      .grid, .row3 { grid-template-columns: minmax(0,1fr); }
    }
`;

class LixiangLocationPage extends HTMLElement {
  setConfig(c) { this._config = c || {}; this._busy = {}; this._built = false; }
  set hass(h) { this._hass = h; if (!this._built) this._build(); this._update(); }
  getCardSize() { return 18; }
  disconnectedCallback() {
    if (this._tt) clearTimeout(this._tt);
    this._stopSim();
  }

  _autoBind() {
    if (this._bindCache) return this._bindCache;
    let out = {};
    try { const AB = window.LixiangAutoBind;
      if (AB && this._hass) out = new AB(this._hass, this._config || {}).resolve() || {};
    } catch (e) {}
    if (out && Object.keys(out).length) this._bindCache = out;
    return out;
  }
  _eid(f) {
    const m = (this._config || {})[f];
    if (typeof m === "string" && m.includes(".")) return m;
    return (this._autoBind() || {})[f] || null;
  }
  _st(id) { return (id && this._hass) ? this._hass.states[id] : null; }
  _txt(id) { const s = this._st(id);
             return (s && !["unknown","unavailable"].includes(s.state)) ? s.state : null; }

  _a11y(el, label, handler) {
    if (!el || !handler) return;
    el.setAttribute("role","button"); el.setAttribute("tabindex","0");
    if (label) el.setAttribute("aria-label", label);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); handler(e); }
    });
  }

  _build() {
    while (this.firstChild) this.removeChild(this.firstChild);
    // ★ v1.8.1 自绘俯视车形：车身 / 前挡风 / 后窗 / 车顶，白描边保证深色卫星图上可辨
    const CAR_SVG = `<svg viewBox="0 0 34 52" xmlns="http://www.w3.org/2000/svg">
      <rect x="5.4" y="1.6" width="23.2" height="48.8" rx="7" fill="#3A3F49"/>
      <path d="M10.9 13.4h12.2l-.9-3.7c-.34-1.3-1.42-2.2-2.74-2.2h-4.9c-1.32 0-2.4.9-2.74 2.2z"
            fill="#CBD9E8"/>
      <path d="M10.9 37.2h12.2l-.9 3.7c-.34 1.3-1.42 2.2-2.74 2.2h-4.9c-1.32 0-2.4-.9-2.74-2.2z"
            fill="#B3C5D8"/>
      <rect x="11.4" y="15.6" width="11.2" height="18.8" rx="2" fill="#191E25"/>
      <rect x="12.4" y="16.6" width="9.2" height="16.8" rx="1.5" fill="#252B33"/>
      <path d="M6.1 20.2h1.5M26.4 20.2h1.5" stroke="#939CA9" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M8.8 45.2h16.4" stroke="#2B3038" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`;
    // ★ v1.8.4：车主提供理想 L9 俯视实拍图 → 车模改用它；加载失败回退到上面的矢量车形
    window.__lxCarSvg = CAR_SVG;
    // 位图 404（用户机器未更新到新包）时换回上面的矢量车形。
    // 注意：不能叫 __lxCarFallback —— 那个名字已被 lixiang-auto-bind.js 的候选图回退占用。
    window.__lxCarTopFb = window.__lxCarTopFb || function (img) {
      if (!img || img.dataset.lxSvg) return;
      img.dataset.lxSvg = "1";
      const p = img.parentElement;
      if (p && window.__lxCarSvg) p.innerHTML = window.__lxCarSvg;
    };
    const CAR = `<img class="carimg" src="${BUILTIN_ICON_BASE}/icon_car_top.png" alt=""
        decoding="async" onerror="__lxCarTopFb(this)">`;
    const st = document.createElement("style"); st.textContent = STYLE; this.appendChild(st);
    const root = document.createElement("div");
    root.className = "root"; root.dataset.theme = (this._config && this._config.theme) || "light";
    root.innerHTML = `
      <div class="mapwrap" id="mapwrap">
        <div class="tiles" id="tiles"></div>
        <div class="puck" id="puck" style="display:none" role="img" aria-label="车辆位置">${CAR}</div>
        <div class="mapctl">
          <span id="cz-in" role="button" tabindex="0" aria-label="放大">+</span>
          <span id="cz-out" role="button" tabindex="0" aria-label="缩小">−</span>
          <span id="cz-me" role="button" tabindex="0" aria-label="回到车辆">⌖</span>
        </div>
        <div class="ph" id="mapph" style="display:none">
          <img class="car" src="${__iconBase}/icon_car_loc.webp" onerror="__lxIconFallback(this)" alt="">
          <div id="coords">定位获取中…</div>
        </div>
        <div class="back" id="back" role="button" tabindex="0" aria-label="返回">
          <img src="${__iconBase}/ic_home_return_left.webp" onerror="__lxIconFallback(this)" alt=""></div>
        <div class="floats">
          <div class="fbtn" id="btn-layer" role="button" tabindex="0" aria-label="切换图层">图层</div>
          <div class="fbtn" id="btn-flash" role="button" tabindex="0" aria-label="闪灯">
            <img src="${__iconBase}/ic_home_lightning.png" alt="" onerror="this.style.visibility='hidden'">闪灯</div>
          <div class="fbtn" id="btn-horn" role="button" tabindex="0" aria-label="鸣笛">
            <img src="${__iconBase}/ic_home_dialogue.png" alt="" onerror="this.style.visibility='hidden'">鸣笛</div>
        </div>

        <!-- ══ v1.8.0：行驶轨迹 ══ -->
        <div class="topctl">
          <div class="tbtn" id="btn-track" role="button" tabindex="0"
               aria-label="行驶轨迹">行驶轨迹</div>
        </div>
        <canvas id="trackcv"></canvas>
        <div id="simcar" aria-hidden="true">${CAR}</div>
        <div class="trkpop" id="trkpop"></div>
        <div class="trk-hd" id="trk-hd">
          <div class="x" id="trk-x" role="button" tabindex="0" aria-label="退出轨迹">
            <img src="${__iconBase}/ic_home_return_left.webp"
                 onerror="__lxIconFallback(this)" alt=""></div>
          <span class="sp" id="trk-sp">
            <i data-r="today" class="on">今天</i><i data-r="24h">24 小时</i><i data-r="7d">7 天</i>
          </span>
        </div>
        <div class="trk-ft" id="trk-ft">
          <div class="card"><div class="stat" id="trk-stat">—</div></div>
          <div class="card"><div class="ops">
            <div class="pb2" id="trk-first" role="button" tabindex="0" aria-label="回到起点">
              <svg viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2"
                   stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 5v14"/><path d="M19 5 9.5 12 19 19z" fill="#333"/></svg></div>
            <div class="pb2" id="trk-prev" role="button" tabindex="0" aria-label="上一个节点">
              <svg viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2.4"
                   stroke-linecap="round" stroke-linejoin="round">
                <path d="M15 5l-7 7 7 7"/></svg></div>
            <div class="pb" id="trk-sim" role="button" tabindex="0" aria-label="播放">
              <svg class="ic" viewBox="0 0 24 24" fill="#fff"><path d="M8 5l11 7-11 7z"/></svg>
              <span>播放</span></div>
            <div class="pb2" id="trk-next" role="button" tabindex="0" aria-label="下一个节点">
              <svg viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2.4"
                   stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 5l7 7-7 7"/></svg></div>
            <div class="pb2" id="trk-last" role="button" tabindex="0" aria-label="到终点">
              <svg viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2"
                   stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 5v14"/><path d="M5 5l9.5 7L5 19z" fill="#333"/></svg></div>
            <div class="spd" id="trk-spd">
              <i data-s="1" class="on">1×</i><i data-s="2">2×</i><i data-s="4">4×</i>
            </div>
          </div></div>
        </div>
        <div class="notip" id="notip">此区域无卫星图</div>
      </div>

      <div class="addr">
        <div class="tx">
          <div class="a" id="v-addr">地址获取中…</div>
          <div class="d" id="v-dist"></div>
        </div>
        <div class="nav" id="btn-nav" role="button" tabindex="0" aria-label="导航到车辆">
          <img src="${__iconBase}/ic_home_navigation.webp" onerror="__lxIconFallback(this)" alt=""></div>
      </div>

      <div class="sec">
        <div class="sechd">
          <div><div class="t">驻车照片</div><div class="ts" id="v-photots">—</div></div>
          <div class="ra" id="btn-photo" role="button" tabindex="0" aria-label="重新拍照">
            <img src="${__iconBase}/ic_home_photo.png" alt="" onerror="this.style.visibility='hidden'">重新拍照</div>
        </div>
        <div class="photos" id="photos"></div>
        <div class="lightbox" id="lightbox" role="dialog" aria-modal="true"
             aria-label="驻车照片大图">
          <div class="lbhd"><span id="lb-title">驻车照片</span>
            <div class="lbx" id="lb-close" role="button" tabindex="0"
                 aria-label="关闭">×</div></div>
          <div class="lbbody"><img id="lb-img" alt=""></div>
          <div class="lbnav" id="lb-nav"></div>
        </div>
        <div class="tip">驻车照片由车辆摄像头拍摄。点击「重新拍照」后，
          照片会显示在这里（5 路：前 / 后 / 左 / 右 / 俯视）。
          图片链接约 24 小时有效，过期后需重新获取。</div>
      </div>
      <div class="toast" role="status" aria-live="polite"></div>
    `;
    this.appendChild(root);

    const back = () => {
      const p = (this._config.nav || {}).back || "/lixiang/app";
      lxNavigate(this, p);
    };
    this._a11y(this.querySelector("#back"), "返回", back);
    this.querySelector("#back").addEventListener("click", back);

    const flash = () => this._press("btn_flash", "闪灯");
    const horn = () => this._press("btn_horn", "鸣笛");
    const photo = () => this._press("btn_photo", "远程拍照");
    [["#btn-flash", flash, "闪灯"], ["#btn-horn", horn, "鸣笛"],
     ["#btn-photo", photo, "重新拍照"]].forEach(([sel, fn, label]) => {
      const el = this.querySelector(sel); if (!el) return;
      this._a11y(el, label, fn);
      el.addEventListener("click", fn);
    });

    // 大图查看器的关闭（点遮罩空白处也关）
    const lb = this.querySelector("#lightbox");
    if (lb) {
      this._a11y(this.querySelector("#lb-close"), "关闭大图",
                 () => this._closeLightbox());
      lb.addEventListener("click", (ev) => {
        if (ev.target === lb || ev.target.classList.contains("lbbody")) {
          this._closeLightbox();
        }
      });
    }

    // 导航
    const nav = () => {
      const dt = this._st(this._eid("tracker"));
      const la = dt && dt.attributes.latitude, lo = dt && dt.attributes.longitude;
      if (la == null || lo == null) { this._toast("暂无定位", "err"); return; }
      // 用系统地图 URL scheme（手机端可唤起）
      const url = `https://uri.amap.com/marker?position=${lo},${la}&name=我的车`;
      window.open(url, "_blank");
    };
    this._a11y(this.querySelector("#btn-nav"), "导航到车辆", nav);
    this.querySelector("#btn-nav").addEventListener("click", nav);

    this._built = true;
  }

  _toast(msg, kind) {
    const t = this.querySelector(".toast"); if (!t) return;
    t.textContent = msg; t.className = "toast show" + (kind ? " " + kind : "");
    clearTimeout(this._tt);
    this._tt = setTimeout(() => { t.className = "toast"; }, 2400);
  }

  async _press(field, label) {
    const eid = this._eid(field);
    if (!eid) { this._toast(`${label} 未接入`, "err"); return; }
    if (this._busy[field]) return;
    this._busy[field] = true;
    const el = this.querySelector(field === "btn_flash" ? "#btn-flash"
              : (field === "btn_horn" ? "#btn-horn" : "#btn-photo"));
    if (el) el.classList.add("busy");
    try {
      await this._hass.callService("button", "press", { entity_id: eid });
      this._toast(`${label} 已触发`, "ok");
    } catch (e) {
      this._toast(`${label} 失败：${(e && e.message) || "未知"}`, "err");
    } finally {
      delete this._busy[field];
      if (el) el.classList.remove("busy");
    }
  }

  _update() {
    if (!this._built) return;
    const q = s => this.querySelector(s);

    // 定位
    const dt = this._st(this._eid("tracker"));
    const la = dt && dt.attributes.latitude, lo = dt && dt.attributes.longitude;
    const coords = q("#coords");
    if (la != null && lo != null) {
      coords.textContent = `${Number(la).toFixed(5)}, ${Number(lo).toFixed(5)}`;
      // ★ 2026-10-03：改用【自建地图】——直接拼高德瓦片。
      //   此前用 iframe 嵌 uri.amap.com/marker，但那是网页版，
      //   在 iframe 里会要求登录（截图里是「请按住滑块拖动」验证页）。
      //   高德瓦片本身免 key、免登录：
      //     https://webrd0{s}.is.autonavi.com/appmaptile?...&x=&y=&z=
      //   注意 HA 存 WGS84、高德瓦片是 GCJ-02，需要纠偏（见 _wgs2gcj）。
      this._initMap(la, lo);
    } else {
      coords.textContent = "暂无定位（车辆可能离线）";
    }

    // 地址（HA 无反向地理编码时显示坐标 + 提示）
    const addrState = this._txt(this._eid("address"));
    const addrEl = q("#v-addr");
    if (dt && dt.attributes.address) addrEl.textContent = dt.attributes.address;
    else if (addrState && !/^\d+$/.test(String(addrState))) addrEl.textContent = String(addrState);
    else if (la != null && lo != null) addrEl.textContent = `坐标 ${Number(la).toFixed(4)}, ${Number(lo).toFixed(4)}`;
    else addrEl.textContent = "地址不可用";
    // ★ v1.8.3：车辆位置也给「由小到大」的中文地址（逆地理）
    if (la != null && lo != null) {
      const [glat, glon] = this._wgs2gcj(Number(la), Number(lo));
      const tag = glat + "," + glon;
      this._addrTag = tag;
      this._revGeo(glat, glon).then((ad) => {
        if (ad && this._addrTag === tag && addrEl) addrEl.textContent = ad;
      });
    }

    // 距离（本机到车；浏览器定位不可用时隐藏）
    const distEl = q("#v-dist");
    if (this._myPos && la != null && lo != null) {
      const d = this._haversine(this._myPos[0], this._myPos[1], la, lo);
      distEl.textContent = d < 1000 ? `距您 ${Math.round(d)}m` : `距您 ${(d/1000).toFixed(1)}km`;
    } else distEl.textContent = "";

    // 拍照时间
    const info = this._txt(this._eid("photo_info"));
    const stt = this._txt(this._eid("photo_status"));
    q("#v-photots").textContent = info || stt || "暂无记录";

    // ★ 2026-10-03：驻车照片改为【真实图片】
    //   链路（抓包逆向）：VSS 拍照时间 → 构造 5 路 OSS key →
    //   lixiang_auto.get_svm_photo 换签名 URL → <img src>。
    //   URL 有时效，所以缓存 2 分钟（够一次浏览，又不至于显示过期图）。
    this._renderPhotos(q, info);
  }

  /** 渲染 5 路驻车照片（前/后/左/右/俯视）。 */
  async _renderPhotos(q, photoTime) {
    const box = q("#photos");
    if (!box) return;
    const ANGLES = [["Top", "俯视"], ["Front", "前"], ["Rear", "后"],
                    ["Left", "左"], ["Right", "右"]];

    // 首次：占位骨架（避免空白闪烁）
    if (!box.dataset.init) {
      box.dataset.init = "1";
      box.innerHTML = ANGLES.map(([k, lbl]) =>
        `<div class="ph" data-a="${k}"><div class="none">${lbl}视图<br>加载中…</div>
         <div class="lbl">${lbl}</div></div>`).join("");
    }

    const stamp = String(photoTime || "");
    const now = Date.now();
    if (this._phCache && this._phCache.stamp === stamp &&
        now - this._phCache.at < 120000) {
      this._paintPhotos(box, this._phCache.urls, ANGLES);
      return;
    }
    if (this._phBusy) return;
    this._phBusy = true;
    try {
      const res = await this._hass.callService(
        "lixiang_auto", "get_svm_photo",
        photoTime ? { time: photoTime } : {}, undefined, false, true);
      const payload = (res && (res.result || res.response)) || {};
      const first = Object.values(payload)[0] || {};
      const urls = first.urls || {};
      this._phCache = { stamp, urls, at: Date.now() };
      this._paintPhotos(box, urls, ANGLES, first.error);
    } catch (err) {
      this._paintPhotos(box, {}, ANGLES, String(err && err.message || err));
    } finally {
      this._phBusy = false;
    }
  }

  /** 打开大图查看器（可左右切换 5 路）。 */
  _openLightbox(curKey, curLbl, curUrl, urls, angles) {
    const lb = this.querySelector("#lightbox");
    if (!lb) return;
    // 只列出真正有图的方位
    const avail = angles.map(([k, l]) => {
      const hit = Object.entries(urls || {})
        .find(([kk]) => kk && kk.includes(`picIn${k}.jpg`));
      return hit ? [k, l, hit[1]] : null;
    }).filter(Boolean);
    if (!avail.length) return;

    const show = (idx) => {
      const [k, l, u] = avail[idx];
      const img = lb.querySelector("#lb-img");
      img.src = u;
      img.alt = `${l}视图`;
      lb.querySelector("#lb-title").textContent = `驻车照片 · ${l}`;
      lb.querySelectorAll("#lb-nav span").forEach((sp, i) =>
        sp.classList.toggle("on", i === idx));
      lb.dataset.idx = String(idx);
    };
    const nav = lb.querySelector("#lb-nav");
    nav.innerHTML = avail.map(([k, l], i) =>
      `<span data-i="${i}" role="button" tabindex="0">${l}</span>`).join("");
    nav.querySelectorAll("span").forEach((sp) => {
      sp.onclick = () => show(Number(sp.dataset.i));
    });

    const start = Math.max(0, avail.findIndex(([k]) => k === curKey));
    show(start);
    lb.classList.add("on");
    this._lbKeyHandler = (ev) => {
      if (ev.key === "Escape") { this._closeLightbox(); return; }
      const n = avail.length;
      const i = Number(lb.dataset.idx || 0);
      if (ev.key === "ArrowRight") show((i + 1) % n);
      if (ev.key === "ArrowLeft") show((i - 1 + n) % n);
    };
    document.addEventListener("keydown", this._lbKeyHandler);
    lb.querySelector("#lb-close").focus?.();
  }

  _closeLightbox() {
    const lb = this.querySelector("#lightbox");
    if (!lb) return;
    lb.classList.remove("on");
    lb.querySelector("#lb-img").src = "";   // 释放图片
    if (this._lbKeyHandler) {
      document.removeEventListener("keydown", this._lbKeyHandler);
      this._lbKeyHandler = null;
    }
  }

  /** 把 URL 填进对应方位；缺失的显示原因而不是假装有图。 */
  _paintPhotos(box, urls, angles, err) {
    const list = Object.entries(urls || {});
    angles.forEach(([key, lbl]) => {
      const cell = box.querySelector(`.ph[data-a="${key}"]`);
      if (!cell) return;
      const hit = list.find(([k]) => k && k.includes(`picIn${key}.jpg`));
      if (hit) {
        // ★ 图片可能已过期（实测 5 个月前的照片在 OSS 已 404，
        //   而签名 URL 本身仍有效）—— 加载失败要如实说明，不静默空白。
        cell.innerHTML = `<img src="${hit[1]}" alt="${lbl}视图" loading="lazy"
             style="width:100%;height:100%;object-fit:cover;border-radius:8px"
             onerror="this.parentNode.innerHTML='<div class=&quot;none&quot;>${lbl}视图<br>（图片已过期）</div><div class=&quot;lbl&quot;>${lbl}</div>'">
           <div class="lbl">${lbl}</div>
           <div class="zoom" aria-hidden="true">⤢</div>`;
        // 点缩略图 → 大图（URL 只在内存里，不落 DOM 属性）
        cell.onclick = () => this._openLightbox(key, lbl, hit[1], urls, angles);
        cell.setAttribute("role", "button");
        cell.setAttribute("tabindex", "0");
        cell.setAttribute("aria-label", `${lbl}视图，点击查看大图`);
      } else {
        const why = err ? "获取失败" : (list.length ? "该方位无图" : "尚未拍照");
        cell.innerHTML = `<div class="none">${lbl}视图<br>（${why}）</div>
           <div class="lbl">${lbl}</div>`;
      }
    });
  }

  // ── 自建地图：高德瓦片 ────────────────────────────────────────────────
  /** WGS84 → GCJ-02（大陆有 300~600m 偏移，不纠偏车标会跑偏）。 */
  _wgs2gcj(lat, lon) {
    const a = 6378245.0, ee = 0.00669342162296594323;
    const outOfChina = (la, lo) => lo < 72.004 || lo > 137.8347 || la < 0.8293 || la > 55.8271;
    if (outOfChina(lat, lon)) return [lat, lon];
    const tfLat = (x, y) => {
      let r = -100 + 2*x + 3*y + 0.2*y*y + 0.1*x*y + 0.2*Math.sqrt(Math.abs(x));
      r += (20*Math.sin(6*x*Math.PI) + 20*Math.sin(2*x*Math.PI)) * 2/3;
      r += (20*Math.sin(y*Math.PI) + 40*Math.sin(y/3*Math.PI)) * 2/3;
      r += (160*Math.sin(y/12*Math.PI) + 320*Math.sin(y*Math.PI/30)) * 2/3;
      return r;
    };
    const tfLon = (x, y) => {
      let r = 300 + x + 2*y + 0.1*x*x + 0.1*x*y + 0.1*Math.sqrt(Math.abs(x));
      r += (20*Math.sin(6*x*Math.PI) + 20*Math.sin(2*x*Math.PI)) * 2/3;
      r += (20*Math.sin(x*Math.PI) + 40*Math.sin(x/3*Math.PI)) * 2/3;
      r += (150*Math.sin(x/12*Math.PI) + 300*Math.sin(x/30*Math.PI)) * 2/3;
      return r;
    };
    const dLat0 = tfLat(lon - 105, lat - 35), dLon0 = tfLon(lon - 105, lat - 35);
    const radLat = lat / 180 * Math.PI;
    let magic = Math.sin(radLat); magic = 1 - ee*magic*magic;
    const sqrtMagic = Math.sqrt(magic);
    const dLat = (dLat0 * 180) / ((a * (1 - ee)) / (magic * sqrtMagic) * Math.PI);
    const dLon = (dLon0 * 180) / (a / sqrtMagic * Math.cos(radLat) * Math.PI);
    return [lat + dLat, lon + dLon];
  }

  _lonlatToTile(lat, lon, z) {
    const n = 2 ** z;
    const x = (lon + 180) / 360 * n;
    const y = (1 - Math.log(Math.tan(lat * Math.PI/180) + 1/Math.cos(lat * Math.PI/180)) / Math.PI) / 2 * n;
    return [x, y];
  }

  _initMap(la, lo) {
    const box = this.querySelector("#tiles");
    const wrap = this.querySelector("#mapwrap");
    const puck = this.querySelector("#puck");
    if (!box || !wrap || la == null || lo == null) return;
    // ★ v1.8.0：轨迹模式下地图中心由轨迹决定，不再跟随车辆重设
    if (this._trackOn) { this._wireMapCtl(); return; }
    // WGS84 → GCJ-02
    const [glat, glon] = this._wgs2gcj(Number(la), Number(lo));
    this._map = this._map || { z: 16, layer: "sat" };   // ★ v1.8.2 默认卫星
    this._map.lat = glat; this._map.lon = glon;
    this.querySelector("#mapph").style.display = "none";

    this._drawMap();
    if (!box.dataset.wired) {
      box.dataset.wired = "1";
      /* ★ v1.8.3 交互重写
         ① 单指拖动方向修正（跟手：原来 px = ox + sx - x，反了 180°）
         ② 双指捏合改成「tiles 整体 transform 缩放」，move 期间不重建瓦片 →
            真正跟手、不掉帧；松手才落定到整数级别并重绘
         ③ 双指同时可平移（捏合中点位移 = 地图位移）
      */
      let mode = null;                 // 'pan' | 'pinch'
      let sx = 0, sy = 0, ox = 0, oy = 0;
      let d0 = 1, m0x = 0, m0y = 0, zf = 16, ratio = 1, dmx = 0, dmy = 0;
      const _tiles = () => this.querySelector("#tiles");
      const _wrapSize = () => {
        const w = this.querySelector("#mapwrap");
        return [w.clientWidth || 420, w.clientHeight || 646];
      };
      // ★ v1.8.3：瓦片、轨迹层、车模三者用同一个 transform，捏合时才不会互相漂移
      const _syncEls = () => [
        this.querySelector("#tiles"), this.querySelector("#trackcv"),
        this.querySelector("#simcar"), this.querySelector("#puck"),
      ].filter(Boolean);
      const applyT = () => {
        const [W, H] = _wrapSize();
        const o = (W / 2 + (this._map.px || 0)) + "px " + (H / 2 + (this._map.py || 0)) + "px";
        const tr = `translate(${dmx.toFixed(1)}px, ${dmy.toFixed(1)}px) scale(${ratio.toFixed(4)})`;
        // 以「车辆所在点」为缩放原点：车模在缩放中不会飞出去
        _syncEls().forEach((el) => { el.style.transformOrigin = o; el.style.transform = tr; });
      };
      const clearT = () => {
        _syncEls().forEach((el) => { el.style.transform = ""; el.style.transformOrigin = ""; });
      };
      const down = (e) => {
        const ts = e.touches;
        if (ts && ts.length >= 2) {
          mode = "pinch"; this._pinch = true;
          d0 = Math.hypot(ts[0].clientX - ts[1].clientX,
                          ts[0].clientY - ts[1].clientY) || 1;
          m0x = (ts[0].clientX + ts[1].clientX) / 2;
          m0y = (ts[0].clientY + ts[1].clientY) / 2;
          zf = this._map.z; ox = this._map.px || 0; oy = this._map.py || 0;
          ratio = 1; dmx = 0; dmy = 0;
          box.classList.add("grabbing");
          e.preventDefault(); return;
        }
        const p = ts ? ts[0] : e;
        mode = "pan"; sx = p.clientX; sy = p.clientY;
        ox = this._map.px || 0; oy = this._map.py || 0;
        box.classList.add("grabbing");
        e.preventDefault();
      };
      const move = (e) => {
        const ts = e.touches;
        if (mode === "pinch") {
          if (!ts || ts.length < 2) return;
          const d = Math.hypot(ts[0].clientX - ts[1].clientX,
                               ts[0].clientY - ts[1].clientY) || 1;
          const zWant = Math.max(3, Math.min(18, zf + Math.log2(d / d0)));
          ratio = Math.pow(2, zWant - zf);
          dmx = (ts[0].clientX + ts[1].clientX) / 2 - m0x;
          dmy = (ts[0].clientY + ts[1].clientY) / 2 - m0y;
          applyT();
          e.preventDefault(); return;
        }
        if (mode !== "pan") return;
        const p = ts ? ts[0] : e;
        this._map.px = ox + (p.clientX - sx);   // 跟手：手指右移 → 地图右移
        this._map.py = oy + (p.clientY - sy);
        this._positionTiles();
        e.preventDefault();
      };
      const up = (e) => {
        const left = e && e.touches ? e.touches.length : 0;
        if (mode === "pinch") {
          const z = Math.max(3, Math.min(18, Math.round(zf + Math.log2(ratio))));
          this._map.z = z;
          this._map.px = ox + dmx;
          this._map.py = oy + dmy;
          ratio = 1; dmx = 0; dmy = 0; clearT();
          const t = _tiles(); if (t) t.innerHTML = "";
          this._drawMap();
          if (left === 1) {              // 松一根手指 → 直接转成拖动
            const p = e.touches[0];
            mode = "pan"; sx = p.clientX; sy = p.clientY;
            ox = this._map.px || 0; oy = this._map.py || 0;
            this._pinch = null;
            return;
          }
        }
        mode = null; this._pinch = null; box.classList.remove("grabbing");
      };
      box.addEventListener("mousedown", down);
      box.addEventListener("touchstart", down, { passive: false });
      window.addEventListener("mousemove", move);
      window.addEventListener("touchmove", move, { passive: false });
      window.addEventListener("mouseup", up);
      window.addEventListener("touchend", up);
      window.addEventListener("touchcancel", up);
      // 双击放大
      box.addEventListener("dblclick", () => this._zoomMap(1));
      box.addEventListener("wheel", (e) => {
        e.preventDefault();
        this._zoomMap(e.deltaY < 0 ? 1 : -1);
      }, { passive: false });
    }
    // 缩放 / 回到车辆
    const wire = (sel, fn, label) => {
      const el = this.querySelector(sel);
      if (el && !el.dataset.w) { el.dataset.w = "1"; el.onclick = fn;
        this._a11y?.(el, label, fn); el.setAttribute("tabindex","0"); }
    };
    this._wireMapCtl();
    puck.style.display = this._trackOn ? "none" : "";
  }

  _zoomMap(delta) {
    if (!this._map) return;
    const z = Math.max(3, Math.min(18, this._map.z + delta));
    if (z === this._map.z) return;
    // 缩放时保持车辆在视野中心
    this._map.z = z; this._map.px = 0; this._map.py = 0;
    this._drawMap();
  }

  /** 按当前缩放/偏移算出需要的瓦片并放置。 */
  /** ★★ 2026-10-11 修复：这个方法此前【只有调用、没有定义】（第 562 行
   *  `this._positionTiles()`）→ 拖动地图立刻抛
   *  `TypeError: this._positionTiles is not a function`（真机 frontend 日志实证）。
   *
   *  职责：**只重新定位已有瓦片**（不创建/删除）。
   *  拖动时只需平移，用这个比重建 `_drawMap()` 快得多、也不闪。
   *  瓦片范围变化（缩放/大跳）才走 `_drawMap()`。
   *
   *  定位算式与 `_drawMap` 同源（都来自瓦片坐标系的小数坐标）：
   *    left = 车辆在容器中的像素位置 - 车辆所在瓦片内的偏移 + (瓦片整数坐标 - 中心瓦片) * 256
   */
  _positionTiles() {
    const box = this.querySelector("#tiles");
    const wrap = this.querySelector("#mapwrap");
    if (!box || !wrap || !this._map) return;
    const W = wrap.clientWidth || 400, H = wrap.clientHeight || 340;
    const z = this._map.z;
    const [cxExact, cyExact] = this._lonlatToTile(this._map.lat, this._map.lon, z);
    const cxInt = Math.floor(cxExact), cyInt = Math.floor(cyExact);
    const offX = (cxExact - cxInt) * 256;
    const offY = (cyExact - cyInt) * 256;
    const px = this._map.px || 0, py = this._map.py || 0;
    const cpx = W / 2 + px, cpy = H / 2 + py;
    box.querySelectorAll("img[data-k]").forEach((im) => {
      const parts = String(im.dataset.k || "").split("_");
      if (parts.length !== 2) return;
      const tx = Number(parts[0]), ty = Number(parts[1]);
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
      im.style.left = Math.round(cpx - offX + (tx - cxInt) * 256) + "px";
      im.style.top = Math.round(cpy - offY + (ty - cyInt) * 256) + "px";
    });
    this._drawTrack();
  }

  _drawMap() {
    const box = this.querySelector("#tiles");
    const wrap = this.querySelector("#mapwrap");
    if (!box || !wrap || !this._map) return;
    const W = wrap.clientWidth || 400, H = wrap.clientHeight || 340;
    const z = this._map.z;
    // ★ 关键：cx/cy 是【瓦片坐标系里的小数】(如 27394.7)。
    //   车辆中心与该点的像素差 = (cx - cxInt) * 256。
    //   之前写成 cpx - (cx - tx) * 256 —— 把整个 cx（两万多）当像素用了，
    //   结果 left = -1400 万 px，瓦片全跑到屏幕外（这就是"看不到地图"的原因）。
    const [cxExact, cyExact] = this._lonlatToTile(this._map.lat, this._map.lon, z);
    const cxInt = Math.floor(cxExact), cyInt = Math.floor(cyExact);
    const offX = (cxExact - cxInt) * 256;   // 车辆在中心瓦片内的像素偏移
    const offY = (cyExact - cyInt) * 256;
    const px = this._map.px || 0, py = this._map.py || 0;
    const cpx = W / 2 + px, cpy = H / 2 + py;   // 车辆在容器里的像素位置
    // 需要覆盖的瓦片范围（以中心瓦片为基准向外扩）
    const x0 = cxInt - Math.ceil((cpx - offX) / 256);
    const x1 = cxInt + Math.ceil((W - cpx + offX) / 256);
    const y0 = cyInt - Math.ceil((cpy - offY) / 256);
    const y1 = cyInt + Math.ceil((H - cpy + offY) / 256);
    const n = 2 ** z;
    const frag = [];
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue;
        // 该瓦片左上角在容器中的位置
        const left = cpx - offX + (tx - cxInt) * 256;
        const top = cpy - offY + (ty - cyInt) * 256;
        const url = this._tileUrl(tx, ty, z);
        frag.push(`<img data-k="${tx}_${ty}" src="${url}"`
                + ` style="left:${Math.round(left)}px;top:${Math.round(top)}px">`);
      }
    }
    // 复用已有瓦片节点（减少闪烁）
    const existing = new Map();
    box.querySelectorAll("img").forEach((im) => existing.set(im.dataset.k, im));
    const added = [];
    for (const f of frag) {
      const k = /data-k="([^"]+)"/.exec(f)[1];
      const im = existing.get(k);
      if (im) {
        const st = /left:(-?\d+)px;top:(-?\d+)px/.exec(f);
        im.style.left = st[1] + "px"; im.style.top = st[2] + "px";
        existing.delete(k);
      } else {
        added.push(f);
      }
    }
    existing.forEach((im) => im.remove());
    if (added.length) box.insertAdjacentHTML("beforeend", added.join(""));
    // 车辆标记固定在中心
    const puck = this.querySelector("#puck");
    if (puck) { puck.style.left = (W/2 + px) + "px"; puck.style.top = (H/2 + py) + "px"; }
    this._drawTrack();
    clearTimeout(this._notipT);
    this._notipT = setTimeout(() => this._checkTiles(), 1400);
  }

  // ══ v1.8.0：图层 / 行驶轨迹 / 模拟 ═══════════════════════════════
  _wireMapCtl() {
    const wire = (sel, fn, label) => {
      const el = this.querySelector(sel);
      if (el && !el.dataset.w) {
        el.dataset.w = "1"; el.onclick = fn;
        el.setAttribute("role", "button"); el.setAttribute("tabindex", "0");
        if (label) el.setAttribute("aria-label", label);
        this._a11y && this._a11y(el, label, fn);
      }
    };
    wire("#cz-in", () => this._zoomMap(1), "放大");
    wire("#cz-out", () => this._zoomMap(-1), "缩小");
    wire("#cz-me", () => { this._map.px = 0; this._map.py = 0; this._drawMap(); }, "回到车辆");
    wire("#btn-layer", () => this._setLayer(), "切换图层");
    wire("#btn-track", () => this._openTrack(), "行驶轨迹");
    wire("#trk-x", () => this._closeTrack(), "关闭轨迹");
    wire("#trk-sim", () => this._toggleSim(), "播放/暂停");
    wire("#trk-first", () => this._gotoFirst(), "回到起点");
    wire("#trk-prev", () => this._stepNode(-1), "上一个节点");
    wire("#trk-next", () => this._stepNode(1), "下一个节点");
    wire("#trk-last", () => this._gotoLast(), "到终点");
    const sp = this.querySelector("#trk-sp");
    if (sp && !sp.dataset.w) {
      sp.dataset.w = "1";
      sp.querySelectorAll("i").forEach((it) => {
        it.onclick = () => {
          sp.querySelectorAll("i").forEach((x) => x.classList.remove("on"));
          it.classList.add("on");
          this._loadTrack(it.dataset.r);
        };
      });
    }
    const sd = this.querySelector("#trk-spd");
    if (sd && !sd.dataset.w) {
      sd.dataset.w = "1";
      sd.querySelectorAll("i").forEach((it) => {
        it.onclick = () => {
          sd.querySelectorAll("i").forEach((x) => x.classList.remove("on"));
          it.classList.add("on");
          this._simSpeed = Number(it.dataset.s) || 1;
        };
      });
    }
  }

  /** 瓦片地址：标准图 style=8 / 卫星图 style=6（都是高德，免 key）。 */
  _tileUrl(tx, ty, z) {
    const s = (tx + ty) % 4 + 1;
    if (!this._map || this._map.layer !== "std") {   // 默认/未设置 → 卫星
      return `https://webst0${s}.is.autonavi.com/appmaptile`
           + `?style=6&x=${tx}&y=${ty}&z=${z}`;
    }
    return `https://webrd0${s}.is.autonavi.com/appmaptile`
         + `?lang=zh_cn&size=1&scale=1&style=8&x=${tx}&y=${ty}&z=${z}`;
  }

  /** 图层切换：标准 ↔ 卫星。 */
  _setLayer() {
    if (!this._map) this._map = { z: 16, layer: "sat" };
    this._map.layer = this._map.layer === "sat" ? "std" : "sat";
    const btn = this.querySelector("#btn-layer");
    if (btn) btn.classList.toggle("on", this._map.layer === "sat");
    try { localStorage.setItem("lx_map_layer", this._map.layer); } catch (e) { /* 忽略 */ }
    const box = this.querySelector("#tiles");
    if (box) box.innerHTML = "";          // 换源必须重建瓦片
    this._stopSim();
    this._drawMap();
    this._toast(this._map.layer === "sat" ? "卫星图" : "标准图", "ok");
  }

  /** 卫星图大面积为空时给出提示（高德卫星在城市边缘会缺块）。 */
  _checkTiles() {
    if (!this._map || this._map.layer !== "sat") { this._notipOn(false); return; }
    const ims = [...this.querySelectorAll("#tiles img")];
    if (!ims.length) return;
    const bad = ims.filter((im) => im.complete && !im.naturalWidth).length;
    this._notipOn(bad > 0 && bad / ims.length >= 0.6);
  }

  _notipOn(on) {
    const el = this.querySelector("#notip");
    if (el) el.classList.toggle("on", !!on);
  }

  /** 经纬度 → 容器像素（与瓦片定位同源算式，坐标已转 GCJ-02）。 */
  _llToPx(lat, lon, W, H) {
    const z = this._map.z;
    const [cxE, cyE] = this._lonlatToTile(this._map.lat, this._map.lon, z);
    const cxI = Math.floor(cxE), cyI = Math.floor(cyE);
    const offX = (cxE - cxI) * 256, offY = (cyE - cyI) * 256;
    const px = this._map.px || 0, py = this._map.py || 0;
    const [ex, ey] = this._lonlatToTile(lat, lon, z);
    return [W / 2 + px - offX + (ex - cxI) * 256,
            H / 2 + py - offY + (ey - cyI) * 256];
  }

  /** 画轨迹（canvas 覆盖在地图上层，拖拽/缩放时重算）。 */
  _drawTrack() {
    const cv = this.querySelector("#trackcv");
    if (!cv) return;
    const wrap = this.querySelector("#mapwrap");
    if (!wrap || !this._map) return;
    const W = wrap.clientWidth || 400, H = wrap.clientHeight || 340;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    const g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const pts = this._trackPts || [];
    if (!this._trackOn || pts.length < 1) return;

    const px = pts.map(([la, lo]) => this._llToPx(la, lo, W, H));
    // 线（先白后青，浅底也看得清）
    g.lineJoin = "round"; g.lineCap = "round";
    for (const [w, c] of [[6, "rgba(255,255,255,.92)"], [3.4, "#00B3A4"]]) {
      g.beginPath(); g.lineWidth = w; g.strokeStyle = c;
      px.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (px.length === 1) { g.arc(px[0][0], px[0][1], w / 2, 0, 7); g.fillStyle = c; g.fill(); }
      else g.stroke();
    }
    // ★ v1.8.2：轨迹节点（按屏幕距离抽稀，避免糊成一条白线）
    if (px.length > 2) {
      g.save();
      let lastX = 1e9, lastY = 1e9, drawn = 0;
      for (let i = 0; i < px.length && drawn < 70; i++) {
        const [x, y] = px[i];
        if (Math.hypot(x - lastX, y - lastY) < 13) continue;
        lastX = x; lastY = y; drawn++;
        g.beginPath(); g.arc(x, y, 2.0, 0, 7);
        g.fillStyle = "#FFFFFF"; g.fill();
        g.lineWidth = 1.1; g.strokeStyle = "rgba(0,150,138,.85)"; g.stroke();
      }
      g.restore();
    }
    // 停留点菱形 + 序号
    (this._trackStops || []).forEach((spd, i) => {
      const [x, y] = px[spd.i];
      if (x < -40 || y < -40 || x > W + 40 || y > H + 40) return;
      g.beginPath();
      g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y);
      g.closePath();
      g.fillStyle = "#FFFFFF"; g.fill();
      g.lineWidth = 2.2; g.strokeStyle = "#FF9500"; g.stroke();
      g.fillStyle = "#FF9500"; g.font = "600 10px/1 LxNum,sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(i + 1), x, y + 0.5);
    });
    // 起 / 终点
    const dot = (p, c) => {
      g.beginPath(); g.arc(p[0], p[1], 6, 0, 7);
      g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = "#fff"; g.stroke();
    };
    dot(px[0], "#34C759");
    // ★ v1.8.2：终点不再画橘色圆点，改用车模（带车头朝向）表示
    this._trackPx = px;
    if (this._simP == null) this._simP = 1;
    this._placeSim();
    // ★ v1.8.3：气泡跟着地图走，不会停在地图外
    if (typeof this._popIdx === "number" && px[this._popIdx]) {
      const pp = this.querySelector("#trkpop"), q2 = px[this._popIdx];
      if (pp && pp.classList.contains("on")) {
        pp.style.left = q2[0] + "px"; pp.style.top = (q2[1] - 12) + "px";
      }
    }
  }

  /** 停留点：相邻点间隔 > 3 分钟且位移 < 60m 视为停车。 */
  _stopsOf(pts) {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const d = this._haversine(a[0], a[1], b[0], b[1]);
      const gap = (b[2] - a[2]) / 60000;
      // ★ 判据用【时间间隔 + 位移上限】，不用"前后都静止"：
      //   车端停车时基本不再推坐标（或同一位置多次上报被合并成 1 个点），
      //   "前后点都 < 40m" 会让真实停留整批漏判（实测 0 个停留点）。
      if (gap < 5 || d > 300) continue;
      const last = out[out.length - 1];
      if (last && i - last.i <= 2 &&
          this._haversine(pts[last.i][0], pts[last.i][1], b[0], b[1]) < 300) {
        last.t1 = b[2]; last.i = i;          // 同一处停车：合并，位置取最新点
      } else {
        out.push({ i, t0: a[2], t1: b[2] });
      }
    }
    return out.slice(0, 8);
  }

  _fmtT(ms) {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  // ══ v1.8.3：中文地址（逆地理） ══════════════════════════════════════
  /** GCJ-02 → WGS84（迭代两次即可，误差 < 1m）。OSM 用 WGS84，高德用 GCJ-02。 */
  _gcj2wgs(glat, glon) {
    let lat = glat, lon = glon;
    for (let i = 0; i < 2; i++) {
      const [a, b] = this._wgs2gcj(lat, lon);
      lat -= (a - glat); lon -= (b - glon);
    }
    return [lat, lon];
  }

  /** 逆地理 → 中文地址，**只保留「道路 · 街道 · 县」三级**（车主 v1.8.4 要求去掉省、市）。
   *  三路并发：高德（配了 amap_key，含门牌）/ BigDataCloud（中文到街道）/ Nominatim（含道路），
   *  取各自最强字段拼装；任一失败不影响其它。 */
  async _revGeo(lat, lon) {
    const ck = lat.toFixed(4) + "," + lon.toFixed(4);
    this._addrCache = this._addrCache || {};
    if (this._addrCache[ck] !== undefined) return this._addrCache[ck];
    try {
      const ls = localStorage.getItem("lx_addr2_" + ck);
      if (ls) { this._addrCache[ck] = ls; return ls; }
    } catch (e) { /* 忽略 */ }
    const [wlat, wlon] = this._gcj2wgs(lat, lon);
    const ak = this._config && this._config.amap_key;
    const jobs = [this._geoPhoton(wlat, wlon), this._geoBdc(wlat, wlon)];
    if (ak) jobs.push(this._geoAmap(lat, lon, ak));
    const r = await Promise.all(jobs);
    const ph = r[0] || {}, bdc = r[1] || {}, amap = r[2] || {};
    const road = amap.road || ph.road || "";
    const street = amap.street || ph.street || bdc.street || "";
    const county = amap.county || ph.county || bdc.county || "";
    const out = [...new Set([road, street, county].filter(Boolean))].join(" ");
    // 被限流/超时导致「道路」缺失的结果不落缓存，下次点选还能补全
    if (out && !(ph.failed && !road)) {
      this._addrCache[ck] = out;
      try { localStorage.setItem("lx_addr2_" + ck, out); } catch (e) { /* 忽略 */ }
    }
    return out;
  }

  async _fetchJson(u, ms, tries) {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), ms || 6500);
    try {
      // ★ 必须显式带中文 Accept-Language：photon 在 en 下会把「沭城街道」转写成 Shucheng
      const r = await fetch(u, { signal: ctl.signal, headers: {
        Accept: "application/json", "Accept-Language": "zh-CN,zh;q=0.9" } });
      if (r.status === 429 && (tries || 0) < 1) {          // 限流 → 等一下再试一次
        await new Promise((ok) => setTimeout(ok, 900));
        return await this._fetchJson(u, ms, (tries || 0) + 1);
      }
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; } finally { clearTimeout(tm); }
  }

  /** 高德：GCJ-02 坐标；road 含门牌，street=乡镇/街道，county=区县 */
  async _geoAmap(lat, lon, ak) {
    const u = "https://restapi.amap.com/v3/geocode/regeo?key=" + encodeURIComponent(ak)
      + "&location=" + lon.toFixed(6) + "," + lat.toFixed(6) + "&extensions=base";
    const j = await this._fetchJson(u);
    const a = (j && j.regeocode && j.regeocode.addressComponent) || {};
    const stn = a.streetNumber || {};
    const road = ((typeof stn.street === "string" ? stn.street : "") +
                  (typeof stn.number === "string" ? stn.number : "")).trim();
    return { road, street: a.township || "", county: a.district || "" };
  }

  /** BigDataCloud：WGS84；中文到街道（无道路名） */
  async _geoBdc(lat, lon) {
    const u = "https://api.bigdatacloud.net/data/reverse-geocode-client"
      + "?latitude=" + lat.toFixed(6) + "&longitude=" + lon.toFixed(6)
      + "&localityLanguage=zh";
    const j = await this._fetchJson(u);
    if (!j) return {};
    const ad = (j.localityInfo && j.localityInfo.administrative) || [];
    let street = "", county = "";
    const isStreet = (n) => /(街道|镇|乡)$/.test(n);
    const isCounty = (n) => /(县|区)$/.test(n) && !/市辖区|自治区|特别行政区|开发区$/.test(n);
    for (const x of ad) {
      const n = (x && x.name) || "";
      if (!n) continue;
      if (!street && isStreet(n)) street = n;
      else if (!county && isCounty(n)) county = n;
    }
    const loc = j.locality || "";
    if (!street && isStreet(loc)) street = loc;
    if (!county && isCounty(loc)) county = loc;
    return { road: "", street, county };
  }

  /** photon（komoot / OSM，中文）：免 key，是目前唯一稳定给「道路」名的源 */
  async _geoPhoton(lat, lon) {
    const u = "https://photon.komoot.io/reverse?lat=" + lat.toFixed(6)
      + "&lon=" + lon.toFixed(6) + "&limit=1";
    const j = await this._fetchJson(u);
    if (!j) return { failed: 1 };
    const f = ((j && j.features) || [])[0];
    if (!f) return {};
    const a = f.properties || {};
    // 城市里有街道；农村只有 district/村名 → 用 name 顶上（如「巴房村」）
    const street = a.district || a.locality
      || ((a.type === "district" || a.type === "locality" || a.type === "city") ? a.name : "") || "";
    return { road: a.street || "", street, county: a.county || "" };
  }

  /** 预先拉取 起点 / 各停留点 / 终点 的地址（串行，避免同一域名被限流） */
  _prefetchAddr() {
    const pts = this._trackPts || [];
    if (!pts.length) return;
    const idx = new Set([0, pts.length - 1]);
    (this._trackStops || []).forEach((s) => idx.add(s.i));
    const list = [...idx].filter((i) => i >= 0 && i < pts.length).slice(0, 12);
    let n = 0;
    const run = () => {
      if (n >= list.length || !this._trackOn) return;
      const i = list[n++], p = pts[i];
      // photon 公共接口约 1 请求/秒 → 串行 + 1.2s 间隔（后台慢慢补，不挡界面）
      this._revGeo(p[0], p[1]).finally(() => setTimeout(run, 1500));
    };
    run();
  }

  /** 轨迹点选：命中停留点 / 起点 / 终点 / 普通节点 → 弹地址气泡。 */
  _wireTrackTap() {
    const wrap = this.querySelector("#mapwrap");
    if (!wrap || wrap.dataset.tap) return;
    wrap.dataset.tap = "1";
    let mx = 0, my = 0, moved = 0, armed = false;
    const pt = (e) => (e.touches && e.touches[0]) ||
                      (e.changedTouches && e.changedTouches[0]) || e;
    wrap.addEventListener("pointerdown", (e) => {
      const p = pt(e); mx = p.clientX; my = p.clientY; moved = 0; armed = true;
    });
    wrap.addEventListener("pointermove", (e) => {
      if (!armed) return;
      const p = pt(e);
      moved = Math.max(moved, Math.hypot(p.clientX - mx, p.clientY - my));
    });
    wrap.addEventListener("pointerup", (e) => {
      const wasArmed = armed && moved <= 10;
      armed = false;
      if (!wasArmed || !this._trackOn) return;
      const cv = this.querySelector("#trackcv");
      if (!cv) return;
      const r = cv.getBoundingClientRect();
      this._hitTrack(e.clientX - r.left, e.clientY - r.top);
    });
  }

  _hitTrack(x, y) {
    const px = this._trackPx || [];
    if (!px.length) return;
    const near = (p, d) => p && Math.hypot(p[0] - x, p[1] - y) <= d;
    // 命中优先级：停留菱形 18 → 起点 18 → 终点 20 → 普通节点 13
    const sp = (this._trackStops || []).find((o) => near(px[o.i], 18));
    if (sp) { this._popForIdx(sp.i); return; }
    if (near(px[0], 18)) { this._popForIdx(0); return; }
    const li = px.length - 1;
    if (near(px[li], 20)) { this._popForIdx(li); return; }
    let best = -1, bd = 13;
    px.forEach((p, i) => {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) this._popForIdx(best);
  }

  /** 按点索引弹气泡（起点/停留点/终点/普通节点统一入口，地址一律带出来） */
  _popForIdx(idx) {
    const pts = this._trackPts || [];
    if (!pts[idx]) return;
    const sp = (this._trackStops || []).find((o) => o.i === idx);
    if (sp) {
      const mins = Math.max(1, Math.round((sp.t1 - sp.t0) / 60000));
      const txt = mins >= 90 ? (mins / 60).toFixed(1) + " 小时" : mins + " 分钟";
      this._showPop(idx, "停车 " + txt + "（" + this._fmtT(sp.t0) + "–" + this._fmtT(sp.t1) + "）");
      return;
    }
    if (idx === 0) { this._showPop(0, "起点 " + this._fmtT(pts[0][2])); return; }
    if (idx === pts.length - 1) { this._showPop(idx, "终点 " + this._fmtT(pts[idx][2])); return; }
    this._showPop(idx, this._fmtT(pts[idx][2]));
  }

  _showPop(idx, title) {
    const pop = this.querySelector("#trkpop");
    const px = this._trackPx || [], pts = this._trackPts || [];
    if (!pop || !px[idx] || !pts[idx]) return;
    this._popIdx = idx;
    const ck0 = pts[idx][0].toFixed(4) + "," + pts[idx][1].toFixed(4);
    const known = (this._addrCache || {})[ck0];
    pop.innerHTML = "<b>" + title + "</b><span class=\"ad\">"
      + (known || "地址获取中…") + "</span>";
    pop.style.left = px[idx][0] + "px";
    pop.style.top = (px[idx][1] - 12) + "px";
    pop.classList.add("on");
    const p = pts[idx];
    this._revGeo(p[0], p[1]).then((ad) => {
      if (this._popIdx !== idx) return;
      const el = pop.querySelector(".ad");
      if (el) el.textContent = ad || "地址获取失败（网络受限，可配置 amap_key）";
    });
    clearTimeout(this._popT);
    this._popT = setTimeout(() => this._hidePop(), 8000);
  }

  _hidePop() {
    const pop = this.querySelector("#trkpop");
    if (pop) pop.classList.remove("on");
    this._popIdx = null;
  }

  async _openTrack() {
    const wrap = this.querySelector("#mapwrap");
    if (!wrap) return;
    this._trackOn = true;
    wrap.classList.add("trkmode");
    const cv = this.querySelector("#trackcv"); if (cv) cv.classList.add("on");
    const hd = this.querySelector("#trk-hd"); if (hd) hd.classList.add("on");
    const ft = this.querySelector("#trk-ft"); if (ft) ft.classList.add("on");
    if (this._map) this._map.layer = (() => {
      try { return localStorage.getItem("lx_map_layer") || "sat"; } catch (e) { return "sat"; }
    })();
    this._wireMapCtl();
    this._wireTrackTap();
    const cur = this.querySelector("#trk-sp i.on");
    await this._loadTrack((cur && cur.dataset.r) || "today");
  }

  _closeTrack() {
    this._trackOn = false;
    this._stopSim();
    this._trackPts = null; this._trackStops = null;
    const wrap = this.querySelector("#mapwrap");
    if (wrap) wrap.classList.remove("trkmode");
    for (const sel of ["#trackcv", "#trk-hd", "#trk-ft"]) {
      const el = this.querySelector(sel); if (el) el.classList.remove("on");
    }
    const sc = this.querySelector("#simcar"); if (sc) sc.classList.remove("on");
    // 回到车辆
    const dt = this._st(this._eid("tracker"));
    const la = dt && dt.attributes.latitude, lo = dt && dt.attributes.longitude;
    if (la != null && lo != null) {
      const [glat, glon] = this._wgs2gcj(Number(la), Number(lo));
      this._map.lat = glat; this._map.lon = glon;
      this._map.px = 0; this._map.py = 0;
      this._map.z = 16;
    }
    const puck = this.querySelector("#puck"); if (puck) puck.style.display = "";
    const box = this.querySelector("#tiles"); if (box) box.innerHTML = "";
    this._drawMap();
    this._notipOn(false);
  }

  async _loadTrack(range) {
    const stat = this.querySelector("#trk-stat");
    if (stat) stat.textContent = "轨迹加载中…";
    const eid = this._eid("tracker");
    if (!eid) { if (stat) stat.textContent = "未找到定位实体"; return; }
    const now = Date.now();
    let start;
    if (range === "today") { const d = new Date(); d.setHours(0, 0, 0, 0); start = d.getTime(); }
    else if (range === "7d") start = now - 7 * 864e5;
    else start = now - 864e5;
    const iso = (ms) => new Date(ms).toISOString();
    let arr = [];
    try {
      const res = await this._hass.callApi(
        "GET", `history/period/${iso(start)}?filter_entity_id=${eid}&end_time=${iso(now)}`);
      arr = (Array.isArray(res) ? res[0] : null) || [];
    } catch (e) {
      if (stat) stat.textContent = "历史读取失败：" + ((e && e.message) || "未知");
      return;
    }
    const pts = [];
    for (const it of arr) {
      const a = it.attributes || {};
      const la = Number(a.latitude), lo = Number(a.longitude);
      const t = Date.parse(it.last_changed || it.last_updated || "");
      if (!Number.isFinite(la) || !Number.isFinite(lo) || !Number.isFinite(t)) continue;
      const [glat, glon] = this._wgs2gcj(la, lo);
      const last = pts[pts.length - 1];
      if (last && Math.abs(last[0] - glat) < 1e-7 && Math.abs(last[1] - glon) < 1e-7) {
        last[2] = t; last[3] = t;   // 同点只更新时间（用于停留判定）
        continue;
      }
      pts.push([glat, glon, t, t]);
    }
    this._trackPts = pts;
    this._trackStops = pts.length > 2 ? this._stopsOf(pts) : [];
    if (!pts.length) {
      if (stat) stat.textContent = range === "today" ? "今天还没有轨迹" : "该时段没有轨迹";
      this._drawTrack();
      return;
    }
    // 统计
    let m = 0;
    for (let i = 1; i < pts.length; i++) {
      m += this._haversine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    }
    const t0 = pts[0][2], t1 = pts[pts.length - 1][2];
    if (stat) {
      stat.innerHTML =
        `<span><b class="m">${(m / 1000).toFixed(1)}</b>km</span>` +
        `<span><b>${pts.length}</b>个点</span>` +
        `<span><b>${this._fmtT(t0)}–${this._fmtT(t1)}</b></span>` +
        (this._trackStops.length ? `<span><b>${this._trackStops.length}</b>次停留</span>` : "");
    }
    // 视图套住整条轨迹
    let mnLa = 90, mxLa = -90, mnLo = 180, mxLo = -180;
    for (const [la, lo] of pts) {
      mnLa = Math.min(mnLa, la); mxLa = Math.max(mxLa, la);
      mnLo = Math.min(mnLo, lo); mxLo = Math.max(mxLo, lo);
    }
    const wrap = this.querySelector("#mapwrap");
    const W = (wrap && wrap.clientWidth) || 400, H = (wrap && wrap.clientHeight) || 340;
    const lat = (mnLa + mxLa) / 2, lon = (mnLo + mxLo) / 2;
    let z = 17;
    for (; z > 4; z--) {
      const [x1, y1] = this._lonlatToTile(mxLa, mnLo, z);
      const [x2, y2] = this._lonlatToTile(mnLa, mxLo, z);
      if (Math.abs(x2 - x1) * 256 < W * 0.82 && Math.abs(y2 - y1) * 256 < H * 0.62) break;
    }
    this._map.lat = lat; this._map.lon = lon;
    this._map.z = z; this._map.px = 0; this._map.py = 0;
    const box = this.querySelector("#tiles"); if (box) box.innerHTML = "";
    const puck = this.querySelector("#puck"); if (puck) puck.style.display = "none";
    const lb = this.querySelector("#btn-layer");
    if (lb) lb.classList.toggle("on", this._map.layer === "sat");
    this._simP = 1;                              // 初始停在终点
    const sc = this.querySelector("#simcar"); if (sc) sc.classList.add("on");
    this._drawMap();
    this._prefetchAddr();                        // ★ v1.8.4：起/停/终先拉到地址，点开即见
  }

  // ── 模拟行驶（★ v1.8.4：按【里程】推进，不再按时间） ──
  /** 累计里程表 cum[i]（米），只算一次；换轨迹（pts 变新数组）自动重算。 */
  _simProfile() {
    const pts = this._trackPts || [];
    if (this._simCumFor === pts && this._simCum) return;
    const n = pts.length, cum = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      cum[i] = cum[i - 1] + this._haversine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    }
    this._simCum = cum; this._simCumFor = pts; this._simLen = n ? cum[n - 1] : 0;
  }

  /** 里程分数 p(0..1) → 段索引 i（车落在 pts[i-1]→pts[i] 之间）。 */
  _simSegAt(p) {
    const cum = this._simCum, n = (this._trackPts || []).length;
    if (!cum || n < 2) return 0;
    if (!(this._simLen > 0.5)) return p >= 0.5 ? n - 1 : 1;
    const target = p * this._simLen;
    let lo = 1, hi = n - 1, ans = n - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (cum[m] >= target) { ans = m; hi = m - 1; } else lo = m + 1;
    }
    return ans;
  }

  _toggleSim() {
    if (this._simRaf) { this._stopSim(); return; }
    const pts = this._trackPts || [];
    if (pts.length < 2) { this._toast("轨迹点太少，无法模拟", "err"); return; }
    const car = this.querySelector("#simcar");
    if (car) car.classList.add("on");
    this._hidePop();                          // 开跑时收起地址气泡，别挡视线
    const btn = this.querySelector("#trk-sim");
    if (btn) {
      btn.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="#fff">'
        + '<rect x="7" y="5" width="3.8" height="14" rx="1.2"/>'
        + '<rect x="13.2" y="5" width="3.8" height="14" rx="1.2"/></svg><span>暂停</span>';
      btn.classList.remove("off");
    }
    this._simSpeed = this._simSpeed || 1;
    this._simProfile();
    if (!(this._simP > 0 && this._simP < 1)) this._simP = 0;   // 终点/未开始 → 从头跑
    // ★ 原来按「真实时长」压缩：开头长时间停车会把动画时间全吃掉，车半天不动。
    //   改按「里程」推进 —— 停车段几乎不占时间，行驶段匀速；1km 用 1 秒，
    //   最短 16 秒（短途不至于一闪而过）、最长 40 秒（长途不至于太拖）。
    const DUR = Math.max(16000, Math.min(40000, this._simLen || 16000));
    let last = performance.now();
    const step = (nowMs) => {
      const dt = (nowMs - last) * this._simSpeed; last = nowMs;
      this._simP += dt / DUR;
      if (this._simP >= 1) { this._simP = 1; this._placeSim(); this._stopSim(true); return; }
      this._placeSim();
      this._simRaf = requestAnimationFrame(step);
    };
    this._simRaf = requestAnimationFrame(step);
  }

  /** 关键节点序列：起点 → 各停留点 → 终点（供「上/下一个节点」按钮跳转）。 */
  _nodeSeq() {
    const pts = this._trackPts || [];
    if (pts.length < 2) return [0];
    const set = new Set([0, pts.length - 1]);
    (this._trackStops || []).forEach((s) => { if (s.i > 0 && s.i < pts.length - 1) set.add(s.i); });
    return [...set].sort((a, b) => a - b);
  }

  /** 跳到上/下一个关键节点，并直接把该点地址弹出来。 */
  _stepNode(dir) {
    const pts = this._trackPts || [];
    if (!pts.length) return;
    this._stopSim(true);
    this._simProfile();
    const seq = this._nodeSeq();
    if (!seq.length) return;
    const cur = (this._simP == null ? 1 : this._simP) * (this._simLen || 0);
    let at = 0;
    for (let k = 0; k < seq.length; k++) if (this._simCum[seq[k]] <= cur + 0.5) at = k;
    const nk = Math.max(0, Math.min(seq.length - 1, at + dir));
    const idx = seq[nk];
    this._simP = this._simLen > 0.5 ? this._simCum[idx] / this._simLen : (idx ? 1 : 0);
    const car = this.querySelector("#simcar"); if (car) car.classList.add("on");
    this._placeSim();
    this._popForIdx(idx);
  }

  /** 车模定位：入参是「里程分数」this._simP（0=起点，1=终点）。 */
  _placeSim() {
    const pts = this._trackPts || [];
    const car = this.querySelector("#simcar");
    const wrap = this.querySelector("#mapwrap");
    if (!pts.length || !car || !wrap) return;
    const W = wrap.clientWidth || 400, H = wrap.clientHeight || 340;
    const p = Math.min(1, Math.max(0, this._simP == null ? 1 : this._simP));
    if (pts.length === 1) {
      const [x0, y0] = this._llToPx(pts[0][0], pts[0][1], W, H);
      car.style.left = x0 + "px"; car.style.top = y0 + "px";
      return;
    }
    this._simProfile();
    const i = this._simSegAt(p);
    const a = pts[Math.max(0, i - 1)], b = pts[i];
    const seg = this._simCum[i] - this._simCum[Math.max(0, i - 1)];
    const k = seg > 0.5
      ? Math.min(1, Math.max(0, (p * this._simLen - this._simCum[i - 1]) / seg)) : 0;
    const la = a[0] + (b[0] - a[0]) * k, lo = a[1] + (b[1] - a[1]) * k;
    this._simT = a[2] + (b[2] - a[2]) * k;      // 派生时间（供需要"当前时刻"的逻辑）
    const [x, y] = this._llToPx(la, lo, W, H);
    car.style.left = x + "px"; car.style.top = y + "px";
    // 车头朝向 = 本段位移方向（车模图车头朝上 = 0°）
    const [ax, ay] = this._llToPx(a[0], a[1], W, H);
    const [bx, by] = this._llToPx(b[0], b[1], W, H);
    let deg = car.dataset.deg ? Number(car.dataset.deg) : 0;
    if (Math.hypot(bx - ax, by - ay) > 0.8) {
      deg = Math.atan2(bx - ax, -(by - ay)) * 180 / Math.PI;
    }
    car.dataset.deg = String(deg);
    const sv = car.querySelector("img, svg");   // 位图/矢量都要转
    if (sv) sv.style.transform = "rotate(" + deg.toFixed(1) + "deg)";
    else car.style.transform = "rotate(" + deg.toFixed(1) + "deg)";
  }

  /** 停在首/末节点（并顺手把该点地址弹出来）。 */
  _gotoFirst() {
    this._stopSim(true);
    const pts = this._trackPts || [];
    if (!pts.length) return;
    this._simP = 0;
    const car = this.querySelector("#simcar"); if (car) car.classList.add("on");
    this._placeSim();
    this._popForIdx(0);
  }

  _gotoLast() {
    this._stopSim(true);
    const pts = this._trackPts || [];
    if (!pts.length) return;
    this._simP = 1;
    const car = this.querySelector("#simcar"); if (car) car.classList.add("on");
    this._placeSim();
    this._popForIdx(pts.length - 1);
  }

  _stopSim(done) {
    if (this._simRaf) cancelAnimationFrame(this._simRaf);
    this._simRaf = 0;
    const btn = this.querySelector("#trk-sim");
    if (btn) {
      btn.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="#fff">'
        + '<path d="M8 5l11 7-11 7z"/></svg><span>'
        + (done ? "重播" : "播放") + "</span>";
      btn.classList.toggle("off", !!done);
    }
    if (!done) {
      const car = this.querySelector("#simcar");
      // 暂停时保留车模；关闭轨迹时由 _closeTrack 隐藏
    }
  }

  _resetSim() {
    this._stopSim();
    const pts = this._trackPts || [];
    this._simP = 0;
    const btn = this.querySelector("#trk-sim");
    if (btn) {
      btn.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="#fff">'
        + '<path d="M8 5l11 7-11 7z"/></svg><span>播放</span>';
      btn.classList.remove("off");
    }
    // 视图回到轨迹起点
    if (pts.length && this._map) {
      this._map.lat = pts[0][0]; this._map.lon = pts[0][1];
      this._map.px = 0; this._map.py = 0;
      const box = this.querySelector("#tiles"); if (box) box.innerHTML = "";
      this._drawMap();
    }
  }

  _haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000, toRad = (x) => x * Math.PI / 180;
    const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat/2)**2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
}

if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, LixiangLocationPage);
window.customCards = window.customCards || [];
window.customCards = window.customCards || [];
// 去重：自动注入 + 手工注册可能同时存在，避免卡片选择器出现重复项
// ★ 2026-10-14：单页卡默认不列进卡片选择器（车主要求选择器里只留两张）。
  //   YAML 里直接写 type: custom:xxx-page 仍然可用 —— 自定义元素照样已定义，
  //   只是不在选择列表里。需要列出时：加载卡片前置 window.__LX_PICKER_ALL = true。
  if (window.__LX_PICKER_ALL === true && !window.customCards.some((c) => c && c.type === CARD_TAG)) window.customCards.push({
  type: CARD_TAG,
  name: "车辆位置（二级页）",
  description: "地图定位 + 地址 + 距离 + 闪灯/鸣笛 + 驻车照片入口",
  preview: true,
});
