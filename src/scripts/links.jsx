var d = __target(args.document), links = d.links.length ? d.links.everyItem().getElements() : [], out = [], i, link, status, matched = 0;
for (i = 0; i < links.length; i++) {
  link = links[i];
  status = __linkStatus(link);
  if (args.ids.length) { for (var j = 0; j < args.ids.length && args.ids[j] !== link.id; j++); if (j === args.ids.length) continue; }
  if (args.status !== 'any' && args.status !== status) continue;
  matched++;
  var row = {id: link.id, name: link.name, status: status, path: String(link.filePath), type: link.linkType}, page = null;
  try { page = __pageOf(link.parent.parent); } catch (_) {}
  row.page = page;
  try { row.effectivePpi = link.parent.effectivePpi; } catch (_) {}
  if (args.action === 'list') { if (matched <= args.offset || out.length >= args.limit) continue; }
  else try {
    if (args.action === 'update') { if (status !== 'out_of_date') continue; link.update(); }
    else if (args.action === 'embed') { if (status === 'embedded') continue; link.unlink(); row.status = 'embedded'; }
    else {
      var file = args.path ? new File(args.path) : new File(args.folder + '/' + link.name);
      if (!file.exists) { row.error = 'File does not exist: ' + file.fsName; out.push(row); continue; }
      link.relink(file);
      try { link = link.update(); } catch (_) {}
      row.path = file.fsName;
    }
    if (args.action !== 'embed') row.status = 'done';
  } catch (e) { row.error = String(e.message || e); }
  out.push(row);
}
return {total: matched, links: out, nextOffset: args.action === 'list' && args.offset + out.length < matched ? args.offset + out.length : null};
