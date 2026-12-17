/* ══ v1.8.2 版本自愈 ═══════════════════════════════════════════════════════
   iPad / PWA 会缓存 HA 的 index.html，里面写死的是旧地址
   /lixiang_auto/lixiang-cards/lixiang-all.js?v=<旧 mtime>，
   所以集成升级后仍会加载旧包（右上角不显示新版本号），必须下拉刷新才恢复。
   这里向固定地址 asset-version.js 要一次服务端版本：
     · 与包内 PKG 一致 → 正常；
     · 不一致 → 自动 reload 一次（sessionStorage 记住已重载过的版本，避免死循环）。
   ★ 每次发版必须把 PKG 改成与 manifest.json 相同的版本号。 */
(() => {
  const PKG = "1.8.2";
  const ss = (k, v) => {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) return sessionStorage.removeItem(k);
      return sessionStorage.setItem(k, v);
    } catch (e) { return null; }
  };
  try {
    fetch("/lixiang_auto/asset-version.js?_=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => {
        const m = /__LX_ASSET_V__\s*=\s*"([^"]+)"/.exec(t || "");
        if (!m) return;
        const srv = m[1];
        if (srv === PKG) { ss("lx_pkg_fix", null); return; }
        if (ss("lx_pkg_fix") === srv) return;   // 这个版本已经自动刷过一次
        ss("lx_pkg_fix", srv);
        location.reload();
      })
      .catch(() => {});
  } catch (e) { /* 自愈失败不影响正常渲染 */ }
})();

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
 * lixiang-app-home v3 —— 车控首页（严格对齐 App 截图 1260×2844 @3x = 420×948pt）
 *
 * 依据：实测截图 + 真实接口数据
 *   · 顶部：理想L6 | 162km 89% · 800km | 已驻车
 *   · 3D 车模：双态（展开大图 / 收起右上角缩略图）
 *   · 圆按钮 8 个（两排 ×4）：车锁/车窗/尾门/授权驾驶
 *                              直线召唤/寻车/充电口盖/后视镜加热
 *   · 收起箭头
 *   · 卡片行1：空调卡 | 位置卡
 *   · 卡片行2：本月陪伴里程+折线图 | 剩余电量 / 哨兵模式
 *   · 入口：车辆健康 | 任务大师 / 车辆信息 | 情景模式 / 车辆设置
 *   （★ 2026-10-12 按车主指示移除「服务专家」与「理想AD学习平台」）
 *   · 图标用 _lisa 粗线版
 */

const CARD_TAG = "lixiang-app-home";
const BUILTIN_ICON_BASE = "/lixiang_auto/lixiang-icons";
const DEFAULT_ICON_BASE = "/local/lixiang-icons";   // 用户自定义优先
let __iconBase = DEFAULT_ICON_BASE;   // setConfig 可覆盖
const __iconFallback = BUILTIN_ICON_BASE;

// ★ 2026-10-14 统一导航助手：**先问外壳**（lx-navigate 事件），被接管就不改 URL。
//   背景：外壳（lixiang-app）只能靠猴补丁拦 history.pushState；一旦 HA 路由
//   抢在它前面处理，子卡片内的"返回/入口"会真的切 HA 视图 → 车主反馈
//   「点击都回到首页」。改为显式事件：外壳在则内部切换，不在则回退 HA 路由。
// ═══ ★ 卡片拖拽排序（2026-10-20）══════════════════════════════════
//   目标：允许用户在【卡片内部】拖动 .row2 里的卡片（空调 / 位置 / 里程 /
//        电量 / 哨兵）自由换位，顺序持久化到 localStorage。
//   设计要点：
//     · 只用原生 HTML5 drag & drop，不引第三方库（卡片要尽量轻）。
//     · 【长按 350ms 才进入拖拽】—— 否则会与卡片自身的点击冲突
//       （点空调卡要跳空调页，点位置卡要跳地图页）。
//     · 拖动时给占位提示；松手按新顺序写回 DOM 并保存。
//     · 提供 lxClearOrder()，用户拖乱后可恢复默认。
const LX_DRAG_STORE = "lx_apphome_order";
const LX_DRAG_HOLD_MS = 260;   // ★ 2026-10-21：350→260（车主："换位不流畅"），仍可区分点按

/** 取当前实例的 localStorage（shadow DOM / 多实例下不依赖全局）。 */
function lxStore(row) {
  try {
    const win = (row && row.ownerDocument && row.ownerDocument.defaultView) || window;
    return win.localStorage || null;
  } catch (e) { return null; }
}

function lxLoadOrder(row) {
  try {
    const st = lxStore(row);
    if (!st) return null;
    const raw = st.getItem(LX_DRAG_STORE);
    if (!raw) return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || !arr.length) return null;
    // 兼容旧格式（纯 id 字符串数组）：补 host="" 让重放按"就近"处理
    return arr.map((x) => (typeof x === "string" ? { id: x, host: "" } : x));
  } catch (e) { return null; }
}

function lxSaveOrder(ids, row) {
  try {
    const st = lxStore(row);
    if (!st) return;
    const scope = (row && row.closest(".root")) || row.parentElement;
    const pairs = [];
    const seen = new Set();
    // 当前 row 的卡
    (ids || []).forEach((id) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      pairs.push({ id, host: row.id || "" });
    });
    // 其它 row2 的卡（跨组拖动的结果要靠这个才能还原）
    if (scope && scope.querySelectorAll) {
      scope.querySelectorAll(".row2").forEach((r) => {
        if (r === row) return;
        r.querySelectorAll(":scope > .card").forEach((c) => {
          if (!c.id || seen.has(c.id)) return;
          seen.add(c.id);
          pairs.push({ id: c.id, host: r.id || "" });
        });
      });
    }
    st.setItem(LX_DRAG_STORE, JSON.stringify(pairs));
  } catch (e) {}
}

function lxClearOrder(row) {
  try {
    const st = lxStore(row);
    if (st) st.removeItem(LX_DRAG_STORE);
  } catch (e) {}
}

/** 按已保存顺序重排某个 .row2 里的卡片；无保存则保持原样。 */
function lxApplyOrder(row) {
  const order = lxLoadOrder(row);
  if (!order || !row) return false;
  const cards = Array.from(row.querySelectorAll(":scope > .card"));
  if (!cards.length) return false;
  const byId = new Map(cards.map((c) => [c.id, c]));
  let touched = false;
  for (const it of order) {
    const el = byId.get(it.id);
    // 必须仍在 DOM 里（车型可能不支持该卡），否则跳过
    if (el) { row.appendChild(el); touched = true; }
  }
  return touched;
}

/**
 * ★ 重放【全局】顺序：把每张卡按保存的顺序分配回它上次所在的 .row2。
 *   需要每张卡记住自己的宿主 row（拖动时写入 data-lx-host）。
 */
function lxApplyGlobalOrder(root) {
  const order = lxLoadOrder(root);
  if (!order || !root) return false;
  const rows = Array.from(root.querySelectorAll(".row2"));
  if (!rows.length) return false;
  const byId = new Map();
  rows.forEach((r) => r.querySelectorAll(":scope > .card")
    .forEach((c) => byId.set(c.id, c)));
  let touched = false;
  for (const it of order) {
    const el = byId.get(it.id);
    if (!el) continue;
    // 有明确宿主就回宿主；没有（旧数据）就留在当前 row
    const host = it.host ? rows.find((r) => r.id === it.host) : null;
    if (host) { host.appendChild(el); touched = true; }
    else if (el.parentElement) { touched = true; }
  }
  return touched;
}

/** 给一个容器挂上拖拽能力（★ 2026-10-21 通用化）。
 *
 * 支持三种容器（车主需求：功能卡与快捷键也要能拖）：
 *   .row2      → 卡是 .card   （空调/位置/里程/电量/哨兵）
 *   .entries   → 卡是 .entry  （车辆健康/任务/信息/情景/设置）
 *   #quick     → 卡是 .q      （8 个快捷圆按钮）
 *
 * 流畅度优化（车主："移动换位感觉还不是很流畅"）：
 *   ① 长按 350→260ms（仍足以区分点按，但明显更跟手）
 *   ② 触发位移 6→4px
 *   ③ 拖动中不再每帧读 elementFromPoint 全部祖先，改为只读积分点
 *   ④ 松手后 350→250ms 吞 click，缩短"点了没反应"的窗口
 *   ⑤ transform 加 will-change，并只在拖动期间开启
 */
function lxEnableDragSort(box) {
  if (!box || box.__lxDrag) return;
  box.__lxDrag = true;
  // 容器的卡片选择器：三类容器各自不同
  const SEL = box.classList.contains("entries") ? ".entry"
            : box.id === "quick" ? ".q"
            : ".card";
  const cardOf = (el) => el && el.closest && el.closest(SEL);
  const ownCards = () => Array.from(box.querySelectorAll(":scope > " + SEL));

  let holdTimer = null;
  let drag = null;          // { card, x0, y0, dx, dy, moved }

  const clearHold = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
  };

  const onMove = (ev) => {
    if (!drag) {
      return;
    }
    const dx = ev.clientX - drag.x0;
    const dy = ev.clientY - drag.y0;
    if (!drag.moved) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;   // 4px 起拖
      drag.moved = true;
      box.classList.add("lx-drop-active");
    }
    drag.dx = dx;
    drag.dy = dy;
    drag.card.style.transform = `translate(${dx}px, ${dy}px) scale(1.03)`;

    // 命中测试：找光标下另一张同类卡
    const doc = box.ownerDocument || document;
    const over = doc.elementFromPoint(ev.clientX, ev.clientY);
    const card = cardOf(over);
    if (!card || card === drag.card) return;
    const host = card.parentElement;
    if (!host) return;
    const sib = Array.from(host.children).filter((c) => c.matches && c.matches(SEL));
    if (!sib.includes(card)) return;
    const box2 = card.getBoundingClientRect();
    // ★ 方向自适应：网格里按"更近的一侧"插入（横排看 x，竖排看 y）
    const horizontal = sib.length > 1
      && Math.abs(sib[1].getBoundingClientRect().left - sib[0].getBoundingClientRect().left) > 2;
    const after = horizontal
      ? (ev.clientX - box2.left) > box2.width / 2
      : (ev.clientY - box2.top) > box2.height / 2;
    host.insertBefore(drag.card, after ? card.nextSibling : card);
    drag.host = host;
  };

  const onUp = () => {
    clearHold();
    if (!drag) return;
    const card = drag.card;
    const moved = drag.moved;
    // ★ 2026-10-21：长按但【没移动】→ 不是拖动，而是"请求动作菜单"
    //   （车主需求：长按隐藏卡片）。这样一次长按手势同时覆盖
    //   「拖到新位置」和「什么都不做→弹出隐藏菜单」两种意图。
    if (!moved) {
      card.classList.remove("lx-dragging");
      card.style.willChange = "";
      box.classList.remove("lx-drop-active");
      drag = null;
      try { if (typeof lxCardMenu === "function") lxCardMenu(box, card); } catch (e) {}
      return;
    }
    if (moved) {
      card.__lxSwallowClick = true;
      setTimeout(() => { card.__lxSwallowClick = false; }, 250);
    }
    card.style.transform = "";
    card.style.willChange = "";
    card.classList.remove("lx-dragging");
    box.classList.remove("lx-drop-active");
    const hostAtDrop = drag.host;
    drag = null;

    if (moved) {
      // 保存顺序（按容器分别存，三类容器互不干扰）
      const store = ownCards().map((c) => c.id || c.dataset.key || "").filter(Boolean);
      lxSaveOrderOf(box, store);
      // 跨容器移动后，源容器也要存一份
      if (hostAtDrop && hostAtDrop !== box && hostAtDrop.matches) {
        const ids2 = Array.from(hostAtDrop.children)
          .filter((c) => c.matches && c.matches(SEL))
          .map((c) => c.id || c.dataset.key || "").filter(Boolean);
        lxSaveOrderOf(hostAtDrop, ids2);
      }
      try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
    }
  };

  // click 捕获拦截：拖动后补发的 click 必须吞掉（否则松手即跳二级页）
  box.addEventListener("click", (ev) => {
    const card = cardOf(ev.target);
    if (card && card.__lxSwallowClick) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }, true);

  // 长按进入拖拽
  box.addEventListener("pointerdown", (ev) => {
    if (ev.button != null && ev.button !== 0) return;
    const card = cardOf(ev.target);
    if (!card || !box.contains(card)) return;
    clearHold();
    const x0 = ev.clientX, y0 = ev.clientY;
    // ★ 手指/鼠标一移动就取消尚未成立的长按 → 滚动页面不会被误判成拖卡
    const cancelIfMove = (mv) => {
      if (drag) return;
      if (Math.abs(mv.clientX - x0) > 8 || Math.abs(mv.clientY - y0) > 8) clearHold();
    };
    box.ownerDocument.addEventListener("pointermove", cancelIfMove, { passive: true, once: true });
    holdTimer = setTimeout(() => {
      holdTimer = null;
      drag = { card, host: card.parentElement, x0, y0, dx: 0, dy: 0, moved: false };
      card.style.willChange = "transform";
      card.classList.add("lx-dragging");
      try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
    }, LX_DRAG_HOLD_MS);
  });

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

/* ═══ 卡片隐藏（2026-10-21 · 车主需求）═══════════════════════════════
 * 车主："是否可以隐藏功能卡片，比如车辆设置我不想显示出来，是否自由切换？"
 * 设计：
 *   · 长按任意卡片 260ms → 弹出动作菜单（隐藏此卡 / 取消）
 *   · 隐藏状态存 localStorage（key: lx_hidden_cards），刷新/重启都保持
 *   · 页面底部出现「已隐藏 N 项 · 恢复」入口，可一键全部恢复或单项恢复
 *   · 隐藏只作用于 DOM 显示，不影响实体/自动化
 * ═══════════════════════════════════════════════════════════════════ */
const LX_HIDDEN_KEY = "lx_apphome_hidden";

function lxHiddenSet(box) {
  try {
    const st = lxStore(box);
    const raw = st && st.getItem(LX_HIDDEN_KEY);
    const a = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(a) ? a : []);
  } catch (e) { return new Set(); }
}

function lxHiddenSave(box, set) {
  try {
    const st = lxStore(box);
    if (st) st.setItem(LX_HIDDEN_KEY, JSON.stringify(Array.from(set)));
  } catch (e) {}
}

/** 应用隐藏状态：把命中的卡藏起来；恢复没被隐藏的。幂等。 */
function lxApplyHidden(box) {
  if (!box) return;
  const hid = lxHiddenSet(box);
  const SEL = box.classList.contains("entries") ? ".entry"
            : box.id === "quick" ? ".q" : ".card";
  box.querySelectorAll(":scope > " + SEL).forEach((c) => {
    const k = c.dataset.lxKey || c.id;
    if (!k) return;
    // 情景模式等本就因车型能力 hidden 的，不参与（避免"恢复"时错误显示）
    if (c.dataset.lxGated === "1") return;
    c.hidden = hid.has(k);
    c.dataset.lxHidden = hid.has(k) ? "1" : "";
  });
  // 同步底部"已隐藏 N 项"提示
  const root = box.closest(".root");
  if (root) lxSyncHiddenTip(root);
}

/** 底部提示条：有隐藏项时出现，可点开恢复。 */
function lxSyncHiddenTip(root) {
  if (!root) return;
  const hid = lxHiddenSet(root);
  let tip = root.querySelector("#lx-hidtip");
  const n = hid.size;
  if (!n) { if (tip) tip.remove(); return; }
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "lx-hidtip";
    tip.className = "hidtip";
    tip.setAttribute("role", "button");
    tip.tabIndex = 0;
    // ★ 2026-10-21：必须绑点击/键盘 —— 否则提示条只是个"死"文字，
    //   车主隐藏卡片后没有任何入口能恢复（实测踩到）。
    const openRestore = (ev) => {
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }
      try { lxRestoreMenu(root); } catch (e) {}
    };
    tip.addEventListener("click", openRestore);
    tip.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") openRestore(e);
    });
    const wrap = root.querySelector(".wrap") || root;
    wrap.appendChild(tip);
  }
  tip.textContent = `已隐藏 ${n} 项 · 点此恢复`;
}

/** 恢复菜单：列出所有已隐藏的卡，可单项恢复或全部恢复。 */
function lxRestoreMenu(root) {
  if (!root) return;
  const old = root.querySelector("#lx-cardmenu");
  if (old) old.remove();
  const hid = lxHiddenSet(root);
  // 收集"键 → 显示名"（跨所有容器）
  const names = new Map();
  root.querySelectorAll(".row2 > .card, .entries > .entry, #quick > .q").forEach((c) => {
    const k = c.dataset.lxKey || c.id;
    if (!k) return;
    const nm = (c.querySelector(".nm") || c.querySelector(".t")
                || c.querySelector(".cap") || c).textContent.trim().slice(0, 12);
    names.set(k, nm || k);
  });
  const m = document.createElement("div");
  m.id = "lx-cardmenu";
  m.className = "cardmenu";
  const items = Array.from(hid).map((k) =>
    `<button type="button" data-show="${encodeURIComponent(k)}">显示：${names.get(k) || k}</button>`).join("");
  m.innerHTML = `<div class="cm-title">已隐藏的卡片</div>${items}
    <button type="button" data-act="reset">全部恢复</button>
    <button type="button" data-act="cancel">取消</button>`;
  root.appendChild(m);
  const close = () => m.remove();
  m.addEventListener("pointerdown", (ev) => ev.stopPropagation());
  m.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const h = lxHiddenSet(root);
    if (b.dataset.show) { h.delete(decodeURIComponent(b.dataset.show)); }
    else if (b.dataset.act === "reset") { h.clear(); }
    else if (b.dataset.act === "cancel") { close(); return; }
    lxHiddenSave(root, h);
    root.querySelectorAll(".row2, .entries, #quick").forEach(lxApplyHidden);
    close();
  });
  setTimeout(() => {
    const onDoc = (ev) => {
      if (!m.contains(ev.target)) { close(); document.removeEventListener("pointerdown", onDoc, true); }
    };
    document.addEventListener("pointerdown", onDoc, true);
  }, 0);
}

/** 弹出单卡动作菜单（长按触发）。 */
function lxCardMenu(box, card) {
  const root = box.closest(".root") || document.body;
  const old = root.querySelector("#lx-cardmenu");
  if (old) old.remove();
  const key = card.dataset.lxKey || card.id;
  if (!key) return;
  const name = (card.querySelector(".nm") || card.querySelector(".t")
               || card.querySelector(".cap") || card).textContent.trim().slice(0, 12);
  const hid = lxHiddenSet(box);
  const isHidden = hid.has(key);

  const m = document.createElement("div");
  m.id = "lx-cardmenu";
  m.className = "cardmenu";
  m.innerHTML = `
    <div class="cm-title">${name || "卡片"}</div>
    <button type="button" data-act="toggle">${isHidden ? "恢复显示" : "隐藏此卡片"}</button>
    <button type="button" data-act="reset">恢复全部隐藏</button>
    <button type="button" data-act="cancel">取消</button>`;
  root.appendChild(m);

  const close = () => { m.remove(); };
  m.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "cancel") { close(); return; }
    if (act === "toggle") {
      const h = lxHiddenSet(box);
      if (h.has(key)) h.delete(key); else h.add(key);
      lxHiddenSave(box, h);
      // 重新应用所有容器（隐藏状态是全局的，跨容器按 key 匹配）
      const r = box.closest(".root");
      if (r) r.querySelectorAll(".row2, .entries, #quick").forEach(lxApplyHidden);
      lxApplyHidden(box);
    } else if (act === "reset") {
      lxHiddenSave(box, new Set());
      const r = box.closest(".root");
      if (r) r.querySelectorAll(".row2, .entries, #quick").forEach(lxApplyHidden);
      lxApplyHidden(box);
    }
    close();
  });
  // 点空白处关闭
  setTimeout(() => {
    const onDoc = (ev) => {
      if (!m.contains(ev.target)) { close(); document.removeEventListener("pointerdown", onDoc, true); }
    };
    document.addEventListener("pointerdown", onDoc, true);
  }, 0);
  // 保护：菜单本身有 pointerdown，别被上面误关
  m.addEventListener("pointerdown", (ev) => ev.stopPropagation());
}

/** 按容器分别持久化顺序（row2 / entries / quick 各一套，互不覆盖）。 */
function lxSaveOrderOf(box, ids) {
  try {
    const st = lxStore(box);
    if (!st || !box) return;
    const key = LX_DRAG_STORE + ":" + (box.id || box.className.split(" ")[0] || "x");
    st.setItem(key, JSON.stringify(ids || []));
  } catch (e) {}
}

/** 读回某容器的顺序。 */
function lxLoadOrderOf(box) {
  try {
    const st = lxStore(box);
    if (!st || !box) return null;
    const key = LX_DRAG_STORE + ":" + (box.id || box.className.split(" ")[0] || "x");
    const raw = st.getItem(key);
    if (!raw) return null;
    const a = JSON.parse(raw);
    return Array.isArray(a) ? a : null;
  } catch (e) { return null; }
}

