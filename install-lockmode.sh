#!/usr/bin/env bash
# Full install: overwrites every game file. Run from the project root: bash install-lockmode.sh
set -e
[ -f package.json ] || { echo "Run this inside your project folder"; exit 1; }
[ -d node_modules/three ] || npm install three
[ -d node_modules/peerjs ] || npm install peerjs
mkdir -p src/game
cat > src/App.jsx <<'__END__'
// =====================================================================
//  App.jsx - UI layer: lobby, in-game HUD, shop menu, map, game over
// =====================================================================
import { useEffect, useRef, useState } from 'react';
import { createGame } from './game/Game.js';
import { Preview } from './game/Preview.js';
import { ArenaPreview } from './game/ArenaPreview.js';
import { HEROES, MAPS, DIFFS, arenaFor } from './game/config.js';
import { createSound } from './game/fx.js';
import { hostRoom, joinRoom } from './game/net.js';

const cfg0 = () => ({ hero: 0, skin: 0, map: 0, dif: 0, mode: 'coop', limit: 0 });

const LIMITS = [{ n: 'OPEN', v: 0 }, { n: '5 MIN', v: 5 }, { n: '10 MIN', v: 10 }, { n: '15 MIN', v: 15 }];

// Default HUD values used before the game sends its first update
const DEFAULT_HUD = {
  hp: 1, max: 1, coins: 0, mk: 0, lv: 1, wave: 1, sc: 0,
  d: 1, n: 1, q: 1, u: 0, ch: 0,
  sh: 0, bs: 0, bp: 0, boss: -1, home: '', hz: '', aa: false, ak: false, tm: 0, pr: -1, pl: 1, pd: false,
  mp: false, ghost: false, rs: 0, po: [], ps: 0, pk: 0, dth: 0, lim: 0, vs: false, pkp: 0, rn: '',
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
  'Your champion evolves as you buy more upgrades.',
  'Go home to heal. Monsters cannot enter your house or the green shrines.',
  'Stand in a green shrine and press ESC to spend coins on upgrades.',
  'Press M to open the map. You are hidden while it is open.',
  'Purple rifts teleport you to a random other rift. Each trip ends somewhere new.',
  'Versus: killing a player pays far more coins than killing a monster.',
  'The longer you survive, the stronger the small monsters get.',
  'Each arena changes how monsters behave. Try them all.',
  'Co-op: create a room, send the code to a friend, and fight side by side.',
];

const BEST_KEY = 'sf3d_best';
const NAME_KEY = 'sf3d_name';

// Detect touch devices (phones and tablets)
const isTouch = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches;

