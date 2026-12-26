"""Essai du site dans un vrai moteur, avant ou après publication : ouverture sur téléphone et sur ordinateur, relief réellement dessiné,
descentes dans plusieurs stations, enchaînement de pistes et de remontées, regard, noms et plan, tunnel, enregistrement d'un domaine, réouverture sans réseau, position simulée."""
import os, sys, tempfile, time
from playwright.sync_api import sync_playwright

URL = os.environ.get('SITE', 'https://mastermiko.github.io/carte-alpes/')
MOTEUR = sys.argv[1]
GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
PRET = "!!(window.M && M.frame > 0 && document.querySelector('#hls') && M.morceaux.length)"
FIGER = "M.dprMax=M.dpr=.5;M.R.setPixelRatio(.5);M.resize();M.arret=true;0"


def attendre(p, test, temps):
    """Interroge la page sans passer par eval, que sa politique de sécurité interdit."""
    fin = time.time() + temps
    while time.time() < fin:
        try:
            if p.evaluate(test):
                return
        except Exception:
            pass
        p.wait_for_timeout(500)
    raise TimeoutError(test[:60])


def ouvrir(c, u, erreurs, temps=150):
    p = c.new_page()
    p.on('pageerror', lambda e: erreurs.append(str(e)[:200]))
    p.on('console', lambda m: erreurs.append(m.text[:200]) if m.type == 'error' else None)
    t = time.time()
    p.goto(u, timeout=temps * 1000)
    try:
        attendre(p, PRET, temps)
    except TimeoutError:
        gl = p.evaluate("(()=>{const g=document.createElement('canvas').getContext('webgl2');return g?String(g.getParameter(g.RENDERER))+' textures '+g.getParameter(g.MAX_TEXTURE_SIZE):'WebGL 2 absent'})()")
        sys.exit(f"échec : la carte ne s'ouvre pas ; message : {p.evaluate('document.querySelector(\"#etat\")?.textContent')} ; images : {p.evaluate('window.M && M.frame')} ; {gl} ; erreurs : {erreurs}")
    p.evaluate(FIGER)
    p.wait_for_timeout(2500)
    return p, round(time.time() - t, 1)


def rendu(p, n=30):
    for _ in range(n):
        if p.evaluate("(()=>{if(M.fly){Object.assign(M.goal,M.fly.b);M.fly=null;M.apres=null}Object.assign(M.cur,M.goal);M.dessiner(.016);return M.manque})()") == 0 and _ > 2:
            return 0
        p.wait_for_timeout(400)
    return p.evaluate('M.manque')


def graphisme(p):
    """Programmes graphiques valides, et 16 images au plus par programme : limite des iPhone, que le navigateur d'essai dépasse."""
    return p.evaluate("""(()=>{const gl=M.R.getContext(),S=[gl.SAMPLER_2D,gl.SAMPLER_3D,gl.INT_SAMPLER_2D];let x=0,ko=0;for(const q of M.R.info.programs){const g=q.program,s=gl.getShaderSource(q.fragmentShader);if(!gl.getProgramParameter(g,gl.LINK_STATUS))ko++;
      let k=0;for(let i=0;i<gl.getProgramParameter(g,gl.ACTIVE_UNIFORMS);i++){const u=gl.getActiveUniform(g,i);if(S.includes(u.type)&&s.split(new RegExp('\\\\b'+u.name+'\\\\b')).length>2)k+=u.size}x=Math.max(x,k)}return {programmes:M.R.info.programs.length,ko,images:x,erreur:gl.getError()}})()""")


def part_relief(p):
    """Part de l'écran qui change quand on retire le relief : proche de zéro si la montagne n'est pas dessinée."""
    return p.evaluate("""(()=>{const g=M.R.getContext(),c=g.canvas,n=c.width*c.height*4,A=new Uint8Array(n),B=new Uint8Array(n),l=X=>{M.dessiner(0);g.bindFramebuffer(g.FRAMEBUFFER,null);g.readPixels(0,0,c.width,c.height,g.RGBA,g.UNSIGNED_BYTE,X)};
      l(A);matT.visible=false;l(B);matT.visible=true;M.dessiner(0);let k=0;for(let i=0;i<n;i+=4)if(Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])+Math.abs(A[i+2]-B[i+2])>18)k++;return Math.round(k/n*400)})()""")


STATIONS = ['Les 3 Vallées', 'Paradiski', 'Chamonix – Grands Montets', 'Bergün', 'Savognin', 'Wolzenalp', 'Nordkette', 'Bielmonte']


