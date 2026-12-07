{
  // Colle ici l'URL de ton application Web Google Apps Script (voir README).
  // Laisse vide pour le mode essai (réponses stockées dans le navigateur).
  const CONFIG = {
    endpoint: "",
    maxGuests: 8,
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const NS = "http://www.w3.org/2000/svg";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // téléphones et tablettes : version allégée (pas de filtre de tremblement sur la grande scène,
  // caméra déplacée par la carte graphique au lieu de redessiner le dessin à chaque image)
  const lite = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
  if (lite) document.documentElement.classList.add("lite");
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  /* ---------- trait qui « bouillonne » : on change le grain toutes les 130 ms ---------- */
  if (!reduce) {
    const boils = $$(".boil");
    let f = 0;
    setInterval(() => {
      if (document.hidden) return;
      f = (f + 1) % 3;
      boils.forEach((b) => b.setAttribute("seed", String(f + 1)));
    }, 130);
  }

  /* ---------- dessin de la fête : zones animées + apparition coup de pinceau ---------- */
  const fete = $(".fete");
  if (fete) {
    // zones en unités du dessin (547 × 555) : un tracé entièrement dedans bouge avec la zone
    const ZONES = [
      ["z-ball", 246, 0, 390, 128],
      ["z-splash", 444, 50, 526, 150],
      ["z-martini", 282, 168, 340, 265],
      ["z-wine", 312, 258, 370, 326],
      ["z-bottle", 334, 388, 410, 555],
      ["z-fork", 160, 176, 204, 244],
    ];
    const inZone = (b) => ZONES.find(([, x1, y1, x2, y2]) => b.x >= x1 && b.y >= y1 && b.x + b.width <= x2 && b.y + b.height <= y2);
    // l'export Illustrator fusionne plusieurs objets dans un même tracé : on sort
    // dans un tracé à part les sous-tracés (chacun commence par « M ») d'une zone
    const probe = document.createElementNS(NS, "path");
    fete.querySelector("g").append(probe);
    fete.querySelectorAll("path").forEach((el) => {
      if (el.closest(".extras")) return;
      const subs = (el.getAttribute("d") || "").split(/(?=M)/).filter((s) => s.trim());
      if (subs.length < 2) return;
      // un sous-tracé contenu dans un autre est son « trou » (ou un détail posé dessus) :
      // il doit rester avec son contour, sinon le contour se remplit en plein
      const boxes = subs.map((d) => { probe.setAttribute("d", d); const b = probe.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
      const inside = (a, b) => a !== b && a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5 && a.w * a.h <= b.w * b.h;
      const parent = boxes.map((a) => {
        let best = -1;
        boxes.forEach((b, k) => { if (inside(a, b) && (best < 0 || b.w * b.h < boxes[best].w * boxes[best].h)) best = k; });
        return best;
      });
      const root = (i) => { let r = i, n = 0; while (parent[r] >= 0 && n++ < 50) r = parent[r]; return r; };
      const zoneOf = boxes.map((b, i) => (parent[i] < 0 ? inZone(b) : null));
      const byZone = new Map();
      const rest = [];
      subs.forEach((d, i) => {
        const z = zoneOf[root(i)];
        if (z) { if (!byZone.has(z[0])) byZone.set(z[0], []); byZone.get(z[0]).push(d); }
        else rest.push(d);
      });
      if (!byZone.size) return;
      byZone.forEach((ds) => {
        const np = el.cloneNode(false);
        np.setAttribute("d", ds.join(""));
        el.after(np);
      });
      if (rest.length) el.setAttribute("d", rest.join(""));
      else el.remove();
    });
    probe.remove();

    const shapes = [...fete.querySelectorAll("path, polygon, rect, circle, ellipse")];
    shapes.forEach((el) => {
      let b;
      try { b = el.getBBox(); } catch { return; }
      if (!el.closest(".extras")) {
        const z = inZone(b);
        if (z) el.classList.add("zone", z[0]);
      }
      el.dataset.c = String(Math.hypot(b.x + b.width / 2 - 274, b.y + b.height / 2 - 300));
    });

    // verres tenus en main : le verre, la main et le bras sont dessinés d'un même trait.
    // On isole la main et le verre avec un masque aux bords flous : la partie qui bouge
    // se fond dans le bras immobile, sans cassure nette du trait au poignet.
    // [classe, contour (points x y en unités du dessin)]
    const HANDS = [
      ["h-raise", "440 30 565 30 565 140 440 140"],
      ["h-martini", "286 160 328 160 328 200 318 226 312 240 304 256 276 262 276 172 286 170"],
      ["h-wine", "304 256 366 250 366 281 346 290 358 299 358 326 320 326 318 296 306 274 303 262"],
    ];
    const layer = fete.querySelector("g[filter]");
    const defs = fete.querySelector("defs") || fete.insertBefore(document.createElementNS(NS, "defs"), fete.firstChild);
    const mk = (tag, attrs, parent) => {
      const e = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      (parent || defs).append(e);
      return e;
    };
    const FEATHER = 2.5;
    const cut = new Map(); // tracé d'origine -> contours à retirer
    const groups = HANDS.map(([cls, poly]) => {
      const pts = poly.split(" ").map(Number);
      const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
      const x1 = Math.min(...xs), y1 = Math.min(...ys), x2 = Math.max(...xs), y2 = Math.max(...ys);
      const r = "M" + pts.join(" ").replace(/(\S+ \S+) /g, "$1 L") + "z";
      const area = { filterUnits: "userSpaceOnUse", x: x1 - 15, y: y1 - 15, width: x2 - x1 + 30, height: y2 - y1 + 30 };
      // partie qui bouge : contour flou, un peu débordant
      const fin = mk("filter", { id: cls + "-fi", ...area });
      mk("feGaussianBlur", { stdDeviation: FEATHER }, fin);
      const tin = mk("feComponentTransfer", {}, fin);
      mk("feFuncA", { type: "linear", slope: 1.6, intercept: 0 }, tin);
      // trou dans le dessin immobile : un peu plus petit que le contour
      const fout = mk("filter", { id: cls + "-fo", ...area });
      mk("feGaussianBlur", { stdDeviation: FEATHER }, fout);
      const tout = mk("feComponentTransfer", {}, fout);
      mk("feFuncA", { type: "linear", slope: 8, intercept: -6 }, tout);
      const m = mk("mask", { id: cls + "-in", maskUnits: "userSpaceOnUse", x: -100, y: -100, width: 800, height: 800 });
      mk("path", { d: r, style: "fill:#fff;opacity:1;animation:none", filter: `url(#${cls}-fi)` }, m);
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "hand " + cls);
      const pad = FEATHER * 3;
      [...layer.querySelectorAll("path, polygon")].forEach((el) => {
        if (el.closest(".extras, .hand")) return;
        const b = el.getBBox();
        if (b.x > x2 + pad || b.y > y2 + pad || b.x + b.width < x1 - pad || b.y + b.height < y1 - pad) return;
        const copy = el.cloneNode(false);
        copy.setAttribute("mask", `url(#${cls}-in)`);
        copy.classList.remove("z-martini", "z-wine");
        if (!copy.classList.contains("z-splash")) copy.classList.remove("zone");
        g.append(copy);
        shapes.push(copy);
        if (!cut.has(el)) cut.set(el, []);
        cut.get(el).push([r, cls]);
      });
      return g;
    });
    let n = 0;
    cut.forEach((holes, el) => {
      const m = mk("mask", { id: "hand-out-" + n, maskUnits: "userSpaceOnUse", x: -100, y: -100, width: 800, height: 800 });
      mk("rect", { x: -100, y: -100, width: 800, height: 800, style: "fill:#fff;opacity:1;animation:none" }, m);
      holes.forEach(([r, cls]) => mk("path", { d: r, style: "fill:#000;opacity:1;animation:none", filter: `url(#${cls}-fo)` }, m));
      el.setAttribute("mask", `url(#hand-out-${n++})`);
    });    groups.forEach((g) => layer.append(g));
    if (lite) layer.removeAttribute("filter");
    if (!reduce) {
      // apparition : du centre vers les bords, image par image
      const max = Math.max(...shapes.map((el) => +el.dataset.c || 0), 1);
      shapes.forEach((el) => el.style.setProperty("--d", (((+el.dataset.c || max) / max) * 1.8).toFixed(2) + "s"));
      // le dessin attend qu'on passe la porte pour se tracer
      fete.classList.add("reveal", "wait");
    }
  }

  /* ---------- les grands titres s'écrivent au pinceau ---------- */
  // Pour chaque lettre, on retrouve la « ligne du milieu » du trait de pinceau
  // (squelette de la lettre), dans l'ordre où on l'écrirait. Un masque suit ce
  // chemin à vitesse de main : la lettre apparaît comme si le pinceau la traçait.
  const inkEls = $$(".cap .brush, .gate-t");
  const GLYPH = 150; // taille de calcul, en pixels

  function brushPath(ch) {
    const W = Math.ceil(GLYPH * 1.9), H = Math.ceil(GLYPH * 1.9);
    const ox = Math.round(GLYPH * 0.45), oy = Math.round(GLYPH * 1.3);
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.font = `${GLYPH}px "Mr Dafoe"`;
    cx.fillText(ch, ox, oy);
    const px = cx.getImageData(0, 0, W, H).data;
    const N = W * H, ink = new Uint8Array(N);
    for (let i = 0; i < N; i++) ink[i] = px[i * 4 + 3] > 110 ? 1 : 0;

    // distance au bord (chanfrein 3-4) : sert à connaître l'épaisseur du pinceau
    const dist = new Float32Array(N);
    for (let i = 0; i < N; i++) dist[i] = ink[i] ? 1e9 : 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (!ink[i]) continue;
      dist[i] = Math.min(dist[i], dist[i - 1] + 3, dist[i - W] + 3, dist[i - W - 1] + 4, dist[i - W + 1] + 4);
    }
    for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) {
      const i = y * W + x; if (!ink[i]) continue;
      dist[i] = Math.min(dist[i], dist[i + 1] + 3, dist[i + W] + 3, dist[i + W + 1] + 4, dist[i + W - 1] + 4);
    }

    // amincissement (Zhang-Suen) : il ne reste que la ligne du milieu
    const sk = ink.slice();
    const nb = (i) => [sk[i - W], sk[i - W + 1], sk[i + 1], sk[i + W + 1], sk[i + W], sk[i + W - 1], sk[i - 1], sk[i - W - 1]];
    let changed = true;
    while (changed) {
      changed = false;
      for (let pass = 0; pass < 2; pass++) {
        const del = [];
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          const i = y * W + x; if (!sk[i]) continue;
          const p = nb(i);
          const B = p[0] + p[1] + p[2] + p[3] + p[4] + p[5] + p[6] + p[7];
          if (B < 2 || B > 6) continue;
          let A = 0;
          for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
          if (A !== 1) continue;
          if (pass === 0 ? (p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) : (p[0] * p[2] * p[6] || p[0] * p[4] * p[6])) continue;
          del.push(i);
        }
        if (del.length) { changed = true; del.forEach((i) => (sk[i] = 0)); }
      }
    }

    // on suit le squelette pour en faire des traits ordonnés, comme une main qui écrit
    const pts = [];
    for (let i = 0; i < N; i++) if (sk[i]) pts.push(i);
    if (!pts.length) return null;
    const seen = new Uint8Array(N);
    const OFF = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1];
    const deg = (i) => OFF.reduce((n, o) => n + sk[i + o], 0);
    const free = (i) => OFF.filter((o) => sk[i + o] && !seen[i + o]).map((o) => i + o);
    const touched = (i) => OFF.find((o) => sk[i + o] && seen[i + o]);
    const strokes = [];
    let pen = null, left = pts.length;
    while (left > 0) {
      const todo = pts.filter((i) => !seen[i]);
      left = todo.length;
      if (!left) break;
      const xy = (i) => [i % W, (i / W) | 0];
      const far = (i) => { if (!pen) { const [x, y] = xy(i); return x + y * 0.7; } const [x, y] = xy(i); return Math.hypot(x - pen[0], y - pen[1]); };
      const ends = todo.filter((i) => deg(i) <= 1);
      const branch = pen ? todo.filter((i) => touched(i) !== undefined) : [];
      const pool = branch.length ? branch : ends.length ? ends : todo;
      let start = pool[0];
      pool.forEach((i) => { if (far(i) < far(start)) start = i; });
      const line = [];
      const t = touched(start);
      if (t !== undefined) line.push(start + t);
      let cur = start, dir = null;
      while (cur !== undefined) {
        seen[cur] = 1; line.push(cur);
        const nx = free(cur);
        if (!nx.length) break;
        let best = nx[0];
        if (nx.length > 1 && dir) {
          const [x0, y0] = xy(cur);
          let bs = -2;
          nx.forEach((n) => { const [x1, y1] = xy(n); const dx = x1 - x0, dy = y1 - y0; const s = (dx * dir[0] + dy * dir[1]) / Math.hypot(dx, dy); if (s > bs) { bs = s; best = n; } });
        }
        const back = line[Math.max(0, line.length - 4)];
        const [bx, by] = xy(back), [bx2, by2] = xy(best);
        dir = [bx2 - bx, by2 - by]; const m = Math.hypot(dir[0], dir[1]) || 1; dir = [dir[0] / m, dir[1] / m];
        cur = best;
      }
      // un trait minuscule accroché ailleurs = un défaut du squelette, on l'ignore
      let w = 0; line.forEach((i) => { w = Math.max(w, dist[i]); });
      const p = line.map(xy);
      // lissage léger
      const sm = p.map((q, k) => {
        if (k === 0 || k === p.length - 1) return q;
        const a = p[k - 1], c = p[k + 1];
        return [(a[0] + q[0] * 2 + c[0]) / 4, (a[1] + q[1] * 2 + c[1]) / 4];
      }).filter((q, k, arr) => k === 0 || k === arr.length - 1 || k % 2 === 0);
      if (sm.length === 1) sm.push([sm[0][0] + 0.5, sm[0][1] + 0.5]);
      let len = 0; for (let k = 1; k < sm.length; k++) len += Math.hypot(sm[k][0] - sm[k - 1][0], sm[k][1] - sm[k - 1][1]);
      if (t !== undefined && len < GLYPH * 0.1) continue;
      strokes.push({ p: sm.map(([x, y]) => [x - ox, y - oy]), w: (w / 3) * 2.3 + 4, len: Math.max(len, 2), lift: t === undefined });
      pen = p[p.length - 1];
    }
    return strokes;
  }

  let inkId = 0;
  function inkTitle(el, meter) {
    const text = el.textContent.trim();
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const t = document.createElementNS(NS, "text");
    t.setAttribute("font-size", fs);
    t.textContent = text;
    meter.append(t);
    const b = t.getBBox();
    if (!b.width) { t.remove(); return false; }
    const s = fs / GLYPH;
    const speed = GLYPH * 7; // pixels de calcul par seconde : la vitesse du pinceau
    let masks = "", time = 0.15;
    [...text].forEach((ch, i) => {
      if (!ch.trim()) { time += 0.12; return; }
      const x0 = t.getStartPositionOfChar(i).x;
      const strokes = brushPath(ch) || [];
      strokes.forEach((st) => {
        const d = "M" + st.p.map(([x, y]) => `${(x0 + x * s).toFixed(1)} ${(y * s).toFixed(1)}`).join("L");
        if (st.lift) time += 0.04; // le pinceau se lève
        const dur = Math.max(0.04, st.len / speed);
        masks += `<path class="s" d="${d}" pathLength="1" stroke-width="${(st.w * s).toFixed(1)}" style="--d:${time.toFixed(2)}s;--t:${dur.toFixed(2)}s"/>`;
        time += dur;
      });
    });
    t.remove();
    // de la marge tout autour pour que les boucles du pinceau ne soient jamais coupées
    const px = fs * 0.35, py = fs * 0.3;
    const W = b.width + px * 2, H = b.height + py * 2;
    const em = (v) => (v / fs).toFixed(3) + "em";
    const id = "inkm" + inkId++;
    const safe = text.replace(/[&<>]/g, (c) => "&#" + c.charCodeAt(0) + ";");
    el.innerHTML = `<span class="visually-hidden">${safe}</span>` +
      `<svg class="ink" aria-hidden="true" viewBox="${(b.x - px).toFixed(1)} ${(b.y - py).toFixed(1)} ${W.toFixed(1)} ${H.toFixed(1)}" ` +
      `style="width:${em(W)};height:${em(H)};margin:${em(-py + (fs - b.height) / 2)} ${em(-px)};--end:${time.toFixed(2)}s" font-size="${fs}">` +
      `<mask id="${id}" maskUnits="userSpaceOnUse" x="${(b.x - px).toFixed(1)}" y="${(b.y - py).toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}">${masks}</mask>` +
      `<text class="wet" mask="url(#${id})">${safe}</text><text class="dry">${safe}</text></svg>`;
    el.classList.add("inked");
    return true;
  }
  if (!reduce && inkEls.length) {
    const ready = document.fonts ? document.fonts.load(`120px "Mr Dafoe"`) : Promise.resolve();
    const build = () => {
      const meter = document.createElementNS(NS, "svg");
      meter.setAttribute("style", "position:absolute;left:-9999px;top:0;font-family:'Mr Dafoe',cursive;visibility:hidden");
      document.body.append(meter);
      inkEls.forEach((el) => {
        if (el.classList.contains("inked")) return;
        let ok = false;
        try { ok = inkTitle(el, meter); } catch { ok = false; }
        if (!ok) el.classList.add("inked", "plain");
      });
      meter.remove();
    };
    Promise.race([ready, new Promise((r) => setTimeout(r, 2500))]).then(build, build);
  } else inkEls.forEach((el) => el.classList.add("inked", "plain"));

  function startDrawing() {
    if (!fete || !fete.classList.contains("wait")) return;
    fete.classList.remove("wait");
    setTimeout(() => fete.classList.remove("reveal"), 2400);
  }

  /* ---------- la musique : « Off The Ground » de HolyBrune ---------- */
  // 1. si assets/off-the-ground.mp3 existe : lecture directe, son étouffé le jour,
  //    grand ouvert la nuit, et les effets visuels suivent vraiment la basse ;
  // 2. sinon : lecteur Spotify (morceau complet si l'invité est connecté à Spotify,
  //    extrait de 30 s sinon), les effets suivent le tempo du morceau.
  const TRACK = { file: "assets/off-the-ground.mp3", spotify: "spotify:track:3yIGWpmhul23xz9C3PXPQ2", bpm: 114 };
  const Music = (() => {
    let ctx, dry, on = false, mode = null;
    let audio, muffle, analyser, master, bins, avg = 0;
    let spot = null, pos = 0, stamp = 0, playing = false, spun = false;
    let fileOK = null;
    const fileCheck = fetch(TRACK.file, { method: "HEAD" })
      .then((r) => (fileOK = r.ok && /audio|mpeg|octet/.test(r.headers.get("content-type") || "")))
      .catch(() => (fileOK = false));

    // lecteur Spotify chargé d'avance, pour qu'il soit prêt au clic
    const player = $("#player");
    if (player && !reduce) {
      window.onSpotifyIframeApiReady = (api) => {
        api.createController($("#spot"), { uri: TRACK.spotify, width: "100%", height: 80 }, (c) => {
          spot = c;
          if (on && mode === "spotify") { c.play(); spun = true; }
          c.addListener("playback_update", (e) => {
            const d = e.data || {};
            pos = d.position || 0; stamp = performance.now();
            playing = !d.isPaused && !d.isBuffering;
            // à la fin du morceau, on le relance
            if (on && d.duration && d.position >= d.duration - 400) { c.seek(0); c.resume(); }
          });
        });
      };
      fileCheck.then((ok) => {
        if (ok) return;
        const s = document.createElement("script");
        s.src = "https://open.spotify.com/embed/iframe-api/v1";
        s.async = true;
        document.head.append(s);
      });
    }

    function ensureCtx() {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        dry = ctx.createGain(); dry.gain.value = 1; dry.connect(ctx.destination);
      }
      ctx.resume();
    }
    function initFile() {
      audio = new Audio(TRACK.file);
      audio.loop = true;
      audio.preload = "auto";
      const src = ctx.createMediaElementSource(audio);
      muffle = ctx.createBiquadFilter(); muffle.type = "lowpass"; muffle.frequency.value = 650; muffle.Q.value = 0.8;
      analyser = ctx.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.6;
      master = ctx.createGain(); master.gain.value = 0;
      src.connect(muffle).connect(analyser).connect(master).connect(ctx.destination);
      bins = new Uint8Array(analyser.frequencyBinCount);
    }

    return {
      get on() { return on; },
      get mode() { return mode; },
      async start() {
        ensureCtx();
        on = true;
        if (fileOK === null) await fileCheck;
        if (!on) return;
        if (fileOK) {
          mode = "file";
          if (!audio) initFile();
          audio.play().catch(() => {});
          master.gain.cancelScheduledValues(ctx.currentTime);
          master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.5);
        } else {
          mode = "spotify";
          if (spot) { if (spun) spot.resume(); else { spot.play(); spun = true; pos = 0; } playing = true; stamp = performance.now(); }
        }
      },
      stop() {
        on = false;
        if (mode === "file" && master) {
          master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
          setTimeout(() => { if (!on) audio.pause(); }, 600);
        } else if (mode === "spotify" && spot) spot.pause();
      },
      // jour : musique étouffée « à travers le mur » ; nuit : la porte du bar s'ouvre
      open(isOpen) {
        if (muffle) muffle.frequency.setTargetAtTime(isOpen ? 16000 : 650, ctx.currentTime, 0.6);
      },
      // intensité de la basse, de 0 à 1, pour faire danser l'image
      level() {
        if (!on) return 0;
        if (mode === "file" && analyser && !audio.paused) {
          analyser.getByteFrequencyData(bins);
          const v = (bins[1] + bins[2] + bins[3] + bins[4]) / 1020;
          avg += (v - avg) * 0.05;
          return Math.min(1, Math.max(0, (v - avg * 0.85) * 4));
        }
        if (mode === "spotify" && playing) {
          const ms = pos + performance.now() - stamp;
          const phase = ((ms / 1000) * (TRACK.bpm / 60)) % 1;
          return Math.exp(-phase * 7);
        }
        return 0;
      },
      wake: ensureCtx,
      // petits bruitages de la porte : coup sourd sur le bois, déclic de poignée, souffle
      sfx(kind) {
        ensureCtx();
        const t = ctx.currentTime, out = ctx.destination;
        const noise = (dur) => {
          const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate), ch = b.getChannelData(0);
          for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
          const s = ctx.createBufferSource(); s.buffer = b; return s;
        };
        const env = (g, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dec); };
        if (kind === "knock") {
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
          env(g, 0.5, 0.16); o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
          const n = noise(0.1), f = ctx.createBiquadFilter(), g2 = ctx.createGain();
          f.type = "bandpass"; f.frequency.value = 420; f.Q.value = 1.2;
          env(g2, 0.35, 0.07); n.connect(f).connect(g2).connect(out); n.start(t);
        } else if (kind === "click") {
          const n = noise(0.04), f = ctx.createBiquadFilter(), g = ctx.createGain();
          f.type = "highpass"; f.frequency.value = 2500;
          env(g, 0.12, 0.03); n.connect(f).connect(g).connect(out); n.start(t);
        } else if (kind === "puff") {
          const n = noise(0.35), f = ctx.createBiquadFilter(), g = ctx.createGain();
          f.type = "lowpass"; f.frequency.value = 900;
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
          n.connect(f).connect(g).connect(out); n.start(t);
        }
      },
    };
  })();

  const soundBtn = $("#sound");
  let pulse = 0, storyReq = () => {};
  function beatLoop() {
    const b = Music.level();
    pulse += (b - pulse) * (b > pulse ? 0.6 : 0.18);
    if (!lite) document.body.style.setProperty("--beat", pulse.toFixed(3));
    storyReq();
    if (Music.on || pulse > 0.01) requestAnimationFrame(beatLoop);
    else document.body.style.setProperty("--beat", "0");
  }
  function setSound(onOff) {
    const was = Music.on;
    if (onOff) Music.start(); else Music.stop();
    soundBtn.hidden = false;
    soundBtn.setAttribute("aria-pressed", String(onOff));
    soundBtn.querySelector(".sound-l").textContent = onOff ? "Off The Ground" : "Son coupé";
    Music.open(document.body.classList.contains("night"));
    if (onOff && !was && !reduce) requestAnimationFrame(beatLoop);
  }
  soundBtn.addEventListener("click", () => setSound(!Music.on));


  /* ---------- la porte d'entrée ---------- */
  const gate = $("#gate");
  // la porte double, dessinée au pinceau à l'encre : traits épais qui s'affinent,
  // coins qui ne se touchent pas tout à fait, et le même tremblement que le dessin
  const door = $("#door");
  function drawDoor() {
    if (!door || gate.hidden) return;
    const W = door.clientWidth, H = door.clientHeight;
    let sd = 23;
    const r = () => ((sd = (sd * 16807) % 2147483647) - 1) / 2147483646;
    const B = Math.max(3.2, W * 0.024); // épaisseur du pinceau

    // un coup de pinceau le long d'une ligne brisée : attaque franche, fin effilée
    function stroke(pts, w = B, o = {}) {
      const seg = [];
      for (let k = 1; k < pts.length; k++) {
        const [x1, y1] = pts[k - 1], [x2, y2] = pts[k];
        const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 5));
        for (let s = k === 1 ? 0 : 1; s <= n; s++) seg.push([x1 + (x2 - x1) * (s / n), y1 + (y2 - y1) * (s / n)]);
      }
      const N = seg.length, ph = [r() * 6.3, r() * 6.3], wob = o.wob ?? 0.9;
      const head = o.head ?? 0.75, tail = o.tail ?? 0.12;
      const L = [], R = [];
      seg.forEach(([x, y], i) => {
        const t = i / (N - 1);
        const [ax, ay] = seg[Math.max(0, i - 1)], [bx, by] = seg[Math.min(N - 1, i + 1)];
        let nx = -(by - ay), ny = bx - ax;
        const m = Math.hypot(nx, ny) || 1; nx /= m; ny /= m;
        const prof = t < 0.12 ? head + (1 - head) * (t / 0.12) : t > 0.7 ? 1 - (1 - tail) * ((t - 0.7) / 0.3) ** 1.4 : 1;
        const hw = (w / 2) * prof * (0.85 + 0.15 * Math.sin(t * 9 + ph[0]) + 0.1 * Math.sin(t * 23 + ph[1]));
        const off = wob * Math.sin(t * 5 + ph[1]);
        L.push([x + nx * (hw + off), y + ny * (hw + off)]);
        R.push([x - nx * (hw - off), y - ny * (hw - off)]);
      });
      const f = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      return "M" + L.map(f).join("L") + "L" + R.reverse().map(f).join("L") + "Z";
    }
    // les quatre côtés d'un cadre, chacun d'un geste (débords et petits manques aux coins)
    const frame = (x1, y1, x2, y2, w = B, skip = "") => {
      const j = () => (r() - 0.35) * w * 1.2;
      let d = "";
      if (!skip.includes("t")) d += stroke([[x1 + j(), y1], [x2 + j(), y1 + (r() - 0.5)]], w);
      if (!skip.includes("r")) d += stroke([[x2, y1 + j()], [x2 + (r() - 0.5), y2 + j()]], w);
      if (!skip.includes("b")) d += stroke([[x2 + j(), y2], [x1 + j(), y2 + (r() - 0.5)]], w);
      if (!skip.includes("l")) d += stroke([[x1, y2 + j()], [x1 + (r() - 0.5), y1 + j()]], w);
      return d;
    };
    const curve = (x1, y1, cx, cy, x2, y2, n = 14) => Array.from({ length: n + 1 }, (_, k) => {
      const t = k / n, u = 1 - t;
      return [u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2];
    });
    const far = innerWidth;

    // --- autour : corniche, chambranle, colonnes, appliques, marches, sol ---
    let d = "";
    const c1 = W * 0.12, c2 = W * 0.17;
    d += stroke([[-c2, -W * 0.15], [W + c2, -W * 0.15]], B * 1.25);
    d += stroke([[-c1, -W * 0.09], [W + c1, -W * 0.095]], B * 1.05);
    d += stroke([[-c2 + 2, -W * 0.15], [-c1, -W * 0.09]], B * 0.8) + stroke([[W + c2 - 2, -W * 0.15], [W + c1, -W * 0.09]], B * 0.8);
    d += stroke([[-W * 0.07, -W * 0.05], [W * 1.07, -W * 0.052]], B * 0.7);
    d += frame(-W * 0.05, -W * 0.03, W * 1.05, H + 2, B * 1.1, "b");
    // colonnes de chaque côté (deux longues formes en U)
    [[-W * 0.2, 1], [W * 1.2, -1]].forEach(([x, s]) => {
      const cw = W * 0.055 * s;
      d += stroke([[x, -W * 0.02], ...curve(x, H * 0.3, x, H * 0.36, x + cw / 2, H * 0.36, 4), [x + cw, H * 0.3], [x + cw, -W * 0.02]], B * 0.95);
      d += stroke([[x + cw, H * 0.6], ...curve(x + cw, H * 0.98, x + cw, H * 1.02, x + cw / 2, H * 1.02, 4), [x, H * 0.98], [x, H * 0.6]], B * 0.95);
    });
    // soubassement du mur
    d += stroke([[-W * 0.62, H * 0.6], [-W * 0.25, H * 0.6]], B * 0.7, { head: 0.3, tail: 0.6 }) + stroke([[W * 1.25, H * 0.6], [W * 1.62, H * 0.6]], B * 0.7, { head: 0.6, tail: 0.3 });
    d += stroke([[-W * 0.7, H + 4], [-W * 0.25, H + 4]], B * 0.8, { head: 0.3, tail: 0.7 }) + stroke([[W * 1.25, H + 4], [W * 1.7, H + 4]], B * 0.8, { head: 0.7, tail: 0.3 });
    // marches et sol en perspective
    d += stroke([[-W * 0.1, H + W * 0.035], [W * 1.1, H + W * 0.035]], B * 1.1);
    d += stroke([[-W * 0.17, H + W * 0.1], [W * 1.17, H + W * 0.1]], B * 1.2);
    d += stroke([[-W * 0.1, H + W * 0.035], [-W * 0.17, H + W * 0.1]], B * 0.7) + stroke([[W * 1.1, H + W * 0.035], [W * 1.17, H + W * 0.1]], B * 0.7);
    d += stroke([[-W * 0.17, H + W * 0.1], [-W * 0.32, H + W * 0.2]], B * 0.8, { tail: 0.2 }) + stroke([[W * 1.17, H + W * 0.1], [W * 1.32, H + W * 0.2]], B * 0.8, { tail: 0.2 });
    // appliques murales avec leur flamme
    let lamps = "";
    [[-W * 0.36, "f1"], [W * 1.36, "f2"]].forEach(([x, cls]) => {
      const y = H * 0.36, s = W * 0.072;
      d += stroke([[x - s * 0.55, y - s * 0.2], ...curve(x - s * 0.55, y + s * 0.6, x, y + s * 1.1, x + s * 0.55, y + s * 0.6, 6), [x + s * 0.55, y - s * 0.2]], B * 0.8);
      d += stroke([[x, y + s * 0.9], [x, y + s * 1.5]], B * 0.7);
      d += stroke([[x - s * 0.3, y - s * 0.2], [x + s * 0.3, y - s * 0.2]], B * 0.6);
      const fy = y - s * 0.35, k = cls === "f1" ? 0 : 1;
      lamps += `<g class="lamp" data-lamp="${k}"><g class="fl"><path class="flame ${cls}" d="M${x} ${fy - s * 0.95} C${x + s * 0.42} ${fy - s * 0.45}, ${x + s * 0.32} ${fy}, ${x} ${fy} C${x - s * 0.32} ${fy}, ${x - s * 0.42} ${fy - s * 0.45}, ${x} ${fy - s * 0.95} Z"/></g>` +
        `<path class="smoke" d="M${x} ${fy - s * 0.2} C${x - s * 0.5} ${fy - s * 0.8}, ${x + s * 0.5} ${fy - s * 1.2}, ${x} ${fy - s * 1.8} S${x - s * 0.3} ${fy - s * 2.6}, ${x + s * 0.2} ${fy - s * 3}"/>` +
        `<rect class="hit" x="${x - s * 1.1}" y="${fy - s * 1.6}" width="${s * 2.2}" height="${s * 3.6}" fill="transparent"/></g>`;
    });
    // la lumière de la fête sous la porte (visible quand on éteint tout)
    const under = stroke([[W * 0.04, H + 2], [W * 0.96, H + 2]], B * 0.9, { head: 0.5, tail: 0.5 }) +
      [0.15, 0.32, 0.5, 0.68, 0.85].map((f) => stroke([[W * f, H + W * 0.045], [W * f + (f - 0.5) * W * 0.25, H + W * 0.09]], B * 0.45, { tail: 0.2 })).join("");
    // le paillasson (on peut le soulever) et la clé cachée dessous
    const my1 = H + W * 0.125, my2 = H + W * 0.195;
    const key = stroke(curve(W * 0.3, H + W * 0.16, W * 0.3, H + W * 0.13, W * 0.33, H + W * 0.13, 4).concat(curve(W * 0.33, H + W * 0.13, W * 0.36, H + W * 0.13, W * 0.36, H + W * 0.16, 4), curve(W * 0.36, H + W * 0.16, W * 0.36, H + W * 0.19, W * 0.33, H + W * 0.19, 4), curve(W * 0.33, H + W * 0.19, W * 0.3, H + W * 0.19, W * 0.3, H + W * 0.16, 4)), B * 0.7, { head: 1, tail: 1 }) +
      stroke([[W * 0.36, H + W * 0.16], [W * 0.5, H + W * 0.16]], B * 0.75, { head: 1, tail: 1 }) +
      stroke([[W * 0.46, H + W * 0.16], [W * 0.46, H + W * 0.18]], B * 0.6, { head: 1, tail: 1 }) + stroke([[W * 0.49, H + W * 0.16], [W * 0.49, H + W * 0.185]], B * 0.6, { head: 1, tail: 1 });
    const matPoly = `M${W * 0.2} ${my1} L${W * 0.8} ${my1} L${W * 0.87} ${my2} L${W * 0.13} ${my2} Z`;
    let mat = frame(W * 0.2, my1, W * 0.8, my2, B * 0.8, "lr") + stroke([[W * 0.2, my1], [W * 0.13, my2]], B * 0.8) + stroke([[W * 0.8, my1], [W * 0.87, my2]], B * 0.8);
    for (let k = 1; k < 9; k++) { const f = k / 9; mat += stroke([[W * (0.2 + 0.6 * f), my1 + B], [W * (0.13 + 0.74 * f), my2 - B]], B * 0.35, { head: 0.6, tail: 0.4 }); }
    $("#door-frame").innerHTML = `<g filter="url(#wob)"><path d="${d}"/>${lamps}<path class="under" d="${under}"/>` +
      `<g class="key"><path d="${key}"/><rect class="hit" x="${W * 0.27}" y="${H + W * 0.11}" width="${W * 0.26}" height="${W * 0.1}" fill="transparent"/></g>` +
      `<g class="mat"><path class="mat-bg" d="${matPoly}"/><path d="${mat}"/></g></g>`;

    // --- les deux battants : trois panneaux chacun, poignées au milieu ---
    const lw = W / 2;
    const leaf = (mirror) => {
      let p = frame(B * 0.6, B * 0.6, lw - B * 0.3, H - B * 0.6, B * 0.95);
      const ix = lw * 0.18, iw = lw * 0.64;
      [[0.07, 0.42], [0.47, 0.67], [0.73, 0.93]].forEach(([a, b], k) => {
        p += frame(ix, H * a, ix + iw, H * b, B * 0.85);
        // ombre intérieure sur deux côtés, comme une moulure
        if (k !== 1) p += stroke([[ix + B * 1.4, H * a + B * 1.6], [ix + B * 1.4, H * b - B * 1.4]], B * 0.55, { tail: 0.4 }) + stroke([[ix + B * 1.6, H * a + B * 1.4], [ix + iw - B * 1.6, H * a + B * 1.4]], B * 0.5, { tail: 0.3 });
      });
      const kx = mirror ? B * 2.6 : lw - B * 2.6;
      const knob = stroke([[kx, H * 0.47], [kx, H * 0.56]], B * 0.9, { head: 1, tail: 0.6 });
      // judas sur le battant gauche : un œil peut y apparaître
      const jx = lw * 0.5, jy = H * 0.245, jr = Math.max(7, W * 0.03);
      const judas = mirror ? "" : `<g class="judas"><circle class="lens" cx="${jx}" cy="${jy}" r="${jr}"/>` +
        `<g class="eye"><ellipse class="white" cx="${jx}" cy="${jy}" rx="${jr * 0.8}" ry="${jr * 0.62}"/><circle class="pupil" cx="${jx}" cy="${jy}" r="${jr * 0.34}"/><rect class="lid" x="${jx - jr}" y="${jy - jr}" width="${jr * 2}" height="${jr * 2}" /></g>` +
        `<path d="${stroke(curve(jx - jr * 1.25, jy, jx - jr * 1.25, jy - jr * 1.25, jx, jy - jr * 1.25, 5).concat(curve(jx, jy - jr * 1.25, jx + jr * 1.25, jy - jr * 1.25, jx + jr * 1.25, jy, 5), curve(jx + jr * 1.25, jy, jx + jr * 1.25, jy + jr * 1.25, jx, jy + jr * 1.25, 5), curve(jx, jy + jr * 1.25, jx - jr * 1.25, jy + jr * 1.25, jx - jr * 1.25, jy + 2, 5)), B * 0.7, { head: 1, tail: 0.5 })}"/>` +
        `<rect class="hit" x="${jx - jr * 1.6}" y="${jy - jr * 1.6}" width="${jr * 3.2}" height="${jr * 3.2}" fill="transparent"/></g>`;
      return `<g filter="url(#wob)"><path d="${p}"/><path class="knob" d="${knob}"/>${judas}</g>` +
        `<rect class="hit knob-hit" x="${kx - B * 3}" y="${H * 0.45}" width="${B * 6}" height="${H * 0.13}" fill="transparent"/>`;
    };
    $("#leaf-l").innerHTML = leaf(false);
    $("#leaf-r").innerHTML = leaf(true);
    applyPlay();
  }

  /* ---------- on peut jouer avec la porte avant d'entrer ---------- */
  const play = { lit: [true, true], mat: false, knocks: [] };
  function applyPlay() {
    if (!door) return;
    door.querySelectorAll(".lamp").forEach((g) => g.classList.toggle("off", !play.lit[+g.dataset.lamp]));
    gate.classList.toggle("dark", !play.lit[0] && !play.lit[1]);
    const rg = $("#ring");
    if (rg) rg.classList.toggle("light", !play.lit[0] && !play.lit[1] && !gate.hidden && !gate.classList.contains("open"));
    const m = door.querySelector(".mat");
    if (m) m.classList.toggle("lift", play.mat);
    door.classList.toggle("found", play.mat);
  }
  const replay = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); };
  // un mot écrit au pinceau qui apparaît là où on a cliqué
  function say(text, x, y, big) {
    const s = document.createElement("span");
    s.className = "say" + (big ? " big" : "");
    s.textContent = text;
    s.style.left = x + "px"; s.style.top = y + "px";
    s.style.setProperty("--r", ((Math.random() - 0.5) * 16).toFixed(1) + "deg");
    gate.append(s);
    s.addEventListener("animationend", () => s.remove());
  }
  function knock(e) {
    Music.sfx("knock");
    replay(door, "knocked");
    say("toc", e.clientX, e.clientY);
    // deux coups rapprochés : on entre, avec le son
    const now = performance.now();
    if (play.knocks.length && now - play.knocks[0] < 480) {
      play.knocks = [];
      const b = door.getBoundingClientRect();
      say("Entrez !", b.left + b.width / 2, b.top + b.height * 0.3, true);
      setTimeout(() => enter(true), 120);
      return;
    }
    play.knocks = [now];
    // un seul coup : quelqu'un vient regarder par le judas (sauf si on refrappe aussitôt pour entrer)
    setTimeout(() => {
      if (!gate.classList.contains("open") && play.knocks[0] === now) peek();
    }, 520);
  }
  let peeking = 0;
  function peek() {
    const j = door.querySelector(".judas");
    if (!j || peeking) return;
    j.classList.add("peek");
    const pupil = j.querySelector(".pupil"), c = j.querySelector(".lens");
    const look = (e) => {
      const b = c.getBoundingClientRect(), r = +c.getAttribute("r");
      const dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2), m = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, m / 200) * r * 0.32;
      pupil.setAttribute("transform", `translate(${((dx / m) * k).toFixed(1)} ${((dy / m) * k * 0.7).toFixed(1)})`);
    };
    addEventListener("pointermove", look);
    peeking = setTimeout(() => replay(j, "blink"), 1600);
    setTimeout(() => replay(j, "blink"), 2900);
    setTimeout(() => { j.classList.remove("peek", "blink"); removeEventListener("pointermove", look); peeking = 0; }, 3600);
  }
  function onPlay(e) {
    if (gate.classList.contains("open") || e.target.closest("button")) return;
    const lamp = e.target.closest(".lamp");
    if (lamp) {
      const i = +lamp.dataset.lamp;
      play.lit[i] = !play.lit[i];
      Music.sfx(play.lit[i] ? "click" : "puff");
      if (!play.lit[i]) replay(lamp, "puffed");
      applyPlay();
      return;
    }
    if (e.target.closest(".key") && play.mat) { Music.sfx("click"); enter(false); return; }
    if (e.target.closest(".mat")) { play.mat = !play.mat; applyPlay(); return; }
    if (e.target.closest(".knob-hit")) { Music.sfx("click"); door.querySelectorAll(".knob").forEach((k) => replay(k, "rattle")); return; }
    if (e.target.closest(".judas")) { peek(); return; }
    if (e.target.closest(".leaf")) knock(e);
  }

  const enter = (withSound) => {
    if (gate.classList.contains("open")) return;
    gate.classList.remove("ajar");
    $("#ring").classList.remove("light", "toc");
    gate.classList.add("open");
    document.body.classList.remove("locked");
    // la poignée tourne, la porte s'ouvre, puis on passe l'embrasure
    setTimeout(() => gate.classList.add("through"), 1350);
    setTimeout(() => (gate.hidden = true), 2500);
    // le dessin de la fête apparaît derrière les battants pendant qu'ils s'ouvrent
    setTimeout(startDrawing, 150);
    Music.wake();
    if (withSound) setSound(true); else soundBtn.hidden = false;
    askTilt();
  };
  if (gate && !reduce && scrollY < 40 && !location.hash) {
    gate.hidden = false;
    document.body.classList.add("locked");
    drawDoor();
    addEventListener("resize", drawDoor);
    gate.addEventListener("click", onPlay);
    gate.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => enter(b.dataset.sound === "1")));
    gate.querySelector(".gate-go").focus({ preventScroll: true });
  } else {
    startDrawing();
    soundBtn.hidden = false;
  }

  /* ---------- halo et cercle qui suivent la souris ---------- */
  const glow = $("#glow"), ring = $("#ring");
  if (!reduce && matchMedia("(pointer: fine)").matches) {
    // le curseur devient l'étoile du dessin (pile sous la souris, sans retard)
    document.documentElement.classList.add("star-cursor");
    let tx = 0, ty = 0, raf = 0;
    const place = () => { raf = 0; ring.style.transform = `translate(${tx}px,${ty}px)`; };
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX; ty = e.clientY;
      const typing = !!e.target.closest("input:not([type=checkbox]), textarea, iframe");
      ring.classList.toggle("on", !typing);
      const onDoor = !!e.target.closest(".door .leaf") && !e.target.closest(".hit") && !gate.classList.contains("open");
      ring.classList.toggle("toc", onDoor);
      ring.classList.toggle("big", !onDoor && !!e.target.closest("a, button, label, .tick, .seal, .door .hit, .door .mat"));
      glow.style.setProperty("--x", e.clientX + "px");
      glow.style.setProperty("--y", e.clientY + "px");
      if (!raf) raf = requestAnimationFrame(place);
    }, { passive: true });
    addEventListener("pointerdown", () => ring.classList.add("down"));
    addEventListener("pointerup", () => ring.classList.remove("down"));
    document.addEventListener("pointerleave", () => ring.classList.remove("on"));
  }

  /* ---------- l'histoire au défilement : caméra dans le dessin ---------- */
  const story = $("#story"), cam = $("#cam");
  // position du regard (souris ou inclinaison du téléphone), de -0.5 à 0.5
  let nx = 0, ny = 0;
  function askTilt() {
    if (reduce || !("DeviceOrientationEvent" in window) || matchMedia("(pointer: fine)").matches) return;
    const listen = () => addEventListener("deviceorientation", (e) => {
      if (e.gamma == null) return;
      nx = Math.max(-0.5, Math.min(0.5, e.gamma / 50));
      ny = Math.max(-0.5, Math.min(0.5, (e.beta - 50) / 50));
      storyReq();
    }, { passive: true });
    // iPhone : il faut demander la permission, pendant le clic sur la porte
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      DeviceOrientationEvent.requestPermission().then((r) => { if (r === "granted") listen(); }).catch(() => {});
    } else listen();
  }
  if (story && cam) {
    // plans de caméra en unités du dessin : centre x, centre y, largeur visible
    const SHOTS = [
      [273, 277, 547],   // 0 : toute la scène
      [205, 235, 270],   // 1 : la table, la fourchette, la bouteille
      [322, 170, 290],   // 2 : la boule à facettes et les verres qui trinquent
      [273, 277, 600],   // 3 : on recule
    ];
    const caps = $$(".cap"), dots = $$(".dots li");
    const svg = cam.querySelector("svg");
    const disp = document.querySelector("#wob feDisplacementMap");
    const lerp = (a, b, t) => a + (b - a) * t;
    const ease = (t) => t * t * (3 - 2 * t);
    let cur = -1, ticking = false, sx = 0, sy = 0, settle = 0;
    // mobile : cadre fixe qui englobe tous les plans ; seul le zoom CSS change ensuite
    if (lite) svg.setAttribute("viewBox", `-27 ${(277 - 300 * 554.6 / 547.1).toFixed(2)} 600 ${(600 * 554.6 / 547.1).toFixed(2)}`);

    function frame() {
      ticking = false;
      const r = story.getBoundingClientRect();
      const run = story.offsetHeight - innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / Math.max(run, 1)));
      const f = p * (SHOTS.length - 1);
      const i = Math.min(SHOTS.length - 2, Math.floor(f));
      // chaque plan « tient » un moment avant de glisser vers le suivant
      const t = ease(Math.min(1, Math.max(0, (f - i - 0.3) / 0.55)));
      const a = SHOTS[i], b = SHOTS[i + 1];
      // la caméra « respire » sur la basse
      const beat = pulse;
      const cx = lerp(a[0], b[0], t), cy = lerp(a[1], b[1], t), w = lerp(a[2], b[2], t) * (1 - beat * 0.018);
      // zoom vectoriel (viewBox) : le dessin est recalculé à chaque image, donc toujours net
      sx += (nx - sx) * 0.12; sy += (ny - sy) * 0.12;
      const look = `translate(${(sx * -18).toFixed(1)}px,${(sy * -12).toFixed(1)}px)`;
      if (lite) {
        // mobile : le dessin reste fixe, c'est la carte graphique qui zoome et déplace l'image
        const W0 = 600, k = cam.clientWidth / W0;
        cam.style.transform = `${look} scale(${(W0 / w).toFixed(4)}) translate(${((273 - cx) * k).toFixed(1)}px,${((277 - cy) * k).toFixed(1)}px)`;
        cam.style.willChange = "transform";
        clearTimeout(settle);
        // une fois le défilement arrêté, le navigateur redessine l'image bien nette
        settle = setTimeout(() => { cam.style.willChange = "auto"; }, 220);
      } else {
        const h = w * (554.6 / 547.1);
        svg.setAttribute("viewBox", `${(cx - w / 2).toFixed(2)} ${(cy - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
        // le tremblement du trait garde la même amplitude quel que soit le zoom
        const k = (5 * w / 547.1).toFixed(2);
        if (disp && disp.getAttribute("scale") !== k) disp.setAttribute("scale", k);
        // le dessin suit doucement le regard (souris), d'un seul bloc
        cam.style.transform = look;
      }

      const on = Math.round(f);
      if (on !== cur) {
        cur = on;
        caps.forEach((c, k) => c.classList.toggle("on", k === on));
        dots.forEach((d, k) => d.classList.toggle("on", k === on));
      }
      const night = f >= 1.5;
      if (night !== document.body.classList.contains("night")) {
        document.body.classList.toggle("night", night);
        Music.open(night);
      }
      // on continue tant que quelque chose bouge encore
      if (Math.abs(nx - sx) + Math.abs(ny - sy) > 0.002) req();
    }
    const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
    storyReq = req;
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    if (!reduce) {
      addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        nx = e.clientX / innerWidth - 0.5;
        ny = e.clientY / innerHeight - 0.5;
        req();
      }, { passive: true });

      // toucher la scène : des éclats de lumière ; la boule s'emballe
      $("#pic").addEventListener("pointerdown", (e) => {
        sparks(e.clientX, e.clientY);
        if (navigator.vibrate) navigator.vibrate(8);
        if (fete && e.target.closest(".z-ball")) {
          fete.classList.remove("whirl"); void fete.getBoundingClientRect(); fete.classList.add("whirl");
          setTimeout(() => fete.classList.remove("whirl"), 2400);
        }
      });
    }
    frame();
  }

  function sparks(x, y) {
    for (let i = 0; i < 14; i++) {
      const s = document.createElement("i");
      s.className = "spark";
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.4, d = 40 + Math.random() * 70;
      s.style.left = x + "px"; s.style.top = y + "px";
      s.style.setProperty("--dx", (Math.cos(ang) * d).toFixed(0) + "px");
      s.style.setProperty("--dy", (Math.sin(ang) * d).toFixed(0) + "px");
      s.style.setProperty("--s", (3 + Math.random() * 5).toFixed(1) + "px");
      document.body.append(s);
      s.addEventListener("animationend", () => s.remove());
    }
  }

  // le lecteur s'efface quand on remplit le formulaire
  const playerEl = $("#player"), rsvpEl = $("#reponse");
  if (playerEl && rsvpEl && "IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => playerEl.classList.toggle("away", e.isIntersecting), { threshold: 0.25 }).observe(rsvpEl);
  }

  /* ---------- compte à rebours ---------- */
  const counts = $$(".count");
  if (counts.length) {
    const party = new Date(2026, 11, 18, 19, 30);
    const pad = (n) => String(n).padStart(2, "0");
    const tick = () => {
      let s = Math.floor((party - Date.now()) / 1000);
      if (s <= 0) { counts.forEach((c) => (c.textContent = s > -6 * 3600 ? "C'est maintenant !" : "C'était génial.")); return; }
      const d = Math.floor(s / 86400); s %= 86400;
      const h = Math.floor(s / 3600); s %= 3600;
      const html = `<b>${d}</b> j <b>${pad(h)}</b> h <b>${pad(Math.floor(s / 60))}</b> min <b>${pad(s % 60)}</b> s`;
      counts.forEach((c) => (c.innerHTML = html));
    };
    tick();
    setInterval(tick, 1000);
  }

  /* ---------- reflets de la boule à facettes ---------- */
  const flecks = $("#flecks");
  if (flecks) {
    let h = "";
    for (let i = 0; i < 70; i++) {
      h += `<i style="left:${(rnd() * 100).toFixed(1)}%;top:${(rnd() * 100).toFixed(1)}%;--s:${(2 + rnd() * 5).toFixed(1)}px;--o:${(0.25 + rnd() * 0.6).toFixed(2)};--dl:${(-rnd() * 2.4).toFixed(2)}s"></i>`;
    }
    flecks.innerHTML = h;
  }

  /* ---------- confettis ---------- */
  const confetti = $("#confetti");
  function burst(count = 50) {
    if (reduce || !confetti) return;
    for (let i = 0; i < count; i++) {
      const p = document.createElement("i");
      if (i % 4 === 0) p.className = "o";
      p.style.left = Math.random() * 100 + "vw";
      p.style.setProperty("--x", (Math.random() * 160 - 80).toFixed(0) + "px");
      p.style.setProperty("--rot", (Math.random() * 900 - 450).toFixed(0) + "deg");
      p.style.setProperty("--t", (2.4 + Math.random() * 2).toFixed(2) + "s");
      p.style.setProperty("--delay", (Math.random() * 0.6).toFixed(2) + "s");
      confetti.append(p);
      p.addEventListener("animationend", () => p.remove());
    }
  }

  /* ---------- compteur des invités ---------- */
  let shownYes = -1;
  function renderTotals(t) {
    const yes = t.personnes || 0;
    const line = $("#t-line");
    if (!line) return; // les stats ne sont plus affichées sur le site
    if (!t.reponses) {
      line.textContent = "Personne n'a encore répondu. À toi de lancer la fête.";
      $("#t-detail").textContent = "";
    } else {
      line.innerHTML = "";
      line.append("On sera déjà ");
      const s = document.createElement("strong");
      s.textContent = String(yes);
      line.append(s, yes > 1 ? " à faire la fête." : " à faire la fête, pour l'instant.");
      if (shownYes !== -1 && yes !== shownYes) s.classList.add("pop");
      $("#t-detail").textContent = `${t.repas || 0} au dîner, ${t.verre || 0} au verre en ville, ${t.absents || 0} qui ne peuvent pas.`;
    }
    shownYes = yes;
  }

  const norm = (s) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  function localTotals() {
    const list = store.get("rsvp-demo", []);
    const t = { personnes: 0, repas: 0, verre: 0, absents: 0, reponses: list.length };
    list.forEach((r) => {
      if (r.present === "oui") {
        t.personnes += r.nombre;
        if (r.repas) t.repas += r.nombre;
        if (r.verre) t.verre += r.nombre;
      } else t.absents++;
    });
    return t;
  }

  async function loadTotals() {
    if (!CONFIG.endpoint) { renderTotals(localTotals()); return; }
    try {
      const r = await fetch(CONFIG.endpoint);
      const j = await r.json();
      if (j.ok) renderTotals(j.totals);
    } catch {
      const tl = $("#t-line"); if (tl) tl.textContent = "Le compteur ne répond pas pour le moment.";
    }
  }

  // une réponse = un mail pour toi, via Web3Forms
  async function mail(p) {
    if (!CONFIG.mailKey) return; // plus de formulaire sur le site
    const oui = p.present === "oui";
    const parts = [p.repas && "le repas (19h30)", p.verre && "la soirée (22h30)"].filter(Boolean).join(" et ");
    const r = await fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        access_key: CONFIG.mailKey,
        subject: oui ? `Anniv : ${p.nom} vient (${p.nombre} ${p.nombre > 1 ? "personnes" : "personne"})` : `Anniv : ${p.nom} ne vient pas`,
        from_name: "Invitation anniv 18 décembre",
        "Prénom": p.nom,
        "Réponse": oui ? "Je viens" : "Je ne viens pas",
        "Nombre de personnes": oui ? p.nombre : 0,
        "Présent pour": oui ? parts : "—",
        "Petit mot": p.message || "—",
        botcheck: "",
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw new Error(j.message || "mail");
  }

  async function send(payload) {
    await mail(payload);
    if (!CONFIG.endpoint) {
      const list = store.get("rsvp-demo", []).filter((r) => norm(r.nom) !== norm(payload.nom));
      list.push(payload);
      store.set("rsvp-demo", list);
      return localTotals();
    }
    const r = await fetch(CONFIG.endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "refus");
    return j.totals;
  }

  // le formulaire a été retiré du site : ce bloc ne tourne que s'il est présent dans la page
  if ($("#form")) {
  /* ---------- la réponse : on construit un gâteau ---------- */
  // c'est mon gâteau d'anniversaire, et chaque invité aide à le construire :
  // prénom = la base ; « je viens » = le deuxième étage ; repas / soirée = le glaçage ;
  // une bougie par personne, qu'on allume en envoyant. « Je ne viens pas » = gâteau raté.
  const form = $("#form"), done = $("#done"), cake = $("#cake");
  const state = { nom: "", present: "", nombre: 1, repas: false, verre: false, message: "" };

  const Cake = (() => {
    // dessin au trait fin, façon croquis à la plume : lignes doublées, glaçage qui coule, petites hachures
    let sd = 5;
    const r = () => ((sd = (sd * 16807) % 2147483647) - 1) / 2147483646;
    const f = (n) => n.toFixed(1);
    const P = (pts) => "M" + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L");
    const jit = (pts, j = 0.5) => pts.map(([x, y]) => [x + (r() - 0.5) * j, y + (r() - 0.5) * j]);
    // un trait + un second passage plus léger, un peu décalé, sur une partie du trait (effet croquis)
    const sketch = (pts, cls = "ln") => {
      const a = Math.floor(pts.length * r() * 0.3), b = Math.ceil(pts.length * (0.6 + r() * 0.4));
      return `<path class="${cls}" d="${P(jit(pts))}"/><path class="ln2" d="${P(jit(pts.slice(a, b), 1.4))}"/>`;
    };
    const arc = (cx, cy, rx, ry, a1, a2, n = 32) => Array.from({ length: n + 1 }, (_, k) => {
      const a = a1 + (a2 - a1) * (k / n);
      return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
    });
    const PI = Math.PI;

    // un étage : cylindre, avec des couches de génoise en bas si demandé
    function tier(cx, top, h, rx, ry, layers) {
      const bot = top + h;
      const fill = `M${cx - rx} ${top} L${cx - rx} ${bot} A${rx} ${ry} 0 0 0 ${cx + rx} ${bot} L${cx + rx} ${top} A${rx} ${ry} 0 0 0 ${cx - rx} ${top} Z`;
      let s = `<path class="fill" d="${fill}"/>`;
      s += sketch(arc(cx, top, rx, ry, 0, PI * 2));
      s += sketch([[cx - rx, top], [cx - rx - 0.5, bot]]) + sketch([[cx + rx, top], [cx + rx + 0.5, bot]]);
      s += sketch(arc(cx, bot, rx, ry, 0, PI));
      for (let k = 1; k <= layers; k++) {
        const y = bot - k * 9;
        s += sketch(arc(cx, y, rx, ry, 0.05, PI - 0.05), "ln thin");
      }
      // hachures d'ombre sur le côté droit
      for (let k = 0; k < 5; k++) {
        const x = cx + rx - 5 - k * 4, y = top + ry + 6 + r() * 6;
        s += `<path class="ln hatch" d="${P([[x, y], [x - 1, y + 8 + r() * 6]])}"/>`;
      }
      return s;
    }
    // glaçage qui déborde et coule en gouttes arrondies
    function icing(cx, top, rx, ry, seed) {
      sd = seed;
      const R = rx + 7, n = 64;
      const back = arc(cx, top - 2, R, ry + 2, PI, PI * 2, 24);
      const drops = Array.from({ length: 6 }, (_, k) => [-0.82 + (k / 5) * 1.64 + (r() - 0.5) * 0.14, 10 + r() * 15, 0.009 + r() * 0.006]);
      const edge = arc(cx, top - 2, R, ry + 2, 0, PI, n).map(([x, y]) => {
        const u = (x - cx) / R;
        let d = 7;
        drops.forEach(([c, h, w]) => { d += h * Math.exp(-((u - c) ** 2) / w); });
        // les bords qui retombent sur les côtés
        d += 10 * Math.exp(-((Math.abs(u) - 1) ** 2) / 0.004);
        return [x, y + d];
      });
      const outline = back.concat(edge);
      const fill = `<path class="fill" d="${P(outline)}Z"/>`;
      // petits reflets dans les gouttes
      const shines = drops.slice(0, 4).map(([c, h]) => {
        const x = cx + c * R * 0.98, y0 = top - 2 + Math.sin(Math.acos(Math.max(-1, Math.min(1, c)))) * (ry + 2) + 8;
        return `<path class="ln thin" d="${P([[x - 2, y0], [x - 2.5, y0 + h * 0.55]])}"/>`;
      }).join("");
      return fill + sketch(outline.concat([outline[0]])) + sketch(arc(cx, top - 2, R - 10, ry - 2, 0.25, PI - 0.25, 18), "ln thin") + shines;
    }
    // étoile scintillante au contour fin
    const sparkle = (x, y, s) => {
      const k = s * 0.22;
      return `<path class="ln" d="M${f(x)} ${f(y - s)} Q${f(x + k)} ${f(y - k)} ${f(x + s)} ${f(y)} Q${f(x + k)} ${f(y + k)} ${f(x)} ${f(y + s)} Q${f(x - k)} ${f(y + k)} ${f(x - s)} ${f(y)} Q${f(x - k)} ${f(y - k)} ${f(x)} ${f(y - s)} Z"/>`;
    };

    const CX = 200, T1 = [CX, 278, 92, 118, 15], T2 = [CX, 214, 64, 86, 12];
    function build() {
      sd = 5;
      // présentoir sur pied
      const pl = 372;
      let stand = `<path class="fill" d="M${CX - 160} ${pl} A160 18 0 0 0 ${CX + 160} ${pl} L${CX + 160} ${pl + 7} A160 18 0 0 1 ${CX - 160} ${pl + 7} Z"/>`;
      stand += sketch(arc(CX, pl, 160, 18, 0, PI * 2)) + sketch(arc(CX, pl + 8, 160, 18, 0.02, PI - 0.02)) + sketch([[CX - 160, pl], [CX - 160, pl + 8]]) + sketch([[CX + 160, pl], [CX + 160, pl + 8]]);
      const stem = [[CX - 24, pl + 24], [CX - 22, pl + 40], [CX - 30, pl + 58], [CX - 58, pl + 72]];
      const stemR = stem.map(([x, y]) => [2 * CX - x, y]);
      stand += `<path class="fill" d="${P(stem.concat(stemR.reverse()))}Z"/>` + sketch(stem) + sketch(stem.map(([x, y]) => [2 * CX - x, y]));
      stand += sketch(arc(CX, pl + 74, 62, 9, 0, PI * 2)) + sketch(arc(CX, pl + 79, 62, 9, 0.05, PI - 0.05), "ln thin");
      for (let k = 0; k < 6; k++) stand += `<path class="ln hatch" d="${P([[CX - 20 + k * 2, pl + 30 + k * 4], [CX - 26 + k * 2, pl + 44 + k * 4]])}"/>`;
      // fissure et miettes du gâteau raté
      sd = 13;
      const crack = sketch([[166, 286], [174, 304], [164, 318], [178, 336], [170, 352]]) + sketch([[238, 284], [232, 302], [244, 318]]);
      let crumbs = "";
      for (let k = 0; k < 9; k++) { const x = 70 + r() * 260, y = 380 + r() * 12; crumbs += sketch(arc(x, y, 2.5 + r() * 2.5, 2 + r() * 1.5, 0, PI * 2, 10)); }
      // scintillements autour du gâteau, quand les bougies sont allumées
      const sparkles = `<g class="spk s1">${sparkle(92, 140, 15)}</g><g class="spk s2">${sparkle(122, 112, 9)}</g><g class="spk s3">${sparkle(352, 326, 13)}</g>`;
      cake.innerHTML = `<g filter="url(#wob)">
        <g class="stand">${stand}</g>
        <g class="crumbs">${crumbs}</g>
        <g class="t1">${tier(...T1, 4)}<text class="cake-name" x="${CX}" y="0"></text><g class="drip1">${icing(T1[0], T1[1], T1[3], T1[4], 21)}</g><g class="crack">${crack}</g></g>
        <g class="t2">${tier(...T2, 0)}<g class="drip2">${icing(T2[0], T2[1], T2[3], T2[4], 33)}</g></g>
        <g class="candles"></g>
        <g class="sparkles">${sparkles}</g>
      </g>`;
    }
    // bougies torsadées, légèrement penchées, une par personne
    function candles(n) {
      const g = cake.querySelector(".candles");
      const sp = Math.min(30, 150 / Math.max(1, n)), base = T2[1] + 3;
      sd = 50;
      g.innerHTML = Array.from({ length: n }, (_, i) => {
        const x = CX + (i - (n - 1) / 2) * sp, y = base + (i % 2) * 3, h = 58 + r() * 8, w = 4.5;
        const tilt = (i % 2 ? 1 : -1) * (2 + r() * 3);
        let body = `<path class="fill" d="M${x - w} ${y} L${x - w} ${y - h} L${x + w} ${y - h} L${x + w} ${y} Z"/>` + sketch([[x - w, y], [x - w, y - h]]) + sketch([[x + w, y], [x + w, y - h]]) + sketch(arc(x, y - h, w, 1.6, 0, PI * 2, 10));
        for (let s = 6; s < h - 4; s += 8) body += `<path class="ln thin" d="${P([[x - w, y - s], [x + w, y - s - 6]])}"/>`;
        body += `<path class="ln" d="${P([[x, y - h], [x + 0.6, y - h - 6]])}"/>`;
        const fy = y - h - 7;
        const flame = `<g class="flame-g"><path class="fill flame" d="M${x} ${fy - 17} C${x + 6} ${fy - 8}, ${x + 5.5} ${fy}, ${x} ${fy} C${x - 5.5} ${fy}, ${x - 6} ${fy - 8}, ${x} ${fy - 17} Z"/>` +
          `<path class="ln flame" d="M${x} ${fy - 17} C${x + 6} ${fy - 8}, ${x + 5.5} ${fy}, ${x} ${fy} C${x - 5.5} ${fy}, ${x - 6} ${fy - 8}, ${x} ${fy - 17} Z"/>` +
          `<path class="ln thin flame" d="M${x} ${fy - 9} C${x + 2.5} ${fy - 5}, ${x + 2} ${fy - 2}, ${x} ${fy - 2} C${x - 2} ${fy - 2}, ${x - 2.5} ${fy - 5}, ${x} ${fy - 9} Z"/></g>` +
          `<path class="smoke" d="M${x} ${fy - 2} C${x - 5} ${fy - 9}, ${x + 5} ${fy - 14}, ${x} ${fy - 21} S${x - 3} ${fy - 30}, ${x + 2} ${fy - 34}"/>` +
          `<rect class="hit" x="${x - 10}" y="${fy - 22}" width="20" height="30" fill="transparent"/>`;
        return `<g class="candle" style="--i:${i}"><g transform="rotate(${tilt.toFixed(1)} ${x} ${y})">${body}${flame}</g></g>`;
      }).join("");
    }
    return { build, candles };
  })();
  Cake.build();

  // l'état du gâteau suit les réponses
  function paint() {
    const yes = state.present === "oui", no = state.present === "non";
    cake.classList.toggle("s-t1", !!state.nom);
    cake.classList.toggle("s-t2", yes);
    cake.classList.toggle("s-fail", no);
    cake.classList.toggle("s-drip1", yes && state.repas);
    cake.classList.toggle("s-drip2", yes && state.verre);
    cake.classList.toggle("s-deco", yes && state.verre);

  }
  const replayCake = (cls) => { cake.classList.remove(cls); void cake.getBoundingClientRect(); cake.classList.add(cls); };

  function step(n) {
    $$(".flow .step").forEach((s) => s.classList.toggle("on", s.dataset.step === String(n)));
  }
  function next1() {
    const v = $("#nom").value.trim();
    $("#err-nom").hidden = !!v;
    if (!v) { $("#nom").focus(); return; }
    const first = !state.nom;
    state.nom = v;
    $$(".who").forEach((w) => (w.textContent = v));
    paint();
    if (first) replayCake("drop1");
    step(2);
  }
  $("#next1").addEventListener("click", next1);
  $("#nom").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); next1(); } });
  $("#nom").addEventListener("input", () => { if ($("#nom").value.trim()) $("#err-nom").hidden = true; });
  $("#back1").addEventListener("click", () => step(1));
  $("#back2").addEventListener("click", () => {
    form.querySelectorAll("input[name=present]").forEach((r) => (r.checked = false));
    state.present = ""; paint(); step(2);
  });

  function setNb(v) {
    state.nombre = Math.max(1, Math.min(CONFIG.maxGuests, v));
    $("#nb").textContent = String(state.nombre);
    $("#nb-unit").textContent = state.nombre > 1 ? "personnes · une bougie chacun" : "personne · une bougie chacun";
    $("#minus").disabled = state.nombre <= 1;
    $("#plus").disabled = state.nombre >= CONFIG.maxGuests;
    Cake.candles(state.nombre);
  }
  $("#minus").addEventListener("click", () => setNb(state.nombre - 1));
  $("#plus").addEventListener("click", () => setNb(state.nombre + 1));
  ["#repas", "#verre"].forEach((s) => $(s).addEventListener("change", () => {
    state.repas = $("#repas").checked; state.verre = $("#verre").checked;
    if (state.repas || state.verre) $("#err-parts").hidden = true;
    paint();
  }));

  function showDone(p) {
    form.hidden = true;
    done.hidden = false;
    if (p.present === "oui") {
      const parts = [p.repas && "au repas", p.verre && "à la soirée"].filter(Boolean).join(" et ");
      $("#done-title").textContent = "Hâte de les souffler avec vous !";
      $("#done-text").textContent = `Merci ${p.nom}, mon gâteau est prêt ! C'est noté : ${p.nombre === 1 ? "toi" : p.nombre + " personnes"} ${parts}. On se voit vendredi 18.`;
      $("#done-hint").textContent = "Psst… tu peux déjà souffler les bougies.";
    } else {
      $("#done-title").textContent = "Dommage…";
      $("#done-text").textContent = `Mon gâteau est raté… À l'année prochaine, ${p.nom} ! On lèvera un verre à ta santé.`;
      $("#done-hint").textContent = "";
    }
  }

  async function submit(payload, errEl) {
    errEl.hidden = true;
    try {
      const totals = await send(payload);
      renderTotals(totals);
      store.set("rsvp-mine", payload);
      return true;
    } catch {
      errEl.textContent = "Oups, la réponse n'est pas partie. Réessaie dans un instant.";
      errEl.hidden = false;
      return false;
    }
  }

  // « je viens » / « je ne viens pas »
  form.querySelectorAll("input[name=present]").forEach((radio) => radio.addEventListener("change", async () => {
    state.present = radio.value;
    paint();
    if (radio.value === "oui") {
      replayCake("drop2");
      setNb(state.nombre);
      setTimeout(() => step(3), reduce ? 0 : 650);
      return;
    }
    // gâteau raté : la réponse part tout de suite
    replayCake("flop");
    const payload = { nom: state.nom, present: "non", nombre: 0, repas: false, verre: false, message: "" };
    if (await submit(payload, $("#err-send"))) setTimeout(() => showDone(payload), reduce ? 0 : 900);
  }));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.present !== "oui") return;
    state.repas = $("#repas").checked; state.verre = $("#verre").checked;
    $("#err-parts").hidden = state.repas || state.verre;
    if (!state.repas && !state.verre) return;
    const payload = { nom: state.nom, present: "oui", nombre: state.nombre, repas: state.repas, verre: state.verre, message: $("#msg").value.trim() };
    const btn = $("#send"), label = btn.querySelector("span");
    btn.disabled = true; label.textContent = "Envoi…";
    const ok = await submit(payload, $("#err-send2"));
    btn.disabled = false; label.textContent = "Allumer les bougies";
    if (!ok) return;
    cake.classList.add("s-lit");
    setTimeout(() => { showDone(payload); burst(); }, reduce ? 0 : 400 + state.nombre * 180);
  });

  // souffler les bougies une fois allumées
  cake.addEventListener("click", (e) => {
    const c = e.target.closest(".candle");
    if (!c || !cake.classList.contains("s-lit")) return;
    const out = c.classList.toggle("out");
    Music.sfx(out ? "puff" : "click");
    if (out) { c.classList.remove("puffed"); void c.getBoundingClientRect(); c.classList.add("puffed"); }
    if (cake.querySelectorAll(".candle:not(.out)").length === 0) $("#done-hint").textContent = "Bravo ! Fais un vœu.";
  });

  function fill(p) {
    state.nom = p.nom; state.present = p.present;
    state.repas = p.present === "oui" && !!p.repas; state.verre = p.present === "oui" && !!p.verre;
    $("#nom").value = p.nom;
    $$(".who").forEach((w) => (w.textContent = p.nom));
    form.querySelectorAll("input[name=present]").forEach((r) => (r.checked = r.value === p.present));
    $("#repas").checked = state.repas; $("#verre").checked = state.verre;
    $("#msg").value = p.message || "";
    setNb(p.present === "oui" ? p.nombre || 1 : 1);
    paint();
    if (p.present === "oui") cake.classList.add("s-lit");
  }

  $("#edit").addEventListener("click", () => {
    done.hidden = true;
    form.hidden = false;
    cake.classList.remove("s-lit", "flop");
    cake.querySelectorAll(".candle").forEach((c) => c.classList.remove("out", "puffed"));
    form.querySelectorAll("input[name=present]").forEach((r) => (r.checked = false));
    state.present = "";
    paint();
    step(2);
  });

  setNb(1);
  const mine = store.get("rsvp-mine", null);
  if (mine && mine.nom) { fill(mine); showDone(mine); }
  }
  loadTotals();
  if (CONFIG.endpoint) setInterval(() => { if (!document.hidden) loadTotals(); }, 30000);
}
