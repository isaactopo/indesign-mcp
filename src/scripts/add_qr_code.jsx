var d = __target(args.document), page = __page(d, args.page), item = page.rectangles.add();
item.geometricBounds = __bounds(page, {x: args.x, y: args.y, width: args.size, height: args.size});
item.strokeWeight = 0;
if (args.kind === 'url') item.createHyperlinkQRCode(args.content, __swatch(d, args.color)); else item.createPlainTextQRCode(args.content, __swatch(d, args.color));
item.fit(FitOptions.PROPORTIONALLY);
__appearance(d, item, args.appearance);
return __summary(item, page);
