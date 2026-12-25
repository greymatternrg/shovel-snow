import type { Beneath, ClientModule } from 'claude-code'

// Snow lying on things, drawn in front of the app's panels, so nothing blurs it. The app says where the shapes under
// this drawing are, never what they say. It runs as three parts:
// - fall: flakes for the last stretch above the message box, where the app would blur the ones behind.
// - box: the drift on the message box, which grows while it is left alone and which a held click digs into.
// - chat: a layer on the message bubbles. It never listens to the mouse, so text selects as always.
type Props = { part: 'box' | 'chat' | 'fall' }
type State = { ticks: number; seen: string; since: number; born: Record<string, number> }

const TICK_MS = 2000
const FALL_MS = 50
const FALLING = 60
// The front flakes start between these many rows above the message box, each at a height of its own.
const FALL_LOW = 4
const FALL_HIGH = 8
// A flake is a bright middle in two dimmer rims, so its edge is as soft as in the scene behind: how wide each part is
// beside the flake, and how much of its light it has. A bare Box would be a hard, square dot.
const RIMS = [
  { wide: 1.55, light: 0.28 },
  { wide: 1.1, light: 0.66 },
  { wide: 0.65, light: 1 },
]
// A cell is about this many times as tall as it is wide.
const TALL = 2.18
// How much of the chat's foot stays bare: the app keeps an unseen strip there, which would catch snow along its edge.
const BARE_ROWS = 3
const SNOW = '#e9effb'
// The drift on the message box: the most it reaches in rows, how many ticks it takes to get two thirds of the way
// there, and how many ticks old it is when the scene starts.
const DEEPEST = 3.2
const SLOWNESS = 240
const HEAD_START = 25
// A pile is drawn as thin level layers, back to front: two dim ones that stand out a little past the snow (how far in
// rows, how light), which make its edge soft, then the snow itself.
const SHELLS = [
  { past: 0.11, light: 0.3 },
  { past: 0.055, light: 0.64 },
  { past: 0, light: 1 },
]
const LAYER_ROWS = 0.045
// How far apart the outline is measured, in columns.
const MEASURE = 0.12
// How many ticks a fresh layer on the bubbles takes to form.
const FORM = 12
// A drawing may hold 100,000 characters, and a layer takes about 120. Past this many, the layers get thicker.
const MOST_LAYERS = 740

const depthAt = (age: number): number => DEEPEST * (1 - Math.exp(-Math.max(0, age) / SLOWNESS))
const ageAt = (depth: number): number => -SLOWNESS * Math.log(1 - Math.min(0.99, Math.max(0, depth) / DEEPEST))

const lumps = (x: number): number =>
  0.62 + 0.2 * Math.sin(x * 0.17 + 0.6) + 0.12 * Math.sin(x * 0.41 + 2) + 0.06 * Math.sin(x * 1.13 + 4)

const isIn = (a: Beneath, b: Beneath): boolean =>
  a !== b && a.x >= b.x - 0.1 && a.y > b.y + 0.05 && a.x + a.columns <= b.x + b.columns + 0.1 && a.y + a.rows <= b.y + b.rows + 0.1

const isUnder = (a: Beneath, b: Beneath, room: number): boolean =>
  a !== b && b.y < a.y && b.y + b.rows > a.y - room && b.x < a.x + a.columns && b.x + b.columns > a.x

// The tops snow can lie on: the message box, or in the chat a bubble, which is a box with words in it and free room
// above. Never a bare line of text: there it reads as a line drawn over the words.
const topsOf = (part: Props['part'], beneath: readonly Beneath[], rows: number): Beneath[] => {
  if (part !== 'chat') {
    const wide = beneath.filter(b => b.kind === 'interface' && b.y > 0.3 && b.y < rows && b.columns >= 20)

    return wide.sort((a, b) => b.columns - a.columns || b.y - a.y).slice(0, 1)
  }
  const chat = beneath.filter(b => b.kind === 'conversation' && b.y > 0.5 && b.y + b.rows < rows - 0.1 && b.columns >= 3)

  return chat.filter(
    b =>
      b.y < rows - BARE_ROWS &&
      b.rows >= 1.6 &&
      chat.some(other => isIn(other, b)) &&
      !chat.some(other => isIn(b, other) || isUnder(b, other, 0.45)),
  )
}

