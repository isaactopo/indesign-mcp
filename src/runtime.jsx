// Values of the steps already run by indesign_batch; expressions in later steps can read them.
var results = [];
function __quote(s) {
  s = String(s);
  if (!/["\\\x00-\x1f\u2028\u2029]/.test(s)) return '"' + s + '"';
  return '"' + s.replace(/["\\\x00-\x1f\u2028\u2029]/g, function (c) {
    var escapes = {'"':'\\"', '\\':'\\\\', '\n':'\\n', '\r':'\\r', '\t':'\\t'};
    return escapes[c] || '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4);
  }) + '"';
}
function __json(v) {
  if (v === null || typeof v === 'undefined') return 'null';
  if (typeof v === 'string') return __quote(v);
  if (typeof v === 'number') return isFinite(v) ? String(v) : 'null';
  if (typeof v === 'boolean') return String(v);
  var parts = [], k, i;
  if (v instanceof Array) {
    for (i = 0; i < v.length; i++) parts.push(__json(v[i]));
    return '[' + parts.join(',') + ']';
  }
  for (k in v) if (v.hasOwnProperty(k)) parts.push(__quote(k) + ':' + __json(v[k]));
  return '{' + parts.join(',') + '}';
}
function __pack(v, depth) {
  if (typeof v === 'undefined') return {$undefined:true};
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return isFinite(v) ? v : {$number:String(v)};
  if (v instanceof File) return {$file:v.fsName};
  if (v instanceof Folder) return {$folder:v.fsName};
  if (v instanceof Date) return {$date:String(v)};
  if (typeof v === 'function') return {$type:'Function'};
  if (depth > 12) return {$truncated:true};
  var out, k, i;
  if (v instanceof Array) {
    out = [];
    for (i = 0; i < Math.min(v.length, 1000); i++) out.push(__pack(v[i], depth + 1));
    if (v.length > 1000) out.push({$truncated:true, total:v.length});
    return out;
  }
  try {
    if (v.toSpecifier) {
      out = {$ref:v.toSpecifier()};
      try { out.$type = v.reflect.name; } catch (_) {}
      try { out.id = v.id; } catch (_) {}
      try { out.name = String(v.name); } catch (_) {}
      try { out.isValid = v.isValid; } catch (_) {}
      return out;
    }
  } catch (_) {}
  try {
    if (v.reflect && v.reflect.name === 'Enumerator') return {$enum:String(v), value:Number(v)};
    if (v.reflect && v.reflect.name !== 'Object') {
      out = {$type:v.reflect.name};
      try { if (typeof v.length === 'number') out.length = v.length; } catch (_) {}
      return out;
    }
  } catch (_) {}
  out = {};
  for (k in v) if (v.hasOwnProperty(k)) {
    try { out[k] = __pack(v[k], depth + 1); } catch (e) { out[k] = {$error:String(e)}; }
  }
  return out;
}
function __target(expression) {
  var value = eval(expression);
  if (value === null || typeof value === 'undefined') throw new Error('Target resolved to nothing: ' + expression);
  var valid;
  try { valid = value.isValid; } catch (_) {}
  if (valid === false) throw new Error('Invalid InDesign object: ' + expression);
  return value;
}
function __decode(value) {
  if (!value || typeof value !== 'object') return value;
  if (value.$ref) return resolve(value.$ref);
  if (value.$expr) return __target(value.$expr);
  if (value.$file) return new File(value.$file);
  if (value.$folder) return new Folder(value.$folder);
  if (value.$undefined) return undefined;
  var out = value instanceof Array ? [] : {}, k;
  for (k in value) if (value.hasOwnProperty(k)) out[k] = __decode(value[k]);
  return out;
}
function __describe(target, filter, values) {
  var reflection = target.reflect, out = {name:reflection.name, description:reflection.description, properties:[], methods:[]};
  function info(r) {
    var result = {name:r.name, type:r.type, dataType:r.dataType, description:r.description, help:r.help};
    if (r.arguments) {
      result.arguments = [];
      for (var a = 0; a < r.arguments.length; a++) {
        var arg = r.arguments[a];
        result.arguments.push({name:arg.name, dataType:arg.dataType, description:arg.description, optional:arg.optional});
      }
    }
    return result;
  }
  var i, r, entry;
  for (i = 0; i < reflection.properties.length; i++) {
    r = reflection.properties[i];
    if (filter && r.name.toLowerCase().indexOf(filter.toLowerCase()) < 0) continue;
    entry = info(r);
    if (values) try { entry.value = __pack(target[r.name], 0); } catch (e) { entry.error = String(e); }
    out.properties.push(entry);
  }
  for (i = 0; i < reflection.methods.length; i++) {
    r = reflection.methods[i];
    if (!filter || r.name.toLowerCase().indexOf(filter.toLowerCase()) >= 0) out.methods.push(info(r));
  }
  return out;
}
function __matches(found, limit) {
  var out = [], row, containers;
  for (var i = 0; i < found.length && i < limit; i++) {
    row = __pack(found[i], 0);
    try { row.text = String(found[i].contents); } catch (_) {}
    try { containers = found[i].parentTextFrames; row.page = containers.length && containers[0].parentPage ? containers[0].parentPage.name : null; } catch (_) {}
    try { row.paragraphStyle = found[i].appliedParagraphStyle.name; } catch (_) {}
    out.push(row);
  }
  return out;
}
