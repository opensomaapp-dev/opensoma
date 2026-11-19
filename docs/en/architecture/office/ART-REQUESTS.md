# How to generate the Office's art with Qwen — step by step

> **This document is history.** It describes the art requests of the first Office (the one with the robots, made with
> Qwen and cleaned with `art/clean.mjs`): that art and that cleaner are no longer in the repository. Today's art (the
> furniture and the people) is made in Blender (`panel/src/lib/office/art/blender/oficina_clara.py`, `persona.py`,
> `edificio.py`) and assembled with `art/light.mjs` and `art/building.mjs`: see [16 · The Office](../16-office.md).

> The prompts (the requests) for all the Office's images. The images Qwen returns are saved in
> `panel/src/lib/office/art/raw/` and processed by `panel/src/lib/office/art/clean.mjs` (see the end). How the art is used
> in the game: [16 · The Office](../16-office.md) and [07 · Panel](../07-panel.md).
>
> The prompts are already in English (Qwen draws better that way) and are pasted as they are. The file names are the
> ones the game expects: keep them exactly.

This guide walks you through generating with Qwen all the Office's images: the robots (our agents) and the futuristic
office where they work. You ask for **one image at a time**, save it with the name given here, and it goes into the
game.

They do not need to come out the right size: they get shrunk, their background removed and arranged. What does matter is
that they look nice, are complete and have a **flat pink or magenta background**.

> **Why magenta and not transparent?** In the game everything goes in PNG without a background. But if you ask Qwen for
> a «transparent background», it almost always draws a gray and white checkerboard (which *looks* transparent but is
> part of the drawing) or a white background, and that is very hard to remove. A flat magenta, instead, comes off clean
> and leaves a transparent PNG. If Qwen ever gives you a truly transparent PNG, that works too.

Estimated time: an afternoon for the office and the first robot. The other robots, little by little.

---

## Part 1 — Prepare Qwen (only once, 5 minutes)

### Step 1. Create the project

1. Go to Qwen Chat and click **New project**.
2. In **Project name** type: `opensoma Oficina`
3. Do not choose any category (Investment, Task, etc.).
4. In **Memory** leave «Default».

### Step 2. Paste the instructions

In the **Instructions** box copy and paste this as is (it explains the style we want in all the images):

```
You generate original pixel art assets for "opensoma Oficina", a cozy futuristic isometric office game where a team of cute hovering robots (AI agents) works and one human is the boss. Style: detailed 32-bit pixel art, crisp hard-edged pixels, no anti-aliasing, no blur, no text, no letters, no logos, no watermark. Mood: warm cyberpunk, friendly, never dark or scary. Palette: deep navy and graphite surfaces, glowing cyan and violet neon accents, warm amber lights, soft mint for "ok", coral for alerts, white highlights. Thin dark outline around every object. Isometric assets always face the same way: front toward the bottom-left, side toward the bottom-right. Wall assets are flat, straight, facing the camera. One object per image, centered, fully visible, on a solid flat magenta background with no floor and no shadow. Same style in every image.
```

### Step 3. Have the reference image at hand

1. Find in Qwen the test image you loved (the office with the 3 robots) and **download it** as `estilo.png` (there is
   already a copy in the `raw` folder, and a lighter one, `estilo.jpg`, in case Qwen does not accept the other).
2. **Do not upload it in Project files** (Qwen only accepts documents there). It is attached in each chat, with the
   paperclip.
3. Click **Create project**.

---

## Part 2 — How each image is requested (you will always repeat this)

1. Inside the project, open a **new chat** for each image (so they do not mix).
2. Choose the **Image generation** mode.
3. Click the paperclip and **attach `estilo.png`** (so it copies the style).
4. Paste the text given for that image and send.
5. Look at the result:
   - **Do you like it?** Download it.
   - **Did it come out with text, blurry, cut off, with a floor in the background or with another style?** Ask
     `otra vez, same style` or regenerate it. It is normal to have to try 2 or 3 times.
