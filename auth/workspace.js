import {fillApps} from './private-apps.js?v=2'
import {projectUrl,publishableKey} from './config.js'

// NAX may show this entry only after a live, row-authorized read.
// No user address, role list, activation credential or private content ships with the site.
export function workspace(auth,{login,profile,trigger,changed}){
  const setupFlag='nax-setup-request'
  const lock='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10" width="15" height="11" rx="2.4"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>'
  const link=document.createElement('button')
  link.id='nax-personal'
  link.setAttribute('aria-haspopup','dialog')
  link.innerHTML=lock+'Mein Bereich'
  link.onclick=()=>check('open')
  const layer=document.createElement('dialog')
  layer.id='nax-space'
  layer.setAttribute('aria-labelledby','nax-heading')
  let user=null,version=0,attempt=0,timer,available=false,view=''
  let intent=route()
  function route(){
    if(location.hash==='#einrichten'){
      // Only remember the request during email confirmation, never a code.
      try{localStorage.setItem(setupFlag,String(Date.now()))}catch{}
      return 'setup'
    }
    if(location.hash==='#privat')return 'open'
    if(new URLSearchParams(location.search).has('code')){
      try{if(Date.now()-Number(localStorage.getItem(setupFlag))<3600000)return 'setup'}catch{}
    }
    return ''
  }
  function displayEntry(enabled){
    available=enabled
    if(enabled&&!link.isConnected)login.after(link)
    if(!enabled)link.remove()
    changed(enabled)
  }
  function clearSetup(){
    try{localStorage.removeItem(setupFlag)}catch{}
  }
  function close(){
    attempt++
    if(view==='setup')clearSetup()
    view=''
    layer.close()
    layer.replaceChildren()
    layer.remove()
    if(!profile.open)trigger.focus({preventScroll:true})
  }
  layer.oncancel=e=>{
    e.preventDefault()
    if(!layer.querySelector('.private-frame'))close()
  }
  function show(screen,markup){
    if(profile.open)profile.close()
    layer.className='mode-'+screen
    view=screen
    layer.innerHTML=markup
    layer.querySelector('[data-leave]').onclick=close
    if(!layer.isConnected)document.body.append(layer)
    if(!layer.open)layer.showModal()
    layer.querySelector('input, [data-leave]').focus({preventScroll:true})
  }
  function showRoom(title){
    clearSetup()
    const account=user.id
    show('area','<div class="private-room"><header><strong>NAX</strong><button data-leave><span aria-hidden="true">←</span> Zurück zu NAX</button></header>'+
      '<div class="private-hub"><div class="private-badge">'+lock+'Nur für dich</div><h1 id="nax-heading"></h1>'+
      '<div class="private-list"></div><p role="status">Anwendungen werden geladen …</p>'+
      '<button data-reload hidden>Erneut versuchen</button></div></div>')
    layer.querySelector('h1').textContent=title
    layer.querySelector('[data-reload]').onclick=()=>check('open')
    fillApps({
      room:layer.querySelector('.private-room'), account,
      read:path=>request(account,path),
      leave:()=>check('open'),
      denied:()=>{displayEntry(false);close()}
    })
  }
  async function request(uid,path,activation){
    const {data:{session},error}=await auth.getSession()
    if(error||!session||session.user.id!==uid||user?.id!==uid)throw Error('session')
    const controller=new AbortController()
    const stop=setTimeout(()=>controller.abort(),path.includes('package_gzip')?60000:15000)
    try{
      const response=await fetch(projectUrl+'/rest/v1/'+path,{
        cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
        method:activation?'POST':'GET',signal:controller.signal,
        headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token,
          ...(activation?{'Content-Type':'application/json'}:{})},
        body:activation?JSON.stringify({activation}):undefined
      })
      if(response.status===401||response.status===403)throw Error('session')
      if(!response.ok)throw Error('network')
      return await response.json()
    }finally{clearTimeout(stop)}
  }
  function setup(uid){
    show('setup','<form><h2 id="nax-heading">Bereich freischalten</h2>'+
      '<p>Dein privater Bereich wird einmalig mit diesem Konto verbunden.</p>'+
      '<strong class="mail"></strong><label>Freischaltcode<input type="password" name="code" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="90"></label>'+
      '<p role="alert"></p><button class="pill" type="submit">Freischalten</button><button type="button" data-leave>Abbrechen</button></form>')
    layer.querySelector('.mail').textContent=user.email
    const form=layer.querySelector('form'),alert=form.querySelector('[role=alert]'),submit=form.querySelector('[type=submit]')
    form.onsubmit=async e=>{
      e.preventDefault()
      if(submit.disabled)return
      const activation=form.elements.code.value.trim().toLowerCase().replace(/^nax-/,'').replace(/[-\s]/g,'')
      if(!/^[0-9a-f]{40}$/.test(activation)){
        alert.textContent='Kopiere den vollständigen Freischaltcode.'
        return
      }
      form.elements.code.value=''
      alert.textContent=''
      submit.disabled=true
      submit.textContent='Wird geprüft …'
      const before=version
      try{
        const allowed=await request(uid,'rpc/nax_activate',activation)
        if(before!==version)return
        if(allowed===true){
          clearSetup()
          await check(form.isConnected?'open':'')
        }else if(form.isConnected)alert.textContent='Dieser Code ist ungültig oder wurde bereits verwendet.'
      }catch{
        alert.textContent='Verbindung fehlgeschlagen. Öffne die Einrichtung erneut.'
      }finally{
        submit.disabled=false
        submit.textContent='Freischalten'
      }
    }
  }
  function issue(action){
    show('retry','<h2 id="nax-heading">Verbindung unterbrochen</h2><p>Der Zugriff konnte nicht geprüft werden.</p>'+
      '<button class="pill">Erneut versuchen</button><button data-leave>Zurück zu NAX</button>')
    layer.querySelector('.pill').onclick=()=>check(action)
  }
  async function check(action='',background=false){
    if(!user)return
    const uid=user.id,n=++attempt
    if(view==='area'&&!background)layer.classList.add('shield')
    try{
      const result=await request(uid,'nax_private_area?select=title&limit=1')
      if(n!==attempt||uid!==user?.id)return
      const title=result[0]?.title
      displayEntry(!!title)
      if(action)intent=''
      if(title){
        if(action)showRoom(title)
        else if(view==='area'&&!document.hidden)layer.classList.remove('shield')
      }else if(action==='setup')setup(uid)
      else if(layer.open)close()
    }catch(error){
      if(n!==attempt)return
      displayEntry(false)
      if(error.message==='session'){
        if(layer.open)close()
      }else if(action||view==='area')issue(action||'open')
    }
  }
  function identify(next){
    const id=next?.id,prior=user?.id
    user=next
    if(id===prior)return
    version++
    attempt++
    clearTimeout(timer)
    displayEntry(false)
    if(layer.open)close()
    if(prior)intent=''
    // Keep async Auth operations outside the auth change callback.
    if(id)timer=setTimeout(()=>check(intent),0)
  }
  trigger.addEventListener('click',()=>{if(user&&!available&&!layer.open)check(intent)})
  window.addEventListener('hashchange',()=>{
    const action=route()
    if(!action)return
    history.replaceState(null,'',location.pathname)
    intent=action
    if(!user)login.click()
    else check(action)
  })
  window.addEventListener('pagehide',()=>{if(layer.open)close();displayEntry(false)})
  window.addEventListener('pageshow',e=>{if(e.persisted&&user)check()})
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&view==='area')layer.classList.add('shield')
    else if(!document.hidden&&user&&(!view||view==='area'))check(intent)
  })
  // Revalidate even when a tab stays in the foreground for a long session.
  setInterval(()=>{
    if(!document.hidden&&view==='area'&&user&&!layer.classList.contains('shield'))check('',true)
  },60000)
  return {identify,open:()=>check('open'),get available(){return available}}
}
