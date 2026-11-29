const ph =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f1d3d9"/><text x="50" y="62" font-size="40" text-anchor="middle">&#10084;</text></svg>',
  );
const $ = (id) => document.getElementById(id);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function unroll() {
  const scroll = $("scroll");
  const paper = $("paper");
  const roll = $("rollB");
  scroll.classList.add("show");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dur = reduce ? 1 : 2800;
  const t0 = performance.now();

  (function frame(now) {
    const p = ease(Math.min(Math.max((now - t0) / dur, 0), 1));
    const H = paper.offsetHeight;
    paper.style.clipPath = `inset(${-40 * p}px -20px ${H * (1 - p) - 40 * p}px -20px)`;
    roll.style.top = `${H * p}px`;

    const limit = window.innerHeight - 70;
    const bottom = roll.getBoundingClientRect().bottom;
    if (bottom > limit) window.scrollBy(0, bottom - limit);

    if (p < 1) requestAnimationFrame(frame);
    else paper.style.clipPath = "none";
  })(t0);
}

const bgm = $("bgm");
const muteBtn = $("mute");
const VOLUME = 0.6;

function startMusic() {
  bgm.volume = 0;
  const p = bgm.play();
  if (p && p.catch) p.catch(() => {});
  muteBtn.hidden = false;
  let v = 0;
  const fade = setInterval(() => {
    if (bgm.muted) return;
    v = Math.min(v + 0.03, VOLUME);
    bgm.volume = v;
    if (v >= VOLUME) clearInterval(fade);
  }, 200);
}

muteBtn.onclick = () => {
  bgm.muted = !bgm.muted;
  muteBtn.textContent = bgm.muted ? "🔇" : "🔊";
  muteBtn.setAttribute("aria-label", bgm.muted ? "Unmute music" : "Mute music");
};

$("open").onclick = () => {
  $("envelope").classList.add("gone");
  startMusic();
  setTimeout(unroll, 400);
};

function loadable(src) {
  return new Promise((resolve) => {
    const i = new Image();
    i.onload = () => resolve(src);
    i.onerror = () => resolve(null);
    i.src = src;
  });
}

async function slideshow(img, delay = 0) {
  const checked = await Promise.all(
    img.dataset.photos.split(",").map((s) => loadable(s.trim())),
  );
  const list = checked.filter(Boolean).slice(0, 5);
  if (!list.length) {
    img.src = ph;
    return;
  }
  img.src = list[0];
  if (list.length < 2) return;

  let n = 0;
  setTimeout(
    () =>
      setInterval(() => {
        n = (n + 1) % list.length;
        img.classList.add("fade");
        setTimeout(() => {
          img.src = list[n];
          img.classList.remove("fade");
        }, 800);
      }, 3000),
    delay,
  );
}

document
  .querySelectorAll(".photo img")
  .forEach((img, i) => slideshow(img, i * 1000));

/* ===== ALBUM ===== */
const album = $("album");
const grid = $("grid");
const lightbox = $("lightbox");
const lbImg = $("lbImg");
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const T_ALBUM = REDUCED ? 0 : 420; // bilis ng pagbukas/pagsara ng album (ms)
const T_LB = REDUCED ? 0 : 400; // bilis ng paglaki/pagbalik ng picture (ms)
let albumList = null;
let thumbs = [];
let lbIndex = 0;
let lbOpen = false;
let navToken = 0;
let opener = null;
let albumTimer = null;
let lbTimer = null;

async function buildAlbum() {
  if (albumList) return;
  const checked = await Promise.all(ALBUM_PHOTOS.map(loadable));
  albumList = checked.filter(Boolean);
  grid.innerHTML = "";
  thumbs = [];
  albumList.forEach((src, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "thumb";
    b.setAttribute("aria-label", `Photo ${i + 1}`);
    const im = document.createElement("img");
    im.src = src;
    im.loading = "lazy";
    im.alt = "";
    b.appendChild(im);
    b.onclick = () => openLightbox(i);
    grid.appendChild(b);
    thumbs.push(b);
  });
}

/* --- album: lumalaki galing sa picture na pinindot, bumabalik doon pag sinara --- */
function setAlbumOrigin() {
  if (!opener) {
    album.style.transformOrigin = "50% 50%";
    return;
  }
  const b = opener.getBoundingClientRect();
  album.style.transformOrigin = `${b.left + b.width / 2}px ${b.top + b.height / 2}px`;
}

