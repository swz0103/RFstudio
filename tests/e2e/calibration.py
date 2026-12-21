"""RF calibration page: SOL / SOLT / de-embedding on synthetic data, download check, 加入工作區, navigation."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import cmath,hashlib,math,os
root=Path(__file__).resolve().parents[2];html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
shots=Path(os.environ.get('RF_CAL_SHOTS','')) if os.environ.get('RF_CAL_SHOTS') else None
F=[1e8+k*0.5e9 for k in range(21)]
# ---- synthetic error model and DUT (same formulation as the unit tests) ----
def e1(k):return dict(ed=complex(.05+.002*k,-.03),es=complex(-.1,.08-.001*k),er=complex(.9,-.05)*cmath.exp(-.3j*k))
def meas1(t,g):return t['ed']+t['er']*g/(1-t['es']*g)
def dut1(k):return .6*cmath.exp(-.2j*k)
def e12(k):return dict(edf=complex(.04,.01*k/20),esf=complex(-.12,.05),erf=complex(.95,.02)*cmath.exp(-.21j*k),exf=0,elf=complex(.06,-.03),etf=complex(.9,-.04)*cmath.exp(-.4j*k),
    edr=complex(-.03,.02),esr=complex(.09,.07),err=complex(.92,-.03)*cmath.exp(-.19j*k),exr=0,elr=complex(-.05,.04),etr=complex(.88,.05)*cmath.exp(-.38j*k))
def meas12(e,s):
    s11,s21,s12,s22=s;ds=s11*s22-s21*s12
    df=1-e['esf']*s11-e['elf']*s22+e['esf']*e['elf']*ds;dr=1-e['esr']*s22-e['elr']*s11+e['esr']*e['elr']*ds
    return [e['edf']+e['erf']*(s11-e['elf']*ds)/df,e['exf']+e['etf']*s21/df,e['exr']+e['etr']*s12/dr,e['edr']+e['err']*(s22-e['elr']*ds)/dr]
def dut2(k):t=.8*cmath.exp(-.15j*k)*complex(1,-.12);return [complex(.1,.05*math.sin(k)),t,t,complex(-.07,.02)]
def ts(rows,freqs=F):return ('# Hz S RI R 50\n'+''.join(' '.join([repr(f)]+[f'{v.real!r} {v.imag!r}' for v in row])+'\n' for f,row in zip(freqs,rows))).encode()
def s1(g,freqs=F):return ts([[meas1(e1(k),g(k))] for k in range(len(freqs))],freqs)
def s2(s):return ts([meas12(e12(k),s(k)) for k in range(len(F))])
def refl(g):return lambda k:[g,0,0,g]
def parse(raw):
    rows=[];n=None
    for line in raw.decode().splitlines():
        line=line.split('!')[0].strip()
        if not line or line.startswith('#'):continue
        v=[float(x) for x in line.split()];rows.append((v[0],[complex(v[i],v[i+1]) for i in range(1,len(v),2)]))
    return rows
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1600,'height':960},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept());p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html)
    p.wait_for_function("!document.querySelector('main > .bar').inert")
    page=p.locator('#calibrationPage');status=p.locator('#calStatus')
    assert not page.is_visible()
    p.locator('.work-nav a[href="#calibrationPage"]').click();assert page.is_visible();assert not p.locator('#plotWorkspace').is_visible()
    assert p.locator('.work-nav a[aria-current="location"]').get_attribute('href')=='#calibrationPage'
    # Only the four areas: options, uploads, schematic, results.
    assert p.evaluate("document.getElementById('calibrationPage').children.length")==3 and page.locator('.cal-card').count()==4
    def up(label,name,raw):
        page.get_by_label(f'上傳 {label}',exact=True).set_input_files({'name':name,'mimeType':'application/octet-stream','buffer':raw});page.locator('.cal-slot').filter(has_text=name).wait_for()
    def done():p.wait_for_function("document.querySelector('#calStatus').dataset.state==='ok'");return status.inner_text()
    def dl():
        with p.expect_download() as d:p.locator('#calDownload').click()
        return d.value.suggested_filename,d.value.path().read_bytes()
    # ---------- SOL ----------
    assert '尚缺' in status.inner_text() and p.locator('#calDownload').is_disabled()
    if shots:p.screenshot(path=str(shots/'cal-empty.png'))
    up('Short','short.s1p',s1(lambda k:-1));up('Open','open.s1p',s1(lambda k:1))
    assert page.locator('.cal-slot[data-slot=short][data-state=ok]').count()==1 and 'short.s1p' in page.locator('.cal-slot[data-slot=short]').inner_text()
    assert page.locator('.cal-svg .cal-std.done[data-slot=short]').count()==1
    # Grid mismatch is named, then fixed.
    up('Load','load.s1p',s1(lambda k:0,[f*1.001 for f in F]));up('待測物','dut.s1p',s1(dut1))
    p.wait_for_function("document.querySelector('#calStatus').dataset.state==='error'");assert '頻率格點不符' in status.inner_text() and 'load.s1p' in status.inner_text(),status.inner_text()
    up('Load','load.s1p',s1(lambda k:0));assert '校正完成' in done()
    name,raw=dl();assert name=='dut_SOL.s1p',name;rows=parse(raw);assert len(rows)==len(F)
    for k,(f,v) in enumerate(rows):assert abs(f-F[k])<1e-3 and abs(v[0]-dut1(k))<1e-8,(k,v[0],dut1(k))
    assert page.locator('#calPlot svg').count()==1
    # Wrong port count is flagged on the slot itself.
    up('待測物','bad.s2p',s2(dut2));assert page.locator('.cal-slot[data-slot=dut][data-state=error]').count()==1;assert status.get_attribute('data-state')=='error'
    up('待測物','dut.s1p',s1(dut1));done()
    # 加入工作區 → an ordinary workspace source.
    p.locator('#calAddWorkspace').click();p.wait_for_function("document.querySelector('#calStatus').textContent.includes('已加入工作區')")
    assert 'dut_SOL.s1p' in p.locator('#current').inner_text()
    print('PASS: SOL recovers the DUT, grid mismatch named, wrong port count flagged, download and 加入工作區',flush=True)
    # ---------- SOLT ----------
    page.get_by_text('SOLT 雙埠',exact=True).click();assert page.locator('.cal-slot').count()==6 and '尚缺' in status.inner_text()
    up('Short','short.s2p',s2(refl(-1)));up('Open','open.s2p',s2(refl(1)));up('Load','load.s2p',s2(refl(0)));up('Thru','thru.s2p',s2(lambda k:[0,1,1,0]))
    if shots:p.locator('.cal-slot-row[data-slot=thru]').hover();p.screenshot(path=str(shots/'cal-solt.png'))
    up('待測物','amp.s2p',s2(dut2));done()
    name,raw=dl();assert name=='amp_SOLT.s2p',name
    for k,(f,v) in enumerate(parse(raw)):
        d=dut2(k);assert max(abs(v[i]-d[i]) for i in range(4))<1e-8,(k,v,d)
    # Custom standard coefficients change the result; returning to ideal restores it.
    page.get_by_label('標準件定義').select_option('custom');page.get_by_label('Thru 延遲 (ps)').fill('20');page.get_by_label('Thru 延遲 (ps)').press('Tab');done()
    _,raw2=dl();assert abs(parse(raw2)[20][1][1]-dut2(20)[1])>1e-3
    page.get_by_label('標準件定義').select_option('ideal');done();_,raw3=dl();assert abs(parse(raw3)[20][1][1]-dut2(20)[1])<1e-8
    p.locator('#calAddWorkspace').click();p.wait_for_function("document.querySelector('#calStatus').textContent.includes('已加入工作區')");assert 'amp_SOLT.s2p' in p.locator('#current').inner_text()
    if shots:p.screenshot(path=str(shots/'cal-solt-done.png'))
    print('PASS: SOLT 12-term recovers all four S-parameters, custom thru delay, 加入工作區',flush=True)
    # ---------- De-embedding (fixture A only, one-port measurement) ----------
    page.get_by_text('去嵌入',exact=True).click()
    A=[complex(.08,-.02),.93*cmath.exp(-.25j*0),.93,complex(-.06,.05)]
    def fa(k):t=.93*cmath.exp(-.25j*k);return [complex(.08,-.02),t,t,complex(-.06,.05)]
    def m1(k):a=fa(k);g=dut1(k);return a[0]+a[1]*a[2]*g/(1-a[3]*g)
    up('夾具 A','fixA.s2p',ts([fa(k) for k in range(len(F))]));up('量測（含夾具）','meas.s1p',ts([[m1(k)] for k in range(len(F))]));done()
    if shots:p.screenshot(path=str(shots/'cal-deembed.png'))
    name,raw=dl();assert name=='meas_deembed.s1p'
    for k,(f,v) in enumerate(parse(raw)):assert abs(v[0]-dut1(k))<1e-8
    print('PASS: one-port de-embedding behind fixture A',flush=True)
    # ---------- Navigation: ribbon command, back to the workspace ----------
    p.locator('.work-nav a[href="#plotWorkspace"]').click();assert not page.is_visible() and p.locator('#plotWorkspace').is_visible()
    p.get_by_role('tab',name='資料').click();p.locator('#dataTools').get_by_role('button',name='RF 校正').click();assert page.is_visible()
    assert page.locator('.cal-slot[data-slot=fixtureA][data-state=ok]').count()==1,'files survive page switches'
    p.get_by_role('tab',name='常用').click();p.locator('#addPlot').click();assert not page.is_visible() and p.locator('#plotWorkspace').is_visible()
    assert not errors,errors
    print('PASS: rail and ribbon navigation, state kept, Home commands return to the workspace',flush=True)
    browser.close()
