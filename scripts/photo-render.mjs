import sharp from 'sharp'

// Straighten measured verticals by sampling only between the two real frame edges.
// Linear variation of the left/right margins allows for converging lines.
// A bounded cubic kernel avoids ringing around doors and the edge of a wall.
function align(rgb, w, h, [lt, rt, lb, rb]) {
  const out = Buffer.alloc(rgb.length)
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1)
    const start = lt + (lb - lt) * t
    const scale = 1 - start - (rt + (rb - rt) * t)
    for (let x = 0; x < w; x++) {
      const u = start * (w - 1) + x * scale
      const k = Math.floor(u)
      const f = u - k
      for (let c = 0; c < 3; c++) {
        const i = 3 * (y * w + k) + c
        const a = rgb[k ? i - 3 : i]
        const b = rgb[i]
        const d = rgb[k + 1 < w ? i + 3 : i]
        const e = rgb[k + 2 < w ? i + 6 : k + 1 < w ? i + 3 : i]
        const value = b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)))
        out[3 * (y * w + x) + c] = Math.round(Math.min(Math.max(b, d), Math.max(Math.min(b, d), value)))
      }
    }
  }
  return out
}

// Separable sliding windows in float, to avoid banding on pearlescent gradients.
function smooth(src, w, h, radius, passes) {
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  const span = 2 * radius + 1
  for (let p = 0; p < passes; p++) {
    const a = p ? out : src
    for (let y = 0; y < h; y++) {
      const row = y * w
      let sum = a[row] * (radius + 1)
      for (let x = 1; x <= radius; x++) sum += a[row + x]
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / span
        sum += a[row + Math.min(x + radius + 1, w - 1)] - a[row + Math.max(0, x - radius)]
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = tmp[x] * (radius + 1)
      for (let y = 1; y <= radius; y++) sum += tmp[y * w + x]
      for (let y = 0; y < h; y++) {
        out[y * w + x] = sum / span
        sum += tmp[Math.min(y + radius + 1, h - 1) * w + x] - tmp[Math.max(0, y - radius) * w + x]
      }
    }
  }
  return out
}

const soft = (value, limit) => value / (1 + Math.abs(value) / limit)
const byte = (value) => Math.round(Math.max(0, Math.min(255, value)))
function develop(rgb, w, h, edit) {
  const { curve, white, saturation, detail, noise, vertical = 0, horizontal = 0 } = edit
  const points = [0, ...curve, 255]
  const lut = Float32Array.from({ length: 256 }, (_, i) => {
    const k = i >> 5
    return points[k] + ((points[k + 1] - points[k]) * (i % 32)) / (k === 7 ? 31 : 32)
  })
  const y = new Float32Array(w * h)
  for (let i = 0; i < y.length; i++)
    y[i] = 0.2126 * rgb[3 * i] + 0.7152 * rgb[3 * i + 1] + 0.0722 * rgb[3 * i + 2]
  const fine = smooth(y, w, h, 1, 1)
  const mid = smooth(fine, w, h, 3, 2)
  const broad = smooth(mid, w, h, 15, 3)
  const out = Buffer.alloc(rgb.length)
  for (let i = 0; i < y.length; i++) {
    const u = (i % w) / (w - 1),
      v = Math.floor(i / w) / (h - 1)
    const l = y[i]
    const protect = Math.max(0, Math.min(1, l / 48, (255 - l) / 40))
    const grain = l - fine[i]
    // Reduce low-amplitude noise more than crisp relief or lettering.
    const attenuation = noise / (1 + (grain * grain) / 17)
    const texture =
      (detail[0] - attenuation) * soft(grain, 22) +
      detail[1] * soft(fine[i] - mid[i], 18) +
      detail[2] * soft(mid[i] - broad[i], 20)
    const tilt = (u * 2 - 1) * horizontal + (v * 2 - 1) * vertical
    const tone = lut[Math.floor(l)] * (1 - (l % 1)) + lut[Math.min(255, Math.ceil(l))] * (l % 1)
    // Taper the exposure change before any individual colour channel clips.
    const delta = tone - l + protect * (tilt + texture)
    const high = Math.max(rgb[3 * i], rgb[3 * i + 1], rgb[3 * i + 2])
    const low = Math.min(rgb[3 * i], rgb[3 * i + 1], rgb[3 * i + 2])
    const room = delta > 0 ? 255 - high : low
    const adjusted = l + delta * Math.min(1, room / (Math.abs(delta) + 9))
    const cool = edit.silver ? Math.max(0, Math.min(1, (rgb[3 * i + 2] - rgb[3 * i]) / 12)) : 0
    for (let c = 0; c < 3; c++) {
      const cast = white[c] + cool * (c === 0 ? 2 : c === 2 ? -5 : 0)
      out[3 * i + c] = byte(adjusted + protect * cast + (rgb[3 * i + c] - l) * saturation)
    }
  }
  // Soften colour speckle separately from luminance. Cross-colour edges are protected.
  for (let c = 0; c < 3; c++) {
    const delta = new Float32Array(y.length)
    for (let i = 0; i < y.length; i++) delta[i] = rgb[3 * i + c] - y[i]
    const mean = smooth(delta, w, h, 1, 2)
    for (let i = 0; i < y.length; i++) {
      const d = mean[i] - delta[i]
      out[3 * i + c] = byte(out[3 * i + c] + (d * Math.min(0.8, noise * 2)) / (1 + (d * d) / 30))
    }
  }
  return out
}

export async function renderPhoto(bytes, edit) {
  const [left, top, right, bottom] = edit.crop ?? [0, 0, 0, 0]
  const im = sharp(bytes, { failOn: 'warning', limitInputPixels: 40_000_000 })
  const meta = await im.metadata()
  const width = meta.width - left - right,
    height = meta.height - top - bottom
  const raw = { width, height, channels: 3 }
  const pixels = await im
    .extract({ left, top, width, height })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer()
  const original = edit.edges ? align(pixels, width, height, edit.edges) : pixels
  const developed = develop(original, width, height, edit)
  // Every size starts from the same uncompressed RGB buffer, never from another WebP.
  async function encode(size, quality) {
    const image = sharp(developed, { raw })
    if (size < width) image.resize({ width: size, withoutEnlargement: true, kernel: 'lanczos3' })
    return image.webp({ quality, effort: 5, smartSubsample: true }).toBuffer()
  }
  return {
    width,
    height,
    encode,
    reference: () => sharp(original, { raw }).webp({ lossless: true, effort: 3 }).toBuffer(),
  }
}
