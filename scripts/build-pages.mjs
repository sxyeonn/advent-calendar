import {mkdir,copyFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export const publicFiles=['index.html','app.js','local-store.js','share-codec.js','share-catalog-v1.js','coupons.js','style.css','service.css','og.png','.nojekyll',
  'assets/Gaegu-Regular.ttf','assets/Gaegu-Bold.ttf','assets/Gaegu-OFL.txt','assets/Caveat.ttf','assets/Caveat-OFL.txt',
  'assets/coupon-base.svg','assets/coupon-blank.svg','assets/gift-door.svg'];
const root=fileURLToPath(new URL('../',import.meta.url));
export async function buildPages(){
  const out=resolve(root,'dist');await rm(out,{recursive:true,force:true});await mkdir(resolve(out,'assets'),{recursive:true});
  for(const name of publicFiles)await copyFile(resolve(root,name),resolve(out,name));
  console.log('GitHub Pages files prepared in dist/');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await buildPages();
