// Deep-sea pixel aquarium renderer (lazy-loaded on TUI idle or :dive)
  const TAU = Math.PI * 2;

  /* ========================================================================
   * Pixel Sprite Definitions & Offscreen Rasterizer
   * ====================================================================== */
  const makeSprite = (rows, palette) => ({
    width: rows.reduce((m, r) => Math.max(m, r.length), 0),
    height: rows.length,
    rows,
    palette,
  });

  const rasterizeSprite = (sp, flipX) => {
    const c = document.createElement("canvas");
    c.width = sp.width;
    c.height = sp.height;
    const ctx = c.getContext("2d");
    if (!ctx) return c;
    for (let y = 0; y < sp.height; y++) {
      const row = sp.rows[y] || "";
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (!ch || ch === "." || ch === " ") continue;
        const color = sp.palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(flipX ? sp.width - 1 - x : x, y, 1, 1);
      }
    }
    return c;
  };

  const bakeDirected = (sp) => ({
    right: rasterizeSprite(sp, false),
    left: rasterizeSprite(sp, true),
    width: sp.width,
    height: sp.height,
  });

  // Procedural 8-frame Orca (smooth undulating swimming silhouette)
  const ORCA_PAL = {
    K: "#09121c",
    D: "#162738",
    H: "#2b4661",
    S: "#607d94",
    W: "#f4fbff",
    C: "#c7dfee",
    E: "#06090e",
    G: "#ffffff",
    P: "#f598a8",
  };

  const buildOrcaFrame = (phase) => {
    const grid = Array.from({ length: 74 }, () => Array(168).fill("."));
    const put = (x, y, ch) => {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix >= 0 && ix < 168 && iy >= 0 && iy < 74) grid[iy][ix] = ch;
    };
    const sway = (t) => {
      const env = Math.pow(Math.max(0, 1 - t), 2.1);
      return 5.4 * Math.sin(phase - 2.8 * t) * env;
    };
    const bodySpan = (x) => {
      if (x < 20 || x > 162) return null;
      const t = (x - 20) / 142;
      const cy = 43 - 3.2 * Math.sin(t * Math.PI) + sway(t);
      const half =
        t < 0.28
          ? 3.4 + 13.4 * Math.pow(t / 0.28, 1.32)
          : t < 0.72
            ? 16.8 + 4.8 * Math.sin(((t - 0.28) / 0.44) * Math.PI)
            : 16.8 * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.72) / 0.28, 1.95)));
      return [cy - half, cy + half];
    };

    // Dorsal fin
    const dSway = 0.9 * Math.sin(phase - 1.4);
    for (let y = 3; y <= 31; y++) {
      const t = (y - 3) / 28;
      const dx = (1 - t) * dSway;
      const x0 = 74 - 8 * Math.pow(t, 0.7) + (1 - t) * (1 - t) * 5.5 + dx;
      const x1 = 77.5 + 23 * Math.pow(t, 0.85) + 0.5 * dx;
      for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
        put(x, y, x < x0 + 1.8 ? "H" : x > x1 - 3 ? "K" : "D");
      }
    }

    // Tail fluke
    const tailY = 43 + sway(0);
    const tailBeat = 3 * Math.cos(phase);
    for (let x = 2; x <= 30; x++) {
      const t = (x - 2) / 28;
      const spread = (1 - Math.pow(t, 0.8)) * 16.5;
      const arch = 4 * Math.sin(t * Math.PI);
      const dy = (1 - t) * tailBeat;
      const topA = tailY - spread - 2.5 + dy;
      const topB = tailY - 0.34 * spread + 0.25 * arch + 0.55 * dy;
      for (let y = Math.floor(topA); y <= Math.ceil(topB); y++) {
        put(x, y, y < topA + 1.8 ? "H" : "K");
      }
      const botA = tailY + 0.3 * spread - 0.2 * arch + 0.55 * dy;
      const botB = tailY + spread + 2.5 + dy;
      for (let y = Math.floor(botA); y <= Math.ceil(botB); y++) {
        put(x, y, y > botB - 2.5 && t < 0.65 ? "C" : "K");
      }
    }

    // Main body + white belly + saddle patch
    for (let x = 20; x <= 162; x++) {
      const span = bodySpan(x);
      if (!span) continue;
      const [y0, y1] = span;
      const t = (x - 20) / 142;
      for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
        const v = (y - y0) / Math.max(1, y1 - y0);
        let ch = v < 0.14 ? "H" : v < 0.58 ? "D" : "K";
        const isBelly =
          (t >= 0.44 &&
            t <= 0.96 &&
            v > 0.68 - 0.08 * Math.sin(((t - 0.44) / 0.52) * Math.PI)) ||
          (t >= 0.2 &&
            t <= 0.48 &&
            v > 0.49 + 0.34 * Math.pow((t - 0.33) / 0.18, 2) &&
            v < 0.94);
        if (isBelly) ch = v > 0.88 ? "C" : "W";
        if (t >= 0.31 && t <= 0.46 && v >= 0.07 && v <= 0.34) {
          const sx = (t - 0.385) / 0.075;
          const sy = (v - 0.19) / 0.14;
          if (sx * sx + sy * sy <= 1) ch = "S";
        }
        if (y <= Math.floor(y0) + 1 || y >= Math.ceil(y1) - 1) {
          ch = isBelly && y >= Math.ceil(y1) - 1 ? "C" : "K";
        }
        put(x, y, ch);
      }
    }

    // White eye patch & eye
    const headSway = 0.4 * sway(0.88);
    for (let y = 29; y <= 43; y++) {
      for (let x = 117; x <= 143; x++) {
        const ex = (x - 130) / 10.5;
        const ey = (y - (35.5 + headSway) + (x - 130) * 0.12) / 3.9;
        if (ex * ex + ey * ey <= 1) put(x, y, "W");
      }
    }
    const eyeY = Math.round(42.5 + headSway);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        if (Math.abs(dx - 0.5) + Math.abs(dy) <= 2.1) put(143 + dx, eyeY + dy, "E");
      }
    }
    put(144, eyeY - 1, "G");
    put(143, eyeY, "G");

    // Smile & subtle blush
    for (let x = 138; x <= 159; x++) {
      const t = (x - 138) / 21;
      const my = 48.5 + headSway + 2.2 * Math.sin(t * Math.PI) - (1 - t) * (1 - t) * 2.8;
      put(x, my, "K");
      if (t > 0.12 && t < 0.72) put(x, my + 1, "W");
    }
    put(137, Math.round(46 + headSway), "P");
    put(138, Math.round(46 + headSway), "P");

    // Pectoral fin
    const finSwing = 2.4 * Math.sin(phase - 0.8);
    for (let y = 50; y <= 70; y++) {
      const t = (y - 50) / 20;
      const cx = 116 - t * (11.5 - finSwing);
      const hw = 11 * Math.sin(Math.pow(t, 0.72) * Math.PI) + 2.4;
      for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
        const edge = x <= Math.floor(cx - hw) + 1 || x >= Math.ceil(cx + hw) - 1 || y >= 69;
        put(x, y, edge ? "K" : "D");
      }
    }

    return makeSprite(
      grid.map((r) => r.join("")),
      ORCA_PAL,
    );
  };

  // Manta Ray (graceful deep-water glider, 4 wing-beat frames)
  const MANTA_PAL = {
    D: "#112438",
    M: "#1d3b59",
    L: "#38688f",
    B: "#6ea8cc",
    W: "#a4d4ed",
  };
  const MANTA_RAW = [
    makeSprite(
      [
        "..............LL..............",
        "............LLMMLL............",
        "..........LLMMMMMMLL..........",
        "........LLMMMMMMMMMMLL........",
        "......LLMMDDDDDDDDMMMMLL......",
        "...DDDDDMMMMMMMMMMMMMMMMLW....",
        "DDDD....DDMMMMMMMMMMMMMMLLB...",
        "..........DDMMMMMMMMMMMMLW....",
        "............DDMMMMMMMMMM......",
        "..............DDMMMMMM........",
        "................DDMM..........",
      ],
      MANTA_PAL,
    ),
    makeSprite(
      [
        "............LL................",
        "..........LLMMLL..............",
        "........LLMMMMMMLL............",
        ".....LLLMMMMMMMMMMLL..........",
        "...DDDDDMMMMMMMMMMMMMMLW......",
        "DDDD....DDMMMMMMMMMMMMMMLLB...",
        "..........DDMMMMMMMMMMMMLW....",
        "............LLMMMMMMMMMM......",
        "..............LLMMMMMM........",
        "................LLMM..........",
        "..............................",
      ],
      MANTA_PAL,
    ),
    makeSprite(
      [
        "..............................",
        ".............LLL..............",
        "..........LLLMMMLL............",
        ".....DDDDDMMMMMMMMMMMMLW......",
        "DDDD....DDMMMMMMMMMMMMMMLLB...",
        "........LLMMMMMMMMMMMMMMLW....",
        "..........LLMMMMMMMMMMLL......",
        "............LLMMMMMMLL........",
        "..............LLMMLL..........",
        "................LL............",
        "..............................",
      ],
      MANTA_PAL,
    ),
    makeSprite(
      [
        "............LL................",
        "..........LLMMLL..............",
        "........LLMMMMMMLL............",
        ".....LLLMMMMMMMMMMLL..........",
        "...DDDDDMMMMMMMMMMMMMMLW......",
        "DDDD....DDMMMMMMMMMMMMMMLLB...",
        "..........DDMMMMMMMMMMMMLW....",
        "............LLMMMMMMMMMM......",
        "..............LLMMMMMM........",
        "................LLMM..........",
        "..............................",
      ],
      MANTA_PAL,
    ),
  ];

  // Tropical fish & sea creatures
  const CLOWN_PAL = { O: "#ff6a1a", L: "#ff9b52", W: "#f7fbff", K: "#151a24", E: "#090c12" };
  const CLOWN_RAW = [
    makeSprite(
      [
        ".....KKKKK......",
        "....KOOLLOK.....",
        ".KK.KOWKLLOKK...",
        "KOOOKOWKLLWKKK..",
        "KOOLKOWKLLWKOEK.",
        "KOOLKOWKLLWKOOK.",
        "KOOOKOWKLLWKKK..",
        ".KK.KOWKOOOKK...",
        "....KOOOOOK.....",
        ".....KKKKK......",
      ],
      CLOWN_PAL,
    ),
    makeSprite(
      [
        ".....KKKKK......",
        "....KOOLLOK.....",
        "..KKKOWKLLOKK...",
        ".KOOKOWKLLWKKK..",
        ".KOLKOWKLLWKOEK.",
        ".KOLKOWKLLWKOOK.",
        ".KOOKOWKLLWKKK..",
        "..KKKOWKOOOKK...",
        "....KOOOOOK.....",
        ".....KKKKK......",
      ],
      CLOWN_PAL,
    ),
  ];

  const TANG_PAL = { B: "#1a68e8", L: "#54a8ff", D: "#0e2247", Y: "#ffd83d", G: "#e0ab1b", E: "#080d16" };
  const TANG_RAW = [
    makeSprite(
      [
        "......BBBBBB....",
        "....BBLLDDDDDB..",
        ".YY.BLLDDDDLLBB.",
        "YYGYBBLDDLLLLBBB",
        "YYGYBBLLLLLLBBEB",
        "YYGYBBLLLLLLLLBB",
        ".YY.BBLBBBBBBB..",
        "....BBBBBBBB....",
        "......BBBB......",
      ],
      TANG_PAL,
    ),
    makeSprite(
      [
        "......BBBBBB....",
        "....BBLLDDDDDB..",
        "..YYBLLDDDDLLBB.",
        ".YGYBBLDDLLLLBBB",
        ".YGYBBLLLLLLBBEB",
        ".YGYBBLLLLLLLLBB",
        "..YYBBLBBBBBBB..",
        "....BBBBBBBB....",
        "......BBBB......",
      ],
      TANG_PAL,
    ),
  ];

  const ANGEL_PAL = { Y: "#f5c542", L: "#ffeb99", K: "#1c2433", S: "#c8d8e6", E: "#0a0e16" };
  const ANGEL_RAW = [
    makeSprite(
      [
        "...SS...........",
        "....SS..........",
        "....KYS.........",
        "....KYYK........",
        "...KKYYYK.......",
        "..KKYYYYKK......",
        ".SSKYYLYYKK.....",
        "SS.KYYLYYKEK....",
        ".SSKYYLYYKKK....",
        "..KKYYYYKK......",
        "...KKYYYK.......",
        "....KYYK........",
        "....KYS.........",
        "....SS..........",
        "...SS...........",
      ],
      ANGEL_PAL,
    ),
    makeSprite(
      [
        "....SS..........",
        ".....SS.........",
        "....KYS.........",
        "....KYYK........",
        "...KKYYYK.......",
        "..KKYYYYKK......",
        "..SKYYLYYKK.....",
        ".S.KYYLYYKEK....",
        "..SKYYLYYKKK....",
        "..KKYYYYKK......",
        "...KKYYYK.......",
        "....KYYK........",
        "....KYS.........",
        ".....SS.........",
        "....SS..........",
      ],
      ANGEL_PAL,
    ),
  ];

  const TETRA_PAL = { C: "#4cf7ff", B: "#1e90ff", R: "#ff3366", W: "#e6f4ff", E: "#081018" };
  const TETRA_RAW = [
    makeSprite(["..CCCCB.", "BRRRCCWE", ".RRRWW.."], TETRA_PAL),
    makeSprite(["..CCCCB.", ".RRRCCWE", "BRRRWW.."], TETRA_PAL),
  ];

  const JELLY_PAL = {
    P: "rgba(232, 134, 255, 0.86)",
    L: "rgba(255, 224, 255, 0.94)",
    C: "rgba(110, 245, 255, 0.88)",
    D: "rgba(165, 76, 232, 0.74)",
    T: "rgba(196, 138, 255, 0.56)",
  };
  const JELLY_RAW = [
    makeSprite(
      [
        "...PPPPPP...",
        "..PLLLLLPP..",
        ".PLLLCCPPPP.",
        ".PPLPPPPPPP.",
        "PPPPPPPPPPPP",
        "DDCCDDDDCCDD",
        ".T..T..T..T.",
        "..T.T..T.T..",
        ".T...T.T..T.",
        ".T..T...T.T.",
        "..T.T..T....",
        "..T....T....",
      ],
      JELLY_PAL,
    ),
    makeSprite(
      [
        "....PPPP....",
        "..PPLLLLPP..",
        ".PLLLCCPPPP.",
        ".PPLPPPPPPP.",
        ".PPPPPPPPPP.",
        ".DCCDDDDCCD.",
        "..T.T..T.T..",
        ".T..T..T..T.",
        "..T.T..T.T..",
        ".T...T.T..T.",
        ".T..T...T...",
        "....T...T...",
      ],
      JELLY_PAL,
    ),
  ];

  const SEAHORSE_PAL = { G: "#59cf88", L: "#a8f5be", D: "#2a7d52", E: "#0c1410" };
  const SEAHORSE_RAW = [
    makeSprite(
      [
        "...GGG...",
        "..GLLGG..",
        "..GLEGGG.",
        "..GLLG...",
        "..GLLG...",
        ".DGLLG...",
        "DDGLLG...",
        ".DGLLG...",
        "..GLLG...",
        "..GDDG...",
        "...GG....",
        "...GG..G.",
        "....GGGG.",
        ".....GG..",
      ],
      SEAHORSE_PAL,
    ),
    makeSprite(
      [
        "...GGG...",
        "..GLLGG..",
        "..GLEGGG.",
        "..GLLG...",
        "..GLLG...",
        ".DGLLG...",
        "DDGLLG...",
        "..GLLG...",
        "..GDDG...",
        "...GG....",
        "...GG..G.",
        "....GGGG.",
        ".....GG..",
      ],
      SEAHORSE_PAL,
    ),
  ];

  const PUFFER_PAL = { T: "#d9b066", L: "#f7e3b2", W: "#fff8e1", D: "#8c622a", E: "#14100c" };
  const PUFFER_RAW = [
    makeSprite(
      [
        "....TTTT....",
        "..TTDTTTLL..",
        ".TTTDTTTTEL.",
        "TTWWTTTTTTTL",
        ".TWWWWWWWL..",
        "..TWWWWWL...",
        "....TTTT....",
      ],
      PUFFER_PAL,
    ),
    makeSprite(
      [
        ".....T......",
        "..T.TTT.T...",
        ".TTDTTTLLT..",
        "TTTDTTTTELT.",
        "TWWWTTTTTTTL",
        "TWWWWWWWWWL.",
        ".TWWWWWWWL..",
        "..T.TTT.T...",
        ".....T......",
      ],
      PUFFER_PAL,
    ),
  ];

  const CRAB_PAL = { R: "#e64539", L: "#ff806e", D: "#9e241c", E: "#0d0b0c", W: "#ffffff" };
  const CRAB_RAW = [
    makeSprite(
      [
        "RR........RR",
        "R.R.W..W.R.R",
        ".RR.E..E.RR.",
        "..RRRRRRRR..",
        ".RLLLLLLLLR.",
        ".RRRRRRRRRR.",
        "D..D.DD.D..D",
        ".D..D..D..D.",
      ],
      CRAB_PAL,
    ),
    makeSprite(
      [
        ".RR......RR.",
        "R.R.W..W.R.R",
        ".RR.E..E.RR.",
        "..RRRRRRRR..",
        ".RLLLLLLLLR.",
        ".RRRRRRRRRR.",
        ".D.D.DD.D.D.",
        "D...D..D...D",
      ],
      CRAB_PAL,
    ),
  ];

  // Enhanced Seabed Props
  const CHEST_PAL = {
    W: "#7a4924",
    L: "#b3733e",
    D: "#472711",
    G: "#f2c138",
    Y: "#fff39e",
    R: "#ff3b5c",
    C: "#45f5d8",
  };
  const CHEST_CLOSED = makeSprite(
    [
      "..GGGGGGGGGGGGGGGG..",
      ".GLLLLLLLLLLLLLLLLG.",
      "GWWWWWWWWWWWWWWWWWWG",
      "GDDDDDDDDDDDDDDDDDDG",
      "GGGGGGGGYGGYGGGGGGGG",
      "GWWWWWWWGGGGWWWWWWWG",
      "GLLLLLLLWGGWLLLLLLLG",
      "GWWWWWWWWWWWWWWWWWWG",
      "GDDDDDDDDDDDDDDDDDDG",
      ".GGGGGGGGGGGGGGGGGG.",
    ],
    CHEST_PAL,
  );
  const CHEST_OPEN = makeSprite(
    [
      "..GGGGGGGGGGGGGGGG..",
      ".GDDDDDDDDDDDDDDDDG.",
      ".GWWWWWWWWWWWWWWWWG.",
      "..GGGGGGGGGGGGGGGG..",
      "..GYGRGCGYGYGRGYGG..",
      ".GGYGGGYGGYGCGYGGYG.",
      "GGGGGGGGYGGYGGGGGGGG",
      "GWWWWWWWGGGGWWWWWWWG",
      "GLLLLLLLWGGWLLLLLLLG",
      "GWWWWWWWWWWWWWWWWWWG",
      "GDDDDDDDDDDDDDDDDDDG",
      ".GGGGGGGGGGGGGGGGGG.",
    ],
    CHEST_PAL,
  );

  // Sunken Mossy Castle with warm archway glow & crimson pennant
  const CASTLE_RAW = makeSprite(
    [
      ".............FFF............",
      ".............FF.............",
      ".............F..............",
      "..........L.L.L.L...........",
      "..........LLLLLLL...........",
      "..........LSSSSSL...........",
      "..........LSSASSL...........",
      "..........LSSASSL...........",
      "..L.L.....LSSSSSL.....L.L...",
      "..LLL....LLSSSSSLL....LLL...",
      "..LSL.L.LLSSMMSSSLL.L.LSL...",
      "..LSL.LLLLSSMMMSSLLLL.LSL...",
      "..LSSLLSSSSSSSMSSSSSLLSSL...",
      "..LSSDLSSSMAAAASSSSDSSLSL...",
      "..LSSDLSSSAAWWAAASSDSSLSL...",
      "..LSSDLSSSAAWWAAASSDSSLSL...",
      "..LSSDLSSSAAWWAAASSDSSLSL...",
      ".LLSSDLSSSAAWWAAASSDSSLSLL..",
      ".DDDDDDDDDAAAAAAADDDDDDDDD..",
    ],
    {
      S: "#2e4b63",
      L: "#4e7694",
      D: "#192c3d",
      A: "#0a1622",
      W: "#234a5c",
      M: "#2b8a6b",
      F: "#e85468",
    },
  );

  // Sunken Ancient Stone Ruin Archway (covered with moss & coral)
  const RUIN_RAW = makeSprite(
    [
      "....LLLLLLLLLLLL....",
      "..LLSSMMSSSSMMSSLL..",
      ".LSSSSMMSSSSSSSMSSL.",
      ".LSSDDLLLLLLLLDDSSL.",
      ".LSSD..........DSSL.",
      ".LSSD..........DSSL.",
      ".LSSD..........DSSL.",
      ".LSMD..........DSSL.",
      ".LMMD..........DMSL.",
      ".LSSD..........DSSL.",
      "DDSSDD........DDSSDD",
    ],
    {
      S: "#2c465c",
      L: "#4a6f8c",
      D: "#162636",
      M: "#29856a",
    },
  );

  // Giant Pearl Clam (closed & open with luminous pearl)
  const CLAM_PAL = {
    S: "#5b6f8a",
    L: "#8fa8c7",
    D: "#2c3a4f",
    I: "#3c2647",
    P: "#fff9e6",
    G: "#9ef6ff",
  };
  const CLAM_CLOSED = makeSprite(
    [
      "...LLLLLLLL...",
      ".LLSSLSSLSSLL.",
      "LSSLSSLSSLSSSL",
      "DDDDDDDDDDDDDD",
      ".DDDDDDDDDDDD.",
    ],
    CLAM_PAL,
  );
  const CLAM_OPEN = makeSprite(
    [
      "...LLLLLLLL...",
      ".LLSSLSSLSSLL.",
      "LSSDDDDDDDDSSL",
      ".DDIIIGPGIIDD.",
      "LSSIIIPPPIISSL",
      "DDDDDDDDDDDDDD",
      ".DDDDDDDDDDDD.",
    ],
    CLAM_PAL,
  );

  // Starfish (two warm varieties) & Seashell
  const STAR_CORAL = makeSprite(
    ["...P...", ".P.P.P.", "..PLP..", ".PPPPP.", "P..P..P"],
    { P: "#ff6e59", L: "#ffb09c" },
  );
  const STAR_GOLD = makeSprite(
    ["...Y...", ".Y.Y.Y.", "..YLY..", ".YYYYY.", "Y..Y..Y"],
    { Y: "#f0b443", L: "#ffe49e" },
  );
  const SHELL_RAW = makeSprite(
    ["..WW..", ".WPPW.", "WPPPPW", ".DDDD."],
    { W: "#f5e6d3", P: "#e3b99b", D: "#8a6855" },
  );

  let spritesCache = null;
  const getSprites = () => {
    if (spritesCache) return spritesCache;
    const orcaFrames = Array.from({ length: 8 }, (_, idx) =>
      bakeDirected(buildOrcaFrame((idx / 8) * TAU)),
    );
    spritesCache = {
      orca: orcaFrames,
      manta: MANTA_RAW.map(bakeDirected),
      clownfish: CLOWN_RAW.map(bakeDirected),
      blueTang: TANG_RAW.map(bakeDirected),
      angelfish: ANGEL_RAW.map(bakeDirected),
      neonTetra: TETRA_RAW.map(bakeDirected),
      jellyfish: JELLY_RAW.map(bakeDirected),
      seahorse: SEAHORSE_RAW.map(bakeDirected),
      puffer: PUFFER_RAW.map(bakeDirected),
      crab: CRAB_RAW.map(bakeDirected),
      chestClosed: bakeDirected(CHEST_CLOSED),
      chestOpen: bakeDirected(CHEST_OPEN),
      castle: bakeDirected(CASTLE_RAW),
      ruin: bakeDirected(RUIN_RAW),
      clamClosed: bakeDirected(CLAM_CLOSED),
      clamOpen: bakeDirected(CLAM_OPEN),
      starCoral: bakeDirected(STAR_CORAL),
      starGold: bakeDirected(STAR_GOLD),
      shell: bakeDirected(SHELL_RAW),
    };
    return spritesCache;
  };

  /* ========================================================================
   * Seabed Terrain Math (Multi-layer Dunes + Distant Reef Ridge)
   * ====================================================================== */
  const seabedThickness = (x, w, h) => {
    const base = Math.max(20, Math.min(34, Math.round(h * 0.145)));
    const nx = x / Math.max(w, 1);
    return Math.round(
      base +
        3.2 * Math.sin(nx * TAU * 1.4 + 0.5) +
        1.6 * Math.sin(nx * TAU * 3.5 + 1.9) +
        0.7 * Math.cos(nx * TAU * 7.2 + 0.3),
    );
  };

  const distantRidgeY = (x, w, h) => {
    const nx = x / Math.max(w, 1);
    const ridgeBase = h - Math.max(30, Math.min(52, Math.round(h * 0.22)));
    return Math.round(
      ridgeBase -
        6.5 * Math.sin(nx * TAU * 1.8 + 1.1) -
        4.0 * Math.sin(nx * TAU * 4.3 + 0.4) -
        2.0 * Math.cos(nx * TAU * 9.0 + 2.2),
    );
  };

  const pushBubble = (world, x, y, size, vy) => {
    if (world.bubbles.length >= 84) return;
    world.bubbles.push({
      x,
      y,
      vy,
      size,
      wobblePhase: 3.1 * world.time + 0.17 * x,
      wobbleAmp: 1.1 + 0.65 * size,
      alpha: 0.48 + 0.14 * size,
    });
  };

  /* ========================================================================
   * World Initialization (Seeded Deterministic Layout)
   * ====================================================================== */
  const createWorld = (w, h, seed = 2026) => {
    let s = seed >>> 0;
    const rand = () => ((s = (1664525 * s + 0x3c6ef35f) >>> 0) / 0x100000000);

    const swimmers = [];
    const swimH = Math.max(56, h - 42);
    const spanY = swimH - 16;

    // 1. Hero Orca
    const orcaScale = Math.min(1, (0.58 * w) / 168);
    const orcaW = Math.round(168 * orcaScale);
    const orcaH = Math.round(74 * orcaScale);
    const orcaY = Math.max(10, Math.min(h - orcaH - 36, Math.round((h - orcaH) * 0.38)));
    swimmers.push({
      kind: "orca",
      x: -orcaW - 14,
      y: orcaY,
      baseY: orcaY,
      vx: 16.5,
      facing: 1,
      depth: 2,
      phase: rand() * TAU,
      bobAmp: 4.0,
      bobFreq: 0.72,
      animSpeed: 7.2,
      scale: orcaScale,
      waitTimer: 0.4,
      puffTimer: 0,
    });

    // 2. Deep Background Manta Ray
    const mantaScale = w > 280 ? 1.2 : 1;
    swimmers.push({
      kind: "manta",
      x: w * 0.78,
      y: 14 + spanY * 0.24,
      baseY: 14 + spanY * 0.24,
      vx: -9.5,
      facing: -1,
      depth: 0,
      phase: rand() * TAU,
      bobAmp: 3.4,
      bobFreq: 0.55,
      animSpeed: 3.2,
      scale: mantaScale,
      waitTimer: 0,
      puffTimer: 0,
    });

    // 3. Clownfish
    const clownCount = w > 300 ? 3 : 2;
    for (let i = 0; i < clownCount; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const y = 18 + spanY * (0.34 + 0.5 * rand());
      swimmers.push({
        kind: "clownfish",
        x: rand() * w,
        y,
        baseY: y,
        vx: dir * (12 + 7 * rand()),
        facing: dir,
        depth: i === 0 ? 2 : 1,
        phase: rand() * TAU,
        bobAmp: 2.2 + 1.3 * rand(),
        bobFreq: 1.5 + 0.6 * rand(),
        animSpeed: 5.5 + 1.5 * rand(),
        scale: 1,
        waitTimer: 0,
        puffTimer: 0,
      });
    }

    // 4. Blue Tangs
    for (let i = 0; i < 2; i++) {
      const dir = i === 0 ? -1 : 1;
      const y = 16 + spanY * (0.2 + 0.48 * rand());
      swimmers.push({
        kind: "blueTang",
        x: rand() * w,
        y,
        baseY: y,
        vx: dir * (15 + 7 * rand()),
        facing: dir,
        depth: i === 0 ? 2 : 1,
        phase: rand() * TAU,
        bobAmp: 2.0 + 1.4 * rand(),
        bobFreq: 1.2 + 0.5 * rand(),
        animSpeed: 5.2 + 1.4 * rand(),
        scale: 1,
        waitTimer: 0,
        puffTimer: 0,
      });
    }

    // 5. Angelfish
    for (let i = 0; i < 2; i++) {
      const dir = i === 0 ? 1 : -1;
      const y = 18 + spanY * (0.18 + 0.44 * rand());
      swimmers.push({
        kind: "angelfish",
        x: rand() * w,
        y,
        baseY: y,
        vx: dir * (8.5 + 4 * rand()),
        facing: dir,
        depth: i === 0 ? 1 : 0,
        phase: rand() * TAU,
        bobAmp: 1.8 + rand(),
        bobFreq: 0.9 + 0.4 * rand(),
        animSpeed: 3.4 + rand(),
        scale: 1,
        waitTimer: 0,
        puffTimer: 0,
      });
    }

    // 6. School of Neon Tetras
    const schoolX = w * (0.22 + rand() * 0.5);
    const schoolY = 16 + spanY * (0.2 + 0.25 * rand());
    const tetraCount = w > 280 ? 7 : 5;
    for (let i = 0; i < tetraCount; i++) {
      const ox = (i - tetraCount / 2) * 10 + (rand() - 0.5) * 5;
      const oy = ((i % 3) - 1) * 5 + (rand() - 0.5) * 3;
      swimmers.push({
        kind: "neonTetra",
        x: (schoolX + ox + w) % w,
        y: schoolY + oy,
        baseY: schoolY + oy,
        vx: 23 + (rand() - 0.5) * 2.4,
        facing: 1,
        depth: 0,
        phase: i * 0.55,
        bobAmp: 1.3,
        bobFreq: 2.0,
        animSpeed: 7.5,
        scale: 1,
        waitTimer: 0,
        puffTimer: 0,
      });
    }

    // 7. Bioluminescent Jellyfish
    const jellyCount = w > 300 ? 3 : 2;
    for (let i = 0; i < jellyCount; i++) {
      const y = 14 + spanY * (0.14 + 0.24 * i + 0.1 * rand());
      swimmers.push({
        kind: "jellyfish",
        x: w * (0.14 + 0.34 * i + 0.1 * rand()),
        y,
        baseY: y,
        vx: (i % 2 === 0 ? 1 : -1) * (2.6 + 1.6 * rand()),
        facing: 1,
        depth: 1,
        phase: rand() * TAU,
        bobAmp: 6.2,
        bobFreq: 0.82,
        animSpeed: 1.75,
        scale: 1,
        waitTimer: 0,
        puffTimer: 0,
      });
    }

    // 8. Seahorse & Pufferfish
    swimmers.push({
      kind: "seahorse",
      x: 0.13 * w,
      y: swimH - 22,
      baseY: swimH - 22,
      vx: 3.2,
      facing: 1,
      depth: 2,
      phase: rand() * TAU,
      bobAmp: 3.0,
      bobFreq: 1.1,
      animSpeed: 4,
      scale: 1,
      waitTimer: 0,
      puffTimer: 0,
    });
    swimmers.push({
      kind: "puffer",
      x: 0.74 * w,
      y: 16 + 0.58 * spanY,
      baseY: 16 + 0.58 * spanY,
      vx: -10.5,
      facing: -1,
      depth: 2,
      phase: rand() * TAU,
      bobAmp: 2.3,
      bobFreq: 1.3,
      animSpeed: 3,
      scale: 1,
      waitTimer: 0,
      puffTimer: 0,
    });

    // Lush Kelp Forests (back & front with fronds)
    const kelp = [];
    for (const frac of [0.04, 0.085, 0.135, 0.41, 0.85, 0.905, 0.955]) {
      const cx = Math.round(w * frac);
      const stalks = 2 + Math.floor(rand() * 2);
      for (let i = 0; i < stalks; i++) {
        kelp.push({
          x: cx + (i - 1) * 5 + Math.round((rand() - 0.5) * 3),
          height: Math.round(h * (0.2 + 0.26 * rand())),
          phase: rand() * TAU,
          layer: i % 2 === 0 ? "back" : "front",
          shade: (i + Math.floor(frac * 10)) % 3,
        });
      }
    }

    // Short Seagrass Tufts carpeting the sand
    const seagrass = [];
    const grassClusters = Math.max(8, Math.round(w * 0.055));
    for (let i = 0; i < grassClusters; i++) {
      seagrass.push({
        x: Math.round((0.03 + 0.94 * rand()) * w),
        blades: 3 + Math.floor(rand() * 3),
        height: 5 + Math.floor(rand() * 6),
        phase: rand() * TAU,
      });
    }

    // Detailed Coral Reef Formations + Swaying Sea Fans & Anemones
    const corals = [
      { x: Math.round(0.2 * w), kind: "staghorn", color: "#de597c", hi: "#ffa3bc", dark: "#872643", size: 16 },
      { x: Math.round(0.36 * w), kind: "seafan", color: "#e8784a", hi: "#ffc285", dark: "#8f3c1e", size: 15 },
      { x: Math.round(0.55 * w), kind: "brain", color: "#d17c38", hi: "#f7c472", dark: "#7d3f14", size: 14 },
      { x: Math.round(0.75 * w), kind: "tube", color: "#9758db", hi: "#68f2e8", dark: "#4e2882", size: 15 },
      { x: Math.round(0.82 * w), kind: "staghorn", color: "#e06c88", hi: "#ffb8ca", dark: "#8a3249", size: 12 },
    ];

    const anemones = [
      { x: Math.round(0.25 * w), base: "#a8336a", tip: "#ff8fd1", phase: 0.4, count: 6 },
      { x: Math.round(0.79 * w), base: "#217a6b", tip: "#78ffdc", phase: 2.1, count: 5 },
    ];

    // Reef Rock Clusters (multi-shaded pixel boulders)
    const rocks = [
      { x: Math.round(0.16 * w), rw: 18, rh: 8 },
      { x: Math.round(0.45 * w), rw: 14, rh: 6 },
      { x: Math.round(0.88 * w), rw: 20, rh: 9 },
    ];

    // Scattered Pebbles & Seashells
    const pebblePal = ["#4e7487", "#8a725a", "#355569", "#a87059", "#5c8577", "#6f8799"];
    const pebbles = [];
    const pebCount = Math.round(0.22 * w);
    for (let i = 0; i < pebCount; i++) {
      pebbles.push({
        x: Math.floor(rand() * w),
        yOffset: 2 + Math.floor(rand() * 14),
        w: 2 + Math.floor(rand() * 3),
        color: pebblePal[i % pebblePal.length],
      });
    }

    const shells = [
      { x: Math.round(0.28 * w), yOffset: 5 },
      { x: Math.round(0.6 * w), yOffset: 8 },
      { x: Math.round(0.83 * w), yOffset: 4 },
    ];

    // Drifting Plankton & Glowing Bioluminescent Motes
    const plankton = [];
    const pCount = Math.round(0.14 * w);
    for (let i = 0; i < pCount; i++) {
      const glow = i % 5 === 0;
      plankton.push({
        x: rand() * w,
        y: 8 + rand() * (h - 32),
        vx: (rand() - 0.5) * 3.4,
        vy: -0.7 - 1.4 * rand(),
        alpha: glow ? 0.45 + 0.35 * rand() : 0.14 + 0.22 * rand(),
        glow,
        phase: rand() * TAU,
      });
    }

    // Initial Airstone Bubbles
    const airstoneX = Math.round(0.89 * w);
    const bubbles = [];
    for (let i = 0; i < 16; i++) {
      bubbles.push({
        x: airstoneX + (rand() - 0.5) * 6,
        y: rand() * (h - 26),
        vy: 14 + 14 * rand(),
        size: (i % 3) + 1,
        wobblePhase: rand() * TAU,
        wobbleAmp: 1.4 + 2 * rand(),
        alpha: 0.45 + 0.35 * rand(),
      });
    }

    return {
      width: w,
      height: h,
      time: 0,
      swimmers,
      bubbles,
      kelp,
      seagrass,
      corals,
      anemones,
      rocks,
      pebbles,
      shells,
      plankton,
      crab: { x: Math.round(0.49 * w), vx: 6.8, facing: 1, pauseTimer: 0, walkPhase: 0 },
      chest: { x: Math.round(0.3 * w), isOpen: false, timer: 4.5, bubbleAccum: 0 },
      clam: { x: Math.round(0.71 * w), isOpen: true, timer: 6.0 },
      ruinX: Math.round(0.15 * w),
      castleX: Math.round(0.62 * w),
      starCoralX: Math.round(0.51 * w),
      starGoldX: Math.round(0.24 * w),
      airstoneX,
      airstoneAccum: 0,
    };
  };

  /* ========================================================================
   * Simulation Step
   * ====================================================================== */
  const stepWorld = (world, rawDt) => {
    const dt = Math.min(Math.max(rawDt, 0), 0.08);
    world.time += dt;
    const { width: w, height: h } = world;

    for (const sw of world.swimmers) {
      if (sw.waitTimer > 0) {
        sw.waitTimer -= dt;
        continue;
      }
      sw.x += sw.vx * dt;
      sw.y = sw.baseY + Math.sin(world.time * sw.bobFreq + sw.phase) * sw.bobAmp;

      if (
        sw.kind === "orca" &&
        sw.x > -168 * sw.scale &&
        sw.x < w &&
        Math.floor((world.time - dt) * 3) !== Math.floor(world.time * 3)
      ) {
        const ow = 168 * sw.scale;
        const oh = 74 * sw.scale;
        pushBubble(
          world,
          sw.facing > 0 ? sw.x + 0.08 * ow : sw.x + 0.92 * ow,
          sw.y + 0.56 * oh,
          (Math.floor(world.time * 5) % 2) + 1,
          15,
        );
      }

      if (sw.kind === "puffer") {
        if (sw.puffTimer > 0) sw.puffTimer = Math.max(0, sw.puffTimer - dt);
        else if (Math.abs(sw.x - 0.5 * w) < 1.2) sw.puffTimer = 2.8;
      }

      const ow = Math.round(168 * sw.scale);
      const oh = Math.round(74 * sw.scale);
      const margin = sw.kind === "orca" ? ow + 18 : sw.kind === "manta" ? 42 : 24;

      if (sw.vx > 0 && sw.x > w + 18) {
        if (sw.kind === "orca") {
          sw.facing = -1;
          sw.vx = -Math.abs(sw.vx);
          sw.x = w + 18;
          const maxY = Math.max(12, h - oh - 34);
          sw.baseY = Math.max(10, Math.min(maxY, 10 + (Math.sin(world.time) + 1) * 0.5 * (maxY - 10)));
          sw.waitTimer = 2.4;
        } else if (sw.kind === "seahorse") {
          sw.facing = -1;
          sw.vx = -Math.abs(sw.vx);
        } else if (sw.x > w + margin) {
          sw.x = -margin;
        }
      } else if (sw.vx < 0 && sw.x < -margin) {
        if (sw.kind === "orca") {
          sw.facing = 1;
          sw.vx = Math.abs(sw.vx);
          sw.x = -margin;
          const maxY = Math.max(12, h - oh - 34);
          sw.baseY = Math.max(10, Math.min(maxY, 10 + (Math.cos(world.time) + 1) * 0.5 * (maxY - 10)));
          sw.waitTimer = 2.4;
        } else if (sw.kind === "seahorse") {
          sw.facing = 1;
          sw.vx = Math.abs(sw.vx);
        } else {
          sw.x = w + margin;
        }
      }
    }

    // Crab patrol
    const crab = world.crab;
    if (crab.pauseTimer > 0) {
      crab.pauseTimer -= dt;
    } else {
      crab.x += crab.vx * dt;
      crab.walkPhase += 7.5 * dt;
      const minX = Math.max(20, 0.14 * w);
      const maxX = Math.min(w - 28, 0.82 * w);
      if (crab.x < minX) {
        crab.x = minX;
        crab.vx = Math.abs(crab.vx);
        crab.facing = 1;
        crab.pauseTimer = 1.6;
      } else if (crab.x > maxX) {
        crab.x = maxX;
        crab.vx = -Math.abs(crab.vx);
        crab.facing = -1;
        crab.pauseTimer = 1.6;
      }
    }

    // Treasure chest cycle
    const chest = world.chest;
    chest.timer -= dt;
    if (chest.timer <= 0) {
      chest.isOpen = !chest.isOpen;
      chest.timer = chest.isOpen ? 4.6 : 9.0;
      if (chest.isOpen) {
        const cy = h - seabedThickness(chest.x + 10, w, h) - 8;
        for (let i = 0; i < 6; i++) {
          pushBubble(world, chest.x + 5 + 2 * i, cy - (i % 3) * 2, (i % 3) + 1, 18 + (i % 3) * 5);
        }
      }
    }
    if (chest.isOpen) {
      chest.bubbleAccum += dt;
      if (chest.bubbleAccum >= 0.4) {
        chest.bubbleAccum = 0;
        const cy = h - seabedThickness(chest.x + 10, w, h) - 8;
        pushBubble(world, chest.x + 7 + 4 * Math.sin(5 * world.time), cy, Math.sin(7 * world.time) > 0 ? 2 : 1, 16);
      }
    }

    // Giant Pearl Clam cycle
    const clam = world.clam;
    clam.timer -= dt;
    if (clam.timer <= 0) {
      clam.isOpen = !clam.isOpen;
      clam.timer = clam.isOpen ? 6.8 : 5.2;
      if (clam.isOpen) {
        const gy = h - seabedThickness(clam.x + 7, w, h) - 4;
        pushBubble(world, clam.x + 7, gy, 2, 16);
        pushBubble(world, clam.x + 9, gy - 2, 1, 19);
      }
    }

    // Hydrothermal / airstone bubble vent
    world.airstoneAccum += dt;
    if (world.airstoneAccum >= 0.34) {
      world.airstoneAccum = 0;
      const ay = h - seabedThickness(world.airstoneX, w, h) - 3;
      const sz = (Math.floor(3 * world.time) % 3) + 1;
      pushBubble(world, world.airstoneX + 2.5 * Math.sin(4.3 * world.time), ay, sz, 15 + 4 * sz);
    }

    // Rise bubbles
    for (let i = world.bubbles.length - 1; i >= 0; i--) {
      const b = world.bubbles[i];
      b.y -= b.vy * dt;
      b.wobblePhase += 3.4 * dt;
      if (b.y < 3) world.bubbles.splice(i, 1);
    }

    // Drift plankton
    for (const p of world.plankton) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < 0) p.x += w;
      if (p.x >= w) p.x -= w;
      if (p.y < 6) p.y = h - 26;
    }
  };

  /* ========================================================================
   * Rendering Pipeline (Multi-Layer Underwater & Enhanced Seabed)
   * ====================================================================== */
  const drawKelpLayer = (ctx, world, layer) => {
    const palettes = [
      ["#0e4a3b", "#1a7d5d", "#34b587", "#5be0aa"],
      ["#0b3e37", "#146e5a", "#26a382", "#4cd4b0"],
      ["#144f31", "#20824d", "#3ec274", "#70e899"],
    ];
    for (const k of world.kelp) {
      if (k.layer !== layer) continue;
      const baseY = world.height - seabedThickness(k.x, world.width, world.height) + 2;
      const pal = palettes[k.shade];
      const stemC = layer === "back" ? pal[0] : pal[1];
      const hiC = layer === "back" ? pal[1] : pal[2];
      const tipC = layer === "back" ? pal[2] : pal[3];

      for (let i = 0; i < k.height; i++) {
        const frac = i / k.height;
        const sway = Math.sin(1.55 * world.time + k.phase + 0.15 * i) * (1.2 + 4.0 * frac);
        const px = Math.round(k.x + sway);
        const py = baseY - i;
        ctx.fillStyle = stemC;
        ctx.fillRect(px, py, 2, 1);
        if (i % 3 === 0) {
          ctx.fillStyle = frac > 0.72 ? tipC : hiC;
          ctx.fillRect(px, py, 1, 1);
        }
        // Alternating leafy kelp fronds
        if (i > 5 && i < k.height - 2 && i % 6 === 0) {
          const dir = (i / 6) % 2 === 0 ? 1 : -1;
          const leafLen = frac > 0.7 ? 2 : 3;
          ctx.fillStyle = hiC;
          ctx.fillRect(px + (dir > 0 ? 2 : -leafLen), py, leafLen, 1);
          ctx.fillStyle = frac > 0.6 ? tipC : stemC;
          ctx.fillRect(px + (dir > 0 ? 2 + leafLen - 1 : -leafLen), py - 1, 1, 1);
        }
      }
    }
  };

  const drawSeagrass = (ctx, world) => {
    for (const g of world.seagrass) {
      const baseY = world.height - seabedThickness(g.x, world.width, world.height) + 2;
      for (let b = 0; b < g.blades; b++) {
        const bx = g.x + b * 2;
        const bh = g.height + (b % 2 === 0 ? 2 : -1);
        for (let i = 0; i < bh; i++) {
          const frac = i / Math.max(1, bh);
          const ox = Math.round(Math.sin(2.1 * world.time + g.phase + b * 0.7 + i * 0.25) * (1.4 * frac));
          ctx.fillStyle = frac > 0.65 ? "#2fa67a" : "#155947";
          ctx.fillRect(bx + ox, baseY - i, 1, 1);
        }
      }
    }
  };

  const drawRocks = (ctx, world) => {
    const { width: w, height: h } = world;
    for (const r of world.rocks) {
      const gy = h - seabedThickness(r.x, w, h) + 3;
      for (let dy = 0; dy < r.rh; dy++) {
        const t = dy / r.rh;
        const hw = Math.round((r.rw * 0.5) * Math.sin(Math.pow(1 - t, 0.55) * Math.PI * 0.5 + 0.35));
        const y = gy - dy;
        ctx.fillStyle = dy >= r.rh - 2 ? "#3b5d75" : dy >= r.rh - 4 ? "#233c4f" : "#142533";
        ctx.fillRect(r.x - hw, y, hw * 2, 1);
        if (dy === r.rh - 1) {
          ctx.fillStyle = "#5a86a3";
          ctx.fillRect(r.x - hw + 1, y, Math.max(2, hw), 1);
        }
      }
    }
  };

  const drawCorals = (ctx, world) => {
    const { width: w, height: h, time: t } = world;
    for (const c of world.corals) {
      const gy = h - seabedThickness(c.x, w, h) + 2;
      if (c.kind === "staghorn") {
        // Multi-branching pixel staghorn coral
        ctx.fillStyle = c.dark;
        ctx.fillRect(c.x - 2, gy - 4, 5, 4);
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x - 1, gy - 13, 3, 12);
        ctx.fillRect(c.x - 6, gy - 9, 5, 2);
        ctx.fillRect(c.x - 7, gy - 13, 2, 5);
        ctx.fillRect(c.x + 2, gy - 8, 5, 2);
        ctx.fillRect(c.x + 6, gy - 12, 2, 5);
        ctx.fillRect(c.x - 4, gy - 15, 2, 4);
        ctx.fillRect(c.x + 3, gy - 14, 2, 4);
        // Sunlit glowing coral tips
        ctx.fillStyle = c.hi;
        ctx.fillRect(c.x - 1, gy - 14, 3, 1);
        ctx.fillRect(c.x - 7, gy - 14, 2, 1);
        ctx.fillRect(c.x + 6, gy - 13, 2, 1);
        ctx.fillRect(c.x - 4, gy - 16, 2, 1);
        ctx.fillRect(c.x + 3, gy - 15, 2, 1);
      } else if (c.kind === "brain") {
        // Sculpted domed brain coral with warm grooves
        ctx.fillStyle = c.dark;
        ctx.fillRect(c.x - 7, gy - 3, 14, 3);
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x - 6, gy - 7, 12, 5);
        ctx.fillRect(c.x - 4, gy - 9, 8, 2);
        ctx.fillStyle = c.hi;
        ctx.fillRect(c.x - 4, gy - 8, 3, 1);
        ctx.fillRect(c.x + 1, gy - 8, 3, 1);
        ctx.fillRect(c.x - 5, gy - 5, 2, 1);
        ctx.fillRect(c.x - 1, gy - 6, 3, 1);
        ctx.fillRect(c.x + 3, gy - 5, 2, 1);
        ctx.fillStyle = c.dark;
        ctx.fillRect(c.x - 2, gy - 7, 1, 3);
        ctx.fillRect(c.x + 2, gy - 6, 1, 2);
      } else if (c.kind === "tube") {
        // Organ-pipe / bioluminescent rim tube corals
        const tubes = [
          { dx: -5, ht: 9, tw: 3 },
          { dx: -1, ht: 13, tw: 3 },
          { dx: 3, ht: 10, tw: 3 },
          { dx: 7, ht: 7, tw: 2 },
        ];
        for (const tb of tubes) {
          ctx.fillStyle = c.dark;
          ctx.fillRect(c.x + tb.dx, gy - tb.ht, tb.tw, tb.ht);
          ctx.fillStyle = c.color;
          ctx.fillRect(c.x + tb.dx, gy - tb.ht, tb.tw - 1, tb.ht);
          ctx.fillStyle = c.hi;
          ctx.fillRect(c.x + tb.dx, gy - tb.ht - 1, tb.tw, 1);
        }
      } else if (c.kind === "seafan") {
        // Gently swaying gorgonian sea fan lattice
        const sway = Math.sin(1.4 * t + c.x * 0.1) * 1.4;
        ctx.fillStyle = c.dark;
        ctx.fillRect(c.x, gy - 4, 2, 4);
        for (let row = 3; row <= 13; row++) {
          const frac = (row - 3) / 10;
          const span = Math.round(2 + 6 * Math.sin(frac * Math.PI * 0.85));
          const sx = Math.round(c.x + sway * frac);
          for (let dx = -span; dx <= span; dx += 2) {
            ctx.fillStyle = row >= 11 ? c.hi : c.color;
            ctx.fillRect(sx + dx, gy - row, 1, 1);
          }
          if (row % 3 === 0) {
            ctx.fillStyle = c.color;
            ctx.fillRect(sx - span + 1, gy - row, span * 2 - 1, 1);
          }
        }
      }
    }

    // Swaying Sea Anemones with luminous tips
    for (const an of world.anemones) {
      const gy = h - seabedThickness(an.x, w, h) + 2;
      ctx.fillStyle = an.base;
      ctx.fillRect(an.x - an.count, gy - 2, an.count * 2 + 1, 3);
      for (let i = 0; i < an.count; i++) {
        const bx = an.x - an.count + 1 + i * 2;
        const wave = Math.round(Math.sin(2.4 * t + an.phase + i * 0.6) * 1.6);
        const ht = 5 + (i % 2) * 2;
        ctx.fillStyle = an.base;
        for (let y = 1; y < ht; y++) {
          ctx.fillRect(bx + Math.round((wave * y) / ht), gy - 2 - y, 1, 1);
        }
        ctx.fillStyle = an.tip;
        ctx.fillRect(bx + wave, gy - 2 - ht, 1, 1);
      }
    }
  };

  const drawSwimmer = (ctx, sw, sprites, time) => {
    if (sw.waitTimer > 0) return;
    let frames, idx;
    if (sw.kind === "puffer") {
      frames = sprites.puffer;
      idx = sw.puffTimer > 0 ? 1 : 0;
    } else {
      frames = sprites[sw.kind];
      idx = Math.floor(time * sw.animSpeed + sw.phase) % frames.length;
    }
    const frame = frames[idx];
    const img = sw.facing === 1 ? frame.right : frame.left;

    ctx.save();
    if (sw.kind === "jellyfish") {
      // Soft bioluminescent aura around jellyfish
      const cx = Math.round(sw.x + frame.width * 0.5);
      const cy = Math.round(sw.y + frame.height * 0.35);
      const pulse = 0.16 + 0.08 * Math.sin(time * 2.2 + sw.phase);
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 15);
      grad.addColorStop(0, `rgba(218, 138, 255, ${pulse})`);
      grad.addColorStop(0.55, `rgba(92, 224, 255, ${pulse * 0.5})`);
      grad.addColorStop(1, "rgba(92, 224, 255, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 15, cy - 15, 30, 30);
    }

    if (sw.kind !== "orca") {
      if (sw.depth === 0) ctx.globalAlpha = sw.kind === "manta" ? 0.52 : 0.68;
      else if (sw.depth === 1) ctx.globalAlpha = 0.92;
    }

    if (sw.scale !== 1) {
      ctx.drawImage(
        img,
        Math.round(sw.x),
        Math.round(sw.y),
        Math.round(frame.width * sw.scale),
        Math.round(frame.height * sw.scale),
      );
    } else {
      ctx.drawImage(img, Math.round(sw.x), Math.round(sw.y));
    }
    ctx.restore();
  };

  const renderWorld = (ctx, world, sprites) => {
    const { width: w, height: h, time: t } = world;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);

    // 1. Volumetric Sunbeams (God Rays)
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const rx = ((i + 0.45) / 6) * w + 14 * Math.sin(0.32 * t + 1.35 * i);
      const topW = 9 + (i % 3) * 6;
      const botW = topW * 2.7;
      const slant = 22 + 5 * i;
      const intensity = 0.032 + (Math.sin(0.52 * t + 1.9 * i) + 1) * 0.016;
      const grad = ctx.createLinearGradient(rx, 0, rx + slant, h * 0.84);
      grad.addColorStop(0, `rgba(130, 238, 255, ${1.65 * intensity})`);
      grad.addColorStop(0.55, `rgba(76, 200, 232, ${0.65 * intensity})`);
      grad.addColorStop(1, "rgba(76, 200, 232, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + topW, 0);
      ctx.lineTo(rx + slant + botW, h * 0.84);
      ctx.lineTo(rx + slant, h * 0.84);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 2. Shimmering Water Surface Ripple Crest
    for (let x = 0; x < w; x += 2) {
      const wave = Math.sin(0.085 * x + 2.3 * t) + Math.sin(0.038 * x - 1.45 * t);
      if (wave > 0.65) {
        ctx.fillStyle = "rgba(186, 245, 255, 0.34)";
        ctx.fillRect(x, 0, 2, 1);
        ctx.fillStyle = "rgba(132, 224, 245, 0.16)";
        ctx.fillRect(x, 1, 2, 2);
      } else if (wave > 0.05) {
        ctx.fillStyle = "rgba(110, 208, 235, 0.14)";
        ctx.fillRect(x, 0, 2, 1);
      }
    }

    // 3. Distant Silhouetted Reef Mountains (Depth Parallax)
    for (let x = 0; x < w; x++) {
      const ry = distantRidgeY(x, w, h);
      const fgTop = h - seabedThickness(x, w, h);
      if (ry < fgTop) {
        ctx.fillStyle = "rgba(9, 31, 48, 0.72)";
        ctx.fillRect(x, ry, 1, fgTop - ry);
        // Subtle sunlit rim on mountain peaks
        ctx.fillStyle = "rgba(42, 102, 128, 0.32)";
        ctx.fillRect(x, ry, 1, 1);
      }
    }

    // 4. Drifting Plankton & Bioluminescent Motes
    for (const p of world.plankton) {
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      if (p.glow) {
        const pulse = 0.55 + 0.45 * Math.sin(2.3 * t + p.phase);
        ctx.fillStyle = `rgba(110, 250, 238, ${p.alpha * pulse})`;
        ctx.fillRect(px, py, 1, 1);
        ctx.fillStyle = `rgba(110, 250, 238, ${p.alpha * pulse * 0.28})`;
        ctx.fillRect(px - 1, py, 3, 1);
        ctx.fillRect(px, py - 1, 1, 3);
      } else {
        ctx.fillStyle = `rgba(176, 232, 255, ${p.alpha})`;
        ctx.fillRect(px, py, 1, 1);
      }
    }

    // 5. Deep Background Swimmers (depth 0: manta, tetras, far fish)
    for (const sw of world.swimmers) {
      if (sw.kind !== "orca" && sw.depth === 0) drawSwimmer(ctx, sw, sprites, t);
    }

    // 6. Back Kelp Layer & Sunken Landmarks (Ruin & Castle)
    drawKelpLayer(ctx, world, "back");

    const ruinY = h - seabedThickness(world.ruinX + 10, w, h) - sprites.ruin.height + 3;
    ctx.drawImage(sprites.ruin.right, world.ruinX, ruinY);

    const castleY = h - seabedThickness(world.castleX + 14, w, h) - sprites.castle.height + 3;
    // Soft underwater glow from castle archway
    const cGlow = ctx.createRadialGradient(
      world.castleX + 14,
      castleY + 15,
      1,
      world.castleX + 14,
      castleY + 15,
      12,
    );
    cGlow.addColorStop(0, "rgba(112, 238, 226, 0.22)");
    cGlow.addColorStop(1, "rgba(112, 238, 226, 0)");
    ctx.fillStyle = cGlow;
    ctx.fillRect(world.castleX + 2, castleY + 3, 24, 24);
    ctx.drawImage(sprites.castle.right, world.castleX, castleY);

    // 7. Mid-depth Swimmers (depth 1: jellyfish, clownfish, angelfish)
    for (const sw of world.swimmers) {
      if (sw.kind !== "orca" && sw.depth === 1) drawSwimmer(ctx, sw, sprites, t);
    }

    // 8. Enhanced Multi-Tone Sculpted Sand Dunes + Animated Caustics
    for (let x = 0; x < w; x++) {
      const th = seabedThickness(x, w, h);
      const topY = h - th;
      const caustic = Math.sin(0.14 * x + 1.8 * t) + Math.cos(0.07 * x - 1.2 * t);

      // Sunlit crest + dancing caustic highlights
      ctx.fillStyle = caustic > 0.95 ? "#7ec4c9" : caustic > 0.25 ? "#5794a3" : "#3f7487";
      ctx.fillRect(x, topY, 1, 2);

      // Warm-slate upper sand with pixel dithering
      ctx.fillStyle = "#2d576b";
      ctx.fillRect(x, topY + 2, 1, 4);
      if ((x + topY) % 2 === 0 && caustic > 0.4) {
        ctx.fillStyle = "#487f91";
        ctx.fillRect(x, topY + 2, 1, 1);
      }

      // Mid shadowed sand
      ctx.fillStyle = "#1d3d4f";
      ctx.fillRect(x, topY + 6, 1, 6);
      if (x % 3 === 0) {
        ctx.fillStyle = "#264d61";
        ctx.fillRect(x, topY + 6, 1, 1);
      }

      // Deep ocean floor bedrock
      ctx.fillStyle = "#112636";
      ctx.fillRect(x, topY + 12, 1, Math.max(0, th - 12));
    }

    // 9. Pebbles, Shells, Reef Boulders, Seagrass, Corals & Anemones
    for (const p of world.pebbles) {
      const py = h - seabedThickness(p.x, w, h) + p.yOffset;
      if (py < h - 1) {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, py, p.w, 1);
      }
    }

    for (const sh of world.shells) {
      const sy = h - seabedThickness(sh.x, w, h) + sh.yOffset;
      if (sy < h - 3) ctx.drawImage(sprites.shell.right, sh.x, sy);
    }

    drawRocks(ctx, world);
    drawSeagrass(ctx, world);
    drawCorals(ctx, world);

    // Starfish
    const s1Y = h - seabedThickness(world.starCoralX, w, h) + 2;
    ctx.drawImage(sprites.starCoral.right, world.starCoralX, s1Y);
    const s2Y = h - seabedThickness(world.starGoldX, w, h) + 4;
    ctx.drawImage(sprites.starGold.right, world.starGoldX, s2Y);

    // Giant Pearl Clam with soft bioluminescent pearl glow when open
    const clamSp = world.clam.isOpen ? sprites.clamOpen : sprites.clamClosed;
    const clamY = h - seabedThickness(world.clam.x + 7, w, h) - clamSp.height + 3;
    if (world.clam.isOpen) {
      const pulse = 0.28 + 0.1 * Math.sin(2.5 * t);
      const pGrad = ctx.createRadialGradient(
        world.clam.x + 7,
        clamY + 3,
        1,
        world.clam.x + 7,
        clamY + 2,
        14,
      );
      pGrad.addColorStop(0, `rgba(170, 250, 255, ${pulse})`);
      pGrad.addColorStop(1, "rgba(170, 250, 255, 0)");
      ctx.fillStyle = pGrad;
      ctx.fillRect(world.clam.x - 7, clamY - 12, 28, 24);
    }
    ctx.drawImage(clamSp.right, world.clam.x, clamY);

    // Treasure Chest with golden shimmer aura when open
    const chestSp = world.chest.isOpen ? sprites.chestOpen : sprites.chestClosed;
    const chestY = h - seabedThickness(world.chest.x + 10, w, h) - chestSp.height + 3;
    if (world.chest.isOpen) {
      const pulse = 0.32 + 0.08 * Math.sin(3.4 * t);
      const gGrad = ctx.createRadialGradient(
        world.chest.x + 10,
        chestY + 5,
        2,
        world.chest.x + 10,
        chestY + 2,
        22,
      );
      gGrad.addColorStop(0, `rgba(255, 232, 118, ${pulse})`);
      gGrad.addColorStop(1, "rgba(255, 210, 80, 0)");
      ctx.fillStyle = gGrad;
      ctx.fillRect(world.chest.x - 12, chestY - 18, 44, 30);
    }
    ctx.drawImage(chestSp.right, world.chest.x, chestY);

    // Scuttling Crab
    const crabSp =
      world.crab.pauseTimer > 0
        ? sprites.crab[0]
        : sprites.crab[Math.floor(world.crab.walkPhase) % 2];
    const crabY = h - seabedThickness(world.crab.x + 6, w, h) - crabSp.height + 2;
    ctx.drawImage(crabSp.right, Math.round(world.crab.x), crabY);

    // 10. Front Kelp Layer & Foreground Swimmers (depth 2) + Hero Orca
    drawKelpLayer(ctx, world, "front");
    for (const sw of world.swimmers) {
      if (sw.kind !== "orca" && sw.depth === 2) drawSwimmer(ctx, sw, sprites, t);
    }
    for (const sw of world.swimmers) {
      if (sw.kind === "orca") drawSwimmer(ctx, sw, sprites, t);
    }

    // 11. Shimmering Bubbles
    for (const b of world.bubbles) {
      const bx = Math.round(b.x + Math.sin(b.wobblePhase) * b.wobbleAmp);
      const by = Math.round(b.y);
      if (b.size === 1) {
        ctx.fillStyle = `rgba(190, 244, 255, ${b.alpha})`;
        ctx.fillRect(bx, by, 1, 1);
      } else if (b.size === 2) {
        ctx.fillStyle = `rgba(148, 226, 248, ${0.76 * b.alpha})`;
        ctx.fillRect(bx, by, 2, 2);
        ctx.fillStyle = `rgba(240, 253, 255, ${Math.min(1, b.alpha + 0.25)})`;
        ctx.fillRect(bx, by, 1, 1);
      } else {
        ctx.fillStyle = `rgba(130, 220, 250, ${0.58 * b.alpha})`;
        ctx.fillRect(bx, by - 1, 3, 1);
        ctx.fillRect(bx, by + 2, 3, 1);
        ctx.fillRect(bx - 1, by, 1, 2);
        ctx.fillRect(bx + 3, by, 1, 2);
        ctx.fillStyle = `rgba(242, 253, 255, ${Math.min(1, b.alpha + 0.28)})`;
        ctx.fillRect(bx, by, 1, 1);
      }
    }
  };


export { createWorld, stepWorld, renderWorld, getSprites };