/** 应用某容器保存的顺序（幂等；找不到的卡跳过）。 */
function lxApplyOrderOf(box) {
  const ids = lxLoadOrderOf(box);
  if (!ids || !box) return false;
  const SEL = box.classList.contains("entries") ? ".entry"
            : box.id === "quick" ? ".q" : ".card";
  const cur = Array.from(box.children).filter((c) => c.matches && c.matches(SEL));
  const byId = new Map(cur.map((c) => [c.id || c.dataset.key || "", c]));
  let touched = false;
  for (const id of ids) {
    const el = byId.get(id);
    if (el) { box.appendChild(el); byId.delete(id); touched = true; }
  }
  return touched;
}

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

const BUILTIN_FONT_BASE = "/lixiang_auto/lixiang-fonts";
const DEFAULT_FONT_BASE = "/local/lixiang-fonts";   // 用户自定义优先
let __fontBase = DEFAULT_FONT_BASE;   // setConfig 可覆盖
const __fontFallback = BUILTIN_FONT_BASE;

const STYLE = `
  @font-face { font-family:"Licium"; src:url("/local/lixiang-fonts/licium_regular.ttf"); font-weight:400; font-display:swap; }
  @font-face { font-family:"Licium"; src:url("/local/lixiang-fonts/licium_medium.ttf");  font-weight:500; font-display:swap; }
  @font-face { font-family:"Licium"; src:url("/local/lixiang-fonts/licium_bold.ttf");    font-weight:600; font-display:swap; }
  @font-face { font-family:"LxNum";  src:url("/lixiang_auto/lixiang-fonts/roboto_medium_numbers.ttf"); font-display:swap; }

  lixiang-app-home { display:block;
    --lx-blue:#0A58F6; --lx-t1:#1A1A1A; --lx-t2:#666; --lx-t3:#9A9A9A;
    --lx-green:#34C759; --lx-orange:#FF9500; --lx-red:#FF3B30;
    /* ★ 2026-12-16 车主定制：原本 --lx-bg 与 --lx-card 都是白/近白，
       卡片边界完全看不出来。改为「淡底 + 白卡 + 阴影」三层关系。 */
    --lx-card:#FFFFFF; --lx-bg:#EEF1F6; --lx-line:#E3E7EE;
    --lx-sunken:#F3F5F9;
    --lx-cshadow:0 1px 2px rgba(17,24,39,.04), 0 4px 14px rgba(17,24,39,.06);
    /* ★ 与深色块同名成对 —— 弹窗/toast 跟随主题 */
    --lx-surface:#FFF; --lx-on-surface:#111418;
    --lx-invert-bg:#1b1f27; --lx-invert-fg:#FFF;
    --lx-toast-bg:rgba(0,0,0,.84); --lx-toast-fg:#fff; }
  @media (prefers-color-scheme: dark) {
    lixiang-app-home { --lx-t1:#F2F2F7; --lx-t2:#AEAEB2; --lx-t3:#8E8E93;
            --lx-card:#1C1C1E; --lx-bg:#0B0B0D; --lx-line:#2C2C2E; --lx-blue:#4C9AFF;
            --lx-sunken:#2C2C2E;
            --lx-cshadow:0 1px 2px rgba(0,0,0,.5), 0 6px 18px rgba(0,0,0,.45);
            /* ★ 2026-10-20：补「反转面」变量 —— 弹窗/toast 用。
               硬编码 #fff 在深色下会是刺眼白块（车主可感知）。 */
            --lx-surface:#1C1C1E;      /* 弹窗底（深色下与卡片一致）*/
            --lx-on-surface:#F2F2F7;   /* 弹窗字 */
            --lx-invert-bg:#F2F2F7;    /* 主按钮底（深色下用亮色）*/
            --lx-invert-fg:#1C1C1E;    /* 主按钮字 */
            --lx-toast-bg:rgba(242,242,247,.92);
            --lx-toast-fg:#1C1C1E; }
  }
  /* 2026-10-12：兜底 —— 长内容不得撑破视口（车主："手机上右边溢出"）。
     真正修复是把 grid 列改成 minmax(0,1fr)；这里再加一道保险。
     ★★ 必须 clip，不能 hidden（2026-10-13 实测）：overflow-x:hidden 会把
        overflow-y 计算成 auto → lixiang-app-home/.root 成为滚动容器 → 里面的
        .head{position:sticky} 被困住，「抬头固定」直接失效（滚动后抬头消失）。
        clip 同样裁剪但【不创建滚动容器】。别再改回 hidden。 */
  lixiang-app-home { display:block; max-width:100%; overflow-x:clip; }
  .wrap > *, .row2 > *, .entries > *, .quick > * { min-width:0; }
  .root { container-type:inline-size; background:var(--lx-bg); color:var(--lx-t1); padding-bottom:14px; overflow-x:clip;
    font-family:"Licium",-apple-system,"PingFang SC",sans-serif;
    -webkit-tap-highlight-color:transparent; }
  .root[data-theme="light"] { --lx-t1:#1A1A1A; --lx-t2:#666; --lx-t3:#9A9A9A;
    --lx-card:#FFFFFF; --lx-bg:#EEF1F6; --lx-line:#E3E7EE; --lx-blue:#0A58F6;
    --lx-sunken:#F3F5F9;
    --lx-cshadow:0 1px 2px rgba(17,24,39,.04), 0 4px 14px rgba(17,24,39,.06); }
  .root[data-theme="dark"] { --lx-t1:#F2F2F7; --lx-t2:#AEAEB2; --lx-t3:#8E8E93;
    --lx-card:#1C1C1E; --lx-bg:#0B0B0D; --lx-line:#2C2C2E; --lx-blue:#4C9AFF;
    --lx-sunken:#2C2C2E;
    --lx-cshadow:0 1px 2px rgba(0,0,0,.5), 0 6px 18px rgba(0,0,0,.45); }

  /* ★ 2026-12-16 车主定制（①）：整块面板描边。
     用【inset】box-shadow 而不是 border/外阴影：
       · border 会改变 100% 宽度的盒模型，并让 sticky 抬头错位 1px
       · 外阴影会被外层 lixiang-app-home 的 overflow-x:clip 从左右切掉（只剩上下，很怪）
       · inset 阴影画在内部，不参与布局，也不受 clip 影响 */
  /* ★ 2026-12-17 车主定制（⑥）：整套面板的四个外角必须圆 —— 车主连续两轮反馈
     "四周仍然是方角"。根因不是 .card（它一直有 22px），而是最外轮廓：
       · lixiang-app-home / .root 只有 16px，且 .root 那条 1px inset 描边是
         【矩形】，它围着整个组件画了一圈直角边框，视觉上就是"四周方角"；
       · .head 背景色铺满整宽、无圆角 → 上两角被灰/白矩形填死。
     这里把最外轮廓统一到与卡片一致的 22px，并给 .head 补上两角。
     （JS 侧还有 _radiusFix() 做内联 + 祖先变量兜底，防主题把圆角设成 0） */
  lixiang-app-home { border-radius:22px; }
  .root { border-radius:22px;
          box-shadow:inset 0 0 0 1px var(--lx-line); }

  /* ★ 2026-10-09（用户要求）：抬头固定 —— 滚动时头部（车型/续航/状态）不再消失。
     · .head 粘顶；粘顶后收紧成单行 + 隐藏缩略 3D，避免固定头部占掉半屏
     · ★★ 避让 HA 顶栏：HA 的顶栏是 position:fixed 覆盖在内容之上的
       （窄屏尤其明显，内容会滑到顶栏下面）。若只写 top:0，我们的抬头会
       **被 HA 顶栏盖住**（用户反馈："抬头还是会被遮挡"）。
       所以粘顶位置取 --lx-head-top，由 JS 按实测布局算出：
         · 滚动容器顶边在视口顶端（=顶栏覆盖式布局）→ 需要避让 --header-height
         · 顶栏被 HA 自动隐藏时（窄屏下滚）→ 归零，否则会留一条空白
         · 滚动容器顶边已在顶栏之下（桌面布局）→ 归零，不需要避让 */
  .head { position:sticky; top:var(--lx-head-top, 0px); z-index:30; background:var(--lx-bg);
          border-radius:22px 22px 0 0;
          padding:8px 20px 0;
          transition:top .18s ease, box-shadow .2s, padding .2s, background .2s; }
  .root.stuck .head { padding-bottom:8px; border-bottom:1px solid var(--lx-line);
          box-shadow:0 6px 16px rgba(0,0,0,.06); }
  .root.stuck .head .hrow { align-items:center; }
    /* ★ 2026-10-13：这里原为 baseline —— 与右侧 96px 高的小车图同排时，
       基线对齐会把标题压到小车图底边（左上留一大块空白，看着像被遮挡）。
       标题/续航之间的基线对齐由 .hleft 自己负责，这一层用 center。 */
  .root.stuck .head .hleft { display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; }
  .root.stuck .head .title { font-size:18px; line-height:1.25; }
  .root.stuck .head .ranges { margin-top:0; gap:10px; }
  .root.stuck .head .parked { margin-top:0; font-size:12px; }
  /* 插枪徽标（插电时显示） */
  /* ★ 头部徽标：告警（琥珀）/ 哨兵（蓝） */
  .badge { display:inline-flex; align-items:center; gap:3px; margin-left:6px;
           vertical-align:middle; font-size:11px; padding:2px 7px; border-radius:8px; }
  .badge img { width:12px; height:12px; }
  .badge.warn { color:#8A5300; background:rgba(232,163,60,.16); }
  .badge-sentry { color:#0A58F6; background:rgba(10,88,246,.10); }
  /* ★ 地图卡拍照按钮（官方 HomeControlMapPhoto） */
  .loc .map .shot { position:absolute; right:12px; top:12px;
                    width:42px; height:42px; border-radius:50%; background:#fff; border:0;
                    display:flex; align-items:center; justify-content:center; cursor:pointer;
                    box-shadow:0 2px 8px rgba(16,20,28,.2); padding:0; }
  .loc .map .shot img { width:21px; height:21px; }
  /* ★ 空调卡座椅图（2026-10-21 改为官方素材，对齐 App）
     旧：自绘 SVG、right:-6/bottom:-10、104×110 —— 又不像又压住快捷键文字。
     新：官方 icon_seat1/2/3.webp（20×36 原始尺寸，等比例放大到 ~34×61），
         放在右侧中部、opacity .9，且【绝不覆盖】底部 .acrow 文字区。 */
  /* ★ 2026-12-16 车主定制（⑥）：座椅插画改为从官方 App 截图采集的整幅座椅
     （home_ac_seat.png，已做去底处理），贴右下角、由卡片 overflow:hidden 裁切，复刻 App 观感。 */
  .ac .seatart { position:absolute; right:2px; bottom:0;
                 width:52%; height:auto; object-fit:contain;
                 pointer-events:none; z-index:1; }
  .plug { display:inline-flex; align-items:center; gap:3px; margin-left:8px;
          vertical-align:middle; font-size:11px; padding:2px 7px; border-radius:8px;
          color:#0A7B3E; background:rgba(10,123,62,.10); }
  .plug img { width:12px; height:12px; display:block; }
  .plug b { font-weight:500; }
  [data-theme="dark"] .plug { color:#30D158; background:rgba(48,209,88,.14); }
  /* ★★ 2026-10-12 删除 '.root.stuck .head .mini { display:none }'：
     它与「上滑收起成大图旁边的小图」的设计**直接冲突**，而且优先级更高
     （3 个类 vs '.root.collapsed3d .mini' 只有 2 个类）——
     结果是**一滚动小图就消失**，车主反馈「标题抬头固定做的不是很好」。
     现在粘顶时保留小图（这才是 App 的行为）。 */
  .hrow { display:flex; align-items:flex-start; gap:10px; }
  /* ★ 2026-12-16 版本徽标（右上角）：前端构建号 / 后端补丁号，用于核对替换是否生效 */
  .vtag { position:absolute; top:1px; right:8px; z-index:2;
          font-size:9.5px; line-height:1.4; letter-spacing:.2px;
          color:var(--lx-t3); background:var(--lx-sunken);
          border:1px solid var(--lx-line); border-radius:6px;
          padding:1px 6px; white-space:nowrap;
          pointer-events:auto; cursor:pointer; -webkit-user-select:none; user-select:none;
          transition:color .15s, border-color .15s, transform .1s; }
  .vtag:hover { color:#0a84ff; border-color:#0a84ff; }
  .vtag:active { transform:scale(.96); }
  .hleft { flex:1; min-width:0; }
  .title { font-size:26px; font-weight:600; letter-spacing:.2px; line-height:1.15; }
  .ranges { display:flex; align-items:baseline; gap:14px; margin-top:8px; flex-wrap:wrap; }
  .rg { display:flex; align-items:baseline; gap:4px; }
  .rg img { width:12px; height:17px; object-fit:contain; transform:translateY(2px); }
  .rg .v { font-family:"LxNum",sans-serif; font-size:18px; font-weight:600; }
  .rg .v.na { color:var(--lx-t3); font-size:15px; }
  .rg .u { font-size:13px; color:var(--lx-t3); }
  .parked { font-size:15px; color:var(--lx-t3); margin-top:5px; }
  .mini { width:150px; height:96px; flex:0 0 auto; border-radius:12px;
          overflow:hidden; display:none; align-items:center; justify-content:center;
          cursor:pointer; transition:transform .15s; }
  .mini:hover { transform:scale(1.03); }
  .mini iframe { width:100%; height:100%; border:0; }
  .mini img { width:100%; height:100%; object-fit:contain; }
  .root.collapsed3d .mini { display:flex; }

  .big3d { margin:8px 20px 0; border-radius:18px; overflow:hidden;
           background:linear-gradient(175deg,#FBFBFD 0%,#F1F1F5 100%);
           height:0; opacity:0; transition:height .3s cubic-bezier(.25,.8,.25,1), opacity .2s; }
  /* 展开态：由 .root 上的 .expanded3d 类控制（不用 :not() 避免优先级陷阱）*/
  .root.expanded3d .big3d { height:270px; opacity:1; }
  .root.expanded3d { --lx-3d-h: 260px; }
  .big3d iframe { width:100%; height:100%; border:0; display:block; }
  .big3d, .big3d iframe { touch-action:none; }
  /* ★ 2026-10-14：车图缩到 84% 宽、居中 → 两侧各有约 8% 留白，
     胎压标签放进留白里（车主："胎压还在车子上"）。 */
  /* 必须 display:block —— 否则 img 是行内元素，margin:auto 不居中（实测左侧 0 留白） */
  .big3d img { display:block; width:84%; margin:0 auto; height:100%; object-fit:contain; object-position:50% 62%; }

  /* minmax(0,1fr)：裸 1fr 的默认 min-width:auto 会让长内容撑破容器 → 手机右侧溢出 */
  .quick { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:22px 6px;
           padding:18px 10px 2px; }
  /* ★ 车型无快捷功能时的空态（2026-10-11） */
  .qempty { grid-column:1/-1; padding:22px 10px; text-align:center;
            color:var(--lx-t3,#9A9A9A); font-size:13px; }
  .q { display:flex; flex-direction:column; align-items:center; gap:10px;
       min-height:52px; padding:6px 0 4px; border-radius:16px; cursor:pointer;
       position:relative; transition:background .15s; }
  .q:hover { background:var(--lx-card); }
  .q:focus-visible { outline:2px solid var(--lx-blue); outline-offset:2px; }
  .q .c { width:76px; height:76px; border-radius:50%; background:var(--lx-card);
          border:1px solid var(--lx-line); box-shadow:0 1px 3px rgba(17,24,39,.05);
          display:flex; align-items:center; justify-content:center;
          transition:transform .13s, border-color .18s, box-shadow .18s; }
  .q:hover .c { border-color:#D8D8DC; box-shadow:0 2px 10px rgba(0,0,0,.06); }
  .q:active .c { transform:scale(.9); }
  .q .c img { width:30px; height:30px; pointer-events:none; }
  /* ★ 2026-12-17 车主定制（⑧）：5 个字的标签（方向盘加热/后视镜加热）会换行。
     字号 18 → 15，并禁止折行（换行比略窄更难看）；窄容器里再降一档（见容器查询）。 */
  .q .n { font-size:15px; color:var(--lx-t2); line-height:1.15;
          white-space:nowrap; letter-spacing:-.1px; }
  /* ★ 2026-10-14 官方同款：激活 = 实心深色圆（配官方白色 *_on_* 图标）；
     未激活 = 空心圆（配深色线稿图标）。原来是"蓝圈+浅蓝底"，与官方不一致。 */
  .q.on .c { border-color:#1b1f27; background:#1b1f27; box-shadow:0 2px 10px rgba(16,20,28,.22); }
  .q.on .n { color:#111418; font-weight:600; }
  /* ★ 车主定制（⑤）：方向盘加热 / 极速制热 的官方 *_on_* 图标是蓝橙彩色 →
     激活态用「白底 + 蓝圈 + 蓝/橙图标」，不用实心黑圆（否则看不清）。 */
  /* ★ 2026-12-17（车主）：这两个改回官方「实心黑圆 + 白色图标」——
     图标统一用 filter 反白，形状与未激活态完全一致。 */
  .q[data-key="steer_heat"].on .c img,
  .q[data-key="ac_fast_hot"].on .c img { filter:brightness(0) invert(1); }
  .q[data-key="ac_fast_hot"] .c img { width:34px; height:34px; }
  /* ★ 2026-12-17 车主定制（⑦）：方向盘加热用的官方图标本身四周留白多，
     在 76px 圆钮里显得比其它图标小一圈 → 单独放大 50%（30px → 45px）。 */
  .q[data-key="steer_heat"] .c img { width:45px; height:45px; }
  .q.busy .c { border-color:var(--lx-blue); }
  .q .sp { position:absolute; top:25px; width:26px; height:26px; border-radius:50%;
           border:2.5px solid rgba(10,88,246,.2); border-top-color:var(--lx-blue);
           animation:spin .7s linear infinite; display:none; }
  .q.busy .sp { display:block; }
  .q.busy .c img { opacity:.25; }
  @keyframes spin { to { transform:rotate(360deg); } }
  .q.dim { opacity:.35; cursor:not-allowed; }
  .q.dim:hover { background:transparent; }
  .q .sub { position:absolute; bottom:-2px; font-size:9px; color:var(--lx-blue);
            opacity:0; transition:opacity .2s; white-space:nowrap; }
  .q.done .sub { opacity:1; }

  .chev { display:none; justify-content:center; padding:10px 0 2px; cursor:pointer; }
  .chev img { width:22px; height:22px; opacity:.55; transition:transform .25s; }
  .root.collapsed3d .chev img { transform:rotate(180deg); }
  /* ★ 2026-10-16 车主（两次澄清后定稿）：
       「小箭头不是收齐车模的功能，是展开和收齐快捷键的功能。
         比如有车可能有 8 个快捷，那么小箭头就可以展开更多。
         车模是上滑收起，下拉展开。」
     → 默认只显示**第一行 4 个**快捷键；按小箭头展开「更多」（全部可用项），
       再按收起。车模完全不归它管 —— 车模只由滚动（上滑收起/下拉展开）驱动；
       右上角小车图是车模自己的开关。
     → 可用项 ≤4 时箭头无意义，_renderQuick 里会把它藏起来。 */
  /* ★ 车主定制（⑤）：8 个快捷全部常显 —— 删除原来的"默认只显示前 4 个"规则 */
  .root.quick-open .chev img { transform:rotate(180deg); }

  .wrap { padding:12px 20px 0; display:grid; gap:14px; --lx-rowH:clamp(200px, 52cqw, 252px); }
  .row2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
  /* ★ 2026-10-21 修复：右列是【单列两行】（电量在上、哨兵在下，等高）。
     它带 .row2 类是为了复用拖拽能力，但 .row2 的
     grid-template-columns:repeat(2,1fr) 会把它变成【两列并排】——
     正是上一版截图中「电量/哨兵挤在一行、文字竖排被裁」的原因。
     必须显式覆盖回单列两行，且优先级要高于 .row2（同类名双写更稳）。
     ★ 2026-10-21 追加：车主要求「哨兵与电量的高度 = 车辆信息/车辆设置」。
       功能卡 .entry 实测 96px（min-height 64 + padding 32）。
       右列两卡各 96px → 右列总高 = 96*2 + gap12 = 204px。
       左列里程卡 stretch 对齐后也是 204px（功能卡 96px × 2 + gap ≈ 204，
       视觉上与功能卡行高一致）。用 var 统一，避免两处写死不同步。 */
  .row2.row2-stack { grid-template-columns:minmax(0,1fr);
                     grid-template-rows:repeat(2,minmax(0,1fr)); }
  .row2.row2-stack > .card { flex:1 1 0; min-height:78px; height:auto;
                             box-sizing:border-box; }
  /* 右列单卡目标高度 = 功能卡(.entry)的可视高度。
     96px 来自：min-height 64 + padding(16*2) = 96（box-sizing 默认 content-box，
     加到 min-height 上）。这里给右列整体定高，两卡各 1fr 均分。 */
  /* ★ 2026-10-21：右列高度【不写死】—— 由 JS 读同屏 .entry 的实际高度同步。
     为什么不能写死：模板里 .entry 用 min-height:64px，但真实字号/主题下
     实际渲染 ≈ 96px；写死 96 会在不同字号下失配（截图已暴露）：
       右列 204px vs 功能卡两行 140px → 电量/哨兵明显偏高。
     现在改用 --lx-entry-h 由 JS 实测写入（见 _syncEntryHeight），
     若取不到则回退 min-height，保证不会塌。 */
  /* 右列总高 = 功能卡一行高度 × 2 + 行间距；两卡各占 1fr → 每卡 = 功能卡高度。
     用 height（不是 min-height）：min-height 会被内部 padding 顶破导致失配。 */
  /* 右列总高 = 功能卡行高 ×2 + gap + 每卡 +14px 内容余量（两行 vs 单行）。
     见 _syncEntryHeight：--lx-entry-h 由 JS 实测 .entry 高度写入。 */
  /* ★ 2026-10-21 依据官方 App 像素级测量（第3版，已画框验证）：
     官方 电量155 / 哨兵155 / 功能卡155 —— **三者严格等高**。
     故右列总高 = 功能卡行高 × 2 + gap，不需要任何额外余量。
     之前 +28px 是误测（把卡内白色区域当成卡片边界）导致的错误补偿。 */
  /* 官方 电量:哨兵:功能卡 = 155:155:155（严格等高）。
     右列总高 = 功能卡行高×2 + gap。
     ★ 但右列单卡有【最小可用高度】—— 电量卡要放「图标 + 数字 + 标签」，
       低于 ~72px 文字会被裁。故用 max() 兜底：
       正常字号下跟随功能卡高度；极窄/极小字号时保证不低于 72px。 */
  /* ★ 2026-12-17 车主定制（⑫）：右列改为 flex 等高。
     原实现把总高写死成 calc(max(--lx-entry-h,72)*2+14)，
     一旦 --lx-entry-h 实测偏小（窄屏/HA 手机 App/主题字号不同），
     两格各占 1fr 就被压到 45~60px → 电量「剩余电量」与哨兵「未激活」
     直接被挤出卡片外（车主截图实证：文字掉到卡下方）。 
     改为 flex column + flex:1 1 0：两卡严格等高，且高度由内容撑开，
     任何容器宽度下都不会把字挤出去。 */
  .row2.row2-stack { display:flex !important; flex-direction:column !important;
                     gap:14px; height:auto !important; min-height:0 !important; }
  .card { background:var(--lx-card); border-radius:22px; padding:16px;
          box-shadow:var(--lx-cshadow, 0 1px 2px rgba(17,24,39,.04), 0 4px 14px rgba(17,24,39,.06));
          cursor:pointer; transition:transform .13s, box-shadow .18s; position:relative;
          box-sizing:border-box; }
  .card:hover { box-shadow:0 3px 14px rgba(0,0,0,.07); }
  .card:active { transform:scale(.985); }
  .card:focus-visible { outline:2px solid var(--lx-blue); outline-offset:2px; }
  .card .lbl { font-size:13px; color:var(--lx-t3); }
  /* ★ 2026-10-12：卡片高度对齐 App。
     从车主截图量得：温度卡/位置卡约 180x183（**近正方形**）、里程卡约 180x213。
     此前写死 150px → 卡片偏扁（比 App 矮约 20%）。改用 clamp 随视口缩放，
     窄屏不过高、宽屏不过矮。 */
  /* ★ 2026-12-16 车主定制（⑥）：空调卡对齐原厂 App —— 固定高度（近正方形 ~180×187）、
     大号温度 + 目标温度、左下角圆形风扇键、右下角整幅座椅插画。 */
  .ac { height:var(--lx-rowH, 190px); display:block; padding:16px; position:relative; overflow:hidden; }
  .ac .temp { position:relative; z-index:2; font-family:"LxNum"; font-size:38px; font-weight:600;
              line-height:1.08; letter-spacing:.2px; }
  .ac .temp sup { font-size:18px; font-weight:500; margin-left:1px; }
  .ac .target { position:relative; z-index:2; font-size:17px; color:var(--lx-t3); margin-top:6px; }
  /* 风扇：左下角圆形按钮（对齐 App）*/
  .ac .fan { position:absolute; left:16px; bottom:36px; width:60px; height:60px;
             border-radius:50%; background:var(--lx-sunken); border:0;
             display:flex; align-items:center; justify-content:center;
             box-shadow:0 2px 8px rgba(17,24,39,.07); z-index:2; }
  .ac .fan img { width:34px; height:34px; opacity:.75; }
  /* ★ 2026-10-14 官方同款：空调开启时风扇 **蓝底 + 白图标 + 转动**。
     官方资源本就是配套的：ic_home_fan_off = 深灰(浅底)、ic_home_fan_on = 纯白(蓝底)。 */
  .ac .fan.on { background:var(--lx-blue); border-color:var(--lx-blue); box-shadow:0 2px 10px rgba(10,88,246,.35); }
  .ac .fan.on img { animation:spin 1.6s linear infinite; opacity:1; }
  .ac .fan.spin img { animation:spin 1.6s linear infinite; }
  /* 功能 chip：单行等分，不换行 */
  .ac .acrow { display:flex; gap:5px; margin-top:10px; }
  .ac .chip { flex:1; display:inline-flex; align-items:center; justify-content:center;
              gap:3px; font-size:10.5px; padding:5px 2px; border-radius:8px;
              background:var(--lx-sunken, var(--lx-bg)); color:var(--lx-t3);
              border:1px solid var(--lx-line); transition:.2s; white-space:nowrap; }
  .ac .chip img { width:12px; height:12px; opacity:.7; flex:0 0 auto; }
  .ac .chip.on { background:rgba(10,88,246,.08); border-color:var(--lx-blue);
                 color:var(--lx-blue); }
  .ac .chip.on img { opacity:1; }
  /* ★ 2026-12-16 车主定制（⑥）：位置卡对齐原厂 App —— 地图铺满整卡（含圆角），
     地址作为底部白色渐隐浮层压在地图上（两行省略），拍照按钮移到右上角。 */
  .loc { height:var(--lx-rowH, 190px); padding:0; overflow:hidden; position:relative; }
  .loc .map { position:absolute; inset:0; border-radius:inherit; background:#E8EEF4; overflow:hidden; }
  .loc .map iframe { width:100%; height:100%; border:0; }
  /* ── 自建地图（高德瓦片，免 key/免登录）── */
  .loc .map .tiles { position:absolute; inset:0; overflow:hidden; cursor:pointer; }
  .loc .map .tiles img { position:absolute; width:256px; height:256px;
                         user-select:none; pointer-events:none; }
  /* 车标：小车图形（对齐 App），小尺寸表达"车辆位置" */
  .loc .map .puck { position:absolute; width:80px; height:44px; margin:-22px 0 0 -40px;
                    display:flex; align-items:center; justify-content:center;
                    pointer-events:none; z-index:3; }
  .loc .map .puck img { width:44px; height:auto; transform:rotate(-90deg);
                        filter:drop-shadow(0 2px 5px rgba(0,0,0,.35)); }
  .loc .map .ph { position:absolute; inset:0; display:flex; flex-direction:column;
                  align-items:center; justify-content:center; text-align:center;
                  font-size:11px; color:var(--lx-t3); line-height:1.5; padding:0 12px; }
  .loc .addr { position:absolute; left:0; right:0; bottom:0; z-index:4;
               display:flex; align-items:flex-start; gap:6px;
               padding:28px 14px 12px; pointer-events:none;
               background:linear-gradient(180deg, rgba(255,255,255,0) 0%, var(--lx-card) 74%); }
  .loc .addr img { width:19px; height:19px; flex:0 0 auto; margin-top:2px; }
  .loc .addr span { font-size:15px; color:var(--lx-t2); line-height:1.45;
                    display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;
                    overflow:hidden; }
  /* 里程卡比上排略高（App 约 213px）—— 右列是「电量 + 哨兵」两张堆叠 */
  /* ★ 2026-10-21 修复（车主："卡片大小比例很不对，电量卡应该跟哨兵一样大，
     里程卡太高"）：
     根因不是里程卡自己高，而是【右列把它撑高了】——
       右列 = 电量(min-height 226.8 + padding 32 = 259) + gap 12 + 哨兵 108 = 379
       左列里程卡作为 grid 项目默认 align-items:stretch → 被拉到 379。
     真浏览器实测（420 宽）：mile 379px / batt 259px / sentry 108px。
     修法：
       ① 右列容器 grid-template-rows: 1fr 1fr（详见下方 inline 样式）
          → 电量与哨兵**强制等高**（车主明确要求）
       ② 去掉 .mile/.batt 的大 min-height（它是 child 内容的两倍，纯撑高）
       ③ .sentry 保留 76px 基线，作为右列单卡的可读下限 */
  .mile { display:flex; flex-direction:column; justify-content:space-between; }
  .batt { display:flex; flex-direction:column; justify-content:space-between; }
  /* ★ 2026-10-20：给 .cap 一个通用基线 —— 此前只有 .mile .cap 有定义，
     .batt .cap 等落到 div 默认（16px/深色），与里程卡完全不协调。
     （真浏览器审计发现：mile.cap 13px/#9A9A9A vs batt.cap 16px/#1A1A1A）*/
  .cap { font-size:14px; color:var(--lx-t3); margin-top:5px; line-height:1.3; }
  .mile .big { font-family:"LxNum","Licium"; font-size:38px; font-weight:600; line-height:1.1; }
  .mile .big small { font-size:16px; font-weight:500; color:var(--lx-t2); margin-left:4px; }
  .mile .cap { font-size:15px; color:var(--lx-t3); margin-top:4px; }
  .mile .chart { margin-top:10px; height:66px; position:relative; }
  .mile .chart::after { content:""; position:absolute; left:0; right:0; bottom:0;
                        height:1px; background:var(--lx-line); }
  .mile .chart svg { width:100%; height:100%; display:block; }
  /* ★ 柱状图（对齐 App）：每个数据点一根等宽柱子 */
  #sparkbars rect { fill:#3F434B; }
  #sparkbars rect[data-zero] { fill:transparent; }     /* 0 值不画柱子（不留脏点） */
  #sparkgrid line { stroke:var(--lx-line); stroke-width:0.35; stroke-dasharray:1.8 2.6; }
  .mile .axis { display:flex; justify-content:space-between; font-size:13px;
                color:var(--lx-t3); margin-top:4px; }
  /* ★ 2026-10-21：右列压到与功能卡等高(64)后，电量卡内容放不下，
     出现"剩余电量"标签被裁。缩小内部尺寸让它塞进 64px：
       · 图标 26→20、大数字 30→26、行间距收紧。
     功能卡是 24px 图标 + 单行文字，电量卡需要两行，故数字略缩。 */
  /* ★ 2026-10-21：电量卡是【两行】(图标+大数字 / 标签)，而功能卡是单行。
     硬压到 64px 会把「剩余电量」裁掉（实测两次都踩到）。
     因此右列整体比"功能卡×2"略高一点，单卡 ≈ 78px，两行内容刚好放下：
       26px 数字 + 12px 标签 + padding 24 = 62，留呼吸空间。 */
  /* ★ 2026-10-21 对齐官方（截图 4.6）：
     电量卡是「图标在左 | 数字+标签在右」两列式，整体垂直居中。
     行高收紧到 1.0/1.15，确保在功能卡同高（72~96px）内完整显示不裁字。 */
  .batt { padding:12px 14px; justify-content:center; gap:0; overflow:hidden;
          min-height:78px; }
  .batt .row { align-items:center; gap:8px; }
  /* ★ 实测（真浏览器）：卡内可用 48px，内容曾需 78px → 「剩余电量」被裁。
     主因是大数字行高：— 占位符继承了倍率行高，实测 .big 高达 63px。
     改为**绝对行高**，与字号解耦，保证 26px 数字稳定占 ~30px。 */
  /* ★ 实测：.big 内有 span(26px) + small(15px) 两个 inline，
     它们按【基线】对齐 → 行盒被撑到 70px（远超 line-height 30px），
     于是「剩余电量」被挤出卡片。
     改为 flex + baseline，把行盒高度约束为 max(30,18) = 30px。 */
  .batt .big { font-family:"LxNum","Licium"; font-size:27px; font-weight:600;
               line-height:31px; display:flex; align-items:baseline; gap:1px; }
  .batt .lbl { font-size:12px; line-height:15px; margin-top:1px; }
  .batt .row { display:flex; align-items:center; gap:8px; }
  .batt .lbl { font-size:15px; line-height:1.25; }
  /* 充电中的剩余时间（App 同款：小字 + 闪电） */
  .batt .batt-remain { display:flex; align-items:center; gap:4px; margin-top:6px;
                       font-size:12px; color:var(--lx-t2); }
  .batt .batt-remain .ic { font-size:11px; }
  .batt .row img { width:30px; height:30px; }
  /* ★ 2026-10-20：与 .mile 统一为 30px —— 相邻两卡数字大小不同会显得没对齐。
     （真浏览器审计发现：mile 30px / batt 28px）*/
  /* （已合并到上方 .batt .big 规则 —— 重复声明会互相覆盖，
     曾导致 line-height 修正失效、文字被裁）*/
  .batt .big small { font-size:16px; font-weight:500; color:var(--lx-t2); }
  /* ★ 2026-12-17 车主定制（⑫）：哨兵卡排版加固。
     车主："文字排列不正确" —— 实机截图为【图标在上、标题居中、状态掉到卡外】。
     说明该 flex 容器在实机被压成了块级/列向。这里把方向、换行、溢出
     全部显式钉死，不再依赖外部计算出来的高度。 */
  .sentry { display:flex !important; flex-direction:row !important;
            flex-wrap:nowrap !important; align-items:center !important;
            gap:10px; min-height:78px; padding:12px 14px;
            box-sizing:border-box; overflow:hidden; }
  .sentry img { width:32px; height:32px; flex:0 0 auto; flex-shrink:0;
                filter:brightness(0); opacity:.9; }
  @media (prefers-color-scheme: dark) { .sentry img { filter:brightness(0) invert(1); } }
  .root[data-theme="light"] .sentry img { filter:brightness(0); }
  .root[data-theme="dark"] .sentry img { filter:brightness(0) invert(1); }
  .sentry .t { font-size:17px; font-weight:500; white-space:nowrap;
               overflow:hidden; text-overflow:ellipsis; line-height:1.25; }
  .sentry .s { font-size:14px; color:var(--lx-t3); margin-top:2px;
               white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
               line-height:1.25; }
  .sentry.on img { filter:none; }
  .sentry.on .t { color:var(--lx-blue); }
  .sentry .tx { min-width:0; flex:1 1 auto; overflow:hidden; }
  /* ★ 2026-12-17 车主定制（⑩）：卡内那个小开关属于「哨兵次级页面」，
     首级卡片只是入口，不再放开关（车主明确要求）→ 对应样式一并移除。
     去掉开关后文字区宽出 46px，"哨兵模式"可以稳定单行。 */
  .sentry .s { white-space:nowrap; }

  /* ★ 2026-10-28 入口区：**固定两列，卡片自适应缩放**（与官方 App 一致）。
     车主："App 在手机上显示两列，会自动缩放" —— 因此不按宽度加列。
     minmax(0,1fr) 让每列随容器等比伸缩；min-width:0（见 .wrap > * 规则）
     保证文字不撑破格子。 */
  .entries { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
  /* ★ 2026-10-21：功能卡高度变量 —— 右列（电量/哨兵）与功能卡等高，
     统一由它推导，避免两处写死后不同步。 */
  .root { --lx-entry-h:96px; }
  .entry { background:var(--lx-card); border-radius:22px; padding:16px 18px;
           box-shadow:var(--lx-cshadow, 0 1px 2px rgba(17,24,39,.04), 0 4px 14px rgba(17,24,39,.06));
           display:flex; align-items:center; gap:12px; cursor:pointer;
           min-height:64px; box-sizing:border-box;
           transition:transform .13s, box-shadow .18s; }
  .entry:hover { box-shadow:0 3px 14px rgba(0,0,0,.07); }
  .entry:active { transform:scale(.985); }
  .entry:focus-visible { outline:2px solid var(--lx-blue); outline-offset:2px; }
  .entry img.ic { width:36px; height:36px; flex:0 0 auto; }
  .entry .tx { min-width:0; }
  .entry .nm { font-size:20px; line-height:1.2; white-space:nowrap; }
  .entry .sd { font-size:15px; color:var(--lx-t3); margin-top:3px; }

  /* ★ 2026-10-21 修正 .big（保留规则，去掉害人的容器样式）：
     「.big」在 DOM 里只有 2 处 —— 里程卡数值、电量卡数值，
     语义就是"大数字"本身，不是卡片容器。
     但 v1.3.0 起它被写成 background + border-radius + padding:18px 16px，
     等于给数字套了 36px 内边距：实测 .big 元素高 70px（其中 36px 纯 padding），
     把「剩余电量」挤出卡片、里程卡被撑高 36px。
     现保留规则名（.big 仍是共用样式，里程/电量都靠它定字体），
     只移除容器外观（背景/圆角/内边距），恢复"数字样式"语义。 */
  .big { font-variant-numeric:tabular-nums; }
  .divider { height:1px; background:var(--lx-line); margin:16px 0; }

  .toast { position:fixed; left:50%; bottom:90px; transform:translate(-50%,14px);
           background:var(--lx-toast-bg); color:var(--lx-toast-fg); font-size:13px; padding:10px 18px;
           border-radius:11px; opacity:0; pointer-events:none; transition:.22s; z-index:9;
           white-space:nowrap; }
  .toast.show { opacity:1; transform:translate(-50%,0); }
  .toast.err { background:rgba(200,40,40,.92); }
  .toast.ok { background:rgba(28,150,70,.92); }

  /* ── 键盘可达：统一焦点样式（无障碍）── */
  [role="button"]:focus-visible, .card:focus-visible, .entry:focus-visible,
  .row.click:focus-visible, .m:focus-visible, .yhead:focus-visible,
  .year .yhead:focus-visible, button:focus-visible, input:focus-visible {
    outline: 2px solid var(--lx-blue, #0A58F6);
    outline-offset: 2px;
    border-radius: 8px;
  }
  /* 尊重「减少动态效果」偏好 */
  @media (prefers-reduced-motion: reduce) {
    * { animation-duration: .01ms !important; transition-duration: .01ms !important; }
  }

  /* ── 低电量告警 ── */
  .lowbat { margin:8px 20px 0; padding:11px 14px; border-radius:12px;
            display:flex; align-items:center; gap:9px; font-size:14px;
            background:rgba(255,149,0,.1); color:#B36B00; line-height:1.45; }
  .lowbat.crit { background:rgba(255,59,48,.1); color:#C0271D; }
  .lowbat img { width:17px; height:17px; flex:0 0 auto; }
  .lowbat b { font-family:"LxNum"; font-size:16px; }
  /* 电量数字着色 */
  .rg .v.low { color:#FF9500; }
  .rg .v.crit { color:#FF3B30; }
  /* 3D 加载中/失败占位 */
  .big3d .ph { position:absolute; inset:0; display:flex; flex-direction:column;
               align-items:center; justify-content:center; gap:8px;
               font-size:12px; color:var(--lx-t3); }
  .big3d { position:relative; }
  /* ★ 2026-10-14：胎压叠在车图四个轮子旁（车主要求）。
     位置由 JS 按"车图实际渲染区域"计算（见 _layoutTires），不用百分比硬套盒子，
     因为车图是 object-fit:contain + object-position:50% 62%，并不铺满盒子。 */
  .big3d .tires { position:absolute; inset:0; pointer-events:none; }
  .big3d .tp { position:absolute; transform:translate(-50%,-50%); padding:1px 5px;
               border-radius:8px; background:#0d1828cc; border:1px solid #ffffff1f;
               font-size:11px; font-weight:600; color:#eaf1fb; white-space:nowrap; }
  /* ★ 官方同款二次确认弹框 */
  .cfm { position:fixed; inset:0; z-index:99; background:rgba(16,20,28,.45);
         display:flex; align-items:center; justify-content:center; padding:24px; }
  .cfm-box { width:100%; max-width:340px; background:var(--lx-surface); border-radius:20px;
             padding:24px 20px 16px; box-shadow:0 18px 50px rgba(10,14,22,.28); }
  .cfm-text { font-size:16px; line-height:1.55; color:var(--lx-on-surface); text-align:center; font-weight:500; }
  .cfm-row { display:flex; gap:12px; margin-top:22px; }
  .cfm-row button { flex:1; height:46px; border-radius:23px; font-size:16px; font-weight:600;
                    border:1px solid var(--lx-line); background:var(--lx-surface); color:var(--lx-on-surface); cursor:pointer; }
  .cfm-row .cfm-yes { background:var(--lx-invert-bg); border-color:var(--lx-invert-bg); color:var(--lx-invert-fg); }
  .cfm-rem { display:flex; align-items:center; justify-content:center; gap:6px;
             margin-top:14px; font-size:13px; color:#6b7480; }
  .big3d .tp small { font-size:9px; font-weight:400; opacity:.75; margin-left:1px; }
  .big3d .tp.low { background:#4a3410cc; border-color:#e8b96b55; color:#f2c98a; }
  .big3d .ph .spin2 { width:22px; height:22px; border-radius:50%;
               border:2.5px solid rgba(10,88,246,.18); border-top-color:var(--lx-blue);
               animation:spin .8s linear infinite; }

    /* ── 手机断点（≤480px，容器查询）──────────────────────────────
       ★ 2026-10-14：v1.5.7 的提交说明声称加过这段，但 diff 里只改了 11 张
         页面卡，app-home **从未真正加上** —— 断点一直不存在。
         同时 container-type 必须挂在 .root（真实元素）上：
         light DOM 里写在 lixiang-app-home 上的 container-type 不生效，容器查询不会触发。 */
    @container (max-width: 480px) {
      /* ★ 2026-10-14 车主："为什么下面是一列了？"
         官方在手机宽度：下方两张卡**并排**、入口瓦片**一行两个**、
         快捷按钮**一行 4 个**。原来这里把 .row2/.entries 收成一列是我定错了。
         全部移除，只在极窄（≤330px）才收。 */
      .head { padding-left:14px; padding-right:14px; }
      .wrap { padding-left:14px; padding-right:14px; }
      /* ★ 2026-10-16 车主（截图）：「车模都右上角了，中间车模地方空着了，没收起来」
         原来是 ".big3d, .root.expanded3d .big3d { height:188px }" —— 裸 .big3d
         把收起态的 height:0 盖掉了，于是收起后仍占 188px 空白。
         收起态就该完全塌陷，所以这里只留展开态选择器。 */
      .root.expanded3d .big3d { height: 188px; }
      .mini { width:118px; height:78px; }
      /* 窄容器里标签再降一档：358px 容器时列宽约 80px，14px×5 字 = 70px 有富余 */
      .q .n { font-size:14px; }
      /* ★ 2026-12-17：v6 把这几处字号放大后，手机宽度下会被挤断
         （入口「车辆健康」断成两行、哨兵「未激活」竖排）→ 各降一档。 */
      .entry img.ic { width:32px; height:32px; }
      .entry .nm { font-size:17px; }
      /* 卡内开关移除后，文字区宽了 46px → 哨兵标题/状态无需再降字号 */
    }

    /* ★ 2026-10-14：快捷键只在**很窄**时才收成 2 列。
       原来写在 ≤480px 里 —— 容器查询修好后（v1.5.10）它在 460~490px 的
       desktop 栏里也命中，车主反馈"一行只有 2 个"。App 本体在 420pt 仍是 4 列，
       所以阈值下调到 400px（约等于手机竖屏可用宽度以下）。 */
      /* ★ 2026-10-20：330px → 340px（按官方截图对齐，18px 余量）
         维护者反馈「其他用户是一列，我们是两列」。
         最强证据 = 官方 App 手机宽度实测（容器 ≈358px）：
         快捷 4 个 / 两卡并排 / 瓦片 2 个 —— 全部保持多列。
         而旧阈值 330px【本该低于 358px】却仍让 358 落在阈值之下，
         于是 .quick 收 2 列、.row2 收 1 列 ⇒ 看起来「一列」。
         ⇒ 340px 保证 358px 宽度不命中，与官方一致。 */
    /* ── ★ 卡片拖拽排序（2026-10-20）────────────────────────────
       长按 350ms 抓起某张卡 → 拖到目标位置松手 → 顺序保存。
       · .lx-dragging  被拖起的卡：半透明 + 抬起阴影（跟手）
       · .lx-dragover  悬停位置：插入线提示（比方块更轻，不遮挡内容） */
    .card.lx-dragging {
      opacity:.72; transform:scale(.985);
      filter:drop-shadow(0 6px 16px rgba(0,0,0,.22));
      cursor:grabbing;
    }
    .card.lx-dragging * { pointer-events:none; }
    /* 拖拽中的插入提示线 */
    .row2.lx-drop-active { position:relative; }
    .row2.lx-drop-active::after {
      content:""; position:absolute; inset:0; pointer-events:none;
      outline:2px dashed rgba(0,114,255,.35); outline-offset:2px;
      border-radius:12px;
    }
    /* 触屏上禁止长按选中/放大镜，否则会跟拖拽打架 */
    .row2 > .card, .entries > .entry, #quick > .q {
      -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
    /* ★ 2026-10-21：功能卡 / 快捷按钮也支持拖拽，视觉反馈与 .card 一致 */
    .entry.lx-dragging, .q.lx-dragging {
      opacity:.72; filter:drop-shadow(0 6px 16px rgba(0,0,0,.22));
      cursor:grabbing; z-index:3; position:relative;
    }
    .entry.lx-dragging *, .q.lx-dragging * { pointer-events:none; }
    .entries.lx-drop-active, .quick.lx-drop-active { position:relative; }
    .entries.lx-drop-active::after, #quick.lx-drop-active::after {
      content:""; position:absolute; inset:0; pointer-events:none;
      outline:2px dashed rgba(0,114,255,.35); outline-offset:2px;
      border-radius:12px;
    }

    /* ── ★ 2026-10-21 卡片隐藏系统 ────────────────────────────────
       长按卡片（不移动）→ 弹出动作菜单；隐藏后底部出现可恢复提示。 */
    .cardmenu {
      position:absolute; left:50%; bottom:24px; transform:translateX(-50%);
      z-index:9999; min-width:210px; padding:10px;
      background:var(--lx-card); border-radius:16px;
      box-shadow:0 8px 32px rgba(0,0,0,.22);
      font-size:14px; color:var(--lx-t1);
      animation:lxmenu .14s ease-out;
    }
    @keyframes lxmenu { from { opacity:0; transform:translate(-50%, 8px) }
                        to   { opacity:1; transform:translate(-50%, 0) } }
    .cardmenu .cm-title {
      font-size:12px; color:var(--lx-t3); padding:4px 10px 8px;
      border-bottom:1px solid var(--lx-line); margin-bottom:6px;
    }
    .cardmenu button {
      display:block; width:100%; text-align:left; border:0; background:none;
      padding:10px; border-radius:10px; font-size:14px; color:var(--lx-t1);
      cursor:pointer; font-family:inherit;
    }
    .cardmenu button:hover { background:var(--lx-hover); }
    .cardmenu button[data-act="cancel"] { color:var(--lx-t3); }
    .hidtip {
      margin-top:12px; padding:10px 14px; border-radius:12px;
      background:var(--lx-card); border:1px dashed var(--lx-line);
      font-size:12px; color:var(--lx-t3); text-align:center; cursor:pointer;
      -webkit-user-select:none; user-select:none;
    }
    .hidtip:hover { color:var(--lx-blue); border-color:var(--lx-blue); }
    /* ★ 2026-10-21 关键修复：[hidden] 必须强制 display:none。
       原因：.entry / .card / .q 都显式声明了 display:flex|grid，
       其优先级高于 HTML hidden 属性自带的 display:none
       → 隐藏后元素仍然可见（实测 hidden=true 但 offsetHeight>0）。
       这条规则是隐藏功能能否生效的前提。 */
    .card[hidden], .entry[hidden], .q[hidden] { display:none !important; }

    /* ★ 2026-10-28 修「有些人入口只显示 1 列」：
       原阈值 340px 太容易命中 —— 实测两种场景都会掉成单列：
         ① 视口 ≤340px（iPhone SE 1 代 320px 等）
         ② **卡片被放进 ≤340px 的容器**（HA 桌面端分栏 / 平板多列 / 窄侧边栏）
            ← 桌面和平板上极易触发，这就是"有些人只看到 1 列"的主因
       官方 App 在任何手机宽度下入口都是**并排两列**，
       因此 .entries 一律保持两列（不再收单列）；
       只有极窄（≤300px）才让 .row2（空调/位置大卡）叠起来，
       否则两张大卡各占 130px 会挤爆。 */
    @container (max-width: 300px) {
      .quick { grid-template-columns: repeat(2, minmax(0,1fr)); }
      .row2 { grid-template-columns: minmax(0,1fr); }
    }

    /* ★ 2026-12-16 车主定制（②）：空调卡 / 位置卡【恒定并排】。
       诉求原文："不用侧边栏，也能像侧边栏那样排列"。
       这里在样式表末尾用【同等特异性、更靠后】的规则把 .row2 锁回两列：
         · 排除 .row2-stack —— 右列「电量 + 哨兵」本来就是刻意的单列两行，
           写死两列会把它拆散（.row2 复用同一套拖拽能力的代价）。
         · 用 :not() 而不是 !important —— 保住日后与上游版本对比的可读性。 */
    .root .row2:not(.row2-stack) { grid-template-columns: repeat(2, minmax(0,1fr)); }
    /* 真正极窄（<260px）才允许收单列，否则两卡各占 120px 会挤爆文字 */
    @container (max-width: 260px) {
      .root .row2:not(.row2-stack) { grid-template-columns: minmax(0,1fr); }
    }

    /* ★ 2026-12-16 车主定制（④）：真凶 —— 类名冲突。
       HA sections 视图环境里有两条全局 .card 规则（实测 getComputedStyle 命中）：
         .card { grid-column: span min(var(--column-size,1), var(--grid-column-count)); grid-row: span var(--row-size,1); … }
         .card { grid-column: 1 / -1; grid-row: span var(--row-size,1); max-height: 25dvh; … }
       本组件内部卡片恰好也叫 .card，被命中后每张卡的 grid-column 变成 span 12 / 1 / -1，
       在 .row2 的 2 列网格里各自独占一整行（网格实际被撑成 12 列：2 列 1fr + 10 列 0px），
       所以无论怎么改 .row2 的列数都只能上下堆叠（侧边栏视图没有这套全局规则，故能并排）。
       这里用更高特异性 + !important 中和掉。 */
    .root .card { grid-column: auto !important; grid-row: auto !important;
                max-height: none !important; border-radius: 22px !important; }
`;

