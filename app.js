const SCENE_WIDTH = 3064.5;
const SCENE_HEIGHT = 1155;
const SPRITE_COLUMNS = 3;
const SPRITE_ROWS = 2;
const SPRITE_SOURCE_RECTS = {
  4: { x: 420, y: 590, width: 480, height: 390 },
  5: { x: 900, y: 590, width: 620, height: 390 },
};

const viewer = document.querySelector("#viewer");
const scene = document.querySelector("#scene");
const progressFill = document.querySelector("#progressFill");
const progressMarker = document.querySelector("#progressMarker");
const chapterLabel = document.querySelector("#chapterLabel");
const zoomValue = document.querySelector("#zoomValue");
const motionToggle = document.querySelector("#motionToggle");
const motionLabel = document.querySelector("[data-motion-label]");
const storyCard = document.querySelector("#storyCard");
const storyTitle = document.querySelector("#storyTitle");
const storyBody = document.querySelector("#storyBody");
const enterImmersive = document.querySelector("#enterImmersive");

if (window.location.protocol === "file:") {
  enterImmersive.href = "http://localhost:4173/immersive.html";
}

const state = {
  cameraX: SCENE_WIDTH * 0.28,
  zoom: 1,
  baseScale: 1,
  tiltX: 0,
  tiltY: 0,
  targetTiltX: 0,
  targetTiltY: 0,
  dragging: false,
  pointerId: null,
  lastPointerX: 0,
  reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};

const chapters = [
  { at: 0, label: "01 · 市郊" },
  { at: 0.28, label: "02 · 河岸市集" },
  { at: 0.5, label: "03 · 虹橋" },
  { at: 0.72, label: "04 · 汴河舟行" },
  { at: 0.9, label: "05 · 城門人家" },
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getScale() {
  return state.baseScale * state.zoom;
}

function getBounds() {
  const visibleWidth = viewer.clientWidth / getScale();
  const halfVisible = Math.min(SCENE_WIDTH / 2, visibleWidth / 2);
  return {
    min: halfVisible,
    max: Math.max(halfVisible, SCENE_WIDTH - halfVisible),
  };
}

function getProgress() {
  const { min, max } = getBounds();
  return max === min ? 0 : clamp((state.cameraX - min) / (max - min), 0, 1);
}

function updateScene() {
  const scale = getScale();
  const { min, max } = getBounds();
  state.cameraX = clamp(state.cameraX, min, max);

  if (!state.dragging && !state.reducedMotion) {
    state.tiltX += (state.targetTiltX - state.tiltX) * 0.075;
    state.tiltY += (state.targetTiltY - state.tiltY) * 0.075;
  } else {
    state.tiltX *= 0.88;
    state.tiltY *= 0.88;
  }

  const translateX = viewer.clientWidth / 2 - state.cameraX * scale;
  const translateY = viewer.clientHeight / 2 - (SCENE_HEIGHT * scale) / 2;
  scene.style.transform = `translate3d(${translateX}px, ${translateY}px, 0) scale(${scale}) rotateX(${state.tiltY}deg) rotateY(${state.tiltX}deg)`;

  const progress = getProgress();
  const progressPercent = `${progress * 100}%`;
  progressFill.style.width = progressPercent;
  progressMarker.style.left = progressPercent;

  const chapter = [...chapters].reverse().find((item) => progress >= item.at) ?? chapters[0];
  chapterLabel.textContent = chapter.label;
  requestAnimationFrame(updateScene);
}

function recalculateBaseScale() {
  const verticalFit = (viewer.clientHeight - 26) / SCENE_HEIGHT;
  state.baseScale = clamp(verticalFit, 0.48, 0.88);
  const { min, max } = getBounds();
  state.cameraX = clamp(state.cameraX, min, max);
}

function panBy(screenPixels) {
  state.cameraX += screenPixels / getScale();
}

viewer.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button")) return;
  state.dragging = true;
  state.pointerId = event.pointerId;
  state.lastPointerX = event.clientX;
  viewer.classList.add("dragging");
  viewer.setPointerCapture(event.pointerId);
});

viewer.addEventListener("pointermove", (event) => {
  const rect = viewer.getBoundingClientRect();

  if (state.dragging && event.pointerId === state.pointerId) {
    const delta = event.clientX - state.lastPointerX;
    panBy(-delta);
    state.lastPointerX = event.clientX;
    return;
  }

  const normalizedX = (event.clientX - rect.left) / rect.width - 0.5;
  const normalizedY = (event.clientY - rect.top) / rect.height - 0.5;
  state.targetTiltX = clamp(normalizedX * 2.2, -1.1, 1.1);
  state.targetTiltY = clamp(normalizedY * -1.5, -0.75, 0.75);
});

