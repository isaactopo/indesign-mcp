var d = __target(args.document), page = __page(d, args.page), frame = page.textFrames.add();
frame.geometricBounds = __bounds(page, args.box);
__appearance(d, frame, args.appearance);
__frameOptions(frame, args.frame);
frame.contents = args.text;
__format(d, frame.parentStory.texts[0], args.format);
if (args.fitFrame) frame.fit(FitOptions.FRAME_TO_CONTENT);
return __summary(frame, page);
