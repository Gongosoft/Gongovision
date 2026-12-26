# Colour

Palettes and hue. Every palette is shown on the [palettes](../palettes.md) page.

![Default colours, stripe hue, hue across and morph](/_static/images/gongoizer/colour-options.avif)

| Setting                    | Range                          | Technical                                                | Visual                                     |
| -------------------------- | ------------------------------ | -------------------------------------------------------- | ------------------------------------------ |
| palette<br>`palette`       | [palette](../palettes.md) name | Lookup table mapping stripe phase to colour.             | The base colour scheme.                    |
| palette 2<br>`palette2`    | [palette](../palettes.md) name | Second lookup table for morphing.                        | Colour scheme it blends toward.            |
| hue speed<br>`hueSpeed`    | −10 to 10                      | Hue rotation speed, in the same units as the OBS shader. | Colours cycle around the wheel.            |
| hue offset<br>`hueOffset`  | 0 to 1                         | Fixed hue rotation (0–1).                                | Shifts the whole colour scheme.            |
| stripe hue<br>`stripeHue`  | −0.5 to 0.5                    | Hue step per successive stripe.                          | Rainbow stripes that travel with the flow. |
| hue across<br>`hueSpreadX` | −2 to 2                        | Hue gradient across the screen.                          | Rainbow sweep from side to side.           |
| hue down<br>`hueSpreadY`   | −2 to 2                        | Hue gradient down the screen.                            | Rainbow sweep from top to bottom.          |
| morph<br>`morph`           | 0 to 1                         | Blend amount toward `palette2`.                          | Mix of the two schemes.                    |
| morph rate<br>`morphRate`  | 0 to 0.3                       | Oscillates the blend (cycles/s).                         | Colours slowly shift between schemes.      |
| palette reps<br>`palReps`  | 1 to 6                         | Palette repeats per stripe cycle.                        | Thinner, more frequent colour bands.       |
| grain<br>`grain`           | 0 to 0.2                       | Per-pixel noise added to the output.                     | Film/video grain.                          |
