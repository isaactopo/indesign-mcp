var d = __target(args.document), out = [], pages = [], i, page, parent = null;
if (args.parent) { parent = d.masterSpreads.itemByName(args.parent); if (!parent.isValid) throw new Error('Parent page not found: ' + args.parent); }
// Resolve every page first: indices shift as soon as one page moves or disappears.
for (i = 0; i < args.pages.length; i++) pages.push(__page(d, args.pages[i]));
var reference = args.after === null ? null : __page(d, args.after);
if (args.action === 'add') for (i = 0; i < args.count; i++) {
  page = reference ? d.pages.add(LocationOptions.AFTER, reference) : d.pages.add(LocationOptions.AT_END);
  if (parent) page.appliedMaster = parent;
  reference = reference ? page : null;
  pages.push(page);
} else if (args.action === 'duplicate') for (i = 0; i < pages.length; i++) {
  page = pages[i].duplicate(LocationOptions.AFTER, reference || pages[i]);
  reference = reference ? page : null;
  pages[i] = page;
} else if (args.action === 'move') {
  if (!reference) throw new Error('move needs "after"');
  for (i = 0; i < pages.length; i++) { pages[i].move(LocationOptions.AFTER, reference); reference = pages[i]; }
} else if (args.action === 'delete') {
  if (pages.length >= d.pages.length) throw new Error('A document needs at least one page');
  for (i = 0; i < pages.length; i++) pages[i].remove();
  return {pageCount: d.pages.length};
} else if (args.action === 'apply_parent') for (i = 0; i < pages.length; i++) pages[i].appliedMaster = parent || NothingEnum.NOTHING;
else if (args.action === 'resize') for (i = 0; i < pages.length; i++) pages[i].resize(CoordinateSpaces.INNER_COORDINATES, AnchorPoint.TOP_LEFT_ANCHOR, ResizeMethods.REPLACING_CURRENT_DIMENSIONS_WITH, [args.widthPoints, args.heightPoints]);
else if (args.action === 'margins') for (i = 0; i < pages.length; i++) {
  var m = pages[i].marginPreferences;
  for (var k in args.margins) if (args.margins.hasOwnProperty(k)) m[k] = args.margins[k];
}
for (i = 0; i < pages.length; i++) out.push({index: pages[i].documentOffset, name: pages[i].name, id: pages[i].id});
return {pageCount: d.pages.length, pages: out};
