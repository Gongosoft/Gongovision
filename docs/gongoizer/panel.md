# Panel

[**gongo.tv/gongoizer**](https://gongo.tv/gongoizer)

Drag the title bar to move the panel, or click it to collapse it. When collapsed, it hides after a few seconds.

**randomize** rolls a new look and **nudge** changes the current one slightly. Each section has its own too, except [Engine](parameters/engine.md). **undo** goes back up to 40 steps but doesn't cover slider drags.

**+** saves the look as a preset in your browser. **defaults** resets everything except your saved presets.

## Sound

**mic** and **desktop audio** drive the [`audio`](parameters/reactive.md) parameter. For desktop audio, tick the option to share audio in the browser's picker. It works best in Chrome and Edge.

## Sharing

The URL contains every setting, so copying it shares the look. Press **hide panel** to add `panel=false`, which hides the panel, for example in OBS. Go back in your browser to show it again.

```text
https://gongo.tv/gongoizer?panel=false
```

**copy** and **paste** use JSON with the variable names from the [parameters](parameters/index.md) pages. You can paste only the ones you want to change:

```json
{ "palette": "ember", "flowAngle": 270, "glow": 0.6 }
```

## Resolution

The title bar shows the simulation size and frame rate. On slow devices the resolution drops automatically, shown as a scale like `q0.72`. Turn off [auto quality](parameters/engine.md) to prevent that.
