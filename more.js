// Background world and entrances for the textures and mod pages.
(function () {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || (() => { try { return localStorage.getItem("prisma-bg") === "off"; } catch (e) { return false; } })();
  const canvas = document.getElementById("world");
  if (window.PrismaWorld) PrismaWorld(canvas, { env: document.body.dataset.sky, still, clock: 2, ready() { canvas.classList.add("on"); }, fail() { canvas.classList.remove("on"); } });
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .06 });
  document.querySelectorAll("[data-in]").forEach(el => io.observe(el));
})();
