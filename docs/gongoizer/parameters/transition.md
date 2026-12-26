# Transition

Where calm stripes turn turbulent.

![Lean at -1, 0, 0.85 and 2](/_static/images/gongoizer/lean.avif)

![Stretch at 0, 2.5 and 5](/_static/images/gongoizer/stretch.avif)

![Starts at 0.1, 0.42 and 0.8](/_static/images/gongoizer/split.avif)

| Setting                    | Range       | Technical                                                   | Visual                                             |
| -------------------------- | ----------- | ----------------------------------------------------------- | -------------------------------------------------- |
| starts at<br>`ampFrom`     | −0.5 to 1.5 | Distance downstream (H) where turbulence starts ramping in. | Where the calm part ends.                          |
| full at<br>`ampTo`         | −0.5 to 2   | Distance where turbulence is fully on.                      | How sudden the change is.                          |
| turb. before<br>`ampStart` | 0 to 2      | Turbulence multiplier before the ramp.                      | Some wobble even in the calm part.                 |
| turb. after<br>`ampEnd`    | 0 to 2      | Turbulence multiplier after the ramp.                       | How wild the turbulent part gets.                  |
| split wander<br>`splitVar` | 0 to 0.5    | Noise on the ramp position over space and time.             | The split line wanders.                            |
| stretch<br>`accel`         | 0 to 6      | Extra downstream speed in the turbulent zone.               | Bands get thicker lower down.                      |
| lean<br>`tiltGain`         | −4 to 4     | Phase gradient picked up across the transition.             | The "/" lean of the lower bands.                   |
| shear<br>`shear`           | −8 to 8     | Extra sideways speed in the turbulent zone.                 | Bands smear sideways; spiral arms in radial modes. |
