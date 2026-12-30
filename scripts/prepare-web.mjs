import { cp, mkdir, access, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const out = resolve(root, 'www');
await mkdir(out, { recursive: true });
for (const file of ['index.html', 'manifest.webmanifest', 'sw.js', 'icon.svg', 'confidentialite.html', 'conditions.html']) {
  try {
    await access(resolve(root, file));
    await cp(resolve(root, file), resolve(out, file));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    if (file === 'index.html') throw new Error('index.html is required to build the mobile web bundle.');
  }
}
// Never leave a previously generated native SDK bundle in a web/Android build.
await rm(resolve(out,'native-purchases.js'),{force:true});
if (process.env.CUISINE_PRO_IOS_PAYMENTS_REQUIRED === 'true') {
  const {prepareNativePayments}=await import('./prepare-native-payments.mjs');
  await prepareNativePayments(root,out,process.env.REVENUECAT_IOS_PUBLIC_KEY || '');
}
console.log('Cuisine Pro web bundle prepared in ./www');
