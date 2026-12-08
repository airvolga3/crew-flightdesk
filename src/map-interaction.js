const routeCameras = new Map();
const routeMapControls = new WeakMap();

function mapCamera(key) {
  if (!routeCameras.has(key)) routeCameras.set(key, { zoom: 1, x: 0, y: 0 });
  return routeCameras.get(key);
}

function bindRouteMap(canvas, camera, draw, onTap) {
  if (routeMapControls.has(canvas)) return;
  const pointers = new Map();
  let shifted = false;
  let frame = 0;

  const redraw = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; if (canvas.isConnected) draw(); });
  };
  const clamp = () => {
    camera.x = Math.max(-canvas.clientWidth * camera.zoom, Math.min(canvas.clientWidth * camera.zoom, camera.x));
    camera.y = Math.max(-canvas.clientHeight * camera.zoom, Math.min(canvas.clientHeight * camera.zoom, camera.y));
  };
  const zoomAt = (factor, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) => {
    const zoom = Math.max(0.7, Math.min(10, camera.zoom * factor));
    const grow = zoom / camera.zoom;
    const dx = x - canvas.clientWidth / 2;
    const dy = y - canvas.clientHeight / 2;
    camera.x = dx - (dx - camera.x) * grow;
    camera.y = dy - (dy - camera.y) * grow;
    camera.zoom = zoom;
    clamp();
    redraw();
  };
  const pan = (dx, dy) => {
    camera.x += dx;
    camera.y += dy;
    clamp();
    redraw();
  };
  const reset = () => { Object.assign(camera, { zoom: 1, x: 0, y: 0 }); redraw(); };
  const local = event => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const gap = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
  const middle = ([a,b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) shifted = false;
    else shifted = true;
    const point = local(event);
    pointers.set(event.pointerId, { ...point, origin: point });
    if (event.isTrusted) canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const point = local(event);
    const pair = [...pointers.values()];
    pointers.set(event.pointerId, { ...point, origin: previous.origin });
    if (pair.length === 2) {
      const after = [...pointers.values()];
      const start = middle(pair);
      const end = middle(after);
      if (gap(pair) > 3) zoomAt(gap(after) / gap(pair), start.x, start.y);
      pan(end.x - start.x, end.y - start.y);
    } else if (shifted || Math.hypot(point.x - previous.origin.x, point.y - previous.origin.y) > 5) {
      const from = shifted ? previous : previous.origin;
      shifted = true;
      pan(point.x - from.x, point.y - from.y);
    }
  });
  const release = event => {
    if (!pointers.delete(event.pointerId)) return;
    if (event.type === 'pointerup' && !shifted) {
      const { x, y } = local(event);
      onTap(x, y, draw());
    }
  };
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, release);
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const { x, y } = local(event);
    zoomAt(event.deltaY < 0 ? 1.18 : 1 / 1.18, x, y);
  }, { passive: false });
  canvas.addEventListener('keydown', event => {
    const arrows = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
    if (Object.hasOwn(arrows, event.key)) pan(...arrows[event.key]);
    else if (['=', '+'].includes(event.key)) zoomAt(1.35);
    else if (event.key === '-') zoomAt(1 / 1.35);
    else if (event.key === 'Home') reset();
    else return;
    event.preventDefault();
  });
  routeMapControls.set(canvas, { reset, in: () => zoomAt(1.4), out: () => zoomAt(1 / 1.4) });
}

function chartPicked(scene, x, y) {
  return scene?.markers.reduce((nearest, marker) => {
    const separation = Math.hypot(x - marker.x, y - marker.y);
    return separation <= 20 && (!nearest || separation < nearest.separation) ? { ...marker, separation } : nearest;
  }, null);
}

function mapZoomButtons(canvas) {
  return '<div class="map-tools" role="group" aria-label="Масштаб карты">' +
    '<button type="button" class="action" data-chart="' + canvas + '" data-zoom="in" aria-label="Приблизить">+</button>' +
    '<button type="button" class="action" data-chart="' + canvas + '" data-zoom="out" aria-label="Отдалить">−</button>' +
    '<button type="button" class="action" data-chart="' + canvas + '" data-zoom="reset">Вписать</button></div>';
}

function expandMapButton(source) {
  return '<button type="button" class="action" data-expand-map="' + source + '">На весь экран ↗</button>';
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-chart]');
  if (button) routeMapControls.get(document.getElementById(button.dataset.chart))?.[button.dataset.zoom]();
});
