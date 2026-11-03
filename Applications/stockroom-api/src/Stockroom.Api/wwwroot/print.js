// Draws each gift card at print resolution (letter, 300 dpi = 2550 × 3300 px) on top of the
// card background exported from gift_card.psd (logo, WEST LOS ANGELES, GIFT CARD), then shows
// them as images so printing doesn't depend on the browser's "background graphics" setting.
const W = 2550, H = 3300;
// The amount sits in the box between WEST LOS ANGELES and GIFT CARD, centered on this point.
const AMOUNT_MIDDLE = 2050, AMOUNT_CENTER = W / 2, AMOUNT_MAX_W = 1880, CAP = 0.27;
const FOOT_X = 228;
const DOLLAR = 0.75;   // "$" size relative to the digits, as in the PSD
const FOOT_FONT = `"Century Gothic", "Questrial", "Futura", sans-serif`;
const FOOTER = [   // [text, px size, baseline] — matches the PSD's footer layer
  ["Big Frog Custom T-Shirts & More of West LA", 46, 3024],
  ["11870 Santa Monica Blvd, Suite 105, Los Angeles, CA 90025", 46, 3079],
  ["(310) 596-5244 | westla@bigfrog.com", 46, 3134],
  ["Redeemable in-store only at this location. Not valid online or at other Big Frog locations. No cash value except where required by law.", 33, 3175],
  ["Does not expire. Not refundable; lost or stolen cards are not replaced. Present this card at time of purchase.", 33, 3215],
];

const $ = (id) => document.getElementById(id);
const amountText = (cents) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

function loadImage(src) {
  return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("Couldn't load " + src)); i.src = src; });
}

async function fetchCard(id) {
  const r = await fetch("/api/giftcards/" + id);
  if (r.status === 401) { location.href = "/signin?returnUrl=" + encodeURIComponent(location.pathname + location.search); throw new Error("Signing in…"); }
  if (!r.ok) throw new Error(`Card ${id} not found.`);
  return (await r.json()).card;
}

// Gold lettering: brown shadow for depth, dark outline, then a light-to-dark gold fill.
function goldText(ctx, text, x, y, size) {
  ctx.font = `400 ${size}px Cinzel, "Trajan Pro", Georgia, serif`;
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.lineJoin = "round";
  const top = y - size * 0.72;
  const g = ctx.createLinearGradient(0, top, 0, y);
  g.addColorStop(0, "#fff7c2"); g.addColorStop(0.18, "#f7d940"); g.addColorStop(0.5, "#d9a400");
  g.addColorStop(0.7, "#f4d35a"); g.addColorStop(1, "#9c6200");
  ctx.fillStyle = "#5b2f0d"; ctx.fillText(text, x + size * 0.018, y + size * 0.014);
  ctx.strokeStyle = "#5b2f0d"; ctx.lineWidth = size * 0.016; ctx.strokeText(text, x, y);
  ctx.fillStyle = g; ctx.fillText(text, x, y);
}

function drawAmount(ctx, cents) {
  const digits = amountText(cents);
  let big = 1400;
  const measure = () => {
    ctx.font = `400 ${big}px Cinzel, "Trajan Pro", Georgia, serif`; const dw = ctx.measureText(digits).width;
    ctx.font = `400 ${big * DOLLAR}px Cinzel, "Trajan Pro", Georgia, serif`; const sw = ctx.measureText("$").width;
    return { dw, sw, gap: big * 0.02 };
  };
  let m = measure();
  while (m.sw + m.gap + m.dw > AMOUNT_MAX_W && big > 300) { big -= 20; m = measure(); }
  const x0 = AMOUNT_CENTER - (m.sw + m.gap + m.dw) / 2;
  const AMOUNT_BASELINE = AMOUNT_MIDDLE + big * CAP;   // shorter amounts shrink around the middle, not down to the baseline
  goldText(ctx, "$", x0, AMOUNT_BASELINE + big * 0.03, big * DOLLAR);
  goldText(ctx, digits, x0 + m.sw + m.gap, AMOUNT_BASELINE, big);
}

function drawFooter(ctx, code) {
  ctx.fillStyle = "#000"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  for (const [text, size, y] of FOOTER) { ctx.font = `${size}px ${FOOT_FONT}`; ctx.fillText(text, FOOT_X, y, W - FOOT_X - 60); }
  ctx.font = `42px ${FOOT_FONT}`; ctx.fillText(code, FOOT_X, 3262);
}

async function render(card, bg) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.drawImage(bg, 0, 0, W, H);
  drawAmount(ctx, card.initialCents);
  drawFooter(ctx, card.code);
  const blob = await new Promise(ok => c.toBlob(ok, "image/png"));
  return { card, url: URL.createObjectURL(blob) };
}

async function main() {
  const ids = (new URLSearchParams(location.search).get("ids") || "").split(",").map(Number).filter(n => n > 0);
  if (!ids.length) { $("info").textContent = "No cards selected."; return; }
  try {
    const [bg, cards] = await Promise.all([
      loadImage("/img/giftcard-template.png"),
      Promise.all(ids.map(fetchCard)),
      document.fonts.load(`400 100px Cinzel`), document.fonts.load(`40px Questrial`),
    ]);
    const out = [];
    for (const card of cards) out.push(await render(card, bg));
    $("pages").innerHTML = out.map(o => `<div class="page"><img src="${o.url}" alt="Gift card ${o.card.code}"></div>`).join("");
    const voided = cards.filter(c => c.status === "Void").length;
    $("info").textContent = `${cards.length} card${cards.length === 1 ? "" : "s"} · one per letter page` + (voided ? ` · ${voided} VOID — don't hand out` : "");
    $("print").disabled = false; $("dl").disabled = false;
    $("print").onclick = () => window.print();
    $("dl").onclick = () => out.forEach(o => {
      const a = document.createElement("a"); a.href = o.url; a.download = `giftcard-${o.card.code}.png`; a.click();
    });
  } catch (e) {
    $("info").textContent = e.message;
    $("pages").innerHTML = `<div class="msg">${e.message}</div>`;
  }
}
main();
