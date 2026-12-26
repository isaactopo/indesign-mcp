// Helpers for the layout tools. Plain numbers use the unit the bridge set in scriptPreferences.measurementUnit.
// Coordinates are measured from the top left corner of the page. They are derived from page.bounds, so the document's
// ruler origin, zero point and facing-page setting never need changing.
function __page(d, page) {
  var p = typeof page === 'number' ? d.pages[page] : d.pages.itemByName(String(page));
  if (typeof page === 'number' && page >= d.pages.length || !p.isValid) throw new Error('Page not found: ' + page + '. The document has ' + d.pages.length + ' pages; numbers are zero-based indices, text is a page name.');
  return p;
}
function __item(d, spec) {
  if (typeof spec !== 'number') return __target(spec);
  var item = d.pageItems.itemByID(spec);
  if (!item.isValid) throw new Error('Page item not found: ' + spec);
  return item.getElements()[0];
}
function __items(d, specs) {
  var out = [];
  for (var i = 0; i < specs.length; i++) out.push(__item(d, specs[i]));
  return out;
}
function __round(n) { return Math.round(n * 1000) / 1000; }
function __origin(page) { return page ? page.bounds : [0, 0]; }
function __box(item, page) {
  var b = item.geometricBounds, o = __origin(page);
  return {x: __round(b[1] - o[1]), y: __round(b[0] - o[0]), width: __round(b[3] - b[1]), height: __round(b[2] - b[0])};
}
function __bounds(page, box) {
  var o = __origin(page);
  return [o[0] + box.y, o[1] + box.x, o[0] + box.y + box.height, o[1] + box.x + box.width];
}
function __named(all, name, kind) {
  for (var i = 0; i < all.length; i++) if (all[i].name === name) return all[i];
  throw new Error(kind + ' not found: ' + name);
}
function __paragraphStyle(d, name) { return __named(d.allParagraphStyles, name, 'Paragraph style'); }
function __characterStyle(d, name) { return __named(d.allCharacterStyles, name, 'Character style'); }
function __objectStyle(d, name) { return __named(d.allObjectStyles, name, 'Object style'); }
function __layer(d, name) {
  var layer = d.layers.itemByName(name);
  if (!layer.isValid) throw new Error('Layer not found: ' + name);
  return layer;
}
function __colorValue(text) {
  var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text), i, values = [];
  if (m) {
    for (i = 1; i < 4; i++) values.push(parseInt(m[i], 16));
    return {space: ColorSpace.RGB, values: values, name: 'R=' + values[0] + ' G=' + values[1] + ' B=' + values[2]};
  }
  m = /^cmyk\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*\)$/i.exec(text);
  if (m) {
    for (i = 1; i < 5; i++) values.push(Number(m[i]));
    return {space: ColorSpace.CMYK, values: values, name: 'C=' + values[0] + ' M=' + values[1] + ' Y=' + values[2] + ' K=' + values[3]};
  }
  return null;
}
// Accepts a swatch name, #RRGGBB or cmyk(c,m,y,k). A colour value becomes a named swatch, reused on the next call.
function __swatch(d, text) {
  var color = __colorValue(text), swatch = d.swatches.itemByName(color ? color.name : text);
  if (swatch.isValid) return swatch;
  if (!color) throw new Error('Swatch not found: ' + text);
  return d.colors.add({name: color.name, model: ColorModel.PROCESS, space: color.space, colorValue: color.values});
}
function __justification(name) {
  return {left: Justification.LEFT_ALIGN, center: Justification.CENTER_ALIGN, right: Justification.RIGHT_ALIGN, justify: Justification.LEFT_JUSTIFIED, justify_all: Justification.FULLY_JUSTIFIED}[name];
}
function __font(family, style) {
  var font = app.fonts.itemByName(style ? family + '\t' + style : family);
  if (!font.isValid && !style) return family;
  if (!font.isValid) throw new Error('Font not available: ' + family + ' ' + style);
  return font;
}
// Works for text ranges and for paragraph or character styles, which share these property names.
function __format(d, text, f) {
  if (f.paragraphStyle) text.appliedParagraphStyle = __paragraphStyle(d, f.paragraphStyle);
  if (f.characterStyle) text.appliedCharacterStyle = __characterStyle(d, f.characterStyle);
  if (f.font) text.appliedFont = __font(f.font, f.fontStyle);
  else if (f.fontStyle) text.fontStyle = f.fontStyle;
  if (f.size) text.pointSize = f.size;
  if (f.leading) text.leading = f.leading === 'auto' ? Leading.AUTO : f.leading;
  if (typeof f.tracking === 'number') text.tracking = f.tracking;
  if (f.color) text.fillColor = __swatch(d, f.color);
  if (f.align) text.justification = __justification(f.align);
  if (typeof f.spaceBefore === 'number') text.spaceBefore = f.spaceBefore;
  if (typeof f.spaceAfter === 'number') text.spaceAfter = f.spaceAfter;
  if (typeof f.hyphenation === 'boolean') text.hyphenation = f.hyphenation;
}
function __appearance(d, item, a) {
  if (a.objectStyle) item.applyObjectStyle(__objectStyle(d, a.objectStyle));
  if (a.layer) item.itemLayer = __layer(d, a.layer);
  if (a.name) item.name = a.name;
  if (typeof a.label === 'string') item.label = a.label;
  if (a.fill) item.fillColor = __swatch(d, a.fill);
  if (a.stroke) item.strokeColor = __swatch(d, a.stroke);
  if (a.strokeWeight) item.strokeWeight = a.strokeWeight;
  if (typeof a.opacity === 'number') item.transparencySettings.blendingSettings.opacity = a.opacity;
  if (typeof a.cornerRadius === 'number') {
    var corners = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];
    for (var i = 0; i < 4; i++) {
      item[corners[i] + 'CornerOption'] = a.cornerRadius ? CornerOptions.ROUNDED_CORNER : CornerOptions.NONE;
      if (a.cornerRadius) item[corners[i] + 'CornerRadius'] = a.cornerRadius;
    }
  }
  if (typeof a.visible === 'boolean') item.visible = a.visible;
  if (typeof a.rotation === 'number') item.rotationAngle = a.rotation;
  if (typeof a.locked === 'boolean') item.locked = a.locked;
}
function __frameOptions(frame, a) {
  var p = frame.textFramePreferences;
  if (a.columns) p.textColumnCount = a.columns;
  if (typeof a.gutter === 'number') p.textColumnGutter = a.gutter;
  if (typeof a.inset === 'number') p.insetSpacing = [a.inset, a.inset, a.inset, a.inset];
  if (a.verticalAlign) p.verticalJustification = {top: VerticalJustification.TOP_ALIGN, center: VerticalJustification.CENTER_ALIGN, bottom: VerticalJustification.BOTTOM_ALIGN, justify: VerticalJustification.JUSTIFY_ALIGN}[a.verticalAlign];
  if (a.autoSize) {
    p.autoSizingReferencePoint = AutoSizingReferenceEnum.TOP_LEFT_POINT;
    p.autoSizingType = {off: AutoSizingTypeEnum.OFF, height: AutoSizingTypeEnum.HEIGHT_ONLY, width: AutoSizingTypeEnum.WIDTH_ONLY, both: AutoSizingTypeEnum.HEIGHT_AND_WIDTH}[a.autoSize];
  }
}
function __typeName(item) { return item.constructor && item.constructor.name || item.reflect.name; }
function __summary(item, page) {
  var out = {id: item.id, type: __typeName(item), page: page ? page.name : null}, box = __box(item, page), k;
  for (k in box) if (box.hasOwnProperty(k)) out[k] = box[k];
  if (out.type === 'TextFrame') out.overflows = item.overflows;
  return out;
}
function __fit(name) {
  return {fill: FitOptions.FILL_PROPORTIONALLY, fit: FitOptions.PROPORTIONALLY, stretch: FitOptions.CONTENT_TO_FRAME, center: FitOptions.CENTER_CONTENT, frame: FitOptions.FRAME_TO_CONTENT, content_aware: FitOptions.CONTENT_AWARE_FIT}[name];
}
function __outputFile(path, overwrite) {
  var f = new File(path);
  if (f.exists && !overwrite) throw new Error('Destination exists; use overwrite:true explicitly');
  return f;
}
function __inputFile(path) {
  var f = new File(path);
  if (!f.exists) throw new Error('File does not exist: ' + path);
  return f;
}
function __statusName(status, names) {
  for (var i = 0; i < names.length; i++) if (status === names[i][0]) return names[i][1];
  return String(status);
}
function __linkStatus(link) {
  return __statusName(link.status, [[LinkStatus.NORMAL, 'normal'], [LinkStatus.LINK_MISSING, 'missing'], [LinkStatus.LINK_OUT_OF_DATE, 'out_of_date'], [LinkStatus.LINK_EMBEDDED, 'embedded'], [LinkStatus.LINK_INACCESSIBLE, 'inaccessible']]);
}
function __fontStatus(font) {
  return __statusName(font.status, [[FontStatus.INSTALLED, 'installed'], [FontStatus.NOT_AVAILABLE, 'missing'], [FontStatus.SUBSTITUTED, 'substituted'], [FontStatus.FAUXED, 'fauxed'], [FontStatus.UNKNOWN, 'unknown']]);
}
function __pageOf(object) {
  try { return object.parentPage ? object.parentPage.name : null; } catch (_) { return null; }
}
