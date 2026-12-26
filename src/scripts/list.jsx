var c = __target(args.target), total = c.length, end = Math.min(total, args.offset + args.limit), count = Math.max(0, end - args.offset);
var range = null, objects = null, out = [], columns = {}, i, j, k, values;
// One range request reads a property of every object at once; asking object by object is far slower on long collections.
if (count > 1 && !(c instanceof Array)) try {
  range = c.itemByRange(args.offset, end - 1);
  objects = range.getElements();
  if (objects.length !== count) objects = range = null;
} catch (_) { objects = range = null; }
if (!objects) { objects = []; for (i = args.offset; i < end; i++) objects.push(c[i]); }
if (range) for (j = 0; j < args.fields.length; j++) try {
  values = range[args.fields[j]];
  if (values instanceof Array && values.length === count) columns[args.fields[j]] = values;
} catch (_) {}
for (i = 0; i < count; i++) {
  var row = {index: args.offset + i, object: __pack(objects[i], 0)};
  for (j = 0; j < args.fields.length; j++) {
    k = args.fields[j];
    try { row[k] = __pack(columns.hasOwnProperty(k) ? columns[k][i] : objects[i][k], 0); } catch (e) { row[k] = {$error: String(e)}; }
  }
  out.push(row);
}
return {total: total, offset: args.offset, items: out, nextOffset: end < total ? end : null};
