# Shovel Snow

Falling snow behind the chat in the Claude desktop app (Code tab). It settles on the message box and keeps piling up
until you grab the mouse and shovel it off.

## Install

In the desktop app: click + next to the message box, then Plugins, then Add marketplace with
`greymatternrg/shovel-snow`, then Add plugin.

In a terminal session of Claude Code:

```
/plugin install shovel-snow --marketplace greymatternrg/shovel-snow
```

## Play with it

- **Shovel:** hold the left button and drag through the snow on the message box. It is dug down to where the mouse is,
  and slowly fills up again.
- **Wind:** move the mouse, and it makes a gust: the flakes are blown along, drift on and slowly calm down.
- **Sweep:** hold the left button and sweep along the bottom corners of the window to brush those piles off.
- Snow also settles on your message bubbles while the chat stands still. Scrolling shakes it off.

## Turn it off and on

- `/snow off` turns the snow off in this session, also after a restart. Other sessions keep theirs.
- `/snow on` brings it back.
- To stop it everywhere, turn the plugin off in the app's plugin settings.

## Good to know

- It is made for the desktop app in dark mode. Where the app plays no animated scenes, a plain dark background shows.
- It sets the app's background, so use it instead of another background mod, not beside one.
- After about 20 minutes the pile is around three lines of text high and can cover the last line above the message box.
  That is what the shovel is for.
- If your system is set to reduce motion, the flakes just above the message box are left out.
- If no snow shows after installing, type `/snow on`. The answer says why when the app can't draw it.

## What it does on your computer

- It asks the app to draw a background, and reads one picture file of its own.
- The app tells it where the shapes on the screen are (the message box, the bubbles) and where the mouse is over them.
  It never gets the text of your messages.
- It remembers only the ids of the sessions where you turned the snow off (the last 200). To know which session it is
  in, it reads one environment variable of the app, `CLAUDE_CODE_HOST_SESSION_ID`.
- It sends nothing anywhere, collects nothing, runs no programs and adds nothing to what Claude reads.

## Files

- `hooks/register.tsx`: starts the snow and answers `/snow`.
- `hooks/snow.ts`: the falling snow behind the chat.
- `hooks/settle.tsx`: the snow on the message box and the bubbles.
- `backdrops/snow.svg`: the plain dark sky behind it all.

## Questions and problems

Open an issue at https://github.com/greymatternrg/shovel-snow/issues.

## License

MIT, see [LICENSE](LICENSE).
