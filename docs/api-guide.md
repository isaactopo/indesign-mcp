# InDesign API guide

The bridge exposes the installed InDesign **ExtendScript API**. Use runtime reflection to discover the methods and properties actually available in your version and installed plugins. It does not expose unscriptable UI features or Adobe cloud services. ExtendScript uses ECMAScript 3: use `var`, ordinary functions and loops; avoid `let`, arrow functions, promises and Node.js APIs. For UXP-only JavaScript modules, use `indesign_run_script_file` with an existing `.idjs` file and `language:"UXPSCRIPT"`; its code runs in InDesign's UXP engine instead of the ExtendScript engine. Native AppleScript and VBScript files are available on their respective platforms through the same tool.

Start with `indesign_status`, `indesign_documents`, then `indesign_inspect` with `target: "app"`. Narrow discovery with `filter: "export"`. Inspect an existing instance for its instance members; class reflection may describe different members.

All object expressions execute in InDesign. They are code and have the same authority as scripts. Generic tools therefore carry mutation annotations even when usually used for discovery.

## Choosing a tool

Use the layout tools for ordinary work: `indesign_overview` and `indesign_page_items` to look, then `indesign_add_text`, `indesign_place`, `indesign_add_table`, `indesign_update_items` and the rest to change. Use `indesign_batch` when several generic steps belong together, and the generic tools for anything without a dedicated one.

In layout tools, plain numbers are millimetres unless `units` says otherwise. `x` and `y` are measured from the top left corner of the page, on left and right pages alike, whatever the document rulers show. Text with a unit (`"0.5in"`) is converted. Type sizes, leading and stroke weights are points. Colours are a swatch name, `#RRGGBB` or `cmyk(c,m,y,k)`. `page` is a zero-based index as a number, or a page name as text.

```json
{"page":0,"x":20,"y":20,"width":170,"height":30,"text":"Spring menu","font":"Minion Pro","size":32,"color":"cmyk(0,90,80,10)","align":"center"}
```

`indesign_batch` steps can use earlier results as `results[0]`, `results[1]`:

```json
{"steps":[
  {"op":"script","code":"return app.activeDocument.pages[0].rectangles.add();"},
  {"op":"set","target":"results[0]","properties":{"geometricBounds":["20mm","20mm","60mm","90mm"],"label":"hero"}},
  {"op":"get","target":"results[0]","names":["id","visibleBounds"]}
]}
```

Templates: write `{{name}}` in the text and give image frames a name, then call `indesign_fill_template` with `values` and `images`. For one record per page from a CSV file, use `indesign_data_merge`.

## Object references and values

Targets are JavaScript expressions: `app.activeDocument`, `app.documents.itemByID(123)`, `app.activeDocument.pages[0]`, `app.activeDocument.paragraphStyles.itemByName("Body")`.

DOM results return `{$ref: "object specifier", $type: "Page", id: 123, ...}`. To target that object later, use `resolve("object specifier")`. Document IDs and specifiers last for the lifetime of the document; re-read after closing, reopening or deleting objects. Array and collection indices are zero-based.

Arguments to `indesign_call`, `indesign_set_properties` and find/change tools decode these typed values recursively:

| Value | Meaning |
| --- | --- |
| `{"$expr":"ColorSpace.CMYK"}` | Evaluate an enum or object expression |
| `{"$ref":"object specifier"}` | Resolve a returned DOM reference |
| `{"$file":"/absolute/path/image.png"}` | ExtendScript File |
| `{"$folder":"/absolute/path/package"}` | ExtendScript Folder |
| `{"$undefined":true}` | Skip an optional positional argument |

Use explicit unit strings (`"10mm"`, `"12pt"`) where a property accepts them. Numeric bounds follow the current document ruler units. Paths belong to the InDesign computer. A remote chat cannot reference its own uploads as local files until they are transferred there.

## Documents and layout

Create an A4 document with `indesign_create_document`:

```json
{"preferences":{"pageWidth":"210mm","pageHeight":"297mm","facingPages":false,"pagesPerDocument":2}}
```

Create a text frame through `indesign_call`:

```json
{"target":"app.activeDocument.pages[0].textFrames","method":"add","arguments":[{"$undefined":true},{"$undefined":true},{"$undefined":true},{"geometricBounds":["20mm","20mm","80mm","190mm"],"contents":"Hello from MCP"}]}
```

Use `indesign_inspect` on `app.activeDocument.pages[0].textFrames` to verify the `add` signature in your version. A script can avoid optional positional arguments:

```javascript
var d = app.activeDocument;
var frame = d.pages[0].textFrames.add();
frame.geometricBounds = ["20mm", "20mm", "80mm", "190mm"];
frame.contents = args.text;
frame.parentStory.pointSize = 18;
return {frame: frame, overflows: frame.overflows};
```

