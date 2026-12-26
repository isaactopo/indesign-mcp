var d = __target(args.document), page = __page(d, args.page), first, frame, added = 0, count = 1;
function make(p) {
  var f = p.textFrames.add(), box = args.box;
  if (!box) {
    var m = p.marginPreferences, b = p.bounds, left = m.left, right = m.right;
    // On left-hand pages the "left" margin is the inside one.
    if (p.side === PageSideOptions.LEFT_HAND) { left = m.right; right = m.left; }
    box = {x: left, y: m.top, width: b[3] - b[1] - left - right, height: b[2] - b[0] - m.top - m.bottom};
  }
  f.geometricBounds = __bounds(p, box);
  __frameOptions(f, args.frame);
  return f;
}
first = frame = make(page);
if (args.path) first.insertionPoints[0].place(__inputFile(args.path)); else first.contents = args.text;
__format(d, first.parentStory.texts[0], args.format);
while (first.parentStory.overflows && count < args.maxPages) {
  // An empty frame means the text cannot fit at all; adding pages would never end.
  if (!frame.characters.length) break;
  var index = page.documentOffset + 1;
  if (index < d.pages.length) page = d.pages[index];
  else { page = d.pages.add(LocationOptions.AFTER, page); added++; }
  var next = make(page);
  frame.nextTextFrame = next;
  frame = next;
  count++;
}
return {story: first.parentStory.id, firstFrame: first.id, frames: count, pagesAdded: added, overflows: first.parentStory.overflows};
