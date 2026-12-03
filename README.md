# Bendplan

**Omer will bend your pipes**

A static, browser-local pipeline review pilot. Import project sources, inspect horizontal alignment and survey elevations, reconcile inventory against a manual bending workbook, and export a source-linked comparison CSV. No backend, API key, analytics, or runtime CDN requests. Uploaded files stay in browser memory and disappear on refresh.

## Run

Requires Node 20+ for tests and Python 3 for the optional local server. No npm installation is needed.

```sh
npm test
npm start
```

Open http://localhost:8765. Deploy this directory as a GitHub Pages branch root; all URLs are relative. `PORT` is not read by Python; for another port use `python3 -m http.server 8766 --bind 127.0.0.1`.

## Workflow

1. Load the synthetic demo or import your own files. Select a role when filenames are unfamiliar.
2. Import one IP alignment CSV, one stringing XLSX and one manual bending XLSX for comparison. Files sharing a filename replace the prior import. Clear the workspace when switching projects.
3. Inspect Sources & issues, then Alignment & survey and Manual comparison. Use Details to inspect the full evidence record and original source references. Search comparisons or filter by match, difference, unmatched or blocked.
4. Choose review tolerances and export the comparison CSV. Defaults (0.01 m, 0.5 degrees) are provisional, not construction acceptance criteria.
5. Save project downloads a `.bendplan.json` file containing the imported records and tolerance settings. Open project restores it. This file contains your project data and should remain private. There is no automatic persistence or server storage.

Supported CSV schema: `ID,X,Y,Z` (header optional); sections may omit Z. Coordinates must be projected metres, X=easting, Y=northing. IPs are sorted by natural ID order. Confirm this is the intended traversal direction. Multiple IP files block geometry; multiple inventory or manual files also block their dependent comparisons until superseded revisions are removed. Invalid coordinate rows in the alignment reject the file; invalid rows in contextual sources are reported and excluded. The route is a review preview only.

Imports run in a background worker with a 30-second timeout. Limits: 15 MB per source file; 50 MB expanded XLSX archive; 60 sheets; 25,000 rows and 200 columns per worksheet; 50,000 rows per CSV; 5,000 IP points; 40 source files and 100,000 records per workspace. These are pilot limits, not claims of arbitrary CAD-scale capacity.

Supported XLSX layouts are the supplied project template: pipe ID column E, length H, wall thickness C, section B. Manual rows are recognized by the internal number in A (e.g. 400B), with center J, horizontal K/L, vertical M/N, total O, rotation P, notes Q. Notes on the following weld row are included. Missing pipe IDs and lengths are preserved. This is a template-specific importer, not arbitrary spreadsheet understanding.

Sounding and boring sheets are indexed as supporting records, not interpreted engineering rules. DWG files are listed as unparsed references. Export approved geometry from CAD for future design integration.

## Calculation boundaries

- Horizontal vertex deflection: signed `atan2(cross(incoming,outgoing), dot(incoming,outgoing))`. Positive is left looking in increasing IP order. Stations are cumulative **planar** lengths from the first IP, not project chainage.
- Ground samples are projected to the nearest polyline segment and displayed if within 20 m. They are ground samples, not an approved pipe profile. No inference from IP zero elevations.
- Inventory cumulative length excludes cuts, weld allowances and tie-ins. Missing lengths propagate unknown distances.
- Comparison uses unique serial pipe IDs (any consistent identifier, excluding generic PUP/HOT BEND/COLD BEND/PIPE labels). PUP/HOT BEND and ambiguous IDs remain unmatched. Missing values never pass.
- The angle comparison uses only explicit `IPE-12 HBL11.0°`-style notes. IP identifiers can use other section prefixes (for example IPA or IPF). An IP note may describe an angle distributed over several pipes. It is **not** pipe-level validation.
- No independent predictions of bend-center locations, vertical angles, total compound bends, or rotations are available. The reference values are displayed only and never fed into the geometry engine. Construction readiness is always false.

To produce a fabrication schedule, the next stage needs an approved 3D pipe profile, project station mapping, finite-radius bend geometry, bend/end/weld rules, utility clearance requirements, pipe-cut/tie-in rules, and a confirmed rotation convention, followed by engineer validation.

## Private benchmark

```sh
node benchmark.mjs /path/to/attachments /private/path/report.json
```

Uses the same parser and calculation modules as the browser, with the manual workbook supplied only to the comparison module. Run on a directory containing the supported project filenames. Do not commit real attachments or generated reports to this public repository. The test suite uses synthetic fixtures only.

## Assets and dependencies

SheetJS CE 0.20.3 is vendored from https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs; Apache 2.0 license in `vendor/LICENSE.sheetjs`. No dependency is fetched when a user opens the site.

`assets/pipeline-hero.jpg` was created with the built-in image generation tool. Prompt: “Cinematic photorealistic industrial still life of enormous dark graphite steel pipeline sections and smooth formed elbows in a modern fabrication yard, broad pipe curve in the right foreground, visible openings and precise weld seams; navy negative space on the left, teal reflections and cool industrial daylight; panoramic, no people, text, logos or watermarks.” Illustrative imagery, not a technical drawing.
