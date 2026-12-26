var d = __target(args.document), object = __item(d, args.item), story = object.parentStory || object, range, start;
if (args.text !== null && args.mode === 'replace') { object.contents = args.text; range = object.texts && object.texts.length ? object.texts[0] : object; }
else if (args.text !== null) {
  // Appended text is formatted on its own, so the text already in the story keeps its look.
  start = args.mode === 'append' ? story.characters.length : 0;
  story.insertionPoints[args.mode === 'append' ? -1 : 0].contents = args.text;
  range = story.characters.itemByRange(start, start + args.text.length - 1).getElements()[0];
} else range = object.texts && object.texts.length ? object.texts[0] : object;
if (args.paragraphs) range = story.paragraphs.itemByRange(args.paragraphs.from, args.paragraphs.to);
__format(d, range, args.format);
if (__typeName(object) === 'TextFrame') { __frameOptions(object, args.frame); return __summary(object, object.parentPage); }
return {story: story.id, characters: story.characters.length, overflows: story.overflows};