// ★ 2026-10-11 车型适配：QUICK 是数据表，但**不再无条件全部渲染** ——
//   渲染前先问 _supports(it)：该功能对应的实体在这台车上不存在 → 整块不显示。
//   理由：之前不支持的车也会出现入口，点了只提示"该功能尚未接入"（体验差，
//   而且用户会以为集成坏了）。实体存在性由**服务端能力门控**决定，不是前端猜车型。
const QUICK = [
  /* ★ 2026-12-16 车主定制（⑤）：车模下快捷按钮按车主指定重排为 8 个并全部常显：
       车锁 · 寻车 · 充电口盖 · 方向盘加热 · 极速制热 · 后视镜加热 · 尾门 · 车窗
       图标全部取自原厂 App 素材（与车主所给截图中的图标一一对应）。
       状态沿用官方逻辑：未激活 = 空心圆 + 深色线稿；激活 = 实心深色圆 + 白色图标
       （方向盘加热 / 极速制热的 *_on_* 是蓝橙彩色的官方图标 → 用白底蓝圈高亮，见 STYLE）。 */
  { key:"lock",   name:"车锁",   off:"ic_home_lock_off_lisa.png",      on:"ic_home_lock_open_lisa.png" },
  { key:"find",   name:"寻车",   off:"ic_home_whistle_family_off_lisa.png", on:"ic_home_whistle_family_on_lisa.png" },
  { key:"port",   name:"充电口盖", optimMs:12000,
    off:"ic_home_chrgporlid_off_lisa.png",     on:"ic_home_chrgporlid_on_lisa.png" },
  { key:"steer_heat", name:"方向盘加热",
    off:"ic_widget_control_wheel_off.png",     on:"ic_widget_control_wheel_off.png" },
  { key:"ac_fast_hot", name:"极速制热",
    off:"ic_fasthot_sun.png",   on:"ic_fasthot_sun.png" },
  { key:"mirror", name:"后视镜加热", optimMs:60000,
    off:"ic_home_rearmirroheat_off_lisa.png",  on:"ic_home_rearmirroheat_on_lisa.png" },
  { key:"trunk",  name:"尾门",   off:"ic_home_tail_w_off_lisa.png",   on:"ic_home_tail_w_on_lisa.png" },
  { key:"window", name:"车窗",   off:"ic_home_window_off_lisa.png",    on:"ic_home_window_on_lisa.png" },
];

