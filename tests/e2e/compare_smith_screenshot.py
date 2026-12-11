"""Visual comparison of actual renderer output from compare-smith-axis.cjs.
SVGs are embedded as separate images to avoid shared SVG mask/clip ID collisions.
The lower row is a magnified crop of the same SVGs, not a redrawn chart.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64
root=Path(__file__).resolve().parents[2];release=root/'release'
images=[(label,base64.b64encode((release/f).read_bytes()).decode()) for label,f in [('Alpha 0.24 — 修正前','alpha24-smith-before.svg'),('Alpha 0.25 — 修正後','alpha25-smith-after.svg')]]
html='''<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;padding:24px;background:#edf3f9;color:#173c60;font:16px Arial,"Microsoft JhengHei",sans-serif}h1{font-size:23px;margin:0 0 8px}p{margin:0 0 16px;color:#526b83;font-size:14px}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px}.panel{background:#fff;border:1px solid #c6d5e4;border-radius:8px;padding:12px;min-width:0}h2{font-size:17px;margin:0 0 8px}.whole{width:440px;height:440px;overflow:hidden;position:relative;margin:0 auto}.whole img{position:absolute;width:900px;height:520px;left:-230px;top:-35px}.detail{width:100%;height:130px;overflow:hidden;position:relative;border:1px solid #cbd9e6;background:white;margin-top:8px}.detail img{position:absolute;width:1440px;height:832px;left:calc(50% - 720px);top:-343px}.small{font-size:13px;font-weight:bold;margin:8px 0 0}</style><h1>Smith Chart 中央刻度定位修正</h1><p>相同 Z＋Y 格線、相同合成 S11 數據與畫布尺寸；下方為同一張實際 SVG 的局部放大。</p><div class="grid">'''
for label,img in images:
    src=f'data:image/svg+xml;base64,{img}'
    html+=f'<section class="panel"><h2>{label}</h2><div class="whole"><img src="{src}"></div><div class="small">中央實軸刻度放大</div><div class="detail"><img src="{src}"></div></section>'
html+='</div>'
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(viewport={'width':1450,'height':750},device_scale_factor=2);p.set_content(html);p.evaluate('Promise.all([...document.images].map(x=>x.decode()))');p.screenshot(path=str(release/'alpha25-smith-comparison.png'),full_page=True);b.close()
