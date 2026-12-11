from pathlib import Path
from playwright.sync_api import sync_playwright
from openpyxl import Workbook
import hashlib,io,zipfile,struct
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
w=Workbook();s=w.active;s.append(['x','y']);s.append([1,2]);s.append([None,None]);s.append([3,4]);b=io.BytesIO();w.save(b);original=b.getvalue()
# Deliberately invalidate the central-directory CRC for the first XML entry.
corrupt=bytearray(original);pos=corrupt.find(b'PK\x01\x02');assert pos>=0;corrupt[pos+16]^=1
with zipfile.ZipFile(io.BytesIO(original)) as z:
 out=io.BytesIO()
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as dest:
  for n in z.namelist():
   data=z.read(n)
   if n=='xl/worksheets/sheet1.xml':
    start=data.index(b'<c r="A2"');end=data.index(b'</c>',start)+4;data=data[:end]+data[start:end]+data[end:]
   dest.writestr(n,data)
 duplicate=out.getvalue()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':900});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html)
 def load(name,raw,status):
  p.locator('#file').set_input_files({'name':name,'mimeType':'application/octet-stream','buffer':raw});p.wait_for_function("document.querySelector('#status').textContent.includes("+repr(status)+")")
 load('gap.xlsx',original,'已解析');assert p.locator('#chart svg').count()==1
 # The plotted blue path must have two move commands, not a connection through the blank row.
 path=p.locator('#chart path[stroke="#315d89"]').get_attribute('d');assert path.count('M')==2,path;print('PASS: XLSX omitted/blank row retains a curve gap')
 load('crc.xlsx',bytes(corrupt),'CRC');assert p.locator('#current option').count()==1;print('PASS: invalid XLSX CRC rejected, source list unchanged')
 load('duplicate.xlsx',duplicate,'重複儲存格');assert p.locator('#current option').count()==1;print('PASS: duplicate XLSX cell rejected')
 load('gap.csv',b'x,y\n1,2\n\n3,4\n','已解析');path=p.locator('#chart path[stroke="#315d89"]').get_attribute('d');assert path.count('M')==2;print('PASS: CSV blank row remains a curve gap')
 load('bad.csv',b'x,y\n1,0x2','非數字');assert p.locator('#current option').count()==2;print('PASS: malformed numeric input rejected')
 p.screenshot(path=str(root/'release/alpha09-preview.png'),full_page=True);assert not errors,errors;print('PASS: no page exceptions');browser.close()