Supply that code to `indesign_execute_script` with `args: {"text":"Hello from MCP"}`. The code is a function body; use `return` to send data back. Undefined results are reported as `{$undefined:true}`. DOM objects are shallow references; explicitly return the properties you need. Arrays are capped at 1,000 items and plain structures at 12 levels. Use `indesign_list` for pagination. Read individual text ranges to avoid multi-megabyte responses.

## Images, styles and colour

Place an image with `indesign_call` targeting a rectangle and `method: "place"`, `arguments: [{"$file":"/absolute/image.jpg"}]`. Fit it with another call to `fit` and `arguments: [{"$expr":"FitOptions.PROPORTIONALLY"}]`.

```javascript
var d = app.activeDocument;
var style = d.paragraphStyles.itemByName("Body");
if (!style.isValid) style = d.paragraphStyles.add({name:"Body"});
style.properties = {pointSize:10, leading:14, spaceAfter:"3mm"};
d.stories[0].paragraphs.everyItem().appliedParagraphStyle = style;
return style;
```

```json
{"target":"app.activeDocument.colors","method":"add","arguments":[{"name":"Brand blue","model":{"$expr":"ColorModel.PROCESS"},"space":{"$expr":"ColorSpace.CMYK"},"colorValue":[100,70,0,0]}]}
```

## Other API areas

Use `indesign_list` and `indesign_inspect` on these targets, then call the discovered methods:

| Workflow | Starting targets |
| --- | --- |
| Pages, parent/master spreads, alternate layouts | `app.activeDocument.pages`, `.masterSpreads`, `.spreads`, `.documentPreferences` |
| Frames, paths, groups, transformations, anchored objects | `.pageItems`, `.allPageItems`, `.groups`, individual page items |
| Text, typography, footnotes, endnotes, threading | `.stories`, `.textFrames`, `.stories[0].texts[0]` |
| Paragraph, character, object and table styles | `.paragraphStyles`, `.characterStyles`, `.objectStyles`, `.tableStyles`, `.cellStyles` |
| Tables and cells | `.stories[0].tables`, then rows, columns and cells |
| Links, graphics, layers, fonts and swatches | `.links`, `.allGraphics`, `.layers`, `.fonts`, `.swatches` |
| XML, tags and structure | `.xmlElements`, `.xmlTags`, `.xmlImportPreferences` |
| Data merge | `.dataMergeProperties` |
| Books, contents, indexes and cross references | `app.books`, document `.tocStyles`, `.indexes`, `.crossReferenceSources` |
| Hyperlinks and interactive elements | `.hyperlinks`, `.buttons`, `.multiStateObjects`, `.bookmarks` |
| Preflight and packaging | `.preflightProcesses`, document `packageForPrint` method |
| PDF, EPUB, HTML, IDML and image export | document `exportFile`, `app.pdfExportPreferences`, `app.epubExportPreferences`, other export preferences |
| UI commands and selection | `app.menuActions`, `app.selection`, `app.select` |
| Preferences, events and plugin extensions | `app`, document preferences, `app.eventListeners`, `app.scriptPreferences` |

Targets beginning with a dot are relative to `app.activeDocument`. Verify each target with reflection; availability and names vary by version and object context. Persistent callbacks and long-running listeners need their own script engine/lifecycle; this server executes one bounded operation at a time and does not stream application events.

## Find/change and validation

Find GREP with `indesign_find`:

```json
{"mode":"grep","find":{"findWhat":"\\bMCP\\b"},"target":"app.activeDocument"}
```

Review matches, then call `indesign_change` with `change: {"changeTo":"Model Context Protocol"}`. The tools restore existing global find/change preferences and options in a `finally` block.

Check `textFrames` with `fields:["overflows"]`, `links` with `fields:["status","filePath"]`, and fonts with `fields:["name","status"]`. Use `indesign_preview` to see the page. For full preflight, discover the installed preflight API and profiles.

## Saving, undo and failures

Dedicated save/export tools refuse overwriting other existing files unless `overwrite:true`. Closing refuses to discard edits unless `discardChanges:true`. Generic calls and raw scripts intentionally retain InDesign's full authority and can bypass these conveniences. They are not a sandbox.

Most mutations are grouped as one undo step. This is **not a transaction**: errors can leave edits, open documents or filesystem changes behind. Saving, closing, menu actions, export and some application-level operations cannot be undone. For these use `undo:false` where appropriate. Dialogs are suppressed while scripts run and the previous interaction level is restored afterward; menu commands may still open UI.

Operations are serialized within one server process; a shared filesystem lock serializes local server processes, which wait briefly for each other. If a bridge process times out or a result cannot be read, the lock and temporary script are retained because InDesign may still be executing. Call `indesign_recover`: it clears the lock only when InDesign answers a harmless script. Then inspect the document before repeating anything. Never blindly retry a failed mutation.

## References

- [Adobe InDesign DOM reference](https://developer.adobe.com/indesign/dom/api/)
- [Adobe scripting overview](https://helpx.adobe.com/indesign/desktop/automation-and-scripting/document-automation/automate-workflows-with-scripts.html)
- [Model Context Protocol TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
