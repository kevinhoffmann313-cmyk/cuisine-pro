import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const checks = [];
function check(name, condition) {
  checks.push({ name, ok: Boolean(condition) });
}
check('Document HTML en français', /<html lang="fr">/.test(html));
check('Élément principal de l’application', /id="main"/.test(html));
check('Sauvegarde locale préservée', /const KEY='cuisinePro_v1'/.test(html));
check('Stockage photos préservé', /const PHOTO_DB='cuisinePro_photos_v1'/.test(html));
check('Synchronisation Supabase présente', /createClient\(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY\)/.test(html));
check('Effacement automatique des archives désactivé', /async function purgeExpiredRecords\(\)\{\/\* Conservation volontaire/.test(html));

const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
try {
  new vm.Script(sw, { filename: 'sw.js' });
  checks.push({ name: 'Syntaxe du service worker', ok: true });
} catch (error) {
  checks.push({ name: `Syntaxe du service worker: ${error.stack || error.message}`, ok: false });
}
check('Recette Sauce au poivre vert présente', /sauce-poivre-vert-1l/.test(html));
check('Migration de la recette vers la liste de courses présente', /shoppingPepperSauceSeeded/.test(html));

const prep = await readFile(new URL('./prepare-web.mjs', import.meta.url), 'utf8');
check('Pages légales incluses dans les builds mobiles', /'confidentialite\.html', 'conditions\.html'/.test(prep));
const privacy = await readFile(new URL('../confidentialite.html', import.meta.url), 'utf8');
const terms = await readFile(new URL('../conditions.html', import.meta.url), 'utf8');
check('Page de confidentialité présente', /<html/i.test(privacy));
check('Page des conditions présente', /<html/i.test(terms));

const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attrs, body]) => !/\bsrc\s*=/.test(attrs) && body.trim());
check('Scripts JavaScript intégrés présents', inlineScripts.length > 0);
for (let i = 0; i < inlineScripts.length; i++) {
  const [, , body] = inlineScripts[i];
  try {
    new vm.Script(body, { filename: `index-inline-${i + 1}.js` });
    checks.push({ name: `Syntaxe JavaScript intégrée #${i + 1}`, ok: true });
  } catch (error) {
    const parsed = ts.createSourceFile('inline.js', body, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    for (const diagnostic of parsed.parseDiagnostics) {
      const pos = parsed.getLineAndCharacterOfPosition(diagnostic.start || 0);
      console.log('DIAGNOSTIC TYPESCRIPT', pos.line + 1, pos.character + 1, ts.flattenDiagnosticMessageText(diagnostic.messageText, '\\n'));
      const openNodes = [];
      function walk(node, depth = 0) { if (node.end === body.length) openNodes.push({kind: ts.SyntaxKind[node.kind], start: node.getStart(parsed), depth, text: body.slice(node.getStart(parsed), Math.min(node.getStart(parsed) + 100, body.length))}); ts.forEachChild(node, child => walk(child, depth + 1)); }
      walk(parsed);
      console.log('OPEN NODES', openNodes.slice(-20));
      const missing = [];
      function findMissing(node) { if (node.isMissing && node.isMissing()) missing.push({kind: ts.SyntaxKind[node.kind], pos: node.pos, end: node.end, parent: node.parent && ts.SyntaxKind[node.parent.kind], at: body.slice(Math.max(0,node.pos-100), Math.min(body.length,node.end+100))}); ts.forEachChild(node, findMissing); }
      findMissing(parsed);
      console.log('MISSING TOKENS', missing.slice(-30));
      console.log('TOP LEVEL', parsed.statements.map(n => ({kind: ts.SyntaxKind[n.kind], start: n.getStart(parsed), end: n.end, line: parsed.getLineAndCharacterOfPosition(n.getStart(parsed)).line + 1, text: body.slice(n.getStart(parsed), Math.min(n.getStart(parsed)+90, body.length))})));
    }
    checks.push({ name: `Syntaxe JavaScript intégrée #${i + 1}: ${error.stack || error.message}`, ok: false });
  }
}
for (const item of checks) console.log(`${item.ok ? 'OK' : 'ÉCHEC'} — ${item.name}`);
if (checks.some(item => !item.ok)) process.exitCode = 1;
else console.log(`\nContrôle réussi : ${checks.length} vérifications.`);
