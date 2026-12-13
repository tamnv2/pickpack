"""Browser-local cross-tab Launcher simulation; entirely synthetic."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
root=Path(__file__).resolve().parents[1]/'dist'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
  ctx=browser.new_context(viewport={'width':1440,'height':900})
  office=ctx.new_page();errors=[];office.on('pageerror',lambda e:errors.append(str(e)))
  office.goto(base+'/index.html')
  office.locator('#demo-user').fill('superadmin');office.locator('#demo-password').fill('1');office.locator('#login-form button[type=submit]').click()
  office.wait_for_url('**/app.html?view=dashboard*')
  office.evaluate("""()=>{let r={people:[{id:'101',name:'Test 1'},{id:'102',name:'Test 2'}],assets:[{id:'PDA-1',type:'PDA',serial:'MT90-TEST001',condition:'Tốt',state:'Có sử dụng'},{id:'PDA-2',type:'PDA',serial:'MT90-TEST002',condition:'Hư hỏng',state:'Không sử dụng'}],shifts:[],labor:[],minutes:[],pda:[],pdaDevices:[],shiftDeletions:[]};localStorage.setItem('pickpack1291_office_records_v094',JSON.stringify(r));dispatchEvent(new StorageEvent('storage',{key:'pickpack1291_office_records_v094'}))}""")
  office.locator('a.nav-main[href*="view=pda"]').click()
  expect(office.locator('[data-pda-mode=return]')).to_have_attribute('aria-pressed','true')
  expect(office.locator('.pda-current-table tbody tr')).to_have_count(2)
  with office.expect_popup() as opened: office.locator('#launcher-simulator-link').click()
  launcher=opened.value;launcher.on('pageerror',lambda e:errors.append(str(e)))
  expect(launcher.locator('.launcher-locked')).to_have_count(6)
  def send(page,serial,staff):
   page.locator('#launcher-serial').fill(serial);page.locator('#launcher-staff').fill(staff);page.locator('#launcher-demo-form button[type=submit]').click()
  send(launcher,'TEST001','101');expect(launcher.locator('#launcher-message')).to_contain_text('Không tìm thấy PDA')
  send(launcher,'MT90-TEST001','BAD');expect(launcher.locator('#launcher-message')).to_contain_text('Không tìm thấy mã nhân viên')
  send(launcher,'MT90-TEST002','101');expect(launcher.locator('#launcher-message')).to_contain_text('không đủ điều kiện')
  send(launcher,'MT90-TEST001','101');expect(launcher.locator('#launcher-message')).to_contain_text('Đã mượn PDA-1')
  expect(launcher.locator('.launcher-locked')).to_have_count(3)
  expect(office.locator('.pda-current-table tbody tr').first).to_contain_text('Đang mượn')
  expect(office.locator('.table-panel tbody tr')).to_have_count(1)
  duplicate=ctx.new_page();duplicate.goto(base+'/app.html?view=pda&launcher=1');send(duplicate,'MT90-TEST001','102')
  expect(duplicate.locator('#launcher-message')).to_contain_text('Không được mượn trùng')
  expect(duplicate.locator('.launcher-locked')).to_have_count(6)
  duplicate.close()
  launcher.reload();expect(launcher.locator('.launcher-locked')).to_have_count(3)
  launcher.locator('#launcher-offline').check()
  expect(office.locator('.pda-current-table tbody tr').first).to_contain_text('Mất kết nối')
  office.locator('#pda-device-code').fill('MT90-TEST001')
  office.locator('#pda-scan-form button[type=submit]').click()
  expect(office.locator('.scan-outcome')).to_contain_text('Đã trả PDA-1')
  expect(office.locator('.pda-current-table tbody tr').first).to_contain_text('Chờ PDA xác nhận')
  expect(launcher.locator('.launcher-locked')).to_have_count(3)
  expect(office.locator('.pda-current-table tbody tr').first).to_have_attribute('data-pda-state','RETURN_PENDING')
  expect(office.locator('.pda-current-table tbody tr').first).to_contain_text('Test 1')
  office.locator('a.nav-main[href*="view=assets"]').click()
  expect(office.locator('.asset-dashboard')).to_contain_text('Chờ PDA xác nhận')
  expect(office.locator('.module-table tbody tr').filter(has_text='MT90-TEST001')).to_contain_text('Chờ PDA xác nhận')
  office.locator('a.nav-main[href*="view=pda"]').click()
  office.locator('[data-pda-mode=borrow]').click();office.locator('#pda-staff-code').fill('102');office.locator('#pda-device-code').fill('MT90-TEST001');office.locator('#pda-scan-form button[type=submit]').click()
  expect(office.locator('.scan-outcome')).to_contain_text('chưa xác nhận kết thúc phiên')
  launcher.locator('#launcher-offline').uncheck();expect(launcher.locator('#launcher-message')).to_contain_text('Phiên Launcher đã kết thúc')
  expect(launcher.locator('.launcher-locked')).to_have_count(6)
  expect(office.locator('.pda-current-table tbody tr').first).to_contain_text('Sẵn sàng')
  send(launcher,'MT90-TEST001','102');expect(launcher.locator('#launcher-message')).to_contain_text('Đã mượn PDA-1')
  expect(office.locator('.table-panel tbody tr')).to_have_count(2)
  office.locator('[data-pda-mode=return]').click();office.locator('#pda-device-code').fill('MT90-TEST001');office.locator('#pda-scan-form button[type=submit]').click()
  expect(launcher.locator('#launcher-message')).to_contain_text('Phiên Launcher đã kết thúc')
  expect(office.locator('.pda-current-table tbody tr').first).to_contain_text('Sẵn sàng')
  assert not errors,errors
  browser.close()
 print('LAUNCHER_SIMULATOR_PASS: cross-tab exact serial, duplicate, offline return/ACK, reload and next session')
finally:server.shutdown();server.server_close()
