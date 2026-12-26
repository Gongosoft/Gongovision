# Reactive

Mouse, clicks, wheel and audio.

| Setting                         | Range         | Technical                                                                                                                   | Visual                                                                                 |
| ------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| reactive<br>`reactive`          | 0 off<br>1 on | Master switch for everything below.                                                                                         | Off = ignores input.                                                                   |
| stir<br>`stir`                  | 0 to 3        | Pointer velocity added to the flow near the pointer.                                                                        | Move the mouse to smear the stripes.                                                   |
| stir radius<br>`stirRadius`     | 0.02 to 0.5   | Reach of the stir (H).                                                                                                      | How wide an area gets smeared.                                                         |
| magnet<br>`magnet`              | −1.5 to 1.5   | Radial push (+) or pull (−) around the pointer.                                                                             | Stripes bend around the cursor.                                                        |
| magnet radius<br>`magnetRadius` | 0.02 to 0.5   | Reach of the magnet (H).                                                                                                    | How wide an area bends.                                                                |
| click ripple<br>`burst`         | 0 to 3        | Clicks send an expanding push ring and drop new phase.                                                                      | Click to blow ripples/bubbles.                                                         |
| wheel wind<br>`wheel`           | 0 to 3        | Mouse wheel adds a decaying global push.                                                                                    | Scroll to blow the flow around.                                                        |
| energy<br>`energy`              | 0 to 3        | Pointer activity scales turbulence.                                                                                         | Moving the mouse makes it wilder.                                                      |
| audio<br>`audio`                | 0 to 3        | Level drives speed and turbulence; bass beats drop bursts and kick the hue. The response grows toward the top of the range. | Pulses with music. Needs **mic** or **desktop audio**, see [Sound](../panel.md#sound). |
