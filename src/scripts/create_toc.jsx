var d = __target(args.document), page = __page(d, args.page), o = page.bounds, style = null, i;
for (i = 0; i < d.tocStyles.length; i++) if (d.tocStyles[i].name === args.name) style = d.tocStyles[i];
if (!style) style = d.tocStyles.add({name: args.name});
style.title = args.title;
if (args.titleStyle) style.titleStyle = __paragraphStyle(d, args.titleStyle);
if (args.levels.length) {
  while (style.tocStyleEntries.length) style.tocStyleEntries[0].remove();
  for (i = 0; i < args.levels.length; i++) {
    __paragraphStyle(d, args.levels[i].style);
    var entry = style.tocStyleEntries.add(args.levels[i].style);
    entry.level = i + 1;
    if (args.levels[i].entryStyle) entry.formatStyle = __paragraphStyle(d, args.levels[i].entryStyle);
  }
}
style.createBookmarks = args.bookmarks;
var stories = d.createTOC(style, args.replace, undefined, [o[1] + args.box.x, o[0] + args.box.y]);
if (!stories || !stories.length) throw new Error('InDesign created no table of contents; check that the styles are used in the document');
var frame = stories[0].textContainers[0];
if (!args.replace) frame.geometricBounds = __bounds(page, args.box);
return __summary(frame, frame.parentPage);