const chance = (n: number): number => {
  const v = Math.sin(n * 12.9898 + 4.1) * 43758.5453

  return v - Math.floor(v)
}

// A gray between the backdrop's own (0) and the flake's full light (1): a Box takes no opacity.
const glow = (light: number): string => {
  const hex = (from: number, to: number) =>
    Math.round(from + (to - from) * light)
      .toString(16)
      .padStart(2, '0')

  return `#${hex(0x22, 0xff)}${hex(0x24, 0xff)}${hex(0x29, 0xff)}`
}

const Settle: ClientModule<Props, State> = ({ part }, surface) => {
  const { Box } = surface.elements
  if (surface.state === undefined) {
    surface.setState({ ticks: 0, seen: '', since: 0, born: {} })
    surface.every(part === 'fall' ? FALL_MS : TICK_MS, () => {
      const now = surface.state
      if (now !== undefined && (part === 'box' || surface.isWindowFocused)) {
        surface.setState({ ...now, ticks: now.ticks + 1 })
      }
    })
    if (part === 'box') {
      surface.onPointer(e => {
        const now = surface.state
        // Only a held left button digs, down to where the mouse is: a hover leaves the snow alone.
        const isDigging = (e.type === 'down' || e.type === 'move') && e.button === 'left'
        const box = topsOf('box', surface.beneath, surface.rows)[0]
        if (now === undefined || !isDigging || box === undefined) {
          return
        }
        const mouse = { x: Math.floor(e.fine?.x ?? e.x), y: e.fine?.y ?? e.y + 0.5 }
        if (mouse.y > box.y + 0.8) {
          return
        }
        const left = Math.max(0, box.y - mouse.y - 0.25)
        const born = { ...now.born }
        for (let x = mouse.x - 2; x <= mouse.x + 2; x++) {
          // Each spot remembers when its snow began; digging makes it as young as the depth that is left.
          born[x] = Math.max(born[x] ?? -HEAD_START, now.ticks - ageAt(left / lumps(x)))
        }
        surface.setState({ ...now, born })
      })
    }

    return <Box />
  }

  const { ticks, seen, since, born } = surface.state
  const tops = topsOf(part, surface.beneath, surface.rows)
  if (part === 'fall') {
    const box = tops[0]
    if (box === undefined || surface.isMotionReduced) {
      return <Box />
    }
    const seconds = (ticks * FALL_MS) / 1000
    const falling = []
    for (let i = 0; i < FALLING; i++) {
      // Near flakes are bigger, brighter and faster, as in the scene behind, and as few: most are faint.
      const luck = chance(i)
      const near = luck ** 3
      const rise = FALL_LOW + (FALL_HIGH - FALL_LOW) * chance(i + 300)
      const run = (seconds * (0.5 + 2 * near)) / rise + chance(i + 100)
      const lap = Math.floor(run)
      const fallen = run - lap
      const x = box.x + 1 + chance(i + 200 + (lap % 997) * 31) * (box.columns - 2) + 0.4 * Math.sin(seconds * 0.8 + i)
      const y = box.y - rise + fallen * (rise - 0.2)
      // It comes out of the dark over the first stretch of its way, so none pops into view.
      // The app lays a veil over the scene behind and not over these, so even the nearest stays under full white.
      const light = (0.08 + 0.8 * luck ** 6) * Math.min(1, fallen / 0.4)
      const size = 0.15 + 0.2 * luck ** 5
      for (const rim of RIMS) {
        const wide = size * rim.wide
        const color = glow(light * rim.light)
        // A Box has square corners, so a rim big enough to show them is two that make a round one.
        for (const [across = 1, down = 1] of wide < 0.2 ? [[1, 1]] : [[1, 0.55], [0.55, 1]]) {
          falling.push(
            <Box
              position="absolute"
              left={x - (wide * across) / 2}
              top={y - (wide * down) / TALL / 2}
              width={wide * across}
              height={(wide * down) / TALL}
              backgroundColor={color}
            />,
          )
        }
      }
    }

    return (
      <Box width={surface.columns} height={surface.rows}>
        {falling}
      </Box>
    )
  }
  const layout = part === 'chat' ? tops.map(b => `${b.x.toFixed(1)},${b.y.toFixed(1)}`).join(' ') : ''
  if (layout !== seen) {
    // The chat moved: its snow slides off and starts again, so it never hangs in the air while the text scrolls.
    surface.setState({ ...surface.state, seen: layout, since: ticks })

    return <Box />
  }

  // How deep the snow lies at a place, before its lumps. Neighbors are averaged, so a dug hole has sloping sides.
  const spot = (x: number): number => depthAt(ticks - (born[x] ?? -HEAD_START))
  const deep = (x: number): number => {
    if (part === 'chat') {
      return 0.4 * Math.min(1, (ticks - since) / FORM)
    }
    const from = Math.floor(x - 0.5)
    const between = x - 0.5 - from

    return (
      ((spot(from - 1) + spot(from)) * (1 - between) + (spot(from) + spot(from + 1)) * 1 + (spot(from + 1) + spot(from + 2)) * between) / 4
    )
  }
  const tidy = (n: number): number => Math.round(n * 1000) / 1000
  const outlines = tops.map(top => {
    // Clear of the rounded corners.
    const from = top.x + 1
    const width = top.columns - 2
    const heights: number[] = []
    for (let at = 0; at <= width; at += MEASURE) {
      const x = from + at
      const end = Math.min(1, Math.min(at, width - at) / (part === 'box' ? 9 : 4))
      const bumps = lumps(part === 'chat' ? x + top.y * 7 : x)
      heights.push(Math.min(top.y - 0.12, deep(x) * bumps * Math.sin((end * Math.PI) / 2)))
    }

    return { from, floor: top.y, heights, highest: Math.max(0, ...heights) }
  })
  type Layer = { left: number; top: number; width: number; color: string }
  const layersOf = (thick: number): Layer[] => {
    const layers: Layer[] = []
    for (const { past, light } of SHELLS) {
      const color = light === 1 ? SNOW : glow(light)
      for (const { from, floor, heights, highest } of outlines) {
        for (let level = 0; level + thick / 2 < highest + past; level += thick) {
          let start = -1
          for (let i = 0; i <= heights.length; i++) {
            const height = heights[i] ?? -1
            // The dim shells thin out with the snow, so bare ground has none.
            const isSnow = height > 0.02 && height + Math.min(past, height) > level + thick / 2
            if (isSnow && start < 0) {
              start = i
            } else if (!isSnow && start >= 0) {
              layers.push({ left: from + start * MEASURE, top: floor - level - thick, width: (i - start) * MEASURE, color })
              start = -1
            }
          }
        }
      }
    }

    return layers
  }
  let thick = LAYER_ROWS
  let layers = layersOf(thick)
  while (layers.length > MOST_LAYERS && thick < 1) {
    thick *= Math.max(1.15, layers.length / MOST_LAYERS)
    layers = layersOf(thick)
  }
  const slices = layers.map(layer => (
    <Box
      position="absolute"
      left={tidy(layer.left)}
      top={tidy(layer.top)}
      width={tidy(layer.width)}
      height={tidy(thick + 0.004)}
      backgroundColor={layer.color}
    />
  ))

  return (
    <Box width={surface.columns} height={surface.rows}>
      {slices}
    </Box>
  )
}

export default Settle