// Safe localStorage helpers
const readBest = () => {
  try { return +localStorage.getItem(BEST_KEY) || 0; } catch { return 0; }
};
const readName = () => {
  try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
};
const writeName = (value) => {
  try { localStorage.setItem(NAME_KEY, value); } catch { /* storage blocked */ }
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

function Menu({ cfg, pick, best, start, lobby, name, setName, live, back }) {
  const hero = HEROES[cfg.hero];
  const map = MAPS[cfg.map];
  const touch = isTouch();
  const [view, setView] = useState('hero');
  const [tip, setTip] = useState(0);
  const [code, setCode] = useState('');
  const guest = lobby.link?.role === 'guest';
  const hasName = name.trim().length > 0;
  // The guest only watches the arena that the host picked
  const pickRoom = (key, value) => { if (!guest) pick(key, value); };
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
        <span className="lobby-tag">LOBBY</span>
        <span className="best">BEST SCORE <b>{best}</b></span>
      </header>

      <main className="menu-grid">
        <HeroInfo hero={hero} touch={touch} />

        <section className="hero-stage">
          <div className="ring ring-a" />
          <div className="ring ring-b" />
          <div className="beam" key={'beam-' + hero.id} />
          {view === 'hero' && !guest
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
                onClick={() => { pick('hero', i); setView(guest ? 'map' : 'hero'); blip(760 + i * 90); }}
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
              disabled={guest}
              onClick={() => { pickRoom('map', i); setView('map'); blip(480 + i * 70); }}
            >
              <b>{m.n}</b>
              <small>{m.d}</small>
            </button>
          ))}

          <div className="lbl">DIFFICULTY</div>
          <div className="dif">
            {DIFFS.map((d, i) => (
              <button key={d.n} className={cfg.dif === i ? 'on' : ''} disabled={guest} onClick={() => pickRoom('dif', i)}>
                {d.n}
              </button>
            ))}
          </div>

          <div className="lbl">GAME MODE</div>
          <div className="dif">
            <button className={cfg.mode === 'coop' ? 'on' : ''} disabled={guest || !!lobby.link} onClick={() => pickRoom('mode', 'coop')}>CO-OP</button>
            <button className={cfg.mode === 'versus' ? 'on' : ''} disabled={guest || !!lobby.link} onClick={() => pickRoom('mode', 'versus')}>VERSUS</button>
          </div>
          <small className="mode-note">
            {lobby.link ? 'The mode is locked while a room exists. Leave the room to change it. ' : ''}
            {cfg.mode === 'versus'
              ? 'Each player has their own house. Monsters attack everyone. Most player kills wins.'
              : 'Fight the monsters together.'}
          </small>

          <div className="lbl">TIME LIMIT</div>
          <div className="dif">
            {LIMITS.map((l) => (
              <button key={l.v} className={cfg.limit === l.v ? 'on' : ''} disabled={guest} onClick={() => pickRoom('limit', l.v)}>{l.n}</button>
            ))}
          </div>

          <div className="lbl">CO-OP ONLINE</div>
          <div className="coop">
            {!lobby.link && (
              <>
                <input
                  className="name-in"
                  value={name}
                  maxLength={12}
                  placeholder="YOUR NAME"
                  onChange={(e) => setName(e.target.value)}
                />
                <button className="coop-btn" disabled={lobby.busy || !hasName} onClick={lobby.create}>CREATE ROOM</button>
                <div className="join-row">
                  <input
                    value={code}
                    maxLength={5}
                    placeholder="CODE"
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    onKeyDown={(e) => { if (e.key === 'Enter' && code.length === 5 && hasName) lobby.join(code); }}
                  />
                  <button className="coop-btn" disabled={lobby.busy || !hasName || code.length < 5} onClick={() => lobby.join(code)}>JOIN</button>
                </div>
              </>
            )}
            {lobby.link && (
              <>
                <div className="room-code">ROOM <b>{lobby.link.code}</b></div>
                <div className="roster">
                  <div className="r-bar" style={{ '--c': hero.css }}>
                    <b>{name || 'YOU'}</b><span>{hero.n}</span><em>{guest ? '' : 'HOST'}</em>
                  </div>
                  {lobby.peer ? (
                    <div className="r-bar" style={{ '--c': HEROES[lobby.peer.hero].css }}>
                      <b>{lobby.peer.name || 'PLAYER'}</b><span>{HEROES[lobby.peer.hero].n}</span><em>{guest ? 'HOST' : ''}</em>
                    </div>
                  ) : (
                    <div className="r-bar wait"><b>Waiting for your friend...</b></div>
                  )}
                </div>
                {guest && <small>The host picks the arena and difficulty.</small>}
                <button className="coop-btn" onClick={lobby.leave}>LEAVE ROOM</button>
              </>
            )}
            {lobby.busy && <small>Connecting...</small>}
            {lobby.msg && <small className="coop-msg">{lobby.msg}</small>}
          </div>

          {live && <button className="start" onClick={back}>RETURN TO GAME</button>}
          {!(live && guest) && (
            <button className={'start' + (live ? ' alt' : '')} disabled={guest} onClick={start}>
              {guest
                ? 'WAITING FOR HOST...'
                : live
                  ? 'NEW GAME'
                  : lobby.link && lobby.peer ? (cfg.mode === 'versus' ? 'START VERSUS' : 'START CO-OP') : 'ENTER ARENA'}
            </button>
          )}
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
      {hud.home === 'home' && <span className="tag g">HOME · HEALING</span>}
      {hud.home === 'shrine' && <span className="tag g">SHRINE · PRESS ESC TO UPGRADE</span>}
      {hud.ghost && <span className="tag b">HIDDEN</span>}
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
  const players = result.players || [];
  const versus = result.mode === 'versus';
  const key = (p) => (versus ? p.pk * 10000 + p.mk : p.mk);
  const draw = players.length > 1 && players.every((p) => key(p) === key(players[0]));
  const title = result.reason === 'wipe' && !versus
    ? 'THE ARENA HAS FALLEN'
    : versus
      ? (draw ? 'DRAW' : (players[result.mvp]?.n || 'PLAYER') + ' WINS')
      : 'MATCH COMPLETE';
  return (
    <div className="ov">
      <h2>{title}</h2>
      <div className="stat">
        {result.df} · {versus ? 'VERSUS' : 'CO-OP'}<br />
        Score <b>{result.sc}</b> · Best <b>{best}</b><br />
        Time <b>{formatTime(result.time)}</b> · Wave <b>{result.wave}</b>
      </div>
      {players.length > 0 && (
        <table className="results">
          <thead>
            <tr><th>PLAYER</th><th>CHAMPION</th>{versus && <th>PLAYER KILLS</th>}<th>MONSTERS</th><th>DEATHS</th><th /></tr>
          </thead>
          <tbody>
            {players.map((p, i) => (
              <tr key={i} className={i === result.you ? 'me' : ''}>
                <td>{p.n}{i === result.you ? ' (YOU)' : ''}</td>
                <td>{HEROES.find((h) => h.id === p.hero)?.n || ''}</td>
                {versus && <td>{p.pk}</td>}
                <td>{p.mk}</td>
                <td>{p.d}</td>
                <td>{i === result.mvp && !draw ? <span className="mvp">MVP</span> : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {waiting && <p>The host can start another match.</p>}
      <div className="opts">
        {!waiting && <button className="btn go" onClick={retry}>PLAY AGAIN</button>}
        <button className="btn" onClick={menu}>LOBBY</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Root component
// ---------------------------------------------------------------------
export default function App() {
  const [screen, setScreen] = useState('menu');
  const [gameId, setGameId] = useState(0);   // 0 = no game is running
  const [cfg, setCfg] = useState(cfg0);
  const [hud, setHud] = useState(DEFAULT_HUD);
  const [paused, setPaused] = useState(false);
  const [menuInfo, setMenuInfo] = useState(null);
  const [name, setNameState] = useState(readName);
  const [result, setResult] = useState(null);
  const [banner, setBanner] = useState(null);
  const [feed, setFeed] = useState([]);   // kill feed lines
  const [flash, setFlash] = useState(0);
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
  const full = useRef(null);
  const moveBase = useRef(null);
  const moveKnob = useRef(null);
  const aimBase = useRef(null);
  const aimKnob = useRef(null);
  const game = useRef(null);
  const flashRef = useRef(null);

  const setName = (v) => { setNameState(v); writeName(v.trim()); };
  const arenaRef = useRef(arenaFor('coop', 1));
  const nameRef = useRef(name);
  nameRef.current = name;
  const touch = isTouch();
  const hero = HEROES[cfg.hero];
  linkRef.current = link;
  peerRef.current = peer;
  cfgRef.current = cfg;
  screenRef.current = screen;

  // Talk to the friend while in the lobby (the game takes over once it starts)
  useEffect(() => {
    if (!link) return undefined;
    const roomInfo = () => ({ t: 'room', map: cfgRef.current.map, dif: cfgRef.current.dif, mode: cfgRef.current.mode, limit: cfgRef.current.limit });
    const sendSelection = () => link.send({ t: 'sel', hero: cfgRef.current.hero, skin: cfgRef.current.skin, name: nameRef.current.trim() });
    // The host tells the guest which arena and difficulty are picked
    const sendRoom = () => {
      if (link.role === 'host') link.send(roomInfo());
    };
    sendSelection();
    const off = link.listen((m) => {
      if (m.t === 'sel') {
        const first = !peerRef.current;
        setPeer({ hero: m.hero, skin: m.skin, name: m.name });
        if (first) sendSelection();   // answer once so both sides know each other
        sendRoom();
        // A friend arrives while this game is already running: they join it right away
        if (link.role === 'host' && game.current) {
          const joined = game.current.api.attach(link, { hero: m.hero, skin: m.skin, name: m.name });
          if (joined) link.send({ ...roomInfo(), t: 'start', arena: arenaRef.current });
        }
      }
      if (m.t === 'room' && link.role === 'guest') {
        setCfg((c) => ({ ...c, map: m.map, dif: m.dif, mode: m.mode || 'coop', limit: m.limit || 0 }));
      }
      if (m.t === 'start' && screenRef.current !== 'play') {
        arenaRef.current = m.arena || arenaFor(m.mode || 'coop', 2);
        cfgRef.current = { ...cfgRef.current, map: m.map, dif: m.dif, mode: m.mode || 'coop', limit: m.limit || 0 };
        setCfg(cfgRef.current);
        setResult(null);
        setGameId((n) => n + 1);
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
    if (link?.open) link.send({ t: 'sel', hero: cfg.hero, skin: cfg.skin, name: name.trim() });
  }, [cfg.hero, cfg.skin, name]); // eslint-disable-line react-hooks/exhaustive-deps

  // The host keeps the guest's arena view in sync
  useEffect(() => {
    if (link?.open && link.role === 'host') link.send({ t: 'room', map: cfg.map, dif: cfg.dif, mode: cfg.mode, limit: cfg.limit });
  }, [cfg.map, cfg.dif, cfg.mode, cfg.limit]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (!gameId) return undefined;

    // Co-op only when a friend is really connected
    const coop = !!(linkRef.current && peerRef.current && linkRef.current.open);
    const instance = createGame(mount.current, {
      ...cfgRef.current,
      arena: arenaRef.current,
      code: linkRef.current?.code || '',
      name: nameRef.current.trim() || 'PLAYER',
      net: coop ? linkRef.current : null,
      peer: coop ? peerRef.current : null,
    }, {
      mini,
      full,
      jm: [moveBase.current, moveKnob.current],
      ja: [aimBase.current, aimKnob.current],
      hud: setHud,
      banner: setBanner,
      feed: (text, color) => {
        const id = Math.random();
        setFeed((list) => [...list.slice(-5), { id, text, color }]);
        setTimeout(() => setFeed((list) => list.filter((f) => f.id !== id)), 7000);
      },
      flash: setFlash,
      pause: (open, info) => { setPaused(!!open); setMenuInfo(open ? info : null); },
      over: (r) => {
        setResult(r);
        setBest((previous) => {
          const next = Math.max(previous, r.sc);
          writeBest(next);
          return next;
        });
        setGameId(0);
        setScreen('over');
      },
    });
    game.current = instance;

    return () => {
      instance.dispose();
      game.current = null;
      setPaused(false);
      setMenuInfo(null);
      setBanner(null);
      setHud(DEFAULT_HUD);
    };
  }, [gameId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the running game informed about the room code (shown in the ESC menu)
  useEffect(() => {
    game.current?.api.setRoom(link?.code || '');
  }, [link]);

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

  const pick = (key, value) => setCfg((c) => ({ ...c, [key]: value }));
  const play = () => {
    // The host tells the friend to start with the same arena, difficulty, mode and time limit
    arenaRef.current = arenaFor(cfg.mode, link?.open && peer ? 2 : 1);
    if (link?.role === 'host' && link.open && peer) {
      link.send({ t: 'start', map: cfg.map, dif: cfg.dif, mode: cfg.mode, limit: cfg.limit, arena: arenaRef.current });
    }
    setResult(null);
    setGameId((n) => n + 1);
    setScreen('play');
  };
  // The lobby opens on top of the running game; the game keeps going and the player hides
  const toLobby = () => { game.current?.api.away(true); setScreen('menu'); };
  const backToGame = () => { game.current?.api.away(false); setScreen('play'); };
  const api = () => game.current?.api;

  return (
    <>
      {screen === 'menu' && <Menu cfg={cfg} pick={pick} best={best} start={play} lobby={lobby} name={name} setName={setName} live={gameId > 0} back={backToGame} />}

      {screen === 'over' && result && (
        <GameOver result={result} best={best} retry={play} menu={() => setScreen('menu')} waiting={link?.role === 'guest' && !!peer} />
      )}

      {gameId > 0 && (
        <div style={{ display: screen === 'play' ? 'block' : 'none' }}>
          <div className="mount" ref={mount} />
          <div className="flash" ref={flashRef} />
          <div className="jb" ref={moveBase} />
          <div className="jk" ref={moveKnob} />
          <div className="jb a" ref={aimBase} />
          <div className="jk a" ref={aimKnob} />
          {banner && (
            <div className="ban" key={banner.k} style={{ color: banner.c }}>{banner.t}</div>
          )}

          <div className="feed">
            {feed.map((f) => <div key={f.id} style={{ color: f.color }}>{f.text}</div>)}
          </div>

          <div className="hud">
            <div className="row">
              <div className="box" style={{ '--hc': hero.css }}>
                <div>{hero.n} · HP {Math.ceil(hud.hp)}/{hud.max} · LV {hud.lv}</div>
                <div className="bar hp"><i style={{ width: (hud.hp / hud.max) * 100 + '%' }} /></div>
                <div className="coins">COINS <b>{hud.coins}</b> · MONSTERS <b>{hud.mk}</b>{hud.vs && <> · PLAYERS <b>{hud.pk}</b></>}</div>
                <StatusTags hud={hud} />
                {hud.pr >= 0 && peer && (
                  <div className="partner">
                    <div>{peer.name || 'PARTNER'} · {HEROES[peer.hero].n} · LV {hud.pl}{hud.pd ? ' · DOWN' : ''}</div>
                    <div className="bar hp"><i style={{ width: Math.max(0, hud.pr) * 100 + '%' }} /></div>
                  </div>
                )}
              </div>
              <div className="right">
                <div>WAVE <b>{hud.wave}</b> · SCORE <b>{hud.sc}</b></div>
                {hud.lim > 0
                  ? <div>TIME LEFT <b>{formatTime(Math.max(0, hud.lim - hud.tm))}</b></div>
                  : <div>TIME <b>{formatTime(hud.tm)}</b></div>}
                {hud.vs && <div className="vs-score">{name || 'YOU'} <b>{hud.pk}</b> : <b>{hud.pkp}</b> {hud.rn || '...'}</div>}
                <canvas ref={mini} className="mini" width={256} height={256} />
                <button className="map-btn" onClick={() => api()?.map()}>MAP{!touch && ' (M)'}</button>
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

          {hud.mp && (
            <div className="ov map-ov" onClick={() => api()?.map()}>
              <canvas ref={full} width={640} height={640} className="full-map" />
              <p>Press M or click to close. You are hidden while the map is open.</p>
            </div>
          )}

          {hud.rs > 0 && (
            <div className="down">
              <h2>YOU FELL</h2>
              <div className="count">{hud.rs}</div>
              <p>Back in the fight soon. Watch a teammate:</p>
              <div className="spec">
                {hud.po.map((o, i) => (
                  <button key={i} className={hud.ps === i ? 'on' : ''} disabled={o.dead} onClick={() => api()?.spectate(i)}>
                    <i style={{ background: HEROES.find((h) => h.id === o.h)?.css || '#fff' }} />
                    {o.n || 'PLAYER'}{o.dead ? ' (down)' : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          {paused && menuInfo && (
            <div className="ov shop-ov">
              <h2>{menuInfo.shop ? 'UPGRADE SHRINE' : 'PAUSED'}</h2>
              <div className="coin-big">COINS <b>{menuInfo.coins}</b></div>
              <div className="shop-grid">
                <div className="stats-box">
                  <h3>STATS</h3>
                  {menuInfo.stats.map(([k, v]) => (
                    <div className="st" key={k}><span>{k}</span><b>{v}</b></div>
                  ))}
                </div>
                {menuInfo.shop ? (
                  <div className="shop-box">
                    <h3>UPGRADES</h3>
                    {menuInfo.shop.map((s) => (
                      <div className="item" key={s.id}>
                        <div className="meta">
                          <b>{s.n} <small>{s.level}/{s.max}</small></b>
                          <span>{s.d}: {s.now}{s.maxed ? ' (MAX)' : ' > ' + s.next}</span>
                        </div>
                        <button className="buy" disabled={!s.can} onClick={() => api()?.buy(s.id)}>
                          {s.maxed ? 'MAX' : s.cost}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="shop-box hint-box">
                    <h3>UPGRADES</h3>
                    <p>Find a green circle on the ground, stand inside it and press ESC to buy upgrades with your coins.</p>
                  </div>
                )}
              </div>
              {menuInfo.code && <div className="room-line">ROOM CODE <b>{menuInfo.code}</b></div>}
              <p>Press ESC to resume. Other players see you as faded while this menu is open.</p>
              <div className="opts">
                <button className="btn go" onClick={() => api()?.pause()}>RESUME</button>
                {menuInfo.finish && <button className="btn red" onClick={() => api()?.finish()}>FINISH</button>}
                <button className="btn" onClick={toLobby}>LOBBY</button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
__END__
cat > src/index.css <<'__END__'
@import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@600;700;900&family=Rajdhani:wght@500;600;700&display=swap');

/* ===================== Base ===================== */
:root{--p:#4de2ff;--s:#e0b040;--k:#ff4fa3;--bg:#05050c;--ink:#ece8ff}
*{box-sizing:border-box}
html,body,#root{
  height:100%;margin:0;overflow:hidden;
  background:var(--bg);color:var(--ink);
  font-family:'Rajdhani',system-ui,sans-serif;
  user-select:none;-webkit-user-select:none;
  -webkit-tap-highlight-color:transparent;
}
button{font-family:inherit}
button:focus-visible{outline:2px solid #fff;outline-offset:3px}

/* ===================== Menu ===================== */
.menu{
  position:fixed;inset:0;z-index:10;
  display:flex;flex-direction:column;gap:12px;
  padding:calc(env(safe-area-inset-top,0px) + 16px) 22px 18px;
  overflow:auto;touch-action:pan-y;
}
.menu-bg{
  position:fixed;inset:0;z-index:-2;
  background:
    radial-gradient(ellipse at 50% 45%,color-mix(in srgb,var(--hc) 22%,transparent),transparent 55%),
    linear-gradient(160deg,color-mix(in srgb,var(--m1) 55%,#000),color-mix(in srgb,var(--m2) 45%,#000) 75%);
  transition:background .6s;
}
/* Perspective floor grid */
.menu-bg::after{
  content:"";position:absolute;left:-50%;right:-50%;bottom:0;height:45%;
  background-image:
    linear-gradient(color-mix(in srgb,var(--hc) 35%,transparent) 1px,transparent 1px),
    linear-gradient(90deg,color-mix(in srgb,var(--hc) 35%,transparent) 1px,transparent 1px);
  background-size:60px 60px;
  transform:perspective(380px) rotateX(62deg);transform-origin:bottom;
  mask-image:linear-gradient(transparent,#000);
  animation:grid 2.4s linear infinite;
}
@keyframes grid{to{background-position:0 60px,0 0}}

.embers{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none}
.embers i{
  position:absolute;bottom:-10px;border-radius:50%;
  background:var(--hc);box-shadow:0 0 10px var(--hc);
  opacity:0;animation:rise linear infinite;
}
@keyframes rise{
  0%{transform:translateY(0);opacity:0}
  15%{opacity:.8}
  100%{transform:translateY(-100vh) translateX(40px);opacity:0}
}

.menu-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.menu-head h1{
  margin:0;font:900 clamp(28px,5vw,46px) 'Orbitron',sans-serif;
  letter-spacing:.18em;color:#fff;
  text-shadow:0 0 12px var(--hc),0 0 40px var(--hc);
}
.best{font-size:14px;letter-spacing:.2em;opacity:.85}
.best b{color:var(--s);font-family:'Orbitron';margin-left:8px;font-size:18px}

.menu-grid{
  flex:1;min-height:0;display:grid;gap:18px;
  grid-template-columns:minmax(240px,1fr) minmax(300px,1.6fr) minmax(240px,1fr);
}
.panel{
  display:flex;flex-direction:column;gap:10px;overflow:auto;min-height:0;padding:20px;
  background:linear-gradient(180deg,rgba(14,16,32,.78),rgba(6,7,16,.78));
  border:1px solid color-mix(in srgb,var(--hc) 35%,transparent);
  border-radius:16px;backdrop-filter:blur(10px);
}

/* ---- Hero info ---- */
.hero-info{animation:slideIn .45s ease both}
@keyframes slideIn{from{opacity:0;transform:translateX(-24px)}}
.hero-title{font-size:13px;letter-spacing:.3em;opacity:.7}
.hero-name{
  margin:0;font:900 clamp(30px,3.6vw,46px) 'Orbitron',sans-serif;line-height:1;
  color:var(--hc);text-shadow:0 0 18px var(--hc);
}
.hero-info p{margin:0;font-size:15px;line-height:1.6;opacity:.85}
.stat-row{display:grid;grid-template-columns:58px 1fr 30px;align-items:center;gap:8px;font-weight:700;font-size:14px}
.stat-row em{font:700 11px 'Orbitron';font-style:normal;text-align:right;opacity:.8}
.stat-bar{height:8px;background:rgba(255,255,255,.08);border-radius:4px;overflow:hidden}
.stat-bar i{
  display:block;height:100%;border-radius:4px;background:var(--hc);
  box-shadow:0 0 10px var(--hc);transform-origin:left;
  animation:fill .7s cubic-bezier(.2,.8,.2,1) both;
}
@keyframes fill{from{transform:scaleX(0)}}
.abilities{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.ability{display:flex;gap:10px;align-items:center;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.04)}
.ability kbd{
  flex:0 0 66px;text-align:center;padding:5px 2px;border-radius:6px;
  border:1px solid color-mix(in srgb,var(--hc) 60%,transparent);
  font:700 10px 'Orbitron';color:var(--hc);
}
.ability b{display:block;font-size:14px}
.ability small{display:block;font-size:12px;opacity:.65;line-height:1.3}

/* ---- Hero stage ---- */
.hero-stage{position:relative;display:flex;flex-direction:column;align-items:center;min-height:420px}
.pv{position:relative;z-index:2;flex:1;width:100%;min-height:300px;cursor:grab;touch-action:none;animation:float 4s ease-in-out infinite}
.pv:active{cursor:grabbing}
.pv canvas{display:block;width:100%;height:100%}
@keyframes float{50%{transform:translateY(-10px)}}
.ring{
  position:absolute;top:42%;left:50%;border-radius:50%;pointer-events:none;
  aspect-ratio:1;translate:-50% -50%;
}
.ring-a{width:min(90%,440px);border:2px dashed color-mix(in srgb,var(--hc) 45%,transparent);animation:spin 28s linear infinite}
.ring-b{width:min(70%,340px);border:2px solid transparent;border-top-color:var(--hc);border-bottom-color:var(--hc);filter:drop-shadow(0 0 10px var(--hc));animation:spin 6s linear infinite reverse}
@keyframes spin{to{rotate:360deg}}
.beam{
  position:absolute;top:0;bottom:110px;left:50%;width:46%;translate:-50% 0;pointer-events:none;
  background:linear-gradient(transparent,color-mix(in srgb,var(--hc) 30%,transparent));
  clip-path:polygon(30% 0,70% 0,100% 100%,0 100%);
  animation:beam .8s ease both;
}
@keyframes beam{from{opacity:0;transform:scaleY(0);transform-origin:bottom}}
.platform{
  width:min(80%,360px);height:42px;margin-top:-26px;border-radius:50%;
  border:2px solid var(--hc);
  background:radial-gradient(ellipse,color-mix(in srgb,var(--hc) 55%,transparent),transparent 70%);
  box-shadow:0 0 30px var(--hc);animation:pulse 2.2s ease-in-out infinite;
}
@keyframes pulse{50%{box-shadow:0 0 60px var(--hc)}}
.stage-name{
  margin-top:8px;font:900 26px 'Orbitron';letter-spacing:.35em;
  text-shadow:0 0 16px var(--hc);animation:pop .5s ease both;
}
@keyframes pop{from{opacity:0;transform:scale(1.6);letter-spacing:.8em}}
.hero-pick{position:relative;z-index:3;display:flex;justify-content:center;flex-wrap:wrap;gap:12px;padding:12px 0 4px}
.hero-card{
  width:92px;height:84px;padding:8px;cursor:pointer;color:#fff;
  display:flex;flex-direction:column;align-items:center;justify-content:space-between;
  background:rgba(10,12,26,.8);border:2px solid rgba(255,255,255,.16);border-radius:12px;
  transition:transform .2s,border-color .2s,box-shadow .2s;
}
.hero-card i{
  width:40px;height:40px;border-radius:50%;
  background:radial-gradient(circle at 35% 30%,#fff,var(--c) 35%,#050510 100%);
}
.hero-card span{font:700 10px 'Orbitron'}
.hero-card:hover{transform:translateY(-4px)}
.hero-card.on{border-color:var(--c);transform:translateY(-6px);box-shadow:0 0 24px var(--c)}

/* ---- Arena and difficulty ---- */
.lbl{font:700 11px 'Orbitron';letter-spacing:.3em;opacity:.65;margin-top:4px}
.map{
  display:flex;flex-direction:column;gap:4px;text-align:left;cursor:pointer;color:#fff;
  padding:12px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.14);
  background:linear-gradient(120deg,color-mix(in srgb,var(--a) 65%,#000),color-mix(in srgb,var(--b) 65%,#000));
  opacity:.65;transition:opacity .2s,transform .2s,border-color .2s;
}
.map b{font:700 13px 'Orbitron'}
.map small{font-size:13px;opacity:.8;line-height:1.4}
.map:hover{opacity:1}
.map.on{opacity:1;border-color:var(--hc);box-shadow:0 0 18px color-mix(in srgb,var(--hc) 50%,transparent);transform:translateX(-4px)}
.dif{display:flex;gap:8px;flex-wrap:wrap}
.dif button{
  flex:1;padding:10px 6px;cursor:pointer;color:#fff;border-radius:8px;
  border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.04);
  font:700 11px 'Orbitron';
}
.dif button.on{background:var(--hc);color:#07070d;border-color:var(--hc)}
.start{
  position:relative;overflow:hidden;flex-shrink:0;margin-top:auto;padding:18px;cursor:pointer;color:#fff;
  font:900 20px 'Orbitron';letter-spacing:.12em;border-radius:12px;
  border:2px solid var(--hc);background:color-mix(in srgb,var(--hc) 22%,#07070d);
  transition:transform .2s,box-shadow .2s;
}
.start::after{
  content:"";position:absolute;top:0;bottom:0;width:40%;left:-60%;
  background:linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent);
  animation:shine 2.6s infinite;
}
@keyframes shine{60%,100%{left:130%}}
.start:hover{transform:translateY(-2px);box-shadow:0 0 34px var(--hc)}

@media (max-width:900px){
  .menu-grid{flex:none;grid-template-columns:1fr}
  .hero-stage{order:-1}
  .panel{overflow:visible}
}
@media (prefers-reduced-motion:reduce){
  .menu *,.menu-bg::after{animation:none!important}
  .embers{display:none}
}

/* ===================== Game ===================== */
.mount,.mount canvas{position:fixed;inset:0;display:block;touch-action:none}
.hud{position:fixed;inset:0;pointer-events:none;z-index:5;padding:calc(env(safe-area-inset-top,0px) + 12px) 14px 14px}
.row{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.bar{height:12px;background:rgba(255,255,255,.12);overflow:hidden;clip-path:polygon(0 0,100% 0,97% 100%,0 100%)}
.bar i{display:block;height:100%}
.hp i{background:linear-gradient(90deg,#0a5a7a,var(--hc,var(--p)))}
.xp{height:5px;margin-top:3px}
.xp i{background:linear-gradient(90deg,#7a5a20,var(--s))}
.box{width:min(250px,46vw);font:11px 'Orbitron',sans-serif;letter-spacing:1px}
.box .bar{margin-top:4px}
.tags{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}
.tag{font:700 9px 'Orbitron';padding:3px 6px;border-radius:3px;background:rgba(0,0,0,.5);border:1px solid}
.tag.g{color:#5affc8}.tag.r{color:#ff6a4a}.tag.b{color:#6ad0ff}.tag.y{color:var(--s)}.tag.p{color:#b080ff}
.right{display:flex;flex-direction:column;align-items:flex-end;gap:6px;font:700 13px 'Orbitron',sans-serif}
.right b{color:var(--s)}
.mini{width:150px;height:150px;border-radius:50%;border:2px solid rgba(255,255,255,.3);background:rgba(5,5,12,.6);transition:width .25s,height .25s}
.mini.big{width:min(340px,60vw);height:min(340px,60vw)}
.hint{font:10px 'Orbitron';opacity:.5}
.boss{width:min(520px,70vw);margin:8px auto 0;text-align:center;font:12px 'Orbitron';color:var(--k);letter-spacing:3px}
.boss .bar{height:13px;margin-top:5px;border:1px solid var(--k)}
.boss i{background:linear-gradient(90deg,#7a00cc,var(--k))}

.skills{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);transform:translateX(-50%);display:flex;gap:10px;z-index:6;pointer-events:none}
.sk{width:62px;height:62px;position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;border:2px solid var(--hc,var(--p));background:rgba(10,14,24,.78);color:var(--hc,var(--p));font-family:'Orbitron'}
.sk i{position:absolute;left:0;right:0;top:0;background:rgba(0,0,0,.7)}
.sk span{position:relative;font-size:15px;font-weight:900}
.sk em{position:relative;font-style:normal;font-size:7px;opacity:.8;text-align:center}
.sk.u{border-color:var(--s);color:var(--s)}
.sk.rdy{box-shadow:0 0 14px currentColor}
.chg{position:fixed;left:50%;bottom:100px;transform:translateX(-50%);width:170px;height:6px;background:rgba(255,255,255,.12);z-index:6}
.chg i{display:block;height:100%;background:#fff;box-shadow:0 0 10px #fff}
.ban{position:fixed;top:22%;left:0;right:0;text-align:center;font:900 clamp(24px,7vw,56px) 'Orbitron';text-shadow:0 0 24px currentColor;z-index:6;pointer-events:none;animation:bn 2.4s forwards}
@keyframes bn{0%{opacity:0;transform:scale(.9)}15%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0}}
.flash{position:fixed;inset:0;z-index:4;pointer-events:none;background:radial-gradient(transparent 40%,rgba(255,30,100,.5));opacity:0}

/* ---- Touch controls ---- */
.jb,.jk{position:fixed;border-radius:50%;pointer-events:none;display:none;z-index:7}
.jb{width:120px;height:120px;border:2px solid rgba(255,255,255,.3);margin:-60px 0 0 -60px}
.jk{width:48px;height:48px;background:rgba(77,226,255,.5);margin:-24px 0 0 -24px}
.jb.a{border-color:rgba(255,79,163,.5)}
.jk.a{background:rgba(255,79,163,.5)}
.tb{position:fixed;right:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 150px);z-index:8;display:grid;grid-template-columns:repeat(2,60px);gap:10px;touch-action:none}
.ab{width:60px;height:60px;border-radius:50%;border:2px solid var(--p);background:rgba(10,14,24,.7);color:var(--p);font:700 10px 'Orbitron',sans-serif}
.ab.gold{border-color:var(--s);color:var(--s)}
.ab.wide{grid-column:span 2;width:100%;border-radius:30px}

/* ===================== Overlays ===================== */
.ov{position:fixed;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px;text-align:center;background:rgba(5,5,12,.88);backdrop-filter:blur(6px);overflow:auto}
.ov h2{margin:0;font:900 clamp(22px,5vw,38px) 'Orbitron';color:var(--p);text-shadow:0 0 20px var(--p)}
.ov p{margin:0;max-width:520px;font-size:16px;line-height:1.6;opacity:.82}
.btn,.card{font:700 13px 'Orbitron',sans-serif;color:var(--ink);background:rgba(15,16,28,.85);border:2px solid var(--p);padding:10px 22px;cursor:pointer;transition:background .2s,color .2s,transform .15s}
.btn:hover,.card:hover{transform:translateY(-2px);background:var(--p);color:#07070d}
.go{border-color:var(--s);color:var(--s);padding:14px 44px;font-size:16px}
.go:hover{background:var(--s)}
.cards,.opts{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
.card{display:flex;flex-direction:column;gap:6px;width:180px;padding:14px 10px;border-color:var(--s)}
.card b{color:var(--s);font-size:14px}
.card span{font:600 14px 'Rajdhani';opacity:.85}
.card:hover b,.card:hover span{color:#07070d}
.stat{font:15px/1.9 'Orbitron'}
.stat b{color:var(--s)}

/* ===================== Skins ===================== */
.skin-pick{position:relative;z-index:3;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;padding-top:10px}
.skin-pick button{display:flex;align-items:center;gap:6px;padding:7px 12px;border-radius:20px;cursor:pointer;color:#fff;background:rgba(10,12,26,.8);border:1px solid rgba(255,255,255,.2);font:700 10px 'Orbitron'}
.skin-pick button.on{border-color:var(--hc);box-shadow:0 0 16px var(--hc)}
.skin-pick i{width:12px;height:12px;border-radius:50%}
.skin-pick i.prism{background:conic-gradient(#27c8ff,#2dff8f,#ff2ea6,#b45bff,#27c8ff)!important;animation:spin 3s linear infinite}

/* ===================== Level up animation ===================== */
.level-title{animation:levelIn .6s cubic-bezier(.2,1.6,.4,1) both}
@keyframes levelIn{from{opacity:0;transform:scale(3);letter-spacing:.6em}}
.cards .card{animation:cardIn .5s ease backwards}
@keyframes cardIn{from{opacity:0;transform:translateY(60px) rotateX(70deg)}}

/* ===================== Auto attack toggle ===================== */
.auto-btn{position:fixed;left:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);z-index:8;padding:10px 14px;cursor:pointer;color:#fff;font:700 11px 'Orbitron';border-radius:8px;background:rgba(10,14,24,.75);border:2px solid rgba(255,255,255,.25)}
.auto-btn.on{border-color:var(--hc);color:var(--hc);box-shadow:0 0 16px var(--hc)}

/* ===================== Menu tips ===================== */
.tip{flex-shrink:0;text-align:center;font:600 14px 'Rajdhani';letter-spacing:.08em;opacity:.75;animation:tipIn 5s ease both}
@keyframes tipIn{0%{opacity:0;transform:translateY(8px)}10%,85%{opacity:.75;transform:none}100%{opacity:0}}

/* ===================== Co-op lobby ===================== */
.coop{display:flex;flex-direction:column;gap:8px}
.coop small{opacity:.7;font-size:13px;line-height:1.3}
.coop-msg{color:#ff8aa8;opacity:1!important}
.coop-btn{padding:9px 10px;cursor:pointer;color:#fff;border-radius:8px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.05);font:700 11px 'Orbitron'}
.coop-btn:hover:not(:disabled){background:var(--hc);color:#07070d}
.coop-btn:disabled{opacity:.45;cursor:not-allowed}
.join-row{display:flex;gap:8px}
.join-row input{flex:1;min-width:0;padding:9px 10px;border-radius:8px;text-align:center;letter-spacing:.3em;text-transform:uppercase;color:#fff;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.28);font:700 14px 'Orbitron';user-select:text;-webkit-user-select:text}
.join-row input:focus{outline:none;border-color:var(--hc)}
.room-code{font:700 12px 'Orbitron';letter-spacing:.2em;opacity:.8}
.room-code b{display:block;margin-top:4px;font-size:26px;letter-spacing:.35em;color:var(--hc);text-shadow:0 0 14px var(--hc)}
.room-state{font-size:14px;font-weight:700}
.start:disabled{opacity:.5;cursor:not-allowed;transform:none;box-shadow:none}
.partner{margin-top:8px;font:10px 'Orbitron';letter-spacing:1px;opacity:.9}

/* ---------- Lobby, shop, map, respawn ---------- */
.lobby-tag { margin-left: 14px; padding: 4px 12px; border: 1px solid var(--hc, #27c8ff); border-radius: 999px; letter-spacing: .3em; font-size: 12px; opacity: .85; }
.name-in { width: 100%; box-sizing: border-box; padding: 9px 10px; margin-bottom: 8px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.2); border-radius: 8px; color: #fff; font: inherit; letter-spacing: .12em; text-transform: uppercase; }
.roster { display: grid; gap: 6px; margin: 6px 0; }
.r-bar { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-left: 4px solid var(--c, #27c8ff); background: rgba(255,255,255,.07); border-radius: 6px; font-size: 12px; }
.r-bar b { flex: 1; letter-spacing: .1em; }
.r-bar span { opacity: .8; }
.r-bar em { font-style: normal; font-size: 10px; color: #ffd24a; letter-spacing: .15em; }
.r-bar.wait { opacity: .55; border-left-color: #666; }
.map:disabled, .dif button:disabled { opacity: .55; cursor: not-allowed; }
.coins { margin-top: 6px; font-size: 13px; letter-spacing: .12em; color: #ffd24a; }
.coins b { color: #fff; }
.map-btn { margin-top: 6px; padding: 6px 12px; background: rgba(0,0,0,.5); color: #fff; border: 1px solid rgba(255,255,255,.35); border-radius: 6px; cursor: pointer; letter-spacing: .15em; font-size: 11px; }
.map-ov { cursor: pointer; }
.full-map { width: min(80vh, 92vw); height: min(80vh, 92vw); border-radius: 10px; }
.shop-ov { overflow-y: auto; padding: 20px 0; }
.coin-big { font-size: 18px; letter-spacing: .2em; color: #ffd24a; margin-bottom: 10px; }
.coin-big b { color: #fff; }
.shop-grid { display: flex; gap: 16px; flex-wrap: wrap; justify-content: center; width: min(900px, 94vw); }
.stats-box, .shop-box { flex: 1 1 280px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.15); border-radius: 10px; padding: 12px 14px; text-align: left; }
.stats-box h3, .shop-box h3 { margin: 0 0 8px; letter-spacing: .25em; font-size: 12px; opacity: .8; }
.st { display: flex; justify-content: space-between; padding: 4px 0; font-size: 12px; border-bottom: 1px solid rgba(255,255,255,.07); }
.st span { opacity: .75; letter-spacing: .1em; }
.item { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,.07); }
.item .meta { flex: 1; display: grid; gap: 2px; font-size: 12px; }
.item .meta small { opacity: .6; }
.item .meta span { opacity: .75; font-size: 11px; }
.buy { min-width: 64px; padding: 7px 10px; border-radius: 6px; border: 1px solid #2dff8f; background: rgba(45,255,143,.15); color: #2dff8f; cursor: pointer; font: inherit; font-weight: 700; }
.buy:disabled { opacity: .35; cursor: not-allowed; border-color: #888; color: #bbb; background: transparent; }
.hint-box p { font-size: 12px; opacity: .8; line-height: 1.5; }
.down { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; padding-top: 12vh; pointer-events: none; z-index: 30; color: #fff; text-shadow: 0 0 12px rgba(0,0,0,.8); }
.down h2 { margin: 0; letter-spacing: .3em; color: #ff4fa3; }
.down .count { font-size: 72px; font-weight: 800; }
.spec { display: flex; gap: 10px; pointer-events: auto; margin-top: 8px; }
.spec button { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: rgba(0,0,0,.6); color: #fff; border: 1px solid rgba(255,255,255,.3); border-radius: 999px; cursor: pointer; font: inherit; letter-spacing: .1em; }
.spec button.on { border-color: #27c8ff; box-shadow: 0 0 12px #27c8ff; }
.spec button:disabled { opacity: .4; cursor: not-allowed; }
.spec i { width: 14px; height: 14px; border-radius: 50%; display: inline-block; }

.mode-note { display: block; opacity: .7; font-size: 11px; margin: 4px 0 8px; line-height: 1.4; }
.start.alt { background: transparent; border: 1px solid var(--hc, #27c8ff); margin-top: 8px; }
.results { border-collapse: collapse; margin: 12px 0; min-width: min(560px, 92vw); font-size: 13px; }
.results th { letter-spacing: .15em; font-size: 10px; opacity: .7; padding: 6px 12px; text-align: left; }
.results td { padding: 8px 12px; border-top: 1px solid rgba(255,255,255,.12); }
.results tr.me td { background: rgba(39,200,255,.12); }
.mvp { padding: 3px 10px; border-radius: 999px; background: #ffd24a; color: #111; font-weight: 800; letter-spacing: .15em; font-size: 11px; }
.vs-score { margin-top: 4px; letter-spacing: .1em; }
.room-line { margin: 8px 0; letter-spacing: .25em; color: #ffd24a; }
.room-line b { color: #fff; font-size: 20px; }
.btn.red { border-color: #ff4a5a; color: #ff4a5a; }
.btn.red:hover { background: #ff4a5a; color: #07070d; }

.feed { position: fixed; left: 16px; top: 38%; z-index: 25; display: grid; gap: 4px; pointer-events: none; font-size: 13px; letter-spacing: .08em; text-shadow: 0 0 6px #000; }
.feed div { padding: 4px 10px; background: rgba(0,0,0,.45); border-left: 3px solid currentColor; border-radius: 4px; animation: feedIn .3s ease; }
@keyframes feedIn { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: none; } }
__END__
cat > src/game/ArenaPreview.js <<'__END__'
// =====================================================================
//  ArenaPreview.js - rotating 3D diorama of the selected arena
// =====================================================================
import * as THREE from 'three';
import { MAPS } from './config.js';
import { mat, disposeScene } from './models.js';
import { buildProp, floorTexture } from './world.js';
import { createWeather } from './weather.js';

export class ArenaPreview {
  constructor(el, idx) {
    this.el = el;
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);
    this.clock = new THREE.Clock();
    this.time = 0;
    this.set(idx);
    this.loop = this.loop.bind(this);
    this.loop();
  }

  set(idx) {
    if (this.scene) disposeScene(this.scene);
    const map = MAPS[idx];
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(map.sky, 0x101018, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.position.set(8, 20, 10);
    this.scene.add(sun);

    const island = new THREE.Group();
    this.scene.add(island);
    const tex = floorTexture(map, 2);
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(15, 12, 2, 48),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(map.floor).multiplyScalar(4), emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6 }),
    );
    ground.position.y = -1;
    island.add(ground);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(15, 0.18, 8, 80), mat(map.glow[0], 1.5));
    rim.rotation.x = Math.PI / 2;
    island.add(rim);

    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const d = i % 2 ? 11.5 : 7.5;
      const prop = buildProp(map, map.glow[i % 3]);
      prop.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      prop.scale.setScalar(0.8 + (i % 3) * 0.25);
      island.add(prop);
    }
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(1.6), mat(map.glow[1], 1.3));
    heart.position.y = 4;
    island.add(heart);

    this.island = island;
    this.heart = heart;
    this.weather = createWeather(this.scene, map, 260, 30);
  }

  loop() {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const far = w < h ? 52 : 38;
    this.camera.position.set(0, far * 0.6, far);
    this.camera.lookAt(0, 1, 0);
    this.island.rotation.y = this.time * 0.25;
    this.heart.position.y = 4 + Math.sin(this.time * 2) * 0.6;
    this.heart.rotation.y = this.time;
    this.weather.update(dt, this.time, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    disposeScene(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
__END__
cat > src/game/Game.js <<'__END__'
// =====================================================================
//  Game.js - main loop: input, combat, enemies, waves, pickups, HUD
// =====================================================================
import * as THREE from 'three';
import { HEROES, MAPS, DIFFS, ARENA, makeHomes, PLAYER_RADIUS, PVP_SCALE } from './config.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildHero, buildEnemy, animateHero, disposeScene, mat, makeLabel, setGhost } from './models.js';
import { createParticles, createSound, createLightTrail } from './fx.js';
import { buildWorld } from './world.js';
import { createAbilities } from './abilities.js';
import { createWeather } from './weather.js';

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Monster stats, shared by the host (real monsters) and the guest (copies)
const ENEMY_TYPES = {
  grunt: { hp: 34, speed: 5, r: 1.25, dmg: 9, color: 0x8a4bff, xp: 10 },
  runner: { hp: 18, speed: 8, r: 0.8, dmg: 6, color: 0xff2ea6, xp: 12 },
  gunner: { hp: 36, speed: 3.6, r: 0.9, dmg: 8, color: 0x27c8ff, xp: 18 },
  boss: { hp: 900, speed: 3.4, r: 3, dmg: 22, color: 0xff2ea6, xp: 200 },
};
const KINDS = ['grunt', 'runner', 'gunner', 'boss'];
const PICKUP_TYPES = ['hp', 'speed', 'power'];

export function createGame(mount, cfg, ui) {
  const hero = HEROES[cfg.hero];
  const map = MAPS[cfg.map];
  const diff = DIFFS[cfg.dif];
  const skin = hero.skins[cfg.skin] || hero.skins[0];

  // Co-op: the host simulates the monsters, the guest shows copies of them
  // These can change while the game runs: a friend may join a game that was started alone
  let net = cfg.net || null;
  let isHost = net?.role === 'host';
  let isGuest = net?.role === 'guest';
  let peerInfo = cfg.peer || null;
  let peerHero = net && peerInfo ? HEROES[peerInfo.hero] : null;
  const versus = cfg.mode === 'versus';
  const A = cfg.arena || ARENA;   // half size of the arena (versus rooms are smaller)
  const HOMES = makeHomes(A);
  const myName = cfg.name || 'PLAYER';
  const feed = (text, color) => ui.feed?.(text, color || '#ffffff');
  const limit = (cfg.limit || 0) * 60;   // match length in seconds (0 = open ended)
  let roomCode = cfg.code || '';
  // In versus every player has a house of their own
  const myHome = HOMES[versus && isGuest ? 1 : 0];
  let peerSkin = peerHero ? (peerHero.skins[peerInfo.skin] || peerHero.skins[0]) : null;

  // ---------------- Scene, camera, lights ----------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(map.fog);
  scene.fog = new THREE.Fog(map.fog, map.fogNear, map.fogFar);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  mount.appendChild(renderer.domElement);

  // Bloom makes every neon part glow
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.4, 0.45);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const particles = createParticles(scene);
  const sound = createSound();
  const trail = createLightTrail(scene, new THREE.Color(skin.c1).lerp(new THREE.Color(0x8890a8), 0.5), 130, 10);

  // Dim world light + a soft light around the player only
  scene.add(new THREE.HemisphereLight(map.sky, 0x202038, 0.28));
  const moon = new THREE.DirectionalLight(0xb8d0ff, 0.12);
  moon.position.set(-20, 40, 20);
  scene.add(moon);
  const lamp = new THREE.PointLight(new THREE.Color(skin.c1).lerp(new THREE.Color(0xffffff), 0.15), 140, 24, 1.8);
  scene.add(lamp);

  const world = buildWorld(scene, map, versus ? 2 : 1, A);
  // Places monsters cannot enter: the houses and the green upgrade shrines
  const safeZones = [...world.homes, ...world.shrines];
  const zoneAt = (o) => safeZones.find((z) => dist(o, z) < z.r);
  const shrineAt = (o) => world.shrines.find((z) => dist(o, z) < z.r);
  // The shop opens in a green shrine and also inside your own house
  const shopAt = (o) => shrineAt(o) || (dist(o, myHome) < myHome.r ? myHome : null);
  const weather = createWeather(scene, map);
  sound.music(map.music);

  // ---------------- State ----------------
  const model = buildHero(hero, cfg.skin);
  scene.add(model);
  if (cfg.name) {
    const tag = makeLabel(cfg.name, '#' + skin.c1.toString(16).padStart(6, '0'));
    tag.position.y = 4.4;
    model.add(tag);
  }
  const P = {
    self: true, x: myHome.x + (isHost ? -3 : isGuest ? 3 : 0), z: myHome.z, hp: hero.hp, max: hero.hp, speed: hero.speed,
    dmg: 1, rate: 1, face: Math.PI, vis: Math.PI, rel: 0, lv: 1,
    pk: 0, deaths: 0, coins: 0, mk: 0, armor: 0, regen: 0, vamp: 0, cdr: 0, fortune: 1, reach: 1, dcd: 1.4,
    dash: 0, dashTime: 0, dx: 0, dz: -1, nova: 0, q: 0, ult: 0,
    shield: 0, boostSpeed: 0, boostPower: 0, fire: 0, hurt: 0,
    vx: 0, vz: 0, stride: 0, swing: 0, combo: 0,
  };
  const enemies = [];
  const shots = [];
  const enemyShots = [];
  const pickups = [];
  const effects = [];
  let wave = 0, score = 0, kills = 0, nextWave = 3, paused = false, dead = false;
  let spawnTimer = 0, levelGlow = 0;
  let portalCool = 0, lastPvpOut = -99, away = false, userMuted = false, pvpOut = 0, lastPvp = -99, inputLock = false, mapOpen = false, respawn = 0, spectateIdx = 0, ghostShown = false, enemyId = 0, pickId = 0;   // inputLock: menus open while the world keeps running (co-op)
  let charging = false, charge = 0, time = 0, hudTimer = 0, bannerKey = 0, hazard = '';

  const banner = (t, c) => ui.banner({ t, c, k: ++bannerKey });
  const bannerAll = (t, c) => { banner(t, c); net?.send({ t: 'b', x: t, c }); };
  const locked = () => paused || inputLock || dead;
  // Hidden = invisible to monsters and shown quarter-transparent to everyone (menu or map open)
  const ghost = () => manualPause || mapOpen || away;

  // Shared geometry and materials for frequently spawned objects
  const sphere = new THREE.SphereGeometry(1, 10, 8);
  const gem = new THREE.OctahedronGeometry(0.5);
  const shotMat = new THREE.MeshBasicMaterial({ color: skin.c1 });
  const foeShotMat = new THREE.MeshBasicMaterial({ color: 0xc0506a });
  const peerShotMat = new THREE.MeshBasicMaterial({ color: peerSkin ? peerSkin.c1 : 0xffffff });
  const pickMats = { hp: mat(0x3fbf7a, 0.6), speed: mat(0xd0a83a, 0.6), power: mat(0x8a5fd0, 0.6) };

  // ---------------- Input ----------------
  const keys = {};
  const mouse = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
  const aimPoint = new THREE.Vector3();
  let mouseDown = false;
  let autoAttack = false;   // permanent attack toggle (key T or on-screen button)
  let clicked = false;
  let attackHeld = false;   // on-screen attack button
  const sticks = { move: null, aim: null };
  const canvas = renderer.domElement;

  const tint = '#' + skin.c1.toString(16).padStart(6, '0');
  const cursor = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="none" stroke="${tint}" stroke-width="2">` +
    '<circle cx="16" cy="16" r="9"/><path d="M16 1v9M16 22v9M1 16h9M22 16h9"/><circle cx="16" cy="16" r="2" fill="#fff" stroke="none"/></svg>';
  canvas.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(cursor)}") 16 16, crosshair`;

  const setMouse = (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);

  function showStick(els, s) {
    const [base, knob] = els;
    if (!base || !knob) return;
    base.style.display = knob.style.display = s ? 'block' : 'none';
    if (!s) return;
    base.style.left = s.ox + 'px';
    base.style.top = s.oy + 'px';
    knob.style.left = s.ox + s.x * 50 + 'px';
    knob.style.top = s.oy + s.y * 50 + 'px';
  }

  function updateStick(s, e) {
    let x = (e.clientX - s.ox) / 50, y = (e.clientY - s.oy) / 50;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    s.x = x; s.y = y;
  }

  const onPointerDown = (e) => {
    if (e.target?.closest?.('button')) return;
    if (e.pointerType !== 'touch') return;
    {
      const name = e.clientX < innerWidth / 2 ? 'move' : 'aim';
      sticks[name] = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      showStick(name === 'move' ? ui.jm : ui.ja, sticks[name]);
      return;
    }
  };
  const onPointerMove = (e) => {
    if (e.pointerType !== 'touch') { setMouse(e); return; }
    for (const name of ['move', 'aim']) {
      const s = sticks[name];
      if (s && s.id === e.pointerId) {
        updateStick(s, e);
        showStick(name === 'move' ? ui.jm : ui.ja, s);
      }
    }
  };
  const onPointerUp = (e) => {
    if (e.pointerType === 'touch') {
      for (const name of ['move', 'aim']) {
        if (sticks[name]?.id === e.pointerId) {
          sticks[name] = null;
          showStick(name === 'move' ? ui.jm : ui.ja, null);
        }
      }
      return;
    }
  };

  // Mouse events (not pointer events) report each button even while others are held
  const onMouseDown = (e) => {
    if (e.target?.closest?.('button')) return;
    e.preventDefault();
    setMouse(e);
    if (locked()) return;
    if (e.button === 0) { mouseDown = true; clicked = true; }
    if (e.button === 2) dash();            // right click = dash (same as Shift)
    if (e.button === 1) charging = true;   // middle click = heavy attack
  };
  const onMouseUp = (e) => {
    if (e.button === 0) mouseDown = false;
    if (e.button === 1) releaseHeavy();
  };
  // ESC opens the pause menu, or the upgrade shop when standing in a green shrine.
  // In co-op the world cannot stop, so the player is locked and hidden instead.
  let manualPause = false;
  function togglePause() {
    if (away) return;
    if (mapOpen) { toggleMap(); return; }
    if (dead && !net) return;
    if (manualPause) {
      manualPause = false;
      paused = false;
      inputLock = false;
      ui.pause?.(false, null);
    } else if (!paused && !inputLock) {
      manualPause = true;
      if (net) inputLock = true; else paused = true;
      onBlur();
      ui.pause?.(true, menuInfo());
    }
  }

  // M opens the full map. The player is hidden and locked while it is open.
  function toggleMap() {
    if (away || dead || manualPause) return;
    mapOpen = !mapOpen;
    inputLock = mapOpen;
    onBlur();
  }

  const onKeyDown = (e) => {
    if (away) return;   // the lobby is open on top of the running game
    keys[e.code] = true;
    if (e.ctrlKey || e.altKey) e.preventDefault();
    if (e.code === 'KeyN' && !e.repeat) { userMuted = !userMuted; sound.setMuted(userMuted); }
    if (e.code === 'Space') e.preventDefault();
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) dash();
    if (e.repeat) return;
    if (e.code === 'Escape') togglePause();
    if (e.code === 'KeyM') toggleMap();
    if (e.code === 'KeyQ') skill();
    if (e.code === 'KeyE') nova();
    if (e.code === 'KeyR') ultimate();
    if (e.code === 'KeyF') charging = true;
    if (e.code === 'KeyT') autoAttack = !autoAttack;
  };
  const onKeyUp = (e) => {
    keys[e.code] = false;
    if (e.code === 'KeyF') releaseHeavy();
  };
  const onBlur = () => {
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    mouseDown = false; attackHeld = false; charging = false; charge = 0;
  };
  const noMenu = (e) => e.preventDefault();

  window.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', noMenu);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ---------------- Combat ----------------
  const power = () => P.dmg * (P.boostPower > 0 ? 1.6 : 1);

  // fake = a visual copy of the partner's shot: it never hurts anything
  function spawnShot(x, z, angle, dmg, speed, life, size, pierce, fake) {
    const mesh = new THREE.Mesh(sphere, fake ? peerShotMat : shotMat);
    mesh.scale.setScalar(size);
    mesh.position.set(x, 1.5, z);
    scene.add(mesh);
    shots.push({ mesh, x, z, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed,
      dmg, life, size, pierce, fake, hit: new Set() });
  }

  function shoot(angle, dmg, speed, life, size, pierce) {
    const range = life * P.reach;
    spawnShot(P.x, P.z, angle, dmg * power(), speed, range, size, pierce, false);
    net?.send({ t: 's', x: +P.x.toFixed(2), z: +P.z.toFixed(2), a: +angle.toFixed(3), sp: speed, li: range, sz: size });
  }

  function basicAttack() {
    const a = hero.atk;
    P.combo = (P.combo + 1) % 3;
    const finisher = P.combo === 0;
    for (let i = 0; i < a.count; i++) {
      shoot(P.face + (i - (a.count - 1) / 2) * a.spread, a.dmg * (finisher ? 1.6 : 1), a.speed, a.life,
        a.size * (finisher ? 1.6 : 1), a.pierce + (finisher ? 1 : 0));
    }
    particles.burst(P.x + Math.sin(P.face) * 1.3, 1.6, P.z + Math.cos(P.face) * 1.3, skin.c1, finisher ? 9 : 4, 5, 0.7);
    sound.shot(hero.id);
    P.swing = 0.16;
    P.fire = a.rate / P.rate;
  }

  function releaseHeavy() {
    if (charging && charge > 0.25 && !locked()) {
      shoot(P.face, hero.heavy.dmg * charge, 34, 1.2, 0.4 + charge * 0.8, hero.heavy.pierce);
    }
    charging = false;
    charge = 0;
  }

  function ringEffect(x, z, radius, color) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.3, z);
    scene.add(mesh);
    effects.push({ mesh, t: 0, radius });
  }

  function dash() {
    if (locked() || P.dash > 0) return;
    P.dash = P.dcd * (1 - P.cdr);
    P.dashTime = 0.18;
  }
  // Q, E and R are different for every champion (see abilities.js)
  // Abilities hit monsters, and in versus also the other player
  const remoteFoe = { pvp: true, x: 0, z: 0, r: PLAYER_RADIUS, hp: 1, max: 1, id: -1, kind: 'player', hit: 0 };
  const abilityFoes = [];
  const pvpOk = () => versus && remote && !remote.dead && !remote.ghost && !zoneAt(remote);
  function refreshFoes() {
    abilityFoes.length = 0;
    abilityFoes.push(...enemies);
    if (pvpOk()) { remoteFoe.x = remote.x; remoteFoe.z = remote.z; abilityFoes.push(remoteFoe); }
  }
  // Damage to the other player is collected here and sent a few times per second
  function hitPlayer(amount) {
    pvpOut += amount * PVP_SCALE;
    lastPvpOut = performance.now() / 1000;
    sound.hit();
    particles.burst(remote.x, 2, remote.z, skin.c1, 4, 8, 0.7);
  }
  const abilities = createAbilities({
    scene, P, enemies: abilityFoes, world, particles, sound, skin, hero, model,
    damage: (e, amount) => (e.pvp ? hitPlayer(amount) : damageEnemy(e, amount)),
    power: () => power(),
    ring: (x, z, radius, color) => ringEffect(x, z, radius, color),
    shoot: (...args) => shoot(...args),
    movePlayer: (dx, dz) => movePlayer(dx, dz),
  });

  function nova() {
    if (locked() || P.nova > 0) return;
    refreshFoes();
    P.nova = hero.e.cd * (1 - P.cdr);
    abilities.e();
  }
  function ultimate() {
    if (locked() || P.ult < 1) return;
    refreshFoes();
    P.ult = 0;
    banner(hero.r.name.toUpperCase(), hero.css);
    abilities.r();
  }
  function skill() {
    if (locked() || P.q > 0) return;
    refreshFoes();
    P.q = hero.q.cd * (1 - P.cdr);
    abilities.q();
  }

  // ---------------- Movement ----------------
  function movePlayer(dx, dz) {
    world.move(P, dx, dz, PLAYER_RADIUS);
    // Versus: the other player's house is closed to us
    if (versus) {
      const fh = HOMES[isGuest ? 0 : 1];
      const d = dist(P, fh), lim = fh.r + PLAYER_RADIUS + 0.5;
      if (d < lim && d > 0.001) {
        P.x = fh.x + ((P.x - fh.x) / d) * lim;
        P.z = fh.z + ((P.z - fh.z) / d) * lim;
      }
    }
  }

  // Step into a rift and come out of a different, randomly chosen one
  function useRifts() {
    if (portalCool > 0 || inputLock || dead || !world.portals.length) return;
    const from = world.portals.find((p) => dist(P, p) < p.r);
    if (!from) return;
    const others = world.portals.filter((p) => p !== from);
    const to = others[Math.floor(Math.random() * others.length)];
    if (!to) return;
    let nx = to.x, nz = to.z;
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * Math.PI * 2;
      nx = to.x + Math.cos(a) * (to.r + 3);
      nz = to.z + Math.sin(a) * (to.r + 3);
      if (!world.blocked(nx, nz, PLAYER_RADIUS + 0.5)) break;
    }
    particles.burst(P.x, 2, P.z, 0xb45bff, 40, 12, 1.2);
    ringEffect(P.x, P.z, 6, 0xb45bff);
    P.x = clamp(nx, -A + 2, A - 2);
    P.z = clamp(nz, -A + 2, A - 2);
    P.vx = P.vz = 0;
    portalCool = 1.5;
    particles.burst(P.x, 2, P.z, 0xb45bff, 40, 12, 1.2);
    ringEffect(P.x, P.z, 6, 0xb45bff);
    sound.level();
    banner('RIFT', '#b45bff');
  }

  // ---------------- Enemies ----------------
  function spawnEnemy(kind, center = P) {
    let x, z, tries = 0;
    do {
      const a = Math.random() * Math.PI * 2;
      const d = 28 + Math.random() * 22;
      x = clamp(center.x + Math.cos(a) * d, -A + 3, A - 3);
      z = clamp(center.z + Math.sin(a) * d, -A + 3, A - 3);
    tries++;
    } while (tries < 30 && (safeZones.some((zn) => Math.hypot(x - zn.x, z - zn.z) < zn.r + 6) || world.blocked(x, z, 3)));

    const T = ENEMY_TYPES[kind];
    const minutes = time / 60;
    const grow = kind === 'boss' ? { hp: 1, dmg: 1, speed: 1 } : {
      hp: 1 + minutes * 0.14,
      dmg: 1 + Math.min(minutes, 20) * 0.06,
      speed: 1 + Math.min(minutes, 10) * 0.03,
    };
    const hp = T.hp * diff.hp * map.foe.hp * grow.hp * (1 + wave * 0.12);
    const group = buildEnemy(kind);
    group.position.set(x, 0, z);
    scene.add(group);
    const material = group.userData.skinMat;
    enemies.push({ ...T, id: ++enemyId, speed: T.speed * map.foe.speed * grow.speed, dmg: T.dmg * map.foe.dmg * grow.dmg, kind, hp, max: hp, x, z, group, material, hit: 0, cd: 1 + Math.random() * 2 });
  }

  function removeEnemy(e) {
    scene.remove(e.group);
    disposeScene(e.group);
    enemies.splice(enemies.indexOf(e), 1);
  }

  function damageEnemy(e, dmg, fromRemote = false) {
    if (e.hp <= 0) return;
    // Vampire upgrade: heal a share of the damage this player deals
    if (!fromRemote && !dead && P.vamp > 0) P.hp = Math.min(P.max, P.hp + Math.min(dmg, 40) * P.vamp);
    if (isGuest) {
      // The host owns the monsters: just report the hit
      e.hit = 0.1;
      sound.hit();
      particles.burst(e.x, e.r + 0.8, e.z, skin.c1, 3, 7, 0.6);
      net.send({ t: 'dmg', id: e.id, v: dmg });
      return;
    }
    e.hp -= dmg;
    e.hit = 0.1;
    sound.hit();
    particles.burst(e.x, e.r + 0.8, e.z, skin.c1, 3, 7, 0.6);
    if (e.hp > 0) return;
    kills++;
    // Coins: the killer gets them all, the partner gets a smaller share
    const coin = Math.round(e.xp * 0.9);
    net?.send({ t: 'k', x: +e.x.toFixed(1), z: +e.z.toFixed(1), k: e.kind, coin, by: fromRemote ? 1 : 0, c: e.color });
    score += Math.round(e.xp * diff.score);
    const bump = e.kind === 'boss' ? 1 : 0.04;
    if (fromRemote) {
      if (!versus) gainCoins(Math.round(coin * 0.3));
      P.ult = Math.min(1, P.ult + bump / 2);
    } else {
      gainCoins(coin);
      P.mk++;
      P.ult = Math.min(1, P.ult + bump);
    }
    if (e.kind === 'boss') feed((fromRemote ? remote?.name : myName) + ' slayed the COLOSSUS', '#ffd24a');
    if (Math.random() < 0.12) dropPickup(e.x, e.z);
    ringEffect(e.x, e.z, e.r * 2.5, e.color);
    particles.burst(e.x, e.r + 0.8, e.z, e.color, e.kind === 'boss' ? 90 : 18, 12, e.kind === 'boss' ? 2 : 1);
    sound.boom(e.kind === 'boss');
    removeEnemy(e);
  }

  function hurt(dmg) {
    if (dead || finished || ghost() || P.shield > 0 || P.dashTime > 0) return;
    P.hp -= dmg * (1 - P.armor);
    if (P.hurt <= 0) { ui.flash(time); sound.hurt(); P.hurt = 0.5; }
    if (P.hp > 0) return;
    P.hp = 0;
    if (!net) {
      dead = true;
      finishMatch('wipe');
      return;
    }
    fall();
  }

  // Co-op: a fallen player watches the others and comes back after 10 seconds
  function fall() {
    dead = true;
    P.deaths++;
    // Versus: tell the other player that they eliminated us
    if (versus && performance.now() / 1000 - lastPvp < 5) {
      net?.send({ t: 'pk' });
      feed((remote?.name || 'ENEMY') + ' killed ' + myName, '#ff4fa3');
    } else {
      feed(myName + ' was killed by monsters', '#ff9a4a');
    }
    respawn = 10;
    spectateIdx = 0;
    model.visible = false;
    banner('YOU FELL', '#ff4fa3');
    particles.burst(P.x, 2, P.z, skin.c1, 60, 12, 1.4);
    ringEffect(P.x, P.z, 8, skin.c1);
    sound.boom(true);
    checkMatchEnd();
  }

  function revive() {
    dead = false;
    P.hp = P.max;
    P.x = myHome.x;
    P.z = myHome.z;
    P.vx = P.vz = 0;
    P.shield = 2;
    model.visible = true;
    banner('BACK IN THE FIGHT', '#2dff8f');
    particles.burst(P.x, 2, P.z, 0x2dff8f, 50, 12, 1.3);
    ringEffect(P.x, P.z, 9, 0x2dff8f);
    sound.level();
  }

  function checkMatchEnd() {
    // Co-op ends when everyone is down. In versus a fallen player simply respawns.
    if (isHost && dead && (!remote || (!versus && remote.dead))) finishMatch('wipe');
  }

  // Per-player results shown at the end: the host builds them and sends them to the guest
  function buildResults() {
    const players = [{ n: cfg.name || 'PLAYER', hero: hero.id, pk: P.pk, mk: P.mk, d: P.deaths }];
    if (remote) players.push({ n: remote.name, hero: remote.heroId, pk: remote.pk, mk: remote.mk, d: remote.deaths });
    const key = (p) => (versus ? p.pk * 10000 + p.mk : p.mk);
    let mvp = 0;
    players.forEach((p, i) => { if (key(p) > key(players[mvp])) mvp = i; });
    return { players, mvp };
  }

  function finishMatch(reason = 'wipe') {
    if (finished) return;
    finished = true;
    const stats = { time, sc: score, wave, kills, df: diff.n, mode: versus ? 'versus' : 'coop', reason, ...buildResults() };
    net?.send({ t: 'over', s: stats });
    ui.over({ ...stats, lv: P.lv, you: 0 });
  }

  // A random player to spawn monsters around
  function randomTarget() {
    const list = targets();
    return list[Math.floor(Math.random() * list.length)] || P;
  }

  function startWave() {
    wave++;
    bannerAll('WAVE ' + wave, '#e0b040');
    const count = Math.min(6 + wave * 3, 40);
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      spawnEnemy(wave > 2 && roll < 0.22 ? 'gunner' : wave > 1 && roll < 0.45 ? 'runner' : 'grunt', randomTarget());
    }
    if (wave % 5 === 0) { spawnEnemy('boss', randomTarget()); bannerAll('BOSS INCOMING', '#ff4fa3'); }
  }

  // ---------------- Pickups and upgrades ----------------
  function dropPickup(x, z) {
    const type = PICKUP_TYPES[Math.floor(Math.random() * 3)];
    const mesh = new THREE.Mesh(gem, pickMats[type]);
    mesh.position.set(x, 1, z);
    scene.add(mesh);
    pickups.push({ mesh, id: ++pickId, type, x, z, life: 15 });
  }

  // ---------------- Coins and the upgrade shop ----------------
  // Every upgrade has levels. The price grows with each level bought and with time.
  const SHOP = [
    { id: 'power', n: 'POWER', d: 'Damage', base: 60, max: 12, show: (l) => Math.round((1 + 0.15 * l) * 100) + '%' },
    { id: 'rapid', n: 'RAPID', d: 'Attack speed', base: 70, max: 10, show: (l) => Math.round((1 + 0.12 * l) * 100) + '%' },
    { id: 'vitality', n: 'VITALITY', d: 'Max health', base: 50, max: 12, show: (l) => String(hero.hp + 25 * l) },
    { id: 'swift', n: 'SWIFT', d: 'Move speed', base: 55, max: 8, show: (l) => Math.round((1 + 0.06 * l) * 100) + '%' },
    { id: 'armor', n: 'ARMOR', d: 'Damage reduction', base: 80, max: 10, show: (l) => l * 5 + '%' },
    { id: 'regen', n: 'REGEN', d: 'Health per second', base: 65, max: 8, show: (l) => (1.2 * l).toFixed(1) },
    { id: 'vampire', n: 'VAMPIRE', d: 'Heal from damage dealt', base: 90, max: 8, show: (l) => l * 2 + '%' },
    { id: 'haste', n: 'HASTE', d: 'Cooldown reduction', base: 85, max: 7, show: (l) => l * 6 + '%' },
    { id: 'fortune', n: 'FORTUNE', d: 'More coins from kills', base: 75, max: 10, show: (l) => '+' + l * 10 + '%' },
    { id: 'reach', n: 'REACH', d: 'Shot range', base: 45, max: 8, show: (l) => '+' + l * 8 + '%' },
  ];
  const up = Object.fromEntries(SHOP.map((s) => [s.id, 0]));
  let bought = 0;

  const priceOf = (item) => Math.round(item.base * Math.pow(1.4, up[item.id]) * (1 + (time / 60) * 0.05));

  // Rebuild every stat from the levels bought
  function recompute() {
    P.dmg = 1 + 0.15 * up.power;
    P.rate = 1 + 0.12 * up.rapid;
    P.speed = hero.speed * (1 + 0.06 * up.swift);
    const newMax = hero.hp + 25 * up.vitality;
    P.hp += newMax - P.max;
    P.max = newMax;
    P.armor = 0.05 * up.armor;
    P.regen = 1.2 * up.regen;
    P.vamp = 0.02 * up.vampire;
    P.cdr = 0.06 * up.haste;
    P.fortune = 1 + 0.1 * up.fortune;
    P.reach = 1 + 0.08 * up.reach;
    P.lv = 1 + bought;
  }

  function gainCoins(amount) {
    P.coins += Math.round(amount * P.fortune);
  }

  function shopList() {
    return SHOP.map((s) => {
      const level = up[s.id];
      const maxed = level >= s.max;
      const cost = priceOf(s);
      return {
        id: s.id, n: s.n, d: s.d, level, max: s.max, maxed,
        now: s.show(level), next: maxed ? '' : s.show(level + 1), cost, can: !maxed && P.coins >= cost,
      };
    });
  }

  function statsList() {
    return [
      ['DAMAGE', Math.round(power() * 100) + '%' + (P.boostPower > 0 ? ' (boosted)' : '')],
      ['ATTACK SPEED', Math.round(P.rate * 100) + '%'],
      ['MOVE SPEED', Math.round((P.speed / hero.speed) * (P.boostSpeed > 0 ? 1.35 : 1) * 100) + '%' + (P.boostSpeed > 0 ? ' (boosted)' : '')],
      ['MAX HEALTH', String(P.max)],
      ['ARMOR', Math.round(P.armor * 100) + '%'],
      ['REGEN', P.regen.toFixed(1) + ' / s'],
      ['VAMPIRE', Math.round(P.vamp * 100) + '%'],
      ['COOLDOWN', '-' + Math.round(P.cdr * 100) + '%'],
      ['COIN BONUS', '+' + Math.round((P.fortune - 1) * 100) + '%'],
      ['SHOT RANGE', '+' + Math.round((P.reach - 1) * 100) + '%'],
      ['MONSTER KILLS', String(P.mk)],
      ['PLAYER KILLS', String(P.pk)],
    ];
  }

  // What the pause menu shows: stats always, the shop only inside a green shrine
  function menuInfo() {
    return { coins: P.coins, stats: statsList(), shop: shopAt(P) ? shopList() : null, code: net?.code || roomCode, finish: !isGuest };
  }

  function buy(id) {
    const item = SHOP.find((s) => s.id === id);
    if (!item || !manualPause || !shopAt(P)) return;
    const cost = priceOf(item);
    if (up[id] >= item.max || P.coins < cost) return;
    P.coins -= cost;
    up[id]++;
    bought++;
    recompute();
    sound.level();
    levelGlow = 1.2;
    ringEffect(P.x, P.z, 7, 0x2dff8f);
    particles.burst(P.x, 2, P.z, 0x2dff8f, 30, 10, 1.1);
    ui.pause?.(true, menuInfo());
  }

  // ---------------- HUD and minimap ----------------
  function sendHud() {
    const boss = enemies.find((e) => e.kind === 'boss');
    ui.hud({
      hp: P.hp, max: P.max, coins: P.coins, lv: P.lv, wave, sc: score, mk: P.mk,
      d: 1 - P.dash / (P.dcd * (1 - P.cdr)), n: 1 - P.nova / (hero.e.cd * (1 - P.cdr)), q: 1 - P.q / (hero.q.cd * (1 - P.cdr)), u: P.ult, ch: charge,
      sh: P.shield, bs: P.boostSpeed, bp: P.boostPower, boss: boss ? boss.hp / boss.max : -1,
      home: isHome(P) ? 'home' : shrineAt(P) ? 'shrine' : '', hz: hazard,
      pk: P.pk, dth: P.deaths, lim: limit, vs: versus, pkp: remote ? remote.pk : 0, rn: remote ? remote.name : '',
      aa: autoAttack, ak: !!keys.Space, tm: time, mp: mapOpen, ghost: ghost(),
      pr: remote ? remote.hp / remote.max : -1, pl: remote ? remote.lv : 1, pd: remote ? remote.dead : false,
      rs: dead && net ? Math.max(0, Math.ceil(respawn)) : 0,
      po: remote ? [{ n: remote.name, h: remote.heroId, dead: remote.dead, pk: remote.pk }] : [], ps: spectateIdx,
    });
  }

  // While down, the camera follows the player being spectated
  const others = () => (remote ? [remote] : []);
  const focus = () => {
    if (dead) {
      const target = others()[spectateIdx];
      if (target && !target.dead) return target;
    }
    return P;
  };

  function drawMinimap() {
    const c = ui.mini.current;
    if (!c) return;
    const g = c.getContext('2d');
    const f = focus();
    const range = 80;
    const k = c.width / (range * 2);
    const dot = (o, r, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc((o.x - f.x + range) * k, (o.z - f.z + range) * k, r, 0, Math.PI * 2);
      g.fill();
    };
    g.clearRect(0, 0, c.width, c.height);
    world.hazards.forEach((h) => dot(h, h.r * k, 'rgba(255,40,40,.4)'));
    world.obstacles.forEach((o) => dot(o, o.r * k, '#5a6aa0'));
    world.shrines.forEach((s) => dot(s, s.r * k, 'rgba(45,255,143,.45)'));
    world.portals.forEach((s) => dot(s, Math.max(3, s.r * k), 'rgba(180,91,255,.8)'));
    world.homes.forEach((h) => dot(h, h.r * k, '#27c8ff'));
    // Arrow pointing to the nearest shrine when none is in view
    let near = null;
    for (const s of world.shrines) if (!near || dist(f, s) < dist(f, near)) near = s;
    if (near && dist(f, near) > range) {
      const d = dist(f, near);
      dot({ x: f.x + ((near.x - f.x) / d) * 72, z: f.z + ((near.z - f.z) / d) * 72 }, 6, '#2dff8f');
    }
    enemies.forEach((e) => dot(e, e.kind === 'boss' ? 7 : 3, '#ff5a6a'));
    if (remote && !remote.dead) dot(remote, 5, '#' + remote.color.toString(16).padStart(6, '0'));
    if (!dead) dot(P, 5, '#ffffff');
  }

  // The whole arena on one big canvas (opened with M or the map button)
  function drawFullMap() {
    const c = ui.full?.current;
    if (!c) return;
    const g = c.getContext('2d');
    const k = c.width / (A * 2);
    const px = (v) => (v + A) * k;
    g.fillStyle = 'rgba(5,8,18,.94)';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = 'rgba(255,255,255,.25)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, c.width - 2, c.height - 2);
    const disc = (o, r, fill, stroke) => {
      g.beginPath();
      g.arc(px(o.x), px(o.z), Math.max(r, 1.5), 0, Math.PI * 2);
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
    };
    world.hazards.forEach((h) => disc(h, h.r * k, 'rgba(255,40,40,.4)'));
    world.obstacles.forEach((o) => disc(o, o.r * k, '#4a587f'));
    world.shrines.forEach((s) => disc(s, s.r * k + 3, 'rgba(45,255,143,.3)', '#2dff8f'));
    world.portals.forEach((s) => disc(s, s.r * k + 2, 'rgba(180,91,255,.5)', '#b45bff'));
    world.homes.forEach((h) => disc(h, h.r * k + 3, 'rgba(39,200,255,.3)', '#27c8ff'));
    enemies.forEach((e) => disc(e, e.kind === 'boss' ? 6 : 2, '#ff5a6a'));
    if (remote && !remote.dead) {
      disc(remote, 6, '#' + remote.color.toString(16).padStart(6, '0'), '#fff');
      g.fillStyle = '#fff';
      g.font = '12px Orbitron, sans-serif';
      g.fillText(remote.name || 'PARTNER', px(remote.x) + 9, px(remote.z) - 9);
    }
    if (!dead) {
      disc(P, 7, '#ffffff', '#27c8ff');
      g.fillStyle = '#fff';
      g.font = '12px Orbitron, sans-serif';
      g.fillText(cfg.name || 'YOU', px(P.x) + 10, px(P.z) - 10);
    }
  }

  // ---------------- Co-op state ----------------
  let remote = null;
  function makeRemote() {
    const body = buildHero(peerHero, peerInfo.skin);
    // The partner's name floats above their head
    const mark = makeLabel(peerInfo.name || 'PARTNER', '#' + peerSkin.c1.toString(16).padStart(6, '0'));
    mark.position.y = 4.4;
    body.add(mark);
    scene.add(body);
    const oh = versus ? HOMES[isHost ? 1 : 0] : myHome;   // where the partner starts
    const startX = oh.x + (versus ? 0 : isHost ? 3 : -3);
    remote = {
      self: false, model: body, mark, color: peerSkin.c1, name: peerInfo.name || 'PARTNER', heroId: peerHero.id,
      ghost: false, ghostShown: false,
      x: startX, z: oh.z, tx: startX, tz: oh.z, pk: 0, mk: 0, deaths: 0,
      vis: Math.PI, tvis: Math.PI, rel: 0, trel: 0,
      stride: 0, swing: 0, speedNow: 0,
      hp: peerHero.hp, max: peerHero.hp, lv: 1, dead: false,
    };
  }
  if (net && peerHero) makeRemote();
  let remoteHurt = 0, hurtTimer = 0, netTimer = 0, snapTimer = 0, finished = false;
  const proxyById = new Map();   // guest: monster copies by id
  const foeMeshes = [];          // guest: monster projectiles
  const pickMeshes = new Map();  // guest: pickups by id

  // ---------------- Update ----------------
  const isHome = (o) => dist(o, myHome) < myHome.r;   // healing sanctuary

  // Everyone the monsters can chase: this player and the partner, while alive
  function targets() {
    const list = [];
    if (!dead && !ghost()) list.push(P);
    if (remote && !remote.dead && !remote.ghost) list.push(remote);
    return list;
  }

  function damagePlayer(target, amount) {
    if (target.self) hurt(amount);
    else remoteHurt += amount;   // sent to the partner in small batches
  }

  function applyPickup(type) {
    if (type === 'hp') P.hp = Math.min(P.max, P.hp + 35);
    if (type === 'speed') P.boostSpeed = 8;
    if (type === 'power') P.boostPower = 8;
  }

  // Movement, aiming and attacking for the local player
  function updatePlayer(dt) {
    const atHome = isHome(P);
    hazard = world.hazards.some((h) => dist(P, h) < h.r) ? 'lava' : '';   // red circles hurt on every arena
    if (atHome) P.hp = Math.min(P.max, P.hp + 18 * dt);
    if (hazard === 'lava' || hazard === 'plasma') hurt(10 * diff.dmg * dt);

    // While a menu is open (co-op) the player cannot move or attack
    const frozen = inputLock;
    let mx = frozen ? 0 : (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let mz = frozen ? 0 : (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    if (sticks.move && !frozen) { mx = sticks.move.x; mz = sticks.move.y; }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    if (len > 0.1) { P.dx = mx; P.dz = mz; }
    let speed = P.speed;
    if (P.boostSpeed > 0) speed *= 1.35;
    if (hazard === 'ice') speed *= 0.55;
    const ease = 1 - Math.exp(-14 * dt);
    P.vx += (mx * speed - P.vx) * ease;
    P.vz += (mz * speed - P.vz) * ease;
    const bx = P.x, bz = P.z;
    if (P.dashTime > 0) {
      movePlayer(P.dx * 48 * dt, P.dz * 48 * dt);
      particles.burst(P.x, 1.4, P.z, skin.c2, 3, 3, 1);
    } else {
      movePlayer(P.vx * dt, P.vz * dt);
    }
    // Walk animation follows the real distance covered, so no sliding feet
    P.stride += Math.hypot(P.x - bx, P.z - bz) * 1.15;
    P.swing = Math.max(0, P.swing - dt);

    const aim = sticks.aim;
    const aiming = !frozen && aim && Math.hypot(aim.x, aim.y) > 0.2;
    const manual = !frozen && (mouseDown || clicked || attackHeld || keys.Space || keys.KeyJ || aiming);
    const attacking = !frozen && (manual || autoAttack);
    let want = null;
    if (aiming) {
      want = Math.atan2(aim.x, aim.y);
    } else if ((attacking || charging) && !matchMedia('(pointer:coarse)').matches) {
      // Desktop: every attack goes where the cursor points
      // (aimed by the player, never auto-locked to an enemy)
      ray.setFromCamera(mouse, camera);
      if (ray.ray.intersectPlane(ground, aimPoint)) want = Math.atan2(aimPoint.x - P.x, aimPoint.z - P.z);
    } else if (attacking) {
      // Touch only: with no aim stick, lock on to the closest enemy
      let best = 30;
      for (const e of enemies) {
        const d = dist(P, e);
        if (d < best) { best = d; want = Math.atan2(e.x - P.x, e.z - P.z); }
      }
    }
    if (want === null && len > 0.1) want = Math.atan2(mx, mz);
    if (want !== null) {
      const diffAngle = Math.atan2(Math.sin(want - P.face), Math.cos(want - P.face));
      P.face += attacking || charging ? diffAngle : diffAngle * Math.min(1, dt * 16);
    }
    if (attacking && P.fire <= 0) { basicAttack(); clicked = false; }
  }

  // Shots fly the same way everywhere; only real shots can hit monsters
  function updateShots(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      s.mesh.position.set(s.x, 1.5, s.z);
      let gone = s.life <= 0 || world.blocked(s.x, s.z, 0.1);
      if (!s.fake) {
        particles.burst(s.x, 1.5, s.z, skin.c2, 1, 1, s.size * 2);
        for (const e of [...enemies]) {
          if (gone) break;
          if (!s.hit.has(e) && dist(s, e) < e.r + s.size) {
            s.hit.add(e);
            damageEnemy(e, s.dmg);
            if (s.pierce-- <= 0) gone = true;
          }
        }
        // Versus: shots can hit the other player
        if (!gone && pvpOk() && !s.hit.has(remote) && dist(s, remote) < PLAYER_RADIUS + s.size) {
          s.hit.add(remote);
          hitPlayer(s.dmg);
          if (s.pierce-- <= 0) gone = true;
        }
      }
      if (gone) { scene.remove(s.mesh); shots.splice(i, 1); }
    }
  }

  // The host runs the monsters, their shots, pickups and waves
  function updateHost(dt) {
    const list = targets();
    // Everyone alive, hidden or not (used for spawning and cleanup)
    const present = [];
    if (!dead) present.push(P);
    if (remote && !remote.dead) present.push(remote);

    for (const e of enemies) {
      if (!list.length) break;
      // Chase whoever is closest
      let tgt = list[0];
      let d = dist(e, tgt);
      for (let i = 1; i < list.length; i++) {
        const other = dist(e, list[i]);
        if (other < d) { d = other; tgt = list[i]; }
      }
      d = d || 0.001;
      const zone = zoneAt(tgt);
      const tHome = !!zone;
      const dx = (tgt.x - e.x) / d, dz = (tgt.z - e.z) / d;
      const stop = e.kind === 'gunner' ? 14 : e.r + 0.7;
      if (d > stop && !(zone && d < zone.r + 4)) {
        const pace = e.slow > 0 ? 0.4 : 1;
        // If a rock is straight ahead, steer around it
        let heading = Math.atan2(dx, dz);
        for (const off of [0, 0.7, -0.7, 1.4, -1.4]) {
          const a = heading + off;
          if (!world.blocked(e.x + Math.sin(a) * 2, e.z + Math.cos(a) * 2, e.r)) { heading = a; break; }
        }
        world.move(e, Math.sin(heading) * e.speed * pace * dt, Math.cos(heading) * e.speed * pace * dt, e.r);
      }
      // Keep monsters from stacking on top of each other
      for (const o of enemies) {
        const gap = dist(e, o), min = (e.r + o.r) * 0.85;
        if (o !== e && gap < min && gap > 0.001) {
          e.x += ((e.x - o.x) / gap) * (min - gap) * 0.5;
          e.z += ((e.z - o.z) / gap) * (min - gap) * 0.5;
        }
      }
      world.collide(e, e.r);
      // Monsters cannot enter the houses or the shrines
      for (const zn of safeZones) {
        const hd = dist(e, zn), safe = zn.r + e.r;
        if (hd < safe && hd > 0.001) {
          e.x = zn.x + ((e.x - zn.x) / hd) * safe;
          e.z = zn.z + ((e.z - zn.z) / hd) * safe;
        }
      }
      e.group.position.set(e.x, 0, e.z);
      e.group.userData.animate(time + e.max);
      e.group.rotation.y = Math.atan2(dx, dz);
      e.hit = Math.max(0, e.hit - dt);
      e.slow = Math.max(0, (e.slow || 0) - dt);
      e.group.userData.body.scale.setScalar(e.hit > 0 ? 1.14 : 1);
      if (!tHome && d < e.r + 1) damagePlayer(tgt, e.dmg * diff.dmg * dt * 1.6);
      e.cd -= dt;
      if ((e.kind === 'gunner' || e.kind === 'boss') && e.cd <= 0 && d < 30 && !tHome) {
        e.cd = e.kind === 'boss' ? 1.4 : 2.4;
        const base = Math.atan2(dx, dz);
        const fan = e.kind === 'boss' ? [-0.5, -0.25, 0, 0.25, 0.5] : [0];
        for (const off of fan) {
          const mesh = new THREE.Mesh(sphere, foeShotMat);
          mesh.scale.setScalar(0.3);
          scene.add(mesh);
          enemyShots.push({ mesh, x: e.x, z: e.z, vx: Math.sin(base + off) * 16, vz: Math.cos(base + off) * 16, life: 2.5, dmg: e.dmg });
        }
      }
    }

    // Monster shots can hit either player
    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const s = enemyShots[i];
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      s.mesh.position.set(s.x, 1.3, s.z);
      let hit = false;
      for (const t of list) {
        if (dist(s, t) < 1) { damagePlayer(t, s.dmg * diff.dmg); hit = true; break; }
      }
      if (hit || s.life <= 0 || zoneAt(s)) { scene.remove(s.mesh); enemyShots.splice(i, 1); }
    }

    // Pickups: whoever touches one first gets it
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= dt;
      p.mesh.rotation.y += dt * 3;
      let taken = false;
      for (const t of list) {
        if (dist(p, t) < 1.6) {
          if (t.self) applyPickup(p.type);
          else net?.send({ t: 'pick', type: p.type });
          taken = true;
          break;
        }
      }
      if (taken || p.life <= 0) { scene.remove(p.mesh); pickups.splice(i, 1); }
    }

    // Roaming monsters: keep the area around every player busy
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = 0.35;
      const crowd = list.length > 1 ? 1.5 : 1;
      const target = Math.min(22 + wave * 3, 48) * crowd;
      for (const t of list) {
        if (zoneAt(t)) continue;
        const close = enemies.filter((e) => dist(t, e) < 60).length;
        for (let i = 0; i < Math.min(3, target - close); i++) {
          const roll = Math.random();
          spawnEnemy(wave > 2 && roll < 0.18 ? 'gunner' : roll < 0.45 ? 'runner' : 'grunt', t);
        }
      }
    }
    // Forget monsters that were left far behind everybody
    for (const e of [...enemies]) {
      if (e.kind !== 'boss' && present.length && present.every((t) => dist(t, e) > 110)) removeEnemy(e);
    }

    // Waves
    if (present.length) {
      nextWave -= dt;
      if (nextWave <= 0) { startWave(); nextWave = 30; }
    }
  }

  // ---------------- Guest: copies of the host's monsters ----------------
  function createProxy(id, kind, x, z) {
    const T = ENEMY_TYPES[kind];
    const group = buildEnemy(kind);
    group.position.set(x, 0, z);
    scene.add(group);
    const e = { ...T, id, kind, x, z, tx: x, tz: z, hp: 100, max: 100, group, material: group.userData.skinMat, hit: 0 };
    enemies.push(e);
    proxyById.set(id, e);
    return e;
  }

  function applySnapshot(m) {
    time = m.tm;
    wave = m.w;
    score = m.sc;
    kills = m.k;

    const seen = new Set();
    for (const [id, kindIndex, x, z, ratio, hit] of m.e) {
      const e = proxyById.get(id) || createProxy(id, KINDS[kindIndex], x, z);
      e.tx = x;
      e.tz = z;
      e.hp = ratio * 100;
      if (hit) e.hit = 0.1;
      seen.add(id);
    }
    for (const [id, e] of proxyById) {
      if (seen.has(id)) continue;
      proxyById.delete(id);
      removeEnemy(e);
    }

    // Monster projectiles
    while (foeMeshes.length < m.es.length) {
      const mesh = new THREE.Mesh(sphere, foeShotMat);
      mesh.scale.setScalar(0.3);
      scene.add(mesh);
      foeMeshes.push(mesh);
    }
    while (foeMeshes.length > m.es.length) scene.remove(foeMeshes.pop());
    m.es.forEach(([x, z], i) => foeMeshes[i].position.set(x, 1.3, z));

    // Pickups
    const present = new Set();
    for (const [id, typeIndex, x, z] of m.pk) {
      present.add(id);
      if (!pickMeshes.has(id)) {
        const mesh = new THREE.Mesh(gem, pickMats[PICKUP_TYPES[typeIndex]]);
        mesh.position.set(x, 1, z);
        scene.add(mesh);
        pickMeshes.set(id, mesh);
      }
    }
    for (const [id, mesh] of pickMeshes) {
      if (present.has(id)) continue;
      scene.remove(mesh);
      pickMeshes.delete(id);
    }
  }

  function updateProxies(dt) {
    const k = Math.min(1, dt * 14);
    for (const e of enemies) {
      const ox = e.x, oz = e.z;
      e.x += (e.tx - e.x) * k;
      e.z += (e.tz - e.z) * k;
      if (Math.hypot(e.x - ox, e.z - oz) > 0.003) e.group.rotation.y = Math.atan2(e.x - ox, e.z - oz);
      e.group.position.set(e.x, 0, e.z);
      e.group.userData.animate(time + e.id);
      e.hit = Math.max(0, e.hit - dt);
      e.group.userData.body.scale.setScalar(e.hit > 0 ? 1.14 : 1);
    }
    for (const mesh of pickMeshes.values()) mesh.rotation.y += dt * 3;
  }

  function updateEffects(dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const f = effects[i];
      f.t += dt * 2.5;
      f.mesh.scale.setScalar(0.1 + f.t * f.radius);
      f.mesh.material.opacity = Math.max(0, 0.8 * (1 - f.t));
      if (f.t >= 1) {
        scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        f.mesh.material.dispose();
        effects.splice(i, 1);
      }
    }
  }

  // ---------------- Network ----------------
  function snapshot() {
    return {
      t: 'snap', tm: +time.toFixed(2), w: wave, sc: score, k: kills,
      e: enemies.map((e) => [e.id, KINDS.indexOf(e.kind), +e.x.toFixed(1), +e.z.toFixed(1), +(e.hp / e.max).toFixed(2), e.hit > 0 ? 1 : 0]),
      es: enemyShots.map((s) => [+s.x.toFixed(1), +s.z.toFixed(1)]),
      pk: pickups.map((p) => [p.id, PICKUP_TYPES.indexOf(p.type), +p.x.toFixed(1), +p.z.toFixed(1)]),
    };
  }

  function syncNet(dt) {
    netTimer -= dt;
    if (netTimer <= 0) {
      netTimer = 0.05;
      net.send({
        t: 'p', x: +P.x.toFixed(2), z: +P.z.toFixed(2), v: +P.vis.toFixed(2), r: +P.rel.toFixed(2),
        a: P.swing > 0 || charging ? 1 : 0, h: Math.ceil(P.hp), H: P.max, l: P.lv, d: dead ? 1 : 0, g: ghost() ? 1 : 0, K: P.pk, M: P.mk, D: P.deaths,
      });
    }
    if (pvpOut > 0.001) { net.send({ t: 'pvp', v: +pvpOut.toFixed(2) }); pvpOut = 0; }
    if (!isHost) return;
    snapTimer -= dt;
    if (snapTimer <= 0) { snapTimer = 0.066; net.send(snapshot()); }
    hurtTimer -= dt;
    if (hurtTimer <= 0) {
      hurtTimer = 0.1;
      if (remoteHurt > 0) { net.send({ t: 'hurt', d: +remoteHurt.toFixed(2) }); remoteHurt = 0; }
    }
  }

  function onNet(m) {
    if (!m) return;
    switch (m.t) {
      case 'p': {
        if (!remote) break;
        remote.tx = m.x; remote.tz = m.z; remote.tvis = m.v; remote.trel = m.r;
        remote.swing = m.a; remote.hp = m.h; remote.max = m.H; remote.lv = m.l;
        remote.ghost = !!m.g;
        remote.pk = m.K | 0; remote.mk = m.M | 0; remote.deaths = m.D | 0;
        if (m.d && !remote.dead) {
          remote.dead = true;
          banner(remote.name + ' FELL', '#ff4fa3');
          if (!(versus && performance.now() / 1000 - lastPvpOut < 5)) feed(remote.name + ' was killed by monsters', '#ff9a4a');
          particles.burst(remote.x, 2, remote.z, remote.color, 50, 12, 1.4);
          checkMatchEnd();
        } else if (!m.d && remote.dead) {
          remote.dead = false;
          banner(remote.name + ' IS BACK', '#2dff8f');
        }
        break;
      }
      case 's': spawnShot(m.x, m.z, m.a, 0, m.sp, m.li, m.sz, 0, true); break;
      case 'dmg': {
        if (!isHost) break;
        const e = enemies.find((o) => o.id === m.id);
        if (e) damageEnemy(e, m.v, true);
        break;
      }
      case 'snap': if (isGuest) applySnapshot(m); break;
      case 'k': {
        if (!isGuest) break;
        // The killer gets all the coins, the partner a smaller share
        const mine = m.by === 1;
        if (mine) gainCoins(m.coin); else if (!versus) gainCoins(Math.round(m.coin * 0.3));
        if (mine) P.mk++;
        if (m.k === 'boss') feed((mine ? myName : remote?.name || 'PARTNER') + ' slayed the COLOSSUS', '#ffd24a');
        const bump = m.k === 'boss' ? 1 : 0.04;
        P.ult = Math.min(1, P.ult + (mine ? bump : bump / 2));
        ringEffect(m.x, m.z, (ENEMY_TYPES[m.k]?.r || 1) * 2.5, m.c);
        particles.burst(m.x, 1.5, m.z, m.c, m.k === 'boss' ? 90 : 18, 12, m.k === 'boss' ? 2 : 1);
        sound.boom(m.k === 'boss');
        break;
      }
      case 'hurt': hurt(m.d); break;
      case 'pvp':
        // Damage from the other player (versus). Houses and shrines protect.
        if (!versus || zoneAt(P)) break;
        lastPvp = performance.now() / 1000;
        hurt(m.v);
        break;
      case 'pk':
        P.pk++;
        gainCoins(400);   // killing a player pays much more than a monster
        feed(myName + ' killed ' + (remote?.name || 'ENEMY'), '#ffd24a');
        P.ult = Math.min(1, P.ult + 0.3);
        banner('YOU ELIMINATED ' + (remote?.name || 'THEM'), '#ffd24a');
        sound.level();
        break;
      case 'pick': applyPickup(m.type); break;
      case 'b': banner(m.x, m.c); break;
      case 'over': {
        if (finished) break;
        finished = true;
        ui.over({ ...m.s, lv: P.lv, you: 1 });
        break;
      }
      default: break;
    }
  }

  function onPartnerLeft() {
    if (finished) return;
    banner(isHost ? 'PARTNER LEFT' : 'HOST LEFT', '#ff4fa3');
    if (remote) {
      scene.remove(remote.model);
      disposeScene(remote.model);
      remote = null;
    }
    if (isGuest) {
      finished = true;
      ui.over({ time, sc: score, wave, lv: P.lv, kills, df: diff.n });
    } else {
      checkMatchEnd();
    }
  }

  function update(dt) {
    time += dt;
    for (const k of ['dash', 'dashTime', 'nova', 'q', 'shield', 'boostSpeed', 'boostPower', 'fire', 'hurt']) {
      P[k] = Math.max(0, P[k] - dt);
    }
    portalCool = Math.max(0, portalCool - dt);
    abilities.update(dt);
    if (charging) charge = Math.min(1, charge + dt * 1.1);

    if (!dead) { updatePlayer(dt); useRifts(); }
    updateShots(dt);
    if (isGuest) updateProxies(dt); else updateHost(dt);
    updateEffects(dt);
    if (net) syncNet(dt);

    if (limit > 0 && !isGuest && time >= limit) finishMatch('time');
    if (!dead && P.regen > 0) P.hp = Math.min(P.max, P.hp + P.regen * dt);
    if (dead && net && !finished) {
      respawn -= dt;
      if (respawn <= 0) revive();
    }
  }

  // The partner's body follows the last position that arrived, smoothed
  function renderRemote(dt, t) {
    if (!remote) return;
    const k = Math.min(1, dt * 12);
    const ox = remote.x, oz = remote.z;
    remote.x += (remote.tx - remote.x) * k;
    remote.z += (remote.tz - remote.z) * k;
    const step = Math.hypot(remote.x - ox, remote.z - oz);
    remote.stride += step * 1.15;
    remote.speedNow += ((dt > 0 ? step / dt : 0) - remote.speedNow) * Math.min(1, dt * 10);
    remote.vis += wrapAngle(remote.tvis - remote.vis) * Math.min(1, dt * 14);
    remote.rel += wrapAngle(remote.trel - remote.rel) * Math.min(1, dt * 10);
    remote.model.visible = !remote.dead;
    remote.model.position.set(remote.x, 0, remote.z);
    remote.model.rotation.y = remote.vis;
    remote.mark.position.y = 4.4 + Math.sin(t * 3) * 0.12;
    if (remote.ghost !== remote.ghostShown) {
      remote.ghostShown = remote.ghost;
      setGhost(remote.model, remote.ghost);
    }
    animateHero(remote.model, t, Math.min(1, remote.speedNow / peerHero.speed), remote.swing ? 0.6 : 0, remote.stride, remote.rel);
  }

  // Pillar of light shown while levelling up
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.8, 1.8, 18, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x2dff8f, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  scene.add(pillar);

  // ---------------- Evolution ----------------
  // Stages unlock at levels 4, 8 and 12: more shards, a crown, then giant halos
  const evo = new THREE.Group();
  model.add(evo);
  const evoMats = [mat(skin.c1, 0.8), mat(skin.c2, 0.8)];
  let evoStage = -1, evoOrbit = null, evoHalo = null;

  function applyEvolution() {
    const stage = P.lv >= 12 ? 3 : P.lv >= 8 ? 2 : P.lv >= 4 ? 1 : 0;
    if (stage === evoStage) return;
    const evolved = evoStage >= 0;
    evoStage = stage;
    [...evo.children].forEach((c) => { evo.remove(c); disposeScene(c); });
    evoOrbit = new THREE.Group();
    evoHalo = new THREE.Group();
    evo.add(evoOrbit, evoHalo);
    if (stage >= 1) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), evoMats[i % 2]);
        shard.position.set(Math.cos(a) * 1.9, 1.5, Math.sin(a) * 1.9);
        shard.scale.y = 1.8;
        evoOrbit.add(shard);
      }
    }
    if (stage >= 2) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 5), evoMats[0]);
        spike.position.set(Math.cos(a) * 0.36, 3.05, Math.sin(a) * 0.36);
        evo.add(spike);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.04, 8, 48), evoMats[1]);
      ring.position.y = 1;
      ring.rotation.x = Math.PI / 2;
      evoHalo.add(ring);
    }
    if (stage >= 3) {
      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 8, 48, Math.PI), evoMats[s > 0 ? 0 : 1]);
        wing.position.set(0, 2.2, -0.7);
        wing.rotation.set(0, 0, s > 0 ? -0.4 : Math.PI + 0.4);
        wing.rotation.z += s * 0.2;
        evo.add(wing);
      }
    }
    if (evolved) {
      banner('EVOLVED', skin.c1 === 0 ? '#fff' : '#' + skin.c1.toString(16).padStart(6, '0'));
      [5, 9, 13].forEach((r) => ringEffect(P.x, P.z, r, skin.c2));
      particles.burst(P.x, 2.5, P.z, skin.c1, 70, 15, 1.5);
      sound.level();
    }
  }

  function evoUpdate(t) {
    applyEvolution();
    const size = 1 + Math.min(P.lv, 16) * 0.02;
    model.userData.body.scale.setScalar(size);
    evo.scale.setScalar(size);
    if (evoOrbit) evoOrbit.rotation.y = t * 1.8;
    if (evoHalo) evoHalo.rotation.y = -t * 1.2;
  }

  // ---------------- Loop ----------------
  const clock = new THREE.Clock();
  let raf = 0;
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function loop() {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!paused && (!dead || net)) update(dt);

    const moving = paused ? 0 : Math.min(1, Math.hypot(P.vx, P.vz) / P.speed);
    model.position.set(P.x, 0, P.z);
    // The body turns smoothly toward the aim; the feet step while it turns
    const turnStep = wrapAngle(P.face - P.vis) * Math.min(1, dt * 18);
    P.vis += turnStep;
    if (!paused) P.stride += Math.abs(turnStep) * 2.2 * (1 - moving);
    const turning = dt > 0 ? Math.min(1, Math.abs(turnStep) / dt / 5) : 0;
    // Walking direction relative to the body (keeps the old value when standing still)
    if (P.vx * P.vx + P.vz * P.vz > 1) {
      const target = wrapAngle(Math.atan2(P.vx, P.vz) - P.vis);
      P.rel += wrapAngle(target - P.rel) * Math.min(1, dt * 14);
    }
    model.rotation.y = P.vis;
    model.visible = !dead;
    if (ghost() !== ghostShown) {
      ghostShown = ghost();
      setGhost(model, ghostShown);
    }
    evoUpdate(performance.now() / 1000);
    animateHero(model, performance.now() / 1000, Math.max(moving, turning * 0.7), P.swing > 0 || charging ? 0.6 : 0, P.stride, P.rel);
    renderRemote(dt, performance.now() / 1000);
    world.animate(performance.now() / 1000);
    const f = focus();
    particles.update(dt);
    weather.update(dt, performance.now() / 1000, f.x, f.z);
    lamp.position.set(f.x, 10, f.z + 3);
    levelGlow = Math.max(0, levelGlow - (paused ? 0 : dt));
    pillar.position.set(P.x, 9, P.z);
    pillar.material.opacity = Math.min(0.45, levelGlow * 0.6);
    pillar.scale.x = pillar.scale.z = 1 + (1.2 - levelGlow) * 0.7;
    pillar.visible = levelGlow > 0;
    trail.update(paused ? 0 : dt, P.x, P.z);
    const zoom = 1 - Math.sin((Math.min(levelGlow, 1.2) / 1.2) * Math.PI) * 0.12;
    camera.position.set(f.x, 27 * zoom, f.z + 20 * zoom);
    camera.lookAt(f.x, 0, f.z);
    if (!away) composer.render();

    hudTimer -= dt;
    if (hudTimer <= 0 && !away && (!dead || net)) { hudTimer = 0.08; sendHud(); drawMinimap(); if (mapOpen) drawFullMap(); }
  }
  let unlisten = net ? net.listen(onNet) : null;
  let unclose = net ? net.onClose(onPartnerLeft) : null;
  banner(net ? (versus ? 'VERSUS: MOST KILLS WINS' : 'FIGHT TOGETHER') : 'LEAVE HOME TO FIGHT', hero.css);

  // A friend joins a game that is already running (or comes back after leaving)
  function attach(link, info) {
    if (finished || remote || (net && net !== link)) return false;
    const first = !net;
    net = link;
    isHost = link.role === 'host';
    isGuest = !isHost;
    peerInfo = info;
    peerHero = HEROES[info.hero];
    peerSkin = peerHero.skins[info.skin] || peerHero.skins[0];
    peerShotMat.color.setHex(peerSkin.c1);
    makeRemote();
    if (first) {
      unlisten = net.listen(onNet);
      unclose = net.onClose(onPartnerLeft);
    }
    if (paused && manualPause) { paused = false; inputLock = true; }
    banner(remote.name + ' JOINED', '#2dff8f');
    sound.level();
    return true;
  }

  // The lobby can be opened on top of a running game: the world keeps going, the player hides
  function setAway(value) {
    if (value === away) return;
    if (value) {
      if (manualPause) togglePause();
      if (mapOpen) toggleMap();
    }
    away = value;
    inputLock = value;
    onBlur();
    if (!net) paused = value;
    sound.setMuted(value || userMuted);
  }
  recompute();
  loop();

  // ---------------- Cleanup ----------------
  function dispose() {
    cancelAnimationFrame(raf);
    unlisten?.();
    unclose?.();
    window.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('contextmenu', noMenu);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', resize);
    showStick(ui.jm, null);
    showStick(ui.ja, null);
    particles.dispose();
    trail.dispose();
    sound.dispose();
    bloom.dispose();
    composer.dispose();
    disposeScene(scene);
    [sphere, gem, shotMat, peerShotMat, foeShotMat, ...Object.values(pickMats)].forEach((o) => o.dispose());
    renderer.dispose();
    canvas.remove();
  }

  return {
    dispose,
    api: {
      dash, nova, q: skill, ult: ultimate,
      attack: (on) => { attackHeld = !!on; },
      auto: () => { autoAttack = !autoAttack; },
      pause: togglePause,
      buy,
      map: toggleMap,
      spectate: (i) => { spectateIdx = i; },
      attach,
      away: setAway,
      finish: () => { if (!isGuest) finishMatch('finish'); },
      setRoom: (code) => { roomCode = code || ''; },
      charge: (on) => { if (on) charging = true; else releaseHeavy(); },
    },
  };
}
__END__
cat > src/game/Preview.js <<'__END__'
// =====================================================================
//  Preview.js - rotating, animated hero shown in the main menu
// =====================================================================
import * as THREE from 'three';
import { HEROES } from './config.js';
import { buildHero, animateHero, disposeScene } from './models.js';

export class Preview {
  constructor(el, idx, skin = 0) {
    this.el = el;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 2.8, 9.5);
    this.camera.lookAt(0, 1.7, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x202040, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(3, 5, 6);
    this.scene.add(key);

    this.angle = 0;
    this.dragX = null;
    this.down = (e) => { this.dragX = e.clientX; };
    this.move = (e) => {
      if (this.dragX === null) return;
      this.angle += (e.clientX - this.dragX) * 0.012;
      this.dragX = e.clientX;
    };
    this.up = () => { this.dragX = null; };
    el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);

    this.set(idx, skin);
    this.clock = new THREE.Clock();
    this.time = 0;
    this.loop = this.loop.bind(this);
    this.loop();
  }

  set(idx, skin = 0) {
    if (this.model) {
      this.scene.remove(this.model);
      disposeScene(this.model);
    }
    this.model = buildHero(HEROES[idx], skin);
    this.scene.add(this.model);
    this.intro = 0;
  }

  loop() {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    this.intro = Math.min(1, this.intro + dt * 2);

    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.dragX === null) this.angle += dt * 0.5;
    const ease = 1 - Math.pow(1 - this.intro, 3);
    this.model.rotation.y = this.angle + (1 - ease) * Math.PI * 2;
    this.model.scale.setScalar(0.4 + ease * 0.6);
    // Show off an attack pose every few seconds
    const attack = this.time % 4 > 3 ? Math.sin((this.time % 1) * Math.PI) : 0;
    animateHero(this.model, this.time, 0.15, attack);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.el.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    disposeScene(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
__END__
cat > src/game/abilities.js <<'__END__'
// =====================================================================
//  abilities.js - a unique Q, E and R for every champion
// =====================================================================
import * as THREE from 'three';

export function createAbilities(ctx) {
  const { scene, P, enemies, world, particles, sound, skin, hero, model } = ctx;
  const tasks = [];   // running effects: { t, life, tick(dt, t), end() }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const nearest = (from, range, skip) => {
    let found = null, best = range;
    for (const e of enemies) {
      const d = dist(from, e);
      if (d < best && !skip?.has(e)) { best = d; found = e; }
    }
    return found;
  };

  // Run something over time; it stops with the game when paused
  const run = (life, tick, end) => tasks.push({ t: 0, life, tick, end });
  const later = (delay, fn) => run(delay, null, fn);

  const glow = (color, opacity = 0.9) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

  const spawn = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };
  const kill = (mesh) => {
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  };

  // Damage everything inside a circle, optionally pushing or slowing it
  function area(center, radius, damage, { push = 0, slow = 0 } = {}) {
    for (const e of [...enemies]) {
      const d = dist(center, e);
      if (d > radius + e.r) continue;
      if (slow) e.slow = slow;
      if (push && d > 0.01) world.move(e, ((e.x - center.x) / d) * push, ((e.z - center.z) / d) * push, e.r);
      ctx.damage(e, damage * ctx.power());
    }
  }

  // Jagged lightning line between two points
  function bolt(a, b, color) {
    const points = [];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8;
      const jitter = i === 0 || i === 8 ? 0 : 1.2;
      points.push(new THREE.Vector3(
        a.x + (b.x - a.x) * k + (Math.random() - 0.5) * jitter,
        a.y + (b.y - a.y) * k + (Math.random() - 0.5) * jitter,
        a.z + (b.z - a.z) * k + (Math.random() - 0.5) * jitter,
      ));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const mesh = spawn(new THREE.TubeGeometry(curve, 24, 0.14, 5), glow(color), 0, 0, 0);
    run(0.22, (dt, t) => { mesh.material.opacity = 1 - t / 0.22; }, () => kill(mesh));
  }

  // A ground zone that lasts a while
  function zone(x, z, radius, color, life, onTick, onEnd) {
    const disc = spawn(new THREE.CircleGeometry(radius, 48), glow(color, 0.18), x, 0.15, z);
    const rim = spawn(new THREE.TorusGeometry(radius, 0.18, 8, 64), glow(color), x, 0.25, z);
    disc.rotation.x = rim.rotation.x = Math.PI / 2;
    let timer = 0;
    run(life, (dt, t) => {
      rim.rotation.z += dt * 3;
      disc.material.opacity = 0.14 + Math.sin(t * 9) * 0.06;
      timer -= dt;
      if (timer <= 0) { timer = 0.3; onTick({ x, z }); }
    }, () => { kill(disc); kill(rim); onEnd?.({ x, z }); });
  }

  // Something falls from the sky and explodes
  function strike(x, z, color, damage, radius, shape) {
    const geometry = shape === 'arrow' ? new THREE.ConeGeometry(0.25, 3, 6) : new THREE.CylinderGeometry(0.25, 0.6, 18, 8);
    const mesh = spawn(geometry, glow(color), x, shape === 'arrow' ? 18 : 9, z);
    if (shape === 'arrow') mesh.rotation.x = Math.PI;
    const life = shape === 'arrow' ? 0.35 : 0.2;
    run(life, (dt, t) => {
      if (shape === 'arrow') mesh.position.y = 18 * (1 - t / life);
      else mesh.material.opacity = 1 - t / life;
    }, () => {
      kill(mesh);
      ctx.ring(x, z, radius, color);
      particles.burst(x, 0.8, z, color, 10, 9, 1);
      area({ x, z }, radius, damage);
    });
  }

  const forward = () => ({ x: Math.sin(P.face), z: Math.cos(P.face) });

  // ---------------------------------------------------------------- ASTRAEL
  const astrael = {
    q() {
      const f = forward();
      particles.burst(P.x, 1.6, P.z, skin.c2, 30, 10, 1.2);
      ctx.movePlayer(f.x * 11, f.z * 11);
      area(P, 6, 45);
      ctx.ring(P.x, P.z, 6, skin.c1);
      sound.play(900, 0.2, 'sine', 0.05);
    },
    e() {
      const hit = new Set();
      let from = { x: P.x, z: P.z };
      const jump = (left) => {
        const target = nearest(from, 18, hit);
        if (!target || left <= 0) return;
        hit.add(target);
        const to = { x: target.x, z: target.z };
        bolt({ ...from, y: 1.8 }, { ...to, y: 1.8 }, skin.c1);
        ctx.damage(target, 55 * ctx.power());
        sound.play(1200 - left * 60, 0.08, 'sawtooth', 0.02);
        from = to;
        later(0.07, () => jump(left - 1));
      };
      jump(10);
    },
    r() {
      let timer = 0;
      run(3.5, (dt) => {
        timer -= dt;
        if (timer > 0) return;
        timer = 0.09;
        const pool = enemies.filter((e) => dist(P, e) < 30);
        const e = pool[Math.floor(Math.random() * pool.length)];
        const x = e ? e.x : P.x + (Math.random() - 0.5) * 30;
        const z = e ? e.z : P.z + (Math.random() - 0.5) * 30;
        strike(x, z, skin.c1, 70, 3.5);
        sound.play(150 + Math.random() * 100, 0.18, 'sawtooth', 0.03);
      });
    },
  };

  // ---------------------------------------------------------------- VULKARR
  const vulkarr = {
    q() {
      const f = forward();
      const hit = new Set();
      P.shield = Math.max(P.shield, 1.2);
      sound.play(120, 0.4, 'sawtooth', 0.06);
      run(0.4, (dt) => {
        ctx.movePlayer(f.x * 42 * dt, f.z * 42 * dt);
        particles.burst(P.x, 1, P.z, skin.c1, 6, 5, 1.4);
        for (const e of [...enemies]) {
          if (!hit.has(e) && dist(P, e) < e.r + 2.5) {
            hit.add(e);
            world.move(e, f.x * 7, f.z * 7, e.r);
            ctx.damage(e, 70 * ctx.power());
          }
        }
      });
    },
    e() {
      [5, 9, 13].forEach((radius, i) => later(i * 0.22, () => {
        ctx.ring(P.x, P.z, radius, i % 2 ? skin.c2 : skin.c1);
        area(P, radius, 38, { push: 2.5, slow: 1.5 });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          particles.burst(P.x + Math.cos(a) * radius, 0.5, P.z + Math.sin(a) * radius, skin.c2, 3, 6, 1.1);
        }
        sound.play(90 - i * 12, 0.3, 'square', 0.06);
      }));
    },
    r() {
      P.shield = Math.max(P.shield, 7);
      model.scale.setScalar(1.6);
      const aura = spawn(new THREE.TorusGeometry(6, 0.35, 8, 64), glow(skin.c1), P.x, 1, P.z);
      aura.rotation.x = Math.PI / 2;
      let timer = 0;
      sound.play(70, 0.9, 'sawtooth', 0.08);
      run(7, (dt, t) => {
        aura.position.set(P.x, 0.8 + Math.sin(t * 8) * 0.3, P.z);
        aura.rotation.z += dt * 5;
        particles.burst(P.x, 1, P.z, skin.c2, 2, 12, 1.3);
        timer -= dt;
        if (timer <= 0) { timer = 0.25; area(P, 7, 24); }
      }, () => { model.scale.setScalar(1); kill(aura); });
    },
  };

  // ---------------------------------------------------------------- NYXARA
  const nyxara = {
    q() {
      const f = forward();
      particles.burst(P.x, 1.6, P.z, skin.c1, 25, 8, 1.2);
      ctx.movePlayer(-f.x * 9, -f.z * 9);
      for (let i = -4; i <= 4; i++) ctx.shoot(P.face + i * 0.13, 32, 55, 0.8, 0.3, 3);
      sound.play(520, 0.2, 'triangle', 0.05);
    },
    e() {
      const f = forward();
      const x = P.x + f.x * 12, z = P.z + f.z * 12;
      const orb = spawn(new THREE.IcosahedronGeometry(1.4, 1), glow(skin.c2), x, 2, z);
      zone(x, z, 9, skin.c1, 2.6, (c) => {
        for (const e of [...enemies]) {
          const d = dist(c, e);
          if (d < 14 && d > 1) world.move(e, ((c.x - e.x) / d) * 2.4, ((c.z - e.z) / d) * 2.4, e.r);
        }
        area(c, 9, 7, { slow: 0.5 });
        orb.scale.multiplyScalar(1.08);
        particles.burst(x, 2, z, skin.c1, 8, 6, 0.9);
      }, (c) => {
        kill(orb);
        area(c, 11, 110);
        ctx.ring(x, z, 11, skin.c2);
        particles.burst(x, 2, z, skin.c2, 60, 18, 1.8);
        sound.play(60, 0.5, 'sine', 0.1);
      });
    },
    r() {
      const f = forward();
      const x = P.x + f.x * 15, z = P.z + f.z * 15;
      let timer = 0;
      zone(x, z, 13, skin.c1, 3.5, () => {});
      run(3.5, (dt) => {
        timer -= dt;
        if (timer > 0) return;
        timer = 0.05;
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 13;
        strike(x + Math.cos(a) * d, z + Math.sin(a) * d, Math.random() < 0.5 ? skin.c1 : skin.c2, 45, 3, 'arrow');
        sound.play(700 + Math.random() * 300, 0.06, 'triangle', 0.015);
      });
    },
  };

  // ---------------------------------------------------------------- VERDYN
  const verdyn = {
    q() {
      P.hp = Math.min(P.max, P.hp + P.max * 0.45);
      area(P, 10, 20, { push: 8 });
      ctx.ring(P.x, P.z, 10, skin.c1);
      run(1, () => particles.burst(P.x + (Math.random() - 0.5) * 3, 0.5, P.z + (Math.random() - 0.5) * 3, skin.c1, 3, 4, 1));
      sound.play(440, 0.5, 'sine', 0.06);
    },
    e() {
      const x = P.x, z = P.z;
      const thorns = [];
      for (let i = 0; i < 34; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 10;
        const t = spawn(new THREE.ConeGeometry(0.28, 2.4, 5), glow(i % 3 ? skin.c1 : skin.c2), x + Math.cos(a) * d, -1.3, z + Math.sin(a) * d);
        thorns.push(t);
      }
      run(6, (dt, t) => thorns.forEach((m, i) => {
        m.position.y = Math.min(1.1, -1.3 + t * 8) + Math.sin(t * 5 + i) * 0.15;
      }), () => thorns.forEach(kill));
      zone(x, z, 10, skin.c1, 6, (c) => area(c, 10, 11, { slow: 0.6 }));
      sound.play(200, 0.6, 'triangle', 0.05);
    },
    r() {
      const head = spawn(new THREE.ConeGeometry(1.1, 3, 6), glow(skin.c1), P.x, 3, P.z);
      const body = Array.from({ length: 14 }, (_, i) =>
        spawn(new THREE.IcosahedronGeometry(1 - i * 0.055, 0), glow(i % 2 ? skin.c1 : skin.c2), P.x, 3, P.z));
      const trail = [];
      const pos = { x: P.x, z: P.z };
      let heading = P.face, bite = 0;
      sound.play(100, 1.2, 'sawtooth', 0.07);
      run(9, (dt, t) => {
        const target = nearest(pos, 40) || P;
        const want = Math.atan2(target.x - pos.x, target.z - pos.z);
        heading += Math.atan2(Math.sin(want - heading), Math.cos(want - heading)) * Math.min(1, dt * 5);
        pos.x += Math.sin(heading) * 24 * dt;
        pos.z += Math.cos(heading) * 24 * dt;
        const y = 3 + Math.sin(t * 7) * 0.8;
        head.position.set(pos.x, y, pos.z);
        head.rotation.set(Math.PI / 2, 0, -heading);
        trail.unshift({ x: pos.x, y, z: pos.z });
        trail.length = Math.min(trail.length, 60);
        body.forEach((m, i) => {
          const p = trail[Math.min(trail.length - 1, (i + 1) * 3)];
          m.position.set(p.x, p.y, p.z);
        });
        bite -= dt;
        if (bite <= 0) { bite = 0.18; area(pos, 4.5, 32); }
      }, () => { kill(head); body.forEach(kill); });
    },
  };

  const kit = { astrael, vulkarr, nyxara, verdyn }[hero.id];

  function update(dt) {
    for (let i = tasks.length - 1; i >= 0; i--) {
      const task = tasks[i];
      task.t += dt;
      task.tick?.(dt, task.t);
      if (task.t >= task.life) {
        tasks.splice(tasks.indexOf(task), 1);
        task.end?.();
      }
    }
  }

  return { q: kit.q, e: kit.e, r: kit.r, update };
}
__END__
cat > src/game/config.js <<'__END__'
// =====================================================================
//  config.js - champions, skins, arenas, difficulties, tuning
// =====================================================================

// Each skin is [primary, secondary]. "prism" skins cycle through colors.
const skins = (a, b, c) => [
  { n: a[0], c1: a[1], c2: a[2] },
  { n: b[0], c1: b[1], c2: b[2] },
  { n: c[0], c1: c[1], c2: c[2], prism: true },
];

export const HEROES = [
  {
    id: 'astrael', n: 'ASTRAEL', title: 'THE STORM SOVEREIGN', style: 'mage',
    desc: 'A celestial duelist who rains rapid lightning and blinks through danger.',
    css: '#27c8ff',
    skins: skins(['Skyforged', 0x27c8ff, 0x8a5bff], ['Rose Tempest', 0xff2ea6, 0x27c8ff], ['Prismatic God', 0x27c8ff, 0xff2ea6]),
    stat: { power: 60, speed: 90, health: 55, range: 80 },
    hp: 110, speed: 13,
    atk: { name: 'Arc Bolt', dmg: 13, rate: 0.14, speed: 46, count: 1, spread: 0, pierce: 0, life: 0.8, size: 0.26 },
    heavy: { name: 'Heaven Lance', dmg: 90, pierce: 8 },
    q: { name: 'Rift Step', desc: 'Blink forward and shock everything nearby', cd: 5 },
    e: { name: 'Chain Storm', desc: 'Lightning that jumps across 10 enemies', cd: 8 },
    r: { name: "Heaven's Wrath", desc: 'Call a thunderstorm around you' },
  },
  {
    id: 'vulkarr', n: 'VULKARR', title: 'THE CRIMSON COLOSSUS', style: 'knight',
    desc: 'An armored warlord with a wide burning volley and an unbreakable guard.',
    css: '#ff2ea6',
    skins: skins(['Rose Infernal', 0xff2ea6, 0xffb02e], ['Emerald Tyrant', 0x2dff8f, 0xffd24a], ['Chroma Warlord', 0xff2ea6, 0x2dff8f]),
    stat: { power: 90, speed: 50, health: 95, range: 50 },
    hp: 170, speed: 10.5,
    atk: { name: 'Ruin Fan', dmg: 11, rate: 0.26, speed: 34, count: 4, spread: 0.13, pierce: 0, life: 0.6, size: 0.3 },
    heavy: { name: 'World Breaker', dmg: 130, pierce: 5 },
    q: { name: 'Titan Charge', desc: 'Rush forward, throwing enemies aside', cd: 6 },
    e: { name: 'Magma Slam', desc: 'Three shockwaves that push and slow', cd: 9 },
    r: { name: 'Inferno Avatar', desc: 'Grow huge, immune, burning all around' },
  },
  {
    id: 'nyxara', n: 'NYXARA', title: 'THE VOID HUNTRESS', style: 'hunter',
    desc: 'A winged marksman whose arrows pierce entire lines of enemies.',
    css: '#b45bff',
    skins: skins(['Nightbloom', 0xb45bff, 0xff2ea6], ['Frost Seraph', 0x6fe8ff, 0xffffff], ['Astral Prism', 0xb45bff, 0x27c8ff]),
    stat: { power: 80, speed: 70, health: 60, range: 95 },
    hp: 115, speed: 12,
    atk: { name: 'Void Arrow', dmg: 24, rate: 0.28, speed: 60, count: 1, spread: 0, pierce: 3, life: 0.95, size: 0.26 },
    heavy: { name: 'Singularity', dmg: 150, pierce: 30 },
    q: { name: 'Shadow Leap', desc: 'Leap back while firing a fan of arrows', cd: 5 },
    e: { name: 'Void Well', desc: 'Pull enemies together, then explode', cd: 10 },
    r: { name: 'Arrow Eclipse', desc: 'Rain arrows on a wide area ahead' },
  },
  {
    id: 'verdyn', n: 'VERDYN', title: 'THE JADE ORACLE', style: 'oracle',
    desc: 'A life weaver who fires twin spirit orbs and restores their own health.',
    css: '#2dff8f',
    skins: skins(['Jade Dynasty', 0x2dff8f, 0x27c8ff], ['Blossom Spirit', 0xff6ec7, 0x2dff8f], ['Aurora Eternal', 0x2dff8f, 0xb45bff]),
    stat: { power: 65, speed: 70, health: 75, range: 70 },
    hp: 135, speed: 11.5,
    atk: { name: 'Spirit Twins', dmg: 12, rate: 0.22, speed: 40, count: 2, spread: 0.09, pierce: 1, life: 0.85, size: 0.3 },
    heavy: { name: 'Jade Dragon', dmg: 110, pierce: 15 },
    q: { name: 'Renewal', desc: 'Heal 45% health and push enemies away', cd: 11 },
    e: { name: 'Thorn Garden', desc: 'Grow thorns that damage and slow', cd: 10 },
    r: { name: 'Jade Dragon', desc: 'Summon a dragon that hunts enemies' },
  },
];

export const MAPS = [
  { id: 'rift', n: 'ECLIPSE RIFT', d: 'Neon storm. Faster monsters.', css: ['#12204a', '#2b0f4d'],
    sky: 0x7080ff, fogNear: 42, fogFar: 95, prop: 'crystal', foe: { hp: 1, speed: 1.08, dmg: 1 },
    weather: { rise: 0.9, sway: 0.6, size: 0.2, colors: [0x27c8ff, 0xff2ea6] },
    music: { beat: 0.14, hat: 4, third: 1.2, notes: [55, 43.65, 65.41, 49] },
    floor: 0x0a0d18, line: '#1d4f8f', rune: '#6a2f8f', stone: 0x1a2036, glow: [0x27c8ff, 0xff2ea6, 0xb45bff], fog: 0x03040a, hazard: 'plasma' },
  { id: 'ember', n: 'EMBER THRONE', d: 'Burning ruins. Monsters hit harder.', css: ['#4a1224', '#1c0a10'],
    sky: 0xff7050, fogNear: 36, fogFar: 82, prop: 'spike', foe: { hp: 1, speed: 1, dmg: 1.3 },
    weather: { rise: 3, sway: 1.4, size: 0.26, colors: [0xff7a2e, 0xffd24a, 0xff2ea6] },
    music: { beat: 0.125, hat: 4, third: 1.19, notes: [41.2, 43.65, 41.2, 36.71] },
    floor: 0x120a0c, line: '#7a2440', rune: '#8a4a18', stone: 0x2a181c, glow: [0xff2ea6, 0xff7a2e, 0xffd24a], fog: 0x070203, hazard: 'lava' },
  { id: 'jade', n: 'JADE WILDS', d: 'Spirit forest with ice. Tougher monsters.', css: ['#0c4a36', '#0a2030'],
    sky: 0x60ffb0, fogNear: 40, fogFar: 90, prop: 'tree', foe: { hp: 1.35, speed: 0.9, dmg: 1 },
    weather: { rise: -1.1, sway: 2, size: 0.3, colors: [0x2dff8f, 0xffffff, 0x27c8ff] },
    music: { beat: 0.19, hat: 8, third: 1.26, notes: [65.41, 49, 55, 43.65] },
    floor: 0x07120f, line: '#1a7a52', rune: '#1d5f7a', stone: 0x142a26, glow: [0x2dff8f, 0x27c8ff, 0xb4ff4a], fog: 0x020706, hazard: 'ice' },
];

export const DIFFS = [
  { n: 'EASY', hp: 0.8, dmg: 0.6, score: 1 },
  { n: 'NORMAL', hp: 1, dmg: 1, score: 1.5 },
  { n: 'HARD', hp: 1.5, dmg: 1.6, score: 2.5 },
];

export const ARENA = 285;                      // half size: 10x the area of the old 90
// Two sanctuaries, one near each end of the arena (versus mode uses both)
export const makeHomes = (arena) => [
  { x: 0, z: arena - 23, r: 11, dir: 1 },
  { x: 0, z: -(arena - 23), r: 11, dir: -1 },
];
export const HOMES = makeHomes(ARENA);

// Versus rooms use a smaller arena: a quarter of the area for two players, growing with the head count
export const arenaFor = (mode, players) =>
  mode === 'versus' ? Math.round(ARENA * Math.min(1, 0.5 * Math.sqrt(Math.max(2, players) / 2))) : ARENA;
export const HOME = HOMES[0];

// Player versus player: shots and abilities deal only this share of their damage to other players
export const PVP_SCALE = 0.25;
export const PLAYER_RADIUS = 1.05;
__END__
cat > src/game/fx.js <<'__END__'
// =====================================================================
//  fx.js - glowing particles and synthesized sound effects
// =====================================================================
import * as THREE from 'three';

export function createParticles(scene, count = 500) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.3, 'rgba(255,255,255,.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(c);

  const materials = new Map();
  const material = (color) => {
    if (!materials.has(color)) {
      materials.set(color, new THREE.SpriteMaterial({ map: texture, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    }
    return materials.get(color);
  };

  const free = [];
  const live = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(material(0xffffff));
    s.visible = false;
    scene.add(s);
    free.push(s);
  }

  function burst(x, y, z, color, amount = 10, speed = 8, size = 0.8) {
    for (let i = 0; i < amount && free.length; i++) {
      const s = free.pop();
      const a = Math.random() * Math.PI * 2;
      const v = (0.3 + Math.random() * 0.7) * speed;
      s.material = material(color);
      s.position.set(x, y, z);
      s.visible = true;
      s.userData = { vx: Math.cos(a) * v, vy: (Math.random() - 0.3) * v, vz: Math.sin(a) * v, t: 0, max: 0.25 + Math.random() * 0.45, size };
      live.push(s);
    }
  }

  function update(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i];
      const u = s.userData;
      u.t += dt;
      s.position.x += u.vx * dt;
      s.position.y += u.vy * dt;
      s.position.z += u.vz * dt;
      s.scale.setScalar(Math.max(0.01, u.size * (1 - u.t / u.max)));
      if (u.t >= u.max) {
        s.visible = false;
        live.splice(i, 1);
        free.push(s);
      }
    }
  }

  const dispose = () => { materials.forEach((m) => m.dispose()); texture.dispose(); };
  return { burst, update, dispose };
}

// ---------------------------------------------------------------------
//  Sound engine: layered effects, echo, and a music loop for each arena
// ---------------------------------------------------------------------
export function createSound() {
  let ctx, master, echo, noiseBuffer, musicTimer, muted = false;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new AudioContext();
    const compressor = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    echo = ctx.createDelay();
    echo.delayTime.value = 0.19;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    echo.connect(feedback);
    feedback.connect(echo);
    echo.connect(wet);
    wet.connect(master);

    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  // Smooth envelope so nothing clicks or sounds harsh
  function voice(source, { dur, vol, cutoff, at = 0, attack = 0.008, wet = false }) {
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(vol, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    if (wet) gain.connect(echo);
    source.start(start);
    source.stop(start + dur + 0.05);
  }

  function tone(freq, end, dur, type, vol, opts = {}) {
    const osc = ctx.createOscillator();
    const start = ctx.currentTime + (opts.at || 0);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, end), start + dur);
    voice(osc, { dur, vol, cutoff: 4000, ...opts });
  }

  function noise(dur, vol, cutoff, opts = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    voice(src, { dur, vol, cutoff, ...opts });
  }

  const safe = (fn) => (...args) => {
    try { init(); if (!muted) fn(...args); } catch { /* audio is optional */ }
  };

  const SHOTS = {
    astrael: () => { tone(1500, 300, 0.09, 'sawtooth', 0.045, { cutoff: 3200 }); noise(0.05, 0.03, 6000); },
    vulkarr: () => { noise(0.16, 0.09, 900); tone(150, 50, 0.16, 'triangle', 0.09); },
    nyxara: () => { tone(500, 1300, 0.07, 'triangle', 0.05, { wet: true }); noise(0.08, 0.03, 2500); },
    verdyn: () => { tone(660, 880, 0.14, 'sine', 0.06, { wet: true }); tone(990, 1320, 0.1, 'sine', 0.025); },
  };

  let lastHit = 0;
  return {
    // Generic effect used by abilities
    play: safe((freq, dur, type = 'sine', vol = 0.04) => {
      tone(freq, freq * 0.45, dur * 1.3, type, vol * 1.4, { cutoff: 2600, wet: true });
      if (dur > 0.15) noise(dur, vol * 0.8, freq * 4);
    }),
    shot: safe((heroId) => SHOTS[heroId]?.()),
    hit: safe(() => {
      if (ctx.currentTime - lastHit < 0.05) return;
      lastHit = ctx.currentTime;
      noise(0.05, 0.05, 1800);
    }),
    boom: safe((big) => {
      tone(big ? 110 : 190, 35, big ? 0.8 : 0.22, 'sine', big ? 0.35 : 0.1);
      noise(big ? 0.7 : 0.16, big ? 0.2 : 0.05, big ? 700 : 1200, { wet: big });
    }),
    hurt: safe(() => { tone(220, 70, 0.25, 'square', 0.06, { cutoff: 900 }); }),
    level: safe(() => {
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.45, 'triangle', 0.09, { at: i * 0.08, wet: true }));
    }),
    music: safe((track) => {
      let step = 0;
      clearInterval(musicTimer);
      musicTimer = setInterval(() => {
        if (muted || ctx.state !== 'running') return;
        const root = track.notes[Math.floor(step / 16) % track.notes.length];
        if (step % 16 === 0) {
          for (const k of [1, 1.5, track.third]) {
            tone(root * 2 * k, root * 2 * k, track.beat * 16, 'sawtooth', 0.016, { cutoff: 700, attack: 0.8 });
          }
        }
        if (step % 4 === 0) tone(root, root * 0.98, track.beat * 3, 'triangle', 0.08, { cutoff: 500 });
        if (track.kick !== false && step % 8 === 0) tone(120, 40, 0.18, 'sine', 0.12);
        if (step % track.hat === 2) noise(0.04, 0.012, 9000);
        if (step % 6 === 3) tone(root * 8 * (step % 12 === 3 ? 1.5 : 1), root * 8, 0.3, 'sine', 0.018, { wet: true });
        step++;
      }, track.beat * 1000);
    }),
    toggle: () => { muted = !muted; },
    setMuted: (value) => { muted = !!value; },
    dispose: () => { clearInterval(musicTimer); ctx?.close(); ctx = null; },
  };
}

// Soft pools of light left on the ground that fade out slowly
export function createLightTrail(scene, color, count = 70, life = 6) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(c);
  const geometry = new THREE.PlaneGeometry(15, 15);
  const pools = Array.from({ length: count }, () => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: texture, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, age: life };
  });
  let next = 0, lastX = Infinity, lastZ = Infinity;

  function update(dt, x, z) {
    if (Math.hypot(x - lastX, z - lastZ) > 2.5) {
      const p = pools[next];
      next = (next + 1) % count;
      p.age = 0;
      p.mesh.position.set(x, 0.08, z);
      p.mesh.visible = true;
      lastX = x;
      lastZ = z;
    }
    for (const p of pools) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      const fade = Math.max(0, 1 - p.age / life);
      // Linear fade: the light dies out slowly over the full 10 seconds
      p.mesh.material.opacity = 0.1 * fade * Math.min(1, p.age * 3);
      if (fade <= 0) p.mesh.visible = false;
    }
  }

  const dispose = () => texture.dispose();
  return { update, dispose };
}
__END__
cat > src/game/models.js <<'__END__'
// =====================================================================
//  models.js - champion and monster models with animations
// =====================================================================
import * as THREE from 'three';

export const mat = (color, glow = 0, metal = 0.6, rough = 0.35) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, metalness: metal, roughness: rough });

const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  ball: (r) => new THREE.SphereGeometry(r, 18, 14),
  oct: (r) => new THREE.OctahedronGeometry(r),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  cone: (r, h, s = 8) => new THREE.ConeGeometry(r, h, s),
  cyl: (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s),
  torus: (r, t) => new THREE.TorusGeometry(r, t, 8, 48),
};

function add(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------
//  Champions (facing +Z)
// ---------------------------------------------------------------------
export function buildHero(hero, skinIndex = 0) {
  const skin = hero.skins[skinIndex] || hero.skins[0];
  const root = new THREE.Group();
  const body = group(root);

  const armor = mat(0x141a30, 0, 0.85, 0.3);
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0b04a, emissive: 0x3a2800, metalness: 0.95, roughness: 0.22 });
  const glowA = mat(skin.c1, 1.7, 0.2, 0.4);
  const glowB = mat(skin.c2, 1.5, 0.2, 0.4);

  const spin = [];   // rings that rotate
  const orbit = [];  // floating shards
  const wings = [];  // flapping blades

  // Torso, waist and chest core
  add(body, G.cyl(0.58, 0.34, 0.95, 8), armor, 0, 1.78, 0);
  add(body, G.cyl(0.36, 0.42, 0.35, 8), gold, 0, 1.18, 0);
  const core = add(body, G.ico(0.17), glowA, 0, 1.88, 0.52);
  add(body, G.torus(0.25, 0.035), gold, 0, 1.88, 0.5);
  add(body, G.box(0.1, 0.55, 0.06), glowB, 0, 1.45, 0.45);

  // Head, visor and neck guard
  add(body, G.ico(0.32, 1), armor, 0, 2.6, 0);
  add(body, G.box(0.38, 0.07, 0.12), glowA, 0, 2.62, 0.28);
  add(body, G.cyl(0.3, 0.42, 0.2, 8), gold, 0, 2.3, 0);

  // Limbs with pivots at the shoulder and hip
  const arm = (side) => {
    const p = group(body, side * 0.72, 2.12, 0);
    add(p, G.oct(0.34), gold, side * 0.04, 0.08, 0).scale.set(1.15, 0.8, 1.15);
    add(p, G.oct(0.14), glowB, side * 0.14, 0.36, 0);
    add(p, G.cyl(0.13, 0.11, 0.55), armor, 0, -0.3, 0);
    add(p, G.cyl(0.19, 0.13, 0.55), gold, 0, -0.78, 0);
    add(p, G.ball(0.14), glowA, 0, -1.1, 0);
    return p;
  };
  const leg = (side) => {
    const p = group(body, side * 0.27, 1.12, 0);
    p.rotation.order = 'YXZ';   // turn the leg first, then swing it
    add(p, G.cyl(0.19, 0.15, 0.55), armor, 0, -0.28, 0);
    add(p, G.oct(0.15), gold, 0, -0.55, 0.1);
    // The shin hangs from the knee so it can bend
    const shin = group(p, 0, -0.55, 0);
    add(shin, G.cyl(0.15, 0.2, 0.55), armor, 0, -0.23, 0);
    add(shin, G.box(0.3, 0.18, 0.5), gold, 0, -0.47, 0.08);
    add(shin, G.box(0.06, 0.4, 0.04), glowB, 0, -0.23, 0.19);
    p.userData.shin = shin;
    return p;
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);

  // Cape made of separate strips so it can wave
  const cape = [];
  for (let i = -2; i <= 2; i++) {
    const strip = group(body, i * 0.2, 2.15, -0.4);
    add(strip, G.box(0.19, 1.7 - Math.abs(i) * 0.15, 0.04), mat(skin.c2, 0.25), 0, -0.85, 0);
    add(strip, G.box(0.19, 0.09, 0.06), glowA, 0, -1.65 + Math.abs(i) * 0.15, 0);
    cape.push(strip);
  }

  const weapon = group(armR, 0, -1.1, 0.1);

  if (hero.style === 'mage') {
    add(weapon, G.cyl(0.05, 0.05, 2.4), gold, 0, 0.3, 0);
    add(weapon, G.oct(0.28), glowA, 0, 1.7, 0).scale.y = 1.6;
    spin.push(add(weapon, G.torus(0.42, 0.03), glowB, 0, 1.7, 0));
    add(body, G.cone(0.34, 0.7, 6), armor, 0, 3.02, -0.04, -0.2);
    spin.push(add(body, G.torus(0.62, 0.035), glowA, 0, 2.95, -0.2));
    for (let i = 0; i < 4; i++) orbit.push(add(body, G.oct(0.16), i % 2 ? glowA : glowB));
  } else if (hero.style === 'knight') {
    add(weapon, G.cyl(0.07, 0.07, 0.6), armor, 0, 0, 0);
    add(weapon, G.box(0.7, 0.14, 0.2), gold, 0, 0.35, 0);
    add(weapon, G.box(0.34, 2, 0.08), armor, 0, 1.4, 0);
    add(weapon, G.box(0.09, 1.95, 0.11), glowA, 0, 1.4, 0);
    add(weapon, G.cone(0.2, 0.45, 4), glowA, 0, 2.6, 0);
    for (const s of [-1, 1]) {
      add(body, G.cone(0.13, 0.85, 5), gold, s * 0.34, 3.0, 0, 0, 0, -s * 0.55);
      add(body, G.cone(0.2, 0.8, 4), gold, s * 0.95, 2.55, 0, 0, 0, -s * 0.8);
      add(body, G.cone(0.09, 0.5, 4), glowA, s * 1.15, 2.4, -0.2, 0, 0, -s * 1.1);
    }
    const shield = group(armL, -0.15, -0.75, 0.3);
    add(shield, G.cyl(0.62, 0.62, 0.12, 6), armor, 0, 0, 0, Math.PI / 2);
    add(shield, G.torus(0.62, 0.05), gold, 0, 0, 0.08);
    add(shield, G.oct(0.24), glowB, 0, 0, 0.14);
  } else if (hero.style === 'hunter') {
    add(weapon, new THREE.TorusGeometry(0.95, 0.06, 8, 32, Math.PI), gold, 0, 0, 0, 0, -Math.PI / 2, -Math.PI / 2);
    add(weapon, G.cyl(0.015, 0.015, 1.9), glowA, 0, 0, 0);
    add(body, G.cone(0.44, 0.65, 7), armor, 0, 2.92, -0.08, -0.25);
    for (const s of [-1, 1]) {
      const wing = group(body, s * 0.3, 2.15, -0.45);
      for (let i = 0; i < 6; i++) {
        const blade = add(wing, G.cone(0.1, 1.2 + i * 0.16, 4), i % 2 ? glowA : glowB,
          s * (0.4 + i * 0.28), 0.5 - i * 0.17, 0, 0, 0, -s * (0.7 + i * 0.2));
        blade.scale.z = 0.25;
      }
      wings.push({ g: wing, s });
    }
  } else {
    add(weapon, G.ico(0.3, 1), glowA, 0, -0.1, 0.25);
    spin.push(add(weapon, G.torus(0.45, 0.03), gold, 0, -0.1, 0.25));
    add(body, G.cone(0.72, 1.1, 10), mat(skin.c2, 0.18), 0, 0.85, 0).material.side = THREE.DoubleSide;
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.2;
      add(body, G.cone(0.08, 0.75, 4), i % 2 ? gold : glowA, Math.sin(a) * 0.75, 2.75 + Math.cos(a) * 0.55, -0.25, 0, 0, -a);
    }
    spin.push(add(body, G.torus(1.15, 0.04), glowB, 0, 1.9, -0.55));
    for (let i = 0; i < 6; i++) orbit.push(add(body, G.ico(0.13), i % 2 ? glowA : glowB));
  }

  // Ground aura
  const aura = group(root, 0, 0.08, 0);
  const flat = (r, t, m) => add(aura, G.torus(r, t), m, 0, 0, 0, Math.PI / 2);
  flat(1.35, 0.04, glowA);
  flat(1.0, 0.02, glowB);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(aura, G.oct(0.11), glowA, Math.cos(a) * 1.35, 0, Math.sin(a) * 1.35);
  }

  root.userData = { body, armL, armR, legL, legR, core, cape, spin, orbit, wings, aura, glowA, glowB, skin };
  return root;
}

// t = time, move = 0..1 walking amount, attack = 0..1 swing, stride = walk phase
export function animateHero(g, t, move, attack = 0, stride = t * 10, moveYaw = 0) {
  const u = g.userData;
  // moveYaw = walking direction relative to where the body faces.
  // Legs turn toward it, so strafing and backpedaling look natural.
  let rel = moveYaw, dir = 1;
  if (Math.abs(rel) > Math.PI / 2) { rel -= Math.sign(rel) * Math.PI; dir = -1; }
  const swing = Math.sin(stride) * 0.95 * move * dir;
  for (const [leg, sign] of [[u.legL, 1], [u.legR, -1]]) {
    const phase = stride + (sign > 0 ? 0 : Math.PI);
    leg.rotation.y = rel * 0.85 * move;
    leg.rotation.x = Math.sin(phase) * 0.95 * move * dir;
    // The knee bends while the leg swings forward, lifting the foot off the ground
    leg.userData.shin.rotation.x = Math.max(0, -Math.cos(phase) * dir) * 1.25 * move;
  }
  u.armL.rotation.x = -swing * 0.8 + Math.sin(t * 2) * 0.05;
  u.armL.rotation.z = -0.12;
  u.armR.rotation.x = attack > 0 ? -1.25 - attack * 0.4 : swing * 0.8;
  u.armR.rotation.z = 0.12;
  u.body.position.y = Math.abs(Math.cos(stride)) * 0.16 * move + Math.sin(t * 2) * 0.04;
  u.body.rotation.x = move * 0.13 * Math.cos(moveYaw);
  u.body.rotation.z = -move * 0.1 * Math.sin(moveYaw);
  u.core.scale.setScalar(1 + Math.sin(t * 5) * 0.25);
  u.cape.forEach((c, i) => { c.rotation.x = 0.12 + move * 0.7 + Math.sin(t * 4 + i * 0.7) * 0.09; });
  u.spin.forEach((s, i) => { s.rotation.x = Math.sin(t + i) * 0.4; s.rotation.y = t * (1 + i * 0.4); });
  u.orbit.forEach((o, i) => {
    const a = t * 1.6 + (i / u.orbit.length) * Math.PI * 2;
    o.position.set(Math.cos(a) * 1.25, 1.9 + Math.sin(a * 2) * 0.35, Math.sin(a) * 1.25);
    o.rotation.y = a * 2;
  });
  u.wings.forEach(({ g: w, s }) => { w.rotation.y = s * (0.25 + Math.sin(t * 3) * 0.25); });
  u.aura.rotation.y = t * 1.2;

  if (u.skin.prism) {
    const hue = (t * 0.12) % 1;
    for (const [m, h] of [[u.glowA, hue], [u.glowB, (hue + 0.35) % 1]]) {
      m.color.setHSL(h, 1, 0.58);
      m.emissive.setHSL(h, 1, 0.58);
    }
  }
}

// ---------------------------------------------------------------------
//  Monsters
// ---------------------------------------------------------------------
export function buildEnemy(kind) {
  const root = new THREE.Group();
  const body = group(root);
  let animate = () => {};
  let skinMat;

  if (kind === 'runner') {
    skinMat = mat(0xff2ea6, 0.5);
    const eye = mat(0xffffff, 1.5);
    add(body, G.oct(0.6), skinMat, 0, 0.75, 0).scale.set(0.95, 0.65, 1.5);
    add(body, G.ball(0.15), eye, 0, 0.82, 0.8);
    const legs = [];
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? 1 : -1;
      legs.push(add(body, G.cone(0.08, 1.1, 5), skinMat, s * 0.6, 0.45, (i >> 1) * 0.45 - 0.45, 0, 0, -s * 2.1));
    }
    for (let i = 0; i < 3; i++) add(body, G.cone(0.13, 0.5, 5), skinMat, 0, 1.15, -0.35 + i * 0.35);
    animate = (t) => legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 18 + i * 2) * 0.5; });
  } else if (kind === 'gunner') {
    skinMat = mat(0x27c8ff, 0.5);
    add(body, G.oct(0.65), skinMat, 0, 1.6, 0).scale.set(0.8, 1.5, 0.8);
    add(body, G.ball(0.2), mat(0xffffff, 1.5), 0, 1.75, 0.55);
    const ring = add(body, G.torus(1.05, 0.06), skinMat, 0, 1.6, 0);
    const bits = [0, 1, 2].map(() => add(body, G.oct(0.22), skinMat));
    animate = (t) => {
      body.position.y = Math.sin(t * 3) * 0.25;
      ring.rotation.set(t * 2, t, 0);
      bits.forEach((b, i) => {
        const a = t * 2.5 + (i * Math.PI * 2) / 3;
        b.position.set(Math.cos(a) * 1.15, 1.6 + Math.sin(a * 2) * 0.3, Math.sin(a) * 1.15);
      });
    };
  } else if (kind === 'boss') {
    skinMat = mat(0xff2ea6, 0.35, 0.85, 0.25);
    const glow = mat(0xff2ea6, 1.8);
    add(body, G.ico(2.3), skinMat, 0, 3.4, 0);
    const heart = add(body, G.ico(1.2, 1), glow, 0, 3.4, 1.4);
    const rings = [0, 1, 2].map((i) => add(body, G.torus(3.2 + i * 0.5, 0.1), glow, 0, 3.4, 0, i, i, 0));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      add(body, G.cone(0.38, 2.2, 6), skinMat, Math.cos(a) * 2.6, 3.4, Math.sin(a) * 2.6, Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(body, G.cone(0.28, 1.4, 6), glow, Math.cos(a), 5.9, Math.sin(a));
    }
    animate = (t) => {
      rings.forEach((r, i) => { r.rotation.x = t * (0.5 + i * 0.3); r.rotation.y = t * (0.9 - i * 0.2); });
      heart.scale.setScalar(1 + Math.sin(t * 4) * 0.1);
    };
  } else {
    skinMat = mat(0x8a4bff, 0.35, 0.8, 0.3);
    const glow = mat(0x2dff8f, 1.4);
    add(body, G.ico(1, 1), skinMat, 0, 1.5, 0).scale.set(1.1, 0.95, 0.9);
    add(body, G.ball(0.48), skinMat, 0, 2.55, 0.25);
    add(body, G.box(0.55, 0.12, 0.15), glow, 0, 2.6, 0.7);
    const fists = [-1, 1].map((s) => {
      add(body, G.cone(0.22, 0.9, 5), glow, s * 0.9, 2.45, 0, 0, 0, -s * 0.7);
      add(body, G.cyl(0.25, 0.32, 0.8), skinMat, s * 0.45, 0.45, 0);
      return add(body, G.ico(0.55), skinMat, s * 1.35, 1.1, 0.3);
    });
    animate = (t) => fists.forEach((f, i) => { f.position.z = 0.3 + Math.sin(t * 6 + i * Math.PI) * 0.45; });
  }

  root.userData = { body, animate, skinMat };
  return root;
}

export function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); });
  });
}

// Floating name tag shown above a champion
export function makeLabel(text, color = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.font = '700 58px Orbitron, Rajdhani, sans-serif';
  const width = Math.min(480, g.measureText(text).width + 56);
  const x = (512 - width) / 2;
  g.fillStyle = 'rgba(5,7,16,.72)';
  g.beginPath();
  g.roundRect(x, 24, width, 80, 24);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 66, 440);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(4.4, 1.1, 1);
  sprite.renderOrder = 20;
  return sprite;
}

// Quarter-transparent body: used while a player is hidden in a menu or on the map
export function setGhost(root, on) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.isSprite) { o.material.opacity = on ? 0.45 : 1; return; }
    if (!o.material) return;
    for (const material of [].concat(o.material)) {
      if (seen.has(material)) continue;
      seen.add(material);
      material.transparent = on;
      material.opacity = on ? 0.25 : 1;
      material.depthWrite = !on;
      material.needsUpdate = true;
    }
  });
}
__END__
cat > src/game/net.js <<'__END__'
// =====================================================================
//  net.js - peer-to-peer rooms (WebRTC through PeerJS)
//  One player creates a room and gets a code, the friend joins with it.
//  No game server is needed: both browsers talk directly to each other.
// =====================================================================
import Peer from 'peerjs';

const PREFIX = 'sparkfall-coop-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O or 1/I mix-ups

const makeCode = () =>
  Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

// A link wraps one data connection and hides the PeerJS details
function makeLink(role, peer, code) {
  const listeners = new Set();
  const closers = new Set();
  let conn = null;
  let open = false;

  const link = {
    role,
    code,
    get open() { return open; },
    send(message) {
      if (!open || !conn) return;
      try { conn.send(message); } catch { /* the connection is closing */ }
    },
    // Messages from the other player. Returns a function that stops listening.
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    onClose(fn) {
      closers.add(fn);
      return () => closers.delete(fn);
    },
    close() {
      open = false;
      try { conn?.close(); } catch { /* already closed */ }
      try { peer.destroy(); } catch { /* already destroyed */ }
    },
    attach(c) {
      conn = c;
      const markOpen = () => {
        open = true;
        listeners.forEach((fn) => fn({ t: 'connected' }));
      };
      if (c.open) markOpen(); else c.on('open', markOpen);
      c.on('data', (message) => listeners.forEach((fn) => fn(message)));
      const lost = () => {
        if (conn !== c || !open) return;
        open = false;
        closers.forEach((fn) => fn());
      };
      c.on('close', lost);
      c.on('error', lost);
    },
  };
  return link;
}

// Create a room. Resolves with a link that already has a code to share.
export function hostRoom() {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    let settled = false;

    const tryOpen = () => {
      const code = makeCode();
      const peer = new Peer(PREFIX + code);
      const link = makeLink('host', peer, code);

      peer.on('open', () => {
        settled = true;
        resolve(link);
      });
      peer.on('connection', (c) => {
        // Only one friend per room
        if (link.open) { c.on('open', () => c.close()); return; }
        link.attach(c);
      });
      // The free signaling server may drop us now and then: just reconnect
      peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && attempts++ < 5) {
          peer.destroy();
          tryOpen();
        } else if (!settled) {
          settled = true;
          reject(new Error('Could not create a room (' + err.type + ').'));
        }
      });
    };
    tryOpen();
  });
}

// Join a friend's room by code. Resolves once the connection is open.
export function joinRoom(rawCode) {
  const code = rawCode.trim().toUpperCase();
  return new Promise((resolve, reject) => {
    const peer = new Peer();
    const link = makeLink('guest', peer, code);
    let done = false;

    const fail = (message) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { peer.destroy(); } catch { /* ignore */ }
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail('Could not reach the room. Check the code and your connection.'), 15000);

    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      link.attach(conn);
      conn.on('open', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(link);
      });
    });
    peer.on('error', (err) => {
      fail(err.type === 'peer-unavailable' ? 'Room not found. Check the code.' : 'Connection error (' + err.type + ').');
    });
  });
}
__END__
cat > src/game/weather.js <<'__END__'
// =====================================================================
//  weather.js - moving weather that belongs to the ground, not the screen
// =====================================================================
import * as THREE from 'three';

export function createWeather(scene, map, count = 700, box = 90) {
  const { rise, sway, size, colors } = map.weather;
  const layers = colors.map((color, k) => {
    const pos = new Float32Array(Math.floor(count / colors.length) * 3);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (Math.random() - 0.5) * box;
      pos[i + 1] = Math.random() * 16;
      pos[i + 2] = (Math.random() - 0.5) * box;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.55, depthWrite: false }));
    points.frustumCulled = false;
    scene.add(points);
    return { geometry, pos, k };
  });

  // Keep every flake near the player by wrapping it, without dragging it along
  const wrap = (v, center) => center + ((((v - center + box / 2) % box) + box) % box) - box / 2;

  function update(dt, t, x, z) {
    for (const { geometry, pos, k } of layers) {
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] = wrap(pos[i] + Math.sin(t + i + k) * sway * dt, x);
        pos[i + 1] += rise * (1 + (i % 5) * 0.15) * dt;
        pos[i + 2] = wrap(pos[i + 2] + Math.cos(t * 0.8 + i) * sway * dt, z);
        if (pos[i + 1] > 16) pos[i + 1] = 0;
        if (pos[i + 1] < 0) pos[i + 1] = 16;
      }
      geometry.attributes.position.needsUpdate = true;
    }
  }

  return { update };
}
__END__
cat > src/game/world.js <<'__END__'
// =====================================================================
//  world.js - huge arena, solid colliders, crystals, dust, sanctuary
// =====================================================================
import * as THREE from 'three';
import { ARENA, makeHomes } from './config.js';
import { mat } from './models.js';

const CELL = 16;
const keyOf = (i, j) => i + ':' + j;

function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

export function floorTexture(map, repeat = ARENA / 16) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = map.line;
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath();
    g.moveTo(i * 128, 0); g.lineTo(i * 128, 512);
    g.moveTo(0, i * 128); g.lineTo(512, i * 128);
    g.stroke();
  }
  g.strokeStyle = map.rune;
  g.lineWidth = 4;
  for (const r of [130, 100, 36]) {
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

// Parts of one prop, sized for a collider of radius 1 and height 5
function propParts(map) {
  if (map.prop === 'tree') {
    return [
      { geo: new THREE.CylinderGeometry(0.45, 1, 1, 7), y: 0.5, sy: 1, solid: true },
      { geo: new THREE.ConeGeometry(1.7, 0.55, 8), y: 0.85, sy: 1, glow: true },
      { geo: new THREE.ConeGeometry(1.25, 0.5, 8), y: 1.15, sy: 1, glow: true },
    ];
  }
  if (map.prop === 'spike') {
    return [
      { geo: new THREE.ConeGeometry(1, 1.4, 5), y: 0.7, sy: 1, solid: true },
      { geo: new THREE.TetrahedronGeometry(0.45), y: 1.65, sy: 0.4, glow: true },
    ];
  }
  return [
    { geo: new THREE.CylinderGeometry(0.75, 1, 1, 8), y: 0.5, sy: 1, solid: true },
    { geo: new THREE.OctahedronGeometry(0.4), y: 1.25, sy: 0.4, glow: true },
  ];
}

export function buildProp(map, color) {
  const group = new THREE.Group();
  const solid = mat(map.stone, 0.05);
  const glow = mat(color, map.prop === 'tree' ? 0.45 : 1.2);
  for (const part of propParts(map)) {
    const mesh = new THREE.Mesh(part.geo, part.solid ? solid : glow);
    mesh.position.y = part.y * 4;
    mesh.scale.set(1, part.sy * 4, 1);
    group.add(mesh);
  }
  return group;
}

export function buildWorld(scene, map, homeCount = 1, A = 285) {
  const HOMES = makeHomes(A);
  const density = (A / 285) * (A / 285);   // smaller arenas get proportionally fewer things
  const rand = seeded(map.id.length * 7919 + 13);
  const size = A * 2;
  // Washed-out neon: pull each glow color toward gray so it is not blinding
  const calm = (c) => new THREE.Color(c).lerp(new THREE.Color(0x8a90a4), 0.4);
  const glowMats = map.glow.map((c) => mat(calm(c), 0.55));

  // Floor
  const tex = floorTexture(map, A / 16);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(map.floor).multiplyScalar(3.5), emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.08, roughness: 0.8, metalness: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Walls with neon edges
  const stone = mat(map.stone, 0, 0.7, 0.4);
  for (const [x, z, w, d] of [[0, -A - 1, size + 4, 2], [0, A + 1, size + 4, 2], [-A - 1, 0, 2, size], [A + 1, 0, 2, size]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 6, d), stone);
    wall.position.set(x, 3, z);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d + 0.2), glowMats[1]);
    edge.position.set(x, 6.1, z);
    scene.add(wall, edge);
  }

  const obstacles = [];   // circles
  const boxes = [];       // rectangles (house walls)
  const hazards = [];

  const shrines = [];
  const spot = (radius) => {
    for (let tries = 0; tries < 60; tries++) {
      const x = (rand() - 0.5) * (size - 24);
      const z = (rand() - 0.5) * (size - 24);
      if (HOMES.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + radius + 14)) continue;
      if (shrines.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + radius + 6)) continue;
      // Keep a wide gap between solid things so nobody gets wedged
      if (obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + radius + 7)) continue;
      return { x, z };
    }
    return null;
  };

  // Crystal pillars, drawn with instancing for speed
  for (let i = 0; i < Math.round(650 * density); i++) {
    const r = 1.2 + rand() * 1.8;
    const p = spot(r);
    if (p) obstacles.push({ ...p, r, h: 3 + rand() * 5 });
  }
  const dummy = new THREE.Object3D();
  const instanced = (geometry, material, list, place) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((o, i) => {
      dummy.rotation.set(0, i, 0);
      place(o, dummy);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  // The visual base is exactly as wide as the collider
  const parts = propParts(map);
  const place = (part) => (o, d) => {
    d.position.set(o.x, o.h * part.y, o.z);
    d.scale.set(o.r, o.h * part.sy, o.r);
  };
  parts.filter((p) => p.solid).forEach((p) => instanced(p.geo, stone, obstacles, place(p)));
  glowMats.forEach((m, k) => {
    const list = obstacles.filter((_, i) => i % glowMats.length === k);
    parts.filter((p) => p.glow).forEach((p) => instanced(p.geo, m, list, place(p)));
    instanced(new THREE.TorusGeometry(1, 0.05, 6, 32), m, list, (o, d) => {
      d.position.set(o.x, 0.12, o.z);
      d.rotation.set(Math.PI / 2, 0, 0);
      d.scale.setScalar(o.r * 1.05);
    });
  });

  // Upgrade shrines: green circles, few and spread out. Standing inside one hides
  // you from monsters and ESC opens the shop.
  const shrineGlow = mat(calm(0x2dff8f), 0.8);
  const shrineDisc = new THREE.MeshBasicMaterial({ color: 0x2dff8f, transparent: true, opacity: 0.12, depthWrite: false });
  const shrineBeam = new THREE.MeshBasicMaterial({ color: 0x2dff8f, transparent: true, opacity: 0.1, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const shrineSpin = [];
  for (let tries = 0; tries < 2500 && shrines.length < 30; tries++) {
    const p = spot(9);
    if (!p) continue;
    // Far from every other shrine so they are well distributed
    if (shrines.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < 72)) continue;
    const shrine = { ...p, r: 4.5 };
    shrines.push(shrine);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(shrine.r, 40), shrineDisc);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.07, p.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(shrine.r, 0.14, 8, 64), shrineGlow);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(p.x, 0.12, p.z);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 26, 20, 1, true), shrineBeam);
    beam.position.set(p.x, 15, p.z);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1), shrineGlow);
    crystal.position.set(p.x, 2.6, p.z);
    crystal.scale.y = 1.7;
    scene.add(disc, rim, beam, crystal);
    shrineSpin.push(crystal);
  }

  // Hazard pools
  const hazardMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.16, depthWrite: false });
  const hazardRim = mat(0xff3030, 0.9);
  for (let i = 0; i < Math.round(110 * density); i++) {
    const r = 4 + rand() * 5;
    const p = spot(r);
    if (!p) continue;
    hazards.push({ ...p, r });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), hazardMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.06, p.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 6, 64), hazardRim);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(p.x, 0.1, p.z);
    scene.add(disc, rim);
  }

  // Space-time rifts: step in and you come out of another rift, never predictably
  const portals = [];
  const portalSpin = [];
  const riftColor = 0xb45bff;
  const riftRing = new THREE.MeshBasicMaterial({ color: riftColor, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const riftDisc = new THREE.MeshBasicMaterial({ color: 0x6a2fd0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
  const riftCount = Math.max(4, Math.round(12 * density));
  for (let tries = 0; tries < 800 && portals.length < riftCount; tries++) {
    const p = spot(3.6);
    if (!p) continue;
    if (portals.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < 60)) continue;
    if (shrines.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < 25)) continue;
    if (hazards.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + 8)) continue;
    const portal = { ...p, r: 3.4 };
    portals.push(portal);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(portal.r, 40), riftDisc);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.12, p.z);
    const outer = new THREE.Mesh(new THREE.TorusGeometry(portal.r, 0.16, 8, 64), riftRing);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(p.x, 0.25, p.z);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(portal.r * 0.55, 0.1, 8, 48), riftRing);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(p.x, 0.3, p.z);
    const swirl = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), riftRing);
    swirl.position.set(p.x, 2.2, p.z);
    scene.add(disc, outer, inner, swirl);
    portalSpin.push({ outer, inner, swirl });
  }

  // Sanctuaries: every wall is solid and the front is open
  const wallMat = mat(0x1d2340, 0, 0.8, 0.3);
  const addWall = (x, z, width, depth) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 4.5, depth), wallMat);
    mesh.position.set(x, 2.25, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(width + 0.15, 0.2, depth + 0.15), glowMats[0]);
    top.position.set(x, 4.6, z);
    scene.add(mesh, top);
    boxes.push({ x, z, hw: width / 2, hd: depth / 2 });
  };

  const homes = HOMES.slice(0, homeCount);
  const spinners = [...shrineSpin];
  for (const home of homes) {
    // dir flips the house so its back wall always faces the arena edge
    addWall(home.x, home.z + 7 * home.dir, 16, 1.2);
    addWall(home.x - 8, home.z + 2 * home.dir, 1.2, 10);
    addWall(home.x + 8, home.z + 2 * home.dir, 1.2, 10);

    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), glowMats[2]);
    heart.position.set(home.x, 8, home.z + 7 * home.dir);
    heart.scale.y = 1.8;
    scene.add(heart);
    spinners.push(heart);
    for (const [r, material] of [[home.r, glowMats[0]], [home.r - 1.2, glowMats[2]]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.12, 8, 80), material);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(home.x, 0.12, home.z);
      scene.add(ring);
    }
  }

  // Motes anchored to the ground across the whole arena, drifting gently
  const motes = [0, 1, 2].map((k) => {
    const pos = new Float32Array(4500 * 3);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (rand() - 0.5) * size;
      pos[i + 1] = 0.25 + rand() * 1.8;
      pos[i + 2] = (rand() - 0.5) * size;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: map.glow[k], size: 0.2, transparent: true, opacity: 0.5, depthWrite: false }));
    scene.add(points);
    return points;
  });

  // Spatial grid so collision checks stay fast on a huge map
  const grid = new Map();
  for (const o of obstacles) {
    const k = keyOf(Math.floor(o.x / CELL), Math.floor(o.z / CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(o);
  }
  const near = (x, z) => {
    const out = [];
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) out.push(...(grid.get(keyOf(i, j)) || []));
    }
    return out;
  };

  // Push a circle (position o, radius r) out of every solid object
  function collide(o, r) {
    for (const b of near(o.x, o.z)) {
      const dx = o.x - b.x, dz = o.z - b.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d < b.r + r) {
        o.x = b.x + (dx / d) * (b.r + r);
        o.z = b.z + (dz / d) * (b.r + r);
      }
    }
    for (const b of boxes) {
      const px = b.hw + r - Math.abs(o.x - b.x);
      const pz = b.hd + r - Math.abs(o.z - b.z);
      if (px > 0 && pz > 0) {
        if (px < pz) o.x += o.x < b.x ? -px : px;
        else o.z += o.z < b.z ? -pz : pz;
      }
    }
    o.x = Math.max(-A + r, Math.min(A - r, o.x));
    o.z = Math.max(-A + r, Math.min(A - r, o.z));
  }

  // Move in small steps so dashes and blinks cannot tunnel through walls
  function move(o, dx, dz, r) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.4));
    for (let i = 0; i < steps; i++) {
      o.x += dx / steps;
      o.z += dz / steps;
      collide(o, r);
    }
  }

  const blocked = (x, z, r) =>
    near(x, z).some((b) => Math.hypot(x - b.x, z - b.z) < b.r + r) ||
    boxes.some((b) => Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r);

  function animate(t) {
    spinners.forEach((s) => { s.rotation.y = t; });
    portalSpin.forEach((p, i) => {
      p.outer.rotation.z = t * 1.4 + i;
      p.inner.rotation.z = -t * 2.2;
      p.swirl.rotation.y = t * 3;
      p.swirl.position.y = 2.2 + Math.sin(t * 2 + i) * 0.4;
    });
    motes.forEach((m, i) => {
      m.position.set(Math.sin(t * 0.6 + i * 2) * 0.7, Math.sin(t * 1.1 + i) * 0.25, Math.cos(t * 0.5 + i * 2) * 0.7);
    });
    glowMats.forEach((m, i) => { m.emissiveIntensity = 0.55 + Math.sin(t * 2 + i * 2) * 0.2; });
    hazardMat.opacity = 0.11 + Math.sin(t * 3) * 0.03;
  }

  return { obstacles, hazards, shrines, portals, arena: A, homes, collide, move, blocked, animate };
}
__END__
echo "Installed. Now: git add -A && git commit -m lockmode && git push"
