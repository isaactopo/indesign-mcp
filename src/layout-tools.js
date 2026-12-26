import { z } from 'zod';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { doc, expression, path, properties, script } from './shared.js';

const UNITS = { mm: 'MILLIMETERS', cm: 'CENTIMETERS', in: 'INCHES', pt: 'POINTS' };
const POINTS = { mm: 72 / 25.4, cm: 72 / 2.54, in: 72, pt: 1, px: 1, p: 12 };
const unitPattern = /^\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*(mm|cm|in|pt|px|p)?\s*$/;

export function convert(value, units) {
  if (typeof value === 'number') return value;
  const [, number, unit] = unitPattern.exec(value);
  return !unit || unit === units ? Number(number) : Number(number) * POINTS[unit] / POINTS[units];
}
const asPoints = value => typeof value === 'number' ? `${value}pt` : /[a-z]\s*$/.test(value) ? value : `${value.trim()}pt`;

const length = z.union([z.number(), z.string().regex(unitPattern, 'Use a number or a value such as "12mm", "0.5in" or "36pt".')]).describe('Number in `units`, or text with its own unit such as "12mm".');
const size = z.union([z.number(), z.string().regex(unitPattern)]).describe('Points unless the text gives a unit.');
const units = { units: z.enum(['mm', 'cm', 'in', 'pt']).default('mm').describe('Unit of plain numbers in the input and the result.') };
const page = z.union([z.number().int().min(0), z.string().min(1)]).describe('Zero-based index (number) or page name (text).');
const item = z.union([z.number().int().min(1), expression]).describe('Page item id from indesign_page_items, or an ExtendScript expression.');
const color = z.string().min(1).max(200).describe('Swatch name, "#RRGGBB" or "cmyk(c,m,y,k)". Colour values become reusable swatches.');
const box = { x: length, y: length, width: length, height: length };
const optionalBox = { x: length.optional(), y: length.optional(), width: length.optional(), height: length.optional() };
const format = {
  paragraphStyle: z.string().optional(), characterStyle: z.string().optional(), font: z.string().optional().describe('Font family.'), fontStyle: z.string().optional().describe('For example "Bold".'),
  size: size.optional(), leading: z.union([size, z.literal('auto')]).optional(), tracking: z.number().optional(), color: color.optional(),
  align: z.enum(['left', 'center', 'right', 'justify', 'justify_all']).optional(), spaceBefore: length.optional(), spaceAfter: length.optional(), hyphenation: z.boolean().optional()
};
const appearance = {
  objectStyle: z.string().optional(), layer: z.string().optional(), name: z.string().optional(), label: z.string().optional(), fill: color.optional(), stroke: color.optional(), strokeWeight: size.optional(),
  opacity: z.number().min(0).max(100).optional(), cornerRadius: length.optional(), rotation: z.number().min(-360).max(360).optional().describe('Degrees, counter-clockwise.'), visible: z.boolean().optional(), locked: z.boolean().optional()
};
const frame = { columns: z.number().int().min(1).max(40).optional(), gutter: length.optional(), inset: length.optional(), verticalAlign: z.enum(['top', 'center', 'bottom', 'justify']).optional(), autoSize: z.enum(['off', 'height', 'width', 'both']).optional() };
const fit = z.enum(['fill', 'fit', 'stretch', 'center', 'frame', 'content_aware', 'none']);
const overwrite = z.boolean().default(false);
const limit = (value, maximum) => z.number().int().min(1).max(maximum).default(value);
const offset = z.number().int().min(0).default(0);
const LENGTHS = ['x', 'y', 'width', 'height', 'spaceBefore', 'spaceAfter', 'cornerRadius', 'gutter', 'inset'];

// Picks the keys of one group out of flat tool input, so that clients see one level of arguments and scripts get typed groups.
export function pick(input, shape, unit) {
  const out = {};
  for (const key of Object.keys(shape)) {
    const value = input[key];
    if (value === undefined) continue;
    if (LENGTHS.includes(key)) out[key] = convert(value, unit);
    else if (key === 'size' || key === 'strokeWeight' || (key === 'leading' && value !== 'auto')) out[key] = asPoints(value);
    else out[key] = value;
  }
  return out;
}
const need = (condition, message) => { if (!condition) throw new Error(message); };
const wholeBox = (input, message = 'Give x, y, width and height.') => {
  need(['x', 'y', 'width', 'height'].every(key => input[key] !== undefined), message);
  const result = pick(input, box, input.units);
  need(result.width > 0 && result.height > 0, 'width and height must be greater than zero.');
  return result;
};

