var d = __target(args.document), done = [], i, history = args.action + 'History';
if (args.action !== 'history') for (i = 0; i < args.steps && d[history].length; i++) { done.push(d[args.action + 'Name']); d[args.action](); }
return {done: done, undoHistory: d.undoHistory.slice(0, 20), redoHistory: d.redoHistory.slice(0, 20)};