6. Save it with the **exact name** given, in this folder:
   `D:\Workspaces\opensoma\panel\src\lib\office\art\raw\`

The name matters: that is how each thing is recognized.

---

## Part 3 — The office (17 images)

> **The sofa, the window, the charging bases, the plants, the drone and the cleaning robot (with its dock) are now made in Blender**
> (`panel/src/lib/office/art/blender/muebles.py`), like the robots and "You". Their requests below and those of Part 4
> ter stay as a reference. The wall, the board, the screens, the door and the holo table also come from Blender; the
> floor, the desks and the racks are drawn by the game in code. No Qwen art is in use any more.

Start with the first four: with that the office can already be seen in the game.

### The first four

**1. The workstation** → save it as `puesto.png`
```
Single isometric game asset: a sleek futuristic workstation pod for a robot. Curved graphite desk with a glowing cyan edge, two floating holographic screens above it facing the top-right, a holographic keyboard on the bottom-left side. Square footprint. Match the exact style of the attached image.
```

**2. The floor tile** → `piso.png`
```
Single isometric game asset: one floor tile, a flat diamond shape (twice as wide as tall), dark navy panel with thin glowing cyan edges, seamless when repeated. Match the exact style of the attached image.
```

**3. The wall segment** → `pared.png`
```
Single flat game asset, straight front view, no perspective: one tall futuristic wall panel, dark navy with subtle tech lines and a thin violet neon strip near the bottom, seamless when repeated side by side. Match the exact style of the attached image.
```

**4. The task board** → `tablero.png` (it goes empty: the game draws the tasks, with movement)
```
Single flat game asset, straight front view, no perspective: a wide holographic task board, dark glass with a glowing cyan frame and four empty columns separated by thin light lines, nothing written. Match the exact style of the attached image.
```

When you have these four, check how they look in the game before continuing.

### The rest of the office

**5. Small stats board** → `pantalla.png` (it is used several times: usage, cost, verifications; the game draws the
charts)
```
Single flat game asset, straight front view, no perspective: a small futuristic stats screen, dark glass with a thin violet glowing frame, empty, nothing written. Match the exact style of the attached image.
```

**6. Your door** → `puerta.png`
```
Single flat game asset, straight front view, no perspective: a futuristic sliding door, closed, dark metal with an amber glowing light strip. Match the exact style of the attached image.
```

**7. Your door open** → **no longer needed.** The game opens the door by sliding the two leaves of `puerta.png` to the
sides, inside the frame (`drawDoorOpening` in `draw.ts`): with a separate image, Qwen drew the open door with another
shape and the door changed size when opening. If you regenerate `puerta.png`, make it two leaves that meet in the
middle. The old request, in case another kind of opening is ever wanted → `puerta-abierta.png`
```
Single flat game asset, straight front view, no perspective: the same futuristic sliding door half open, warm amber light coming through. Match the exact style of the attached image.
```

**8. Window to the city** → `ventana.png`
```
Single flat game asset, straight front view, no perspective: a wide window showing a night city with neon skyscrapers and flying lights. Match the exact style of the attached image.
```

**9. Charging base** (each robot has its own to rest) → `carga.png`
```
Single isometric game asset: a round robot charging pad on the floor with a glowing cyan ring. Match the exact style of the attached image.
```

**10. Server** (it blinks when the tasks are verified) → `rack.png`
```
Single isometric game asset: a tall futuristic server tower with dark glass panels and rows of small status lights turned off. Match the exact style of the attached image.
```

**11. Another tile** (so the floor is not so repetitive) → `piso-2.png`
```
Single isometric game asset: the same floor tile diamond with a small vent grille. Match the exact style of the attached image.
```

**12. Sofa** → `sofa.png`
```
Single isometric game asset: a modern two-seat lounge sofa for a futuristic tech office, seen in 3/4 view with the seat facing the bottom-left. Dark charcoal-blue fabric, wide flat seat cushions, low backrest and low armrests, thin cyan neon trim along the base and a soft cyan glow on the floor underneath. Empty, nobody sitting. Match the exact style of the attached image. Magenta background.
```

**13. Meeting table** → `mesa-holo.png`
```
Single isometric game asset: a round meeting table projecting a small blue hologram of a chart. Match the exact style of the attached image.
```

**14. Plant** → `planta.png`
```
Single isometric game asset: a futuristic potted plant in a glowing glass capsule pot. Match the exact style of the attached image.
```

**15. Data cube** (what the robots pass to each other) → `cubo.png`
```
Single isometric game asset: a small glowing cyan data cube. Match the exact style of the attached image.
```

**16. Drone** (decoration that flies) → `dron.png`
```
Single isometric game asset: a tiny cute drone with a glowing light. Match the exact style of the attached image.
```

**17. You** (optional: appears at the door when you approve) → `vos.png`
```
Single isometric game asset: one friendly human office boss standing, facing the bottom-left, casual smart clothes, holding a tablet, cute chibi proportions. Match the exact style of the attached image.
```

---

## Part 4 — The robots (with animation)

> **The team robots are no longer requested from Qwen: they are made in Blender**
> (`panel/src/lib/office/art/blender/robot.py`), because Qwen drew each row at another size and with other proportions
> (big heads, dwarfs, a different robot from behind). To change a robot (colour, shape, an accessory, a pose), edit its
> entry in `DISENOS` or the animation in `filas()` and run the script again; then `node src/lib/office/art/clean.mjs`.
> The Qwen images are still in `art/raw/` and what follows stays as a reference, in case going back is ever wanted
> (`ARTE_ENCIMA=no`).

Each robot has **9 animations of 4 frames**. So the robot comes out the same in all of them, it is done like this: first
you generate the still robot once, and then you **edit that same image** to ask for each animation.

### Step 1. The base robot

New chat, attach `estilo.png` and paste (replacing the description with that of the robot you are making, from the table
below):

```
Single isometric game asset: ONE cute hovering office robot, <DESCRIPCIÓN>. No legs, it floats over a small glowing thruster. Chibi proportions, big head with a dark face screen and two simple glowing eyes. Standing still, facing the bottom-left. Match the exact style of the attached image.
```

When you like it, save it as `robot-1-base.png` (the number is the robot's).

| Robot | Description (paste it where it says `<DESCRIPCIÓN>`) |
|-------|------------------------------------------------|
| 1 | `rounded white body with cyan accents, round head, small antenna` |
| 2 | `compact graphite body with violet glowing lines, wide rectangular head, two short antennas` |
| 3 | `tall slim mint-green body, oval head, floating hands` |
| 4 | `chubby amber-orange body, big round head, headphones` |
| 5 | `navy blue body with a cape-like back panel, visor face screen` |
| 6 | `small coral-pink body, bubble glass dome head with a tiny screen inside` |
| 7 | `sleek silver-chrome body with golden accents, square head with rounded corners, a single round antenna light` |
| 8 | `sturdy forest-green body with lime glowing stripes, cube head, small shoulder lamps` |
| 9 | `tiny lavender drone-like body, flat disc-shaped head with two little propellers on top` |
| 10 | `bulky deep-red body with yellow warning stripes, helmet-like head with a visor` |

Robots 7 to 10 are optional: with more agents than models, the game reuses the models with **another color** (see
below), so each new model adds variety but is not mandatory. Choose body colors different from the ones already there,
so they are not confused with the color variants.

### Step 2. Its animations

For each animation:

1. New chat, **Edit image** mode (or attach the image and ask it to edit it).
2. Attach `robot-1-base.png`.
3. Paste the animation's text (below) and send.
4. Check that there are **4 drawings in one row, of the same robot, of the same size**. If not, regenerate.
5. Save it with the name in the table (replacing the `1` with the robot's number).

| File | Animation | Text to paste |
|---------|-----------|------------------|
| `robot-1-fila-1.png` | Floating still | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, gently floating idle (the robot bobs up and down slightly, the thruster glow pulses). Magenta background.` |
| `robot-1-fila-2.png` | Working | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, seen from behind facing the top-right, typing fast on a floating holographic keyboard (hands move between frames). Magenta background.` |
| `robot-1-fila-3.png` | Going forward | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, flying toward the bottom-left, leaning forward, thruster trail flickering. Magenta background.` |
| `robot-1-fila-4.png` | Going backward | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, seen from behind flying toward the top-right, leaning forward, thruster trail flickering. Magenta background.` |
| `robot-1-fila-5.png` | Carrying a cube | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, flying toward the bottom-left carrying a glowing cyan data cube in both hands. Magenta background.` |
| `robot-1-fila-6.png` | Raising its hand (it wants to ask you something) | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, raising one arm and waving it to ask a question, a question mark on its face screen. Magenta background.` |
| `robot-1-fila-7.png` | Celebrating | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, cheering and jumping with both arms up, happy eyes on its face screen. Magenta background.` |
| `robot-1-fila-8.png` | Out of battery and charging | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left: battery running out and slumping forward with eyes off, then charging with a glowing lightning bolt on its face screen. Magenta background.` |
| `robot-1-fila-9.png` | Error | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, glitching with small sparks and an exclamation mark on its face screen. Magenta background.` |

