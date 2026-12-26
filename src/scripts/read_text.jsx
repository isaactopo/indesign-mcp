var d = __target(args.document), stories = [], out = [], i, j, story, used = 0;
if (args.item !== null) { var object = __item(d, args.item); stories.push(object.parentStory || object); }
else if (args.story !== null) { story = d.stories.itemByID(args.story); if (!story.isValid) throw new Error('Story not found: ' + args.story); stories.push(story); }
else if (d.stories.length) stories = d.stories.everyItem().getElements();
for (i = args.offset; i < stories.length && used < args.maxCharacters; i++) {
  story = stories[i];
  var row = {story: story.id, characters: story.characters.length, overflows: story.overflows, frames: [], paragraphs: []};
  for (j = 0; j < story.textContainers.length; j++) row.frames.push({id: story.textContainers[j].id, page: __pageOf(story.textContainers[j])});
  if (story.paragraphs.length) {
    var all = story.paragraphs.everyItem(), texts = all.contents, styles = all.appliedParagraphStyle;
    for (j = args.paragraph; j < texts.length; j++) {
      if (used >= args.maxCharacters) { row.nextParagraph = j; break; }
      var text = String(texts[j]).replace(/\r$/, '');
      if (used + text.length > args.maxCharacters && row.paragraphs.length) { row.nextParagraph = j; used = args.maxCharacters; break; }
      used += text.length;
      row.paragraphs.push({index: j, style: styles[j].name, text: text});
    }
  }
  out.push(row);
}
return {total: stories.length, stories: out, nextOffset: i < stories.length ? i : null};
