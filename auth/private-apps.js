// The public site contains only a launcher. Both the catalogue and payload
// require an owner-authorized read. Only run a build pinned by this release.
const approved = new Set(['ecc5848886f18af8d35a0ba05c6f1439ef8e57f37e6a776f9a36c401ff020563'])
const bytes = value => Uint8Array.from(atob(value), c => c.charCodeAt(0))

async function unpack({package_gzip, build_sha256, local_key}) {
  if (!approved.has(build_sha256)) throw Error('release')
  const stream = new Blob([bytes(package_gzip)]).stream().pipeThrough(new DecompressionStream('gzip'))
  const documentBytes = await new Response(stream).arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', documentBytes))
  if (Array.from(digest, b=>b.toString(16).padStart(2,'0')).join('') !== build_sha256) throw Error('integrity')
  const key = await crypto.subtle.importKey('raw', bytes(local_key), 'AES-GCM', false, ['encrypt','decrypt'])
  return {html:new TextDecoder().decode(documentBytes), key}
}

export async function fillApps({room,account,read,leave,denied}) {
  const status=room.querySelector('[role=status]')
  const list=room.querySelector('.private-list')
  const retry=room.querySelector('[data-reload]')
  function failed(error) {
    if(!room.isConnected)return
    if(error.message==='session'){denied();return}
    status.textContent='Laden fehlgeschlagen. Prüfe deine Verbindung oder lade die Seite neu.'
    retry.hidden=false
  }
  async function launch(item,button){
    if(list.inert)return
    list.inert=true
    button.setAttribute('aria-busy','true')
    status.textContent='Wird geöffnet …'
    try{
      const [data]=await read('nax_private_apps?select=package_gzip,build_sha256,local_key&slug=eq.'+encodeURIComponent(item.slug)+'&limit=1')
      if(!room.isConnected)return
      if(!data){denied();return}
      const {html,key}=await unpack(data)
      if(!room.isConnected)return
      const frame=document.createElement('iframe')
      frame.title=item.title
      frame.allowFullscreen=true
      frame.referrerPolicy='no-referrer'
      frame.className='private-frame'
      // Never put keys into the DOM, storage, URL, or document source.
      frame.openPrivateApp=()=>{
        delete frame.openPrivateApp
        return {account,key,leave:()=>{if(frame.isConnected)leave()}}
      }
      const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src data: blob:; base-uri 'self'; form-action 'none'"><meta name="referrer" content="no-referrer">`
      frame.srcdoc=html.replace('<head>','<head>'+policy)
      frame.onload=()=>{
        if(!frame.isConnected)return
        frame.focus()
        // A blocked browser storage API should never trap the user in the frame.
        const doc=frame.contentDocument
        const root=doc?.getElementById('root')
        const check=()=>{
          if(root?.querySelector('main'))return
          if(!root?.firstElementChild)return
          const back=doc.createElement('button')
          back.textContent='Zurück zu Mein Bereich'
          back.onclick=leave
          doc.body.append(back)
        }
        if(root&&!root.firstElementChild){
          const watcher=new MutationObserver(()=>{watcher.disconnect();check()})
          watcher.observe(root,{childList:true})
        }else check()
      }
      room.parentElement.replaceChildren(frame)
    }catch(error){failed(error)}
    finally{list.inert=false;button.removeAttribute('aria-busy')}
  }
  try{
    const apps=await read('nax_private_apps?select=slug,title,summary&order=title.asc')
    if(!room.isConnected)return
    status.textContent=apps.length?'Projekte bleiben verschlüsselt in diesem Browser.':'Noch keine Anwendungen verfügbar.'
    for(const app of apps){
      const button=document.createElement('button')
      button.className='private-item'
      button.innerHTML='<span class="private-symbol"><svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor"><path d="M7 8L24 15L8 25" fill="none" stroke="currentColor" stroke-width="2.5"/><rect x="1" y="2" width="11" height="11" rx="3"/><rect x="20" y="10" width="11" height="11" rx="3"/><rect x="2" y="20" width="10" height="10" rx="3"/></svg></span><span><strong></strong><small></small></span><span class="launch-text">Öffnen <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></span>'
      button.querySelector('strong').textContent=app.title
      button.querySelector('small').textContent=app.summary
      button.onclick=()=>launch(app,button)
      list.append(button)
    }
  }catch(error){failed(error)}
}
