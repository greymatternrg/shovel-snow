// Snow over backdrops/snow.svg: flakes in five depths fall, sway and drift on a slow breeze, and pile up on the
// message box and along the bottom of the window. The app tells a scene where the message box and the mouse are, and
// nothing about the messages.
// The app always blurs a strip of 24 points around the message box, whatever the glass setting, so this scene draws
// no pile there: settle.tsx lays the snow on the box, in front of the blur.
// The mouse: moving it sets the air moving, and the gust drifts on, spreads and dies down by itself. A click
// does nothing to the flakes; dragging along a pile with the button held brushes the snow off, and it grows back.
import {
  buffer, clamp, composer, dt, exp, floor, int, length, max, min, mix, picture, pointers, shader, sin, size, smoothstep,
  step, time, unsigned, vec2, vec4,
} from 'claude-code/shader'
import type { Buffer, int as Int } from 'claude-code/shader'

const turned = (h: Int, by: number) => (h << by) | (h >>> (32 - by))
const cellMix = (ix: number, iy: number, salt: number) => {
  let h = int(int(ix) * 0x181f02b7 + int(iy) * 0x317adc0d + salt)
  h = int((h ^ turned(h, 9) ^ turned(h, 22)) * 0x75ffbd1f)
  h = int(h + (h >>> 12))
  return int((h * 0x7a31bd2b) ^ (h >>> 18))
}
const share = (h: Int, from: number) => unsigned((h >>> from) & 1023) / 1024

// One depth of snow: a sheet of cells sliding down, one flake in most of them. A flake stays inside its cell.
// Most flakes of a depth are small and a few are big, each with its own brightness and sway. "lit" is how much light
// falls on the depth, 0 to 1: near flakes are all bright, far ones differ and are dimmer. Every edge is crisp.
const flakes = (q: vec2, cell: number, speed: number, big: number, lit: number, px: number, salt: number) => {
  const column = floor(q.x / cell)
  const lane = cellMix(column, 7, salt)
  const y = q.y + time * speed * (0.7 + 0.6 * share(lane, 0)) + share(lane, 10) * 900
  const row = floor(y / cell)
  const h = cellMix(column, row, salt + 1)
  // A second draw from the same mix, which costs less than a new one.
  const k = int((h * 0x1ed77a81) ^ (h >>> 11))
  const luck = share(h, 20)
  const radius = big * (0.35 + 0.65 * luck * luck)
  // A flake finer than a pixel is drawn a pixel wide and fainter, so it does not blink as it falls.
  const drawn = max(radius, px * 0.8)
  const sway = (0.05 + 0.1 * share(k, 0)) * sin(time * (0.3 + 0.9 * share(k, 10)) + share(k, 20) * 6.283)
  const at = vec2((column + 0.5 + (share(h, 0) - 0.5) * 0.5 + sway) * cell, (row + 0.2 + 0.6 * share(h, 10)) * cell)
  const d = length(vec2(vec2(q.x, y) - at))
  const light = mix(0.35 + 0.5 * share(k, 5), 0.9 + 0.1 * share(k, 5), lit) * min(1, radius / drawn) * step(0.22, share(k, 15))
  return clamp(0.5 + (drawn - d) / px, 0, 1) * light
}

// The top of a drift: soft lumps, 0.55 to 1.
const lumps = (x: number) => 0.775 + 0.11 * sin(x * 0.021) + 0.075 * sin(x * 0.053 + 1.3) + 0.04 * sin(x * 0.117 + 4)

// The blurred strip's width, with a little to spare.
const STRIP = 27

// How much a moving mouse at one place is brushing a pile whose top is at "top": 0 to 1.
const brushing = (y: number, top: number, moved: number) =>
  (1 - smoothstep(16, 34, max(y - top, top - y))) * smoothstep(0.3, 3, moved)

// The wind the mouse makes: how fast the air moves here in points a second.
const wind: Buffer = buffer({ scale: 0.125, float: 16, filter: 'linear' }, (p): vec4 => {
  // The air here came from upwind, so a gust travels on after the mouse has stopped, and it mixes with the air around.
  const here = wind.at(p.cell)
  const from = vec2(p.uv - (here.xy * dt) / size)
  const reach = vec2(14 / size.x, 14 / size.y)
  const around = vec4(
    (wind.sample(vec2(from + vec2(reach.x, 0))) + wind.sample(vec2(from - vec2(reach.x, 0))) +
      wind.sample(vec2(from + vec2(0, reach.y))) + wind.sample(vec2(from - vec2(0, reach.y)))) * 0.25,
  )
  const was = vec4(mix(wind.sample(from), around, min(1, dt * 9)))
  let speed = vec2(was.xy * exp(-dt / 0.9))
  for (const finger of pointers) {
    const present = 1 - step(0.0001, finger.gone)
    const off = vec2(p.point - finger.at)
    const d = length(off)
    const move = vec2(finger.at - finger.was)
    speed = vec2(speed + move * exp(-(d * d) / 14000) * present * 0.42)
  }
  speed = vec2(speed * min(1, 170 / max(length(speed), 1)))
  return vec4(speed, 0, 0)
})

