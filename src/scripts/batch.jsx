var i, step, target, params, j;
for (i = 0; i < args.steps.length; i++) {
  step = args.steps[i];
  try {
    if (step.op === 'script') results.push((eval('(function (args) {\n' + step.code + '\n})'))(__decode(step.args)));
    else {
      target = __target(step.target);
      if (step.op === 'get') {
        var out = {};
        for (j = 0; j < step.names.length; j++) out[step.names[j]] = target[step.names[j]];
        results.push(out);
      } else if (step.op === 'set') {
        params = __decode(step.properties);
        for (j in params) if (params.hasOwnProperty(j)) target[j] = params[j];
        results.push(target);
      } else {
        params = __decode(step.arguments);
        var list = [];
        for (j = 0; j < params.length; j++) list.push('params[' + j + ']');
        results.push(eval('target[' + __quote(step.method) + '](' + list.join(',') + ')'));
      }
    }
  } catch (e) {
    throw new Error('Step ' + i + ' (' + step.op + ') failed after ' + i + ' completed steps: ' + (e.message || e));
  }
}
return results;