**To go faster:** make robot 1 complete (all 9). For the others rows 1, 2, 3 and 7 are enough; for what is missing, the
game uses the most similar animation. Always start with `robot-N-base.png`: it is the size all its animations are
matched to.

**When there are more agents than models**, the game repeats the models with another color: the 7th agent (if there are
6 models) is robot 1 with its lights and colored details changed, the 8th robot 2, and so on. The robot's white, gray and
black do not change, only what has color. Nothing has to be generated for that.

---

## Part 4 bis — You (with animation)

> **"You" is no longer requested from Qwen either: it is made in Blender**
> (`panel/src/lib/office/art/blender/vos.py`), with jointed arms and legs, so it measures the same standing, walking,
> celebrating or sitting. To change something (the hair, the jacket, a pose), edit that file and run it again; then
> `node src/lib/office/art/clean.mjs`. What follows stays as a reference (`ARTE_ENCIMA=no` goes back to the Qwen You,
> with its sofa images).

«Vos» (You) is the person who leads the team: it appears in the office when the team needs you and takes part in the
flow (approve, answer questions, chat with the agents). It has its animations just like the robots: 9 rows of 4 frames.

**The base is `vos.png`** (the boss with the tablet, standing). All the animations are requested **by editing that same
image**, so the person comes out the same in all of them. **It has to have the same silhouette as the rows**: if it's in
another style (for example shorter or with a bigger head), standing still and standing with the mug look different
from the rest. To request it again in your rows' style: new chat in **Edit image**, attach `vos-fila-4.png`, paste this
text and save it as `vos.png`; then redo row 1 (still) and row 13 (standing with the mug) from it.

