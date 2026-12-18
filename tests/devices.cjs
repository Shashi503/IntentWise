const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 const sub=crypto.randomUUID()
 const emailAddress=sub+'@example.test'
 const seed=await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key",{
 method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({requestUri:'http://localhost',postBody:new URLSearchParams({providerId:'google.com',id_token:JSON.stringify({sub,email:emailAddress,email_verified:true})}).toString(),returnSecureToken:true})})
 assert.ok(seed.ok)
 const start=async(width)=>{
 const p=await browser.newPage({viewport:{width,height:820},isMobile:width<520})
 p.setDefaultTimeout(7000)
 p.on('pageerror',e=>console.error('PAGE',e.message))

 await p.goto('http://127.0.0.1:5183/')
 await p.locator('.account-trigger').waitFor()
 return p
 }
 const button=(p,name)=>p.getByRole('button',{name,exact:true})
 const sign=async(p)=>{
 await p.locator('.account-trigger').click()
 const [popup]=await Promise.all([p.waitForEvent('popup'),button(p,'Sign in with Google').click()])
 await popup.waitForLoadState()
 assert.equal(new URL(popup.url()).hostname,'127.0.0.1')
 const email=popup.getByText(emailAddress,{exact:true})
 await email.click()
 await p.getByText('Synced',{exact:true}).last().waitFor()
 }
 const close=p=>button(p,'Close account').click()
 const add=async(p,item,text)=>{const f=p.getByPlaceholder(item,{exact:true}).first();await f.fill(text);await f.press('Enter')}
 const addBlock=async(p,intent)=>{
 await button(p,'New time block').click()
 await p.getByPlaceholder("Where are you right now?").fill("Test")
 await p.getByPlaceholder(/What do you intend/).fill(intent)
 await p.locator('.save').click()
 }
 try{
 const a=await start(1280)
 const b=await start(360)
 await add(a,'New category','Local category')
 await add(a,'Add to Local category','Local task')
 await addBlock(a,'Local block')
 await sign(a)
 await button(a,'Copy to my account').click()
 await close(a)
 await sign(b)
 await close(b)
 await b.locator('.block h3').getByText('Local block').waitFor()
 await button(b,'Board').click()
 await b.getByText('Local task',{exact:true}).waitFor()
 console.log('Account, guest copy and remote block + task passed')
 await add(b,'Add to Local category','Phone task')
 await a.getByText('Phone task',{exact:true}).waitFor()
 await button(b,'Timeline').click()
 await addBlock(b,'Phone block')
 await a.locator('.block h3').getByText('Phone block').waitFor()
 console.log('Two-way sync passed')
 await b.context().setOffline(true)
 await b.locator('.account-trigger[title=Offline]').waitFor({state:'attached'})
 await button(b,'Board').click()
 await add(b,'Add to Local category','Made offline')
 await add(a,'Add to Local category','Made online')
 await b.context().setOffline(false)
 await b.getByText('Made online',{exact:true}).waitFor({timeout:18000})
 await a.getByText('Made offline',{exact:true}).waitFor()
 console.log('Reconnect passed')
 await b.locator('.account-trigger[title=Synced]').click()
 const backup={format:"intentwise-1",categories:[{id:"apk",name:"From APK"}],tasks:[],blocks:[]}
 const picker=b.locator('input[type=file]')
 await picker.setInputFiles({name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(backup))})
 await button(b,"Confirm import").click()
 await a.getByText("From APK",{exact:false}).first().waitFor()
 await b.locator('.account-trigger[title=Synced]').waitFor({state:'attached'})
 console.log("Android backup import and sync passed")

 await button(b,'Sign out').click()
 await b.getByText('Begin with an intent.').waitFor()
 assert.equal(await b.getByText('Phone task').count(),0)
 await a.locator('.account-trigger').click()
 await button(a,'Sign out').click()
 await button(a,'Account and backups').waitFor()
 await a.locator('.block h3').getByText('Local block').waitFor()
 assert.equal(await a.getByText('Phone task').count(),0)
 console.log('Sign-out and guest isolation passed')
 for(const width of [320,360,390,820,821,960,1024,1400]){
 await a.setViewportSize({width,height:800})
 const w=await a.evaluate(()=>[document.body.scrollWidth,document.querySelector('.account-trigger').getBoundingClientRect().right])
 assert.ok(w.every(n=>n<=width), 'layout overflow at ' + width)
 }
 }
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