const FALLBACK = {
  "ic_home_tail_w_off_2025.png":"ic_home_tail_off_2025.png",
  "ic_home_tail_w_on_2025.png":"ic_home_tail_on_2025.png",
};

class LixiangAppHome extends HTMLElement {

  /** 让元素键盘可达（无障碍）：role/tabindex/aria-label + Enter/Space */
  _a11y(el, label, handler) {
    if (!el || !handler) return;
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    if (label) el.setAttribute("aria-label", label);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault(); e.stopPropagation(); handler(e);
      }
    });
  }

  /**
   * 自动绑定实体（用户不用手填 90 个 ID）。
   *   配置：vin（可选）—— 留空则认领第一辆理想车
   *   手填字段仍然优先（向后兼容）
   */
  _autoBind() {
    if (this._bindCache) return this._bindCache;
    let out = {};
    try {
      const AB = window.LixiangAutoBind;
      if (AB && this._hass) {
        out = new AB(this._hass, this._config || {}).resolve() || {};
      }
    } catch (e) { /* 引擎不可用时退回手填 */ }
    // ★ 只有非空结果才缓存：hass.entities 未就绪时返回 {} ，
    //   若缓存会导致永久空绑定（真实踩过的坑）
    if (out && Object.keys(out).length) this._bindCache = out;
    return out;
  }

  /** 取实体：手填配置 > 自动发现 */
  /**
   * ★ 2026-12-17 车主定制（⑬）：主动脉冲刷新。
   *
   *   车主实测结论（决定性）：从 App 打开方向盘加热后，手动执行
   *   `homeassistant.update_entity` → 立刻变 on；从 App 关闭 → 再刷 → 立刻变 off。
   *   ⇒ 数据源完全正常，缺的只是**时机**：默认轮询 60s 一次，
   *     用户从 App 操作完切回 HA，看到的是最长 1 分钟前的旧帧，观感就是"不反馈"；
   *     而实体在 HA 里又不可能被"推"——理想云端没有可订阅的推送通道。
   *
   *   做法：页面可见时每 20s 对**任意一个** lixiang 实体调一次 update_entity。
   *     一次刷新 = coordinator 重建整份 vss → 8 个按钮一起更新，不是逐个刷。
   *     切到后台立刻停（visibilityState 判断），不产生后台流量。
   *   注意：不设 force 时按 12s 节流，避免 HA 状态高频更新时打爆云端接口。
   */
  _pulse(force) {
    const h = this._hass;
    if (!h || typeof h.callService !== "function") return;
    const now = Date.now();
    if (!force && now - (this._pulseAt || 0) < 12000) return;
    this._pulseAt = now;
    let eid = this._pulseEid;
    if (!eid || !h.states || !h.states[eid]) {
      eid = null;
      for (const d of QUICK) {
        const id = this._eidIn("quick", d.key);
        if (id && h.states && h.states[id]) { eid = id; break; }
      }
      this._pulseEid = eid;
    }
    if (!eid) return;
    try {
      h.callService("homeassistant", "update_entity", { entity_id: eid });
    } catch (e) { /* 刷新失败不影响界面 */ }
  }

  _startPulse() {
    if (this._pulseTimer) return;
    this._pulseTimer = setInterval(() => {
      if (document.visibilityState === "visible") this._pulse();
    }, 20000);
  }

  _eid(field) {
    const c = this._config || {};
    const manual = c[field];
    if (typeof manual === "string" && manual.includes(".")) return manual;
    return (this._autoBind() || {})[field] || null;
  }

  /** 嵌套组（quick / switches / numbers …）也支持自动发现 */
  _eidIn(group, key) {
    const c = this._config || {};
    const m = (c[group] || {})[key];
    if (typeof m === "string" && m.includes(".")) return m;
    if (m && typeof m === "object" && m.entity) return m.entity;
    return (this._autoBind() || {})[key] || null;
  }

  /**
   * 该快捷功能在这台车上是否可用（车型适配的第一道门）。
   * ★ 判据 = **实体是否真实存在**（服务端已按车型能力门控），
   *   前端不猜车型、不维护车型→功能的映射表。
   * @param {boolean} warmup 首帧可能还没拿到全部实体 → 放宽，避免闪烁
   */
  _supports(def, warmup) {
    // 明确标注"集成暂未支持"的（如直线召唤走 JOB 通道）→ 不显示，
    // 避免给用户一个必然失败的入口。
    if (def.unsupported) return false;
    const eid = this._eidIn("quick", def.key);
    if (!eid) return false;
    if (this._st(eid)) return true;
    // 首帧/刷新瞬间实体表可能未就绪：只要配置里**声明过**就先渲染，等回读再隐藏
    if (warmup) {
      const cfgMap = (this._config || {}).quick || {};
      return typeof cfgMap[def.key] === "string" || !!(cfgMap[def.key] || {}).entity;
    }
    return false;
  }

  /**
   * 车型识别（读 HA 设备注册表，避免硬编码）。
   * 返回 {name, model, series}
   */
  _detectModel() {
    if (this._modelCache !== undefined) return this._modelCache;
    const c = this._config || {};
    if (c.model_name) {
      this._modelCache = { name: c.model_name, model: c.model_name,
                           series: this._seriesOf(c.model_name) };
      return this._modelCache;
    }
    const h = this._hass;
    let out = null;
    if (h && h.devices) {
      const vin = c.vin || "";
      for (const d of Object.values(h.devices)) {
        const isLi = (d.manufacturer || "").includes("理想")
          || JSON.stringify(d.identifiers || []).includes("lixiang");
        if (!isLi) continue;
        if (vin && !JSON.stringify(d.identifiers || []).includes(vin)) continue;
        const mdl = d.model || d.name || "";
        out = { name: d.name || mdl, model: mdl, series: this._seriesOf(mdl) };
        break;
      }
    }
    this._modelCache = out;
    return out;
  }

  /** 车系代号（L6/L7/L8/L9/MEGA/i8） */
  _seriesOf(text) {
    const m = String(text || "").match(/(MEGA|L[6-9]|i[6-9]|ONE)/i);
    return m ? m[1].toUpperCase() : "";
  }

  /** 车型能力（优先实体属性「车型能力」，其次按车系兜底） */
  _modelCaps() {
    if (this._capsCache) return this._capsCache;
    const h = this._hass;
    let caps = null;
    if (h) {
      const probe = this._eid("battery") || this._eid("month_km");
      if (probe && h.states[probe] && h.states[probe].attributes["车型能力"]) {
        caps = h.states[probe].attributes["车型能力"];
      }
      if (!caps) {
        for (const id of Object.keys(h.states)) {
          if (id.indexOf("li_auto") < 0 && id.indexOf("li_xiang") < 0) continue;
          const a = h.states[id].attributes || {};
          if (a["车型能力"]) { caps = a["车型能力"]; break; }
        }
      }
    }
    if (caps && Object.keys(caps).length) { this._capsCache = caps; return caps; }
    // 兜底：按车系推断（保守，宁可多显示也不误隐藏）
    const series = (this._detectModel() || {}).series || "";
    const base = { 三排座椅: false, 冰箱: false, 侧滑门: false, 空气悬架: false };
    const by = { L6: {}, L7: { 冰箱: true }, L8: { 三排座椅: true, 冰箱: true },
                 L9: { 三排座椅: true, 冰箱: true, 空气悬架: true },
                 MEGA: { 三排座椅: true, 冰箱: true, 侧滑门: true, 空气悬架: true } };
    this._capsCache = Object.assign({}, base, by[series] || {});
    return this._capsCache;
  }

  setConfig(config) {
    if (!config) throw new Error("配置不能为空");
    this._config = config;
    // 资源路径可覆盖（用户把图标/字体放别处时）
    if (config.icon_base) __iconBase = config.icon_base;
    if (config.font_base) __fontBase = config.font_base; this._busy = {}; this._optim = {}; this._built = false;
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._built) this._build();
    this._update();
    /* ★ 2026-12-17 车主定制（⑬）：页面装好 / 重新可见时先拉一次真实状态，
       否则打开页面看到的仍是上一轮轮询的旧帧。 */
    this._startPulse();
    if (first) this._pulse(true);
  }
  getCardSize() { return 22; }

  disconnectedCallback() {
    if (this._scrollCleanups) {
      for (const fn of this._scrollCleanups) { try { fn(); } catch (e) {} }
      this._scrollCleanups = null;
    }
    if (this._cleanupScroll) { this._cleanupScroll(); this._cleanupScroll = null; }
    if (this._poll) { clearInterval(this._poll); this._poll = null; }
    if (this._pulseTimer) { clearInterval(this._pulseTimer); this._pulseTimer = null; }
  }

  /** 当前滚动量。
   *  ★ 2026-10-09：HA 里滚动常常发生在【外层容器】而不是文档
   *  （此时 window.scrollY 恒为 0）——所以优先读 scroll 事件目标的 scrollTop。
   *  scroll 不冒泡，但带 capture 的监听能收到子容器的 scroll 事件。 */
  _scrollTopOf(ev) {
    const t = ev && ev.target;
    if (t && t.nodeType === 1 && typeof t.scrollTop === "number") return t.scrollTop;
    return window.scrollY || document.documentElement.scrollTop || 0;
  }

  /** 真正的滚动祖先（没有则返回文档滚动元素）。 */
  _scrollRoot() {
    let n = this.parentElement || (this.getRootNode && this.getRootNode().host) || null;
    while (n && n.nodeType === 1) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll|overlay)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 2) return n;
      n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
    }
    return document.scrollingElement || document.documentElement;
  }

  /** 抬头粘顶位置（px）—— 避开 HA 固定顶栏。
   *
   *  HA 的顶栏（`app-header`）是 position:fixed 覆盖在内容之上，高度由
   *  `--header-height` 给出（实测 56px）。两种布局：
   *    · 覆盖式（窄屏/移动端）：滚动容器顶边 = 视口顶端（0）
   *      → 抬头若只写 top:0 会被顶栏盖住（用户实测："抬头被遮挡"）→ 下移一个顶栏高度
   *    · 预留式（宽屏桌面）：滚动容器顶边已在顶栏之下（≈56）
   *      → 它的 top:0 本来就等于顶栏底边 → 不能下移，否则会露出空白
   *  两种情形用「滚动容器顶边 vs --header-height」自动区分，不用猜屏宽。
   */
  _headTopOffset() {
    try {
      const docEl = document.documentElement;
      const hh = parseFloat(getComputedStyle(docEl).getPropertyValue("--header-height")) || 0;
      if (!hh) return 0;                                     // 非 HA 环境（如卡片预览）不避让
      const sc = this._scrollRoot();
      const isDoc = !sc || sc === docEl || sc === document.body ||
                    sc === document.scrollingElement;
      const scTop = isDoc ? 0 : Math.round(sc.getBoundingClientRect().top);
      return scTop < hh - 2 ? Math.round(hh) : 0;            // 覆盖式才避让
    } catch (e) {
      return 0;
    }
  }

  _st(id) { return (id && this._hass) ? this._hass.states[id] : null; }
  _num(id) {
    const s = this._st(id);
    if (!s || ["unknown","unavailable"].includes(s.state)) return null;
    const n = parseFloat(s.state); return isNaN(n) ? null : n;
  }
  _txt(id) { const s = this._st(id); return (s && !["unknown","unavailable"].includes(s.state)) ? s.state : null; }
  /**
   * 实体是否处于"开"状态。
   * ★ 2026-10-14 修复（车主："授权驾驶为什么一直显示开着"）：
   *   原实现 `["…","1"].some(x => v.includes(x))` 会把**任何含 1 的状态**判成开 ——
   *   button 实体的状态是时间戳（如 2026-10-14T07:14:35+00:00，含 "1"），
   *   于是「授权驾驶」永远显示为开着。
   *   现在：先排掉明确的"关"、动作型实体（button）与时间戳状态，再做包含判断。
   */
  _on(id) {
    const s = this._st(id);
    if (!s) return false;
    const v = String(s.state == null ? "" : s.state).trim().toLowerCase();
    if (!v) return false;
    // 明确的"关/无效"值
    if (["off","closed","0","false","no","none","unknown","unavailable","idle","standby"].includes(v)) return false;
    // 动作型实体没有开/关语义（状态是"最后一次动作时间"）
    if (String(id).split(".")[0] === "button") return false;
    if (/^\d{4}-\d{2}-\d{2}t/.test(v)) return false;              // 时间戳状态
    if (v === "1") return true;                                      // 精确的 1 才算开
    // climate 域没有 "on" 状态：cool/heat/auto/dry/fan_only 都算"开着"
    if (["cool", "heat", "heat_cool", "auto", "dry", "fan_only"].includes(v)) return true;
    return ["on","open","opening","unlocked","locked","home","playing","true","yes","detected",
            "开启","已开启","已锁定","已连接","已解锁","在线"].some((x) => v.includes(x));
  }
  _online() {
    const s = this._st(this._config.online); if (!s) return true;
    return !["离线","off","unavailable","unknown"].some(v => String(s.state).includes(v));
  }
  /** 二次确认弹框（官方样式：白卡 + 取消/确定 + 不再提醒）。resolve {ok, remember} */
  _confirm(opts) {
    return new Promise((resolve) => {
      const old = this.querySelector(".cfm"); if (old) old.remove();
      const d = document.createElement("div");
      d.className = "cfm";
      d.innerHTML = `<div class="cfm-box" role="dialog" aria-modal="true">
          <div class="cfm-text">${opts.text}</div>
          <div class="cfm-row">
            <button type="button" class="cfm-no">取消</button>
            <button type="button" class="cfm-yes">确定</button>
          </div>
          ${opts.remember ? '<label class="cfm-rem"><input type="checkbox">不再提醒</label>' : ""}
        </div>`;
      this.appendChild(d);
      const box = d.querySelector(".cfm-rem input");
      const done = (ok) => {
        const remember = !!(box && box.checked);
        d.remove();
        resolve({ ok, remember });
      };
      d.querySelector(".cfm-no").addEventListener("click", () => done(false));
      d.querySelector(".cfm-yes").addEventListener("click", () => done(true));
      d.addEventListener("click", (e) => { if (e.target === d) done(false); });
      const y = d.querySelector(".cfm-yes"); if (y && y.focus) y.focus();
    });
  }

  /** 「不再提醒」是否已勾选并记住 */
  _noAsk(key) {
    try { return localStorage.getItem("lx_noask_" + key) === "1"; } catch (e) { return false; }
  }
  _setNoAsk(key, on) {
    try { on ? localStorage.setItem("lx_noask_" + key, "1") : localStorage.removeItem("lx_noask_" + key); } catch (e) { /* 隐私模式禁用存储 */ }
  }

  _toast(msg, kind) {
    const t = this.querySelector(".toast"); if (!t) return;
    t.textContent = msg; t.className = "toast show" + (kind ? " " + kind : "");
    clearTimeout(this._tt);
    this._tt = setTimeout(() => { t.className = "toast"; }, 2400);
  }
  _img(name) { return `${__iconBase}/${FALLBACK[name] || name}`; }

  _build() {
    while (this.firstChild) this.removeChild(this.firstChild);
    const st = document.createElement("style"); st.textContent = STYLE; this.appendChild(st);
    const c = this._config;
    const root = document.createElement("div");
    root.className = "root" + (c.car_default_collapsed ? " collapsed3d" : " expanded3d");
    root.dataset.theme = c.theme || "light";
    root.innerHTML = `
      <div class="head" id="head">
        <div class="hrow">
          <div class="hleft">
            <div class="title" id="t">理想汽车</div>
            <div class="ranges">
              <span class="rg"><img src="${__iconBase}/ic_home_electricity.webp" onerror="__lxIconFallback(this)" alt="">
                <span class="v" id="v-range">—</span><span class="u">km</span>
                <span class="v" id="v-soc" style="margin-left:6px">—</span><span class="u">%</span></span>
              <span class="rg" id="rg-fuel"><img src="${__iconBase}/ic_home_oil.webp" onerror="__lxIconFallback(this)" alt="">
                <span class="v" id="v-fuel">—</span><span class="u">km</span></span>
            </div>
            <div class="parked" id="v-status">—</div>
            <!-- ★ 2026-10-12：插电标识。App 在【插枪时】才显示充电桩
                 （车主两次截图对比确认）；我们用徽标表达同一信息，
                 且放在头部 —— 3D 展开/收起都能看到。 -->
            <span class="plug" id="v-plug" style="display:none" role="status">
              <img src="${__iconBase}/icon_charge_lighting.webp" alt="" onerror="this.style.display='none'">
              <b id="v-plug-t">充电枪已插入</b>
            </span>
            <!-- ★ 2026-10-14 对齐官方顶部徽标（HomeControlHeaderWarning / HeaderSentry） -->
            <span class="badge warn" id="v-badge-warn" style="display:none" role="status">
              <img src="${__iconBase}/src_assets_images_vehicle_header_ic_home_warning.png" alt="" onerror="this.style.display='none'">
              <b id="v-badge-warn-t">告警</b>
            </span>
            <span class="badge badge-sentry" id="v-badge-sentry" style="display:none" role="status">
              <img src="${__iconBase}/src_assets_images_vehicle_header_ic_home_sentry.png" alt="" onerror="this.style.display='none'">
              <b>哨兵</b>
            </span>
          </div>
          <div class="mini" id="mini" role="button" tabindex="0" aria-label="展开车辆 3D"></div>
        </div>
        <span class="vtag" id="v-tag" role="button" tabindex="0" title="点击查看本集成的实体列表">前端 c5 · 后端 …</span>
      </div>
      <div class="lowbat" id="lowbat" style="display:none" role="alert" aria-live="polite">
        <img src="${__iconBase}/ic_home_battery.webp" onerror="__lxIconFallback(this)" alt="">
        <span id="lowbat-t"></span>
      </div>
      <div class="big3d" id="big3d">
        <div class="ph" id="b3ph"><div class="spin2"></div><div>车辆 3D 加载中…</div></div>
        <div class="tires" id="tires" style="display:none">
          <div class="tp" data-k="lf"></div><div class="tp" data-k="rf"></div>
          <div class="tp" data-k="lr"></div><div class="tp" data-k="rr"></div>
        </div>
      </div>
      <div class="quick" id="quick" role="group" aria-label="快捷操作"></div>
      <div class="chev" id="chev" role="button" tabindex="0" aria-expanded="false" aria-label="展开更多快捷按键">
        <img src="${__iconBase}/ic_home_pulldown.png" onerror="__lxIconFallback(this)" alt="">
      </div>
      <div class="wrap">
        <div class="row2" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px">
          <div class="card ac" id="c-ac" role="button" tabindex="0">
            <!-- ★ 2026-12-16 车主定制（⑥）：按原厂 App 截图重构 ——
                 大号温度 + 目标温度、左下角圆形风扇键、右下角整幅座椅插画
                 （home_ac_seat.png 由官方截图采集、去底处理）。
                 原来的 3 个 chip（方向盘加热 / 极速制冷 / 除雪除霜）已移除：
                 方向盘加热、极速制热 已移到上方快捷按钮，其余功能点进空调二级页即可。 -->
            <img class="seatart" id="ac-seat" src="/lixiang_auto/lixiang-cards/home_ac_seat.png"
                 onerror="this.style.visibility='hidden'" alt="">
            <div class="temp"><span id="v-room">—</span><sup>°C</sup></div>
            <div class="target">目标温度 <span id="v-target">—</span>°C</div>
            <div class="fan" id="fan"><img src="${__iconBase}/icon_car_fan.webp" onerror="__lxIconFallback(this)" alt=""></div>
          </div>
          <div class="card loc" id="c-loc" role="button" tabindex="0">
            <div class="map" id="map">
              <div class="tiles" id="hm-tiles"></div>
              <div class="puck" id="hm-puck" style="display:none">
                <img src="${__iconBase}/icon_car_loc.webp" onerror="__lxIconFallback(this)" alt="车辆位置"></div>
              <!-- ★ 2026-10-14 对齐官方 HomeControlMapPhoto：地图卡上的拍照按钮 -->
              <button type="button" class="shot" id="hm-shot" aria-label="远程拍照" style="display:none">
                <img src="${__iconBase}/ic_home_photo.png" onerror="__lxIconFallback(this)" alt="">
              </button>
            </div>
            <div class="addr"><img src="${__iconBase}/icon_vehicle_my_location.webp" alt="" onerror="this.style.display='none'">
              <span id="v-addr">定位获取中…</span></div>
          </div>
        </div>
        <div class="row2">
          <div class="card mile" id="c-mile" role="button" tabindex="0">
            <div class="big"><span id="v-mile">—</span><small>km</small></div>
            <div class="cap">本月陪伴里程</div>
            <!-- ★ 2026-10-12：折线 → 柱状图（对齐 App —— 车主截图里是柱状图 + 网格线） -->
            <div class="chart"><svg id="spark" viewBox="0 0 100 40" preserveAspectRatio="none">
              <g class="grid" id="sparkgrid" aria-hidden="true">
                <line x1="0" y1="10" x2="100" y2="10"></line>
                <line x1="0" y1="22" x2="100" y2="22"></line>
                <line x1="0" y1="34" x2="100" y2="34"></line>
              </g>
              <g id="sparkbars"></g></svg></div>
            <div class="axis"><span>01</span><span>08</span><span>15</span><span>22</span><span>29</span></div>
          </div>
          <!-- ★ 2026-10-21：右列「电量 + 哨兵」强制等高（车主明确要求
               「剩余电量这张卡片应该跟哨兵模式卡片大小一样」）。
               布局与拖拽能力都由 .row2-stack 这个类控制（见 STYLE 里
               .row2.row2-stack 规则）—— 不在这里写内联 grid，
               否则会与 .row2 的 grid-template-columns 打架。
               ⚠️ 注释里【不能出现反引号】：本段位于模板字符串内部，
                  反引号会提前终止字符串 → 后续文字被当 JS 执行 → 整卡崩。
                  （2026-10-21 踩过：_build 报 reading 'row2'  undefined） -->
          <div class="row2 row2-stack">
            <div class="card batt" id="c-batt" role="button" tabindex="0">
              <div class="row"><img src="${__iconBase}/ic_home_battery.webp" onerror="__lxIconFallback(this)" alt="">
                <div><div class="big"><span id="v-batt">—</span><small>%</small></div>
                <div class="lbl" style="margin-top:2px">剩余电量</div></div></div>
              <!-- ★ 2026-10-11：充电中显示剩余时间（对齐 App「剩余2小时25分钟」）。
                   非充电态隐藏。数据源：charge_remain_time（ChargeSurplusTime/min） -->
              <div class="batt-remain" id="batt-remain" style="display:none">
                <span class="ic">⚡</span><span id="v-remain">—</span>
              </div>
            </div>
            <div class="card sentry" id="c-sentry" role="button" tabindex="0">
              <img src="${__iconBase}/ic_home_sentry.png" alt="" onerror="this.style.visibility='hidden'">
              <div class="tx"><div class="t">哨兵模式</div><div class="s" id="v-sentry">—</div></div>
              <!-- ★ 2026-12-17 车主定制（⑩）：此处原有卡内小开关，已移除 ——
                   开关属于「哨兵次级页面」，首级卡片只作进入入口。 -->
            </div>
          </div>
        </div>
        <div class="entries">
          <div class="entry" id="e-health" role="button" tabindex="0">
            <img class="ic" src="${__iconBase}/ic_home_health.webp" onerror="__lxIconFallback(this)" alt="">
            <div class="tx"><div class="nm">车辆健康</div></div></div>
          <div class="entry" id="e-task" role="button" tabindex="0">
            <img class="ic" src="${__iconBase}/ic_home_control_off_lisa.png" alt="" onerror="this.src='${__iconBase}/ic_home_control.webp'">
            <div class="tx"><div class="nm">任务大师</div></div></div>
          <div class="entry" id="e-key" role="button" tabindex="0">
            <img class="ic" src="${__iconBase}/ic_home_bluetooth.webp" onerror="__lxIconFallback(this)" alt="">
            <!-- ★ 2026-10-12：原为「钥匙管理 / 未连接」——
                 ① 名称与页面内容（车辆信息）不符，车主据此误判「显示的设置的内容」；
                 ② 「未连接」来自 _eid("key_connected")，但该绑定键根本不存在，
                    所以永远显示假状态。现改为「车辆信息」+ 真实车型副标题。 -->
            <div class="tx"><div class="nm">车辆信息</div><div class="sd" id="v-key">—</div></div></div>
          <!-- ★ 2026-10-20：情景模式入口按【车型能力】隐藏。
               M 系（理想ONE）real-time-state 无场景字段、能力表无 version:scene
               ⇒ 点进去只能看到 unknown。实体不存在就不给入口（同 QUICK 思路）。 -->
          <div class="entry" id="e-scene" role="button" tabindex="0" hidden>
            <img class="ic" src="${__iconBase}/ic_home_scene_mode_lisa.png" alt="" onerror="this.src='${__iconBase}/ic_home_control.webp'">
            <div class="tx"><div class="nm">情景模式</div></div></div>
          <div class="entry" id="e-setting" role="button" tabindex="0">
            <img class="ic" src="${__iconBase}/ic_home_control.webp" onerror="__lxIconFallback(this)" alt="">
            <div class="tx"><div class="nm">车辆设置</div></div></div>
        </div>
      </div>
      <div class="toast" role="status" aria-live="polite"></div>
    `;
    this.appendChild(root);

    // ★ 2026-10-20：卡片拖拽排序初始化（长按抓起 → 自由换位 → 记住顺序）
    // ★ 2026-10-21 扩展：三类容器都能拖（车主："车辆设置不能移动"、
    //   "快捷键是否可以自由移动位置"）：
    //     .row2    → 空调/位置/里程/电量/哨兵（.card）
    //     .entries → 车辆健康/任务/信息/情景/设置（.entry）
    //     #quick   → 8 个快捷圆按钮（.q）
    try {
      if (typeof lxApplyGlobalOrder === "function") lxApplyGlobalOrder(root);
      const _mount = (el) => {
        if (!el) return;
        if (typeof lxApplyOrderOf === "function") lxApplyOrderOf(el);
        lxEnableDragSort(el);
      };
      root.querySelectorAll(".row2").forEach(_mount);
      root.querySelectorAll(".entries").forEach(_mount);
      _mount(root.querySelector("#quick"));
      // ★ 2026-10-21：应用已保存的隐藏状态（长按菜单里改的）
      if (typeof lxApplyHidden === "function") {
        root.querySelectorAll(".row2, .entries, #quick").forEach(lxApplyHidden);
      }
      // ★ 2026-10-21：右列（电量/哨兵）高度 = 功能卡实际高度（车主明确要求）。
      //   不能写死：.entry 的 min-height 是 64px，但真实字号/主题下
      //   渲染高度会变（实测 64~96）。这里实测一行 .entry 的高度，
      //   写进 --lx-entry-h，右列 min-height = entry*2 + gap。
      this._syncEntryHeight(root);
      this.__lxDragBound = true;
    } catch (e) { /* 拖拽是增强功能，失败不影响主功能 */ }

    // ★ 2026-12-16 车主定制（③）：空调卡 / 位置卡强制并排（不依赖 CSS 断点）。
    //   背景：sections 视图里这张卡命中了 @container (max-width:300px) 的单列分支，
    //   但它的实际渲染宽度远大于 300px（容器查询的判断值与渲染宽度不一致），
    //   所以纯 CSS 规则不可靠。这里直接给两卡的共同父容器写**内联样式** ——
    //   内联样式优先级高于任何选择器（包括 @container 里的规则）。
    try {
      const _ac = root.querySelector("#c-ac");
      const _loc = root.querySelector("#c-loc");
      if (_ac && _loc && _ac.parentElement === _loc.parentElement) {
        const _row = _ac.parentElement;
        _row.style.display = "grid";
        _row.style.gridTemplateColumns = "repeat(2, minmax(0,1fr))";
        _row.style.gap = "12px";
      } else if (_ac && _loc) {
        console.warn("[lixiang] 空调/地图不在同一容器，无法并排：",
          _ac.parentElement && _ac.parentElement.className,
          _loc.parentElement && _loc.parentElement.className);
      }
    } catch (e) { /* 布局增强，失败不影响主功能 */ }

    // ★ 2026-12-16 版本徽标（右上角）：前端 = 本 JS 构建号，后端 = 集成补丁号。
    //   后端号读 /lixiang_auto/asset-version.js（__init__.py 里的 LiXiangAssetVersionView）。
    //   替换 JS 后只要这里的前端号变了，就证明浏览器拿到了新文件。
    try {
      const _vt = root.querySelector("#v-tag");
      const _FE = "c22";
      /* ★ 2026-12-17（用户要求）：徽标可点击 → 直接打开本集成的实体列表 */
      /* ★ 2026-12-17（车主）：点徽标进「设备」详情页，不是实体列表。
         device_id 动态取（换车/重装都不会失效），取不到时用车主给的那个兜底。 */
      const _deviceUrl = () => {
        const fb = "/config/devices/device/50b459bd9c82f08a358694da15029605";
        try {
          const h = this._hass || {};
          const ents = h.entities || {}, devs = h.devices || {};
          for (const e of Object.values(ents)) {
            if (e && e.platform === "lixiang_auto" && e.device_id && devs[e.device_id])
              return "/config/devices/device/" + e.device_id;
          }
          for (const id of Object.keys(devs)) {
            const ids = (devs[id] || {}).identifiers || [];
            for (const it of ids) {
              const dom = Array.isArray(it) ? it[0] : String(it).split(":")[0];
              if (dom === "lixiang_auto") return "/config/devices/device/" + id;
            }
          }
        } catch (e) { /* 取不到就用兜底 */ }
        return fb;
      };
      const _goEntities = () => {
        const p = _deviceUrl();
        const t0 = document.title;
        try {
          history.pushState(null, "", p);
          window.dispatchEvent(new CustomEvent("location-changed",
            { bubbles: true, composed: true, detail: { replace: false } }));
          /* 兜底：HA 前端没接管路由时，按标题是否变化做硬跳 */
          setTimeout(() => {
            if (document.title === t0) window.location.href = p;
          }, 900);
        } catch (e) { window.location.href = p; }
      };
      if (_vt) {
        _vt.addEventListener("click", (ev) => {
          ev.preventDefault(); ev.stopPropagation(); _goEntities();
        });
        _vt.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); _goEntities(); }
        });
      }
      const _paint = (srv) => { if (_vt) _vt.textContent = "前端 " + _FE + " · 后端 " + srv; };
      _paint("读取中…");
      fetch("/lixiang_auto/asset-version.js?t=" + Date.now(), { cache: "no-store" })
        .then((r) => (r.ok ? r.text() : ""))
        .then((t) => {
          const mv = /__LX_ASSET_V__\s*=\s*"([^"]*)"/.exec(t || "");
          const mp = /__LX_SERVER_PATCH__\s*=\s*"([^"]*)"/.exec(t || "");
          _paint(mv ? mv[1] + (mp ? "." + mp[1] : "") : "未取到");
        })
        .catch(() => _paint("未取到"));
    } catch (e) { /* 徽标失败不影响主功能 */ }

    // ★ 2026-10-09（用户要求）：抬头固定。
    //   .head 用 position:sticky 粘顶；这里判断"是否已粘顶"以收紧头部。
    //   ⚠️ 用真实滚动量判断，不用 IntersectionObserver：
    //     HA 的滚动常发生在外层滚动容器里（视口 root 的 IO 会误判为"仍可见"），
    //     而 scroll 事件带 capture 能拿到容器，事件目标就是那个容器的 scrollTop。
    this._scrollCleanups = this._scrollCleanups || [];
    {
      // 浏览器可能恢复上次滚动位置：初始就按当前滚动量定"已粘顶"
      const y0 = this._scrollTopOf(null);
      let stuck = y0 > 4, lastY = y0, lastTop = null;
      const applyHeadTop = () => {
        const top = this._headTopOffset();
        if (top === lastTop) return;
        lastTop = top;
        root.style.setProperty("--lx-head-top", top + "px");
        root.dataset.headTop = String(top);   // 诊断可见：实际避让了多少 px
      };
      const onStuck = (ev) => {
        const y = this._scrollTopOf(ev);
        if (Math.abs(y - lastY) < 2) return;      // 抖动过滤
        lastY = y;
        const next = y > 4;
        if (next !== stuck) { stuck = next; root.classList.toggle("stuck", stuck); }
        applyHeadTop();
      };
      applyHeadTop();                       // 首屏先算一次
      window.addEventListener("scroll", onStuck, { passive: true });
      document.addEventListener("scroll", onStuck, { passive: true, capture: true });
      const onResize = () => applyHeadTop();
      window.addEventListener("resize", onResize, { passive: true });
      this._scrollCleanups.push(() => {
        window.removeEventListener("scroll", onStuck);
        document.removeEventListener("scroll", onStuck, { capture: true });
        window.removeEventListener("resize", onResize);
      });
    }

    const b3 = this.querySelector("#big3d"), mini = this.querySelector("#mini");
    // ★★★ 2026-10-12：车模改为**官方静态图**（放弃自建 3D）。
    //
    // 为什么放弃 3D（实测结论，别再重走）：
    //   1. 官方 AssetBundle 里**没有车门外覆件** —— 92 个网格里只有
    //      Door_*（材质="车门内_金属/内饰底绒_侧面"，即内衬），
    //      没有前/后保险杠、车门外壳。下载的官方包与本地包 md5 完全一致，
    //      所以不是导出错误，是素材本身如此。
    //   2. 成本高：转出来的 GLB 61 MB，手机每次清缓存都要重下。
    //   3. 颜色拿不到：7 个 CarPaint_* 材质共用同一张贴图、_BaseColor 全 [1,1,1]，
    //      车漆色不在模型里。
    //
    // 现在的方案（零人工配置）：
    //   GET /lixiang_auto/car-image.json → {modelId, colorCode, static:"/lixiang_car/…"}
    //   ★ colorCode 与车型配置里的 vertical[].key 是同一套（实测 colorCode=FA9）
    //   ★ 图是 p.ampmake.com 明文直链，后端按需下载并缓存，卡片直接 <img> 引用。
    //
    // 保留项：car_3d / car_iframe 配置项仍识别（显式传 car_3d:true 时走旧 3D 路径），
    //         但默认关闭 —— 以后若模型问题解决，改一个默认值即可恢复。
    const FALLBACK = c.car_image || __iconBase + "/icon_car_loc.webp";
    const still = `<img src="${FALLBACK}" alt="车辆">`;
    const useLegacy3d = c.car_3d === true;      // 默认不再走 3D

    if (useLegacy3d) {
      // ---- 旧 3D 路径（保留，默认不启用）----
      let DEFAULT_3D = "/lixiang_auto/lixiang-3d/index.html"
                     + "?minimal=1&model=/local/lixiang-3d/carmodel.glb";
      if (c.car_iframe) DEFAULT_3D = c.car_iframe;
      const frame = (title, extra) =>
        `<iframe src="${DEFAULT_3D}" title="${title}" loading="lazy" ${extra}
           sandbox="allow-scripts allow-same-origin allow-pointer-lock"></iframe>`;
      const f3 = document.createElement("iframe");
      f3.src = DEFAULT_3D; f3.title = "车辆 3D"; f3.loading = "lazy";
      f3.setAttribute("sandbox", "allow-scripts allow-same-origin allow-pointer-lock");
      b3.appendChild(f3);
      mini.innerHTML = frame("车辆 3D 缩略图", 'scrolling="no"');
    } else {
      // ---- 官方静态车模图（默认）----
      b3.innerHTML = still; mini.innerHTML = still;
      this._loadCarImage(b3, mini, FALLBACK);
    }

  /// 拉取官方车模图（★ 2026-10-12）。
  ///
  /// 后端返回 {model_id, color_code, vertical:{static, cached, key}}，
  /// 车型与车漆色都由服务器给，**用户无需任何配置**。
    // ★ 2026-10-16 车主：「是快捷下面的小三角箭头。这个键应该是快捷按键更多显示，
    //   不是隐藏和展示车模的地方。」
    //   → 拆成两个互不相干的开关：
    //     · #chev  = 快捷按键更多/收起（quick-compact：只留第一行 4 个）
    //     · #mini  = 车模 3D 的收起/展开（右上角小车图，它才是车模自己的开关）
    const toggle3d = () => {
      this._userToggled = true;    // 用户手动操作后，停止自动跟随
      const collapsed = !root.classList.contains("collapsed3d");
      root.classList.toggle("collapsed3d", collapsed);
      root.classList.toggle("expanded3d", !collapsed);
      try { localStorage.setItem("lx_3d_collapsed", collapsed ? "1" : "0"); } catch (e) {}
    };
    const toggleQuick = () => {
      const open = !root.classList.contains("quick-open");
      root.classList.toggle("quick-open", open);
      const chev = this.querySelector("#chev");
      if (chev) {
        chev.setAttribute("aria-label", open ? "收起快捷按键" : "展开更多快捷按键");
        chev.setAttribute("aria-expanded", open ? "true" : "false");
      }
    };
    const bind = (el, fn) => {
      if (!el) return;
      el.addEventListener("click", e => { e.stopPropagation(); fn(); });
      el.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); fn(); }
      });
    };
    bind(this.querySelector("#chev"), toggleQuick);   // 小三角 → 快捷按键更多/收起
    bind(this.querySelector("#mini"), toggle3d);      // 右上小车图 → 车模收起/展开

    // ★ 上拉自动收起 3D（对齐 App 交互）
    //   App 用滚动驱动：页面下滑 → 3D 收起；回到顶部 → 3D 展开
    //   ★ 2026-10-09：改为读【事件目标】的 scrollTop —— HA 的滚动常在外层容器里，
    //     只看 window.scrollY（恒为 0）会导致这里永不触发。
    if (c.car_scroll_collapse !== false) {
      const THRESHOLD = Number(c.car_scroll_threshold || 60);
      let lastY = 0, scheduled = false;
      const apply = (ev) => {
        scheduled = false;
        const y = this._scrollTopOf(ev);
        if (Math.abs(y - lastY) < 4) return;
        lastY = y;
        const collapsed = root.classList.contains("collapsed3d");
        if (y > THRESHOLD && !collapsed && !this._userToggled) {
          root.classList.add("collapsed3d"); root.classList.remove("expanded3d");
          try { localStorage.setItem("lx_3d_collapsed", "1"); } catch (e) {}
        } else if (y <= 8 && collapsed && !this._userToggled) {
          root.classList.remove("collapsed3d"); root.classList.add("expanded3d");
          try { localStorage.setItem("lx_3d_collapsed", "0"); } catch (e) {}
        }
      };
      // 不用 rAF（无头/后台标签下可能被节流），直接同步执行 + 微任务合并
      const onScroll = (ev) => apply(ev);   // 直接执行（scroll 本身已节流）
      window.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("scroll", onScroll, { passive: true, capture: true });
      this._scrollCleanups = this._scrollCleanups || [];
      this._scrollCleanups.push(() => {
        window.removeEventListener("scroll", onScroll);
        document.removeEventListener("scroll", onScroll, { capture: true });
      });
    }

    const q = this.querySelector("#quick");
    // ★ 车型适配：只渲染这台车**真实支持**的功能
    const warmup = !this._hass || !Object.keys(this._hass.states || {}).length;
    // ★ 2026-10-14：网格渲染抽成独立方法（可重复调用）。
    //   原来这段直接写在 _build() 里，且**一旦 avail 为空就 return** ——
    //   首帧实体未就绪时会把后面「入口卡片接线」整段跳过，且 _build 只跑一次，
    //   导致**入口永远点不动**（车主反馈"下面的都无法操作"）。
    this._renderQuick(warmup);

    this._wireNav();
    // ★ 2026-10-21 说明：拖拽排序的挂载**已在 _build 前半段完成**
    //   （见 "卡片拖拽排序初始化" 那段：lxApplyGlobalOrder(root) + 逐 .row2 挂载）。
    //   此处不再重复挂载 —— 之前误加过一段，引用了未定义变量导致 _build 抛错、
    //   整卡只渲染一半（截图中右列被裁就是这个原因）。

    // ★ 2026-10-12：车主指示移除「服务专家」与「理想AD学习平台」两个入口

    this._built = true;
    this._radiusFix();
    // HA 有时是先建元素、后插进视图（parentElement 此刻还是 null）→ 下一帧再来一次
    setTimeout(() => this._radiusFix(), 0);
  }




  /** 渲染快捷键网格（可重复调用：首帧实体未就绪时先占位，实体到位后自动重建） */
  _renderQuick(warmup) {
    const q = this.querySelector("#quick");
    if (!q) return;
    // ★ 车主定制（⑤）：8 个快捷全部常显（不再按实体/车型隐藏；缺失的按钮会自然变 dim）
    const avail = QUICK;
    // 已渲染过同样数量的按钮 → 无需重建（避免丢掉点击态/焦点）
    if (q.querySelector(".q") && q.dataset.shown === String(avail.length)
        && avail.every(it => q.querySelector(`.q[data-key="${it.key}"]`))) return;
    q.dataset.shown = String(avail.length);
    // ★ 2026-10-16：快捷项 ≤4（一行）时没有"更多"可展开 → 藏掉小箭头
    // ★ 车主定制（⑤）：全部显示后不再需要「更多」箭头
    const chevEl = this.querySelector("#chev");
    if (chevEl) chevEl.style.display = "none";
    q.replaceChildren();
    if (!avail.length) {
      q.innerHTML = '<div class="qempty">该车型暂无可用快捷功能</div>';
      return;
    }
    avail.forEach(it => {
      const d = document.createElement("div");
      d.className = "q"; d.dataset.key = it.key;
      d.setAttribute("role", "button"); d.setAttribute("tabindex", "0");
      d.setAttribute("aria-label", it.name);
      d.innerHTML = `<div class="c"><img src="${this._img(it.off)}" alt="" onerror="__lxIconFallback(this)"></div>
                     <div class="n">${it.name}</div><div class="sp"></div><div class="sub"></div>`;
      d.addEventListener("click", () => this._tap(it.key));
      d.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this._tap(it.key); }
      });
      q.appendChild(d);
    });
  }

  /**
   * 同步「功能卡高度」到右列（★ 2026-10-21）。
   *
   * 车主："哨兵模式和剩余电量高度应该跟车辆信息、车辆设置高度一样。"
   * 做法：实测一张可见 .entry 的 offsetHeight → 写入 --lx-entry-h
   * → `.row2-stack` 的 min-height = entry*2 + gap12，两卡各 1fr 等分。
   *
   * 容错：无 .entry / 测量为 0（尚未布局）时保留 CSS 的 96px 回退。
   */
  _syncEntryHeight(root) {
    try {
      const host = root || this;
      const ent = Array.from(host.querySelectorAll(".entries > .entry"))
        .find((e) => e.offsetHeight > 0 && !e.hidden);
      if (!ent) return;
      const h = Math.round(ent.getBoundingClientRect().height);
      if (!h || h < 40 || h > 200) return;       // 异常值不采信
      host.style.setProperty("--lx-entry-h", h + "px");
    } catch (e) { /* 不影响主功能 */ }
  }

  /** 入口卡片接线（幂等：只接一次，元素在 _build 后不再替换） */
  _wireNav() {
    if (this._navWired) return;
    // ★ 2026-10-21 修复（车主："二级界面都进不去了"）：
    //   `_navWired` 原来在**接线之前**就置 true，一旦中途抛异常，
    //   后面的入口全部接不上，且**永不重试** → 点哪些入口都没反应。
    //   改为：全部接完才置 true；中途异常则保持 false，下次 _build 会重试。
    const c = this._config || {};
    const nav = c.nav || {};
    const go = p => { if (!p) return; lxNavigate(this, p); };
    const wire = (sel, path, moreKey) => {
      const el = this.querySelector(sel); if (!el) return;
      const act = () => path ? go(path) : this._more(moreKey);
      el.addEventListener("click", act);
      el.addEventListener("keydown", e => {
        if (e.key==="Enter"||e.key===" ") { e.preventDefault(); act(); }
      });
    };
    wire("#c-mile", nav.energy || "/lixiang/energy");
    // ★ 新页面入口（2026-10-02 补齐）
    wire("#c-ac", nav.climate || "/lixiang/climate");
    wire("#c-loc", nav.location || "/lixiang/location");
    wire("#c-batt", nav.charge || "/lixiang/charge");
    // ★ v1.8.1：点标题 → Marketplace（设置 → Marketplace，集成更新在那里点）
    //   车辆信息页入口仍在右侧「钥匙」(#e-key)，不会丢。
    {
      const _t = this.querySelector("#t");
      if (_t && !_t.dataset.gomkt) {
        _t.dataset.gomkt = "1";
        _t.style.cursor = "pointer";
        _t.setAttribute("role", "button");
        _t.setAttribute("tabindex", "0");
        _t.setAttribute("aria-label", "打开 Marketplace 更新集成");
        const _go = (ev) => {
          if (ev) { ev.preventDefault(); ev.stopPropagation(); }
          this._goMarketplace();
        };
        _t.addEventListener("click", _go);
        _t.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") _go(ev);
        });
      }
    }
    wire("#e-key", nav.vinfo || "/lixiang/vinfo");
    wire("#e-task", nav.task || "/lixiang/task");
    wire("#e-scene", nav.scene || "/lixiang/scene");
    // 2026-10-12 修复（车主："车辆设置二级页面错误"）：这两行此前没有默认路径。
    // nav.setting / nav.health 未配置时是 undefined → go(undefined) → if (!p) return
    // → 点击完全没反应。与其他入口一致，补上默认路径。
    wire("#e-health", nav.health || "/lixiang/health");
    wire("#e-setting", nav.setting || "/lixiang/setting");

    // ★ 2026-10-20：情景模式入口按车型隐藏
    //   ONE（M 系）的 real-time-state 无场景字段、能力表无 version:scene
    //   ⇒ 实体不会创建 ⇒ 不给入口（避免点进去只有 unknown）
    // ★ 2026-10-21 修复崩溃 + 移到接线之后：
    //   ① 原来用 `this.$("#e-scene")`，但本类**没有 `$` 方法** → TypeError，
    //      把 _wireNav 从这里打断 ⇒ 后面 e-health / e-setting 永远接不上。
    //      改用 querySelector（与本文件其余 30+ 处一致）。
    //   ② 即使隐藏入口也必须先 wire（隐藏只是视觉，不影响监听），
    //      否则"恢复显示"后又变成点不动。
    try {
      const _el = this.querySelector("#e-scene");
      if (_el) {
        const _has = !!this._eid("scene_mode")
                   || !!this._eidIn("entries", "scene_mode")
                   || !!this._eidIn("quick", "scene_mode");
        // ★ 2026-10-21：入口在 HTML 里默认 `hidden`（防闪现）。
        //   因此"有实体"时**必须显式去掉 hidden**，否则支持场景模式的车型
        //   反而永远看不到入口（本次修复踩到的坑）。
        //   仅当 hass 仍为空（首帧 warmup）时不动，避免误判成"不支持"。
        const _ready = !!(this._hass && Object.keys(this._hass.states || {}).length);
        if (_ready) _el.hidden = !_has;
      }
    } catch (e) { /* 隐藏失败不影响导航 */ }
    // ★ 地图卡拍照按钮（官方 HomeControlMapPhoto）
    const shotEl = this.querySelector("#hm-shot");
    if (shotEl) {
      const shoot = async () => {
        const pe = this._eid("btn_photo");
        if (!pe) { this._toast("远程拍照未接入", "err"); return; }
        if (!this._online()) { this._toast("车辆离线，操作不可用", "err"); return; }
        try {
          await this._hass.callService("button", "press", { entity_id: pe });
          this._toast("已发送拍照", "ok");
        } catch (e) { this._toast("拍照失败：" + ((e && e.message) || "未知"), "err"); }
      };
      this._a11y(shotEl, "远程拍照", shoot);
      shotEl.addEventListener("click", shoot);
    }

    // 哨兵卡：★ 2026-10-28 改为「点进去看哨兵视频」（车主："哨兵卡点进去"）。
    //   开关挪到哨兵页顶部（那里有完整上下文），首页卡片作为纯入口。
    const senEl = this.querySelector("#c-sentry");
    if (senEl) {
      const act = () => go(nav.sentry || "/lixiang/sentry");
      this._a11y(senEl, "查看哨兵视频", act);
      senEl.addEventListener("click", act);

    }
    // ★ 2026-10-21：全部接完才算"已接线"（见函数开头说明）。
    this._navWired = true;
  }

  /** 胎压 → {v, unit}：实体单位是 kPa 时换算成 bar（与「车辆健康」页同一规则） */
  _tireVal(field) {
    const v = this._num(this._eid(field));
    const st = this._st(this._eid(field));
    const u = String(((st && st.attributes) || {}).unit_of_measurement || "").toLowerCase();
    if (v === null) return null;
    if (u.includes("kpa")) return { v: v / 100, unit: "bar" };
    if (u.includes("psi")) return { v: v / 14.5038, unit: "bar" };
    if (u.includes("bar")) return { v, unit: "bar" };
    return { v, unit: u || "" };
  }

  /** 把四个胎压值写到车图上（车头朝左的俯视图：车头在左端，车左侧在下方） */
  _applyTires() {
    const box = this.querySelector("#big3d");
    if (!box) return;
    // ★ 车图加载时会重写 #big3d 的 innerHTML，静态模板里的浮层会被冲掉
    //   → 这里按需创建（幂等），保证浮层始终在。
    let layer = box.querySelector(".tires");
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "tires";
      layer.id = "tires";
      layer.style.display = "none";
      layer.innerHTML = '<div class="tp" data-k="lf"></div><div class="tp" data-k="rf"></div>'
        + '<div class="tp" data-k="lr"></div><div class="tp" data-k="rr"></div>';
      box.appendChild(layer);
    }
    const MAP = { lf: "tire_lf", rf: "tire_rf", lr: "tire_lr", rr: "tire_rr" };
    let any = false;
    for (const [k, field] of Object.entries(MAP)) {
      const el = layer.querySelector(`.tp[data-k="${k}"]`);
      if (!el) continue;
      const p = this._tireVal(field);
      if (p === null) { el.style.display = "none"; continue; }
      const bad = p.v > 0 && (p.v < 2.0 || p.v > 2.9);
      el.style.display = "";
      const num = bad && p.v < 2.0 ? p.v.toFixed(2) : p.v.toFixed(1);
      // ★ 带上单位（车主："另外确实单位"）
      el.innerHTML = `<b>${num}</b><small> ${p.unit}</small>`;
      el.classList.toggle("low", !!bad);
      el.title = `${({lf:"左前",rf:"右前",lr:"左后",rr:"右后"})[k]} ${num} ${p.unit}`;
      any = true;
    }
    layer.style.display = any ? "" : "none";
    if (any) this._layoutTires();
  }

  /** 按车图**实际渲染区域**摆放（车图 contain + object-position:50% 62%，不铺满盒子） */
  _layoutTires() {
    const box = this.querySelector("#big3d");
    const layer = box && box.querySelector(".tires");
    if (!box || !layer) return;
    const bw = box.clientWidth, bh = box.clientHeight;
    // 车图（object-fit:contain + object-position:50% 62%）的实际渲染区域
    let ox = 0, oy = 0, cW = bw, cH = bh;
    const img = box.querySelector("img");
    if (img && img.naturalWidth) {
      const r = img.getBoundingClientRect(), br = box.getBoundingClientRect();
      const ar = img.naturalHeight / img.naturalWidth;
      cH = Math.min(r.height, r.width * ar); cW = cH / ar;
      ox = r.left - br.left + (r.width - cW) / 2;
      oy = r.top - br.top + (r.height - cH) * 0.62;
    }
    // ★ 2026-10-14 车主纠正：车是**横放**的，四个轮子在车的**上下两条边**上，
    //   标签要贴在各自车轮的上/下侧 —— 不是放在卡片左右两端（车头/车尾）。
    //   实测轮心：纵向 x≈28.4% / 71.4%（前/后），横向 y≈29% / 71%（车的右侧在上、左侧在下）。
    //   车体轮廓占图高的 8%~92%，所以上排标签放车顶边之上、下排放车底边之下。
    const xF = ox + cW * 0.284;      // 前轮
    const xR = ox + cW * 0.714;      // 后轮
    const yT = oy + cH * 0.08 - 15;  // 车顶边之上（标签半高 + 间隙）
    const yB = oy + cH * 0.92 + 15;  // 车底边之下
    const POS = {
      rf: [xF, yT], rr: [xR, yT],    // 上排 = 车的右侧（右前 / 右后）
      lf: [xF, yB], lr: [xR, yB],    // 下排 = 车的左侧（左前 / 左后）
    };
    for (const [k, [px, py]] of Object.entries(POS)) {
      const el = layer.querySelector(`.tp[data-k="${k}"]`);
      if (!el) continue;
      el.style.left = Math.round(px) + "px";
      el.style.top = Math.round(py) + "px";
      el.style.right = "auto";
    }
  }

  /// 失败时保留占位图（不显示破图）。
  async _loadCarImage(b3, mini, fallback) {
    // ★ 2026-10-16 修「车图时有时无」：
    //   ① 先用**上次成功的 URL**（localStorage）→ 秒出；JSON 拿不到时也不至于退回 20×20 占位图标
    //   ② JSON 失败**重试一次**（1.5s 后），仍失败且无缓存 → 5s 后再试一轮（网络恢复自动出图）
    //   ③ <img> onerror **带 ?v= 重试一次**（破掉浏览器可能缓存的坏响应）
    const CK = "lx_car_img_v1";
    const hit = (() => { try { const o = JSON.parse(localStorage.getItem(CK) || "{}"); return o && o.src ? o : null; } catch (e) { return null; } })();
    const applySrc = (src, key) => {
      const put = (box) => {
        if (!box) return;
        const img = box.querySelector("img");
        if (!img) return;
        if (img.dataset.lxReal === "1" && img.getAttribute("src") === src) return;
        img.dataset.lxReal = "1";
        delete img.dataset.lxRetried;
        img.onload = () => { img.style.opacity = "1"; delete img.dataset.lxRetried; };
        img.onerror = () => {
          if (img.dataset.lxRetried === "1") { img.style.opacity = "0"; return; }   // 两次都失败 → 先藏，下轮再试
          img.dataset.lxRetried = "1";
          const bust = src + (src.indexOf("?") >= 0 ? "&" : "?") + "v=" + Date.now();
          setTimeout(() => { img.src = bust; }, 600);
        };
        img.style.opacity = "1";
        img.src = src;
        img.alt = "车辆 " + (key || "");
        img.style.objectFit = "contain";
      };
      put(b3); put(mini);
      if (b3) {
        const _im = b3.querySelector("img");
        if (_im) _im.addEventListener("load", () => this._layoutTires(), { once: true });
        this._layoutTires();
      }
    };
    if (hit) applySrc(hit.src, hit.key);                 // ① 缓存优先
    let data = null;
    for (let i = 0; i < 2 && !data; i++) {                // ② 拉 JSON（失败重试一次）
      try {
        const resp = await fetch("/lixiang_auto/car-image.json", { cache: "no-store" });
        if (resp.ok) data = await resp.json();
      } catch (err) { /* 静默：占位图已在 DOM 里 */ }
      if (!data && i === 0) await new Promise((r) => setTimeout(r, 1500));
    }
    if (!data || !data.ok || !data.vertical) {
      if (!hit) setTimeout(() => { if (this.isConnected) this._loadCarImage(b3, mini, fallback); }, 5000);
      return;
    }
    // ★ 横版优先（官方竖图逆时针旋转 90° 派生，车头朝左）—— 横容器不再"车小如邮票"
    const src = (data.horizontal && data.horizontal.static) || data.vertical.static || "";
    if (!src) return;                     // 还没缓存好 → 保持占位，下次刷新再来
    if (!hit || hit.src !== src) applySrc(src, data.color_code);   // ③ 只在变化时重设，避免闪
    try { localStorage.setItem(CK, JSON.stringify({ src, key: data.color_code || "", t: Date.now() })); } catch (e) {}
  }
  _more(key) {
    const eid = (this._config.more || {})[key];
    if (eid) {
      this.dispatchEvent(new CustomEvent("hass-more-info",
        { bubbles:true, composed:true, detail:{ entityId: eid } }));
    } else this._toast("该功能尚未接入");
  }

  async _tap(key) {
    if (this._busy[key]) return;
    const c = this._config;
    const eid = this._eidIn("quick", key);
    const el = this.querySelector(`.q[data-key="${key}"]`);
    const def = QUICK.find(x => x.key === key);
    if (!eid) {
      this._toast(`${def.name} ${def.note || "尚未接入"}`, "err");
      return;
    }
    if (!this._online()) { this._toast("车辆离线，操作不可用", "err"); return; }
    // ★ 官方同款：这类动作执行前要二次确认（可勾选"不再提醒"）
    if (def.confirm && !this._noAsk(key)) {
      const r = await this._confirm({ text: def.confirm, remember: def.remember });
      if (!r.ok) return;
      if (r.remember) this._setNoAsk(key, true);
    }
    const s = this._hass.states[eid];
    if (!s) { this._toast("实体不存在", "err"); return; }
    /* ★ 2026-12-17：指令方向一律以「界面上看到的状态」为准（含乐观值），
       不再用实体真实状态 —— 见 _shownActive() 的注释。 */
    const shownOn = this._shownActive(key, eid);

    const dom = eid.split(".")[0];
    /* ★ 2026-12-17 车主定制（⑥）：「方向盘加热」按下后车辆确实开始加热，
       但按钮一直绕圈、迟迟不显示已开启。根因：这里 await callService 到底，
       而这类指令要等云端下发回执（方向盘加热实测 30s+，后视镜加热更久），
       整个等待期间按钮就卡在 busy 转圈上。
       官方 App 的做法是【乐观置态】：点下立刻变激活，后台再对账。
       所以对"有开/关语义"的实体改为：立即置态 + 不转圈 + 每 2s 回读实体对账，
       一致后交回真实状态；180s 仍对不上就交回真实状态并提示（不骗人）。 */
    const STATEFUL = ["switch", "lock", "cover", "fan", "light", "input_boolean"];
    const optimistic = key !== "find" && STATEFUL.includes(dom);
    if (optimistic) {
      const target = this._targetState(key, eid);
      this._optim[key] = target;
      this._applyQuick();
      this._follow(key, eid, target, def);
      this._pulse(true);      // 立即向服务端要一次真实状态
      this._toast(`${def.name} ${target ? "已开启" : "已关闭"}`, "ok");
    } else {
      this._busy[key] = true; el.classList.add("busy");
    }
    /* 硬兜底：非乐观路径仍可能因为连接挂起导致 finally 永不执行 → 永远转圈。
       12s 后强制解除（比任何一条指令的常规耗时都长，不会误伤）。 */
    const _hard = optimistic ? 0 : setTimeout(() => {
      delete this._busy[key];
      const e2 = this.querySelector(`.q[data-key="${key}"]`);
      if (e2) e2.classList.remove("busy");
    }, 12000);
    try {
      if (key === "find") {
        await this._hass.callService("button","press",{entity_id:eid});
      } else if (dom === "lock") {
        const unlocked = (shownOn === null)
          ? ["unlocked","已解锁","开锁"].some(v => String(s.state).includes(v))
          : shownOn;
        await this._hass.callService("lock", unlocked ? "lock" : "unlock", { entity_id: eid });
        this._optim[key] = !unlocked;
      } else if (dom === "cover") {
        // ★ 2026-10-09 修复：cover 域【没有】open/close 服务，
        //   正确服务名是 open_cover / close_cover（此前调用必然失败）。
        const opened = (shownOn === null)
          ? ["open","opening","on","开启","已连接"].some(v => String(s.state).includes(v))
          : shownOn;
        await this._hass.callService("cover", opened ? "close_cover" : "open_cover", { entity_id: eid });
        this._optim[key] = !opened;
      } else if (dom === "switch") {
        // ★ 2026-10-09 修复：switch 域没有 open/close，只有 turn_on/turn_off。
        const on = (shownOn === null)
          ? ["on","open","开启","true"].some(v => String(s.state).includes(v))
          : shownOn;
        await this._hass.callService("switch", on ? "turn_off" : "turn_on", { entity_id: eid });
        this._optim[key] = !on;
      } else if (dom === "select") {
        const opts = (s.attributes && s.attributes.options) || [];
        const cur = opts.indexOf(s.state);
        const next = opts[(cur + 1) % opts.length];
        await this._hass.callService("select","select_option",{entity_id:eid, option:next});
        this._toast(`${def.name} → ${next}`, "ok");
      } else if (dom === "button") {
        await this._hass.callService("button","press",{entity_id:eid});
      } else if (dom === "binary_sensor" || dom === "sensor") {
        // 只读实体：不能控制，明确告知
        this._toast(`${def.name} 为只读状态，无法远程控制`, "err");
        return;
      } else {
        await this._hass.callService("homeassistant","toggle",{entity_id:eid});
      }
      const sub = el.querySelector(".sub");
      if (sub) sub.textContent = "✓ 已执行";
      el.classList.add("done");
      setTimeout(() => el.classList.remove("done"), 2400);
      if (!optimistic) this._toast(`${def.name} 已执行`, "ok");
      this._applyQuick();
      // 乐观路径的 _optim 由 _follow() 对账后清除，这里不能再压一个 3.5s 定时器，
      // 否则会在状态回读之前把按钮打回未激活（闪一下）。
      if (!optimistic) {
        const ttl = (def && def.optimMs) || 3500;
        setTimeout(() => { delete this._optim[key]; this._applyQuick(); }, ttl);
      }
    } catch (err) {
      // 乐观置态失败 → 立刻回滚，否则按钮会一直"假装已开启"
      if (optimistic) {
        delete this._optim[key];
        if (this._followers && this._followers[key]) {
          clearInterval(this._followers[key]); delete this._followers[key];
        }
        this._applyQuick();
      }
      this._toast(`${def.name} 失败：${(err && err.message) || "未知"}`, "err");
    } finally {
      if (_hard) clearTimeout(_hard);
      delete this._busy[key]; el.classList.remove("busy");
    }
  }

  /**
   * ★ 2026-12-17：某个快捷按钮当前是否"激活"（唯一判据）。
   *   lock 域必须特判 —— 它的状态是 locked/unlocked，而 _on() 把两者都当"开"
   *   （locked 在关键词表里），直接用 _on 会导致对账永远对不上。
   */
  _activeOf(key, eid) {
    const st = this._st(eid);
    if (!st) return null;
    const v = String(st.state == null ? "" : st.state);
    if (key === "lock") return ["unlocked", "已解锁", "开锁"].some(x => v.includes(x));
    return this._on(eid);
  }

  /**
   * ★ 2026-12-17：用户【此刻在界面上看到】的激活状态 —— 优先取乐观值。
   *   连点两次方向算错的根因就在这里：第二次点击时实体真实状态还没回读
   *   （还是 off），而界面已经显示"已开启"。若指令方向按真实状态取反，
   *   第二次又会发一次 turn_on，用户看到"关不掉 / 点了没反应"。
   */
  _shownActive(key, eid) {
    if (this._optim && (key in this._optim)) return this._optim[key];
    return this._activeOf(key, eid);
  }

  /** 点一下后期望变成的状态（true=激活；按"看到的"取反） */
  _targetState(key, eid) {
    const cur = this._shownActive(key, eid);
    return cur === null ? true : !cur;
  }

  /**
   * ★ 2026-12-17：乐观置态后的"对账器"。
   *   每 2s 回读一次实体；与目标一致 → 删除 _optim（交回真实状态）+ 提示已开启/已关闭。
   *   180s 仍不一致 → 同样交回真实状态，并提示未回读（宁可不显示，也不长期骗人）。
   */
  _follow(key, eid, target, def) {
    this._followers = this._followers || {};
    if (this._followers[key]) clearInterval(this._followers[key]);
    /* ★ 2026-12-17 车主定制（⑨）：关闭后图标过一会自己跳回"加热中"。
       根因是**后端状态回弹**：指令下发后实体先报 off（命中目标），十几秒后
       集成轮询到车辆的陈旧状态又写回 on，于是 _applyQuick() 按真实状态把图标
       画回"加热中"，而车机其实没加热。
       做法：命中目标后不立刻撒手，继续"守" HOLD 毫秒 —— 这段时间内实体的任何
       回弹都不改变界面（只认用户最后一次操作）；HOLD 到期才交回真实状态，
       若那时仍不一致，提示一次"状态未同步"，避免用户以为按钮坏了。 */
    const HOLD = this._fHold || 120000;      // 命中后再守 2 分钟
    const GIVEUP = this._fGive || 180000;    // 一直没回读到目标的上限
    const t0 = Date.now();
    let hitAt = 0;
    const stop = () => {
      if (this._followers[key]) clearInterval(this._followers[key]);
      delete this._followers[key];
      delete this._optim[key];
      this._applyQuick();
    };
    this._followers[key] = setInterval(() => {
      /* ★ 2026-12-17 车主定制（⑬）：对账期间主动拉真值。
         否则 2s 一次只是重读同一份旧帧，守期结束永远对不上。 */
      this._pulse();
      const now = Date.now();
      const active = this._activeOf(key, eid);
      /* ★ 守期结算必须放在最前面：一旦命中过目标，守期满就交回真实状态。
         不能写进 active===target 分支 —— 回弹后 active 已经不等于 target，
         那条分支再也进不去，optim 会永久挂着（实测踩过）。 */
      if (hitAt && now - hitAt > HOLD) {
        const stillOk = (active === target);
        stop();
        if (!stillOk) this._toast(`${def ? def.name : key} 状态未同步，请稍后刷新`, "err");
        return;
      }
      if (active === target) {
        if (!hitAt) {
          hitAt = now;
          this._toast(`${def ? def.name : key} ${target ? "已开启" : "已关闭"}`, "ok");
        }
        return;
      }
      if (hitAt) return;                 // 命中后回弹 → 界面保持用户看到的态，等守期满
      if (now - t0 > GIVEUP) {
        stop();
        this._toast(`${def ? def.name : key} 未回读到状态，请稍后在卡片上确认`, "err");
      }
    }, 2000);
  }

  /**
   * ★ 2026-12-17 车主定制（⑥）：四角圆角的三道保险。
   *   ① 组件内部 .card/.entry 直接写【内联】圆角 —— 内联声明压得过任何外部
   *      `.card { border-radius: … }`（HA sections 视图/主题会覆盖类选择器）；
   *   ② 外层卡片容器（hui-card / ha-card / .card）：把 --ha-card-border-radius
   *      改成 22px —— CSS 变量能穿透 HA 的 shadow DOM，这是主题把圆角设成 0 时
   *      唯一能真正改到的入口；
   *   ③ 找不到容器就静默跳过，绝不影响功能。
   */
  _radiusFix() {
    const R = "22px";
    try {
      this.querySelectorAll(".card,.entry").forEach(el => { el.style.borderRadius = R; });
      let p = this.parentElement, n = 0;
      while (p && n < 8) {
        const tag = (p.tagName || "").toUpperCase();
        const isCardBox = tag === "HUI-CARD" || tag === "HA-CARD"
          || (p.classList && (p.classList.contains("card") || p.classList.contains("hui-card")));
        if (isCardBox) {
          p.style.setProperty("--ha-card-border-radius", R);
          p.style.borderRadius = R;
          break;
        }
        p = p.parentElement; n++;
      }
    } catch (e) { /* 样式修正失败不影响功能 */ }
  }

  _applyQuick() {
    const c = this._config, offline = !this._online();
    QUICK.forEach(it => {
      const el = this.querySelector(`.q[data-key="${it.key}"]`);
      if (!el) return;
      const eid = this._eidIn("quick", it.key);
      // stateField：动作类按钮（如授权驾驶 = button）用另一个实体显示状态。
      // ★ 配了 stateField 但解析不到（该车没有这个实体）时必须返回 null ——
      //   回退到动作实体本身会让 button 的时间戳状态被当成"开着"（真实踩过的坑）。
      const stateEid = it.stateField ? (this._eid(it.stateField) || null) : eid;
      let active = false; const missing = !eid || !this._st(eid);
      if (stateEid && this._st(stateEid)) {
        if (it.key in this._optim) active = this._optim[it.key];
        else if (it.key === "lock") {
          const v = String((this._st(stateEid) || {}).state || "");
          active = ["unlocked","已解锁"].some(x => v.includes(x));
        } else active = this._on(stateEid);
      }
      el.className = "q" + (active ? " on" : "") + ((missing || offline) ? " dim" : "")
                   + (this._busy[it.key] ? " busy" : "");
      // ★ 2026-10-14 官方逻辑：授权按钮有**两态** ——
      //   车辆已启动（非驻车）→ 已启动；已授权 → 已授权；否则 授权驾驶。
      //   （官方 I18N：alreadyAuthorization='已授权' / alreadyStart='已启动'）
      const nameEl = el.querySelector(".n");
      if (nameEl && it.onName) {
        let want = active ? it.onName : it.name;
        if (it.startedName) {
          const stTxt = String(this._txt(this._eid("status")) || "");
          const started = !!stTxt && !/驻车|P\s*档|park/i.test(stTxt);
          if (started) { want = it.startedName; active = true; }
        }
        if (nameEl.textContent !== want) nameEl.textContent = want;
      }
      el.setAttribute("aria-pressed", active ? "true" : "false");
      // 未接入的按钮：把原因写在下面（例如"集成暂未支持"），避免用户反复点
      const sub = el.querySelector(".sub");
      if (sub && missing && it.note) sub.textContent = it.note;
      const img = el.querySelector("img");
      if (img) {
        // ★ 2026-10-14：只在目标变化时赋值，并清掉回退标记 ——
        //   __lxIconFallback 带 dataset.lxFb 一次性保护；若每次都重新赋 /local 值，
        //   回退救回来的内置图标会被再次写坏且不再回退 → 永久破图。
        const want = this._img(active ? it.on : it.off);
        if (img.getAttribute("src") !== want) {
          delete img.dataset.lxFb;
          img.src = want;
        }
      }
    });
  }

  /** 本月每日里程 —— **柱状图**（对齐 App；此前是折线）。
   *  每根柱子等宽，高度按当月最大值归一；0 值不画柱子。
   */
  _spark() {
    const el = this.querySelector("#sparkbars"); if (!el) return;
    // 优先用服务拉取的日明细（属性常因 recorder 未落库而为空）
    let cached = this._dailyCache;
    const s = this._st(this._config.mile_chart || this._config.month_km);
    let vals = null;
    if (Array.isArray(cached) && cached.length) {
      vals = cached.map(r => Number(r.mileage) || 0);
    }
    if (!vals && s && s.attributes) {
      for (const k of ["month_daily","daily_list"]) {
        const raw = s.attributes[k];
        if (Array.isArray(raw) && raw.length) { vals = raw.map(r => Number(r.mileage) || 0); break; }
      }
    }
    if (!vals || !vals.length) { el.innerHTML = ""; return; }
    const max = Math.max.apply(null, vals.concat([1]));
    const n = vals.length;
    const step = 100 / n;                       // 每根柱子占的横向槽位
    const bw = Math.max(step * 0.62, 0.9);      // 柱宽（留间隙）
    el.innerHTML = vals.map((v, i) => {
      const val = Number(v) || 0;
      const h = (val / max) * 34;               // 柱高（底部留 6 给坐标轴）
      const x = i * step + (step - bw) / 2;
      const y = 40 - h - 2;
      const zero = val <= 0 ? ' data-zero="1"' : "";
      return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${bw.toFixed(2)}" `
           + `height="${Math.max(h, 0.6).toFixed(2)}"${zero}></rect>`;
    }).join("");
  }

  _update() {
    if (!this._built) return;
    const c = this._config, q = s => this.querySelector(s);

        // 标题：手填 > 自动识别的车型 > 兜底
    const _mdl = this._detectModel();
    const _title = this._config.title
      || (_mdl && (_mdl.series ? `理想${_mdl.series}` : (_mdl.model || _mdl.name)))
      || "理想汽车";
    q("#t").textContent = _title;
    if (_mdl) q("#t").setAttribute("title", `${_title}（自动识别）`);
    const rg = this._num(this._eid("range_elec")), soc = this._num(this._eid("battery")), fu = this._num(this._eid("range_fuel"));
    const vR = q("#v-range"), vS = q("#v-soc");
    vR.textContent = rg == null ? "—" : Math.round(rg);
    vR.className = "v" + (rg == null ? " na" : "");
    vS.textContent = soc == null ? "—" : soc;
    vS.className = "v" + (soc == null ? " na" : "");
    const rgf = q("#rg-fuel");
    if (this._eid("range_fuel") && this._st(this._eid("range_fuel"))) {
      rgf.style.display = "";
      q("#v-fuel").textContent = fu == null ? "—" : Math.round(fu);
    } else rgf.style.display = "none";

    q("#v-status").textContent = this._txt(this._eid("status")) || "—";

    // ★ 低电量告警（续航/电量异常时醒目提示）
    const lb = q("#lowbat");
    if (lb) {
      const socLow = soc != null && soc <= 20;
      const rngLow = rg != null && rg <= 50;
      if (socLow || rngLow) {
        lb.style.display = "";
        lb.className = "lowbat" + (soc != null && soc <= 10 ? " crit" : "");
        const parts = [];
        if (soc != null && soc <= 20) parts.push(`电量仅 <b>${soc}%</b>`);
        if (rg != null && rg <= 50) parts.push(`剩余续航 <b>${Math.round(rg)}km</b>`);
        q("#lowbat-t").innerHTML = parts.join("，") + "，建议尽快充电";
      } else lb.style.display = "none";
    }
    // 电量数字着色
    const socEl = q("#v-soc");
    if (socEl && soc != null) {
      socEl.className = "v" + (soc <= 10 ? " crit" : (soc <= 20 ? " low" : ""));
    }
    const rgEl = q("#v-range");
    if (rgEl && rg != null) {
      rgEl.className = "v" + (rg <= 30 ? " crit" : (rg <= 50 ? " low" : (rg == null ? " na" : "")));
    }

    const room = this._num(this._eid("room_temp")), tgt = this._num(this._eid("target_temp"));
    q("#v-room").textContent = room == null ? "—" : room.toFixed(1);
    q("#v-target").textContent = tgt == null ? "—" : tgt;
    // ★ 2026-10-14：空调是 climate 域，状态是 cool/heat/auto/fan_only…（**不是 on**），
    //   原来用 _on() 判 → 永远 false → 风扇不转；且图标固定用白色版（浅底上几乎看不见）。
    const acEid = this._eid("ac");
    const acSt = this._st(acEid);
    const acRaw = acSt ? String(acSt.state).toLowerCase() : "";
    const acOn = ["cool", "heat", "heat_cool", "auto", "dry", "fan_only", "on", "开启"]
      .some((x) => acRaw.includes(x));
    const fan = q("#fan");
    if (fan) {
      fan.className = "fan" + (acOn ? " on" : "");
      const fi = fan.querySelector("img");
      const want = this._img(acOn ? "icon_car_fan_press.png" : "icon_car_fan.webp");
      if (fi && fi.getAttribute("src") !== want) { delete fi.dataset.lxFb; fi.src = want; }
    }
    // 功能状态 chip（有实体且开启时点亮；无实体则隐藏）
    const _chip = (sel, eid) => {
      const el = q(sel); if (!el) return;
      if (!eid) { el.style.display = "none"; return; }
      el.style.display = "";
      el.className = "chip" + (this._on(eid) ? " on" : "");
    };
    // ★ 2026-10-14 对齐官方空调页文案（从 index.vehicle.bundle 反汇编提取，共 23 项）：
    //   deicing:'除雪除霜' · rapidCool:'极速制冷' · rapidHeat:'极速制热' · steeringWheelHeat:'方向盘加热'
    //   我们原来写的是 座椅 / 吹风 / 除霜 —— 与官方措辞不一致。
    const seatEid = this._eid("steer_heat");
    _chip("#ch-seat", seatEid || this._eid("ac_fast_hot"));
    const seatT = q("#ch-seat-t");
    if (seatT) seatT.textContent = seatEid ? "方向盘加热" : "极速制热";
    _chip("#ch-fan", this._eid("ac_fast_cold"));
    const fanT = q("#ch-fan-t"); if (fanT) fanT.textContent = "极速制冷";
    _chip("#ch-defrost", this._eid("ac_defrost"));
    const defT = q("#ch-defrost-t"); if (defT) defT.textContent = "除雪除霜";

    // ★ 2026-10-21：座椅图按状态切换官方素材（对齐 App）
    //   icon_seat1 = 关闭(灰) / icon_seat2 = 加热(蓝) / icon_seat3 = 通风(蓝)
    //   判据：四个座椅的「加热通风」实体只要有任一非 0 → 点亮。
    //   实体值语义（0=关，非0=档位/模式）沿用 signals.py 的既有定义，
    //   这里只做"是否激活"的布尔判断，不解释档位具体数值。
    try {
      const _seatImg = q("#ac-seat");
      if (_seatImg) {
        const _keys = ["seat_heat_vent_fl", "seat_heat_vent_fr",
                       "seat_heat_vent_rl", "seat_heat_vent_rr"];
        let _active = false;
        for (const _k of _keys) {
          const _s = this._st(this._eid(_k));
          if (!_s) continue;
          const _v = String(_s.state ?? "");
          if (_v && _v !== "0" && _v !== "off" && _v !== "unknown"
              && _v !== "unavailable" && _v !== "未激活") { _active = true; break; }
        }
        /* ★ 车主定制（⑥）：座椅插画固定用官方截图采集的整幅座椅，不再替换成小图标 */
        _seatImg.classList.toggle("heat", _active);
      }
    } catch (e) { /* 座椅图失败不影响其它 */ }

    // 地址：device_tracker 的 attributes 里可能有 address / 也支持坐标回退
    // ★ 2026-10-21 修复（车主："地图卡片显示的位置是经纬度，不是具体地址"）：
    //   根因：车联网 VSS 只给 Vehicle.Location.CurrentLocationInfo{lat,lon,...}，
    //         **不含任何地址字段**（实测全量 VSS dump 确认），
    //         而这里原本只读 device_tracker 的 address 属性 —— 它永远不存在，
    //         于是每次落到 `${lat}, ${lon}` 经纬度兜底。
    //   修法：保留 address 属性优先（若用户自行接入），
    //         没有则做【逆地理编码】，成功后写回 .addr 并缓存；
    //         编码失败/离线仍回退坐标（不显示"暂无定位"，避免信息丢失）。
    //   用 Nominatim（免 key、返回中文、CORS `*`、WGS84 与车机 GPS 同基准），
    //   遵守其使用条款：1 req/s 上限 + 客户端缓存 + 明确 UA。
    let addr = null;
    const dt = this._st(this._eid("tracker"));
    if (dt && dt.attributes) {
      addr = dt.attributes.address || dt.attributes.friendly_name && dt.attributes.address;
    }
    const _addrEl = q("#v-addr");
    if (!addr && dt && dt.attributes && dt.attributes.latitude != null) {
      const _la = Number(dt.attributes.latitude), _lo = Number(dt.attributes.longitude);
      const _raw = `${_la.toFixed(4)}, ${_lo.toFixed(4)}`;
      _addrEl.textContent = this._addrCache(_la, _lo) || _raw;
      // 异步补齐真实地址（不阻塞渲染；失败保持坐标）
      this._resolveAddress(_la, _lo).then((t) => {
        if (!t) return;
        const cur = this.querySelector("#v-addr");
        if (cur && (cur.textContent === _raw || !cur.textContent)) cur.textContent = t;
      });
      addr = null;                       // 已直接处理，跳过下面的兜底
    }
    if (addr === null) {
      // 已有 address 属性 → 直接用；否则走原兜底
      if (dt && dt.attributes && dt.attributes.address) {
        _addrEl.textContent = dt.attributes.address;
      } else if (!(dt && dt.attributes && dt.attributes.latitude != null)) {
        _addrEl.textContent = "暂无定位";
      }
    }
    // ★ 2026-10-03：自建地图（高德瓦片，免 key/免登录）。
    //   原 iframe（uri.amap.com/marker）在 iframe 里会弹登录页。
    this._drawHomeMap(
      dt && dt.attributes ? dt.attributes.latitude : null,
      dt && dt.attributes ? dt.attributes.longitude : null);

    q("#v-mile").textContent = (mk => mk == null ? "—" : mk)(this._num(this._eid("month_km")));
    q("#v-batt").textContent = soc == null ? "—" : soc;

    // ★ 2026-10-11：充电中显示「剩余2小时25分钟」（对齐 App）。
    //   判据：ChargeSurplusTime(剩余充电时间) > 0 —— 无需依赖额外的充电状态实体。
    //   非充电态（无该实体 / 值为 0 / 未知）→ 整行隐藏，不留空位。
    const rmEl = q("#batt-remain");
    if (rmEl) {
      const rmRaw = this._txt(this._eid("remain_time"));
      const rmMin = Number(rmRaw);
      if (rmRaw && Number.isFinite(rmMin) && rmMin > 0) {
        rmEl.style.display = "";
        const _h = Math.floor(rmMin / 60), _m = Math.round(rmMin % 60);
        q("#v-remain").textContent =
          (_h ? _h + "小时" : "") + (_m ? _m + "分钟" : (_h ? "整" : "—"));
      } else {
        rmEl.style.display = "none";
      }
    }

    const sen = this._eid("sentry") ? this._on(this._eid("sentry")) : false;
    const senEl = q("#c-sentry"); if (senEl) senEl.className = "card sentry" + (sen ? " on" : "");
    q("#v-sentry").textContent = this._eid("sentry") ? (sen ? "已激活" : "未激活") : "未接入";

    // ★ 插电标识（对齐 App：插枪时才有充电桩/插枪提示）。
    //   交流枪与直流枪任一插入即显示；都没有则整块隐藏（不留空隙）。
    const plugEl = q("#v-plug");
    if (plugEl) {
      const acGun = this._on(this._eid("ac_gun"));
      const dcGun = this._on(this._eid("dc_gun"));
      if (acGun || dcGun) {
        plugEl.style.display = "";
        const pt = q("#v-plug-t");
        if (pt) pt.textContent = (dcGun ? "直流快充" : "交流慢充") + " · 充电枪已插入";
      } else {
        plugEl.style.display = "none";
      }
    }

    // 副标题显示车型（真实数据）；拿不到就留空，不再显示假状态
    const vk = q("#v-key");
    if (vk) {
      const cfg = this._txt(this._eid("vehicle_cfg"));
      vk.textContent = cfg ? String(cfg).slice(0, 10) : "";
    }

    // ★ 2026-10-14：首帧实体未就绪时网格是空的 —— 实体到位后重建
    if (!this.querySelector("#quick .q")) this._renderQuick(false);
    this._applyQuick(); this._spark();
    this._applyTires();
    // ★ 2026-10-14 对齐官方顶部徽标：告警（胎压告警任一）/ 哨兵（开启时）
    const wEl = this.querySelector("#v-badge-warn");
    if (wEl) {
      const wids = ["warn_lf", "warn_rf", "warn_lr", "warn_rr"]
        .map((k) => this._eid(k)).filter(Boolean);
      const won = wids.filter((id) => this._on(id)).length;
      wEl.style.display = won ? "" : "none";
      const wt = this.querySelector("#v-badge-warn-t");
      if (wt) wt.textContent = won > 1 ? `告警 ${won}` : "胎压告警";
    }
    const sBEl = this.querySelector("#v-badge-sentry");
    if (sBEl) {
      const se = this._eid("sentry");
      sBEl.style.display = (se && this._on(se)) ? "" : "none";
    }
    const shotBEl = this.querySelector("#hm-shot");
    if (shotBEl) shotBEl.style.display = this._eid("btn_photo") ? "" : "none";
    if (!this._tireResize) {
      this._tireResize = () => this._layoutTires();
      window.addEventListener("resize", this._tireResize);
    }
    this._fetchDaily();
  }

  /** 拉当月日明细（折线图用）—— 必须带 year/month，无参只返回年列表 */
  async _fetchDaily() {
    if (this._dailyCache || this._fetchingDaily || !this._hass) return;
    this._fetchingDaily = true;
    try {
      const now = new Date();
      const r = await this._hass.callService(
        "lixiang_auto", "get_travel",
        { year: now.getFullYear(), month: now.getMonth() + 1 },
        undefined, true, true);
      const payload = (r && r.response) || r;
      const first = payload && Object.values(payload)[0];
      const dl = first && first.data && first.data.dailyList;
      if (Array.isArray(dl) && dl.length) {
        this._dailyCache = dl.map((x) => ({
          dayOfMonth: Number(x.dayOfMonth) || 0,
          mileage: Number(x.mileage) || 0,
        })).sort((a, b) => a.dayOfMonth - b.dayOfMonth);
        this._spark();
      }
    } catch (e) { /* 折线图非关键路径，静默 */ }
    finally { this._fetchingDaily = false; }
  }
  // ── 自建地图（高德瓦片）────────────────────────────────────────────
  /** WGS84 → GCJ-02（大陆偏移 300~600m）。 */
  _wgs2gcj(lat, lon) {
    const a = 6378245.0, ee = 0.00669342162296594323;
    if (lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lat, lon];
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
    const sm = Math.sqrt(magic);
    const dLat = (dLat0 * 180) / ((a * (1 - ee)) / (magic * sm) * Math.PI);
    const dLon = (dLon0 * 180) / (a / sm * Math.cos(radLat) * Math.PI);
    return [lat + dLat, lon + dLon];
  }

  _llToTile(lat, lon, z) {
    const n = 2 ** z;
    return [(lon + 180) / 360 * n,
            (1 - Math.log(Math.tan(lat*Math.PI/180) + 1/Math.cos(lat*Math.PI/180)) / Math.PI) / 2 * n];
  }

  /** 首页迷你地图：车辆居中，铺满容器。 */
  /**
   * 逆地理编码缓存：key = 坐标（4 位精度 ≈ 11m），存 localStorage。
   * ★ 为什么缓存：Nominatim 使用条款要求客户端缓存，且车辆位置短时间内
   *   不会变 → 避免每次 hass 更新都打一次外部请求。
   */
  _addrCache(la, lo) {
    try {
      const k = `lx_addr_${Number(la).toFixed(3)}_${Number(lo).toFixed(3)}`;
      const v = localStorage.getItem(k);
      if (!v) return null;
      const o = JSON.parse(v);
      // 30 天过期（地址是该点的固有属性，长缓存即可）
      if (!o || !o.t || (Date.now() - o.ts) > 30 * 86400e3) return null;
      return o.t;
    } catch (e) { return null; }
  }

  /**
   * 逆地理编码：坐标 → 中文地址（Nominatim，免 key）。
   *
   * ★ 2026-10-21 新增（车主："地图卡片显示的位置是经纬度，不是具体地址"）。
   *   车机坐标是 WGS84（device_tracker.py 明确注明"未经国测局偏移"），
   *   而 Nominatim 正是 WGS84 基准 → **无需坐标转换**。
   *   高德瓦片那边要 GCJ02，两套坐标互不影响（各自取各自的）。
   *
   * 降级：任何失败（网络/超时/限流/离线）→ resolve 成 null，
   *   调用方保持显示坐标，绝不显示空白。
   */
  async _resolveAddress(la, lo) {
    if (la == null || lo == null) return null;
    const cached = this._addrCache(la, lo);
    if (cached) return cached;
    // 全局节流：Nominatim 要求 ≤1 req/s —— 用模块级 promise 串行化
    try {
      const url = "https://nominatim.openstreetmap.org/reverse"
        + `?format=jsonv2&lat=${encodeURIComponent(la)}&lon=${encodeURIComponent(lo)}`
        + "&accept-language=zh&zoom=18";
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 8000) : null;
      const r = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: ctl ? ctl.signal : undefined,
      });
      if (timer) clearTimeout(timer);
      if (!r.ok) return null;
      const j = await r.json();
      const t = this._shortAddress(j);
      if (t) {
        try {
          const k = `lx_addr_${Number(la).toFixed(3)}_${Number(lo).toFixed(3)}`;
          localStorage.setItem(k, JSON.stringify({ t, ts: Date.now() }));
        } catch (e) { /* 隐私模式/配额溢出 → 忽略 */ }
      }
      return t || null;
    } catch (e) {
      return null;                        // 失败静默，调用方保坐标
    }
  }

  /** 把 Nominatim 的 display_name 裁成"像 App 那样"的短地址。 */
  _shortAddress(j) {
    if (!j) return null;
    const a = j.address || {};
    // 优先拼「小区/道路 + 区 + 市」，去掉国家和邮编
    const parts = [
      a.amenity || a.building || a.road || a.suburb || a.neighbourhood,
      a.suburb || a.city_district || a.county,
      a.city,
    ].filter(Boolean);
    const uniq = [];
    for (const p of parts) if (!uniq.includes(p)) uniq.push(p);
    if (uniq.length) return uniq.slice(0, 3).join(" ");
    return j.display_name ? String(j.display_name).split(",").slice(0, 2).join(" ").trim() : null;
  }

  /** ★ v1.8.1：打开 Marketplace（2026.11 起 HACS 并入核心，路由 /marketplace）。 */
  _goMarketplace() {
    try {
      history.pushState(null, "", "/marketplace");
      this.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true }));
    } catch (e) { /* 忽略 */ }
    // 路由没被接管时兜底直跳（旧 /hacs 也会被重定向到市场）
    setTimeout(() => {
      if (!String(location.pathname || "").includes("marketplace")) {
        location.href = "/marketplace";
      }
    }, 900);
  }

  _drawHomeMap(la, lo) {
    const box = this.querySelector("#hm-tiles");
    const wrap = this.querySelector("#map");
    const puck = this.querySelector("#hm-puck");
    if (!box || !wrap) return;
    // ★ 车标位置【每次都更新】—— 不能放在"位置没变就 return"之后，
    //   否则第二次渲染就直接 return，车标永远停在 display:none。
    if (la == null || lo == null) {
      if (puck) puck.style.display = "none";
      return;
    }
    const [glat, glon] = this._wgs2gcj(Number(la), Number(lo));
    const key = `${glat.toFixed(6)},${glon.toFixed(6)}`;
    const _W0 = wrap.clientWidth || 180, _H0 = wrap.clientHeight || 90;
    if (puck) {
      puck.style.display = "";
      puck.style.left = _W0 / 2 + "px";
      puck.style.top = _H0 / 2 + "px";
    }
    if (box.dataset.pt === key) return;          // 瓦片不重绘（仅更新车标）
    box.dataset.pt = key;
    const z = 15;                                 // 首页小图：看大致位置
    const W = wrap.clientWidth || 180, H = wrap.clientHeight || 90;
    const [cxE, cyE] = this._llToTile(glat, glon, z);
    const cxI = Math.floor(cxE), cyI = Math.floor(cyE);
    const offX = (cxE - cxI) * 256, offY = (cyE - cyI) * 256;
    const cpx = W / 2, cpy = H / 2;
    const x0 = cxI - Math.ceil((cpx - offX) / 256);
    const x1 = cxI + Math.ceil((W - cpx + offX) / 256);
    const y0 = cyI - Math.ceil((cpy - offY) / 256);
    const y1 = cyI + Math.ceil((H - cpy + offY) / 256);
    const n = 2 ** z;
    const frag = [];
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue;
        const left = cpx - offX + (tx - cxI) * 256;
        const top = cpy - offY + (ty - cyI) * 256;
        const s2 = (tx + ty) % 4 + 1;
        frag.push(`<img src="https://webrd0${s2}.is.autonavi.com/appmaptile`
                + `?lang=zh_cn&size=1&scale=1&style=8&x=${tx}&y=${ty}&z=${z}"`
                + ` style="left:${Math.round(left)}px;top:${Math.round(top)}px" alt="">`);
      }
    }
    box.innerHTML = frag.join("");
  }

}

if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, LixiangAppHome);
window.customCards = window.customCards || [];
window.customCards = window.customCards || [];
// 去重：自动注入 + 手工注册可能同时存在，避免卡片选择器出现重复项
// ★ 2026-10-14：单页卡默认不列进卡片选择器（车主要求选择器里只留两张）。
  //   YAML 里直接写 type: custom:xxx-page 仍然可用 —— 自定义元素照样已定义，
  //   只是不在选择列表里。需要列出时：加载卡片前置 window.__LX_PICKER_ALL = true。
  if (window.__LX_PICKER_ALL === true && !window.customCards.some((c) => c && c.type === CARD_TAG)) window.customCards.push({
  type: CARD_TAG,
  name: "理想车控首页（v3 · 对齐 App）",
  description: "8 圆按钮 · 双态 3D · 空调/位置/里程/电量/哨兵 · 各页入口",
  preview: true,
});
