var d = __target(args.document), jpeg = args.format === 'jpeg', p = jpeg ? app.jpegExportPreferences : app.pngExportPreferences, old = p.properties, i;
try {
  if (jpeg) { p.jpegExportRange = ExportRangeOrAllPages.EXPORT_RANGE; p.jpegQuality = JPEGOptionsQuality.HIGH; p.jpegColorSpace = JpegColorSpaceEnum.RGB; }
  else p.pngExportRange = PNGExportRangeEnum.EXPORT_RANGE;
  p.exportResolution = args.resolution;
  p.exportingSpread = args.spread;
  for (i = 0; i < args.pages.length; i++) {
    if (args.pages[i] >= d.pages.length) throw new Error('Page index out of range');
    p.pageString = '+' + (args.pages[i] + 1);
    d.exportFile(jpeg ? ExportFormat.JPG : ExportFormat.PNG_FORMAT, new File(args.outputs[i]), false);
  }
} finally { p.properties = old; }
return true;
