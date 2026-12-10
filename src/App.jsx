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
