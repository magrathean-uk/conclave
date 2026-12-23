# Playing The Conclave

Open [The Conclave](https://magrathean.uk/conclave/) in Chrome or Safari. To play
offline, download the standalone HTML file from the [latest release](https://github.com/magrathean-uk/conclave/releases/latest).
Open that file directly. It contains the scene, sound and controls.

## First minute

Press **M** for sound and **9** for Director. The camera follows each spell, then turns
towards Ping after 39 seconds. He puts down his laptop, warms his flippers at the fire
and jumps onto Sam’s shoulder. The camera pulls back and the scene carries on.
Press **6** twice for a close-up of the pair.

Press **P** or select **Penguin** to invite Ping straight away. Press it again to
dismiss him. To loop the five spells on their own, press the sliders button and turn off
**Scene → Penguin in Director**. You can still call Ping with **P**.

If your device requests reduced motion, the scene opens paused. Press **Space** to
start. The **Storm** setting includes lightning flashes.

## Controls

| Action | Control |
| --- | --- |
| See the circle or the hearth | **1** or **2** |
| Follow a performer’s spell or see a close-up | **3** to **7**. Press the same key to switch views |
| Drift, Director or free flight | **8**, **9** or **0** |
| Turn the camera | Drag or use the arrow keys |
| Zoom or move forwards and backwards in flight | Scroll, pinch or use **+** and **−** |
| Fly, descend or climb | **W A S D** to fly, **Q** to descend, **E** to climb. Hold **Shift** to move faster |
| Pause or resume | **Space** |
| Pause and step one frame at a time | Comma to go back, full stop to go forward. Each step is 1/30 second |
| Enter or leave full screen | **F** where supported |
| Hide or show the controls | **H** or double-tap the scene |
| Close the panel and restore the controls | **Escape** |
| Return to the circle, reset the clock and dismiss Ping | **R** |

Dragging during Director, the penguin visit or a saved path puts you in free flight.
Select a numbered camera to leave it. On a touch screen, drag to look around and use
the flight buttons to move forwards, backwards, up or down.

## Cast and spells

The opening view shows the performers from left to right in keyboard order.
Select a coloured symbol along the bottom for the same view as its key.

| Key | Performer | Spell | Light |
| --- | --- | --- | --- |
| **3** | Elon | Shadow Bolt | `#8b35ff` |
| **4** | Mark | Ivory | `#dfe8ff` |
| **5** | Jensen | Emerald | `#45ff78` |
| **6** | Sam | Electric Blue | `#268cff` |
| **7** | Dario | Terracotta | `#ff9a3d` |

## Scene and camera

Press the sliders button to open the four panels.

- **Scene** sets the weather, wind, time of day and playback speed. Snow settles and
  melts. Rain wets the ground, which dries over time.
- **Camera** sets focal length, focus, depth of field and motion blur. Blur starts at
  35%. Set it to zero to inspect a gesture. **Save frame** downloads a PNG at the
  current drawing resolution.
- **Film** lets you [save a camera path or export an MP4](build-and-capture.md#film-a-camera-path).
- **Display** shows the renderer, resolution and frame rate. **Show performance**
  keeps the figures on screen while you move. Exposure is available with WebGPU.

With **Automatic** resolution, desktop WebGPU starts at the display size up to 4K.
If it cannot sustain the frame rate, it draws at a lower resolution and reconstructs the
picture. The readout shows both sizes. A manual setting caps the drawing size at the
selected height or the available display pixels, whichever is lower.

In WebGL mode the cast, fire, decorations, Ping, cameras and sound still work.
Advanced lighting, weather and lens effects need WebGPU. See the
[renderer notes](engine.md#rendering) for the differences.
