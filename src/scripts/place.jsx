var d = __target(args.document), file = __inputFile(args.path), item, page, pdf = app.pdfPlacePreferences, previous = pdf.pageNumber, placed;
if (args.item !== null) { item = __item(d, args.item); page = item.parentPage; }
else { page = __page(d, args.page); item = page.rectangles.add(); item.geometricBounds = __bounds(page, args.box); item.strokeWeight = 0; }
try {
  pdf.pageNumber = args.pdfPage;
  placed = item.place(file, false);
} catch (e) { if (args.item === null) item.remove(); throw e; }
finally { pdf.pageNumber = previous; }
__appearance(d, item, args.appearance);
if (args.fit !== 'none') {
  item.fit(__fit(args.fit));
  if (args.fit === 'fit' || args.fit === 'fill') item.fit(FitOptions.CENTER_CONTENT);
}
var out = __summary(item, page), graphic = placed && placed[0];
try { out.effectivePpi = graphic.effectivePpi; } catch (_) {}
try { out.link = graphic.itemLink.name; } catch (_) {}
return out;
