# Birth edge

How new stripes are born.

![Wobble at 0 and 0.6](/_static/images/gongoizer/wobble.avif)

| Setting                    | Range    | Technical                                   | Visual                                   |
| -------------------------- | -------- | ------------------------------------------- | ---------------------------------------- |
| wobble<br>`wobAmp`         | 0 to 1   | Noise added to the phase at the birth edge. | Wavy instead of straight new stripes.    |
| wobble scale<br>`wobScale` | 0.1 to 8 | Spatial frequency of that noise.            | Many small wiggles vs. a few big swells. |
| wobble rate<br>`wobRate`   | 0 to 0.5 | How fast that noise changes over time.      | How quickly the swells shift.            |
