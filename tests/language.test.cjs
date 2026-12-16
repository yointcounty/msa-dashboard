const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file) {
  const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const exports = {}; new Function('exports', output)(exports); return exports;
}
const {translate, spanish} = load('app/lib/translations.ts');
const {activityDate} = load('app/lib/credit-activity.ts');
test('English copy is unchanged, including spacing and line breaks', () => {
  for(const text of Object.keys(spanish)) assert.equal(translate(text,'en'), text);
});
test('Spanish translates the primary family workflows', () => {
  for(const text of ['Family dashboard','Session credits','PRIMARY SESSION','SECONDARY SESSION','Message coach','Add reminder','View milestones','Parent email','Password','Sign in','Gallery','Notifications']) {
    assert.notEqual(translate(text,'es'),text); assert.ok(translate(text,'es').length);
  }
});
test('Private names, freeform coach notes and data values are never rewritten', () => {
  for(const text of ['Grace','Cristobal','Zane','Kendall Skatepark','2','My private note: great effort today.']) assert.equal(translate(text,'es'),text);
});
test('Whitespace normalization and editable multiline headlines translate', () => {
  assert.equal(translate('  Session   credits ','es'),'Créditos de sesiones');
  assert.ok(translate('WELCOME BACK.\nYOUR PROGRESS.','es').includes('\n'));
});
test('Dates are displayed in Spanish without changing the underlying session date', () => {
  const row={session_date:'2026-12-18',starts_at:'2026-12-18T21:00:00Z'};
  const original=JSON.stringify(row);
  assert.match(activityDate(row,'es-US'),/dic|diciembre/i);
  assert.match(activityDate(row,'en-US'),/Dec/);
  assert.equal(JSON.stringify(row),original);
});
test('All static family and auth controls have translations (brand and sample data excluded)', () => {
  const exceptions=new Set(['MSA','MIAMI SKATE','SAT 15','10:00 AM · Kendall Skatepark']);
  for(const file of ['app/dashboard/page.tsx','app/session-credits.tsx','app/auth/login/page.tsx','app/auth/signup/page.tsx']) {
    const source=ts.createSourceFile(file,fs.readFileSync(path.join(__dirname,'..',file),'utf8'),99,true,4);
    function visit(node) {
      if(ts.isJsxElement(node)&&['T','EditableText'].includes(node.openingElement.tagName.getText(source))) {
        for(const child of node.children) if(ts.isJsxExpression(child)&&child.expression&&ts.isStringLiteral(child.expression)) {
          const key=child.expression.text;
          if(/[a-z]/i.test(key)&&!exceptions.has(key)) assert.ok(spanish[key],`${file}: missing ${key}`);
        }
      }
      ts.forEachChild(node,visit);
    }
    visit(source);
  }
});
