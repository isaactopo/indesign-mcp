var d = __target(args.document), out = [], i;
for (i = 0; i < args.colors.length; i++) {
  var c = args.colors[i], value = __colorValue(c.value), color = d.colors.itemByName(c.name), created = !color.isValid;
  if (!value) throw new Error('Use #RRGGBB or cmyk(c,m,y,k): ' + c.value);
  if (created) color = d.colors.add({name: c.name});
  color.model = c.spot ? ColorModel.SPOT : ColorModel.PROCESS;
  color.space = value.space;
  color.colorValue = value.values;
  out.push({name: color.name, id: color.id, created: created, value: color.colorValue});
}
return out;
