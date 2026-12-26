var d = __target(args.document), kinds = {
  paragraph: [d.paragraphStyles, d.allParagraphStyles], character: [d.characterStyles, d.allCharacterStyles], object: [d.objectStyles, d.allObjectStyles],
  table: [d.tableStyles, d.allTableStyles], cell: [d.cellStyles, d.allCellStyles]
};
var out = [], i, j, k;
for (i = 0; i < args.styles.length; i++) {
  var s = args.styles[i], style = null, all = kinds[s.kind][1], created = false;
  for (j = 0; j < all.length; j++) if (all[j].name === s.name) { style = all[j]; break; }
  if (!style) { style = kinds[s.kind][0].add({name: s.name}); created = true; }
  if (s.basedOn) style.basedOn = __named(all, s.basedOn, 'Style');
  if (s.kind === 'paragraph' || s.kind === 'character') __format(d, style, s.format);
  if (s.nextStyle) style.nextStyle = __paragraphStyle(d, s.nextStyle);
  var properties = __decode(s.properties);
  for (k in properties) if (properties.hasOwnProperty(k)) style[k] = properties[k];
  out.push({kind: s.kind, name: style.name, id: style.id, created: created});
}
return out;
