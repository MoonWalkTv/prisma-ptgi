(function () {
  const BASE = document.currentScript.src.replace(/[^/]*$/, "");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, root = document.documentElement, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const scenes = [
    { id: "noon", title: "Midday", tag: "Village · 12:00", text: "Blue sky with volumetric cumulus and cirrus, soft shadows, water reflecting the village." },
    { id: "sunset", title: "Sunset", tag: "Village · 18:36", text: "A golden sun, light rays between the houses and warm reflections on the water instead of an orange square." },
    { id: "night", title: "Night", tag: "Village · 00:00", text: "Real darkness, stars, and torches warming the house fronts." },
    { id: "rain", title: "Rain", tag: "Village · storm", text: "Overcast sky, light distance fog and water mirroring the grey clouds." },
    { id: "cherry", title: "Cherry grove", tag: "Cherry grove · sunset", text: "Backlit trees with volumetric light rays filtering through." },
    { id: "jungle", title: "Jungle river", tag: "Jungle · midday", text: "Clear water by the bank, waves reflecting the sky and clouds." },
    { id: "coast", title: "Coastline", tag: "Mangrove swamp · morning", text: "Islands, beaches and turquoise water seen from above." },
    { id: "badlands", title: "Badlands", tag: "Badlands · afternoon", text: "Terracotta terraces with crisp shadows and distant haze." },
    { id: "peaks", title: "Snowy peaks", tag: "Jagged peaks · morning", text: "Snow that no longer blows out to white, a haloed sun and green meadows below." },
    { id: "desert", title: "Desert", tag: "Desert · afternoon", text: "Warm sand, tree shadows and a sky full of clouds." },
    { id: "warmocean", title: "Warm ocean", tag: "Warm ocean · midday", text: "Water color follows the biome: clear turquoise and a trail of sunlight on the waves." },
    { id: "warmshore", title: "Turquoise shore", tag: "Warm ocean · midday", text: "Shallow water showing the bottom, deep blue where it drops off." }
  ];

  // ---- the world behind the page
  const canvas = $("#world"), clock = $(".clock"), pause = $("#pause");
  let still = reduce; try { still = reduce || localStorage.getItem("prisma-bg") === "off"; } catch (e) {}
  const envs = $$("[data-env]");
  const swap = $(".switch"), show3 = hide => [clock, $(".cue"), swap].forEach(x => { if (x) x.hidden = hide; });
  const world = window.PrismaWorld && PrismaWorld(canvas, { env: "dawn", still, clock: 2, ready() { canvas.classList.add("on"); show3(false); }, weak() { root.classList.add("paused"); swap.textContent = "Play the background"; pause.setAttribute("aria-label", "Play the background"); }, fail() { canvas.classList.remove("on"); show3(true); } });
  window.prismaWorld = world;
  const setPause = off => { swap.textContent = off ? "Play the background" : "Pause the background"; root.classList.toggle("paused", off); pause.setAttribute("aria-label", off ? "Play the background" : "Pause the background"); if (world) world.play(!off); };
  setPause(still);
  [pause, swap].forEach(b => b.addEventListener("click", () => { const off = !root.classList.contains("paused"); setPause(off); try { localStorage.setItem("prisma-bg", off ? "off" : "on"); } catch (e) {} }));

  // ---- headings arrive word by word, lists row by row
  $$(".words").forEach(h => { let n = 0; h.innerHTML = h.textContent.trim().split(/\s+/).map(w => '<span class="w" style="--n:' + n++ + '">' + w + "</span>").join(" "); });
  $$(".meta, .steps, .chan, .sheet tbody").forEach(l => { l.classList.add("rows"); [...l.children].forEach((c, i) => c.style.setProperty("--n", i)); });
  const count = el => { const to = +el.textContent, t0 = performance.now(); (function step(t) { const k = Math.min(1, Math.max(0, t - t0) / 1300); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 4))); if (k < 1) requestAnimationFrame(step); })(t0); };
  const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); e.target.classList.add("in"); e.target.querySelectorAll(":scope > [data-in=light]").forEach(f => f.classList.add("in")); if (!reduce) (e.target.matches("[data-count]") ? [e.target] : []).forEach(count); }), { rootMargin: "0px 0px -9% 0px", threshold: .06 });
  $$("[data-in]:not([data-in=light]), .duo, .words, .rows, [data-count]").forEach(el => io.observe(el));

  // the strip moves sideways, so its pictures load together shortly before it arrives
  if ($(".film")) new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); $$(".reel img").forEach(i => i.loading = "eager"); } }, { rootMargin: "1600px 0px" }).observe($(".film"));

  // ---- everything tied to the scroll position
  const bar = $(".bar"), film = $(".film"), reel = $(".reel"), grow = $$("[data-grow]"), leave = $$(".leave"), orb = $(".orb"), time = $("#time");
  const tint = $("meta[name=theme-color]"), TINT = { dawn: "#3b333f", noon: "#38465a", late: "#444650", sunset: "#523746", night: "#171a2c", aurora: "#0e1524", nether: "#3a0f0e" };
  let env = "", lastY = scrollY, queued = false, travel = 0;
  const clamp = v => Math.max(0, Math.min(1, v));
  function layout() {
    const native = reduce || innerWidth <= 900 || innerHeight < 560; if (film) { film.classList.toggle("native", native);
    film.style.setProperty("--len", native ? "0px" : Math.max(0, reel.scrollWidth - innerWidth) + "px"); } tick();
  }
  function tick() {
    queued = false; const vh = innerHeight, y = scrollY;
    let now = envs[0]; for (const s of envs) if (s.getBoundingClientRect().top < vh * .58) now = s;
    if (now.dataset.env !== env) { env = now.dataset.env; root.dataset.env = env; tint.content = TINT[env]; if (world) world.env(env); }
    if (time.textContent !== now.dataset.time) { time.textContent = now.dataset.time; const [h, m] = now.dataset.time.split(":"), hour = +h + (+m || 0) / 60;
      const k = isNaN(hour) ? .5 : hour >= 6 && hour < 19 ? (hour - 6) / 13 : ((hour + 5) % 24) / 11, a = Math.PI * (1 - k); orb.style.transform = "translate(" + Math.cos(a) * 30 + "px," + -Math.sin(a) * 30 + "px)"; }
    travel += Math.abs(y - lastY) * .006; if (world) world.travel(travel);
    bar.classList.toggle("solid", y > vh * .6); if (Math.abs(y - lastY) > 6) bar.classList.toggle("away", y > lastY && y > vh * .8);
    lastY = y;
    if (reduce) return;
    grow.forEach(g => { const r = g.getBoundingClientRect(); if (g.dataset.grow === "line") { const p = clamp((vh * .66 - r.top) / r.height); g.style.setProperty("--p", p); [...g.children].forEach(li => { const q = li.getBoundingClientRect(); li.classList.toggle("hit", q.top + q.height / 2 < r.top + p * r.height + 4); }); } else g.style.setProperty("--p", clamp(1.42 - (r.top - vh * .12) / (vh * .8))); });
    leave.forEach(l => { const b = l.getBoundingClientRect().bottom; if (b < -200 || b > vh * 1.3) { if (l.style.opacity) l.style.opacity = l.style.transform = ""; return; } const k = clamp((vh * .34 - b) / (vh * .3)); l.style.opacity = k ? 1 - k : ""; l.style.transform = k ? "translateY(" + -k * 50 + "px) scale(" + (1 - k * .07) + ")" : ""; });
    if (film && !film.classList.contains("native")) { const r = film.getBoundingClientRect(); reel.style.transform = "translateX(" + -clamp(-r.top / (r.height - vh)) * (reel.scrollWidth - innerWidth) + "px)"; }
  }
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(tick); } }, { passive: true });
  addEventListener("resize", layout); addEventListener("load", layout); layout();

  // panels catch the light where the pointer is
  document.addEventListener("pointermove", e => { const l = e.target.closest && e.target.closest(".lit"); if (!l) return; const r = l.getBoundingClientRect(); l.style.setProperty("--mx", e.clientX - r.left + "px"); l.style.setProperty("--my", e.clientY - r.top + "px"); }, { passive: true });

  function bindCompare(el, demo) {
    const range = el.querySelector("input");
    let touched = false;
    const set = v => { el.style.setProperty("--pos", v + "%"); range.value = v; };
    const at = e => set(Math.max(0, Math.min(100, e.offsetX / el.clientWidth * 100)));
    range.addEventListener("input", () => { touched = true; el.style.setProperty("--pos", range.value + "%"); });
    // a finger moves the line only when it goes sideways: up and down still scrolls the page
    let down = null;
    el.addEventListener("pointerdown", e => { if (e.button) return; touched = true; down = { x: e.clientX, y: e.clientY, on: e.pointerType !== "touch" }; if (down.on) { e.preventDefault(); range.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId); at(e); } });
    el.addEventListener("pointermove", e => { if (!down) return; if (!down.on && Math.abs(e.clientX - down.x) > 5 && Math.abs(e.clientX - down.x) > Math.abs(e.clientY - down.y)) { down.on = true; el.setPointerCapture(e.pointerId); } if (down.on) at(e); });
    el.addEventListener("pointerup", e => { if (down && !down.on && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) at(e); down = null; });
    el.addEventListener("pointercancel", () => down = null);
    if (!demo || reduce) return;
    // one slow sweep the first time the main comparison is seen, to show that the line moves
    new IntersectionObserver((es, io) => {
      if (!es[0].isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      requestAnimationFrame(function step(t) {
        if (touched) return;
        const k = Math.max(0, Math.min(1, (t - t0) / 2600));
        set(50 + Math.sin(k * Math.PI * 2) * 30 * (1 - k));
        if (k < 1) requestAnimationFrame(step);
      });
    }, { threshold: .5 }).observe(el);
  }
  const cmp = document.getElementById("cmp");
  document.querySelectorAll(".compare").forEach(c => bindCompare(c, c === cmp));

  // scene list
  const list = document.getElementById("scenes"), V = document.getElementById("cmpV"), P = document.getElementById("cmpP");
  const cache = {};
  const load = src => cache[src] || (cache[src] = new Promise(r => { const im = new Image(); im.onload = im.onerror = r; im.src = src; }));
  let current = 0;
  if (list) scenes.forEach((s, i) => {
    const b = document.createElement("button");
    b.className = "scene"; b.type = "button"; b.setAttribute("aria-pressed", i === 0);
    b.innerHTML = '<img src="' + BASE + 'img/thumb/' + s.id + '.jpg" alt="" width="92" height="56">' + s.title;
    b.addEventListener("click", () => show(i));
    list.appendChild(b);
  });
  async function show(i) {
    const s = scenes[i], v = BASE + "img/" + s.id + "-v.jpg", p = BASE + "img/" + s.id + "-p.jpg";
    current = i;
    [...list.children].forEach((c, k) => c.setAttribute("aria-pressed", k === i));
    cmp.classList.add("fading");
    await Promise.all([load(v), load(p)]);
    if (current !== i) return; // another scene was picked while this one was loading
    V.src = v; P.src = p;
    V.alt = s.title + " in vanilla Minecraft"; P.alt = s.title + " with Prisma PTGI";
    document.getElementById("sceneTag").textContent = s.tag;
    document.getElementById("sceneText").textContent = s.text;
    cmp.classList.remove("fading");
  }
  if (list) list.addEventListener("keydown", e => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (current + d + scenes.length) % scenes.length;
    show(n); list.children[n].focus();
  });

  if ($(".more")) $(".more").addEventListener("click", e => { e.target.closest(".sheet-box").classList.add("open"); e.target.setAttribute("aria-expanded", true); $("#sheet tr:nth-child(5) th").focus({ preventScroll: true }); });

  const menu = $(".menu");
  menu.addEventListener("click", e => { if (e.target.closest("a")) menu.open = false; });
  document.addEventListener("click", e => { if (!menu.contains(e.target)) menu.open = false; });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && menu.open) { menu.open = false; menu.firstElementChild.focus(); } });

  // ---- picture sequences: the pictures of one update, one after the other. The bar of the current
  // picture is a CSS animation: when it ends the next one comes, so reduced motion means no autoplay.
  document.querySelectorAll(".seq").forEach(seq => {
    const figs = [...seq.querySelectorAll("figure")], nav = document.createElement("div");
    let at = 0;
    const show = i => {
      at = (i + figs.length) % figs.length;
      figs.forEach((f, n) => { f.classList.toggle("cur", n === at); f.setAttribute("aria-hidden", n !== at); });
      steps.forEach((b, n) => { b.classList.toggle("done", n < at); b.setAttribute("aria-current", n === at); });
      figs[(at + 1) % figs.length].querySelector("img").loading = "eager";
    };
    nav.className = "seq-nav";
    const steps = figs.map((f, n) => {
      const b = document.createElement("button");
      b.type = "button"; b.innerHTML = "<i></i><span></span>"; b.lastChild.textContent = f.querySelector("figcaption").textContent;
      b.addEventListener("click", () => show(n));
      b.addEventListener("animationend", () => show(at + 1));
      nav.append(b); return b;
    });
    const stop = document.createElement("button");
    stop.type = "button"; stop.className = "seq-stop"; stop.setAttribute("aria-label", "Pause the pictures"); stop.setAttribute("aria-pressed", false);
    stop.addEventListener("click", () => stop.setAttribute("aria-pressed", seq.classList.toggle("paused")));
    nav.append(stop); seq.append(nav); seq.classList.add("on");
    seq.addEventListener("keydown", e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { show(at + d); steps[at].focus(); e.preventDefault(); } });
    let x = null;
    seq.addEventListener("pointerdown", e => { x = e.target.closest("button") ? null : e.clientX; });
    seq.addEventListener("pointerup", e => { if (x !== null && Math.abs(e.clientX - x) > 40) show(at + (e.clientX < x ? 1 : -1)); x = null; });
    new IntersectionObserver(es => seq.classList.toggle("see", es[es.length - 1].isIntersecting), { threshold: .4 }).observe(seq);
    show(0);
  });

  const tabs = [...document.querySelectorAll(".ver-tab")];
  const pick = t => tabs.forEach(x => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute("aria-controls")).hidden = !on; });
  tabs.forEach((t, i) => {
    t.tabIndex = i ? -1 : 0;
    t.addEventListener("click", () => pick(t));
    t.addEventListener("keydown", e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; pick(n); n.focus(); e.preventDefault(); }
    });
  });
})();
