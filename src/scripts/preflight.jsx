var d = __target(args.document), issues = [], i, j, item, page;
function issue(type, severity, message, detail) { detail.type = type; detail.severity = severity; detail.message = message; issues.push(detail); }
for (i = 0; i < d.stories.length; i++) {
  var story = d.stories[i];
  if (!story.overflows) continue;
  var containers = story.textContainers, last = containers[containers.length - 1];
  issue('overset_text', 'error', 'Text does not fit its frame', {story: story.id, item: last ? last.id : null, page: last ? __pageOf(last) : null});
}
var tables = d.stories.length ? d.stories.everyItem().tables.everyItem().getElements() : [];
for (i = 0; i < tables.length; i++) {
  var flags = tables[i].cells.everyItem().overflows, count = 0;
  for (j = 0; j < flags.length; j++) if (flags[j]) count++;
  if (count) issue('overset_cell', 'error', count + ' table cells hide text', {table: tables[i].id, page: __pageOf(tables[i].parent)});
}
for (i = 0; i < d.links.length; i++) {
  var link = d.links[i], status = __linkStatus(link), where = null;
  try { where = __pageOf(link.parent.parent); } catch (_) {}
  if (status === 'missing' || status === 'inaccessible') issue('missing_link', 'error', 'Linked file is ' + status, {link: link.id, name: link.name, page: where});
  else if (status === 'out_of_date') issue('modified_link', 'warning', 'Linked file changed since it was placed', {link: link.id, name: link.name, page: where});
}
for (i = 0; i < d.fonts.length; i++) {
  var fontStatus = __fontStatus(d.fonts[i]);
  if (fontStatus !== 'installed') issue('font', fontStatus === 'fauxed' ? 'warning' : 'error', 'Font is ' + fontStatus, {font: d.fonts[i].name.replace('\t', ' ')});
}
for (i = 0; i < d.allGraphics.length; i++) {
  var graphic = d.allGraphics[i];
  try {
    var ppi = Math.min(graphic.effectivePpi[0], graphic.effectivePpi[1]);
    if (ppi < args.minimumPpi) issue('low_resolution', 'warning', 'Effective resolution is ' + Math.round(ppi) + ' ppi', {item: graphic.parent.id, page: __pageOf(graphic), effectivePpi: Math.round(ppi)});
  } catch (_) {}
  if (args.colorSpace !== 'any') try { if (String(graphic.space).toUpperCase().indexOf(args.colorSpace) < 0) issue('color_space', 'warning', 'Image uses ' + graphic.space, {item: graphic.parent.id, page: __pageOf(graphic)}); } catch (_) {}
}
for (i = 0; i < d.pages.length; i++) {
  page = d.pages[i];
  if (!page.pageItems.length && !page.masterPageItems.length) issue('empty_page', 'info', 'Page has no content', {page: page.name});
}
var out = {errors: 0, warnings: 0, info: 0, issues: issues.slice(0, args.limit), totalIssues: issues.length};
for (i = 0; i < issues.length; i++) out[{error: 'errors', warning: 'warnings', info: 'info'}[issues[i].severity]]++;
if (args.profile) {
  // itemByName does not find the built-in "[Basic]" profile.
  var profile = __named(app.preflightProfiles, args.profile, 'Preflight profile');
  var process = app.preflightProcesses.add(d, profile);
  // waitForProcess returns true when the time ran out; the results do not exist yet then.
  try { out.profileFinished = !process.waitForProcess(args.waitSeconds); if (out.profileFinished) out.profile = process.aggregatedResults; } finally { process.remove(); }
}
return out;
