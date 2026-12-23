"""Capture the actual built product using deterministic synthetic measurements.
No mock DOM, injected layout CSS or image generation. Not a real VNA measurement."""
from pathlib import Path
import math, os, json, shutil
from playwright.sync_api import sync_playwright
from panes import open_storage

root = Path(__file__).resolve().parents[2]
build = root / "release/RF_Studio_R2_M1_preview.html"
out = root / "release/ui-preview"
out.mkdir(parents=True, exist_ok=True)
shutil.copyfile(build, out / "RF_Studio.html")
lines = ["! Synthetic amplifier example, not measured data", "# GHz S MA R 75"]
for k in range(201):
    f = .1 + k * .006
    # Touchstone order S11 S21 S12 S22
    reflection = .13 + .10 * (math.sin(k / 29) ** 2)
    gain = 10 ** ((20.0 - 1.8 * (f - .6) ** 2 + .28 * math.cos(k / 17)) / 20)
    lines.append(f"{f:.9f} {reflection:.12g} {155-2.7*k:.12g} {gain:.12g} {-360*f*2.1:.12g} .015 32 .22 {-70+1.6*k:.12g}")
fixture = ("\n".join(lines)+"\n").encode()
(out/"synthetic-amplifier.s2p").write_bytes(fixture)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM", "/usr/bin/chromium"), args=["--no-sandbox"])
    p = browser.new_page(viewport={"width":1600,"height":1050}, device_scale_factor=1, accept_downloads=True)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(build.as_uri())
    open_storage(p)
    p.locator("#file").set_input_files({"name":"synthetic-amplifier.s2p","mimeType":"application/octet-stream","buffer":fixture})
    p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    def add_plot(name, mode, param, kind="xy"):
        p.locator("#mode").select_option(mode)
        p.locator("#param").select_option(param)
        p.locator("#addPlot").click()
        card=p.locator(".plot-card").last
        card.get_by_role("button",name="加入曲線",exact=True).click()
        if kind != "xy":
            card.get_by_label("圖表類型").select_option(kind)
        card.get_by_label("圖表名稱").fill(name)
        card.get_by_label("圖表名稱").press("Tab")
        assert card.locator("svg").count()==1
        return card
    card=add_plot("Gain / S21", "db", "1,0")
    card=add_plot("Input match / S11", "db", "0,0", "smith")
    p.locator("#projectionVersion").select_option("2")
    card=add_plot("Group delay / S21", "group-delay", "1,0")
    p.locator("#navToggle").click()  # the project tree is part of the expanded rail
    p.locator("#treePlots .tree-item").nth(1).click()
    p.locator("#dataPaneToggle").click()
    p.evaluate("window.scrollTo(0,0)")
    p.screenshot(path=str(out/"01-workstation.png"),animations="disabled")
    p.locator("#treePlots .tree-item").nth(2).click()
    p.evaluate("window.scrollTo(0,0)")
    p.screenshot(path=str(out/"02-smith.png"),animations="disabled")
    p.locator("#treePlots .tree-item").first.click()
    p.locator("#overviewOptions select").select_option("2")
    p.evaluate("window.scrollTo(0,0)")
    p.screenshot(path=str(out/"03-overview.png"),full_page=True,animations="disabled")
    p.locator("#dataPaneToggle").click()
    with p.expect_download() as info:
        p.locator("#saveBinary").click()
    info.value.save_as(out/"example.rfproject")
    p.get_by_role("link",name="RF 分析",exact=True).click()
    p.locator("#analysisIndex").fill("100")
    p.locator("#analysisKind").select_option("z")
    assert p.locator("#analysisMatrix table tbody tr").count()==2
    assert "rcond" in p.locator("#analysisDiagnostics").inner_text()
    assert p.locator(".analysis-metrics strong").count()==4
    assert "Matched GT" in p.locator("#analysisGain").inner_text()
    assert "MAG" in p.locator("#analysisGain").inner_text()
    assert "Source" in p.locator("#analysisCircles").inner_text()
    assert "Load" in p.locator("#analysisCircles").inner_text()
    p.evaluate("window.scrollTo(0,0)")
    p.screenshot(path=str(out/"05-rf-analysis.png"),animations="disabled")
    with p.expect_download() as info:
        p.locator("#analysisExport").click()
    info.value.save_as(out/"sample-matrix.csv")
    p.locator("#analysisKind").select_option("abcd")
    assert p.locator("#analysisMatrix table tbody tr").count()==2
    assert "B (Ω)" in p.locator("#analysisMatrix").inner_text()
    assert "C (S)" in p.locator("#analysisMatrix").inner_text()
    with p.expect_download() as info:
        p.locator("#analysisExport").click()
    info.value.save_as(out/"sample-abcd.csv")
    import csv
    with (out/"sample-abcd.csv").open(encoding="utf-8-sig",newline="") as stream:
        rows=list(csv.DictReader(stream))
    assert [r["unit"] for r in rows]==["ratio","ohm","siemens","ratio"]
    with p.expect_download() as info:
        p.locator("#analysisSweep").click()
    info.value.save_as(out/"sweep-abcd.csv")
    with (out/"sweep-abcd.csv").open(encoding="utf-8-sig",newline="") as stream:
        sweep=list(csv.DictReader(stream))
    assert len(sweep)==201*4 and all(r["status"]=="ok" for r in sweep)
    assert sweep[0]["frequency_Hz"]=="100000000"
    with p.expect_download() as info:
        p.locator("#analysisStabilitySweep").click()
    info.value.save_as(out/"sweep-stability.csv")
    with (out/"sweep-stability.csv").open(encoding="utf-8-sig",newline="") as stream:
        assert len(list(csv.DictReader(stream)))==201
    with p.expect_download() as info:
        p.locator("#analysisTouchstone").click()
    info.value.save_as(out/"exported-amplifier.s2p")
    p.wait_for_function("!document.querySelector('main > .bar').inert")
    p.locator("#analysisIndex").fill("999999")
    assert p.locator("#analysisExport").is_disabled()
    assert p.locator("#analysisMatrix table").count()==0
    p.locator("#analysisIndex").fill("100")
    assert p.locator("#analysisExport").is_enabled()
    p.locator("#analysisPlotStability").click()
    assert p.locator(".plot-card").count()==1
    assert "Stability" in p.locator(".plot-card").inner_text()
    p.get_by_role("link",name="圖表工作區",exact=True).click()
    with p.expect_download() as info:
        p.locator("#saveBinary").click()
    info.value.save_as(out/"example-stability.rfproject")
    p.set_viewport_size({"width":390,"height":844})
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    p.evaluate("window.scrollTo(0,0)")
    p.screenshot(path=str(out/"04-mobile.png"),full_page=True,animations="disabled")
    assert not errors,errors
    browser.close()
(out/"READ_ME.txt").write_text(
    "RF Studio actual standalone build\nCommit: "+os.environ.get("GITHUB_SHA","local")+
    "\nOpen RF_Studio.html in Chrome/Edge. Open example.rfproject via the app's project-open control.\n"
    "PNG files are actual Chromium captures. All fixture data are synthetic, not VNA measurements.\n"
    "This package is a development preview, not production release or calibration certification.\n",encoding="utf-8")
print("PASS: actual standalone HTML, 5 UI screenshots, synthetic S2P and project exported")
