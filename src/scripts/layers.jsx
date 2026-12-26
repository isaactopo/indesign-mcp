var d = __target(args.document), layer, out = [], i;
if (args.action !== 'list') {
  layer = d.layers.itemByName(args.name);
  if (args.action === 'delete') { __layer(d, args.name).remove(); }
  else {
    if (!layer.isValid) layer = d.layers.add({name: args.name});
    layer.locked = false;
    if (args.newName) layer.name = args.newName;
    if (typeof args.visible === 'boolean') layer.visible = args.visible;
    if (typeof args.printable === 'boolean') layer.printable = args.printable;
    if (args.position === 'top') layer.move(LocationOptions.AT_BEGINNING);
    if (args.position === 'bottom') layer.move(LocationOptions.AT_END);
    if (typeof args.locked === 'boolean') layer.locked = args.locked;
  }
}
for (i = 0; i < d.layers.length; i++) { layer = d.layers[i]; out.push({name: layer.name, id: layer.id, visible: layer.visible, locked: layer.locked, printable: layer.printable, items: layer.pageItems.length}); }
return out;