`Draw only one figure: this exact same person as a single full-body character, standing still, facing the bottom-left in 3/4 front view, holding the tablet with both hands in front of the chest. Exactly the same face, hair, clothes and body proportions as in this image (not taller, not shorter, not chubbier). Pixel art. Magenta background.`

If you don't have time, the cleaner still works: one frame of row 4 cropped as `vos.png` is enough.

For each animation:

1. New chat, **Edit image** mode (or attach the image and ask it to edit it).
2. Attach `vos.png`.
3. Paste the animation's text (below) and send.
4. Check that there are **4 drawings in one row, of the same person (same face, hair and clothes), of the same size**. If
   not, regenerate.
5. Save it with the name in the table in the `raw` folder.

| File | Animation | What it will be used for | Text to paste |
|---------|-----------|-----------------------|------------------|
| `vos-fila-1.png` | Still | Waiting in the office | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, standing idle holding the tablet, breathing gently and glancing at the tablet. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-2.png` | Walking forward | Going to an agent | `Make a walk-cycle sprite strip of this exact same person: exactly 4 frames in one row, equal size and equal spacing, all in 3/4 front view walking toward the bottom-left, holding the tablet with both hands. Each frame is a clearly different pose: frame 1, left foot forward on the floor and right leg stretched back, a wide step; frame 2, legs together under the body with the right knee bent and lifted, body a little higher; frame 3, right foot forward on the floor and left leg stretched back, a wide step; frame 4, legs together with the left knee bent and lifted, body a little higher. The two legs are clearly separated and change a lot from one frame to the next. Same face, hair, clothes and size in every frame, feet on the same ground line. Pixel art. Magenta background.` |
| `vos-fila-3.png` | Walking backward | Going back to your door | `Make a walk-cycle sprite strip of this exact same person: exactly 4 frames in one row, equal size and equal spacing, all seen from behind in 3/4 back view walking toward the top-right, holding the tablet in front (only its edge visible). Each frame is a clearly different pose: frame 1, left foot forward and right leg stretched back with the right heel up, a wide step; frame 2, legs together with the right knee bent and lifted, body a little higher; frame 3, right foot forward and left leg stretched back with the left heel up, a wide step; frame 4, legs together with the left knee bent and lifted, body a little higher. The two legs are clearly separated and change a lot from one frame to the next. Same hair, clothes and size in every frame, feet on the same ground line. Pixel art. Magenta background.` |
| `vos-fila-4.png` | Typing on the tablet | Chatting with an agent or answering a question | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, typing quickly on the tablet with one finger, the tablet screen glowing cyan. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-5.png` | Approving | You approve the delivery | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, smiling and giving a thumbs up, a small green check mark appears above the head. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-6.png` | Asking for changes | You ask for changes | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, shaking the head and pointing at the tablet, a small orange pencil icon appears above the head. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-7.png` | Celebrating | The session finished | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, cheering and jumping with both arms up, very happy. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-8.png` | Waving | You arrive at the office or at an agent | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, waving hello with one hand, friendly smile. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-9.png` | Thinking | A difficult question or a decision | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, thinking with a hand on the chin, a small question mark appears above the head. Same face, hair and clothes in every frame. Magenta background.` |

**The two walking ones (2 and 3):** check that in the 4 drawings **the legs are in different positions** (long step with
the left, legs together, long step with the right, legs together). If 4 almost identical ones come out, the walk looks
stiff: regenerate. These two are enough for the four diagonals: the game mirrors the forward one to go down to the right
and the backward one to go up to the left (in the isometric office you always walk diagonally).

### You with your coffee: on the sofa and walking with the mug (rows 10 to 13)

Every now and then, while the session works, You come in, stop by the coffee machine and sit on the sofa to watch the
team work; if a task is delivered, You go to the whiteboard with the coffee in hand. **The mug always goes in the
drawing** (the game doesn't draw it separately, because it would float). Until you have these rows, You do the same
without a mug, and instead of sitting You stand in front of the sofa.

Rows 11, 12 and 13 are requested **by editing your current rows**: that way the walk keeps the same legs and the same
steps, and only what You hold changes.

1. New chat, **Edit image** mode.
2. Attach the image from the «Attach» column.
3. Paste the text and send.
4. Check that there are **4 drawings in one row, of the same person and the same size**, with the mug in hand in all 4.
   In row 10, **seated with no sofa or chair** (the game sits You on the office sofa): if it draws a sofa, regenerate.
   In 11 and 12, that the legs keep changing as in your walking row.
5. Save it with the table's name in the `raw` folder.

| File | Attach | Animation | Text to paste |
|------|--------|-----------|---------------|
| `vos-fila-10.png` | `vos-fila-4.png` | Seated on the sofa drinking coffee | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, sitting relaxed on an invisible seat (as if on a sofa, but do not draw any sofa or chair), knees bent forward and both feet on the ground, the tablet resting on the lap, holding a white coffee mug with a little steam. Frame 1: the mug held at chest height, looking ahead; frame 2: bringing the mug to the mouth; frame 3: sipping with the eyes closed; frame 4: lowering the mug and smiling. Same face, hair, clothes and size in every frame. Pixel art. Magenta background.` |
| `vos-fila-11.png` | `vos-fila-2.png` | Walking forward with the mug | `Edit this sprite strip: keep exactly the same 4 frames, the same person, the same size and spacing and exactly the same leg positions in every frame. Only change the hands: instead of the tablet, he holds a white coffee mug with a little steam in his right hand at chest height, and the tablet is tucked under his left arm. The mug is clearly in his hand in all 4 frames. Pixel art. Magenta background.` |
| `vos-fila-12.png` | `vos-fila-3.png` | Walking backward with the mug | `Edit this sprite strip: keep exactly the same 4 frames, the same person seen from behind, the same size and spacing and exactly the same leg positions in every frame. Only change the hands: instead of holding the tablet in front, he carries a white coffee mug in his right hand (the mug and a little steam visible beside his body) and the tablet under his left arm. Pixel art. Magenta background.` |
| `vos-fila-13.png` | `vos-fila-1.png` | Standing with the mug (reading the whiteboard, waiting) | `Edit this sprite strip: keep exactly the same 4 frames, the same person, pose, size and spacing. Only change the hands: instead of typing on the tablet, he holds a white coffee mug with a little steam at chest height in his right hand and the tablet tucked under his left arm; in frame 3 he takes a small sip. Pixel art. Magenta background.` |

