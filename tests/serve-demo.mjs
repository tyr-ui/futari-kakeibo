// Isolated static fixture server. No authentication or live Firebase endpoints.
import {createServer} from 'node:http';
import {createReadStream,statSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
const root=resolve('public');
const fixtures=new Map([
  ['/__fixture/account-balance-batch.html',resolve('experiments/account-balance-batch-demo.html')],
  ['/__fixture/account-balance-batch-demo.mjs',resolve('experiments/account-balance-batch-demo.mjs')],
  ['/__fixture/experiments/account-balance-batch-review.mjs',resolve('experiments/account-balance-batch-review.mjs')],
  ['/__fixture/experiments/account-balance-ledger-adapter.mjs',resolve('experiments/account-balance-ledger-adapter.mjs')],
  ['/__fixture/account-balance.html',resolve('experiments/account-balance-demo.html')],
  ['/__fixture/account-balance-demo.mjs',resolve('experiments/account-balance-demo.mjs')],
  ['/__fixture/experiments/account-balance-estimate.mjs',resolve('experiments/account-balance-estimate.mjs')],
  ['/public/account-balance-estimate.mjs',resolve('public/account-balance-estimate.mjs')],
  ['/public/account-balance-ledger-adapter.mjs',resolve('public/account-balance-ledger-adapter.mjs')],
  ['/__fixture/public/account-balance-estimate.mjs',resolve('public/account-balance-estimate.mjs')],
  ['/__fixture/public/account-balance-ledger-adapter.mjs',resolve('public/account-balance-ledger-adapter.mjs')],
  ['/public/account-balance-batch-review.mjs',resolve('public/account-balance-batch-review.mjs')],
  ['/__fixture/public/account-balance-batch-review.mjs',resolve('public/account-balance-batch-review.mjs')],
  ['/__fixture/fixed-cost-restore.html',resolve('experiments/fixed-cost-restore-demo.html')],
  ['/__fixture/fixed-cost-restore-demo.mjs',resolve('experiments/fixed-cost-restore-demo.mjs')],
  ['/__fixture/fixed-cost-restore-preview.mjs',resolve('experiments/fixed-cost-restore-preview.mjs')],
  ['/__fixture/experiments/annual-fixed-costs.mjs',resolve('experiments/annual-fixed-costs.mjs')],
  ['/__fixture/public/annual-fixed-costs.mjs',resolve('public/annual-fixed-costs.mjs')],
  ['/public/fixed-cost-restore-preview.mjs',resolve('public/fixed-cost-restore-preview.mjs')],
  ['/__fixture/public/core.mjs',resolve('public/core.mjs')]
]);
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
createServer((req,res)=>{
  try{
    const path=new URL(req.url,'http://127.0.0.1:4178').pathname;
    const fixture=fixtures.get(path);
    const file=fixture??resolve(root,'.'+(path==='/'?'/index.html':decodeURIComponent(path)));
    if((!fixture&&!file.startsWith(root+sep))||!statSync(file).isFile()){res.writeHead(404).end();return}
    res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    createReadStream(file).pipe(res);
  }catch{res.writeHead(404).end()}
}).listen(4178,'127.0.0.1');
