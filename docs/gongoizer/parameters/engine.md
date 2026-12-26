# Engine

Simulation detail and speed. **randomize** and **nudge** never touch these.

| Setting                    | Range         | Technical                                                                                                | Visual                                            |
| -------------------------- | ------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| sim lines<br>`simLines`    | 90 to 720     | Simulation grid height in texels.                                                                        | Lower = softer and faster; higher = finer detail. |
| time scale<br>`timeScale`  | 0 to 4        | Multiplier on simulation time.                                                                           | Slow motion / fast forward.                       |
| auto quality<br>`adaptive` | 0 off<br>1 on | Lowers grid and output resolution in steps when frames run slow; raises it again after a smooth stretch. | Keeps it fluid on weaker devices.                 |