The most important one is **10** (seated); with 11 and 12 You stop walking without a mug from the coffee machine to the
sofa. The cleaner makes row 10 90% of the standing height (so the head stays the same size).

#### Better: the sofa with You seated (`sofa-vos-1.png`, `sofa-vos-2.png`…)

Pasting You on top of the sofa never fits quite right (You float or sit on the backrest). What works best is for Qwen to
**edit the empty sofa and add You seated**, one image per pose. If you ask for several poses in a single image, it
redraws the sofa in each frame and it comes out different: that's why it's **one pose per image**. When editing, the
sofa stays the same and in the same place, and the cleaner applies to it the same crop as to the empty one: it fits
exactly. In the game, while You are seated this is drawn instead of the empty sofa, alternating the poses (and if it's
missing, row 10).

1. First the **new empty sofa** (`sofa.png`, number 12 in Part 3).
2. For each pose: new chat, **Edit image** mode. Attach **both**: first `sofa.png` and then `vos-fila-10.png` (that's
   where it takes what You look like from).
3. Paste the pose's text and send.
4. Check that **the sofa hasn't changed** (same shape, color and place) and that You are in the usual style (big head,
   small body), leaning on the seat with the feet on the floor. If not, regenerate.
5. Save it with the table's name in the `raw` folder. The first two are enough; 3 and 4 add movement.

