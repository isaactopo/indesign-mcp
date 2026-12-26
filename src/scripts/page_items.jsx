var d = __target(args.document), pages = [], out = [], matched = 0, i, j;
if (args.page === null) for (i = 0; i < d.pages.length; i++) pages.push(d.pages[i]);
else pages.push(__page(d, args.page));
for (i = 0; i < pages.length; i++) {
  var page = pages[i], all = args.nested ? page.allPageItems : page.pageItems.length ? page.pageItems.everyItem().getElements() : [];
  for (j = 0; j < all.length; j++) {
    var item = all[j], type = __typeName(item);
    if (args.types.length && !__contains(args.types, type)) continue;
    if (args.layer && item.itemLayer.name !== args.layer) continue;
    if (args.name && item.name.toLowerCase().indexOf(args.name.toLowerCase()) < 0) continue;
    if (matched++ < args.offset || out.length >= args.limit) continue;
    var row = __summary(item, page);
    if (item.name) row.name = item.name;
    if (item.label) row.label = item.label;
    row.layer = item.itemLayer.name;
    if (item.rotationAngle) row.rotation = __round(item.rotationAngle);
    if (item.locked) row.locked = true;
    if (!item.visible) row.hidden = true;
    try { if (item.fillColor.name !== 'None') row.fill = item.fillColor.name; } catch (_) {}
    try { if (item.strokeWeight && item.strokeColor.name !== 'None') row.stroke = item.strokeColor.name; } catch (_) {}
    try { row.objectStyle = item.appliedObjectStyle.name; } catch (_) {}
    if (type === 'TextFrame') {
      var text = String(item.contents);
      row.text = text.length > args.textLength ? text.substr(0, args.textLength) + '…' : text;
      row.characters = text.length;
      row.story = item.parentStory.id;
      if (text.length) row.paragraphStyle = item.paragraphs[0].appliedParagraphStyle.name;
    } else if (type === 'Group') row.children = item.pageItems.length;
    else try {
      if (item.allGraphics.length) {
        var graphic = item.allGraphics[0];
        row.graphic = __typeName(graphic);
        if (graphic.itemLink) { row.link = graphic.itemLink.name; row.linkStatus = __linkStatus(graphic.itemLink); }
        try { row.effectivePpi = graphic.effectivePpi; } catch (_) {}
      }
    } catch (_) {}
    out.push(row);
  }
}
function __contains(list, value) { for (var n = 0; n < list.length; n++) if (list[n] === value) return true; return false; }
return {units: args.units, total: matched, offset: args.offset, items: out, nextOffset: args.offset + out.length < matched ? args.offset + out.length : null};
