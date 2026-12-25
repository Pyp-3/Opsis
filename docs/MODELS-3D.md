# Build a 3D model in Opsis

Choose **Model** on a board page. The diagram, Info and model share the same page
link and undo history. A model can stand alone on a blank page. To compare designs,
duplicate the page and edit the copy. The original keeps its own geometry.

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
middle-drag to pan and scroll to zoom. Use **Front**, **Side**, **Top** or **Fit model**
for a reference view. Click a visible surface or select its name in **Parts**.
Use the parts list for hidden or overlapping pieces.

Edit the name, color, dimensions, center and rotation in the inspector. Confirm a
number with Enter or leave its field. Coordinates use millimetres, with Y pointing
up. A cylinder runs along Y. Dimensions are full local extents before the X, Y and Z
rotations, applied in that order in degrees. Unequal dimensions stretch a sphere
into an ellipsoid. Overall dimensions measure the axis-aligned bounds at rest.

## 2. Propose a construction or follow-up

The local demo also recognizes **Add a sphere** and edits such as **Make it red**
on a selected part. To try other designs, choose a configured provider and check
its displayed model and access level first. That choice sends the prompt, page model
description, selected part ID and up to 12 recent messages from this Model session.
Imported triangle coordinates are omitted. The agent proposes boxes, cylinders
and spheres. You can edit more complex shapes manually.

Inspect the preview. Only **Apply model** changes the board. Stop a pending request
or discard its result to keep the current design. If the scene changed during
generation, discard the stale proposal and ask again. Leaving the model closes
the conversation and preview. Applied geometry survives. The regular diagram
chat and its saved threads are separate.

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
the longest cycle, allowing five periods for a spring. These independent joint
simulations do not solve loads, collision response or constraints between bodies.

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
