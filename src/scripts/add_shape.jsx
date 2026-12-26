var d = __target(args.document), page = __page(d, args.page), item, o = page.bounds, i;
if (args.shape === 'line' || args.shape === 'path') {
  item = args.shape === 'line' ? page.graphicLines.add() : page.polygons.add();
  var points = [];
  for (i = 0; i < args.points.length; i++) points.push([o[1] + args.points[i][0], o[0] + args.points[i][1]]);
  item.paths[0].entirePath = points;
  item.paths[0].pathType = args.closed ? PathType.CLOSED_PATH : PathType.OPEN_PATH;
} else {
  item = args.shape === 'ellipse' ? page.ovals.add() : page.rectangles.add();
  item.geometricBounds = __bounds(page, args.box);
}
// New frames can start with a black border from the document defaults; a fill alone should draw only the fill.
if (args.appearance.fill && !args.appearance.stroke && !args.appearance.strokeWeight && !args.appearance.objectStyle) item.strokeColor = d.swatches.itemByName('None');
__appearance(d, item, args.appearance);
return __summary(item, page);
