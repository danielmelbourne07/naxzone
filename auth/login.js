import { projectUrl, publishableKey, teamMailOnly } from './config.js'
import { workspace } from './workspace.js?v=2'

// Keine Kontooberfläche ohne gültige öffentliche Projektkonfiguration.
if (/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(projectUrl) &&
    /^sb_publishable_[\w-]{12,}$/.test(publishableKey)) {
  const { AuthClient } = await import('./supabase.js')
  const auth = new AuthClient({
    url: projectUrl + '/auth/v1',
    headers: { apikey: publishableKey },
    storageKey: 'nax-' + new URL(projectUrl).hostname,
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false
  })
  await setup(auth)
}

async function setup(auth) {
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = new URL('./login.css?v=private2', import.meta.url)
  document.head.append(css)
  const entry = document.querySelector('#nax-login')
  const trigger = document.querySelector('#account-button')
  const dialog = document.createElement('dialog')
  dialog.id = 'nax-auth'
  dialog.setAttribute('aria-labelledby','nax-title')
  document.body.append(dialog)
  const avatars = ['🐸','🦊','🐧','🐱','🐰','🐨']
  const animals = ['Frosch','Fuchs','Pinguin','Katze','Hase','Koala']
  const titles = {login:'Anmelden', signup:'Konto erstellen', profile:'Mein Profil',
    forgot:'Passwort vergessen?', reset:'Neues Passwort', sent:'Prüfe dein Postfach'}
  const actions = {login:'Anmelden', signup:'Konto erstellen', profile:'Profil speichern',
    forgot:'Link anfordern', reset:'Passwort speichern'}
  const errors = {
    invalid_credentials:'E-Mail oder Passwort stimmt nicht.',
    email_not_confirmed:'Bestätige zuerst deine E-Mail-Adresse. Prüfe auch den Spam-Ordner.',
    weak_password:'Wähle ein längeres Passwort mit Buchstaben, Zahlen und Sonderzeichen.',
    same_password:'Bitte wähle ein anderes Passwort.',
    user_already_exists:'Bitte melde dich an oder setze dein Passwort zurück.',
    email_address_invalid:'Überprüfe deine E-Mail-Adresse.',
    signup_disabled:'Die Registrierung ist aktuell geschlossen.',
    email_address_not_authorized:'Der E-Mail-Versand ist für diese Adresse noch nicht verfügbar.'
  }
  const root = location.origin + '/'
  let user = null
  let mode
  let busy = false
  const privateArea=workspace(auth,{login:entry,profile:dialog,trigger,changed(available){
    const link=dialog.querySelector('[data-to="private"]')
    if(link) link.hidden=!available
  }})
  const nameOf = u => typeof u?.user_metadata?.display_name === 'string' ?
    u.user_metadata.display_name.slice(0,24) : ''
  const avatarOf = u => avatars.includes(u?.user_metadata?.avatar) ? u.user_metadata.avatar : avatars[0]
  function update(u) {
    privateArea.identify(u)
    user = u
    entry.querySelector('span').textContent = u ? (nameOf(u) || 'Mein Profil') : 'Anmelden'
    trigger.classList.toggle('signed',!!u)
    entry.classList.toggle('signed',!!u)
  }
  function option(target, text, style='') {
    return '<button class="option '+style+'" type="button" data-to="'+target+'">'+text+'</button>'
  }
  function show(view, message='', email='') {
    mode = view
    const register = mode === 'signup'
    const profile = mode === 'profile'
    const login = mode === 'login'
    const password = register || mode === 'reset'
    const players = avatars.map((item,i) => `<label><input type="radio" name="avatar"
      value="${item}" aria-label="${animals[i]}" ${item===avatarOf(user)?'checked':''}><span>${item}</span></label>`).join('')
    dialog.innerHTML = `
      <header><strong>NAX</strong><button class="icon" type="button" aria-label="Schließen" data-to="close">×</button></header>
      <h2 id="nax-title">${titles[mode]}</h2>
      <p role="status"></p>
      <form method="dialog">
        ${register || profile ? `<label>Spielername<input name="nickname" required autocomplete="nickname" minlength="2" maxlength="24"></label>
          <fieldset><legend>Deine Spielfigur</legend><div>${players}</div></fieldset>` : ''}
        ${login || register || mode==='forgot' ? '<label>E-Mail<input name="email" required type="email" autocomplete="username" autocapitalize="none" spellcheck="false"></label>' : ''}
        ${login || password ? `<label>${mode==='reset'?'Neues Passwort':'Passwort'}<input name="password" required type="password"
          autocomplete="${login?'current':'new'}-password" ${login?'':'minlength="10" placeholder="Mindestens 10 Zeichen"'}></label>` : ''}
        ${login ? option('forgot','Passwort vergessen?','forgot') : ''}
        <p role="alert"></p>
        ${actions[mode] ? '<button type="submit" class="pill">'+actions[mode]+'</button>' : ''}
        ${profile ? option('private','Mein Bereich','private') : ''}
        ${login ? option('signup','Konto erstellen') : profile ? option('logout','Abmelden') :
          mode==='reset' ? '' : option('login','Zur Anmeldung')}
      </form>`
    const form = dialog.querySelector('form')
    if(profile) form.querySelector('[data-to="private"]').hidden=!privateArea.available
    if(teamMailOnly && (register || mode==='forgot')) {
      const info = document.createElement('p')
      info.textContent = 'Testphase · Nur das NAX-Team kann momentan E-Mails erhalten. Kostenlose Spiele funktionieren auch ohne Konto.'
      form.before(info)
    }
    dialog.querySelector('[role=status]').textContent = message || (profile ? user?.email :
      mode==='forgot' ? 'Öffne den Link aus der E-Mail im selben Browser, um dein Passwort zu ändern.' : '')
    if(form.elements.nickname) form.elements.nickname.value = nameOf(user)
    if(form.elements.email) form.elements.email.value = email
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop=0
    form.onsubmit = event => {
      event.preventDefault()
      const fields = Object.fromEntries(new FormData(form))
      if(fields.nickname !== undefined && fields.nickname.trim().length<2) {
        dialog.querySelector('[role=alert]').textContent='Dein Spielername braucht mindestens zwei Zeichen.'
        return
      }
      run(mode,fields)
    }
  }
  async function run(action,fields={}) {
    if (busy) return
    busy = true
    const target = dialog.querySelector('[role=alert]')
    target.textContent=''
    dialog.setAttribute('aria-busy','true')
    dialog.querySelectorAll('button').forEach(b=>b.disabled=true)
    const email = fields.email?.trim()
    const password = fields.password
    const data = {display_name:fields.nickname?.trim(),avatar:fields.avatar}
    try {
      let result
      switch (action) {
        case 'login': result = await auth.signInWithPassword({email,password}); break
        case 'signup': result = await auth.signUp({email,password,options:{data,emailRedirectTo:root}}); break
        case 'forgot': result = await auth.resetPasswordForEmail(email,{redirectTo:root}); break
        case 'reset': result = await auth.updateUser({password}); break
        case 'profile': result = await auth.updateUser({data}); break
        case 'logout': result = await auth.signOut({scope:'local'}); break
        default: return
      }
      if(result.error) throw result.error
      if(action==='logout') { update(null); dialog.close(); return }
      if(action==='forgot' || (action==='signup' && !result.data.session)) {
        show('sent', action==='forgot' ? 'Falls ein Konto existiert, erhältst du einen Link. Öffne ihn in diesem Browser.' :
          'Prüfe deine E-Mails und öffne den Bestätigungslink in diesem Browser. Falls du schon ein Konto hast, melde dich an.')
        return
      }
      update(result.data.user)
      if(action==='login') dialog.close()
      else show('profile',action==='reset'?'Passwort geändert.':action==='profile'?'Profil gespeichert.':'Willkommen bei NAX!')
    } catch(error) {
      target.textContent = errors[error.code] || (error.status===429 ?
        'Zu viele Versuche. Bitte warte ein paar Minuten.' : 'Das hat nicht geklappt. Prüfe deine Verbindung und versuche es erneut.')
    } finally {
      busy=false
      dialog.removeAttribute('aria-busy')
      dialog.querySelectorAll('button').forEach(b=>b.disabled=false)
    }
  }
  dialog.addEventListener('cancel',e=>{ if (busy) e.preventDefault() })
  dialog.onclose = () => { if(!dialog.open) {dialog.replaceChildren(); if(!document.querySelector('#nax-space[open]')) trigger.focus({preventScroll:true})} }
  dialog.onclick = event => {
    const to = event.target.closest('[data-to]')?.dataset.to
    if(!to || busy) return
    if(to==='close') dialog.close()
    else if(to==='private') privateArea.open()
    else if(to==='logout') run('logout')
    else show(to,'',dialog.querySelector('[name=email]')?.value)
  }
  entry.onclick = () => {
    if (dialog.open || busy) return
    show(user ? 'profile':'login')
  }
  auth.onAuthStateChange((event,session)=>{
    const prior = user?.id
    update(session?.user || null)
    if(dialog.open && !busy && prior !== user?.id && event!=='INITIAL_SESSION') dialog.close()
  })
  const directLogin = location.hash==='#login'
  const privateLogin = ['#privat','#einrichten'].includes(location.hash)
  const params = new URLSearchParams(location.search)
  const code = params.get('code')
  const linkError = params.has('error_description') || new URLSearchParams(location.hash.slice(1)).has('error_description')
  if(code || linkError || directLogin || privateLogin) {
    history.replaceState(null,'',location.pathname)
  }
  const {data} = await auth.getSession()
  update(data.session?.user || null)
  entry.hidden = false
  if(code || linkError) {
    try {
      if(!code) throw new Error()
      const result = await auth.exchangeCodeForSession(code)
      if(result.error) throw result.error
      update(result.data.user)
      if (result.data.redirectType==='recovery') show('reset')
      else show('profile','Deine E-Mail-Adresse ist bestätigt.')
    } catch {
      show(user?'profile':'login','Link abgelaufen oder in einem anderen Browser geöffnet. Melde dich an oder fordere einen neuen Link an.')
    }
  } else if(directLogin||(privateLogin&&!user)) entry.click()
  window.addEventListener('hashchange',()=>{if(location.hash==='#login') entry.click()})
}
