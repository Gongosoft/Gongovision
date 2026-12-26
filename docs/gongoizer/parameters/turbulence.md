# Turbulence

The noise that folds the stripes.

![Across at 0, 1.5 and 3](/_static/images/gongoizer/across.avif)

![Row speeds at 0 and 0.9](/_static/images/gongoizer/row-speeds.avif)

| Setting                    | Range       | Technical                                               | Visual                                |
| -------------------------- | ----------- | ------------------------------------------------------- | ------------------------------------- |
| along<br>`longAmp`         | 0 to 3      | Noise on the along-flow speed.                          | Stripes bunch up and spread out.      |
| across<br>`transAmp`       | 0 to 4      | Noise on the sideways speed.                            | S-hooks and folds.                    |
| scale<br>`noiseScale`      | 0.2 to 8    | Spatial frequency of the velocity noise.                | Small busy curls vs. big lazy bends.  |
| stretch<br>`noiseStretch`  | 0.1 to 4    | Along-flow scale of the noise relative to across.       | Elongated vs. round disturbances.     |
| evolve rate<br>`noiseRate` | 0 to 0.5    | How fast the noise evolves.                             | Calm vs. restless churning.           |
| saw wave<br>`waveAmp`      | 0 to 2      | Strength of a drifting sawtooth wave in the flow speed. | Regular repeating waves.              |
| saw freq<br>`waveFreq`     | 0.2 to 8    | Waves per H across.                                     | How many waves fit across the screen. |
| saw drift<br>`waveDrift`   | −0.3 to 0.3 | Sideways drift of the waves.                            | Waves travel sideways.                |
| saw warp<br>`waveWarp`     | 0 to 4      | Noise on the wave phase.                                | Irregular, less mechanical waves.     |
| saw sharp<br>`waveSharp`   | 0 to 1      | Sine (0) to sawtooth (1).                               | Smooth vs. hooked wave shape.         |
| row speeds<br>`rowVar`     | 0 to 2      | Per-row speed differences.                              | Long streaks with tapered tips.       |
| row scale<br>`rowScale`    | 0.5 to 20   | Spatial frequency of those rows.                        | Thin vs. wide streaks.                |
| soften<br>`diffuse`        | 0 to 1      | Neighbour averaging each step.                          | Softer, blurrier stripe shapes.       |