def descentes(p, noms, echecs):
    """Une piste par station : skieur posé sur la neige, caméra hors du sol, montagne visible."""
    for n in noms:
        ok = p.evaluate("""n=>{const d=J.D.find(x=>x.n===n);let f=null;if(d)for(const k of M.morceaux)for(const q of k.F)if(q.d===d.id&&q.n&&q.t<4&&q.L<5&&(!f||q.L>f.f.L))f={f:q,k};if(!f)return null;if(M.desc)M.finDescente();window.__C=[];window.__R=window.__R||M.rendre;M.rendre=()=>{};M.partir(f);M.desc.v=25;return f.f.n}""", n)
        if not ok:
            echecs.append(f'piste introuvable à {n}')
            continue
        for k in range(240):  # le trajet est calculé sans dessiner ; seule l'arrivée est dessinée puis contrôlée. Le départ attend le relief : la durée dépend du réseau
            m = p.evaluate("""(()=>{for(let i=0;i<3;i++){M.dessiner(.07);const c=M.cam.position;__C.push(c.y/MU.uEx.value-M.solVu(pxx(c.x),pxy(c.z)))}return M.desc.s*1000})()""")
            if k >= 39 and m > 100:
                break
            p.wait_for_timeout(60)
        p.evaluate('M.desc.pause = true')
        for _ in range(40):
            if p.evaluate('(M.dessiner(0), M.manque)') == 0:
                break
            p.wait_for_timeout(250)
        r = p.evaluate("""(()=>{const q=trace(M.desc,M.desc.s),a=MOI.p[2]-M.solD(M.desc,M.desc.s,[q.x,q.y]);return {ecart:+a.toFixed(1),camera:+Math.min(...__C).toFixed(1),metres:Math.round(M.desc.s*1000)}})()""")
        p.evaluate('M.rendre = window.__R; 0')
        r['relief'] = part_relief(p)
        bon = abs(r['ecart']) < 3 and r['camera'] > .8 and r['metres'] > 60 and r['relief'] > 25
        print(f"  {n}, {ok} : skieur à {r['ecart']} m du sol, caméra à {r['camera']} m au moins, {r['metres']} m parcourus, relief sur {r['relief']} % de l'écran", '' if bon else ': ÉCHEC')
        if not bon:
            echecs.append(f'descente à {n}')
    p.evaluate("document.querySelector('#dq')?.click()")


# Une étape de la visite, FIN remplacé par la condition d'arrêt, calculée sans dessiner jusqu'à la condition voulue ; s'arrête aussi sur une valeur invalide ou un blocage.
ETAPE = """async max=>{const D=M.desc,test=D=>FIN,R=M.rendre;M.rendre=()=>{};let i=0,bas=99,ec=0,ok=false;try{for(;i<max;i++){M.dessiner(.1);if(i%5===0)await new Promise(r=>setTimeout(r,6));const c=M.cam.position;
  if(![c.x,c.y,c.z,D.s,D.T,D.vr].every(Number.isFinite))return {ko:'valeur invalide'};if(!D.tr&&!(D.so>.1))bas=Math.min(bas,c.y/MU.uEx.value-M.solVu(pxx(c.x),pxy(c.z)));if(D.mode<2){const q=trace(D,D.s);ec=Math.max(ec,Math.abs(MOI.p[2]-M.solD(D,D.s,[q.x,q.y],M.solVu)))}
  if(test(D)){ok=true;break}}}finally{M.rendre=R}return {ok,pas:i,camera:+bas.toFixed(1),ecart:+ec.toFixed(1),nom:D.nom,mode:D.mode,choix:D.gr?D.gr.L.map(o=>o.n||'remontée'):[]}}"""
TOUCHER = """r=>{const B=[...document.querySelectorAll('#choix [data-c]')],b=B.find(b=>!b.classList.contains('suit')&&b.classList.contains('rem')===r);if(!b)return null;const t=B.map(b=>b.getBoundingClientRect()),d=document.querySelector('#descente').getBoundingClientRect();b.click();return {nom:b.querySelector('b').textContent,taille:Math.min(...t.map(q=>q.height)),dans:t.every(q=>q.left>=0&&q.right<=innerWidth&&q.top>=0&&q.bottom<d.bottom-200)}}"""


