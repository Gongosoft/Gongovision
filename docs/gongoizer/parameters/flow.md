# Flow

Direction and speed of the feedback.

![Straight, radial out and radial in flow](/_static/images/gongoizer/flow-modes.avif)

| Setting                         | Range                                     | Technical                                                  | Visual                                                      |
| ------------------------------- | ----------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| mode<br>`flowMode`              | 0 straight<br>1 radial out<br>2 radial in | Straight, radial outward, or radial inward advection.      | Stripes scrolling, rings expanding, or spirals draining in. |
| angle<br>`flowAngle`            | 0 to 360                                  | Flow direction in degrees (90 = down). Straight mode only. | Which edge new stripes come from.                           |
| speed<br>`speed`                | 0 to 0.3                                  | Base advection speed (H/s).                                | How fast everything moves.                                  |
| stripe period<br>`stripePeriod` | 0.03 to 3                                 | Spacing between newly born stripes (H).                    | Stripe thickness.                                           |
| birth tilt<br>`tilt`            | −12 to 12                                 | Phase slope along the birth edge (radial: arms per turn).  | Slanted stripes, or spiral arms in radial mode.             |
| cross drift<br>`crossDrift`     | −0.2 to 0.2                               | Constant sideways velocity (H/s).                          | Whole pattern slides sideways.                              |
| swirl<br>`swirl`                | −6 to 6                                   | Sideways speed as a multiple of `speed`.                   | Spins radial modes.                                         |
| radius<br>`r0`                  | 0 to 0.6                                  | Radius of the birth circle in radial modes.                | Size of the empty middle.                                   |
