var d = __target(args.document), items = __items(d, args.items), out = [], i;
var edges = {left: 'LEFT_EDGES', right: 'RIGHT_EDGES', top: 'TOP_EDGES', bottom: 'BOTTOM_EDGES', center_horizontal: 'HORIZONTAL_CENTERS', center_vertical: 'VERTICAL_CENTERS', space_horizontal: 'HORIZONTAL_SPACE', space_vertical: 'VERTICAL_SPACE'};
var bounds = AlignDistributeBounds[{items: 'ITEM_BOUNDS', page: 'PAGE_BOUNDS', margins: 'MARGIN_BOUNDS', spread: 'SPREAD_BOUNDS'}[args.relativeTo]];
if (args.action === 'align') d.align(items, AlignOptions[edges[args.edge]], bounds);
else if (args.action === 'distribute') {
  if (typeof args.spacing === 'number') d.distribute(items, DistributeOptions[edges[args.edge]], bounds, true, args.spacing);
  else d.distribute(items, DistributeOptions[edges[args.edge]], bounds);
} else if (args.action === 'group') {
  if (items.length < 2) throw new Error('Grouping needs at least two items');
  items = [items[0].parent.groups.add(items)];
} else if (args.action === 'delete') {
  for (i = 0; i < items.length; i++) { out.push({id: items[i].id, deleted: true}); items[i].remove(); }
  return out;
} else for (i = 0; i < items.length; i++) {
  var item = items[i];
  if (args.action === 'ungroup') { var children = item.pageItems.everyItem().getElements(); item.ungroup(); for (var j = 0; j < children.length; j++) out.push(__summary(children[j], children[j].parentPage)); }
  else if (args.action === 'duplicate') out.push(__summary(item = item.duplicate(undefined, [args.offsetX, args.offsetY]), item.parentPage));
  else if (args.action === 'front') item.bringToFront();
  else if (args.action === 'back') item.sendToBack();
  else if (args.action === 'forward') item.bringForward();
  else if (args.action === 'backward') item.sendBackward();
}
if (!out.length) for (i = 0; i < items.length; i++) out.push(__summary(items[i], items[i].parentPage));
return out;