// How far the wind has carried the flakes here, in points. They stay where it left them: it eases out over so many
// seconds that no flake is seen going back.
const air: Buffer = buffer({ scale: 0.125, float: 16, filter: 'linear' }, (p): vec4 => {
  const blown = wind.sample(p.uv)
  const from = vec2(p.uv - (blown.xy * dt) / size)
  const carried = vec2(air.sample(from).xy * exp(-dt / 7) + blown.xy * dt)
  // Never so far that the flakes smear.
  return vec4(carried * min(1, 80 / max(length(carried), 1)), 0, 0)
})

// How much of the floor's pile is brushed off, along the window's width.
const swept: Buffer = buffer({ size: [256, 1], float: 16, filter: 'linear' }, (p): vec4 => {
  const was = swept.at(p.cell)
  let ground = was.x * exp(-dt / 45)
  const x = p.uv.x * size.x
  for (const finger of pointers) {
    const here = 1 - step(0.0001, finger.gone)
    const from = min(finger.at.x, finger.was.x)
    const to = max(finger.at.x, finger.was.x)
    const off = x - clamp(x, from, to)
    const wide = exp(-(off * off) / 500) * here * finger.down
    const moved = length(vec2(finger.at - finger.was))
    ground = max(ground, wide * brushing(finger.at.y, 10, moved))
  }
  return vec4(ground, 0, 0, 0)
})

const snow = picture(p => {
  const q = p.point
  const left = composer.x * size.x
  const right = composer.z * size.x
  const top = composer.w * size.y
  // 0 until the app has measured the message box.
  const known = step(0.001, composer.z - composer.x)
  const inside = min(q.x - left, right - q.x)

  // A dusting at once, full after some minutes.
  const grown = 0.25 + 0.75 * (1 - exp(-time / 120))
  const soft = max(p.px, 0.5)
  const gone = swept.sample(vec2(p.uv.x, 0.5))
  // The floor's drift leans into the window's two corners, clear of the message box and its strip.
  // While the app has not said where the box is, there is none: it would lie under the box and show as a gray haze.
  const beside = smoothstep(STRIP, STRIP + 90, -inside) * known
  const floorDrift = 24 * grown * lumps(q.x * 0.7 + 300) * (1 - gone.x) * beside
  const onFloor = (1 - smoothstep(floorDrift - soft, floorDrift + soft, q.y)) * step(0.5, floorDrift) * 0.9

  // Flakes fade out as they reach the blurred strip over the box, and none are drawn beside or below it in there.
  const above = q.y - top
  const near = known * step(-STRIP, inside)
  const sheltered = near * (1 - smoothstep(6, STRIP + 4, above))
  const stirred = air.sample(p.uv)
  // A slow breeze and the mouse's wind both carry near flakes further than far ones, which gives the depth.
  const breeze = 26 * sin(time * 0.11) + 11 * sin(time * 0.27 + 2)
  const from = (depth: number) => vec2(q - vec2(stirred.x + breeze, stirred.y) * depth)
  const falling =
    flakes(from(0.2), 17, 8, 0.4, 0, p.px, 11) * 0.45 +
    flakes(from(0.35), 26, 13, 0.55, 0.2, p.px, 23) * 0.6 +
    flakes(from(0.55), 41, 21, 0.75, 0.5, p.px, 37) * 0.8 +
    flakes(from(0.8), 67, 33, 1.05, 0.9, p.px, 53) +
    flakes(from(1), 113, 50, 1.45, 1, p.px, 71)

  const flying = min(1, falling) * (1 - sheltered)
  const a = clamp(max(onFloor, flying), 0, 1)
  const shade = mix(0.93, 1, flying)
  // Lit flakes are pure white; the piles keep a cold tint.
  return vec4(mix(shade * 0.96, 1, flying) * a, mix(shade * 0.98, 1, flying) * a, a, a)
})

export default shader({ fps: 30, passes: [wind, air, swept, snow] })
