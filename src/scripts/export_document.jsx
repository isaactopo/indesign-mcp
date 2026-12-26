var d = __target(args.document), f = __outputFile(args.path, args.overwrite), format = ExportFormat[args.format], i, k;
if (typeof format === 'undefined') throw new Error('Unknown ExportFormat member');
var preset;
if (args.preset) { preset = app.pdfExportPresets.itemByName(args.preset); if (!preset.isValid) throw new Error('PDF preset does not exist'); }
var preferences = {PDF_TYPE: 'pdfExportPreferences', INTERACTIVE_PDF: 'interactivePDFExportPreferences', JPG: 'jpegExportPreferences', PNG_FORMAT: 'pngExportPreferences', EPUB: 'epubExportPreferences', FIXED_LAYOUT_EPUB: 'epubFixedLayoutExportPreferences', HTML: 'htmlExportPreferences'}[args.format];
var target = null, old = {}, changes = {}, settings = __decode(args.settings);
if (preferences) target = args.format === 'EPUB' || args.format === 'FIXED_LAYOUT_EPUB' || args.format === 'HTML' ? d[preferences] : app[preferences];
if (args.pages !== null || args.resolution !== null || args.spreads !== null) {
  if (args.format === 'JPG') {
    if (args.pages !== null) { changes.jpegExportRange = args.pages === 'all' ? ExportRangeOrAllPages.EXPORT_ALL : ExportRangeOrAllPages.EXPORT_RANGE; if (args.pages !== 'all') changes.pageString = args.pages; }
  } else if (args.format === 'PNG_FORMAT') {
    if (args.pages !== null) { changes.pngExportRange = args.pages === 'all' ? PNGExportRangeEnum.EXPORT_ALL : PNGExportRangeEnum.EXPORT_RANGE; if (args.pages !== 'all') changes.pageString = args.pages; }
  } else if (args.format === 'PDF_TYPE' || args.format === 'INTERACTIVE_PDF') {
    if (args.pages !== null) changes.pageRange = args.pages === 'all' ? PageRange.ALL_PAGES : args.pages;
    if (args.resolution !== null) throw new Error('resolution applies to JPG and PNG; use a PDF preset or settings');
  } else throw new Error('pages, resolution and spreads apply to PDF, JPG and PNG');
  if (args.resolution !== null) changes.exportResolution = args.resolution;
  if (args.spreads !== null) changes[args.format === 'PDF_TYPE' ? 'exportReaderSpreads' : args.format === 'INTERACTIVE_PDF' ? 'exportAsSinglePages' : 'exportingSpread'] = args.format === 'INTERACTIVE_PDF' ? !args.spreads : args.spreads;
}
for (k in settings) if (settings.hasOwnProperty(k)) { if (!target) throw new Error('settings are not available for ' + args.format); changes[k] = settings[k]; }
function pageFiles(filter) {
  // Multi-page image exports write pages.jpg, pages2.jpg and so on.
  var stem = f.name.replace(/\.[^.]*$/, ''), extension = f.name.slice(stem.length);
  return f.parent.getFiles(function (x) { return x instanceof File && x.name.indexOf(stem) === 0 && x.name.slice(x.name.length - extension.length) === extension && /^\d+$/.test(x.name.slice(stem.length, x.name.length - extension.length)) && filter(x); });
}
var image = args.format === 'JPG' || args.format === 'PNG_FORMAT';
if (image && !args.overwrite && !/^\+?\d+$/.test(args.pages || '')) {
  var taken = pageFiles(function () { return true; });
  if (taken.length) throw new Error('Exporting several pages could replace ' + taken[0].fsName + '; use overwrite:true explicitly or another name');
}
// Two seconds of margin: some volumes store coarse modification times.
var started = new Date(new Date().getTime() - 2000);
try {
  for (k in changes) if (changes.hasOwnProperty(k)) { old[k] = target[k]; target[k] = changes[k]; }
  if (preset) d.exportFile(format, f, false, preset); else d.exportFile(format, f, false);
} finally {
  // Only what this export changed is put back, so the user's own export settings survive.
  for (k in old) if (old.hasOwnProperty(k)) try { target[k] = old[k]; } catch (_) {}
}
var files = [];
if (f.exists) files.push(f.fsName);
if (image || !files.length) {
  var found = pageFiles(function (x) { return x.modified >= started; });
  for (i = 0; i < found.length; i++) files.push(found[i].fsName);
}
return {path: f.fsName, exists: files.length > 0, files: files};
