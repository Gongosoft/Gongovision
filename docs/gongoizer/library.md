# npm package

The Gongoizer as a custom element or a class you control from code. Source on [GitHub](https://github.com/Gongosoft/Gongoizer).

## Install

::::{tab-set}
:class: outline
:sync-group: package-manager

:::{tab-item} vp
:sync: vp

```bash
vp add gongoizer
```

:::

:::{tab-item} npm
:sync: npm

```bash
npm add gongoizer
```

:::

:::{tab-item} pnpm
:sync: pnpm

```bash
pnpm add gongoizer
```

:::

:::{tab-item} yarn
:sync: yarn

```bash
yarn add gongoizer
```

:::

::::

## Background element

```html
<script type="module">
	import 'gongoizer/element';
</script>

<gongoizer-background
	preset="Prism"
	params='{"speed":0.1}'
	fallback="still.jpg"
	style="position: fixed; inset: 0; z-index: -1">
</gongoizer-background>
```

The import needs a bundler, such as Vite. The element has no size of its own, so set one with CSS.

| Attribute  | What it does                                                           |
| ---------- | ---------------------------------------------------------------------- |
| `preset`   | One of the [presets](presets.md). Defaults to Gongo.                   |
| `params`   | JSON with [parameters](parameters/index.md) to change from the preset. |
| `fallback` | An image to show if the browser can't run it.                          |

Change `preset` or `params` at any time to crossfade to the new look. The element's `shader` property is the [`GongoizerShader`](#from-code) it's running, or `null` when it's showing the fallback.

For visitors who ask their system for reduced motion, it runs at 0.3× speed.

To use a look from [gongo.tv/gongoizer](https://gongo.tv/gongoizer), press **copy** in the panel and paste the JSON into `params`.

### Vue and SSR

Vue needs to know that it's a custom element:

```typescript
// vite.config.ts
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		vue({
			template: {
				compilerOptions: { isCustomElement: (tag) => tag === 'gongoizer-background' }
			}
		})
	]
});
```

With server-side rendering, only import `gongoizer/element` in the browser.

## From code

```typescript
import { GongoizerShader } from 'gongoizer';

const canvas = document.querySelector('canvas')!;
const shader = new GongoizerShader(canvas, { preset: 'Prism', params: { speed: 0.1 } });
shader.onError = console.error;
shader.start();
```

Size the canvas with CSS. The shader sets its resolution, and follows when its size changes.

### Options

| Option      | Default       | What it does                                                         |
| ----------- | ------------- | -------------------------------------------------------------------- |
| `preset`    | `'Gongo'`     | The preset to start with.                                            |
| `params`    | `{}`          | Parameters to change from the preset.                                |
| `maxPixels` | `1920 * 1200` | The most pixels to draw. Lower it for speed, raise it for sharpness. |
| `seed`      | random        | A number to start the pattern from.                                  |

### Methods

| Method                | What it does                                                                            |
| --------------------- | --------------------------------------------------------------------------------------- |
| `start()`             | Starts, or carries on after `stop()`.                                                   |
| `stop()`              | Freezes the picture.                                                                    |
| `setParams(params)`   | Changes parameters straight away. Best for sliders.                                     |
| `switchTo(params)`    | Crossfades to new parameters. Best for changing the whole look.                         |
| `reset()`             | Starts the pattern over with the same parameters.                                       |
| `whenReady()`         | Resolves once the shaders have compiled, and rejects if they can't.                     |
| `attachInput()`       | Follows the mouse, clicks and scrolling, for [reactive](parameters/reactive.md) looks.  |
| `detachInput()`       | Stops following them.                                                                   |
| `enableAudio(stream)` | Reacts to sound from a `MediaStream`. See [sound](#sound).                              |
| `disableAudio()`      | Stops reacting to sound, and stops the stream.                                          |
| `destroy()`           | Shuts everything down. The canvas can't be used again, so make a new one to start over. |

`setParams` and `switchTo` keep any parameter you leave out as it is. To change to exactly a preset, pass the whole preset from `PRESETS`.

### Changing looks

```typescript
import { parsePreset, PRESETS, randomize } from 'gongoizer';

shader.switchTo(PRESETS['Gongorb']!);

// a random look, without strobing
shader.switchTo({ ...randomize(shader.params), strobe: 0 });

// a small variation on the current look
shader.switchTo(randomize(shader.params, 'variant'));

// JSON from the site's copy button; null if it can't be used
const look = parsePreset(json);
if (look) {
	shader.switchTo(look);
}
```

:::{warning}
Random looks can strobe, which is dangerous for people with photosensitive epilepsy. Set `strobe` to `0` as above.
:::

### Your own presets

Register presets before using them. They work in the element's `preset` attribute too.

```typescript
import { registerPresets } from 'gongoizer';

registerPresets({
	Lava: { palette: 'ember', flowAngle: 270, glow: 0.6 }
});
```

Anything you leave out comes from Gongo, the default look.

### Sound

```typescript
button.addEventListener('click', async () => {
	const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	await shader.enableAudio(stream);
	shader.setParams({ reactive: 1, audio: 1 });
});
```

For a shared tab or screen, use a stream from `getDisplayMedia` and pass `'desktop'` as the second argument.

### Building a control panel

| Export                                | What it is                                                                    |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| `GROUPS`                              | Every parameter by section, with its label, range, step and hint.             |
| `presetKeys()`                        | The names of all presets, including your own.                                 |
| `PRESET_INFO`                         | Whether each preset is reactive, uses sound, strobes or has a cutout.         |
| `PALETTE_GROUPS`                      | The names of all [palettes](palettes.md), by group.                           |
| `fitParam(key, value)`                | Fits a value to its slider's range and step, or `undefined` if it's unusable. |
| `formatParam(key, value)`             | The shortest text for a number, for display or URLs.                          |
| `shuffleGroups(groups, params, mode)` | Like `randomize`, for only some sections. Returns just the changes.           |

## Browser support

It needs WebGL2 and float render targets. Without them, the element shows its `fallback` image and `new GongoizerShader()` throws. Shader errors go to `onError`.

It lowers its own resolution on slow devices. If that isn't enough, lower `maxPixels`.