def visite(p, depart, echecs):
    """Change de piste à un croisement, va jusqu'à une remontée, la prend, puis redescend."""
    n = p.evaluate("""n=>{let r=null;const d=J.D.find(x=>x.n==='Paradiski').id;for(const k of M.morceaux)for(const f of k.F)if(f.n===n&&f.d===d&&f.t<4&&(!r||f.L>r.f.L))r={f,k};M.partir(r);M.desc.v=25;return M.desc.cr.length}""", depart)
    suite, bon = [], n > 2

    def etape(fin, maxi=2500):
        nonlocal bon
        r = p.evaluate(ETAPE.replace('FIN', '(' + fin + ')'), maxi)
        if not r.get('ok') or r['camera'] < .8 or r['ecart'] > 3:
            bon = False
            print('  visite, étape en échec :', fin, r)
        return r

    def toucher(remontee):
        nonlocal bon
        r = p.evaluate(TOUCHER, remontee)
        if not r or r['taille'] < 44 or not r['dans']:
            bon = False
            print('  visite, panneau en échec :', r)
        return r and r['nom']
    etape('D.gr&&!D.gr.fin')
    rendu_visite(p)
    g = graphisme(p)
    suite.append(toucher(False))
    etape('D.n===2')
    for _ in range(6):  # jusqu'au pied d'une remontée
        etape('D.arret||D.gr&&D.gr.L.some(o=>o.r)&&!D.base')
        if p.evaluate("M.desc.gr&&M.desc.gr.L.some(o=>o.r)"):
            break
        suite.append(toucher(False))
        etape('!D.arret&&!D.base')
    suite.append(toucher(True))
    etape('D.mode>0&&D.s>.15')
    rendu_visite(p)
    k = graphisme(p)
    x = part_relief(p)
    p.evaluate("document.querySelector('#dh').click()")
    etape('D.arret')
    suite.append(toucher(False))
    r = etape('!D.mode&&D.s>.12')
    if g['ko'] or k['ko'] or max(g['images'], k['images']) > 16 or g['erreur'] or k['erreur'] or x < 25:
        bon = False
    print(f"  visite : {depart}, {', '.join(map(str, suite))} ; arrivée sur {r.get('nom')}, relief sur {x} % de l'écran en remontée", '' if bon else ': ÉCHEC')
    if not bon:
        echecs.append('visite')
    p.evaluate("document.querySelector('#dq').click()")


def reperage(p, echecs):
    """À l'arrêt : la vue tourne au glissement, les lieux visibles sont nommés, le plan s'agrandit ; en repartant, le regard revient devant."""
    t = p.viewport_size
    p.evaluate("""(()=>{let r=null;const d=J.D.find(x=>x.n==='Paradiski').id;for(const k of M.morceaux)for(const f of k.F)if(f.n==="L'Arpette"&&f.d===d&&f.t<4&&(!r||f.L>r.f.L))r={f,k};M.partir(r);window.__R2=M.rendre;M.rendre=()=>{};const D=M.desc;D.s=.24;D.h=null;D.az=null;D.hv=undefined;document.querySelector('#dp').click()})()""")
    for _ in range(50):
        if p.evaluate('(M.dessiner(.05), M.manque)') == 0 and _ > 8:
            break
        p.wait_for_timeout(200)
    etat = """(()=>{for(let i=0;i<24;i++)M.dessiner(.06);const D=M.desc,L=REP.L.filter(l=>l.v),n=[...document.querySelectorAll('.et.vu')],r=n.map(e=>e.getBoundingClientRect()),c=M.cam.position;
      return {tour:+D.ry.toFixed(2),pistes:L.filter(l=>l.t==='pis').length,remontees:L.filter(l=>l.t==='rem').length,lieux:n.length-L.length,dehors:r.filter(q=>q.left<0||q.top<0||q.right>innerWidth||q.bottom>innerHeight).length,camera:+(c.y/MU.uEx.value-M.solVu(pxx(c.x),pxy(c.z))).toFixed(1),vers:document.querySelector('#plant').textContent}})()"""
    a = p.evaluate(etat)
    info = p.evaluate("(()=>{const l=REP.L.find(l=>l.v)||null;if(!l)return '';l.el.click();const t=document.querySelector('#bulle').hidden?'':document.querySelector('#bulle').textContent;M.surVide();return t})()")
    x, y = t['width'] * .3, t['height'] * .5
    p.mouse.move(x, y)
    p.mouse.down()
    for i in range(1, 9):
        p.mouse.move(x + i * t['width'] * .06, y)
    p.wait_for_timeout(120)
    p.mouse.up()
    b = p.evaluate(etat)
    plan = """(()=>{const c=document.querySelector('#planc'),r=c.getBoundingClientRect(),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,S=new Set();for(let i=0;i<d.length;i+=404)S.add(d[i]>>4<<8|d[i+1]>>4<<4|d[i+2]>>4);return {largeur:Math.round(r.width),couleurs:S.size,dans:[r,...[...document.querySelectorAll('#plan button')].map(b=>b.getBoundingClientRect()).filter(q=>q.width)].every(q=>q.left>=3&&q.top>=3&&q.right<=innerWidth-3&&q.bottom<=innerHeight-3)}})()"""
    petit = p.evaluate(plan)
    p.evaluate("document.querySelector('#planb').click()")
    grand = p.evaluate(plan)
    p.evaluate("document.querySelector('#planx').click();document.querySelector('#dp').click()")
    fin = p.evaluate("(()=>{const s=M.desc.s;for(let i=0;i<90;i++)M.dessiner(.06);return [+M.desc.ry.toFixed(2),Math.round((M.desc.s-s)*1000)]})()")
    bon = a['pistes'] + b['pistes'] > 2 and a['lieux'] + b['lieux'] > 0 and abs(b['tour']) > .4 and not a['dehors'] + b['dehors'] and min(a['camera'], b['camera']) > .8 and 'À ' in info and petit['largeur'] >= 100 and petit['dans'] and petit['couleurs'] > 25 and grand['dans'] and grand['largeur'] > 1.8 * petit['largeur'] and grand['couleurs'] > 40 and abs(fin[0]) < .1 and fin[1] > 10
    print(f"  repérage : {a} puis {b} ; {info} ; plan {petit} puis {grand} ; reprise {fin}", '' if bon else ': ÉCHEC')
    if not bon:
        echecs.append('repérage')
    p.evaluate("M.rendre=window.__R2;document.querySelector('#dq').click()")


