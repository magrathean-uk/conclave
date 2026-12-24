# Playing The Conclave

Open [The Conclave](https://magrathean.uk/conclave/) in Chrome or Safari. To play
offline, download the standalone HTML file from the [latest release](https://github.com/magrathean-uk/conclave/releases/latest).
Open that file directly. It contains the scene, sound and controls.

The figures are computer-made. The people they resemble did not take part and do not endorse this scene.
Every saved frame and film carries this line in its comment field.

## First minute

When the scene is ready, select **Play the film**. It starts Director with sound. Select
**Look around** to stay in the circle, or use any other control. Later, press **M** for
sound and **9** for Director. The camera follows each spell, then turns
towards Ping after 39 seconds. He puts down his laptop, warms his flippers at the fire
and jumps onto Sam’s shoulder. The camera pulls back and the scene carries on.
Press **6** twice for a close-up of the pair.

Press **P** or select **Penguin** to invite Ping straight away. Press it again to
dismiss him. To loop the five spells on their own, press the sliders button and turn off
**Scene → Penguin in Director**. You can still call Ping with **P**, and a visit that
you started goes on.

If your device requests reduced motion, the scene opens paused and says so. Select
**Play** or press **Space** to start. The **Storm** setting includes lightning flashes.

## Controls

| Action | Control |
| --- | --- |
| See the circle or the hearth | **1** or **2** |
| Follow a performer’s spell or see a close-up | **3** to **7**. Press the same key to switch views |
| Drift, Director or free flight | **8**, **9** or **0** |
| Turn the camera | Drag or use the arrow keys |
| Zoom or move forwards and backwards in flight | Scroll, pinch or use **+** and **−** |
| Fly, descend or climb | **W A S D** to fly, **Q** to descend, **E** to climb. Hold **Shift** to move faster |
| Invite or dismiss Ping | **P** |
| Turn the sound on or off | **M** |
| Pause or resume | **Space** |
| Pause and step one frame at a time | Comma to go back, full stop to go forward. Each step is 1/30 second |
| Enter or leave full screen | **F** where supported |
| Add a camera position to your path | **K** |
| Hide or show the controls | **H** or double-tap the scene |
| Close the panel and restore the controls | **Escape** |
| Restart | **R** |
| Show the list of controls | **?** |

Restart resets the clock. Director, the penguin visit and a saved path begin again from
their first frame. From any other view, it returns to the circle and dismisses Ping.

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

Press the sliders button to open the four panels. **Controls** at the top lists the keys
and gestures. On a phone or tablet it lists only the gestures. You can drag, zoom and
change cameras while a panel is open. In a window up to 900 pixels wide, tap the scene
to close it.

- **Scene** sets the weather, wind, time of day and playback speed. Snow settles and
  melts. Rain wets the ground, which dries over time.
- **Camera** sets focal length, focus, depth of field and motion blur. Blur starts at
  35%. Set it to zero to inspect a gesture. **Save frame** downloads a PNG at the
  current drawing resolution. **Copy link** copies [a link to the view](#links).
- **Film** lets you [save a camera path or export an MP4](build-and-capture.md#film-a-camera-path).
  After the first position, a small bar over the scene adds or undoes positions while
  you move the camera. It closes when you play the path. A film can be wide, upright or
  square. Where the browser can share files, **Share** passes on the finished film.
- **Display** shows the renderer, resolution and frame rate. **Show performance**
  keeps the figures on screen while you move, with the time of each drawing stage where
  the browser can measure it. Exposure is available with WebGPU. **Credits** names the
  sources.

With **Automatic** resolution, desktop WebGPU starts at the display size up to 4K.
If it cannot sustain the frame rate, it draws at a lower resolution and reconstructs the
picture. The readout shows both sizes. A manual setting caps the drawing size at the
selected height or the available display pixels, whichever is lower. If the graphics
memory runs out, the scene reloads at the next lower resolution and says so.

In WebGL mode the cast, fire, decorations, Ping, cameras and sound still work.
Advanced lighting, weather and lens effects need WebGPU. See the
[renderer notes](engine.md#rendering) for the differences.

## Links

**Camera → Copy link** copies the address with the camera, the weather and the time of
day. It holds Director and the eight views, but not a turned view, a flight or a saved
path. You can also write such an address:

- `#film` opens Director. `#film&weather=rain` does so in the rain.
- `#view=dario&weather=rain&light=dawn` opens a view. Leave out what you do not need.

| Part | Values |
| --- | --- |
| `view` | `circle`, `hearth`, `elon`, `mark`, `jensen`, `sam`, `dario`, `drift` |
| `weather` | `clear`, `rain`, `storm`, `snow` |
| `light` | `moonlight`, `blue-hour`, `dawn` |

Browsers do not let a page start with sound, so a film opened by a link is silent until
you press **M**. In WebGL mode the weather and light in a link have no effect.

## If the scene does not open

The page names one of three reasons and what may help: the download failed, the browser
cannot show the scene, or the graphics stopped. **Details** holds the technical message.
