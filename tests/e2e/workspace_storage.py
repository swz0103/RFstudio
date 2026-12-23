from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import hashlib,json
from panes import open_storage
root=Path(__file__).resolve().parents[2]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root/'release')))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/RF_Studio_R2_M1_preview.html'
raw=b'# GHz S RI R 75\n1 .3 .4\n2 .1 -.2\n3 .2 .1\n'
def status(page,message):
 page.wait_for_function("(s)=>document.querySelector('#status').textContent.includes(s)",arg=message)
def export_json(page):
 with page.expect_download() as download:page.click('#saveProject')
 return json.loads(download.value.path().read_bytes())
def save(page):
 page.click('#saveWorkspace');status(page,'本機工作區保存成功')
 assert '本機工作區已保存' in page.locator('#workspaceSaveState').inner_text()
def restore(page):
 page.click('#restoreWorkspace');status(page,'本機工作區還原成功')
 assert '本機工作區已保存' in page.locator('#workspaceSaveState').inner_text()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  context=b.new_context(viewport={'width':1366,'height':1000},accept_downloads=True)
  page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);open_storage(page)
  # Start with a genuine version-2 raw library before any app storage access.
  page.evaluate("""async()=>{await new Promise((ok,fail)=>{const r=indexedDB.open('rf-studio-r2',2);r.onupgradeneeded=()=>r.result.createObjectStore('rawSources',{keyPath:'id'});r.onsuccess=()=>{r.result.close();ok()};r.onerror=()=>fail(r.error)})}""")
  blocker=context.new_page();blocker.goto(url)
  blocker.evaluate("""async()=>{window.blocker=await new Promise((ok,fail)=>{const r=indexedDB.open('rf-studio-r2',2);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})}""")
  page.click('#saved');status(page,'資料庫升級被其他視窗阻擋')
  blocker.evaluate('()=>window.blocker.close()');blocker.close()
  page.click('#saved');status(page,'已讀取清單')
  print('PASS: actual blocked v2 upgrade rejects and retry succeeds after connection closes')
  page.locator('#file').set_input_files({'name':'test.s1p','mimeType':'text/plain','buffer':raw});status(page,'已解析並保存原始檔')
  page.select_option('#mode','phase');page.click('#addPlot')
  card=page.locator('.plot-card').first;card.get_by_role('button',name='加入曲線').click()
  card.get_by_role('button',name='最大值').click()
  # The column choice appears once there is more than one chart.
  page.click('#addPlot');page.locator('#overviewOptions select').select_option('2')
  before=export_json(page);assert len(before['plots'][0]['markers'])==1 and before['view']['mode']=='phase'
  assert '未保存變更' in page.locator('#workspaceSaveState').inner_text();save(page)
  page.reload();open_storage(page);restore(page);assert export_json(page)==before
  assert hashlib.sha256(bytes(before['sources'][0]['bytes'])).hexdigest()==before['sources'][0]['id']
  print('PASS: IDB v2 upgrade, full checkpoint reload, exact original bytes, marker and view')
  # A second tab restores the same generation. First tab advances; stale tab cannot overwrite.
  other=context.new_page();other.on('pageerror',lambda e:errors.append(str(e)));other.goto(url);open_storage(other);restore(other)
  page.locator('#overviewOptions select').select_option('3');save(page);latest=export_json(page)
  other.locator('#overviewOptions select').select_option('1');other.click('#saveWorkspace');status(other,'其他視窗或工作階段變更')
  assert '未保存變更' in other.locator('#workspaceSaveState').inner_text()
  other.once('dialog',lambda dialog:dialog.accept());restore(other);assert export_json(other)==latest
  print('PASS: stale cross-tab write rejected, latest checkpoint preserved')
  # Abort a real IDB write after its put request is queued.
  # The column choice appears once there is more than one chart.
  page.click('#addPlot');page.locator('#overviewOptions select').select_option('2')
  page.evaluate("""()=>{window.originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){const r=window.originalPut.apply(this,a);if(this.name==='workspaceSnapshots')this.transaction.abort();return r}}""")
  page.click('#saveWorkspace');status(page,'本機工作區保存失敗')
  page.evaluate("()=>{IDBObjectStore.prototype.put=window.originalPut}")
  assert '未保存變更' in page.locator('#workspaceSaveState').inner_text()
  other.reload();open_storage(other);restore(other);assert export_json(other)==latest
  print('PASS: real write abort leaves previous checkpoint readable')
  # Inject quota error at the write boundary, with a real transaction (not a measured quota exhaustion).
  page.evaluate("""()=>{window.originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(this.name==='workspaceSnapshots'&&a[0].id==='current')throw new DOMException('injected quota failure','QuotaExceededError');return window.originalPut.apply(this,a)}}""")
  page.click('#saveWorkspace');status(page,'QuotaExceededError')
  page.evaluate("()=>{IDBObjectStore.prototype.put=window.originalPut}")
  other.reload();open_storage(other);restore(other);assert export_json(other)==latest
  print('PASS: injected quota error aborts both slots; current checkpoint preserved')
  # Tamper the persisted archive; restore must reject without replacing the open project.
  other.evaluate("""async()=>{await new Promise((ok,fail)=>{const r=indexedDB.open('rf-studio-r2',3);r.onsuccess=()=>{const db=r.result,tx=db.transaction('workspaceSnapshots','readwrite'),st=tx.objectStore('workspaceSnapshots'),get=st.get('current');get.onsuccess=()=>{const v=get.result;v.archive=new Blob(['invalid archive']);st.put(v)};tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>{db.close();fail(tx.error)}};r.onerror=()=>fail(r.error)})}""")
  other.click('#restoreWorkspace');status(other,'本機工作區還原失敗')
  assert export_json(other)==latest
  other.click('#saved');other.wait_for_function("document.querySelector('#savedList').options.length===1")
  assert other.locator('#savedList').input_value()==hashlib.sha256(raw).hexdigest()
  print('PASS: corrupt checkpoint rejected; live state and independent raw library preserved')
  # Previous is the first saved checkpoint (before the column count changed).
  other.once('dialog',lambda dialog:dialog.accept());other.click('#recoverWorkspace');status(other,'已復原上一版')
  assert '未保存變更' in other.locator('#workspaceSaveState').inner_text();assert export_json(other)==before
  save(other);other.reload();open_storage(other);restore(other);assert export_json(other)==before
  # Repair must not rotate the corrupted current into the previous slot.
  other.once('dialog',lambda dialog:dialog.accept());other.click('#recoverWorkspace');status(other,'已復原上一版');assert export_json(other)==before
  print('PASS: verified previous recovery, dirty state, repair, damaged current never replaces backup')
  # Force readback failure only after a real completed write. No false saved badge.
  other.locator('#overviewOptions select').select_option('3')
  proposed=export_json(other)
  other.evaluate("""()=>{window.originalGet=IDBObjectStore.prototype.get;window.originalPut=IDBObjectStore.prototype.put;window.wrote=false;IDBObjectStore.prototype.put=function(...a){const req=window.originalPut.apply(this,a);if(this.name==='workspaceSnapshots'&&a[0].id==='current')this.transaction.addEventListener('complete',()=>window.wrote=true);return req};IDBObjectStore.prototype.get=function(...a){if(this.name==='workspaceSnapshots'&&window.wrote)throw Error('injected readback failure');return window.originalGet.apply(this,a)}}""")
  other.click('#saveWorkspace');status(other,'寫入交易已完成，但讀回驗證失敗')
  assert '未保存變更' in other.locator('#workspaceSaveState').inner_text()
  other.evaluate("()=>{IDBObjectStore.prototype.get=window.originalGet;IDBObjectStore.prototype.put=window.originalPut}")
  other.once('dialog',lambda dialog:dialog.accept());restore(other);assert export_json(other)==proposed
  print('PASS: committed write with failed readback remains unacknowledged, explicit restore verifies it')
  # Guard an externally loaded project, preserving the original on cancel and save failure.
  other.locator('#overviewOptions select').select_option('2')
  dirty=export_json(other)
  candidate=json.dumps(before).encode()
  def offer():
   other.locator('#project').set_input_files({'name':'other.rfproject','mimeType':'application/json','buffer':candidate})
   other.locator('#unsavedWorkspaceDialog').wait_for()
  def unload_blocked():
   return other.evaluate("()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented}")
  assert unload_blocked()
  offer();other.locator('#unsavedWorkspaceDialog [data-action=cancel]').click();status(other,'已取消開啟專案')
  assert export_json(other)==dirty
  other.evaluate("""()=>{window.originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(this.name==='workspaceSnapshots')throw new DOMException('injected guard save failure','QuotaExceededError');return window.originalPut.apply(this,a)}}""")
  offer();other.locator('#unsavedWorkspaceDialog [data-action=save]').click();status(other,'QuotaExceededError')
  other.evaluate("()=>{IDBObjectStore.prototype.put=window.originalPut}")
  assert export_json(other)==dirty and unload_blocked()
  offer();other.locator('#unsavedWorkspaceDialog [data-action=save]').click();status(other,'專案完整性驗證通過')
  assert export_json(other)==before
  assert unload_blocked() # external file is not the local checkpoint
  other.once('dialog',lambda dialog:dialog.accept());restore(other)
  assert export_json(other)==dirty and not unload_blocked()
  print('PASS: external project cancel, failed save, verified save-before-open, unload guard and exact recovery')
  assert not errors,errors
  b.close()
finally:server.shutdown()
