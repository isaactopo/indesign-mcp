var d = __target(args.document), folder = new Folder(args.folder);
if (!d.saved || d.modified) throw new Error('Save the document before packaging it');
if (folder.exists && folder.getFiles().length && !args.overwrite) throw new Error('Folder is not empty; use overwrite:true explicitly');
if (!folder.exists && !folder.create()) throw new Error('Cannot create folder: ' + folder.error);
var ok = d.packageForPrint(folder, args.fonts, args.links, args.profiles, true, args.hiddenLayers, args.ignorePreflightErrors, args.report, args.idml, args.pdf, args.pdfPreset, false, '');
var files = folder.getFiles(), names = [];
for (var i = 0; i < files.length; i++) names.push(files[i].displayName);
return {packaged: ok, folder: folder.fsName, contents: names};
