"""Independent scikit-rf one-port holdout validation, public tiered calibration."""
import csv,hashlib,io,json,os,subprocess,tempfile,urllib.request,sys
from playwright.sync_api import sync_playwright
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]
REV="bae3832d6b31a3da8bb7320656670517dcc2edc6"
BASE="doc/source/examples/metrology/oneport_tiered_calibration/tier1/"
FILES=[
 ("ideals/short.s1p","0b230cac38454466bbffc5ee63bc87ec1c3ce8b1"),
 ("ideals/load.s1p","2eb8639360baf8c3522cdd061b3d64ec2479a26d"),
 ("ideals/ro.s1p","ca65170a44e30eb0d721a1d659221a7c0fad5697"),
 ("measured/short.s1p","144df594e0acb15ee3e4974e9d14aa404a651eb1"),
 ("measured/load.s1p","8fe24e44c60a789296647b72593e781fc815593f"),
 ("measured/ro.s1p","0725c2db6d780b3966612ba94500a46f83ab7a53"),
 ("measured/ds.s1p","e34017fbefa2f57def59e33068448def04fa1d9a"),
 ("ideals/ds.s1p","935797ea0d120a2b2567efc23d891955dbde657e"),
]
def c(v):return complex(v["re"],v["im"])
with tempfile.TemporaryDirectory() as tmp:
    paths=[];hashes={}
    for i,(name,sha) in enumerate(FILES):
        with urllib.request.urlopen("https://raw.githubusercontent.com/scikit-rf/scikit-rf/"+REV+"/"+BASE+name,timeout=40) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==sha
        path=Path(tmp)/f"{i}.s1p";path.write_bytes(data);paths.append(str(path));hashes[name]=hashlib.sha256(data).hexdigest()
    n=[rf.Network(p) for p in paths]
    cal=rf.OnePort(ideals=n[:3],measured=n[3:6]);cal.run()
    expected=cal.apply_cal(n[6]).s[:,0,0]
    rows=json.loads(subprocess.check_output(["node",str(ROOT/"tests/reference/reference_one_port_cli.cjs"),*paths[:7]],cwd=ROOT))
    assert len(rows)==len(expected) and all(r["status"]=="ok" for r in rows),[r for r in rows if r["status"]!="ok"][:3]
    assert np.array_equal([r["frequencyHz"] for r in rows],n[6].f)
    actual=np.array([c(r["corrected"]) for r in rows])
    np.testing.assert_allclose(actual,expected,rtol=1e-8,atol=1e-10)
    terms={}
    for key,ref in [("directivity","directivity"),("sourceMatch","source match"),("reflectionTracking","reflection tracking")]:
        values=np.array([c(r["solution"]["terms"][key]) for r in rows]);target=cal.coefs[ref]
        np.testing.assert_allclose(values,target,rtol=1e-8,atol=1e-10)
        terms[key]=float(np.max(np.abs(values-target)))
    sys.path.insert(0,str(ROOT/'tests/reference'))
    from calibration_wave_reference import mobius_solve,mobius_correct
    from calibration_libvna_reference import solve_one
    wave_terms=[mobius_solve(np.array([v.s[i,0,0] for v in n[:3]]),np.array([v.s[i,0,0] for v in n[3:6]])) for i in range(len(rows))]
    wave=np.array([mobius_correct(n[6].s[i,0,0],t) for i,t in enumerate(wave_terms)])
    np.testing.assert_allclose(actual,wave,rtol=1e-8,atol=1e-10)
    wave_term_error={key:float(np.max(np.abs(np.array([c(q['solution']['terms'][key]) for q in rows])-np.array([t[key] for t in wave_terms])))) for key in ('directivity','sourceMatch','reflectionTracking')}
    for key in wave_term_error: np.testing.assert_allclose([c(q['solution']['terms'][key]) for q in rows],[t[key] for t in wave_terms],rtol=1e-8,atol=1e-10)
    # The independent nominal delay-short standard is not used in the solve.
    # Deviation from nominal is reported, not conflated with algorithm error.
    result={"public_one_port_holdout":"tier1/measured/ds.s1p","points":len(rows),"start_Hz":n[6].f[0],"end_Hz":n[6].f[-1],"max_corrected_reference_error":float(np.max(np.abs(actual-expected))),"max_nominal_holdout_deviation":float(np.max(np.abs(actual-n[7].s[:,0,0]))),"max_term_error":terms,"sha256":hashes,"reference":rf.__version__}
    z0=float(n[6].z0[0,0].real)
    assert all(np.all(v.z0==z0) for v in n[:7])
    lib=solve_one(n[6].f,[v.s[:,0,0] for v in n[:3]],[v.s[:,0,0] for v in n[3:6]],n[6].s[:,0,0],z0)
    np.testing.assert_allclose(actual,lib,rtol=1e-8,atol=1e-10)
    result['libvna_version']='0.2.5'
    result['libvna_max_corrected_error']=float(np.max(np.abs(actual-lib)))
    result['independent_svd_max_corrected_error']=float(np.max(np.abs(actual-wave)))
    result['independent_svd_max_term_error']=wave_term_error
    # Actual browser import and explicit role selection, independent withheld DUT.
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
        page=browser.new_page(accept_downloads=True);errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto((ROOT/"release/RF_Studio_R2_M1_preview.html").as_uri())
        page.locator("#file").set_input_files(paths[:7])
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        page.get_by_role("link",name="RF 分析",exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click()
        selectors=["solKnownShort","solKnownLoad","solKnownOpen","solMeasuredShort","solMeasuredLoad","solMeasuredOpen","solDut"]
        for key,(name,_) in zip(selectors,FILES):
            page.locator("#"+key).select_option(hashes[name])
        def download(button):
            try:
                with page.expect_download() as info:
                    page.locator("#"+button).click()
            except Exception as error:
                raise AssertionError((button,page.locator("#solStatus").text_content(),page.locator("#status").text_content())) from error
            data=Path(info.value.path()).read_bytes()
            page.wait_for_function("!document.querySelector('main > .bar').inert")
            return data
        csv_bytes=download("solCsv")
        assert "重新求解校正係數" in page.locator("#solStatus").text_content()
        report=list(csv.DictReader(io.StringIO(csv_bytes.decode("utf-8-sig"))))
        assert len(report)==len(expected) and all(q["status"]=="ok" for q in report)
        assert np.array_equal([float(q["frequency_Hz"]) for q in report],n[6].f)
        assert all(q["dut_sha256"]==hashes[FILES[6][0]] for q in report)
        observed=np.array([complex(float(q["corrected_real"]),float(q["corrected_imag"])) for q in report])
        np.testing.assert_array_equal(observed,actual)
        assert download("solCsv")==csv_bytes
        assert "重用校正係數" in page.locator("#solStatus").text_content()
        comparison=download("solCompare");assert download("solCompare")==comparison
        compared=list(csv.DictReader(io.StringIO(comparison.decode("utf-8-sig"))))
        np.testing.assert_array_equal([float(q["frequency_Hz"]) for q in compared],n[6].f)
        np.testing.assert_allclose([complex(float(q["measured_real"]),float(q["measured_imag"])) for q in compared],n[6].s[:,0,0],rtol=1e-10,atol=1e-12)
        np.testing.assert_array_equal([complex(float(q["corrected_real"]),float(q["corrected_imag"])) for q in compared],actual)
        np.testing.assert_allclose([float(q["corrected_magnitude"]) for q in compared],np.abs(actual),rtol=1e-12,atol=1e-14)
        snp=download("solTouchstone");assert download("solTouchstone")==snp
        assert "重用校正係數" in page.locator("#solStatus").text_content()
        # Changing a standard role must invalidate the cache; switching back
        # before the next export must still force a fresh solve.
        page.locator("#solKnownShort").select_option(hashes[FILES[1][0]])
        page.locator("#solKnownShort").select_option(hashes[FILES[0][0]])
        assert download("solCsv")==csv_bytes
        assert "重新求解校正係數" in page.locator("#solStatus").text_content()
        out=Path(tmp)/"corrected.s1p";out.write_bytes(snp)
        corrected=rf.Network(str(out))
        np.testing.assert_array_equal(corrected.f,n[6].f)
        np.testing.assert_array_equal(corrected.s[:,0,0],actual)
        page.get_by_text("非理想標準模型 S1P 產生器",exact=True).click()
        page.locator("#solModelKind").select_option("open")
        page.locator("#solModelC").fill("0.15")
        page.locator("#solModelDelay").fill("25")
        page.locator("#solModelLoss").fill("0.2")
        model_bytes=download("solModelExport")
        model_path=Path(tmp)/"model.s1p";model_path.write_bytes(model_bytes)
        model=rf.Network(str(model_path))
        y=1j*2*np.pi*n[6].f*0.15e-12*n[6].z0[:,0].real
        theory=(1-y)/(1+y)*np.exp(-1j*4*np.pi*n[6].f*25e-12)*10**(-0.2/10)
        np.testing.assert_array_equal(model.f,n[6].f)
        np.testing.assert_allclose(model.s[:,0,0],theory,rtol=1e-10,atol=1e-12)
        assert download("solModelExport")==model_bytes
        # Importing an unrelated additional one-port source must not discard
        # the coefficients tied to the six committed standard snapshots.
        page.locator("#file").set_input_files(paths[7])
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        page.get_by_role("link",name="RF 分析",exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click()
        page.locator("#solDut").select_option(hashes[FILES[6][0]])
        assert download("solCsv")==csv_bytes
        assert "重用校正係數" in page.locator("#solStatus").text_content()
        # Reusing a solve input as holdout must be rejected before export.
        page.locator('#solDut').select_option(hashes[FILES[3][0]])
        page.locator('#solCsv').click()
        page.wait_for_function("document.querySelector('#solStatus').textContent.includes('不同來源')")
        assert not errors,errors
        page.close()
        # Separate browser context to isolate download policy and SOL state.
        page=browser.new_page(accept_downloads=True);page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
        page.locator('#file').set_input_files(paths[:2])
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        page.get_by_role('link',name='RF 分析',exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click()
        # Actual public known S1P standards -> paired reflect S2P -> read back.
        page.locator('#pcbPort1').select_option(hashes[FILES[0][0]])
        page.locator('#pcbPort2').select_option(hashes[FILES[1][0]])
        try:
            with page.expect_download() as info:page.locator('#pcbPairExport').click()
        except Exception as error:
            raise AssertionError(('PCB pair',page.locator('#pcbStatus').text_content(),page.locator('#status').text_content(),page.locator('#pcbPort1').input_value(),page.locator('#pcbPort2').input_value())) from error
        pair_file=Path(tmp)/'paired-reflect.s2p';pair_file.write_bytes(Path(info.value.path()).read_bytes())
        page.wait_for_function("!document.querySelector('main > .bar').inert")
        pair=rf.Network(str(pair_file));np.testing.assert_array_equal(pair.f,n[0].f)
        np.testing.assert_array_equal(pair.s[:,0,0],n[0].s[:,0,0]);np.testing.assert_array_equal(pair.s[:,1,1],n[1].s[:,0,0])
        np.testing.assert_array_equal(pair.s[:,0,1],0);np.testing.assert_array_equal(pair.s[:,1,0],0)
        assert not errors,errors
        browser.close()
        result["browser_corrected_reference_error"]=float(np.max(np.abs(observed-expected)))
        result["browser_csv_s1p_byte_exact"]=True
    print(json.dumps(result),flush=True)
