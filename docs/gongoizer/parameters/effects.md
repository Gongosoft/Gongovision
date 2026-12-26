# Effects

Post-processing.

![Glow, blur, contour, haze, paint, mosaic, chroma with scanlines and curve, and trails](/_static/images/gongoizer/effects.avif)

![Left/right, four-way and kaleidoscope mirrors](/_static/images/gongoizer/mirror.avif)

| Setting                           | Range                                                 | Technical                                                              | Visual                                                                     |
| --------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| glow<br>`glow`                    | 0 to 2                                                | Tight blur of bright areas, screen-blended back on.                    | Neon glow hugging the stripes.                                             |
| glow radius<br>`glowRadius`       | 0.25 to 4                                             | Width of that blur.                                                    | How far the glow spreads.                                                  |
| bloom<br>`bloom`                  | 0 to 2                                                | Three smaller blur levels added as a wide halo.                        | Big soft light spilling out.                                               |
| glow threshold<br>`glowThreshold` | 0 to 0.9                                              | Brightness needed to glow or bloom.                                    | Higher = only the brightest parts glow.                                    |
| glow pulse<br>`glowPulse`         | 0 to 1                                                | Sine modulation of glow and bloom. Audio pumps it on reactive presets. | Glow breathes in and out.                                                  |
| pulse rate<br>`glowPulseRate`     | 0.02 to 2                                             | Speed of that modulation (cycles/s).                                   | How fast it breathes.                                                      |
| blur<br>`blur`                    | 0 to 1                                                | Mix toward a blurred copy.                                             | Soft focus.                                                                |
| trails<br>`trails`                | 0 to 0.98                                             | Previous output frames decay with max-blend.                           | Echoes and afterimages.                                                    |
| contour<br>`contour`              | −1 to 1                                               | Lines on stripe boundaries (+ bright, − dark).                         | Outlined bands, topo-map look.                                             |
| haze<br>`haze`                    | 0 to 3                                                | Sinusoidal UV displacement.                                            | Heat shimmer.                                                              |
| paint<br>`posterize`              | 0 to 16                                               | Quantises phase into N steps.                                          | AVE5 "paint": flat stepped bands.                                          |
| mosaic<br>`mosaic`                | 0 to 60                                               | Pixelates the output (px at 1080p).                                    | Blocky AVE5 mosaic.                                                        |
| strobe<br>`strobe`                | 0 to 30                                               | Holds output frames at N Hz.                                           | Choppy stepped motion. Below ~15 it can look like lag, so presets use 15+. |
| negative<br>`negative`            | 0 to 1                                                | Inverts colours.                                                       | Negative image.                                                            |
| chroma bleed<br>`chroma`          | 0 to 4                                                | Offsets R and B sampling sideways.                                     | Analog colour bleed.                                                       |
| scanlines<br>`scan`               | 0 to 1                                                | Scanline darkening + line jitter.                                      | CRT / VHS lines.                                                           |
| crt curve<br>`curve`              | 0 to 1                                                | Barrel distortion.                                                     | Curved CRT glass.                                                          |
| vignette<br>`vignette`            | 0 to 1.5                                              | Darkens edges.                                                         | Darker corners.                                                            |
| mirror<br>`mirror`                | 0 off<br>1 left/right<br>2 four-way<br>3 kaleidoscope | Left/right, four-way, or six-way kaleidoscope.                         | Symmetric patterns.                                                        |
