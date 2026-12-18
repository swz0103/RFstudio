"""OSLT browser operation on pinned externally characterized coax standards.
The residual is independently reconstructed against the actual SnP, never a
synthetic response or a claim of instrument uncertainty."""
import hashlib,json,os,tempfile,urllib.request,urllib.parse
from pathlib import Path
import numpy as np
import skrf as rf
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
REV='0141813e80e4376f3129e9cd9efb169f536cc944'
FILES={'open':('open(f)_101165.s1p','df0b62dd407c24cf167f39791b75c488bcdc56dd'),
 'short':('short(f)_101180.s1p','a94ed915f2fe98e5546f951f63b71252b28ee3de'),
 'load':('match(f)_101170.s1p','27dd4b4bec611629c2fcf46490fef436565ec41b'),
 'thru':('Thru(ff)_101504.s2p','643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6')}
def model(q,f):
 o=q['offset'];p=q['parametersSI'];z=q['referenceZ0'];t=o['delayPs']*1e-12;w=2*np.pi*f
 if t:
  R=o['lossGohmPerS']*1e9*t*np.sqrt(f/1e9);series=R+1j*w*(t*o['offsetZ0']+R/w);shunt=1j*w*t/o['offsetZ0']
  g=np.sqrt(series*shunt);zc=np.sqrt(series/shunt);A=np.cosh(g);B=zc/z*np.sinh(g);C=z/zc*np.sinh(g)
 else:
  A=np.ones(len(f),complex);B=np.zeros(len(f),complex);C=B.copy()
 if q['kind']=='thru':
  den=2*A+B+C;s=np.empty((len(f),2,2),complex);s[:,0,0]=s[:,1,1]=(B-C)/den;s[:,0,1]=s[:,1,0]=2/den;return s
 if q['kind']=='load':
  v=complex(p['loadRealOhm'],p['loadImagOhm']);r=(v-z)/(v+z)
 else:
  prefix='C' if q['kind']=='open' else 'L';v=np.polynomial.polynomial.polyval(f,[p[prefix+str(i)] for i in range(4)])
  u=1j*w*v*(z if prefix=='C' else 1/z);r=(1-u)/(1+u) if prefix=='C' else (u-1)/(1+u)
 vi=A*(1+r)+B*(1-r);ii=C*(1+r)+A*(1-r)
 return ((vi-ii)/(vi+ii))[:,None,None]
with tempfile.TemporaryDirectory() as tmp:
 files={};nets={}
 for kind,(name,sha) in FILES.items():
  url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'+urllib.parse.quote(name)
  with urllib.request.urlopen(url,timeout=60) as response: data=response.read(2*1024*1024+1)
  assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
  path=Path(tmp)/name;path.write_bytes(data);files[kind]=path;nets[kind]=rf.Network(str(path))
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None)
  page=browser.new_page(accept_downloads=True);page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
  page.locator('#file').set_input_files([str(p) for p in files.values()])
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert",timeout=60000)
  page.get_by_role('link',name='RF 分析',exact=True).click()
  for kind,path in files.items():
   field=page.locator('#kitBatch'+kind)
   ids=field.locator('option').evaluate_all('(items)=>items.map(o=>[o.value,o.textContent])')
   value=next(v for v,label in ids if path.name in label)
   field.select_option(value)
  page.locator('#kitBatchSelectedBand').check();page.locator('#kitBatchMin').fill('0.1');page.locator('#kitBatchMax').fill('6')
  page.locator('#kitBatchDirect').click(timeout=60000)
  page.wait_for_function("!document.querySelector('#kitBatchExport').disabled",timeout=120000)
  assert page.locator('#kitBatchResults tbody tr').count()==4
  with page.expect_download() as d: page.locator('#kitBatchExport').click()
  result=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
  assert not result['characterizedStandardConfirmed'] and not result['extrapolationAllowed']
  assert result['independentPhysicalValidation']=='NOT_ESTABLISHED'
  assert result['minHz']==1e8 and result['maxHz']==6e9 and result['tolerance']==.01
  common=set.intersection(*(set(n.f[(n.f>=1e8)&(n.f<=6e9)]) for n in nets.values()));assert result['commonPoints']==len(common)>=12
  cases=[]
  for row in result['results']:
   assert 'summary' in row,row
   q=row['summary'];n=nets[row['kind']];ix=(n.f>=1e8)&(n.f<=6e9);f=n.f[ix]
   actual=float(np.max(np.abs(model(q,f)-n.s[ix])))
   assert q['points']==len(f) and abs(actual-q['maxError'])<1e-8 and q['accepted']==(actual<=.01)
   cases.append(dict(kind=row['kind'],points=len(f),independent_max_error=actual,reported=q['maxError'],accepted=q['accepted']))
  assert result['accepted']==all(c['accepted'] for c in cases)
  page.locator('#kitBatchResults tbody tr').first.get_by_role('button',name='檢視／調整').click()
  assert page.locator('#kitKind').input_value()=='open'
  assert not page.locator('#kitKnown').is_checked()
  assert page.locator('[data-kit-tune="Offset Delay"]').count()==1
  page.locator('#kitBatchMax').fill('5')
  assert page.locator('#kitBatchExport').is_disabled()
  browser.close()
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
 evidence=dict(dataset='pinned characterized coax standards OSLT direct browser',common_points=len(common),cases=cases,physical_qualification='NOT_ESTABLISHED')
 (out/'kit-batch-browser.json').write_text(json.dumps(evidence,indent=2))
 print(json.dumps(evidence),flush=True)
