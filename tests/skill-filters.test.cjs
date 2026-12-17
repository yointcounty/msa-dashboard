const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const output=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/lib/skill-filters.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const library={};new Function('exports',output)(library);
const {filterSkills,skillCompleted}=library;
const skills=[
  {trick_id:'a',status:'not_started',progress:0,tricks:{name:'Wall ride'}},
  {trick_id:'b',status:'learning',progress:25,tricks:{name:'Fakie Ollie'}},
  {trick_id:'c',status:'mastered',progress:100,tricks:{name:'Kickturn'}},
  {trick_id:'d',status:'consistent',progress:100,tricks:{name:'Equilibrio básico'}},
  {trick_id:'e',status:'learning',progress:0,tricks:null},
];
test('all filter preserves skill order and original data',()=>{const before=JSON.stringify(skills);assert.deepEqual(filterSkills(skills,'','all'),skills);assert.equal(JSON.stringify(skills),before);});
test('search ignores case and surrounding whitespace',()=>assert.deepEqual(filterSkills(skills,' FAKIE ','all').map(x=>x.trick_id),['b']));
test('search ignores accents',()=>assert.deepEqual(filterSkills(skills,'basico','all').map(x=>x.trick_id),['d']));
test('completed uses the existing mastered-or-100-percent rule',()=>{assert.ok(skillCompleted(skills[3]));assert.deepEqual(filterSkills(skills,'','completed').map(x=>x.trick_id),['c','d']);});
test('in-progress includes learning but excludes not-started and completed',()=>assert.deepEqual(filterSkills(skills,'','in_progress').map(x=>x.trick_id),['b','e']));
test('search and status filters combine; missing names and empty lists are safe',()=>{assert.deepEqual(filterSkills(skills,'Wall','completed'),[]);assert.deepEqual(filterSkills([],'ollie','all'),[]);assert.equal(filterSkills(skills,'no match','all').length,0);});
