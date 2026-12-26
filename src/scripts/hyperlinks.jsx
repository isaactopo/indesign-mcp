var d = __target(args.document), out = [], i, sources = [], object;
if (args.action === 'list') {
  for (i = args.offset; i < d.hyperlinks.length && out.length < args.limit; i++) {
    var h = d.hyperlinks[i], row = {id: h.id, name: h.name};
    try { row.url = h.destination.destinationURL; } catch (_) {}
    try { row.text = h.source.sourceText.contents; } catch (_) {}
    out.push(row);
  }
  return {total: d.hyperlinks.length, hyperlinks: out};
}
if (args.action === 'delete') {
  for (i = 0; i < args.ids.length; i++) { object = d.hyperlinks.itemByID(args.ids[i]); if (!object.isValid) throw new Error('Hyperlink not found: ' + args.ids[i]); object.remove(); }
  return {deleted: args.ids.length};
}
if (args.item !== null) sources.push(d.hyperlinkPageItemSources.add(__item(d, args.item)));
else {
  var saved = app.findTextPreferences.properties, matches;
  try { app.findTextPreferences = NothingEnum.NOTHING; app.findTextPreferences.findWhat = args.text; matches = d.findText(); }
  finally { app.findTextPreferences = NothingEnum.NOTHING; app.findTextPreferences.properties = saved; }
  if (!matches.length) throw new Error('Text not found: ' + args.text);
  for (i = 0; i < matches.length && (args.all || !i); i++) sources.push(d.hyperlinkTextSources.add(matches[i]));
}
for (i = 0; i < sources.length; i++) {
  if (args.characterStyle && args.item === null) sources[i].sourceText.appliedCharacterStyle = __characterStyle(d, args.characterStyle);
  object = d.hyperlinks.add(sources[i], d.hyperlinkURLDestinations.add(args.url), {visible: false});
  out.push({id: object.id, name: object.name, url: args.url});
}
return {hyperlinks: out};
