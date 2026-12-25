"""Essai du site dans un vrai moteur, avant ou après publication : ouverture sur téléphone et sur ordinateur, relief réellement dessiné,
descentes dans plusieurs stations, tunnel, enregistrement d'un domaine, réouverture sans réseau, position simulée."""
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
        for _ in range(40):  # le trajet est calculé sans dessiner ; seule l'arrivée est dessinée puis contrôlée
            p.evaluate("""(()=>{for(let i=0;i<3;i++){M.dessiner(.07);const c=M.cam.position;__C.push(c.y/MU.uEx.value-M.solVu(pxx(c.x),pxy(c.z)))}})()""")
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
        n.close()
    except Exception as e:
        echecs.append('ordinateur')
        print('  ordinateur : échec,', str(e)[:300])
    sys.exit('échec : ' + ', '.join(echecs) if echecs else 0)