| File | Pose | Text to paste |
|------|------|---------------|
| `sofa-vos-1.png` | Holding the mug, looking at the room | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, holding a white coffee mug with a little steam at chest height, looking at the room. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |
| `sofa-vos-2.png` | Sipping | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, bringing the white coffee mug to his mouth and taking a sip with the eyes closed. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |
| `sofa-vos-3.png` | Lowering the mug, smiling (optional) | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, lowering the white coffee mug and smiling. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |
| `sofa-vos-4.png` | Looking at the tablet (optional) | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, holding the white coffee mug in one hand and looking down at the tablet on his lap. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |

**To go faster:** the most important are **1** (still), **2** (walking), **4** (typing) and **5** (approving). With those
almost everything can be built; what is missing, the game replaces with the most similar one.

---

## Part 4 ter — The cleaning robot (with animation)

A small service robot that **is not part of the team**: when a task is closed, it comes out to sweep the floor and
collects the bits of paper (the done tasks go as sparks to the whiteboard). It goes **at floor level**, smaller and lower
than the agents, so it is never confused with one. The game draws the sparks and the bits of paper: we only ask Qwen for
the robot.

It is done the same as the other robots: first the still robot and then you **edit that same image** for each
animation.

### Step 1. The base robot → `limpieza-base.png`

New chat, attach `estilo.png` and paste:

```
Single isometric game asset: ONE small cute cleaning robot that rolls on the floor, NOT a hovering office robot. Low round disc-shaped body like a robot vacuum, white and warm amber colors with a thin cyan glowing ring around the base, a tiny dome on top with a small dark face screen and two happy glowing eyes, two little spinning brush arms in front. Much smaller and lower than the office robots. Standing still on its wheels, facing the bottom-left. Match the exact style of the attached image.
```

### Step 2. Its animations

For each one: new chat, **Edit image** mode, attach `limpieza-base.png`, paste the text and check that there are **4
drawings in one row, of the same robot, of the same size**. Save it with the name in the table.

| File | Animation | Text to paste |
|---------|-----------|------------------|
| `limpieza-fila-1.png` | Sweeping forward | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, rolling toward the bottom-left while sweeping, the two brush arms spin (their angle changes between frames), a few tiny dust specks fly into it. Magenta background.` |
| `limpieza-fila-2.png` | Sweeping backward | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, seen from behind rolling toward the top-right while sweeping, the brush arms spin (their angle changes between frames). Magenta background.` |
| `limpieza-fila-3.png` | Waiting (asleep in a corner) | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, facing the bottom-left, resting and asleep, eyes closed as two short lines, the cyan ring slowly pulsing brighter and dimmer, a tiny "z" floating up. Magenta background.` |
| `limpieza-fila-4.png` | Happy (finished sweeping) | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, facing the bottom-left, a happy little hop with happy eyes and a few small sparkles around it. Magenta background.` |

**To go faster:** with the base and **row 1** it is enough for it to sweep; row 2 makes it look from behind when it goes
to the back, and rows 3 and 4 give it life (if they are missing, the game uses the most similar one).

### Step 3 (optional). Its charging base → `limpieza-dock.png`

Where it waits in a corner while there is nothing to sweep. If you do not make it, the robot waits asleep on the floor.

```
Single isometric game asset: a small low charging dock for a floor cleaning robot, a flat rounded graphite pad with a thin glowing cyan ring and a tiny amber light on its back edge. Square footprint, very low. Match the exact style of the attached image.
```

---

