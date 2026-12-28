from playwright.sync_api import sync_playwright
import datetime,os,time
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
 p=b.new_context(viewport={'width':1366,'height':780},timezone_id='America/Detroit').new_page()
 p.set_default_timeout(3500)
 errors=[]
 p.on('pageerror',lambda e:errors.append(e))
 url='http://127.0.0.1:8799'
 api=url+'/api/'
 assert p.request.get(api+'state').status==401
 assert p.request.get(api+'dashboard').json()['cases']==[]
 p.goto(url)
 p.wait_for_selector('#status-text:text("Connected")')
 dash=p.context.new_page();dash.goto(url);dash.wait_for_selector('#status-text:text("Connected")')
 p.click('text=Case Management')
 p.fill('input[type=password]','wrong');p.click('text=Unlock');p.wait_for_selector('#unlockError:text("Incorrect")')
 p.fill('input[type=password]',open(".dev.vars").read().strip().split("=",1)[1]);p.click('text=Unlock')
 p.wait_for_selector('.quick')
 state=lambda:p.evaluate("fetch('/api/state').then(r=>r.json())")
 def saved():
  p.wait_for_function('document.querySelector("#sync")?.textContent.includes("All changes saved")')
 def code(c):p.click('[data-code="'+c+'"]')
 def val(i):return p.locator('.draft td:nth-child('+str(i)+') input').first.input_value()
 def assign():
  p.locator('.assign button').first.click();saved()
 year=p.evaluate('today().slice(2,4)')
 code('SC');assert val(1)=='SC'+year+'-1' and val(2)=='Pediatric'
 p.fill('.draft td:nth-child(3) input','12/15/2025');assert val(1)=='SC25-1'
 p.fill('.draft td:first-child input','SC25-41');assign()
 code('SC');assert val(1)=='SC'+year+'-1'
 p.fill('.draft td:nth-child(3) input','12/16/2025');assert val(1)=='SC25-42'
 p.fill('.draft td:first-child input','sc25-41');p.wait_for_selector('td.error:visible')
 p.keyboard.press('Escape')
 start=time.time();code('BKI');assign();print('two clicks incl. local save',round(time.time()-start,3))
 n='BKI'+year+'-1'
 dash.wait_for_selector('#pending-tbody:has-text("'+n+'")',timeout=3000)
 p.reload();p.wait_for_selector('.quick')
 p.click('td:nth-child(4) button');p.click('td:nth-child(5) button');saved()
 assert all(state()['cases'][0][k] for k in ['receipt','flow'])
 p.fill('td:nth-child(6) input','02/30/2026');p.wait_for_selector('td.error:visible')
 p.keyboard.press('Escape')
 p.click('td:nth-child(6) button');saved()
 assert state()['cases'][0]['signout']
 p.click('[data-filter=completed]');p.fill('#search',n);assert p.locator('tbody tr:visible').count()==1
 p.fill('#search','');p.click('[data-filter=pending]')
 p.click('.addtype');p.fill('#typeForm input','XY');p.select_option('#typeForm select','Pediatric');p.click('#typeForm .primary')
 p.wait_for_selector('.draft');assert val(2)=='Pediatric';assign()
 p.click('#settingsLink');p.locator("#targets input").first.fill("4");p.click('#targets .primary');p.wait_for_selector('#msg:text("Settings saved")')
 assert state()['targets']['receipt']==4
 p.locator('.grid form input').first.fill('Dr. Test');p.locator('.grid form .primary').first.click();p.wait_for_timeout(240)
 p.locator('button:text("Deactivate")').first.click();p.wait_for_timeout(280)
 assert state()['staff'][0]['active']==0 and state()['staff'][0]['name']=='Dr. Test'
 p.click('#casesLink');p.wait_for_selector('.quick')
 code('BH');assert p.locator('.draft .assign button').count()==1;assign()
 record=state()['cases'][0]
 def post(r):return p.request.post(api+'case',headers={'Origin':url,'Cookie':'bm_session='+p.context.cookies()[0]['value']},data=r).status
 assert post({**record,'age':'Pediatric'})==400
 assert post({**record,'id':None})==409
 assert post(record)==200 and post(record)==409
 p.reload();p.wait_for_selector('.quick')
 p.route('**/api/case',lambda route:route.abort())
 p.click('td:nth-child(4) button');p.wait_for_selector('td.error:visible');p.unroute('**/api/case')
 p.click('td button:text("Save")');saved()
 assert state()['cases'][0]['receipt']
 # Save an unassigned case, update assignment and clear it.
 code('BG')
 p.locator('.draft button:text-is("Save")').click();saved()
 assert state()['cases'][0]['staff'] is None
 p.locator('tbody tr:visible').first.locator('select').select_option('2');saved()
 assert state()['cases'][0]['staff']==2
 p.locator('tbody tr:visible').first.locator('select').select_option('');saved()
 assert state()['cases'][0]['staff'] is None
 # PASTE
 p.click('[data-code=SC]')
 p.locator('.draft td:first-child input').evaluate("""x=>{const d=new DataTransfer();d.setData('text/plain','SC25-301\\tPediatric\\t12/14/25\\t\\t\\t\\tDr. Schultz\\nBKI25-99\\tAdult\\t12/12/25\\t\\t\\t\\tDr. Schultz');x.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}""")
 p.click('button:text("Save pasted rows")');saved()
 assert {'SC25-301','BKI25-99'} <= {r['number'] for r in state()['cases']}
 p.click('#dashboardLink');p.wait_for_selector('#status-text:text("Connected")');p.click('text=Case Management');p.wait_for_selector('#login:visible')
 assert p.request.get(api+'state').status==401
 assert not errors,errors
 print('All workflow checks passed')
 # Compare the original renderer against the D1 adapter with identical inputs.
 import json
 from pathlib import Path
 old=p.context.new_page()
 new=p.context.new_page()
 fixture={'staff':[{'id':1,'name':'Dr. Schultz','active':1},{'id':2,'name':'Dr. Dewar','active':1}], 'targets':{'receipt':1,'flow':2,'signout':3},'cases':[]}
 csv=['case_number,category,accession,receipt,flow_date,signout,pathologist']
 for i in range(458):
  now=datetime.date.today()
  dt=lambda j:(now-datetime.timedelta(days=j)).isoformat()
  case=dict(id=i+1,number=('SC' if i%2 else 'BKI')+dt(i%75) [2:4]+'-'+str(i+1),age='Pediatric' if i%2 else 'Adult',staff=1+i%2,accession=dt(i%75),receipt=dt(i%75) if i%3 else '',flow=dt(max(0,i%75-1)) if i%4 else '',signout=dt(max(0,i%75-10)) if i%6 else '',v=1)
  fixture['cases'].append(case)
  csv.append(','.join([case['number'],case['age']]+[datetime.date.fromisoformat(case[k]).strftime('%m/%d/%Y') if case[k] else '' for k in ['accession','receipt','flow','signout']]+[fixture['staff'][i%2]['name']]))
 old.route('**/*',lambda route:route.fulfill(content_type='text/html',body=Path(os.getenv("ORIGINAL","../original")).read_text()) if route.request.url==url+'/original' else route.fulfill(body='\n'.join(csv),headers={'Access-Control-Allow-Origin':'*'}))
 new.route('**/api/dashboard',lambda route:route.fulfill(json=fixture))
 old.goto(url+'/original');new.goto(url)
 for page in [old,new]:page.wait_for_selector('#status-text:text("Connected")')
 for interval,path in [('30','all'),('90','Dr. Dewar'),('this_month','Dr. Schultz'),('last_month','all')]:
  for page in [old,new]:
   page.select_option('#date-range',interval);page.select_option('#pathologist-filter',path)
  assert old.locator('#dashboard-grid').inner_html()==new.locator('#dashboard-grid').inner_html(),interval
 print('Identical dashboard HTML in four filter combinations, 458 synthetic rows')
 new.route('**/api/state',lambda route:route.fulfill(json={**fixture,'types':[{'prefix':'SC','age':'Pediatric'},{'prefix':'BKI','age':'Adult'}]}))
 start=time.time();new.goto(url+'/manage');new.wait_for_selector('.quick')
 print('458-row render (s)',round(time.time()-start,3))
 new.click('[data-filter=all]');start=time.time();new.fill('#search','BKI');assert new.locator('tbody tr:visible').count()==229
 print('Search and count (s)',round(time.time()-start,3))