def itineraire(p, echecs):
    """GPS virtuel : une destination choisie dans la liste, le trajet proposé, puis la descente guidée jusqu'à l'arrivée."""
    p.evaluate("""(()=>{let r=null;const d=J.D.find(x=>x.n==='Paradiski').id;for(const k of M.morceaux)for(const f of k.F)if(f.n==="L'Arpette"&&f.d===d&&f.t<4&&(!r||f.L>r.f.L))r={f,k};M.partir(r);window.__R3=M.rendre;M.rendre=()=>{};M.dessiner(.05);document.querySelector('#itib').click()})()""")
    mesure = """(()=>{const v=e=>{const r=e.getBoundingClientRect();return r.width?r:null},P=document.querySelector('#iti'),r=v(P),B=[...P.querySelectorAll('button,input[type=search]')].map(v).filter(Boolean);
      return {dans:!!r&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,deborde:P.scrollWidth>P.clientWidth+1||B.some(b=>b.right>r.right+1),petits:B.filter(b=>b.height<43.5).length,lignes:P.querySelectorAll('.lig').length,etapes:P.querySelectorAll('li').length,texte:(P.querySelector('.res')||{textContent:''}).textContent}})()"""
    liste = p.evaluate(mesure)
    p.evaluate("(()=>{const j=document.querySelector('#itiq');j.value='les bois';j.oninput({target:j})})()")
    trouve = p.evaluate("[...document.querySelectorAll('#iti .lig')].map(b=>b.textContent)")
    p.evaluate("document.querySelector('#iti .lig').click()")
    trajet = p.evaluate(mesure)
    p.evaluate("document.querySelector('#itip').click()")
    r = p.evaluate("""async()=>{const D=M.desc,R={guide:!!D.gps,ruban:0,panneau:0,recalculs:0,remontees:0,msg:''},g0=M.surGuidage;M.surGuidage=(d,m)=>{if(m==='Nouveau trajet')R.recalculs++;else if(m)R.msg=m;g0&&g0(d,m)};D.v=40;let n=null;
      for(let i=0;i<7000&&M.desc&&D.gps&&!R.msg;i++){if(D.mode&&!D.fondu&&D.s<D.T-.3)D.s=D.T-.15;M.dessiner(.12);if(!!D.mode!==n){n=!!D.mode;if(n)R.remontees++}if(i%25===0){if(RUB.x&&RUB.x.visible)R.ruban++;if(document.querySelector('#choix .gps[aria-pressed=true]'))R.panneau++;await new Promise(f=>setTimeout(f,1))}if(D.pause&&!R.msg)D.pause=false}
      M.surGuidage=g0;R.reste=D.gps?D.gps.reste:0;R.lieu=D.nom;return R}""")
    x, y, nom = p.evaluate("""(()=>{const D=M.desc;if(D.gps)M.arreterGuidage('');if(!D.pause)document.querySelector('#dp').click();document.querySelector('#planb').click();for(const z of [0,1]){const b=document.querySelector('#plan [data-z="1"]');if(!b.disabled)b.click()}M.dessiner(.05);
      const c=document.querySelector('#planc'),r=c.getBoundingClientRect(),q=Math.min(2,devicePixelRatio||1),W=c.width/PLAN.kf,H=c.height/PLAN.kf,l=M.lieuxPlan(PLAN.ox+W*.12,PLAN.oy+H*.12,PLAN.ox+W*.88,PLAN.oy+H*.88)[0];return l?[r.left+(l.x-PLAN.ox)*PLAN.kf/q,r.top+(l.y-PLAN.oy)*PLAN.kf/q,l.n]:[5,5,'aucun lieu']})()""")
    p.mouse.click(x, y)
    p.wait_for_timeout(200)
    touche = p.evaluate("document.querySelector('#iti').hidden?'':document.querySelector('#iti h2').textContent")
    bon = touche == nom and liste['dans'] and trajet['dans'] and not liste['deborde'] and not trajet['deborde'] and not liste['petits'] + trajet['petits'] and liste['lignes'] > 8 and trouve and 'Les Bois' in trouve[0] and trajet['etapes'] > 2 and r['guide'] and r['ruban'] > 3 and r['panneau'] > 0 and r['msg'].startswith('Arriv') and r['remontees'] > 0 and not r['recalculs']
    print(f"  itinéraire : liste {liste} ; trajet {trajet} ; guidage {r} ; plan : {nom} touché, {touche or 'rien'} proposé", '' if bon else ': ÉCHEC')
    if not bon:
        echecs.append('itinéraire')
    p.evaluate("if(window.__R3)M.rendre=window.__R3;if(M.desc)document.querySelector('#dq').click()")