## Part 4 quater — The teleporter and the coffee machine (optional)

Two new pieces of furniture. **They already work without art** (the game draws them with shapes); with these images
they look like the rest of the office. The game draws the beams of light, the sparks and the steam: we only ask Qwen for
the still furniture.

| File | What for | Text to paste (new chat, attach `estilo.png`) |
|---------|----------|------------------------------------------------------|
| `teletransportador.png` | Where the parallel copies and the robots that switch to a fallback tool arrive (front-left corner) | `Single isometric game asset: a sci-fi teleporter pad for small robots, a low round metal platform with two glowing cyan rings on top and two thin pylons at the back with glowing cyan tips, graphite and dark navy colors. Empty, no robot, no beam. Match the exact style of the attached image.` |
| `cafetera.png` | The holographic coffee machine in the rest corner (to the right of the sofa): the robots go there when they wait a long time | `Single isometric game asset: a small futuristic coffee machine, a tall narrow graphite box with a small glowing cyan holographic screen showing a coffee cup icon, a dark spout and a tray at the bottom, a warm amber light. No cup, no steam. Match the exact style of the attached image.` |

---

## Part 4 quinquies — Rows worth requesting again (optional, to make it perfect)

The cleaner already matches the size and the position of every animation (by the head), so the game does not jump.
What it cannot fix is when Qwen **drew a different robot** in a row (another body, other colours). These are the rows
where that happens; request them again attaching the base robot and adding the sentence below to the request:

| Image | What is wrong |
|-------|---------------|
| `robot-1-fila-9.png` | The robot comes out red (it is white) |
| `robot-1-fila-2.png`, `robot-2-fila-2.png` | From behind the body is a different one (bigger, another colour) |
| `robot-6-fila-7.png` | Celebrating it has another body, much bigger |
| `robot-7-fila-4.png` | From behind the head is a grey box twice as big |
| `robot-10-fila-4.png` (frame 4), `robot-10-fila-8.png` (frame 1) | That frame is drawn at another zoom |
| `vos-fila-2.png`, `-3`, `-11`, `-12` | You walking came out with a long body; the cleaner corrects it, but drawn from the start with the proportions of `vos-fila-1.png` it looks neater |

```
Keep EXACTLY the same character as the attached image in all 4 frames: same body shape, same proportions (head size versus body size), same colors, same size in every frame. Only the pose changes.
```

## Part 5 — Put them in the game

Each time you save some images in the `raw` folder, process them (see the technical details below) and check how they
look. You do not need to have everything: what is missing, the game keeps drawing as now.

---

### Technical details

- What is in `raw/` is processed by `art/clean.mjs` (from `panel/`: `node src/lib/office/art/clean.mjs`): it takes as
  background the most repeated color along the whole edge of the image, erases it from the edges, shrinks each piece to
  its size (`PIEZAS`) and builds `art/atlas.ts`. `estilo.png` and `robot-N-base.png` are skipped (they are references).
  Then, `node scripts/copy-office.mjs` in `mobile/app` takes the new atlas to the phone.
- Robots: separate rows `robot-N-fila-F.png` (4 frames), 48 × 56 cells saved at double resolution (`ESCALA = 2`); the
  final sheet is 4 × 9.
- Isometric 2:1, front toward the bottom left; what goes on the wall is flat and the game tilts it.
- Teleporter and coffee machine: separate pieces of `PIEZAS` (`teletransportador` 40 × 48 and `cafetera` 24 × 40); the
  game (`drawPortal`, `drawCoffee`) uses them if they are there and, otherwise, draws them with shapes.
- Cleaning robot: `limpieza-base.png` and `limpieza-fila-1..4.png` build the `limpieza` sheet, with its own size (`HOJAS`
  in `clean.mjs`: 32 × 30 cells of the game and the robot about 20 tall; the cell has room for the «z»); the atlas keeps
  its `celda` and the game respects it.
- Large teams' zones: they have no art. Qwen textures were tried for the floor and a totem, but when shrunk to the game's
  size they got lost; the floor (grid of its color, aisle with its path) and each zone's board on the wall are drawn with
  code (`drawZones`, `drawZoneWall` in `draw.ts`).
- `limpieza-dock.png` is a separate 32 × 20 piece; since Qwen paints its shadow over the magenta, everything pinkish is
  erased (`SIN_ROSA`). Towards the right it is mirrored.
