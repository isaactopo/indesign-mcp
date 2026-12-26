var d = __target(args.document), merge = d.dataMergeProperties, options = merge.dataMergePreferences, fields = [], i, before, result;
if (args.dataSource) merge.selectDataSource(__inputFile(args.dataSource));
for (i = 0; i < merge.dataMergeFields.length; i++) fields.push(merge.dataMergeFields[i].fieldName);
if (args.action === 'fields') return {fields: fields};
if (args.records) { options.recordSelection = RecordSelection.RANGE; options.recordRange = args.records; } else options.recordSelection = RecordSelection.ALL_RECORDS;
if (args.recordsPerPage) options.recordsPerPage = args.recordsPerPage === 'single' ? RecordsPerPage.SINGLE_RECORD : RecordsPerPage.MULTIPLE_RECORD;
if (args.action === 'pdf') {
  var file = __outputFile(args.path, args.overwrite), preset = app.pdfExportPresets.itemByName(args.preset);
  if (!preset.isValid) throw new Error('PDF preset does not exist: ' + args.preset);
  merge.exportFile(file, preset);
  return {path: file.fsName, exists: file.exists, fields: fields};
}
before = {};
for (i = 0; i < app.documents.length; i++) before[app.documents[i].id] = true;
merge.mergeRecords();
for (i = 0; i < app.documents.length; i++) if (!before[app.documents[i].id]) result = app.documents[i];
if (!result) throw new Error('Data merge produced no document');
return {document: result, pages: result.pages.length, fields: fields};
