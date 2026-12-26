# Gongo Gear

For software and hardware to make your own gongo, see [Awesome Gongo](https://github.com/Gongosoft/Awesome-Gongo).

> this is all the stuff that make the gongo go. not everything is always used all the time

```{image} /_static/images/gear/gear.avif
:alt: A CRT, video mixers, enhancers and patch bays under pink light
:target: /_static/images/gear/gear.avif
```

```{image} /_static/images/gear/gear-2.avif
:alt: The same desk, with GONGO SOON on the CRT
:target: /_static/images/gear/gear-2.avif
```

## Standard patch

```{image} /_static/images/gear/patch.avif
:alt: Diagram of the feedback loops between the AVE5, V8, MX1, CRT, camcorder and OBS
:target: /_static/images/gear/patch.avif
:width: 100%
```

:::{dropdown} Mermaid Diagram
```{mermaid}
:alt: The same patch as a flowchart

flowchart TB
    A["Camcorder Source"] --> B["AVE"]
    B --> n1["Fritz Decontroller"] & n3["V8"]
    n1 --> n2["AVE5 Feedback Chain"]
    n2 --> B
    n3 --> n4["V8 Feedback Chain"] & n5["OBS"]
    n4 --> n3
    n5 --> n10["MX1"] & n6["Final Output"] & n7["Psychenizer"]
    n7 --> n8["CRT"]
    n8 --> A
    n10 --> n5 & n9["MX1 Feedback Chain"]
    n9 --> n10

    A@{ shape: rounded}
    B@{ shape: subproc}
    n1@{ shape: h-cyl}
    n3@{ shape: subproc}
    n2@{ shape: rounded}
    n4@{ shape: rounded}
    n5@{ shape: rounded}
    n10@{ shape: subproc}
    n6@{ shape: rounded}
    n7@{ shape: h-cyl}
    n8@{ shape: rounded}
    n9@{ shape: rounded}
```
:::

> paired down diagram of a standard patch, this varies sometimes. but for the most part what you are seeing is:
>
> Outer part of the circle/shape - AVE5 internal feedback loop run through circuit bent gear
>
> Inner part of the circle/shape - Camera pointing at CRT with image from OBS scene sent to downscaler and circuit bent gear. Camera image is 2nd input on the AVE5.
>
> Final image is a composite of this + an internal feedback signal on the Edirol V8. The MX1 output is only used occasionally as a 2nd input to change the feedback patterns or add highlights.

## Gear list

> detailed gear list (this is super out of date but im lazy)

From 31 October 2022:

- **Mixers:** Videonics MX-1, Panasonic WJ-AVE5, Edirol V8
- **Enhancers (non-glitch):** Videonics Video Equalizer, Vidicraft Detailer 3, Archer Super Video Enhancer
- **Circuit Bent Gear:** BPMC Fritz Decontroller (Modified Videonics Titlemaker), Tachyons+ Psychenizer (Modified Archer Video Processor)
- **Indie Gear (Stuff made by small producers, not modified old hardware):** Melted Electronics Chroma Corruptor and StrangeLoop, Freedom Enterprise Mismatcher Petite, Statikstramentz Delux Distorter and Color Deformer
- **Other stuff:** 2x RCA patchbays, lots of high quality cables from ShowMeCables, couplers, svid to rca adaptors, 4ch and 8ch powered splitters, unpowered splitters / y-cables (I'm moving away from using these, way too much signal loss that you have to get back later in the chain). A few RCA, Svid and HDMI switches
- **TV's:** 13in toshiba standard CRT, 24in flat panel RCA CRT
- **Camcorders:** Uhh idk a panasonic one and a sony one, they were cheap from goodwill, I just made sure they could sync to 60hz.
- **Upscalers / Downscalers / Capture:** TV-One C2-2105 Downscaler, Some cheap crappy amazon downscaler, Retrotink 5x Upscaler (expensive but fantastic), IO-Data GV-USB2 (probably highest quality RCA to USB2 capture device you can get), Blackmagic Shuttle USB3 (if you can find one cheap used it's ok but it has issues with noise). PCI-E HDMI capture cards Avermedia Live Gamer HD2, and El Gato 4K 60 pro (I have both of these from regular streaming).
- **Software:** OBS, TouchDesigner (commercial), After Effects, Physarum, Cathodemer, Unity, Blender
- **ON ORDER:** LZX Chromagnon, LofiFuture T-420, BPMC Fluxus Duo, Televandalist.

## Patch bays

```{image} /_static/images/gear/patch-bays.avif
:alt: What each jack on the two patch bays is connected to
:target: /_static/images/gear/patch-bays.avif
```