def rendu_visite(p):
    p.evaluate('M.desc.pause = true')
    for _ in range(40):
        if p.evaluate('(M.dessiner(0), M.manque)') == 0:
            break
        p.wait_for_timeout(250)
    p.evaluate('M.desc.pause = false')


def controle(p, echecs, ou):
    g = graphisme(p)
    print(f'  {ou}, graphisme :', g)
    if g['ko'] or g['images'] > 16 or g['erreur']:
        echecs.append(f'graphisme {ou}')
    x = part_relief(p)
    print(f"  {ou}, relief dessiné sur {x} % de l'écran")
    if x < 25:
        echecs.append(f'relief absent {ou}')


with sync_playwright() as pw, tempfile.TemporaryDirectory() as profil:
    m = getattr(pw, MOTEUR)
    opt = dict(viewport={'width': 390, 'height': 844}, color_scheme='dark')
    if MOTEUR == 'chromium':
        opt['args'] = GL
        if os.environ.get('CHROME'):
            opt['executable_path'] = os.environ['CHROME']
    if MOTEUR == 'firefox':  # rendu logiciel : la machine d'essai n'a pas de carte graphique
        opt['firefox_user_prefs'] = {'webgl.force-enabled': True, 'webgl.disabled': False, 'gfx.x11-egl.force-enabled': True, 'geo.provider.testing': True}
        opt['headless'] = False
    pos = dict(permissions=['geolocation'], geolocation={'latitude': 45.57075, 'longitude': 6.80706, 'accuracy': 12})
    c, err, echecs = m.launch_persistent_context(profil, **opt, **pos), [], []
    p, t = ouvrir(c, URL + '#paradiski', err)
    print(f'{MOTEUR} : ouverture en {t} s, dalles manquantes {rendu(p)}')
    try:
        attendre(p, 'MU.uVueOn.value > 0', 60)
        print('  étendue vue par satellite :', p.evaluate("[document.querySelector('#prec').textContent.split('. ').pop(), M.vueA(16384, 8000)]"))
    except Exception:
        if URL.startswith('https:'):  # l'image du jour n'est ajoutée qu'à la publication
            echecs.append('étendue vue par satellite')
    controle(p, echecs, 'téléphone')
    try:  # décor réel, puis descente de la piste qui passe dans la montagne
        p.evaluate("(()=>{Object.assign(M.goal,{x:wx(5236),z:wz(10541),d:2.2,p:22,az:330});M.fly=null;M.apres=null})()")
        rendu(p, 40)
        attendre(p, 'M.dec.id >= 0', 40)
        rendu(p)
        print('  décor :', p.evaluate("[M.dec.bati.reduce((a,b)=>a+b.L.length,0)+' bâtiments', M.dec.remontees.length+' remontées', M.tun.L.length+' tunnels', (M.tun.act||{}).n]"))
        x = p.evaluate("""(()=>{let r=null;for(const k of M.morceaux)for(const f of k.F)if(f.n==='Le Tunnel'&&f.L>1.5&&!r)r={f,k};M.partir(r);M.desc.pause=true;const u=M.desc.tu[0],o=[];
          for(const s of [.4,u.a+.07,u.b+.2]){M.desc.s=s;for(let i=0;i<6;i++)M.dessiner(.05);o.push(Math.round(M.desc.alt)+' m'+(M.desc.so>.5?' sous la montagne':''))}const g=M.R.getContext().getError();document.querySelector('#dq').click();return [o.join(', '),g,!M.desc]})()""")
        print('  descente :', x)
        if x[1] or not x[2] or 'sous la montagne' not in x[0]:
            echecs.append('descente')
    except Exception as e:
        echecs.append('décor')
        print('  décor : échec,', str(e)[:300])
    try:
        descentes(p, STATIONS, echecs)
    except Exception as e:
        echecs.append('descentes')
        print('  descentes : échec,', str(e)[:300])
    try:
        visite(p, 'Arpette', echecs)
        reperage(p, echecs)
        itineraire(p, echecs)
    except Exception as e:
        echecs.append('visite')
        print('  visite : échec,', str(e)[:300])
    p.evaluate("(()=>{const d=J.D.find(x=>x.n==='Paradiski');location.hash='#paradiski';Object.assign(M.goal,{x:wx(d.x),z:wz(d.y),d:30,p:30,az:40});Object.assign(M.cur,M.goal)})()")
    p.evaluate("document.querySelector('#hl')?.click()")
    try:
        attendre(p, 'HL.liste.length > 0 && HL.cours === null', 120)
        print('  enregistrement :', p.evaluate("HL.liste.map(x => x.n + ' ' + ((x.o + x.s) / 1e6).toFixed(1) + ' Mo').join()"))
    except Exception:
        echecs.append('enregistrement')
        print('  enregistrement : échec,', p.evaluate("document.querySelector('#hln')?.textContent || 'mode hors ligne absent de ce moteur'"))
    p.evaluate("document.querySelector('#ici').click()")
    p.wait_for_timeout(5000)
    rendu(p)
    x = p.evaluate("[document.querySelector('#posi').textContent, POS.actif, location.hash.length]")
    print('  position :', x)
    if not x[1] or 'Arpette' not in x[0]:
        echecs.append('position')
    p.close()
    if 'enregistrement' not in echecs:
        c.set_offline(True)
        hors = []
        try:
            p, t = ouvrir(c, URL, hors)
            print(f"  sans réseau : ouverture en {t} s, dalles manquantes {rendu(p)},", p.evaluate("[document.querySelector('#hors').textContent, document.querySelector('#date').textContent]"))
            p.close()
        except Exception as e:
            echecs.append('ouverture sans réseau')
            print('  sans réseau : échec,', str(e)[:300])
        c.set_offline(False)
    print('  erreurs avec réseau :', err or 'aucune')
    c.close()
    try:  # écran d'ordinateur : arbres plus denses, ombres portées, autre lissage
        opt.pop('viewport')
        n = getattr(pw, MOTEUR).launch(**{k: v for k, v in opt.items() if k in ('args', 'executable_path', 'firefox_user_prefs', 'headless')})
        p, t = ouvrir(n.new_context(viewport={'width': 1280, 'height': 800}, color_scheme='dark'), URL + '#paradiski', err)
        print(f"  ordinateur : ouverture en {t} s, dalles manquantes {rendu(p)}")
        controle(p, echecs, 'ordinateur')
        descentes(p, STATIONS[2:5], echecs)
        visite(p, 'Arpette', echecs)
        reperage(p, echecs)
        itineraire(p, echecs)
        n.close()
    except Exception as e:
        echecs.append('ordinateur')
        print('  ordinateur : échec,', str(e)[:300])
    sys.exit('échec : ' + ', '.join(echecs) if echecs else 0)