export function registerLayoutTools(register, bridge) {
  // Each tool runs the file src/scripts/<name>.jsx, with the helpers of library.jsx.
  const tool = (name, description, shape, { prepare = input => input, undo = true } = {}) => {
    const code = script(name);
    register(name, description, shape, async input => bridge.run(code, await prepare(input), { undo, label: `MCP ${name.replaceAll('_', ' ')}`, helpers: true, ...(shape.units ? { units: UNITS[input.units] } : {}) }));
  };

  tool('overview', 'Read the structure of a document in one call: page sizes and parents, layers, styles, swatches, fonts, link states and overset stories. Use before editing an unfamiliar document.', { ...doc, ...units, limit: limit(100, 1000) }, { undo: false });
  tool('page_items', 'List the objects of one page or the whole document with id, type, position and size from the page corner, text excerpt, styles, colours and image link state. The ids work in the other layout tools.', { ...doc, ...units, page: page.nullable().default(null), types: z.array(z.string()).max(20).default([]).describe('For example ["TextFrame","Rectangle"].'), layer: z.string().optional(), name: z.string().optional().describe('Part of the object name.'), nested: z.boolean().default(false).describe('Include objects inside groups and frames.'), textLength: z.number().int().min(0).max(5000).default(80), offset, limit: limit(100, 500) }, { undo: false });
  tool('read_text', 'Read story text by paragraph with paragraph styles and the frames and pages it runs through. Reads all stories, one story id, or the story of a frame.', { ...doc, item: item.nullable().default(null), story: z.number().int().nullable().default(null), offset: offset.describe('First story.'), paragraph: offset.describe('First paragraph of each story.'), maxCharacters: limit(20000, 500000) }, { undo: false });
  tool('add_text', 'Create a text frame with text, formatting and appearance. Reports whether the text overflows.', { ...doc, ...units, page: page.default(0), ...box, text: z.string().max(500000), fitFrame: z.boolean().default(false).describe('Shrink or grow the frame to its text.'), ...frame, ...format, ...appearance }, {
    prepare: input => ({ document: input.document, page: input.page, text: paragraphs(input.text), fitFrame: input.fitFrame, box: wholeBox(input), frame: pick(input, frame, input.units), format: pick(input, format, input.units), appearance: pick(input, appearance, input.units) })
  });
  tool('set_text', 'Replace, append or prepend text in a frame or text range, or only format it. `paragraphs` limits formatting to a range of the story.', { ...doc, ...units, item, text: z.string().min(1).max(500000).nullable().default(null), mode: z.enum(['replace', 'append', 'prepend']).default('replace'), paragraphs: z.object({ from: z.number().int().min(0), to: z.number().int().min(0) }).optional(), ...frame, ...format }, {
    prepare: input => ({ document: input.document, item: input.item, text: input.text === null ? null : paragraphs(input.text), mode: input.mode, paragraphs: input.paragraphs, frame: pick(input, frame, input.units), format: pick(input, format, input.units) })
  });
  tool('flow_text', 'Flow a long text, or a Word, RTF or text file, through linked frames, using and adding pages until it fits. Without a box, frames follow the page margins.', { ...doc, ...units, page: page.default(0), text: z.string().min(1).max(900000).optional(), path: path.optional(), ...optionalBox, maxPages: limit(100, 2000), ...frame, ...format }, {
    prepare: input => {
      need((input.text === undefined) !== (input.path === undefined), 'Give either text or path.');
      const boxed = ['x', 'y', 'width', 'height'].some(key => input[key] !== undefined);
      return { document: input.document, page: input.page, text: input.text === undefined ? undefined : paragraphs(input.text), path: input.path, maxPages: input.maxPages, box: boxed ? wholeBox(input) : null, frame: pick(input, frame, input.units), format: pick(input, format, input.units) };
    }
  });
  tool('add_shape', 'Draw a rectangle, ellipse, line or free path. Lines and paths take `points` as [x, y] pairs.', { ...doc, ...units, page: page.default(0), shape: z.enum(['rectangle', 'ellipse', 'line', 'path']).default('rectangle'), ...optionalBox, points: z.array(z.tuple([length, length])).min(2).max(5000).optional(), closed: z.boolean().default(false), ...appearance }, {
    prepare: input => {
      const lined = input.shape === 'line' || input.shape === 'path';
      need(!lined || input.points, 'Give points for a line or path.');
      return { document: input.document, page: input.page, shape: input.shape, closed: input.closed, box: lined ? null : wholeBox(input), points: lined ? input.points.map(point => point.map(value => convert(value, input.units))) : null, appearance: pick(input, appearance, input.units) };
    }
  });
  tool('place', 'Place an image, PDF page, or INDD file in a new frame or inside an existing item, then fit it. Returns the effective resolution.', { ...doc, ...units, path, page: page.default(0), ...optionalBox, item: item.nullable().default(null), fit: fit.default('fill'), pdfPage: z.number().int().min(1).default(1), ...appearance }, {
    prepare: input => ({ document: input.document, path: input.path, page: input.page, item: input.item, fit: input.fit, pdfPage: input.pdfPage, box: input.item === null ? wholeBox(input, 'Give x, y, width and height, or an existing item.') : null, appearance: pick(input, appearance, input.units) })
  });
  tool('update_items', 'Move, resize, rotate, recolour, rename, hide, lock, refit or send to another page many objects in one undo step.', { ...doc, ...units, items: z.array(z.object({ item, page: page.optional(), ...optionalBox, fit: fit.exclude(['none']).optional(), ...appearance })).min(1).max(500) }, {
    prepare: input => ({ document: input.document, items: input.items.map(change => ({ item: change.item, page: change.page, fit: change.fit, geometry: pick(change, optionalBox, input.units), appearance: pick(change, appearance, input.units) })) })
  });
  tool('arrange_items', 'Align, distribute, group, ungroup, duplicate, delete or restack objects.', { ...doc, ...units, items: z.array(item).min(1).max(500), action: z.enum(['align', 'distribute', 'group', 'ungroup', 'duplicate', 'delete', 'front', 'back', 'forward', 'backward']), edge: z.enum(['left', 'right', 'top', 'bottom', 'center_horizontal', 'center_vertical', 'space_horizontal', 'space_vertical']).optional(), relativeTo: z.enum(['items', 'page', 'margins', 'spread']).default('items'), spacing: length.optional(), offsetX: length.default(5), offsetY: length.default(5) }, {
    prepare: input => {
      need(!['align', 'distribute'].includes(input.action) || input.edge, 'Give edge for align and distribute.');
      need(input.action !== 'align' || !input.edge.startsWith('space_'), 'space_horizontal and space_vertical are for distribute.');
      return { ...input, spacing: input.spacing === undefined ? undefined : convert(input.spacing, input.units), offsetX: convert(input.offsetX, input.units), offsetY: convert(input.offsetY, input.units) };
    }
  });
  tool('add_table', 'Create a formatted table from rows of text, in a new frame or at the end of an existing text frame.', { ...doc, ...units, page: page.default(0), ...optionalBox, item: item.nullable().default(null), rows: z.array(z.array(z.string()).min(1).max(200)).min(1).max(5000), headerRows: z.number().int().min(0).max(20).default(1), columnWidths: z.array(length).max(200).optional(), tableStyle: z.string().optional(), headerFill: color.optional(), headerFormat: z.object(format).default({}), ...format }, {
    prepare: input => {
      need(input.headerRows < input.rows.length, 'A table needs at least one body row; lower headerRows.');
      return { document: input.document, page: input.page, item: input.item, rows: input.rows, headerRows: input.headerRows, tableStyle: input.tableStyle, headerFill: input.headerFill, box: input.item === null ? wholeBox(input, 'Give x, y, width and height, or an existing item.') : null, columnWidths: input.columnWidths?.map(value => convert(value, input.units)), format: pick(input, format, input.units), headerFormat: pick(input.headerFormat, format, input.units) };
    }
  });
  tool('styles', 'Create or update paragraph, character, object, table and cell styles. `properties` sets any other InDesign property.', { ...doc, ...units, styles: z.array(z.object({ kind: z.enum(['paragraph', 'character', 'object', 'table', 'cell']).default('paragraph'), name: z.string().min(1), basedOn: z.string().optional(), nextStyle: z.string().optional(), properties: properties.default({}), ...format })).min(1).max(200) }, {
    prepare: input => ({ document: input.document, styles: input.styles.map(style => {
      const { paragraphStyle, characterStyle, ...own } = pick(style, format, input.units);
      return { kind: style.kind, name: style.name, basedOn: style.basedOn, nextStyle: style.nextStyle, properties: style.properties, format: own };
    }) })
  });
  tool('colors', 'Create or update named colour swatches, process or spot.', { ...doc, colors: z.array(z.object({ name: z.string().min(1), value: z.string().describe('"#RRGGBB" or "cmyk(c,m,y,k)".'), spot: z.boolean().default(false) })).min(1).max(500) });
  tool('pages', 'Add, duplicate, move, delete or resize pages, change margins, or apply a parent (master) page.', { ...doc, ...units, action: z.enum(['add', 'duplicate', 'move', 'delete', 'apply_parent', 'resize', 'margins']), pages: z.array(page).max(1000).default([]), count: limit(1, 1000), after: page.nullable().default(null), parent: z.string().optional().describe('Parent page name, e.g. "A-Parent". Omit with apply_parent to remove the parent.'), width: length.optional(), height: length.optional(), margins: z.object({ top: length.optional(), bottom: length.optional(), left: length.optional(), right: length.optional(), columnCount: z.number().int().min(1).optional(), columnGutter: length.optional() }).optional() }, {
    prepare: input => {
      need(input.action === 'add' || input.pages.length, 'Give the pages to change.');
      need(input.action !== 'resize' || (input.width !== undefined && input.height !== undefined), 'resize needs width and height.');
      need(input.action !== 'margins' || input.margins, 'Give margins.');
      const points = value => value === undefined ? undefined : convert(value, input.units) * POINTS[input.units];
      return { ...input, widthPoints: points(input.width), heightPoints: points(input.height), margins: Object.fromEntries(Object.entries(input.margins ?? {}).map(([key, value]) => [key, key === 'columnCount' ? value : convert(value, input.units)])) };
    }
  });
  tool('layers', 'List layers, create or update one, or delete one with its contents.', { ...doc, action: z.enum(['list', 'set', 'delete']).default('list'), name: z.string().optional(), newName: z.string().optional(), visible: z.boolean().optional(), locked: z.boolean().optional(), printable: z.boolean().optional(), position: z.enum(['top', 'bottom']).optional() }, { prepare: input => { need(input.action === 'list' || input.name, 'Give the layer name.'); return input; } });
  tool('links', 'List linked files with state, page and resolution, update modified ones, relink to a file or to files of the same name in a folder, or embed them.', { ...doc, action: z.enum(['list', 'update', 'relink', 'embed']).default('list'), ids: z.array(z.number().int()).max(2000).default([]), status: z.enum(['any', 'normal', 'missing', 'out_of_date', 'embedded', 'inaccessible']).default('any'), path: path.optional(), folder: path.optional(), offset, limit: limit(200, 2000) }, {
    prepare: input => {
      need(input.action !== 'relink' || (input.path === undefined) !== (input.folder === undefined), 'relink needs either path or folder.');
      need(!input.path || input.action !== 'relink' || input.ids.length, 'Relinking to one path needs the link ids, so that other links stay as they are.');
      return input;
    }
  });
  tool('fonts', 'List document fonts and their state, search installed fonts, or replace a font in text and styles.', { ...doc, action: z.enum(['list', 'available', 'replace']).default('list'), filter: z.string().default(''), limit: limit(100, 2000), fromFamily: z.string().optional(), fromStyle: z.string().optional(), toFamily: z.string().optional(), toStyle: z.string().optional() }, { prepare: input => { need(input.action !== 'replace' || (input.fromFamily && input.toFamily), 'replace needs fromFamily and toFamily.'); return input; } });
  tool('preflight', 'Check a document before printing: overset text and cells, missing or modified links, font problems, low-resolution images, colour space and empty pages. Can also run an InDesign preflight profile.', { ...doc, minimumPpi: z.number().min(1).max(2400).default(200), colorSpace: z.enum(['any', 'CMYK', 'RGB']).default('any').describe('Report images in another colour space.'), profile: z.string().optional(), waitSeconds: z.number().int().min(1).max(600).default(60), limit: limit(200, 1000) }, { undo: false });
  tool('package', 'Collect a saved document with its fonts, links, IDML and PDF in a folder for handover.', { ...doc, folder: path, overwrite, fonts: z.boolean().default(true), links: z.boolean().default(true), profiles: z.boolean().default(true), hiddenLayers: z.boolean().default(true), ignorePreflightErrors: z.boolean().default(false), report: z.boolean().default(true), idml: z.boolean().default(true), pdf: z.boolean().default(false), pdfPreset: z.string().default('') }, { undo: false, prepare: input => { need(!input.pdf || input.pdfPreset, 'pdf:true needs pdfPreset.'); return input; } });
  tool('data_merge', 'Merge a CSV or text data source into the document: read its fields, create a merged document, or export a merged PDF.', { ...doc, action: z.enum(['fields', 'document', 'pdf']).default('fields'), dataSource: path.optional(), records: z.string().regex(/^[\d,\-\s]+$/).optional().describe('For example "1-10,15".'), recordsPerPage: z.enum(['single', 'multiple']).optional(), path: path.optional(), preset: z.string().optional(), overwrite }, { undo: false, prepare: input => { need(input.action !== 'pdf' || (input.path && input.preset), 'pdf needs path and preset.'); return input; } });
  tool('fill_template', 'Fill a template in one step: replace {{field}} text everywhere, parent pages included, and place images in frames by name or script label.', { ...doc, values: z.record(z.string().min(1), z.string()).default({}), images: z.record(z.string().min(1), path).default({}), open: z.string().max(20).default('{{'), close: z.string().max(20).default('}}'), fit: fit.exclude(['none']).default('fill') });
  tool('hyperlinks', 'List, add or delete web links on text or objects.', { ...doc, action: z.enum(['list', 'add', 'delete']).default('list'), url: z.string().optional(), text: z.string().min(1).optional().describe('Text to link.'), all: z.boolean().default(false).describe('Link every occurrence.'), item: item.nullable().default(null), characterStyle: z.string().optional(), ids: z.array(z.number().int()).max(2000).default([]), offset, limit: limit(200, 2000) }, {
    prepare: input => {
      need(input.action !== 'add' || (input.url && (input.item === null) !== (input.text === undefined)), 'add needs url and either text or item.');
      need(input.action !== 'delete' || input.ids.length, 'delete needs ids.');
      return input;
    }
  });
  tool('create_toc', 'Create or refresh a table of contents from paragraph styles.', { ...doc, ...units, page: page.default(0), ...box, name: z.string().default('MCP TOC'), title: z.string().default(''), titleStyle: z.string().optional(), levels: z.array(z.object({ style: z.string(), entryStyle: z.string().optional() })).max(10).default([]), replace: z.boolean().default(false).describe('Refresh the existing table of contents.'), bookmarks: z.boolean().default(true) }, { prepare: input => ({ ...input, box: wholeBox(input) }) });
  tool('add_qr_code', 'Create a vector QR code from a web address or text.', { ...doc, ...units, page: page.default(0), x: length, y: length, size: length, content: z.string().min(1).max(2000), kind: z.enum(['url', 'text']).default('url'), color: color.default('Black'), ...appearance }, { prepare: input => ({ document: input.document, page: input.page, x: convert(input.x, input.units), y: convert(input.y, input.units), size: convert(input.size, input.units), content: input.content, kind: input.kind, color: input.color, appearance: pick(input, appearance, input.units) }) });
  tool('undo', 'Undo or redo steps in a document, or read its history. Each layout tool call is one step.', { ...doc, action: z.enum(['undo', 'redo', 'history']).default('undo'), steps: limit(1, 100) }, { undo: false });

  const batch = script('batch');
  const step = z.discriminatedUnion('op', [
    z.object({ op: z.literal('get'), target: expression, names: z.array(z.string().min(1).max(200)).min(1).max(100) }),
    z.object({ op: z.literal('set'), target: expression, properties }),
    z.object({ op: z.literal('call'), target: expression, method: z.string().regex(/^[A-Za-z_$][\w$]*$/), arguments: z.array(z.json()).max(100).default([]) }),
    z.object({ op: z.literal('script'), code: z.string().min(1).max(1024 * 1024), args: z.json().default({}) })
  ]);
  register('batch', 'Run many get, set, call and script steps in one trip to InDesign and one undo step. Much faster than separate calls. Later targets and {$expr} values can use earlier results as results[0], results[1]… Stops at the first error; completed steps stay and can be undone.', { steps: z.array(step).min(1).max(500), undo: z.union([z.boolean(), z.literal('fast')]).default(true).describe('"fast" keeps less undo data for very large batches.'), label: z.string().min(1).max(200).default('MCP batch') }, input => bridge.run(batch, { steps: input.steps }, { undo: input.undo, label: input.label }));

  register('recover', 'Clear the lock that a timeout or crash left behind. Asks InDesign for a harmless answer first, so the lock stays while an operation is still running. Then inspect the document before repeating anything.', {}, () => bridge.recover());

  const preview = script('preview');
  register('preview', 'Render one or more pages as images for visual review. JPEG is smaller and faster for photographic pages; PNG is sharper for text. Restores the export preferences it changes.', { ...doc, page: z.number().int().min(0).default(0), pages: z.array(z.number().int().min(0)).min(1).max(10).optional().describe('Zero-based indices, instead of page.'), resolution: z.number().int().min(36).max(300).default(72), format: z.enum(['png', 'jpeg']).default('png'), spread: z.boolean().default(false).describe('Render the whole spread of each page.') }, async input => {
    const directory = await mkdtemp(join(tmpdir(), 'indesign-preview-'));
    try {
      const pages = input.pages ?? [input.page];
      const outputs = pages.map((_, index) => join(directory, `page-${index}.${input.format === 'jpeg' ? 'jpg' : 'png'}`));
      await bridge.run(preview, { document: input.document, pages, outputs, resolution: input.resolution, format: input.format, spread: input.spread }, { undo: false });
      let total = 0;
      for (const file of outputs) total += (await stat(file)).size;
      if (total > 8 * 1024 * 1024) throw new Error('Preview exceeds 8 MiB; reduce resolution, use jpeg or ask for fewer pages.');
      const images = await Promise.all(outputs.map(file => readFile(file)));
      return { content: images.flatMap((data, index) => [...(pages.length > 1 ? [{ type: 'text', text: `Page index ${pages[index]}` }] : []), { type: 'image', mimeType: `image/${input.format}`, data: data.toString('base64') }]) };
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  const exporter = script('export_document');
  register('export_document', 'Export PDF, interactive PDF, IDML, EPUB, HTML, JPEG or PNG. format is an ExportFormat member. Choose pages, resolution, spreads or a PDF preset; `settings` sets any other export preference for this export only. Other current export preferences apply and are left unchanged.', { ...doc, path, format: z.string().regex(/^[A-Z][A-Z0-9_]*$/).default('PDF_TYPE'), preset: z.string().optional(), pages: z.string().min(1).max(1000).nullable().default(null).describe('"all" or page names such as "1-3,5".'), resolution: z.number().min(1).max(2400).nullable().default(null).describe('JPG and PNG only.'), spreads: z.boolean().nullable().default(null), settings: properties.default({}), overwrite }, input => bridge.run(exporter, input, { undo: false, helpers: true }));
}

// InDesign separates paragraphs with a carriage return; a line feed would become a forced line break.
const paragraphs = text => text.replace(/\r\n|\n/g, '\r');