function stopDragging(event) {
  if (event.pointerId !== state.pointerId) return;
  state.dragging = false;
  state.pointerId = null;
  viewer.classList.remove("dragging");
}

viewer.addEventListener("pointerup", stopDragging);
viewer.addEventListener("pointercancel", stopDragging);
viewer.addEventListener("pointerleave", () => {
  state.targetTiltX = 0;
  state.targetTiltY = 0;
});

viewer.addEventListener("wheel", (event) => {
  event.preventDefault();
  const dominantDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  panBy(dominantDelta * 1.25);
}, { passive: false });

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") panBy(-150);
  if (event.key === "ArrowRight") panBy(150);
  if (event.key === "Escape") storyCard.classList.add("is-hidden");
});

function changeZoom(delta) {
  state.zoom = clamp(state.zoom + delta, 0.78, 1.28);
  zoomValue.value = `${Math.round(state.zoom * 100)}%`;
  zoomValue.textContent = zoomValue.value;
}

document.querySelector("#zoomIn").addEventListener("click", () => changeZoom(0.1));
document.querySelector("#zoomOut").addEventListener("click", () => changeZoom(-0.1));

motionToggle.addEventListener("click", () => {
  const isPaused = !scene.classList.contains("motion-off");
  scene.classList.toggle("motion-off", isPaused);
  motionToggle.setAttribute("aria-pressed", String(!isPaused));
  motionToggle.setAttribute("aria-label", isPaused ? "Resume motion" : "Pause motion");
  motionLabel.textContent = isPaused ? "靜止" : "動態";
});

document.querySelectorAll(".hotspot").forEach((hotspot) => {
  hotspot.addEventListener("click", () => {
    storyTitle.textContent = hotspot.dataset.title;
    storyBody.textContent = hotspot.dataset.body;
    storyCard.classList.remove("is-hidden");
  });
});

document.querySelector("#storyClose").addEventListener("click", () => {
  storyCard.classList.add("is-hidden");
});

function isBackgroundPixel(data, offset) {
  const r = data[offset];
  const g = data[offset + 1];
  const b = data[offset + 2];
  return r > 218 && g > 218 && b > 218 && Math.max(r, g, b) - Math.min(r, g, b) < 14;
}

function clearConnectedBackground(context, width, height) {
  const imageData = context.getImageData(0, 0, width, height);
  const { data } = imageData;
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = y * width + x;
    if (visited[index] || !isBackgroundPixel(data, index * 4)) return;
    visited[index] = 1;
    queue[tail++] = index;
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const index = queue[head++];
    data[index * 4 + 3] = 0;
    const x = index % width;
    const y = Math.floor(index / width);
    enqueue(x - 1, y);
    enqueue(x + 1, y);
    enqueue(x, y - 1);
    enqueue(x, y + 1);
  }

  context.putImageData(imageData, 0, 0);
}

function loadActors() {
  const spriteSheet = new Image();
  spriteSheet.src = "assets/on99-role-sprites.png";
  spriteSheet.addEventListener("load", () => {
    const cellWidth = Math.floor(spriteSheet.naturalWidth / SPRITE_COLUMNS);
    const cellHeight = Math.floor(spriteSheet.naturalHeight / SPRITE_ROWS);

    document.querySelectorAll("[data-sprite]").forEach((actor) => {
      const spriteIndex = Number(actor.dataset.sprite);
      const sourceRect = SPRITE_SOURCE_RECTS[spriteIndex] ?? {
        x: (spriteIndex % SPRITE_COLUMNS) * cellWidth,
        y: Math.floor(spriteIndex / SPRITE_COLUMNS) * cellHeight,
        width: cellWidth,
        height: cellHeight,
      };
      const canvas = document.createElement("canvas");
      canvas.width = sourceRect.width;
      canvas.height = sourceRect.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(
        spriteSheet,
        sourceRect.x,
        sourceRect.y,
        sourceRect.width,
        sourceRect.height,
        0,
        0,
        sourceRect.width,
        sourceRect.height,
      );
      clearConnectedBackground(context, sourceRect.width, sourceRect.height);
      actor.append(canvas);
    });
  });
}

window.addEventListener("resize", recalculateBaseScale);
recalculateBaseScale();
loadActors();
requestAnimationFrame(updateScene);
