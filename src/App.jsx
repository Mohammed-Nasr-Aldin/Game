// =====================================================================
//  App.jsx - UI layer: main menu, in-game HUD, upgrades, game over
// =====================================================================
import { useEffect, useRef, useState } from 'react';
import { createGame } from './game/Game.js';
import { Preview } from './game/Preview.js';
import { ArenaPreview } from './game/ArenaPreview.js';
import { HEROES, MAPS, DIFFS } from './game/config.js';
import { createSound } from './game/fx.js';
import { hostRoom, joinRoom } from './game/net.js';

const cfg0 = () => ({ hero: 0, skin: 0, map: 0, dif: 0 });

// Default HUD values used before the game sends its first update
const DEFAULT_HUD = {
  hp: 1, max: 1, xp: 0, lv: 1, wave: 1, sc: 0,
  d: 1, n: 1, q: 1, u: 0, ch: 0,
  sh: 0, bs: 0, bp: 0, boss: -1, home: false, hz: '', aa: false, ak: false, tm: 0, pr: -1, pl: 1, pd: false,
};

// Seconds -> mm:ss (or h:mm:ss after an hour)
const formatTime = (s) => {
  const t = Math.floor(s);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return (h ? h + ':' : '') + pad(m) + ':' + pad(sec);
};

// Calm, slow menu music: no drums, just a pad, a soft bass and a bell arpeggio
const MENU_TRACK = { beat: 0.3, hat: 16, third: 1.19, kick: false, notes: [65.41, 55, 43.65, 49] };

const TIPS = [
  'Hold SPACE or the left mouse button to attack toward the cursor.',
  'Press T for non-stop attacks while you focus on dodging.',
  'SHIFT or right click dashes: you cannot be hurt while dashing.',
  'Your champion evolves at levels 4, 8 and 12.',
  'Go home to heal. Monsters cannot enter the sanctuary.',
  'The longer you survive, the stronger the small monsters get.',
  'Each arena changes how monsters behave. Try them all.',
  'Co-op: create a room, send the code to a friend, and fight side by side.',
];

const BEST_KEY = 'sf3d_best';

// Detect touch devices (phones and tablets)
const isTouch = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches;

// Safe localStorage helpers
const readBest = () => {
  try { return +localStorage.getItem(BEST_KEY) || 0; } catch { return 0; }
};
const writeBest = (value) => {
  try { localStorage.setItem(BEST_KEY, value); } catch { /* storage blocked */ }
};

// ---------------------------------------------------------------------
//  3D hero preview
// ---------------------------------------------------------------------
function HeroPreview({ idx, skin }) {
  const el = useRef(null);
  const preview = useRef(null);

  useEffect(() => {
    const p = new Preview(el.current, idx, skin);
    preview.current = p;
    return () => p.dispose();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (preview.current) preview.current.set(idx, skin);
  }, [idx, skin]);

  return <div className="pv" ref={el} />;
}

function ArenaStage({ idx }) {
  const el = useRef(null);
  const preview = useRef(null);

  useEffect(() => {
    const p = new ArenaPreview(el.current, idx);
    preview.current = p;
    return () => p.dispose();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (preview.current) preview.current.set(idx);
  }, [idx]);

  return <div className="pv arena-pv" ref={el} />;
}

// ---------------------------------------------------------------------
//  Animated backdrop particles
// ---------------------------------------------------------------------
const EMBERS = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: -((i * 1.7) % 12),
  duration: 8 + (i % 7),
  size: 2 + (i % 4),
}));

