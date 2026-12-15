import {
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  NoColorSpace,
  NormalBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three'

// The home page's cards, drawn with WebGL (three.js) on desktop.
//
// The CSS cards (BlurMedia) build their progressive blur from a stack of
// copies of the picture, each blurred a fixed amount and cross-faded into the
// next: a handful of steps, at a real cost per step. Here one shader works the
// blur out for every pixel instead, so it grows continuously from the top of
// the card down into the glow, with no steps at all, and it costs the same
// however smooth it is.
//
// Everything else about the cards matches the CSS version, read from the same
// places: their position and size in the stack (the HTML card, which stays on
// top for the title, the link and the hover), the slow drift of the picture
// under the blur, the parallax (--par), the turn toward the cursor (--tx /
// --ty), the tail leaning with the cursor's movement (--tail-x / --tail-y), the
// hover fill (data-active, --contrast), the fade into the distance (--fade)
// and the entrance (the card's opacity). Two things only the WebGL cards do:
// a card on its way to the front is out of focus (--defocus), and each card
// dissolves just above the card in front of it, so the stack reads as solid
// cards one behind another and the front card's title sits on clear ground.

const VERT = /* glsl */ `
uniform vec4 uRect;   // the card: left, top, width, height (CSS px, in the canvas)
uniform vec2 uView;   // the canvas size (CSS px)
uniform vec2 uTilt;   // --tx, --ty
uniform float uDefocus;
out vec2 vLocal;      // this point on the card, in CSS px from its top-left corner

void main() {
  float w = uRect.z, h = uRect.w;
  // the quad covers the card and the glow around it
  float spill = 3.0 * uDefocus;
  vec2 lo = vec2(-0.6 * h - spill, -6.0 - spill);
  vec2 hi = vec2(w + 0.6 * h + spill, 1.4 * h);
  vec2 local = mix(lo, hi, vec2(position.x + 0.5, 0.5 - position.y));
  vLocal = local;

  // The turn toward the cursor, as the CSS does it on .media:
  // perspective(5h) rotateY(tx * 9deg) rotateX(ty * -7deg), about its middle.
  vec3 p = vec3(local - vec2(w, h) * 0.5, 0.0);
  float ax = radians(uTilt.y * -7.0), ay = radians(uTilt.x * 9.0);
  p = vec3(p.x, p.y * cos(ax) - p.z * sin(ax), p.y * sin(ax) + p.z * cos(ax));
  p = vec3(p.x * cos(ay) + p.z * sin(ay), p.y, -p.x * sin(ay) + p.z * cos(ay));
  float persp = 1.0 - p.z / (5.0 * h);

  vec2 screen = uRect.xy + vec2(w, h) * 0.5 + p.xy / persp;
  vec2 ndc = vec2(screen.x / uView.x * 2.0 - 1.0, 1.0 - screen.y / uView.y * 2.0);
  // handing the GPU the perspective (w) keeps the picture undistorted across the quad
  gl_Position = vec4(ndc * persp, 0.0, persp);
}
`

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexSize;  // the picture's size (px)
uniform vec4 uRect;
uniform vec2 uTilt;
uniform vec2 uTail;     // --tail-x, --tail-y
uniform float uTime;
uniform float uIndex;   // the card's place in the row: offsets its drift
uniform float uPar;     // --par
uniform float uDefocus; // --defocus: extra blur all over (px)
uniform vec3 uCut;      // where the card in front begins (framebuffer y, px), the fade's length, how solid that card is
uniform float uMotion;  // 0 with reduced motion: the picture holds still
uniform float uSolid;   // the hover fill, 0..1
uniform vec3 uContrast; // its colour
uniform float uOpacity;
in vec2 vLocal;
layout(location = 0) out vec4 outColor;

const float EDGE = 1.35;     // the card edge's own softness (--edge-blur)
const float TOP_BLUR = 10.0; // the picture's blur at the top of the card
const float MAX_BLUR = 0.17; // the blur at the bottom, as a fraction of the card height
const float TAU = 6.28318530718;

// the normal distribution's CDF: how much of a blurred edge covers a point
float cover(float x) {
  return 0.5 * (1.0 + tanh(0.7978845608 * (x + 0.044715 * x * x * x)));
}

float easeInOut(float x) { return x * x * (3.0 - 2.0 * x); }

// 0..1..0 over 2 * period seconds: an "alternate" CSS animation
float swing(float t, float period) {
  float c = mod(t / period, 2.0);
  return easeInOut(c < 1.0 ? c : 2.0 - c);
}

void main() {
  float w = uRect.z, h = uRect.w;

  // The tail: the deeper and blurrier, the more it leans with the cursor's
  // movement and away from where the cursor is (as useBlurTail / useBlurDepth).
  float depth = clamp(vLocal.y / h, 0.0, 1.0);
  vec2 lean = vec2(uTail.x * 0.16 - uTilt.x * 0.1, uTail.y * 0.11 - uTilt.y * 0.07) * depth * h;
  vec2 p = vLocal - lean;
  depth = clamp(p.y / h, 0.0, 1.0);

  // How blurred this depth is: the card's sides and bottom soften from a
  // crisp edge, the picture from TOP_BLUR, both growing down to MAX_BLUR.
  float edge = EDGE + uDefocus;
  float grow = MAX_BLUR * h * pow(depth, 1.39);
  float sideBlur = edge + grow;
  float blur = max(TOP_BLUR + uDefocus, sideBlur);
  float bottomBlur = edge + MAX_BLUR * h;

  // how much of the blurred card covers this point, faded out below (as the
  // CSS glow's mask), and out again just above the card in front
  float hidden = 1.0 - smoothstep(uCut.x, uCut.x + uCut.y, gl_FragCoord.y);
  float alpha = cover(p.x / sideBlur) * cover((w - p.x) / sideBlur)
    * cover(p.y / edge) * cover((h - p.y) / bottomBlur)
    * (1.0 - smoothstep(0.4 * h, 1.32 * h, p.y))
    * (1.0 - uCut.z * hidden)
    * uOpacity;
  if (alpha < 0.002) discard;

  // Where on the picture: the nearest point of the card, then undo the
  // picture's drift (a slow loop, a breathing zoom, a slight turn), the
  // parallax shift and the cover fit, as the CSS animates .media-img.
  vec2 c = clamp(p, vec2(0.0), vec2(w, h)) - vec2(w, h) * 0.5;
  float t = uTime;
  float phase = fract((t + uIndex * 2.3) / 12.0) * TAU;
  vec2 pan = vec2(0.09 * w * cos(phase), 0.05 * h * sin(phase)) * uMotion;
  float zoom = 1.45 + 0.08 * swing(t + uIndex * 1.1, 5.0) * uMotion;
  float turn = radians(mix(-3.0, 3.0, swing(t + uIndex * 1.7, 8.0))) * uMotion;
  vec2 v = c - pan;
  v = vec2(v.x * cos(turn) + v.y * sin(turn), -v.x * sin(turn) + v.y * cos(turn));
  v = v / zoom - vec2(0.0, uPar * 0.05 * h) * uMotion;
  float fit = max(w / uTexSize.x, h / uTexSize.y);
  vec2 uv = v / (uTexSize * fit) + 0.5;

  // A gaussian blur of that radius: taps spread over a disc (a golden-angle
  // spiral) weighted by the bell curve, read from the picture's mipmaps at a
  // level matching their spacing, so it stays smooth at any radius.
  float sigma = blur / (zoom * fit); // in the picture's own pixels
  float lod = max(0.0, log2(sigma * 0.75));
  vec3 sum = vec3(0.0);
  float total = 0.0;
  const int TAPS = 24;
  for (int k = 0; k < TAPS; k++) {
    float r = sqrt((float(k) + 0.5) / float(TAPS)) * 2.5;
    float a = float(k) * 2.39996323;
    float wgt = exp(-0.5 * r * r);
    sum += textureLod(uTex, uv + vec2(cos(a), sin(a)) * r * sigma / uTexSize, lod).rgb * wgt;
    total += wgt;
  }
  vec3 color = mix(sum / total, uContrast, uSolid);

  // a whisper of noise, so the long faint fade of the glow can't show 8-bit steps
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  outColor = vec4(color * alpha + noise / 255.0, alpha); // premultiplied
}
`

type Card = {
  el: HTMLElement
  media: HTMLElement
  mesh: Mesh<PlaneGeometry, ShaderMaterial>
  solid: number
}

export type GlCards = {
  /** Draw a frame. Call after the page has scrolled for this frame. */
  render: (now: number) => void
  dispose: () => void
}

const hexColor = (css: string) => {
  const m = css.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return new Vector3(0, 0, 0)
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return new Vector3(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255)
}

/**
 * Draws the cards in `list` (the .projects list) on `canvas`. Resolves once
 * every picture has loaded and the first frame is drawn; rejects if WebGL or a
 * picture isn't available, and the CSS cards stay.
 */
export async function createGlCards(canvas: HTMLCanvasElement, list: HTMLElement): Promise<GlCards> {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true })
  renderer.outputColorSpace = LinearSRGBColorSpace // colours pass through untouched, as CSS blends them
  renderer.setClearColor(0x000000, 0)
  const scene = new Scene()
  const camera = new OrthographicCamera() // unused: the vertex shader places everything itself
  const geometry = new PlaneGeometry(1, 1)
  const loader = new TextureLoader()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const els = [...list.querySelectorAll<HTMLElement>('.project')]
  let textures: Texture[] = []
  try {
    textures = await Promise.all(
      els.map((el) => {
        const src = el.querySelector<HTMLImageElement>('.media-img')!.getAttribute('src')!
        return loader.loadAsync(src).then((tex) => {
          tex.colorSpace = NoColorSpace
          tex.flipY = false
          tex.generateMipmaps = true
          tex.minFilter = LinearMipmapLinearFilter
          tex.magFilter = LinearFilter
          return tex
        })
      }),
    )
  } catch (err) {
    renderer.dispose()
    throw err
  }

  const view = new Vector2()
  const tail = new Vector2()
  const cards: Card[] = els.map((el, i) => {
    const tex = textures[i]
    const img = tex.image as { width: number; height: number }
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      premultipliedAlpha: true,
      blending: NormalBlending,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTex: { value: tex },
        uTexSize: { value: new Vector2(img.width, img.height) },
        uRect: { value: new Vector4() },
        uView: { value: view },
        uTilt: { value: new Vector2() },
        uTail: { value: tail },
        uTime: { value: 0 },
        uIndex: { value: i },
        uPar: { value: 0 },
        uMotion: { value: reduced ? 0 : 1 },
        uSolid: { value: 0 },
        uContrast: { value: new Vector3() },
        uOpacity: { value: 1 },
        uDefocus: { value: 0 },
        uCut: { value: new Vector3() },
      },
    })
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    scene.add(mesh)
    return { el, media: el.querySelector<HTMLElement>('.media')!, mesh, solid: 0 }
  })

  let last = 0
  let width = 0
  let height = 0
  const num = (el: HTMLElement, name: string, fallback = 0) => {
    const v = parseFloat(el.style.getPropertyValue(name))
    return Number.isNaN(v) ? fallback : v
  }

  const render = (now: number) => {
    const box = canvas.getBoundingClientRect()
    // off screen (the intro or the page's end is showing): nothing to draw
    if (box.bottom <= 0 || box.top >= window.innerHeight) return
    if (box.width !== width || box.height !== height) {
      width = box.width
      height = box.height
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(width, height, false)
    }
    view.set(width, height)
    tail.set(num(list, '--tail-x'), num(list, '--tail-y'))
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    const contrast = hexColor(getComputedStyle(document.documentElement).getPropertyValue('--contrast'))
    const fade = 1 - Math.exp(-dt / 0.16) // the hover fill eases in and out (~0.5s, as .media-solid)

    const dpr = renderer.getPixelRatio()
    // nearest first (the stack puts nearer cards higher, by z-index), each
    // drawn over the ones behind it
    const depth = (card: Card) => parseInt(card.el.style.zIndex) || 0
    const nearestFirst = [...cards].sort((a, b) => depth(b) - depth(a))
    let ahead: { top: number; scale: number; fade: number } | null = null // the card in front of this one
    for (const card of nearestFirst) {
      card.mesh.renderOrder = depth(card)
      const r = card.media.getBoundingClientRect()
      const u = card.mesh.material.uniforms
      const cardFade = num(card.el, '--fade', 1)
      u.uRect.value.set(r.left - box.left, r.top - box.top, r.width, r.height)
      u.uTilt.value.set(num(card.el, '--tx'), num(card.el, '--ty'))
      u.uPar.value = num(card.el, '--par')
      u.uDefocus.value = num(card.el, '--defocus')
      u.uTime.value = now / 1000
      card.solid += ((card.el.hasAttribute('data-active') ? 1 : 0) - card.solid) * fade
      u.uSolid.value = card.solid
      u.uContrast.value.copy(contrast)
      u.uOpacity.value = (parseFloat(getComputedStyle(card.el).opacity) || 0) * cardFade
      // Dissolve just above where the card in front begins (the top of its
      // title), as much as that card is there.
      if (ahead) {
        const cut = ahead.top - box.top - 10 * ahead.scale
        u.uCut.value.set((height - cut) * dpr, 64 * ahead.scale * dpr, ahead.fade)
      } else u.uCut.value.set(0, 1, 0)
      const own = card.el.getBoundingClientRect()
      ahead = { top: own.top, scale: own.width / (card.el.offsetWidth || 1), fade: cardFade }
      // skip cards well off screen or faded out
      card.mesh.visible = u.uOpacity.value > 0.002 && r.right > -r.height && r.left < width + r.height
    }
    renderer.render(scene, camera)
  }

  // If a shader didn't compile, give up and keep the CSS cards.
  const failed = () => {
    for (const card of cards) card.mesh.material.dispose()
    textures.forEach((t) => t.dispose())
    geometry.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  renderer.compile(scene, camera)
  render(performance.now())
  const programs = (renderer.info.programs ?? []) as { diagnostics?: { runnable: boolean } }[]
  if (programs.length === 0 || programs.some((p) => p.diagnostics && !p.diagnostics.runnable)) {
    failed()
    throw new Error('glCards: shader did not compile')
  }

  return {
    render,
    dispose: () => {
      for (const card of cards) card.mesh.material.dispose()
      textures.forEach((t) => t.dispose())
      geometry.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
