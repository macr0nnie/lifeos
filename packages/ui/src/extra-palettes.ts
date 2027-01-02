// LifeOS's role mapping keeps all existing Catppuccin-named CSS tokens available.
// Original source colors are credited in docs/specs/theme-palettes.md. Extra
// contrast-adjusted shades support app controls, not changes to the upstream schemes.
type Palette = Record<string, string>;

const coffeeCream: Palette = {
  rosewater: '#a64b50', flamingo: '#9f524e', pink: '#934e5a', mauve: '#805135',
  red: '#96333a', maroon: '#95474b', peach: '#a05224', yellow: '#755017',
  green: '#365b40', teal: '#356b60', sky: '#396b7c', sapphire: '#315b72',
  blue: '#315f6a', lavender: '#73503b', text: '#36271f', subtext1: '#514035',
  subtext0: '#604b3d', overlay2: '#786357', overlay1: '#8d7769', overlay0: '#ac9789',
  surface2: '#cfbca9', surface1: '#dfcdbc', surface0: '#eaddce',
  base: '#f7f0e6', mantle: '#eee3d5', crust: '#e4d5c5', paper: '#fff9f0',
};

const rosePine: Palette = {
  rosewater: '#ebbcba', flamingo: '#ebbcba', pink: '#eb6f92', mauve: '#c4a7e7',
  red: '#eb6f92', maroon: '#da8ca6', peach: '#e8a888', yellow: '#f6c177',
  green: '#a1c5a8', teal: '#85bfae', sky: '#b1dce4', sapphire: '#6eaabf',
  blue: '#9ccfd8', lavender: '#c4a7e7', text: '#e0def4', subtext1: '#b7b2ce',
  subtext0: '#a39fbb', overlay2: '#908caa', overlay1: '#6e6a86', overlay0: '#524f67',
  surface2: '#403d52', surface1: '#312e44', surface0: '#26233a',
  base: '#191724', mantle: '#1f1d2e', crust: '#171521',
  rose: '#ebbcba', love: '#eb6f92', gold: '#f6c177', pine: '#31748f', foam: '#9ccfd8', iris: '#c4a7e7',
};

const rosePineMoon: Palette = {
  ...rosePine,
  rosewater: '#ea9a97', flamingo: '#ea9a97', pink:'#f78eab', red:'#f78eab',
  base: '#232136', mantle: '#2a273f', crust: '#1e1d30',
  surface0: '#393552', surface1: '#44405d', surface2: '#504b68',
  subtext0: '#b3aecb', subtext1: '#c3bfd7', rose: '#ea9a97', pine: '#3e8fb0',
};

const rosePineDawn: Palette = {
  rosewater: '#a34e52', flamingo: '#a34e52', pink: '#9b475e', mauve: '#6e527f',
  red: '#9b4258', maroon: '#9b4258', peach: '#a45d37', yellow: '#825d20',
  green: '#426b55', teal: '#346a68', sky: '#47798b', sapphire: '#2b5e78',
  blue: '#286983', lavender: '#6e527f', text: '#464261', subtext1: '#56516e',
  subtext0: '#605b76', overlay2: '#797593', overlay1: '#9893a5', overlay0: '#c1b9c5',
  surface2: '#ded1cc', surface1: '#e9ddd5', surface0: '#f2e9e1',
  base: '#faf4ed', mantle: '#fffaf3', crust: '#f2e9e1', paper: '#fffaf3',
  rose: '#d7827e', love: '#b4637a', gold: '#ea9d34', pine: '#286983', foam: '#56949f', iris: '#907aa9',
};

const pinkCatBoo: Palette = {
  rosewater: '#fff0f5', flamingo: '#f3b4bf', pink: '#fe7c8e', mauve: '#dcbff2',
  red: '#ff7f9d', maroon: '#eba4ac', peach: '#ffc85b', yellow: '#fae8b6',
  green: '#70ccaa', teal: '#58b896', sky: '#a2c2eb', sapphire: '#82b2de',
  blue: '#a2c2eb', lavender: '#dcbff2', text: '#fff0f5', subtext1: '#eddbe7',
  subtext0: '#c5c8c6', overlay2: '#a0a3b3', overlay1: '#85899c', overlay0: '#707485',
  surface2: '#565970', surface1: '#414458', surface0: '#333649',
  base: '#202330', mantle: '#2d2f42', crust: '#191b25',
};

const forest: Palette = {
  rosewater: '#d7c7a0', flamingo: '#e2ad9a', pink: '#e5b9c3', mauve: '#afd2a2',
  red: '#efa6a0', maroon: '#d49d98', peach: '#d6b18b', yellow: '#e4cf8e',
  green: '#80c9ad', teal: '#91cfb5', sky: '#a6d6dc', sapphire: '#8ebecd',
  blue: '#9fc9e2', lavender: '#c1dabc', text: '#edf4e7', subtext1: '#d1e0cb',
  subtext0: '#b4c7ae', overlay2: '#9bb39b', overlay1: '#819b80', overlay0: '#789478',
  surface2: '#415848', surface1: '#314739', surface0: '#26392d', base: '#17271f',
  mantle: '#1c3025', crust: '#111e17',
};

const pinkMacaron: Palette = {
  rosewater: '#8f4b58', flamingo: '#95464e', pink: '#a23a66', mauve: '#993c68',
  red: '#a32f46', maroon: '#95354e', peach: '#a14d2c', yellow: '#78551b',
  green: '#3e694c', teal: '#28695e', sky: '#365d79', sapphire: '#315679',
  blue: '#405a85', lavender: '#7d487c', text: '#462733', subtext1: '#613b47',
  subtext0: '#704655', overlay2: '#805666', overlay1: '#906a78', overlay0: '#9c7281',
  surface2: '#e8c7d2', surface1: '#f0d9dd', surface0: '#f7e3e7', base: '#fff3f3',
  mantle: '#fff9f5', crust: '#f5dfe4', paper: '#fffaf8',
};

const cloud: Palette = {
  rosewater: '#74526a', flamingo: '#925566', pink: '#9c4266', mauve: '#74518a',
  red: '#a3374a', maroon: '#91404c', peach: '#96552f', yellow: '#775318',
  green: '#366b51', teal: '#28696b', sky: '#245d7f', sapphire: '#285e8d',
  blue: '#245d91', lavender: '#4d548b', text: '#243b52', subtext1: '#3a526a',
  subtext0: '#485f73', overlay2: '#526c82', overlay1: '#5a758b', overlay0: '#688399',
  surface2: '#c6deeb', surface1: '#d9e9f4', surface0: '#e2eff7', base: '#eff7fc',
  mantle: '#f8fcff', crust: '#ddeefa', paper: '#ffffff',
};

export const EXTRA_PALETTES = {
  'coffee-cream': coffeeCream,
  'rose-pine': rosePine,
  'rose-pine-moon': rosePineMoon,
  'rose-pine-dawn': rosePineDawn,
  'pink-cat-boo': pinkCatBoo,
  forest,
  'pink-macaron': pinkMacaron,
  cloud,
} as const;
