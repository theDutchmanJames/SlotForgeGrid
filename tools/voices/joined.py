# python joined.py: every car number in a sentence, as Grid says it (packs/<voice>-joined.*); then check.ps1 <voice>-joined 0 1 picks out of all 39
import json,numpy as np,subprocess
num=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {num} from './say.mjs';console.log(JSON.stringify([...Array(40).keys()].map(num)))"]))
for v in ('heart','emma','michael','george'):
    c=json.load(open(f'packs/{v}.json'))['clips']; b=np.memmap(f'packs/{v}.bin','<i2'); g=lambda k:np.array(b[c[k][0]:c[k][0]+c[k][1]])
    alts=[f'car {num[i].replace("-"," ")} takes the lead' for i in range(1,40)]; out=[];at=0;j=[]
    for i in range(1,40):
        a=np.concatenate([g(f'Car {i},'),np.zeros(1200,'<i2'),g('takes the lead!')]); out.append(a)
        j.append(dict(key=f'Car {i}',alt=[alts[i-1]]+[x for x in alts if x!=alts[i-1]],at=at,n=len(a))); at+=len(a)
    np.concatenate(out).astype('<i2').tofile(f'packs/{v}-joined.bin'); json.dump(j,open(f'packs/{v}-joined-check.json','w'))
