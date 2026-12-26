var d = __target(args.document), frame, page, table, columns = 0, cells = [], r, c;
for (r = 0; r < args.rows.length; r++) columns = Math.max(columns, args.rows[r].length);
for (r = 0; r < args.rows.length; r++) for (c = 0; c < columns; c++) cells.push(c < args.rows[r].length ? args.rows[r][c] : '');
if (args.item !== null) { frame = __item(d, args.item); page = frame.parentPage; }
else { page = __page(d, args.page); frame = page.textFrames.add(); frame.geometricBounds = __bounds(page, args.box); }
table = frame.insertionPoints[-1].tables.add({headerRowCount: args.headerRows, bodyRowCount: args.rows.length - args.headerRows, columnCount: columns});
// Assigning all cells at once is much faster than writing them one by one.
table.contents = cells;
if (args.tableStyle) table.appliedTableStyle = __named(d.allTableStyles, args.tableStyle, 'Table style');
if (args.columnWidths) for (c = 0; c < columns && c < args.columnWidths.length; c++) table.columns[c].width = args.columnWidths[c];
else for (c = 0; c < columns; c++) table.columns[c].width = args.box ? args.box.width / columns : table.columns[c].width;
__format(d, table.cells.everyItem().texts[0], args.format);
if (args.headerRows) {
  var header = table.rows.itemByRange(0, args.headerRows - 1).cells.everyItem();
  if (args.headerFill) header.fillColor = __swatch(d, args.headerFill);
  __format(d, header.texts[0], args.headerFormat);
}
var out = __summary(frame, page);
out.table = table.id; out.rows = table.rows.length; out.columns = columns;
return out;
