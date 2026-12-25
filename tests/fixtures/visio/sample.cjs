// A small Visio drawing written by hand: two glued boxes, a turned part, theme colours, an arc, a group and a hidden layer.
const { zipSync } = require('./zip.cjs');
const ns = 'xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', a = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"', head = '<?xml version="1.0" encoding="utf-8"?>\n';
const cells = o => Object.entries(o).map(([n, v]) => `<Cell N="${n}" V="${v}"/>`).join('');
const row = (type, ix, o) => `<Row T="${type}" IX="${ix}">${cells(o)}</Row>`;
const geometry = (rows, o = {}) => `<Section N="Geometry" IX="0">${cells(o)}${rows.map(([t, c], i) => row(t, i + 1, c)).join('')}</Section>`;
const at = (x, y, w, h, more = {}) => cells({ PinX: x, PinY: y, Width: w, Height: h, LocPinX: w / 2, LocPinY: h / 2, ...more });
const rels = list => `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, target]) => `<Relationship Id="${id}" Type="x" Target="${target}"/>`).join('')}</Relationships>`;
const box = geometry([['RelMoveTo', { X: 0, Y: 0 }], ['RelLineTo', { X: 1, Y: 0 }], ['RelLineTo', { X: 1, Y: 1 }], ['RelLineTo', { X: 0, Y: 1 }], ['RelLineTo', { X: 0, Y: 0 }]]);
const page = `${head}<PageContents ${ns}><Shapes>
<Shape ID="1" Type="Shape" Master="2">${at(2, 8, 2, 1, { FillForegnd: '#ff8000' })}<Text>LNA &amp; <cp IX="0"/>濾波</Text></Shape>
<Shape ID="2" Type="Shape" Master="2">${at(6, 8, 2, 1)}<Text>Mixer</Text></Shape>
<Shape ID="3" Type="Shape">${at(4, 8, 2, 0, { EndArrow: 4, LineColor: '#0000ff' })}${geometry([['MoveTo', { X: 0, Y: 0 }], ['LineTo', { X: 2, Y: 0 }]], { NoFill: 1 })}<Text>IF</Text></Shape>
<Shape ID="4" Type="Shape">${at(2, 5, 2, 1, { Angle: Math.PI / 2, FillPattern: 0 })}${geometry([['MoveTo', { X: 0, Y: 0 }], ['ArcTo', { X: 2, Y: 0, A: -1 }], ['LineTo', { X: 0, Y: 0 }]])}</Shape>
<Shape ID="5" Type="Group">${at(6, 5, 2, 2)}<Shapes><Shape ID="6" Type="Shape">${at(.5, .5, 1, 1, { FillForegnd: 3 })}${geometry([['Ellipse', { X: .5, Y: .5, A: 1, B: .5, C: .5, D: 1 }]])}<Text>LO</Text></Shape><Shape ID="7" Type="Shape">${at(1.5, 1.5, 1, 1, { FillForegndTrans: .5, FillForegnd: '#000000' })}${box}</Shape></Shapes></Shape>
<Shape ID="8" Type="Shape">${at(1, 1, 1, 1, { LayerMember: 0 })}${box}</Shape>
</Shapes><Connects><Connect FromSheet="3" FromCell="BeginX" ToSheet="1" ToCell="PinX"/><Connect FromSheet="3" FromCell="EndX" ToSheet="2" ToCell="PinX"/></Connects></PageContents>`;
const files = {
  'visio/document.xml': `${head}<VisioDocument ${ns}><StyleSheets><StyleSheet ID="0">${cells({ LineWeight: .01, LineColor: 0, LinePattern: 1, FillPattern: 1, FillForegnd: 'Themed', VerticalAlign: 1 })}<Section N="Character"><Row IX="0">${cells({ Size: .125, Color: 0 })}</Row></Section></StyleSheet></StyleSheets></VisioDocument>`,
  'visio/_rels/document.xml.rels': rels([['t', 'theme/theme1.xml']]),
  'visio/theme/theme1.xml': `${head}<a:theme ${a}><a:themeElements><a:clrScheme><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="336699"/></a:accent1></a:clrScheme><a:fmtScheme><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst/></a:fmtScheme></a:themeElements></a:theme>`,
  'visio/masters/masters.xml': `${head}<Masters ${ns}><Master ID="2"><Rel r:id="m"/></Master></Masters>`,
  'visio/masters/_rels/masters.xml.rels': rels([['m', 'master1.xml']]),
  'visio/masters/master1.xml': `${head}<MasterContents ${ns}><Shapes><Shape ID="5" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">${at(1, .5, 2, 1)}${box}</Shape></Shapes></MasterContents>`,
  'visio/pages/pages.xml': `${head}<Pages ${ns}><Page ID="0" Name="接收機"><PageSheet>${cells({ PageWidth: 8, PageHeight: 10, PageScale: 1, DrawingScale: 1 })}<Section N="Layer"><Row IX="0">${cells({ Name: 'x', Visible: 0 })}</Row></Section></PageSheet><Rel r:id="p"/></Page></Pages>`,
  'visio/pages/_rels/pages.xml.rels': rels([['p', 'page1.xml']]),
  'visio/pages/page1.xml': page
};
exports.files = files; exports.vsdx = (change = {}) => zipSync({ ...files, ...change });
