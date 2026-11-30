// Animation helpers shared by the scenes. A scene is a pure function of time: it defines
// window.DURATION (seconds) and window.render(t), which sets every element from t alone, so
// any frame renders the same whichever came before it.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
// 0 before `start`, 1 after `start + dur`, eased in between.
const tween = (t, start, dur) => ease(clamp((t - start) / dur));
// 0 to 1 and back over `start` to `end`, with `fade` seconds at each end.
const window_ = (t, start, end, fade = 0.4) => Math.min(tween(t, start, fade), 1 - tween(t, end - fade, fade));
// A ring that grows and fades, once a second from `start`.
const pulse = (t, start, end) => (t < start || t > end ? -1 : ((t - start) % 1));

const SVGNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
}

// A path that draws itself: set its progress from 0 to 1.
function drawable(path) {
  const len = path.getTotalLength();
  path.style.strokeDasharray = len + ' ' + len;
  return (p) => {
    path.style.strokeDashoffset = len * (1 - p);
    path.style.opacity = p > 0 ? 1 : 0;
  };
}
