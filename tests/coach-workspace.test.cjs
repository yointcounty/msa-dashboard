const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const ts=require('typescript');
const lib={};new Function('exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/lib/coach-workspace.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(lib);
const families=[{id:'parent-nicole',parent_name:'Nicole Spoelma',email:'parent@example.test',skater:{name:'Thomas'}},{id:'grace',parent_name:'Gráce',email:'other@example.test',skater:{name:'Cristobal'}},{id:'unlinked',parent_name:null,email:'new@example.test',skater:null}];
test('finds families by parent, skater, and email',()=>{for(const q of ['Nicole','Thomas','parent@'])assert.equal(lib.findFamilies(families,q)[0].id,'parent-nicole');});
test('multiple words and accents are supported without changing records',()=>{const before=JSON.stringify(families);assert.equal(lib.findFamilies(families,'grace cristobal')[0].id,'grace');assert.equal(JSON.stringify(families),before);});
test('parent Nicole is not treated as Coach Nicole',()=>{assert.equal(lib.findFamilies(families,'Nicole')[0].id,'parent-nicole');assert.equal(lib.findFamilies(families,'Nicole Coach').length,0);});
test('empty search includes unlinked families',()=>assert.equal(lib.findFamilies(families,'').length,3));
test('saved Sunday and time normalization retain the exact weekly schedule',()=>{const saved={weekly_day:0,start_time:'09:30:00',location:'Park',title:'Session'};assert.deepEqual(lib.scheduleDraft(saved,'Default'),{weekly_day:'0',start_time:'09:30',location:'Park',title:'Session'});assert.equal(lib.scheduleChanged(lib.scheduleDraft(saved,'Default'),saved,'Default'),false);});
test('unsaved schedule changes are detected; an empty schedule is not dirty',()=>{const draft=lib.scheduleDraft(null,'Default');assert.equal(lib.scheduleChanged(draft,null,'Default'),false);assert.equal(lib.scheduleChanged({...draft,start_time:'16:00'},null,'Default'),true);});

test("credits and sync health remount together when the selected skater changes", () => {
  const file = path.join(__dirname, "../app/coach/page.tsx");
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const attribute = (tag, name) => tag.attributes.properties.find(
    (item) => ts.isJsxAttribute(item) && item.name.getText(source) === name,
  )?.initializer;

  let workspace;
  function visit(node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "fieldset") {
      const className = attribute(node.openingElement, "className");
      if (className && ts.isStringLiteral(className) && className.text === "coach-editor-workspace") {
        workspace = node;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(workspace);
  const panels = workspace.children.filter(ts.isJsxSelfClosingElement);
  const keys = panels.map((panel) => attribute(panel, "key")?.getText(source)).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length, "Sibling panels must have distinct React keys");

  const workspaceKey = attribute(workspace.openingElement, "key")?.getText(source);
  assert.ok(workspaceKey, "The entire workspace must remount for a new skater");
  for (const name of ["SessionCredits", "SyncHealthPanel"]) {
    const matches = panels.filter((panel) => panel.tagName.getText(source) === name);
    assert.equal(matches.length, 1);
    assert.equal(attribute(matches[0], "skaterId")?.getText(source), workspaceKey);
  }
});