function Embers() {
  return (
    <div className="embers" aria-hidden="true">
      {EMBERS.map((e, i) => (
        <i
          key={i}
          style={{
            left: e.left + '%',
            width: e.size,
            height: e.size,
            animationDelay: e.delay + 's',
            animationDuration: e.duration + 's',
          }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------
//  Menu pieces
// ---------------------------------------------------------------------
function Stat({ label, value, delay }) {
  return (
    <div className="stat-row">
      <span>{label}</span>
      <div className="stat-bar">
        <i style={{ width: value + '%', animationDelay: delay + 's' }} />
      </div>
      <em>{value}</em>
    </div>
  );
}

function Ability({ keyName, name, desc }) {
  return (
    <li className="ability">
      <kbd>{keyName}</kbd>
      <div>
        <b>{name}</b>
        {desc && <small>{desc}</small>}
      </div>
    </li>
  );
}

function HeroInfo({ hero, touch }) {
  return (
    // The key restarts the entrance animation when the hero changes
    <aside className="panel hero-info" key={hero.id}>
      <div className="hero-title">{hero.title}</div>
      <h2 className="hero-name">{hero.n}</h2>
      <p>{hero.desc}</p>

      <Stat label="Power" value={hero.stat.power} delay={0.05} />
      <Stat label="Speed" value={hero.stat.speed} delay={0.12} />
      <Stat label="Health" value={hero.stat.health} delay={0.19} />
      <Stat label="Range" value={hero.stat.range} delay={0.26} />

      <ul className="abilities">
        <Ability keyName={touch ? 'RIGHT' : 'HOLD LMB'} name={hero.atk.name} desc="Basic attack" />
        <Ability keyName={touch ? 'HEAVY' : 'MMB / F'} name={hero.heavy.name} desc="Charged heavy attack" />
        <Ability keyName="Q" name={hero.q.name} desc={hero.q.desc} />
        <Ability keyName="E" name={hero.e.name} desc={hero.e.desc} />
        <Ability keyName="R" name={hero.r.name} desc={hero.r.desc} />
        <Ability keyName="SPACE" name="Hold to attack" />
        <Ability keyName="T" name="Auto attack" desc="Non-stop attacks toward the cursor" />
        <Ability keyName="SHIFT / RMB" name="Dash" desc="Shift or right click" />
        <Ability keyName="ESC" name="Pause" />
      </ul>
    </aside>
  );
}

function Menu({ cfg, pick, best, start, lobby }) {
  const hero = HEROES[cfg.hero];
  const map = MAPS[cfg.map];
  const touch = isTouch();
  const [view, setView] = useState('hero');
  const [tip, setTip] = useState(0);
  const [code, setCode] = useState('');
  const guest = lobby.link?.role === 'guest';
  const sfx = useRef(null);
  const blip = (freq) => sfx.current?.play(freq, 0.14, 'sine', 0.04);

  // Menu music starts on the first click or key press (browsers block audio before that)
  useEffect(() => {
    const sound = createSound();
    sfx.current = sound;
    const begin = () => {
      sound.music(MENU_TRACK);
      window.removeEventListener('pointerdown', begin);
      window.removeEventListener('keydown', begin);
    };
    window.addEventListener('pointerdown', begin);
    window.addEventListener('keydown', begin);
    const rotate = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 5000);
    return () => {
      clearInterval(rotate);
      window.removeEventListener('pointerdown', begin);
      window.removeEventListener('keydown', begin);
      sound.dispose();
    };
  }, []);

  // Keyboard navigation: arrows switch heroes, Enter starts the game
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;   // typing a room code
      const count = HEROES.length;
      if (e.key === 'ArrowRight') pick('hero', (cfg.hero + 1) % count);
      if (e.key === 'ArrowLeft') pick('hero', (cfg.hero + count - 1) % count);
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cfg.hero, pick, start]);

  const theme = { '--hc': hero.css, '--m1': map.css[0], '--m2': map.css[1] };

  return (
    <div className="menu" style={theme}>
      <div className="menu-bg" />
      <Embers />

      <header className="menu-head">
        <h1>SPARKFALL</h1>
        <span className="best">BEST SCORE <b>{best}</b></span>
      </header>

      <main className="menu-grid">
        <HeroInfo hero={hero} touch={touch} />

        <section className="hero-stage">
          <div className="ring ring-a" />
          <div className="ring ring-b" />
          <div className="beam" key={'beam-' + hero.id} />
          {view === 'hero'
            ? <HeroPreview idx={cfg.hero} skin={cfg.skin} />
            : <ArenaStage idx={cfg.map} />}
          <div className="platform" />
          <div className="stage-name" key={view + hero.id + map.id}>{view === 'hero' ? hero.n : map.n}</div>

          <div className="skin-pick">
            {hero.skins.map((s, i) => (
              <button key={s.n} className={cfg.skin === i ? 'on' : ''} onClick={() => pick('skin', i)}>
                <i className={s.prism ? 'prism' : ''} style={{ background: '#' + s.c1.toString(16).padStart(6, '0') }} />
                {s.n}
              </button>
            ))}
          </div>

          <div className="hero-pick">
            {HEROES.map((h, i) => (
              <button
                key={h.id}
                className={'hero-card' + (cfg.hero === i ? ' on' : '')}
                style={{ '--c': h.css }}
                onClick={() => { pick('hero', i); setView('hero'); blip(760 + i * 90); }}
                aria-pressed={cfg.hero === i}
              >
                <i />
                <span>{h.n}</span>
              </button>
            ))}
          </div>
        </section>

        <aside className="panel hero-side">
          <div className="lbl">ARENA</div>
          {MAPS.map((m, i) => (
            <button
              key={m.id}
              className={'map' + (cfg.map === i ? ' on' : '')}
              style={{ '--a': m.css[0], '--b': m.css[1] }}
              onClick={() => { pick('map', i); setView('map'); blip(480 + i * 70); }}
            >
              <b>{m.n}</b>
              <small>{m.d}</small>
            </button>
          ))}

          <div className="lbl">DIFFICULTY</div>
          <div className="dif">
            {DIFFS.map((d, i) => (
              <button key={d.n} className={cfg.dif === i ? 'on' : ''} onClick={() => pick('dif', i)}>
                {d.n}
              </button>
            ))}
          </div>

          <div className="lbl">CO-OP ONLINE</div>
          <div className="coop">
            {!lobby.link && (
              <>
                <button className="coop-btn" disabled={lobby.busy} onClick={lobby.create}>CREATE ROOM</button>
                <div className="join-row">
                  <input
                    value={code}
                    maxLength={5}
                    placeholder="CODE"
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    onKeyDown={(e) => { if (e.key === 'Enter' && code.length === 5) lobby.join(code); }}
                  />
                  <button className="coop-btn" disabled={lobby.busy || code.length < 5} onClick={() => lobby.join(code)}>JOIN</button>
                </div>
              </>
            )}
            {lobby.link && (
              <>
                <div className="room-code">ROOM <b>{lobby.link.code}</b></div>
                <div className="room-state">
                  {lobby.peer
                    ? 'Partner ready: ' + HEROES[lobby.peer.hero].n
                    : guest ? 'Connected' : 'Waiting for your friend...'}
                </div>
                {guest && <small>The host picks the arena and difficulty.</small>}
                <button className="coop-btn" onClick={lobby.leave}>LEAVE ROOM</button>
              </>
            )}
            {lobby.busy && <small>Connecting...</small>}
            {lobby.msg && <small className="coop-msg">{lobby.msg}</small>}
          </div>

          <button className="start" disabled={guest} onClick={start}>
            {guest ? 'WAITING FOR HOST...' : lobby.link && lobby.peer ? 'START CO-OP' : 'ENTER ARENA'}
          </button>
        </aside>
      </main>

      <div className="tip" key={tip}>TIP · {TIPS[tip]}</div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  HUD pieces
// ---------------------------------------------------------------------
function Skill({ keyName, name, value, ult }) {
  const ready = value >= 1;
  const cover = (1 - Math.max(0, Math.min(1, value))) * 100;
  return (
    <div className={'sk' + (ult ? ' u' : '') + (ready ? ' rdy' : '')}>
      <i style={{ height: cover + '%' }} />
      <span>{keyName}</span>
      <em>{name}</em>
    </div>
  );
}

function StatusTags({ hud }) {
  return (
    <div className="tags">
      {hud.home && <span className="tag g">HOME · HEALING</span>}
      {hud.hz === 'lava' && <span className="tag r">LAVA</span>}
      {hud.hz === 'plasma' && <span className="tag r">PLASMA</span>}
      {hud.hz === 'ice' && <span className="tag b">SLOWED</span>}
      {hud.bs > 0 && <span className="tag y">SPEED {Math.ceil(hud.bs)}s</span>}
      {hud.bp > 0 && <span className="tag p">POWER {Math.ceil(hud.bp)}s</span>}
      {hud.sh > 0 && <span className="tag b">SHIELD</span>}
    </div>
  );
}

function GameOver({ result, best, retry, menu, waiting }) {
  return (
    <div className="ov">
      <h2>THE ARENA HAS FALLEN</h2>
      <div className="stat">
        {result.df}<br />
        Score <b>{result.sc}</b> · Best <b>{best}</b><br />
        Time <b>{formatTime(result.time)}</b> · Wave <b>{result.wave}</b> · Level <b>{result.lv}</b> · Kills <b>{result.kills}</b>
      </div>
      {waiting && <p>The host can start another match.</p>}
      <div className="opts">
        {!waiting && <button className="btn go" onClick={retry}>RETRY</button>}
        <button className="btn" onClick={menu}>{waiting ? 'BACK TO LOBBY' : 'MENU'}</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Root component
// ---------------------------------------------------------------------
export default function App() {
  const [screen, setScreen] = useState('menu');
  const [cfg, setCfg] = useState(cfg0);
  const [hud, setHud] = useState(DEFAULT_HUD);
  const [upgrades, setUpgrades] = useState(null);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState(null);
  const [banner, setBanner] = useState(null);
  const [flash, setFlash] = useState(0);
  const [bigMap, setBigMap] = useState(false);
  const [best, setBest] = useState(readBest);

  // Co-op room: the link to the friend, their champion, and lobby messages
  const [link, setLink] = useState(null);
  const [peer, setPeer] = useState(null);
  const [lobbyMsg, setLobbyMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const linkRef = useRef(null);
  const peerRef = useRef(null);
  const cfgRef = useRef(cfg0());
  const screenRef = useRef('menu');

  const mount = useRef(null);
  const mini = useRef(null);
  const moveBase = useRef(null);
  const moveKnob = useRef(null);
  const aimBase = useRef(null);
  const aimKnob = useRef(null);
  const game = useRef(null);
  const flashRef = useRef(null);

  const touch = isTouch();
  const hero = HEROES[cfg.hero];
  linkRef.current = link;
  peerRef.current = peer;
  cfgRef.current = cfg;
  screenRef.current = screen;

  // Talk to the friend while in the lobby (the game takes over once it starts)
  useEffect(() => {
    if (!link) return undefined;
    const sendSelection = () => link.send({ t: 'sel', hero: cfgRef.current.hero, skin: cfgRef.current.skin });
    sendSelection();
    const off = link.listen((m) => {
      if (m.t === 'sel') {
        const first = !peerRef.current;
        setPeer({ hero: m.hero, skin: m.skin });
        if (first) sendSelection();   // answer once so both sides know each other
      }
      if (m.t === 'start' && screenRef.current !== 'play') {
        setCfg((c) => ({ ...c, map: m.map, dif: m.dif }));
        setScreen('play');
      }
    });
    const offClose = link.onClose(() => {
      setPeer(null);
      setLobbyMsg(link.role === 'guest' ? 'The host closed the room.' : 'Your friend left the room.');
      if (link.role === 'guest') setLink(null);
    });
    return () => { off(); offClose(); };
  }, [link]);

  // Tell the friend when this player changes champion or skin
  useEffect(() => {
    if (link?.open) link.send({ t: 'sel', hero: cfg.hero, skin: cfg.skin });
  }, [cfg.hero, cfg.skin]); // eslint-disable-line react-hooks/exhaustive-deps

  const openRoom = async (action) => {
    setBusy(true);
    setLobbyMsg('');
    try {
      const next = await action();
      setPeer(null);
      setLink(next);
    } catch (error) {
      setLobbyMsg(error.message);
    }
    setBusy(false);
  };
  const lobby = {
    link, peer, busy, msg: lobbyMsg,
    create: () => openRoom(() => hostRoom()),
    join: (code) => openRoom(() => joinRoom(code)),
    leave: () => { link?.close(); setLink(null); setPeer(null); setLobbyMsg(''); },
  };

  // Create when entering the play screen, dispose it when leaving
  useEffect(() => {
    if (screen !== 'play') return undefined;

    // Co-op only when a friend is really connected
    const coop = !!(linkRef.current && peerRef.current && linkRef.current.open);
    const instance = createGame(mount.current, {
      ...cfg,
      net: coop ? linkRef.current : null,
      peer: coop ? peerRef.current : null,
    }, {
      mini,
      jm: [moveBase.current, moveKnob.current],
      ja: [aimBase.current, aimKnob.current],
      hud: setHud,
      banner: setBanner,
      flash: setFlash,
      levelUp: setUpgrades,
      pause: setPaused,
      over: (r) => {
        setResult(r);
        setBest((previous) => {
          const next = Math.max(previous, r.sc);
          writeBest(next);
          return next;
        });
        setScreen('over');
      },
    });
    game.current = instance;

    return () => {
      instance.dispose();
      game.current = null;
      setUpgrades(null);
      setPaused(false);
      setBanner(null);
      setHud(DEFAULT_HUD);
    };
  }, [screen, cfg]);

  // Damage flash
  useEffect(() => {
    const el = flashRef.current;
    if (!el || !flash) return;
    el.style.transition = 'none';
    el.style.opacity = 1;
    requestAnimationFrame(() => {
      el.style.transition = 'opacity .5s';
      el.style.opacity = 0;
    });
  }, [flash]);

  // "M" toggles the big minimap
  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() === 'm') setBigMap((b) => !b);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pick = (key, value) => setCfg((c) => ({ ...c, [key]: value }));
  const play = () => {
    // The host tells the friend to start with the same arena and difficulty
    if (link?.role === 'host' && link.open && peer) link.send({ t: 'start', map: cfg.map, dif: cfg.dif });
    setScreen('play');
  };
  const api = () => game.current?.api;

  return (
    <>
      {screen === 'menu' && <Menu cfg={cfg} pick={pick} best={best} start={play} lobby={lobby} />}

      {screen === 'over' && result && (
        <GameOver result={result} best={best} retry={play} menu={() => setScreen('menu')} waiting={link?.role === 'guest' && !!peer} />
      )}

      {screen === 'play' && (
        <>
          <div className="mount" ref={mount} />
          <div className="flash" ref={flashRef} />
          <div className="jb" ref={moveBase} />
          <div className="jk" ref={moveKnob} />
          <div className="jb a" ref={aimBase} />
          <div className="jk a" ref={aimKnob} />
          {banner && (
            <div className="ban" key={banner.k} style={{ color: banner.c }}>{banner.t}</div>
          )}

          <div className="hud">
            <div className="row">
              <div className="box" style={{ '--hc': hero.css }}>
                <div>{hero.n} · HP {Math.ceil(hud.hp)}/{hud.max} · LV {hud.lv}</div>
                <div className="bar hp"><i style={{ width: (hud.hp / hud.max) * 100 + '%' }} /></div>
                <div className="bar xp"><i style={{ width: hud.xp * 100 + '%' }} /></div>
                <StatusTags hud={hud} />
                {hud.pr >= 0 && peer && (
                  <div className="partner">
                    <div>{HEROES[peer.hero].n} · LV {hud.pl}{hud.pd ? ' · DOWN' : ''}</div>
                    <div className="bar hp"><i style={{ width: Math.max(0, hud.pr) * 100 + '%' }} /></div>
                  </div>
                )}
              </div>
              <div className="right">
                <div>WAVE <b>{hud.wave}</b> · SCORE <b>{hud.sc}</b></div>
                <div>TIME <b>{formatTime(hud.tm)}</b></div>
                <canvas ref={mini} className={'mini' + (bigMap ? ' big' : '')} width={256} height={256} />
                {!touch && <small className="hint">M - MAP · N - SOUND</small>}
              </div>
            </div>
            {hud.boss >= 0 && (
              <div className="boss">
                <div>CHAOS COLOSSUS</div>
                <div className="bar"><i style={{ width: hud.boss * 100 + '%' }} /></div>
              </div>
            )}
          </div>

          {!touch && (
            <div className="skills" style={{ '--hc': hero.css }}>
              <Skill keyName="SPC" name="ATTACK" value={hud.ak ? 1 : 0} />
              <Skill keyName="SHF" name="DASH" value={hud.d} />
              <Skill keyName="Q" name={hero.q.name} value={hud.q} />
              <Skill keyName="E" name={hero.e.name} value={hud.n} />
              <Skill keyName="R" name={hero.r.name} value={hud.u} ult />
            </div>
          )}
          <button
            className={'auto-btn' + (hud.aa ? ' on' : '')}
            style={{ '--hc': hero.css }}
            onClick={() => api()?.auto()}
          >
            AUTO ATTACK {hud.aa ? 'ON' : 'OFF'}{!touch && ' (T)'}
          </button>
          {hud.ch > 0 && <div className="chg"><i style={{ width: hud.ch * 100 + '%' }} /></div>}

          {touch && (
            <div className="tb">
              <button className="ab" onPointerDown={() => api()?.dash()}>DASH</button>
              <button className="ab" onPointerDown={() => api()?.nova()}>{hero.e.name}</button>
              <button className="ab" onPointerDown={() => api()?.q()}>{hero.q.name}</button>
              <button className="ab gold" onPointerDown={() => api()?.ult()}>ULT {Math.floor(hud.u * 100)}%</button>
              <button
                className="ab wide"
                onPointerDown={() => api()?.charge(1)}
                onPointerUp={() => api()?.charge(0)}
                onPointerCancel={() => api()?.charge(0)}
                onPointerLeave={() => api()?.charge(0)}
              >
                HOLD: HEAVY
              </button>
            </div>
          )}

          {paused && (
            <div className="ov">
              <h2>PAUSED</h2>
              <p>Press ESC to resume</p>
              <div className="opts">
                <button className="btn go" onClick={() => api()?.pause()}>RESUME</button>
                <button className="btn" onClick={() => setScreen('menu')}>MENU</button>
              </div>
            </div>
          )}

          {upgrades && (
            <div className="ov">
              <h2 className="level-title">LEVEL {hud.lv}</h2>
              <p>Choose an upgrade</p>
              <div className="cards">
                {upgrades.map((u, i) => (
                  <button key={i} className="card" style={{ animationDelay: i * 0.12 + 's' }} onClick={() => { u.f(); setUpgrades(null); }}>
                    <b>{u.n}</b>
                    <span>{u.d}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