async function openAlbum(from) {
  await buildAlbum();
  clearTimeout(albumTimer);
  opener = from || null;
  setAlbumOrigin();
  album.hidden = false;
  album.offsetWidth; // reflow para gumana yung transition
  document.body.style.overflow = "hidden";
  album.classList.add("open");
}

function closeAlbum() {
  hideLightboxNow();
  setAlbumOrigin();
  album.classList.remove("open");
  document.body.style.overflow = "";
  clearTimeout(albumTimer);
  albumTimer = setTimeout(() => (album.hidden = true), T_ALBUM);
}

/* --- lightbox: smooth na lumalaki yung picture galing sa thumbnail --- */
function rectOf(el) {
  const b = el.getBoundingClientRect();
  return { left: b.left, top: b.top, width: b.width, height: b.height };
}

function setRect(r) {
  lbImg.style.left = r.left + "px";
  lbImg.style.top = r.top + "px";
  lbImg.style.width = r.width + "px";
  lbImg.style.height = r.height + "px";
}

function fitRect(nw, nh) {
  const vw = innerWidth;
  const vh = innerHeight;
  const s = Math.min((vw - 16) / nw, (vh - 128) / nh, 1);
  const w = nw * s;
  const h = nh * s;
  return { left: (vw - w) / 2, top: (vh - h) / 2, width: w, height: h };
}

function noAnim(fn) {
  lbImg.style.transition = "none";
  fn();
  lbImg.offsetWidth;
  lbImg.style.transition = "";
}

function setCount() {
  $("lbCount").textContent = `${lbIndex + 1} / ${albumList.length}`;
}

function openLightbox(i) {
  const thumb = thumbs[i];
  const timg = thumb.querySelector("img");
  clearTimeout(lbTimer);
  lbIndex = i;
  setCount();
  lbImg.style.opacity = 1;
  lbImg.src = albumList[i];
  lightbox.hidden = false;
  noAnim(() => setRect(rectOf(thumb))); // simula: kapareho ng thumbnail
  lightbox.offsetWidth;
  lbOpen = true;
  lightbox.classList.add("open");
  setRect(fitRect(timg.naturalWidth || 1, timg.naturalHeight || 1)); // dulo: full
}

function closeLightbox() {
  if (!lbOpen) return;
  lbOpen = false;
  navToken++;
  const thumb = thumbs[lbIndex];
  const tr = thumb.getBoundingClientRect();
  if (tr.top < 70 || tr.bottom > innerHeight) thumb.scrollIntoView({ block: "center" });
  lbImg.style.opacity = 1;
  lightbox.classList.remove("open");
  setRect(rectOf(thumb)); // bumabalik sa pwesto niya
  clearTimeout(lbTimer);
  lbTimer = setTimeout(() => (lightbox.hidden = true), T_LB);
}

function hideLightboxNow() {
  lbOpen = false;
  navToken++;
  clearTimeout(lbTimer);
  lightbox.classList.remove("open");
  lightbox.hidden = true;
}

function showLb(i) {
  const n = albumList.length;
  lbIndex = (i + n) % n;
  setCount();
  const src = albumList[lbIndex];
  const token = ++navToken;
  const im = new Image();
  im.src = src;
  lbImg.style.opacity = 0;
  const done = () => {
    if (token !== navToken || !lbOpen) return;
    noAnim(() => {
      lbImg.src = src;
      setRect(fitRect(im.naturalWidth || 1, im.naturalHeight || 1));
    });
    lbImg.style.opacity = 1;
  };
  setTimeout(() => (im.decode ? im.decode().catch(() => {}).then(done) : done()), 120);
}

document.querySelectorAll(".photo, .strip").forEach((fig) => {
  fig.onclick = () => openAlbum(fig);
  fig.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openAlbum(fig);
    }
  };
});
$("albumClose").onclick = closeAlbum;
$("lbClose").onclick = closeLightbox;
$("lbPrev").onclick = () => showLb(lbIndex - 1);
$("lbNext").onclick = () => showLb(lbIndex + 1);
lightbox.onclick = (e) => {
  if (e.target === lightbox) closeLightbox();
};

document.addEventListener("keydown", (e) => {
  if (lbOpen) {
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") showLb(lbIndex - 1);
    if (e.key === "ArrowRight") showLb(lbIndex + 1);
  } else if (!album.hidden && e.key === "Escape") closeAlbum();
});

let touchX = null;
lightbox.addEventListener("touchstart", (e) => (touchX = e.touches[0].clientX), {
  passive: true,
});
lightbox.addEventListener("touchend", (e) => {
  if (touchX === null || !lbOpen) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 50) showLb(lbIndex + (dx < 0 ? 1 : -1));
  touchX = null;
});
