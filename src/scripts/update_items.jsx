var d = __target(args.document), out = [], i;
for (i = 0; i < args.items.length; i++) {
  var change = args.items[i], item = __item(d, change.item), page = item.parentPage, g = change.geometry;
  if (item.locked) { if (change.appearance.locked !== false) throw new Error('Item ' + item.id + ' is locked; pass locked:false to change it'); item.locked = false; }
  if (typeof change.page === 'number' || typeof change.page === 'string') {
    var box = __box(item, page);
    page = __page(d, change.page);
    item.move(page);
    item.geometricBounds = __bounds(page, box);
  }
  // Size and position are set before rotation: bounds of a rotated object describe its outer box.
  if (g) {
    var now = __box(item, page);
    var next = {x: typeof g.x === 'number' ? g.x : now.x, y: typeof g.y === 'number' ? g.y : now.y, width: typeof g.width === 'number' ? g.width : now.width, height: typeof g.height === 'number' ? g.height : now.height};
    if (typeof g.width === 'number' || typeof g.height === 'number') item.geometricBounds = __bounds(page, next);
    else item.move(undefined, [next.x - now.x, next.y - now.y]);
  }
  if (change.fit) item.fit(__fit(change.fit));
  __appearance(d, item, change.appearance);
  out.push(__summary(item, item.parentPage));
}
return out;
