var d = __target(args.document), i, out, p = d.documentPreferences;
function names(collection) {
  var list = collection.length ? collection.everyItem().name : [];
  return list.length > args.limit ? list.slice(0, args.limit).concat(['… ' + (list.length - args.limit) + ' more']) : list;
}
function allNames(all) {
  var list = [];
  for (var n = 0; n < all.length && n < args.limit; n++) list.push(all[n].name);
  if (all.length > args.limit) list.push('… ' + (all.length - args.limit) + ' more');
  return list;
}
out = {
  id: d.id, name: d.name, path: d.saved ? d.fullName.fsName : null, modified: d.modified, units: args.units,
  pageSize: {width: __round(p.pageWidth), height: __round(p.pageHeight)}, facingPages: p.facingPages,
  bleed: {top: __round(p.documentBleedTopOffset), bottom: __round(p.documentBleedBottomOffset), inside: __round(p.documentBleedInsideOrLeftOffset), outside: __round(p.documentBleedOutsideOrRightOffset)},
  pageCount: d.pages.length, pages: [], layers: [], parentPages: names(d.masterSpreads), swatches: names(d.swatches),
  paragraphStyles: allNames(d.allParagraphStyles), characterStyles: allNames(d.allCharacterStyles), objectStyles: allNames(d.allObjectStyles),
  stories: d.stories.length, oversetStories: 0, links: {total: d.links.length}, fonts: []
};
for (i = 0; i < d.pages.length && i < args.limit; i++) {
  var page = d.pages[i], b = page.bounds, m = page.appliedMaster;
  out.pages.push({index: i, name: page.name, width: __round(b[3] - b[1]), height: __round(b[2] - b[0]), parent: m && m.isValid ? m.name : null, items: page.pageItems.length});
}
for (i = 0; i < d.layers.length; i++) out.layers.push({name: d.layers[i].name, visible: d.layers[i].visible, locked: d.layers[i].locked});
if (d.stories.length) {
  var overflows = d.stories.everyItem().overflows;
  for (i = 0; i < overflows.length; i++) if (overflows[i]) out.oversetStories++;
}
for (i = 0; i < d.links.length; i++) {
  var status = __linkStatus(d.links[i]);
  out.links[status] = (out.links[status] || 0) + 1;
}
for (i = 0; i < d.fonts.length; i++) out.fonts.push({name: d.fonts[i].name.replace('\t', ' '), status: __fontStatus(d.fonts[i])});
return out;
