var d = __target(args.document), report = {}, i, k;
var find = app.findTextPreferences.properties, change = app.changeTextPreferences.properties, options = app.findChangeTextOptions.properties;
try {
  app.findTextPreferences = NothingEnum.NOTHING;
  app.changeTextPreferences = NothingEnum.NOTHING;
  app.findChangeTextOptions.properties = {caseSensitive: true, wholeWord: false, includeMasterPages: true, includeFootnotes: true, includeHiddenLayers: true, includeLockedLayersForFind: true, includeLockedStoriesForFind: true};
  for (k in args.values) if (args.values.hasOwnProperty(k)) {
    // In Find/Change a caret starts a metacharacter, so a literal one is doubled; line breaks become paragraph marks.
    app.findTextPreferences.findWhat = (args.open + k + args.close).replace(/\^/g, '^^');
    app.changeTextPreferences.changeTo = String(args.values[k]).replace(/\^/g, '^^').replace(/\r\n|\r|\n/g, '^p');
    report[k] = d.changeText().length;
  }
} finally {
  app.findTextPreferences = NothingEnum.NOTHING;
  app.changeTextPreferences = NothingEnum.NOTHING;
  app.findTextPreferences.properties = find;
  app.changeTextPreferences.properties = change;
  app.findChangeTextOptions.properties = options;
}
var images = {}, items = d.allPageItems;
for (k in args.images) if (args.images.hasOwnProperty(k)) {
  var file = __inputFile(args.images[k]);
  images[k] = 0;
  for (i = 0; i < items.length; i++) if (items[i].isValid && (items[i].name === k || items[i].label === k)) { items[i].place(file, false); items[i].fit(__fit(args.fit)); items[i].fit(FitOptions.CENTER_CONTENT); images[k]++; }
}
var overset = 0;
for (i = 0; i < d.stories.length; i++) if (d.stories[i].overflows) overset++;
return {replacements: report, images: images, oversetStories: overset};
