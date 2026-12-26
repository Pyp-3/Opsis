# Build a 3D model in Opsis

Choose **Model** on a board page. The diagram, Info and model share the same page
link and undo history. A model can stand alone on a blank page. To compare designs,
duplicate the page and edit the copy. The original keeps its own geometry.

## Start in Chat

On a fresh canvas ask **Build a steel hinged bracket, simulate at 1 s and
show mass**. This example also works in Chat with **Demo · local**. Review
the geometry, pose and local measurements on Canvas. **Apply model** saves
the parts and joints in one undo step. **Discard preview** leaves the page
unchanged. Use **Model** for individual part selection, editing and mesh imports.

For a connected agent, try **Create a 160 mm long aluminium plate with a
60 mm left edge and 40 mm right edge, 10 mm thick. Cut a central 10 mm
through-hole. Hinge it on the left through 90 degrees over a two-second
cycle. Show the mass and the pose at one second.** Chat sends a summary of
the current scene, including part names and dimensions. Imported vertices and
faces stay with Opsis. A single turn proposes either 3D changes or 2D content.
For a matching dimensioned sketch, ask for it in a second turn. On mixed
pages use **Show 3D** or **Show 2D** to switch views.

**Play the process** starts with the diagram if there is one. On static pages,
attached drawings follow their concepts and standalone groups play in visible
layer order. [Animated drawings](USER-GUIDE.md#animate-a-drawing) play together.
The player highlights each visible solid, then runs the joint simulation.
The four equal motion steps let you jump to the midpoint of a hinge cycle.
Play, pause, change speed or scrub without editing the board. Readers with a
shared link can play it too. Camera position, playback time and temporary
exploded views are local to the view.

## Build a wireframe town

Try this in Chat with **Demo · local** or a connected agent.

> Model a 5 by 5 miniature town. Just the grid and one wireframe box per block.
> No flowchart, traffic or decorations.

**Apply model** saves the town. Drag to orbit, Shift-drag to pan, scroll to zoom
or choose **Top** to see the streets as a graph. **Wireframe** also works on
ordinary solids. The Model editor saves the choice on this page. Toggling it on
Canvas, in a preview or as a reader changes only your view.

For an animated example try this on a fresh page.

> Build a 12 by 8 wireframe town. Simulate 48 cars and 6 packets per tick with
> capacity 1. Use one bridge. Preview at 6 seconds.

Or choose **Model → Add town**, edit the settings and select **Update town**.
Use **Play motion** to run, pause or scrub through 24 simulated seconds.
On Canvas, **Play the process** introduces the town and plays the simulation
in four steps. Change **Crossings** to **Closed**, update and replay to compare
how many trips finish and how many packets get through. Dashed red lines mark
closed crossings. You can undo a change or duplicate a page to compare layouts.

- Choose 1–64 rows and columns, up to 4,096 buildings. **Layout seed**
  (0–999999) repeats the same skyline for a given grid and height limit.
  **Max floors** ranges from 1 to 40. Each block spans 48 model millimetres
  and a floor adds 4 mm. Zoom in to examine a dense grid.
- Set **Cars** (0–256) and **Packets / tick** (0–16) to zero for a static town.
  Amber cars take shortest routes to corners across town. Signals change which
  direction has priority. Each junction accepts one arrival per half second.
  Several cars can wait together. Stranded drivers have no route across.
- Mint packets leave the central ring for seeded destinations every quarter
  second. Each directed link carries 1–8 packets per tick. Older packets
  go first. Excess traffic queues and unreachable destinations count as drops.
  The counters include coincident markers that look like one dot.
- The two simulations share crossings. They use synthetic data and make no
  network calls. The page stores one town's settings. Reloading regenerates the
  geometry and starts the clock at zero. Town buildings are edited together.
  The 64-part budget, mass calculations and CAD exports apply to individual
  solids. Use board JSON to transfer the town and its simulation settings.

## Open a working mechanism

Save [Tidewheel.json](examples/Tidewheel.json) to your computer. Choose **Import
board** on the canvas, select that file and choose **Import as new board**. Open
**Model** and choose **Play motion**. The eight vanes share a six-second cycle.
Scrub to 1.5 seconds for a quarter turn, or edit the Z dimension of **Vane 1**
to change the thickness of all eight. See **Info** for the design notes.

## Try a table without connecting a provider

1. Leave **Demo · local** selected. Enter **Build a table** and choose **Preview model**.
   Orbit the preview, then choose **Apply model**. The top measures 1,200 × 30 × 600 mm.
   Its center is 735 mm above the floor. The four legs are 720 mm tall.
2. Select **Leg 1**. Choose **Leg 2** under **Measure from Leg 1**. Their centers
   are 550 mm apart. Move the **Explode** slider to inspect how the pieces fit.
3. Ask **Make it 900 mm tall**. The preview puts the top center at 885 mm and
   extends the legs to 870 mm. Discarding leaves the saved model alone.
   Applying makes one undoable edit. This demo rebuilds the five named table parts,
   so review any changes to their materials and positions.
4. Wait for **Saved**, reload, then choose **Model** again. The table is still there.
   The camera, part selection, exploded display and playback time reset.

## 1. Create and inspect parts

Add a box, cylinder or sphere. Drag the background to orbit, Shift-drag or
middle-drag to pan and scroll to zoom toward the pointer. On a touchscreen,
drag one finger to orbit or use two fingers to pan and pinch. Choose **Iso** for
an isometric view, **Front**, **Side** or **Top** for a straight view, or **Fit
model** to reset. With the viewport focused, use the arrows to orbit, Shift and
arrows to pan, + and − to zoom and Home to reset.

Click a surface or choose its name in **Parts**, including for overlapping pieces.
With multiple visible solids or a town, **Frame selected part** centers the
selection at the current angle. Camera changes stay local. Shading uses extra
samples on curved surfaces. The measurements and exported files use the same
faceted geometry regardless of the zoom level.

Edit the name, color, dimensions, center and rotation in the inspector. Confirm a
number with Enter or leave its field. Coordinates use millimetres, with Y pointing
up. A cylinder runs along Y. Dimensions are full local extents before the X, Y and Z
rotations, applied in that order in degrees. Unequal dimensions stretch a sphere
into an ellipsoid. Overall dimensions measure the axis-aligned bounds at rest.

## 2. Propose a construction or follow-up

Choose **Demo · local** to try the following prompts without a provider. Start on
an empty page. Select the plate for follow-ups.

1. **Build a steel hinged bracket, simulate at 1 s and show mass.** The plate has
   a six-corner extrusion and a through-hole. The hinge is at its left edge.
   Check the pose, the mass estimate and the list of part changes. Choose **Apply model**.
2. **Set width to 160 mm.** Apply, then select **Bore**. Its linked X dimension
   follows the plate from 30 to 40 mm. Its other dimensions stay fixed.
3. **Move assembly 40 mm X.** The cutting tool travels with the plate. Apply,
   then try **Undo** to reverse both changes together.
4. **Show mass and export STL, DXF, GLB and CSV.** Choose a **Save** button for
   each file you want. **Done** closes a result without adding a history entry.
5. To bring in an existing part, use the paperclip to attach an STL or 3DFACE
   DXF and ask **Import as aluminum and measure this part**. Check the dimensions
   and triangle count before applying. Discard lets you revise the prompt.
   **Remove attachment** clears the staged file.

The demo recognizes a small set of examples, including **Add a sphere**,
**Make it red**, **Add a slider**, **Remove joint** and **Explode 60%**.
With two visible solids, select one and try **Show distance**, **Intersect**
or **Link width at half**. The demo uses the first other visible solid.

For free-form requests, choose a configured provider and check its displayed
model and access level. Opsis sends the prompt, model description, selected
part ID, attachment ID if present, and up to 12 recent messages from this
Model session. Part names, including the staged file name, and dimensions
are visible to the provider. Linked dimensions include their evaluated values.
Mesh vertices, faces and file bytes stay local. The status shows elapsed time
and the stage reported by the agent. **Stop** keeps the prompt available for editing.

For an assembly with moving parts, try this with a connected provider.

> Make a steel shaft 160 mm long and 20 mm in diameter along X. Center an
> aluminium wheel on it, 60 mm in diameter and 15 mm wide, with a 20 mm axial
> bore. Rotate the wheel around the shaft once per second. Show the combined
> mass and preview at 0.25 s, 50% exploded.

Check the wheel carries the motor, the shaft stays still and the bore lines
up. The wheel and shaft are visible. The cutter stays in the parts list.
Opsis can ask for one correction if a cutter clearly misses its target or a
new joint contradicts a recognized edge or shaft direction. This check cannot
prove a close fit, detect every collision or interpret every description.

The assistant can propose all the operations in sections 3–6 within the same
limits as the inspector. For example, ask it to **Extrude a trapezoidal plate,
cut a central 10 mm hole and give it a two-second hinge around its left edge**.
Use named assemblies and parts for follow-ups. Ask for a simulation time in
seconds to inspect a pose. An exploded view and a sampled pose are temporary.
Opsis computes the displayed measurements and creates files locally from the
assembled rest pose. A file saved from a preview includes those proposed edits,
even if you later discard them.

Only **Apply model** changes the board. A batch uses one history entry. Stop a
pending request or discard its result to keep the current design. A stale
proposal cannot be applied. Leaving Model closes the conversation and preview.
Applied geometry survives. Diagram chat and its saved threads are separate.

## 3. Assemble and measure

Give related parts the same **Assembly** name. Enter X, Y and Z offsets in **Move**
and choose **Move assembly** to translate those members in one step. Clear the
name to detach a part. Assign a material to supply a nominal density. Compare
part centers using **Measure from**. Exploding a model only changes its display.
Measurements and exports always use the assembled rest pose.

## 4. Shape parts and link dimensions

- **Add extrusion** starts with a triangle. Enter 3–32 convex corners in counterclockwise
  order as space-separated X,Y pairs, for example `0,0 4,0 3,2 1,2`. Choose **Apply
  profile**. Opsis scales the profile to the part's X and Y dimensions and extrudes
  along Z. Use Z size for depth.
- **Solid operation** uses a second solid as the tool. For a through-hole, center a
  taller cylinder on a box and choose **Subtract** on the box. **Intersect** keeps
  only their shared volume. Move or resize the tool from the parts list to change
  the result. **Release tool** restores both outlines. Empty results need adjustment.
  Each operation uses two independent convex parts. Chained cuts, imported meshes
  and moving tools are excluded.
- **Linked dimension** matches one axis to that axis on another independent part,
  multiplied by the scale factor. For half the width choose X and 0.5. Changing the
  source updates the dependent geometry. Unlinking or deleting the source retains
  the last calculated dimension. Links cannot form chains or cycles.

## 5. Simulate a mechanism

Open **Motion joint**, select a type and world axis, and choose **Set joint**.
For a swinging panel, put the hinge on Y and set the X pivot offset to half the
panel width. Pivots are offsets in world axes relative to each part's center.
Use the same cycle on several parts to coordinate motion. Choose **Play motion**
or drag **Simulation time**. Pause or reset to inspect travel and instantaneous
velocity. Motion starts only on request.

A hinge sweeps through the specified angle and back. A slider reciprocates through
the specified distance. Both follow a cosine stroke. A rotary motor makes one
positive revolution per cycle. A spring models a step displacement from rest
with damping ratio 0.2 and the chosen natural period. The timeline repeats at
the longest cycle, allowing five periods for a spring.

### Check forces and contact

1. In Chat or Model, choose Demo and ask **Build a drop test** on a fresh board.
   The 100 mm steel cube starts 300 mm above a pine pad. A 10 N downward
   force acts in addition to gravity. At 0.1 s it has fallen about 55.4 mm.
2. Choose **Scan motion** and select **First contact**. The cube should just
   touch the pad at about 0.2327 s. Scrub to 0.25 s to see the overlap.
   The scan uses the assembled model even if you move **Explode**.
3. Choose **Apply model** to keep the parts. In **Model**, select the cube and
   open **Forces & gravity**. Change gravity to 0 and Force Y to −7.85 N.
   Keep **Drive by load** checked and choose **Apply forces**. A new scan
   should find contact at about 0.7746 s. Undo reverses the edit in one step.
4. Save and reload to play the same motion on Canvas. **Physics** toggles the
   readings in Model. The scan, highlights and inspection time stay local.

**Forces.** Each visible solid can have one constant world-space force in
newtons. Enter its application point as an XYZ offset in millimetres from
the center at rest. The point rotates with a hinge or motor. **Clear force**
removes the applied force. Gravity affects the entire scene and defaults to
9.80665 m/s² along negative Y. Set a material for mass and reaction readings.

**Motion.** By default a joint follows its configured motion. **Drive by load**
lets the axial component of gravity and force change a slider or spring.
A free slider starts at rest and stops at the absolute travel limit. The
period sets its playback interval. For a spring, travel sets the unloaded
equilibrium. Stiffness is mass times the square of the natural angular
frequency. Both motion and readings use the same time when playing or seeking.

**Readings.** Vectors follow world X, Y, Z order. The reaction force and moment
are those needed to support the individual part at the specified pivot for
rotation, or at its center otherwise. Axial effort times velocity gives
mechanical power. The default supports are independent. Naming an assembly
does not connect supports. Enable impact response to transfer loads along a
rail. A cantilever reports its reaction at the clamped end.

**Contacts.** Touching parts appear amber and overlapping parts appear red.
The scan searches between rendered frames for each pair’s first contact,
including initial contact. It excludes hidden cutters, empty geometry and
procedural towns. It uses round surfaces for spheres and compatible parallel
cylinders, including matching bores. Other checks use the calculation mesh.
A partial check means some pairs or time intervals remain unresolved. Inspect
the geometry or simplify the scene before drawing conclusions. With impact
response off, a contact is purely observational.

With a connected provider, try this in either chat.

> Make an aluminium beam 200 × 20 × 10 mm at the origin. Hinge it about Z
> at the center of its left end. Swing 90 degrees and back over two seconds.
> Apply 30 N down at the right tip. Show the torque and reactions at 0.5 s
> under Earth gravity.

At that pose the beam is at 45° and the required torque is about 4.318 N·m.
Select the beam to check the local results before applying the proposal.

### Replay impacts

On a fresh page, try **Build a bounce test** with Demo in Chat or Model.

1. Click **Impact 1** in the physics readings. At about 0.2327 s the cube
   hits the pad. The impulse on the cube is +32.385 N·s along Y. Use **Next
   impact** to compare the smaller rebound. **Apply model** saves the trajectory
   inputs for **Play the process**.
2. In Model, expand **Impact response**, set **Restitution** to 0 and click
   **Update impacts**. Select the landing pad. At 0.5 s the contact load on the
   pad is about −86.982 N along Y, including the extra 10 N on the cube. Its
   support also carries the pad’s weight. The signed impulse measures the
   change in momentum. It cannot tell you the peak force during a collision.
3. Try **Set restitution to 0.6** in the model assistant. At 1, a single
   unconstrained pair recovers its full relative approach speed. At 0, the
   bodies settle together. **Disable impacts** restores detection only.

Use unrotated solid boxes or round spheres. Each moving part needs a material
and a load-driven slider with nonzero travel. Sliders share one world axis.
Start clear of other parts or just touching. Set travel beyond the intended
impact. The two travel stops are measured from rest and absorb impacts.
Rebounds at or below 1 mm/s settle. Simultaneous contacts share one time in the
player. Equivalent fixed supports share the load equally. Only axial motion
and transfer are modeled. There is no friction, rolling or free-body rotation.
A solver warning freezes the unresolved interval. Shorten the motion or
simplify the stack before interpreting results there.

### Inspect elastic deformation

Choose **Build a cantilever** on a fresh page. The 200 × 20 × 10 mm aluminium
beam is clamped at its negative X end and carries 10 N downward plus its own
weight. At 69 GPa, the free tip moves about −0.06027 mm in Y. The estimated
peak normal stress is 3.159 MPa. Change **Deformation view** from **Up to
100×** to **Actual size** or **Rest shape**. This changes only the preview.

To specify your own beam, select a fixed, unrotated solid box with a material.
Expand **Elastic deformation**, choose the axis and clamped end, enter Young’s
modulus in GPa and click **Apply elasticity**. Axial strain is measured at the
clamp. Tip displacement is an XYZ vector in mm. The estimate distributes
self-weight along the beam and places applied and sustained contact forces
at the free face center, ignoring their offsets.

The small-deflection estimate is quasi-static. Deformation never moves a
contact boundary or changes exported geometry. It does not model transient
impact stress, permanent deformation, buckling or fracture. If strain exceeds
1% or the estimated slope exceeds 0.1, Opsis shows the rest shape and a
warning. These are limits of the approximation, not material strength ratings.

## 6. Exchange geometry and estimate material

Open **Engineering & CAD**. The selected part shows surface area, volume and
centroid. Assign a material to each solid to see total mass and center of mass.
The calculation integrates triangulated surfaces, including reversed cut walls.
Curves are approximated and overlapping separate parts count twice. Check units,
tolerances and material data independently before fabrication.

| Format           | What travels                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Opsis board JSON | Editable page models, profiles, links, materials, joints and diagram content. Use this for a working copy. |
| STL              | Binary export and binary or ASCII import. Coordinates in mm.                                               |
| DXF              | Text 3DFACE geometry in mm, with one layer per exported solid. Import accepts 3DFACE entities only.        |
| GLB              | Binary glTF 2.0 static scene in metres with named, colored parts and surface normals. Export only.         |
| Parts CSV        | One row per result with assembly, material, extents, area, volume, mass and centroid. Export only.         |

STL and DXF imports become one mesh part. Confirm its dimensions and triangle
count before choosing **Add mesh**. Only import closed, outward-facing geometry
with consistently shared edges. Topology checks cannot certify manufacturability
or detect every self-intersection. Exports may exceed the import limits. The
mesh formats carry a faceted result and lose editable feature history. STEP,
IGES, NURBS and stress analysis are outside this implementation.

### Storage and limits

Each page supports 64 parts including tools, with dimensions of 0.01–100,000 mm
and centers within ±100,000 mm. Import files up to 2 MiB with a combined maximum
of 1,024 imported triangles per page. Board history and recovery include the
model. Large or heavily duplicated meshes can hit existing browser storage and
board request limits. Watch save feedback and keep a JSON copy of large designs.
Use an updated web or desktop host before editing model boards. Older clients
may reject the new optional field.

Sharing follows the board and page permissions. A reader with a visible model can
orbit, measure, play motion and export its geometry. A hidden page still requires
its own link. Do not share a model with anyone who should not receive the geometry.

### Format references

The interchange implementation follows the [STL binary layout](https://international.loc.gov/preservation/digital/formats/fdd/fdd000505.shtml),
[Autodesk 3DFACE group codes](https://help.autodesk.com/view/ACD/2026/ENU/?guid=GUID-747865D5-51F0-45F2-BEFE-9572DBC5B151)
and [Khronos glTF 2.0 specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html).
