import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

// Falling snow behind the chat (snow.ts) that settles on the message box and the message bubbles (settle.tsx).
// /snow off leaves one session on the app's own look, and /snow on brings the snow back.
const SCENE = 'snow'

// How the app frosts its panels over the scene: no blur, so the flakes stay crisp, and a light dark tint.
const LOOK: ThemeSetArgs = { backdrop: { scene: SCENE, glass: { blur: 0, tint: '#26272c', opacity: 0.3 } } }

// Sessions where the snow is off: one stored key each, the oldest dropped past this many.
const OFF_PREFIX = 'off:'
const OFF_KEPT = 200

let isOn = false
let picture = ''

// The desktop app's id for the session stays the same when the session is resumed.
const offKey = async ($: EngineInterface): Promise<string> => {
  const host = await $.env.get('CLAUDE_CODE_HOST_SESSION_ID').catch(() => undefined)

  return `${OFF_PREFIX}${host || (await $.session.id())}`
}

const rememberOff = async ($: EngineInterface): Promise<void> => {
  const key = await offKey($)
  await $.store.delete(key)
  await $.store.set(key, true)
  const keys = (await $.store.keys()).filter(name => name.startsWith(OFF_PREFIX))
  for (const oldest of keys.slice(0, Math.max(0, keys.length - OFF_KEPT))) {
    await $.store.delete(oldest)
  }
}

// Asks the app for the snow. The answer is why the app does not draw it here, or nothing when it does.
const letItSnow = async ($: EngineInterface): Promise<string | undefined> => {
  picture = await $.fs.read(`${$.plugin.root}/backdrops/snow.svg`)
  isOn = true
  const set = await $.theme.set(LOOK)

  return set.isDrawn ? undefined : String(set.reason)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'snow', description: 'Falling snow behind the chat: /snow on or /snow off for this session' })
      if ((await $.store.get(await offKey($))) !== true) {
        const reason = await letItSnow($)
        if (reason !== undefined) {
          $.ui.log(`shovel-snow: the app does not draw the snow here (${reason})`)
        }
      }
    } catch (err) {
      $.ui.log(`shovel-snow: ${String(err)}`)
    }

    return next(e)
  })

  on('command.run', { command: 'snow' }, async ($, e) => {
    const asked = e.args.trim().toLowerCase()
    if (asked === 'off') {
      await rememberOff($)
      await $.theme.clear()
      isOn = false
      $.ui.invalidate('ui.render')

      return { text: 'The snow is off in this session. /snow on brings it back.' }
    }
    if (asked === 'on') {
      await $.store.delete(await offKey($))
      const reason = await letItSnow($)
      $.ui.invalidate('ui.render')

      return { text: reason === undefined ? 'Let it snow! Hold the left button and drag to shovel.' : `The app does not draw the snow here: ${reason}` }
    }

    return { text: `The snow is ${isOn ? 'on' : 'off'} in this session. Type /snow on or /snow off.` }
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.scene !== SCENE || !isOn || picture === '') {
      return next(e)
    }
    const { Shader, Svg } = $.ui.resolve(e)
    const still = <Svg source={picture} alt="Background: a plain dark sky" />

    // The snow falls where the app plays animated scenes; elsewhere the plain dark sky shows.
    return Shader !== undefined ? <Shader module="./snow.ts">{still}</Shader> : still
  })

  // The snow that lies on the message box and on the chat, in front of the app's panels.
  on('ui.render', { component: 'BesidePrompt' }, ($, e, next) => {
    if (e.surface !== 'desktop' || e.plugin !== $.plugin.name || !isOn) {
      return next(e)
    }
    const { Box, Client } = $.ui.resolve(e)
    const { floatColumns, floatRows, maxColumns } = e.props
    const rows = Math.max(2, Math.floor(floatRows))

    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" bottom={0} right={-maxColumns} width={floatColumns} height={rows}>
          <Client key="chat" module="./settle.tsx" props={{ part: 'chat' }} width={floatColumns} height={rows} />
        </Box>
        <Box position="absolute" anchor="above" bottom={-1} right={-maxColumns} width={floatColumns} height={9}>
          <Client key="fall" module="./settle.tsx" props={{ part: 'fall' }} width={floatColumns} height={9} />
        </Box>
        <Box position="absolute" anchor="above" bottom={-1} right={-maxColumns} width={floatColumns} height={5}>
          <Client key="box" module="./settle.tsx" props={{ part: 'box' }} width={floatColumns} height={5} />
        </Box>
      </Box>
    )
  })
}
