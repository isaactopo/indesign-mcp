var d = __target(args.document), out = [], i;
if (args.action === 'replace') {
  // Styles come first, so that text without overrides follows its style.
  var to = __font(args.toFamily, args.toStyle), changed = 0, lists = [d.allParagraphStyles, d.allCharacterStyles], s, style, applied;
  for (s = 0; s < 2; s++) for (i = 0; i < lists[s].length; i++) {
    style = lists[s][i];
    try {
      applied = style.appliedFont;
      if ((applied.fontFamily || String(applied)) === args.fromFamily && (!args.fromStyle || style.fontStyle === args.fromStyle)) { style.appliedFont = to; changed++; }
    } catch (_) {}
  }
  var f = app.findTextPreferences.properties, c = app.changeTextPreferences.properties, ranges;
  try {
    app.findTextPreferences = NothingEnum.NOTHING;
    app.changeTextPreferences = NothingEnum.NOTHING;
    app.findTextPreferences.appliedFont = args.fromFamily;
    if (args.fromStyle) app.findTextPreferences.fontStyle = args.fromStyle;
    app.changeTextPreferences.appliedFont = to;
    ranges = d.changeText().length;
  } finally {
    app.findTextPreferences = NothingEnum.NOTHING;
    app.changeTextPreferences = NothingEnum.NOTHING;
    app.findTextPreferences.properties = f;
    app.changeTextPreferences.properties = c;
  }
  return {stylesChanged: changed, textRangesChanged: ranges};
}
if (args.action === 'available') {
  var names = app.fonts.everyItem().name, needle = args.filter.toLowerCase(), total = 0;
  for (i = 0; i < names.length; i++) if (!needle || names[i].toLowerCase().indexOf(needle) >= 0) { if (total++ < args.limit) out.push(names[i].replace('\t', ' | ')); }
  return {total: total, fonts: out};
}
for (i = 0; i < d.fonts.length; i++) { var font = d.fonts[i]; out.push({family: font.fontFamily, style: font.fontStyleName, status: __fontStatus(font), postscript: font.postscriptName}); }
return {total: out.length, fonts: out};
