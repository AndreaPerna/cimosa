'use strict';

const HEADER = 'id;customer;product;quantity;price';
const MIXED = [
  '#currency=chf', '', ' Price ;id;Customer;product;quantity;note', '1,5;a1;ROSSI;Pen;3;x', '2.05;a2;bianchi;Ink;1;', 'zz;a3;Verdi;Cap;0;', '1;a4;Rossi;Cap;1;', '9;A1;verdi;Cap;2;',
  '3;a5;VERDI;Pad;7;', '#color=red', 'short;row', ';;;;;', '   ', '# a comment', '#region=ch', '0,99;a6;bianchi;Nib;11;', '',
].join('\n');
const CARRY = [HEADER, 'a;X;p;1;0,02', 'b;Y;p;1;0,02', 'c;X;p;1;0,02', 'd;X;p;1;0,02', 'e;Y;p;3;0,11', 'f;x;p;1;0,02', 'g;X;p;1;0,03'].join('\n');
const TIES = [HEADER, 'a;Zeta;p;1;10', 'b;alfa;p;1;10', 'c;Émile;p;2;5', 'd;Eva;p;1;20', 'e;zeta;p;1;1', 'f;Alfa;p;1;1'].join('\r\n');

const TEXTS = {
  empty: '',
  'blank lines only': '\n\n  \n',
  'header only': HEADER,
  'header and end of line': `${HEADER}\n`,
  'comments before the header': `# first\n#\n#region = de\n${HEADER}\na;Rossi;Pen;1;1`,
  'directives: the last one wins': `#region=DE\n#currency=USD\n${HEADER}\na;Rossi;Pen;1;10\n#region=CH\n#currency=gbp`,
  'unknown region and directive': `#region=XX\n#size=1\n${HEADER}\na;Rossi;Pen;1;10`,
  'missing columns': '\nid;price;customer\na;1;Rossi',
  'rejected row names the customer': `${HEADER}\na;ROSSI;Pen;0;1\nb;Rossi;Pen;1;1\n;rossi;Pen;1;1`,
  'rejected row does not take the id': `${HEADER}\na;Rossi;Pen;x;1\na;Rossi;Ink;1;1\nA;Verdi;Cap;1;1\na;Verdi;Cap;1;1`,
  'a column named line': 'line;id;customer;product;quantity;price\n99;a;Rossi;Pen;1;1\n98;a;Rossi;Pen;1;1',
  'one problem': `${HEADER}\na;Rossi;Pen;1;1\nb;Rossi`,
  mixed: MIXED,
  carry: CARRY,
  ties: TIES,
};

const OPTIONS = {
  defaults: {},
  'by gross, json': { sortBy: 'gross', format: 'json' },
  'input order': { sortBy: 'input' },
  'input order, json': { sortBy: 'input', format: 'json' },
  'other tax rates': { taxRates: { IT: 1050, XX: 3333 }, sortBy: 'gross' },
  'no errors allowed': { maxErrors: 0 },
  'one error allowed': { maxErrors: 1 },
  'eight errors allowed': { maxErrors: 8 },
  'nine errors allowed': { maxErrors: 9 },
};

const CASES = Object.entries(TEXTS).flatMap(([textName, text]) => Object.entries(OPTIONS).map(([optionsName, options]) => ({ name: `${textName} / ${optionsName}`, text, options })));

module.exports = { CASES };
