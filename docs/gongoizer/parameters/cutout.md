# Cutout

The mixer's wipe shape. The Gongorb preset uses one.

![Shape only, emitter, obstacle and star emitter](/_static/images/gongoizer/cutout.avif)

| Setting                    | Range                                                                                       | Technical                                                       | Visual                                            |
| -------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------- |
| shape<br>`cutout`          | 0 none<br>1 diamond<br>2 circle<br>3 oval<br>4 square<br>5 rectangle<br>6 hexagon<br>7 star | Shape: diamond, circle, oval, square, rectangle, hexagon, star. | Which shape sits in the middle.                   |
| influence<br>`cutoutMode`  | 0 shape only<br>1 emitter<br>2 obstacle<br>3 emitter + obstacle                             | Shape only, emitter, obstacle, or both.                         | Stripes radiate from it, flow around it, or both. |
| show<br>`cutoutShow`       | 0 off<br>1 on                                                                               | Draws the shape filled.                                         | Preview of a site cutout.                         |
| size<br>`cutoutSize`       | 0.05 to 0.8                                                                                 | Shape radius (H).                                               | How big it is.                                    |
| stretch<br>`cutoutStretch` | 0.3 to 3                                                                                    | Horizontal scale.                                               | Wider or narrower shape.                          |
| rotate<br>`cutoutRotate`   | −180 to 180                                                                                 | Rotation in degrees.                                            | Tilted shape.                                     |
| offset x<br>`cutoutX`      | −1 to 1                                                                                     | Horizontal offset from centre (H).                              | Moves the shape sideways.                         |
| offset y<br>`cutoutY`      | −0.5 to 0.5                                                                                 | Vertical offset from centre (H).                                | Moves the shape up or down.                       |
| push<br>`cutoutPush`       | −3 to 6                                                                                     | Outward velocity from the edge (emitter).                       | How far rings travel before being swept away.     |
| softness<br>`cutoutSoft`   | 0 to 0.2                                                                                    | Width of the emitter's edge blend.                              | Softer shape edge.                                |
