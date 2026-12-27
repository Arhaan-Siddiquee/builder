export function folder(canvas, state) {
  const ctx = canvas.getContext("2d"),
    PI = Math.PI;
  let angle = -0.57,
    lift = 0.38,
    yaw = angle,
    pitch = lift,
    drag = null,
    hover = false,
    t = 0,
    last = 0,
    opening = 0,
    dirty = true;
  function reset() {
    angle = -0.57;
    lift = 0.38;
    dirty = true;
  }
  document.getElementById("rotate").onclick = reset;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, angle, lift];
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    angle = Math.max(
      -1.16,
      Math.min(1.16, drag[2] + (e.clientX - drag[0]) * 0.009),
    );
    lift = Math.max(
      0.08,
      Math.min(0.85, drag[3] + (e.clientY - drag[1]) * 0.005),
    );
    dirty = true;
  };
  canvas.onpointerup = (e) => {
    if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5)
      state.choose();
    drag = null;
  };
  canvas.onpointercancel = () => (drag = null);
  canvas.onpointerenter = () => {
    hover = true;
    dirty = true;
  };
  canvas.onpointerleave = () => {
    hover = false;
    dirty = true;
  };
  canvas.onkeydown = (e) => {
    if (e.key === "Enter") return state.choose();
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    angle = Math.max(
      -1,
      Math.min(1, angle + ({ ArrowLeft: -0.15, ArrowRight: 0.15 }[e.key] || 0)),
    );
    lift = Math.max(
      0.1,
      Math.min(0.8, lift + ({ ArrowUp: 0.1, ArrowDown: -0.1 }[e.key] || 0)),
    );
    dirty = true;
  };
  const shade = (x, y, X, Y, colors) => {
    const g = ctx.createLinearGradient(x, y, X, Y);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  };
  function sheet(path, fill, stroke, width = 1) {
    ctx.fillStyle = fill;
    ctx.fill(path);
    if (stroke) {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.stroke(path);
    }
  }
  function rect(x, y, w, h, r) {
    let p = new Path2D();
    p.roundRect(x, y, w, h, r);
    return p;
  }
  const back = new Path2D(
    "M-174 105V-119Q-174 -140 -151 -140H-55C-32 -140 -36 -113 -8 -113H152Q174 -113 174 -91V105Q174 126 151 126H-151Q-174 126 -174 105Z",
  );
  const front = rect(-174, -77, 348, 203, 21);
  const arrow = new Path2D(
    "M -11 56 L-11 5 L-36 30 L-50 16 L0 -34 L50 16 L36 30 L11 5 L11 56 Z",
  );
  const paper = rect(-154, -139, 308, 177, 12);
  let flow = 0,
    w,
    h,
    dpr,
    prev = "";
  new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    dpr = Math.min(2, devicePixelRatio);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    dirty = true;
  }).observe(canvas);
  function frame(now) {
    requestAnimationFrame(frame);
    if (!w || !h || document.hidden || now - last < 30) return;
    const tag = [
      state.paused,
      state.selected,
      state.active,
      state.progress,
      state.received,
      state.over,
    ].join("/");
    if (state.paused && !dirty && tag === prev) return;
    dirty = false;
    prev = tag;
    if (!state.paused) {
      const step = Math.min(60, now - last) / 1000;
      t += step;
      flow += step * (0.23 + state.pace * 0.17);
    }
    last = now;
    const mix = state.paused ? 1 : 0.14;
    yaw += (angle - yaw) * mix;
    pitch += (lift - pitch) * mix;
    opening +=
      ((state.over ? 1.45 : hover || state.selected ? 0.68 : 0) - opening) *
      mix;
    const a = yaw + (state.paused ? 0 : Math.sin(t * 0.7) * 0.047),
      c = Math.cos(a),
      s = Math.sin(a),
      p = Math.sin(pitch),
      q = Math.cos(pitch);
    const scale = Math.min(w / 495, h / 417);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w * 0.505, h * 0.487);
    ctx.scale(scale, scale);
    ctx.save();
    ctx.translate(0, 144);
    ctx.scale(1, 0.156);
    let shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 195);
    shadow.addColorStop(0, "#5227084a");
    shadow.addColorStop(0.54, "#71301022");
    shadow.addColorStop(1, "#a0471000");
    ctx.fillStyle = shadow;
    ctx.fillRect(-200, -200, 400, 400);
    ctx.restore();
    ctx.translate(0, Math.sin(t * 1.55) * 4 - 6);
    const plane = (z, lean, fn) => {
      ctx.save();
      ctx.transform(c, -s * p, -s * lean, q - c * p * lean, s * z, c * p * z);
      fn();
      ctx.restore();
    };
    if (state.active) {
      for (const side of [-1, 1]) {
        for (let lane = -1; lane <= 1; lane++) {
          const reach = Math.min((w / scale) * 0.48, 310);
          const path = (u) => [
            side * (70 + (reach - 70) * u),
            lane * (22 + 25 * u) + Math.cos(u * PI) * 21 - side * 42 * u,
          ];
          ctx.beginPath();
          for (let k = 0; k <= 40; k++) ctx.lineTo(...path(k / 40));
          ctx.strokeStyle = "#f97a3670";
          ctx.setLineDash([3, 6]);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
          for (let k = 0; k < 4; k++) {
            let u =
              (flow * (0.86 + lane * 0.1) + k * 0.25 + (lane + 2) * 0.38) % 1;
            if (state.received) u = 1 - u;
            const [x, y] = path(u);
            const r = 3 + 4 * Math.sin(u * PI);
            ctx.save();
            ctx.globalAlpha = Math.min(1, (1 - u) * 7);
            ctx.translate(x, y);
            ctx.scale(r, r);
            for (const [points, colour] of [
              [[-1, 0, 0, -0.55, 1, 0, 0, 0.55], "#ffb064"],
              [[-1, 0, 0, 0.55, 0, 1.55, -1, 1], "#ff712b"],
              [[1, 0, 0, 0.55, 0, 1.55, 1, 1], "#dc4106"],
            ]) {
              ctx.beginPath();
              for (let j = 0; j < 8; j += 2)
                ctx.lineTo(points[j], points[j + 1]);
              ctx.fillStyle = colour;
              ctx.fill();
            }
            ctx.restore();
          }
        }
      }
    }
    const spine = -38;
    for (let k = -6; k <= 0; k += 2)
      plane(spine + k, 0, () =>
        sheet(
          back,
          k
            ? "#ba3b00"
            : shade(-166, -135, 134, 140, [
                "#ffae48",
                "#ff7721",
                "#e74004",
                "#aa2b03",
              ]),
          "#ff7021",
          1,
        ),
      );
    plane(spine + 1, 0, () => sheet(back, "#0000", "#ffbe65", 2));
    for (let j = 0; j < 3; j++) {
      let move = state.active
        ? Math.pow(Math.max(0, Math.sin(t * (1.9 + state.pace) + j * 1.8)), 4)
        : 0;
      let y = 14 + j * 14 - opening * (17 - j * 2) - move * 15;
      plane(-27 + j * 16, 0.11 * j, () => {
        ctx.translate(0, y);
        ctx.rotate((j - 1) * 0.035);
        ctx.shadowColor = "#76270655";
        ctx.shadowBlur = 9;
        ctx.shadowOffsetY = 3;
        sheet(paper, ["#d6c9ae", "#e2dfd6", "#fffcf4"][j]);
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.shadowColor = "transparent";
        sheet(
          paper,
          shade(-154, -140, 100, 100, ["#ffffff", "#f7f5ed", "#cdc6b8"]),
          "#fff",
          2,
        );
        if (j === 2) {
          for (let l = 0; l < 4; l++)
            sheet(
              rect(-126, -115 + l * 13, l === 0 ? 85 : 215, 5, 2),
              "#b8b5a984",
            );
        }
      });
    }
    const slope = 0.34 + opening * 0.16;
    const depth = spine + 126 * slope + 18;
    for (let i = -9; i < 0; i++)
      plane(depth + i, slope, () =>
        sheet(
          front,
          shade(-174, -10, 174, 12, [
            "#ff8a26",
            "#fa5200",
            "#c43600",
            "#ff720c",
          ]),
        ),
      );
    plane(depth, slope, () => {
      ctx.save();
      ctx.clip(front);
      sheet(
        front,
        shade(-140, -85, 150, 140, [
          "#ffab36",
          "#ff7916",
          "#ff5600",
          "#ff4000",
          "#ef3800",
        ]),
      );
      sheet(
        front,
        shade(0, -77, 0, 126, [
          "#ffe39666",
          "#ff720000",
          "#fa460000",
          "#95260027",
        ]),
      );
      for (let x = -173; x <= 174; x += 4) {
        ctx.fillStyle = "#fffbd41b";
        ctx.fillRect(x, -78, 1.25, 210);
        ctx.fillStyle = "#b9280018";
        ctx.fillRect(x + 1.25, -78, 1, 210);
      }
      const center = 360 * Math.sin(a + 0.36);
      sheet(
        front,
        shade(center - 70, -40, center + 95, 60, [
          "#ffffff00",
          "#ffffef2f",
          "#ffffff00",
        ]),
      );
      if (state.active) {
        const y = 126 - state.progress * 203;
        ctx.fillStyle = "#8220003a";
        ctx.fillRect(-174, y, 348, 126 - y);
        ctx.fillStyle = "#ffe6a8";
        ctx.fillRect(-174, y, 348, 2);
      }
      ctx.translate(0, 16);
      if (state.received) ctx.rotate(PI);
      ctx.translate(0, -10);
      ctx.lineJoin = "round";
      ctx.translate(0, 3);
      sheet(arrow, "#a6330055", "#b4320033", 5);
      ctx.translate(0, -3);
      sheet(
        arrow,
        shade(-22, -22, 10, 58, ["#ffffff", "#fff5dc"]),
        "#fff8e9",
        3,
      );
      ctx.restore();
      sheet(
        front,
        "#0000",
        shade(0, -77, 0, 126, ["#ffe793", "#ffb554", "#ff6e1c", "#ff9244"]),
        2,
      );
      sheet(rect(-170, -73, 340, 194, 18), "#0000", "#ffedb040");
    });
  }
  requestAnimationFrame(frame);
}
